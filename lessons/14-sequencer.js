window.SD_LESSONS['14-sequencer'] = {
  lead: 'Генерация уникального идентификатора выглядит элементарной, пока система не вырастает до десятков шардов БД. Неудачный выбор ID замедляет вставку в B-Tree в 5–10 раз, ломает точность в браузере и порождает дубликаты при скачке часов NTP.',
  html: `
    <section class="lesson-section">
      <h2 id="id-requirements">Требования к распределённому ID и почему UUIDv4 убивает B-Tree</h2>
      <p>На одном сервере PostgreSQL или MySQL хватает обычного <code>BIGSERIAL</code> / <code>AUTO_INCREMENT</code>. Но как только данные шардируются на 16–64 базы или события рождаются в независимых сервисах без единого узла координации, локальный счётчик перестаёт работать. От распределённого генератора ID (Sequencer) в продакшене обычно требуют пяти свойств:</p>
      <ul>
        <li><strong>Глобальная уникальность</strong> без синхронного похода в центральную БД на каждый вызов.</li>
        <li><strong>Примерная сортируемость по времени (k-sortable)</strong>, чтобы новые записи ложились в конец индекса и их можно было сортировать без отдельной колонки <code>created_at</code>.</li>
        <li><strong>Компактность (64 бита = 8 байт)</strong>: в MySQL InnoDB первичный ключ копируется в каждый вторичный индекс; 128-битный UUID (или тем более 36-байтная строка <code>CHAR(36)</code>) раздувает память и диск в 2–4 раза.</li>
        <li><strong>Высокая пропускная способность</strong> (десятки тысяч — миллионы ID/с) с задержкой менее 1 мс.</li>
        <li><strong>Отсутствие единой точки отказа</strong> при потере сети или отдельного узла.</li>
      </ul>

      <h3>Механика проблемы: почему случайный UUIDv4 ломает производительность БД</h3>
      <p>Индекс B+Tree хранит ключи в отсортированном порядке на страницах размером 8–16 КБ. Когда ключи монотонно растут, все вставки идут в самую правую горячую страницу, которая постоянно лежит в оперативной памяти (Buffer Pool). Когда же вы вставляете случайный <strong>UUIDv4</strong> в таблицу на 500 миллионов строк:</p>
      <ol>
        <li>Каждая новая строка попадает в случайное место B-Tree, вымывая страницы из RAM и вызывая случайные чтения с диска (cache miss в Buffer Pool).</li>
        <li>Страницы постоянно расщепляются (page splits) и остаются заполненными в среднем лишь на 50–69% (фрагментация индекса).</li>
        <li>В PostgreSQL (Full Page Writes) и MySQL (Doublewrite Buffer) изменение случайной грязной страницы заставляет писать в WAL целую 8/16-КБ страницу вместо пары сотен байт — возникает <strong>write amplification в 5–10 раз</strong>.</li>
      </ol>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Подход</th>
              <th>Размер</th>
              <th>Сортировка по времени</th>
              <th>B-Tree локальность</th>
              <th>Координация и риски</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>UUIDv4</strong></td>
              <td class="mono">128 бит (16 Б)</td>
              <td>Нет (полный рандом)</td>
              <td>Очень плохая (page splits)</td>
              <td>Нулевая координация, не раскрывает время и объём бизнеса</td>
            </tr>
            <tr>
              <td><strong>UUIDv7 (RFC 9562)</strong></td>
              <td class="mono">128 бит (16 Б)</td>
              <td>Да (48 бит Unix мс)</td>
              <td>Отличная (монотонный префикс)</td>
              <td>Нулевая координация, 74 бита энтропии; вдвое шире 64-битного BIGINT</td>
            </tr>
            <tr>
              <td><strong>ULID</strong></td>
              <td class="mono">128 бит (26 симв. Base32)</td>
              <td>Да (48 бит мс)</td>
              <td>Отличная</td>
              <td>Компактная URL-безопасная строка; не стандарт ISO/RFC, в отличие от UUIDv7</td>
            </tr>
            <tr>
              <td><strong>Twitter Snowflake</strong></td>
              <td class="mono">64 бита (8 Б)</td>
              <td>Да (41 бит мс от эпохи)</td>
              <td>Отличная (BIGINT)</td>
              <td>Нужна выдача уникальных <code>worker_id</code> и защита от отката NTP; JS теряет биты выше 2<sup>53</sup></td>
            </tr>
            <tr>
              <td><strong>Leaf-segment / диапазоны</strong></td>
              <td class="mono">64 бита (8 Б)</td>
              <td>Строго монотонная внутри сегмента</td>
              <td>Отличная</td>
              <td>Требует отказоустойчивую БД для выдачи блоков; предсказуемость (виден объём заказов)</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="snowflake-decoder">Побитовая структура Snowflake (интерактивный декодер)</h2>
      <p>Классический Twitter Snowflake укладывает в знаковое 64-битное целое (<code>int64</code>, всегда положительное) четыре поля: <strong>1 бит знака</strong> (всегда 0) + <strong>41 бит времени</strong> в миллисекундах от кастомной эпохи (~69.7 лет) + <strong>5 бит дата-центра</strong> (32 ДЦ) + <strong>5 бит воркера</strong> (32 машины в ДЦ, итого 1024 узла) + <strong>12 бит счётчика</strong> (4 096 ID в миллисекунду на один воркер = <strong>4 096 000 ID/с</strong> с одной машины).</p>
      <p>Подвигайте поля ниже, чтобы увидеть 64-битное представление в реальном времени, переполнение счётчика и ловушку потери точности в JavaScript.</p>

      <div class="widget-card" id="snowflakeWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный 64-битный декодер Snowflake</div>
            <div class="widget-subtitle">Меняйте поля и наблюдайте, как собирается int64 и почему JSON-числа ломаются в браузере</div>
          </div>
          <span class="badge badge-accent">64 bits · int64 (BigInt)</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="sfPresets">
            <button type="button" class="preset-btn active" data-sf="now">Текущее время</button>
            <button type="button" class="preset-btn" data-sf="burst">Пик 4095-й ID в мс</button>
            <button type="button" class="preset-btn" data-sf="dc31">Макс. ДЦ (31) и Воркер (31)</button>
            <button type="button" class="preset-btn" data-sf="end">Конец 41-битной эпохи (~69 лет)</button>
          </div>

          <div id="sfBitBar" style="display: grid; grid-template-columns: 1fr 12fr 3fr 3fr 5fr; gap: 4px; margin-bottom: 14px; font-family: var(--font-mono); font-size: 11px;"></div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sfYearOffset">Смещение от эпохи (2020-01-01, лет)</label>
                <span class="calc-field-val" id="sfYearVal">6.0 лет</span>
              </div>
              <input type="range" id="sfYearOffset" min="0" max="69.5" step="0.1" value="6.0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sfDc">Datacenter ID (5 бит: 0–31)</label>
                <span class="calc-field-val" id="sfDcVal">3</span>
              </div>
              <input type="range" id="sfDc" min="0" max="31" step="1" value="3" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sfWorker">Worker ID (5 бит: 0–31)</label>
                <span class="calc-field-val" id="sfWorkerVal">12</span>
              </div>
              <input type="range" id="sfWorker" min="0" max="31" step="1" value="12" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sfSeq">Sequence в мс (12 бит: 0–4095)</label>
                <span class="calc-field-val" id="sfSeqVal">147</span>
              </div>
              <input type="range" id="sfSeq" min="0" max="4095" step="1" value="147" />
            </div>
          </div>

          <div class="calc-metrics" id="sfMetrics"></div>
          <div id="sfBinaryBox" class="mono" style="font-size: 12px; padding: 12px 14px; border-radius: 8px; background: var(--code-bg); color: var(--code-text); overflow-x: auto; margin-bottom: 14px; line-height: 1.7;"></div>
          <div class="calc-verdict" id="sfVerdict"></div>
        </div>
      </div>

      <h3>Вариант Instagram: встраивание номера логического шарда в ID</h3>
      <p>В Instagram модифицировали раскладку 64 бит под шардированный PostgreSQL: <strong>41 бит времени</strong> + <strong>13 бит логического шарда</strong> (до 8 192 шардов) + <strong>10 бит автоинкремента</strong> (<code>nextval % 1024</code>) внутри самого PostgreSQL. Плюс такого решения — зная один только <code>photo_id</code>, роутер приложения мгновенно вычисляет номер шарда без lookup-таблицы: <code>shard_id = (photo_id &gt;&gt; 10) &amp; 0x1FFF</code>.</p>
    </section>

    <section class="lesson-section">
      <h2 id="clock-drift-and-leaf">Откат часов NTP и альтернатива: сегментные диапазоны (Leaf)</h2>

      <h3>Главная головная боль Snowflake: Clock Drift и скачок NTP назад</h3>
      <p>Физические кварцевые генераторы на серверах дрейфуют на десятки миллисекунд в сутки. Если демон NTP настроен в режиме жёсткого шага (<code>step</code> вместо плавного ускорения/замедления <code>slew</code>), системные часы могут внезапно отпрыгнуть назад на 200 мс. Если генератор Snowflake просто возьмёт новое значение <code>System.currentTimeMillis()</code>, он повторно пройдёт уже выданный диапазон миллисекунд и сгенерирует <strong>дубликаты первичных ключей</strong>.</p>
      <p>Как защищаются в продакшене:</p>
      <ol>
        <li><strong>Запоминание <code>lastTimestamp</code> и короткое ожидание.</strong> Если откат небольшой (например, ≤ 5–10 мс), генератор блокируется на <code>2 × drift</code> мс, пока реальные часы не догонят <code>lastTimestamp</code>.</li>
        <li><strong>Отказ и вывод из ротации при сильном скачке.</strong> Если часы ушли назад на 500 мс и больше, узел возвращает ошибку и снимается с балансировщика, чтобы не вешать потоки приложения.</li>
        <li><strong>Запасные биты отката (Logical Clock / Sequence Extension).</strong> Вариант с 2–3 битами эпохи отката или переключением на резервный <code>worker_id</code> позволяет продолжать выдачу без остановки.</li>
        <li><strong>Настройка <code>chrony</code> в режиме slew + PTP/AWS Time Sync</strong> на уровне ОС, чтобы не допускать резких шагов времени назад на работающих воркерах.</li>
      </ol>

      <h3>Альтернатива без зависимости от часов: диапазоны ID (Flickr / Meituan Leaf-Segment)</h3>
      <p>Вместо кодирования времени в биты используют БД-координатор, но не на каждый ID, а на <strong>целый блок (сегмент)</strong> из 10 000–100 000 чисел за одну транзакцию:</p>
      <pre><code>BEGIN;
UPDATE id_segments SET max_id = max_id + step WHERE biz_tag = 'orders' RETURNING max_id, step;
COMMIT;
-- Сервис получил диапазон [10_000_001 .. 10_100_000] и раздаёт его из памяти через AtomicLong!</code></pre>
      <p>Чтобы не получать паузы на границах диапазона и пережить краткий сбой БД, в <strong>Meituan Leaf</strong> применяют <strong>двойную буферизацию (Double Buffering)</strong>: как только текущий буфер выбран на 10–20%, фоновый поток заранее запрашивает следующий сегмент в резервный буфер. Даже если БД сегментов ляжет на 10 минут, воркеры спокойно продолжат выдавать ID из уже купленных диапазонов в памяти.</p>

      <div class="widget-card" id="seqLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Нужен генератор ID заказов для 16 шардов PostgreSQL на 100k записей/с с отдачей ID в веб- и мобильный API»</div>
          </div>
          <span class="badge badge-violet">Sequencer на масштабе</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> будем генерировать UUIDv4 в приложении и хранить как <code>VARCHAR(36)</code> в первичном ключе каждого шарда. Никаких коллизий и просто реализовать.</p>
            <p><strong>Что сломается:</strong> 36-байтная строка в каждом индексе, хаотичные вставки в B-Tree на 100k write/s сожгут диск на page splits и WAL, а сортировка заказов по ID перестанет работать.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не учтена физика B-Tree индексов и стоимость хранения.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> поднимем кластер Snowflake (64-битный <code>BIGINT</code>) с выдачей уникальных <code>worker_id</code> через etcd/ZooKeeper. Для JSON-ответов сериализуем ID как строку, чтобы JS-фронтенд не обрезал младшие биты.</p>
            <p><strong>Что остаётся открытым:</strong> поведение при скачке NTP назад, риск переиспользования <code>worker_id</code> после рестарта пода в Kubernetes, и раскрытие темпов продаж конкурентам по внешнему ID.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Закрыты производительность БД и JSON-ловушка.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Взвешивает UUIDv7 против Snowflake под реальные затраты команды.</strong> Если 16 байт <code>UUID</code> в PostgreSQL допустимы по памяти, <strong>UUIDv7</strong> даёт отличную B-Tree локальность вообще без отдельного сервиса Snowflake, без управления <code>worker_id</code> и без координации кластера. Если же критична плотность 8-байтного <code>BIGINT</code> или встраивание <code>shard_id</code> в ключ — выбирает Snowflake или Leaf-Segment.</p>
            <p><strong>2. Продумывает безопасность эксплуатации.</strong> При выборе Snowflake использует lease-аренду <code>worker_id</code> в etcd с сохранением последнего timestamp на диске/в etcd (чтобы перезапуск контейнера с откатом часов не выдал дубли), и настраивает <code>chrony</code> в slew-режиме.</p>
            <p><strong>3. Разделяет внутренний и публичный ID.</strong> Чтобы конкуренты не вычисляли дневной объём заказов по разнице двух соседних ID (или время создания записи), наружу в API отдают случайный публичный токен (или шифруют 64-битный ID обратимым Feistel/Format-Preserving шифром / Hashids-подобной биекцией с секретным ключом), сохраняя монотонный <code>BIGINT</code> внутри БД.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Учтены операционная сложность, отказ часов, бизнес-приватность ID и экономика памяти БД.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="seq-traps">5 производственных ловушек генераторов ID</h2>
      <div class="accordion-list" id="seqTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Потеря точности 64-битного ID в JavaScript (IEEE-754)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> <code>JSON.parse</code> в браузере и Node.js парсит числа как 64-битный float (IEEE-754), который точно хранит только целые до <code>2^53 - 1 = 9 007 199 254 740 991</code>. Snowflake ID (порядка <code>10^18</code>) молча округляется в последних 3–4 цифрах! Пользователь кликает на заказ <code>...7412</code>, а фронтенд шлёт запрос на <code>...7408</code>.</p>
            <p><strong>Защита:</strong> всегда передавайте 64-битные ID в JSON как строки (<code>"id": "182940123491827412"</code>) — именно так поступает X/Twitter (<code>id_str</code>) и Discord.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Коллизия worker_id при автоскейлинге подов в Kubernetes</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> команда вычисляет <code>worker_id = hash(hostname) % 1024</code>. По парадоксу дней рождения уже при <strong>40 подах</strong> вероятность коллизии двух одинаковых <code>worker_id</code> превышает 50%. Два пода в одну миллисекунду выдают одинаковый Snowflake ID — вставка падает с <code>duplicate key</code>.</p>
            <p><strong>Защита:</strong> никогда не хешируйте IP/имя хоста в 10 бит; выдавайте <code>worker_id</code> строго через lease в etcd/ZooKeeper/Redis или используйте StatefulSet с детерминированными индексами.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Нулевые младшие биты Sequence на низком трафике ломают шардирование</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> в новой миллисекунде счётчик <code>sequence</code> сбрасывается в 0. Если сервис генерирует 100 ID/с (менее 1 ID в мс), то 99% сгенерированных ID имеют <code>seq = 0</code> (чётные числа!). Попытка шардировать таблицу через <code>id % 2</code> или <code>id % 16</code> отправляет почти все данные на один нулевой шард.</p>
            <p><strong>Защита:</strong> для шардирования по Snowflake ID либо хешируйте ID (Murmur3/SHA), либо берите случайный старт <code>sequence</code> (0..15) в каждой новой миллисекунде, либо встраивайте <code>shard_id</code> явно.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Раскрытие бизнес-метрик и перебор сущностей (IDOR)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при Leaf-segment (последовательные номера заказов 100450, 100451) конкурент делает два заказа с интервалом в сутки и точно знает ваш дневной оборот, а злоумышленник может перебирать URL <code>/invoice/100451</code>.</p>
            <p><strong>Защита:</strong> строгая проверка прав доступа (ACL) на каждый объект, а для публичных ссылок — отдельный непредсказуемый UUIDv4/NanoID или обратимое шифрование внутреннего ID.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Ложное ожидание глобального строгого порядка по Snowflake</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> часы на Воркере А и Воркере Б расходятся на 15 мс. Событие B произошло позже события A, но получило меньший Snowflake ID. Логика курсорной пагинации или финансового списания, ожидающая строгой глобальной монотонности, пропускает события.</p>
            <p><strong>Защита:</strong> Snowflake гарантирует только <em>примерную</em> сортируемость (k-sortable в пределах дрейфа часов). Где нужен строгий глобальный порядок — используйте единый лог партиции (Kafka), HLC с ожиданием (Spanner TrueTime) или последовательность внутри одного шарда.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="seq-quiz">Проверка решений: 6 сценариев по генераторам ID</h2>
      <div class="widget-card" id="seqQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по Snowflake, UUIDv7 и Leaf-Segment</div>
            <div class="widget-subtitle">6 производственных кейсов</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="seqQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="seqQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="seq-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и спроектируйте формат ID для одного из ваших текущих сервисов:</p>
      <ol>
        <li>Подойдёт ли вам <code>UUIDv7</code> без внешней координации, или вам критичны 8 байт <code>BIGINT</code> (например, для таблицы с 5 вторичными индексами в MySQL InnoDB)?</li>
        <li>Если вы выбираете Snowflake, как именно каждый экземпляр получит уникальный <code>worker_id</code> и что он сделает при откате системных часов на 3 мс и на 300 мс?</li>
        <li>Как ID будет передаваться в публичный REST/GraphQL API (строкой или числом), и нужно ли скрывать время создания / объём записей от внешних пользователей?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="seqPracticeNotesBtn">Открыть заметки и расписать формат ID</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>RFC 9562 (2024)</strong> — официальная спецификация <code>UUIDv7</code> (48-битный Unix ms timestamp + 74 бита случайности).</li>
        <li><strong>Twitter Engineering — «Announcing Snowflake» (2010)</strong> — оригинальный дизайн 64-битного k-sortable ID.</li>
        <li><strong>Instagram Engineering — «Sharding &amp; IDs at Instagram»</strong> — встраивание 13-битного идентификатора логического шарда в 64-битный ключ PostgreSQL.</li>
        <li><strong>Meituan Tech — Leaf (Segment &amp; Snowflake)</strong> — двойная буферизация диапазонов ID без пауз на границах сегмента.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive 64-bit Snowflake Decoder */
    const CUSTOM_EPOCH = 1577836800000n; // 2020-01-01T00:00:00Z
    const MS_PER_YEAR = 365.25 * 24 * 3600 * 1000;
    const MAX_TS_41 = (1n << 41n) - 1n;

    const sfYear = rootEl.querySelector('#sfYearOffset');
    const sfDc = rootEl.querySelector('#sfDc');
    const sfWorker = rootEl.querySelector('#sfWorker');
    const sfSeq = rootEl.querySelector('#sfSeq');

    const sfYearVal = rootEl.querySelector('#sfYearVal');
    const sfDcVal = rootEl.querySelector('#sfDcVal');
    const sfWorkerVal = rootEl.querySelector('#sfWorkerVal');
    const sfSeqVal = rootEl.querySelector('#sfSeqVal');

    const sfBitBar = rootEl.querySelector('#sfBitBar');
    const sfMetrics = rootEl.querySelector('#sfMetrics');
    const sfBinaryBox = rootEl.querySelector('#sfBinaryBox');
    const sfVerdict = rootEl.querySelector('#sfVerdict');
    const sfPresets = rootEl.querySelectorAll('#sfPresets .preset-btn');

    function padBin(val, bits) {
      return val.toString(2).padStart(bits, '0');
    }

    function updateSnowflake() {
      if (!sfYear) return;
      const years = Number(sfYear.value);
      const dc = BigInt(sfDc.value);
      const worker = BigInt(sfWorker.value);
      const seq = BigInt(sfSeq.value);

      let tsOffset = BigInt(Math.floor(years * MS_PER_YEAR));
      if (tsOffset > MAX_TS_41) tsOffset = MAX_TS_41;

      const fullEpochMs = Number(CUSTOM_EPOCH + tsOffset);
      const isoDate = new Date(fullEpochMs).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';

      sfYearVal.textContent = `${years.toFixed(1)} лет (${isoDate.slice(0, 10)})`;
      sfDcVal.textContent = String(dc);
      sfWorkerVal.textContent = String(worker);
      sfSeqVal.textContent = String(seq);

      const idBig = (tsOffset << 22n) | (dc << 17n) | (worker << 12n) | seq;
      const idStr = idBig.toString(10);
      const idHex = '0x' + idBig.toString(16).toUpperCase().padStart(16, '0');

      const jsNum = Number(idBig);
      const jsLostPrecision = BigInt(jsNum) !== idBig;
      const jsDiff = idBig > BigInt(jsNum) ? idBig - BigInt(jsNum) : BigInt(jsNum) - idBig;

      if (sfBitBar) {
        sfBitBar.innerHTML = `
          <div style="padding: 8px 4px; border-radius: 6px; background: var(--bg-subtle); border: 1px solid var(--border); text-align: center;">
            <div style="font-weight: 700;">0</div>
            <div style="font-size: 9.5px; color: var(--text-muted);">1б</div>
          </div>
          <div style="padding: 8px 6px; border-radius: 6px; background: var(--accent-soft); border: 1px solid var(--accent-border); text-align: center; color: var(--accent);">
            <div style="font-weight: 700;">Timestamp (41 бит)</div>
            <div style="font-size: 10px;">${tsOffset.toString()} мс</div>
          </div>
          <div style="padding: 8px 4px; border-radius: 6px; background: var(--violet-soft); border: 1px solid var(--violet-border); text-align: center; color: var(--violet);">
            <div style="font-weight: 700;">DC (${dc})</div>
            <div style="font-size: 10px;">5 бит</div>
          </div>
          <div style="padding: 8px 4px; border-radius: 6px; background: var(--emerald-soft); border: 1px solid var(--emerald-border); text-align: center; color: var(--emerald);">
            <div style="font-weight: 700;">W (${worker})</div>
            <div style="font-size: 10px;">5 бит</div>
          </div>
          <div style="padding: 8px 4px; border-radius: 6px; background: var(--amber-soft); border: 1px solid var(--amber-border); text-align: center; color: var(--amber);">
            <div style="font-weight: 700;">Seq (${seq})</div>
            <div style="font-size: 10px;">12 бит</div>
          </div>
        `;
      }

      if (sfMetrics) {
        sfMetrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Точный int64 (BigInt / SQL)</div>
            <div class="metric-value" style="font-size: 15px; word-break: break-all;">${idStr}</div>
            <div class="metric-hint">Hex: ${idHex}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">После JSON.parse в JS (Number)</div>
            <div class="metric-value" style="font-size: 15px; word-break: break-all; color: ${jsLostPrecision ? 'var(--rose)' : 'var(--emerald)'};">${jsNum.toString()}</div>
            <div class="metric-hint">${jsLostPrecision ? 'Искажён на ±' + jsDiff.toString() + '!' : 'Помещается в 53 бита (безопасно)'}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Потолок кластера (1024 узла)</div>
            <div class="metric-value">4.19B / с</div>
            <div class="metric-hint">4 096 ID/мс × 1024 воркера</div>
          </div>
        `;
      }

      if (sfBinaryBox) {
        const bSign = '0';
        const bTs = padBin(tsOffset, 41);
        const bDc = padBin(dc, 5);
        const bW = padBin(worker, 5);
        const bSeq = padBin(seq, 12);
        sfBinaryBox.innerHTML =
          `<div><span style="opacity:0.6;">[Знак]</span> ${bSign}  ` +
          `<span style="color:#60A5FA;">[41б время]</span> ${bTs}  ` +
          `<span style="color:#A78BFA;">[DC]</span> ${bDc}  ` +
          `<span style="color:#34D399;">[W]</span> ${bW}  ` +
          `<span style="color:#FBBF24;">[Seq]</span> ${bSeq}</div>` +
          `<div style="opacity:0.75; margin-top:4px;">Дата: ${isoDate} · Осталось до переполнения 41 бита: ${(69.7 - years).toFixed(1)} лет</div>`;
      }

      if (sfVerdict) {
        const notes = [];
        if (jsLostPrecision) {
          notes.push(`Внимание: число ${idStr} превышает Number.MAX_SAFE_INTEGER (2^53 - 1). Если отдать его в JSON числом, браузер округлит его до ${jsNum} — передавайте ID строкой!`);
        } else {
          notes.push('При малом смещении от эпохи ID ещё помещается в 53 бита JS, но через пару месяцев работы превысит 2^53 — всегда сериализуйте int64 как строку с первого дня.');
        }
        if (seq === 4095n) {
          notes.push('Достигнут лимит 4 096 ID в текущую миллисекунду: следующий вызов на этом воркере подождёт начала следующей миллисекунды (busy-wait ≤ 1 мс).');
        }
        if (years > 65) {
          notes.push('41-битный счётчик миллисекунд близок к переполнению (~69.7 лет от старта эпохи). Заложите миграцию эпохи или 42-битную схему заранее.');
        }
        sfVerdict.innerHTML = `<strong>Разбор ID:</strong> ${notes.join(' ')}`;
      }
    }

    [sfYear, sfDc, sfWorker, sfSeq].forEach((el) => {
      if (el) el.addEventListener('input', () => {
        sfPresets.forEach((b) => b.classList.remove('active'));
        updateSnowflake();
      });
    });

    sfPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        sfPresets.forEach((b) => b.classList.toggle('active', b === btn));
        const mode = btn.dataset.sf;
        if (mode === 'now') {
          sfYear.value = '6.0'; sfDc.value = '3'; sfWorker.value = '12'; sfSeq.value = '147';
        } else if (mode === 'burst') {
          sfYear.value = '6.0'; sfDc.value = '1'; sfWorker.value = '7'; sfSeq.value = '4095';
        } else if (mode === 'dc31') {
          sfYear.value = '10.0'; sfDc.value = '31'; sfWorker.value = '31'; sfSeq.value = '2048';
        } else if (mode === 'end') {
          sfYear.value = '69.5'; sfDc.value = '0'; sfWorker.value = '1'; sfSeq.value = '5';
        }
        updateSnowflake();
      });
    });
    updateSnowflake();

    /* 2. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#seqLevelsWidget');
    if (tabsWidget) {
      const buttons = tabsWidget.querySelectorAll('.tab-btn');
      const panels = tabsWidget.querySelectorAll('.tab-panel');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.tab;
          buttons.forEach((b) => b.classList.toggle('active', b === btn));
          panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === id));
        });
      });
    }

    /* 3. Accordion */
    rootEl.querySelectorAll('#seqTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. Почему замена первичного ключа с UUIDv4 на UUIDv7 или Snowflake на таблице в 400 млн строк часто снижает нагрузку на диск БД в 5–8 раз?',
        options: [
          'Монотонный временной префикс направляет все вставки в крайние правые страницы B-Tree (в RAM), устраняя случайные чтения, page splits и усиление WAL',
          'UUIDv4 запрещено индексировать в PostgreSQL',
          'UUIDv7 автоматически сжимает остальные колонки таблицы',
          'Snowflake не записывается в Write-Ahead Log'
        ],
        answer: 0,
        explanation: 'Случайный UUIDv4 разбрасывает вставки по всему дереву индекса, вымывая Buffer Pool и вызывая постоянные расщепления страниц и Full Page Writes в WAL.'
      },
      {
        q: '2. Фронтенд на React получает от бэкенда JSON {"order_id": 738492019283746123} и при открытии карточки шлёт GET /orders/738492019283746100 (404). В чём причина?',
        options: [
          'Сработала защита от DDoS на CDN',
          'Произошёл откат часов NTP в браузере',
          'Тип Number в JavaScript (IEEE-754 float64) точно представляет целые только до 2^53 - 1, округляя младшие разряды 64-битного ID',
          'Протокол HTTP/2 обрезает числа длиннее 16 символов'
        ],
        answer: 2,
        explanation: 'Любой 64-битный целочисленный ID выше 9 007 199 254 740 991 теряет точность при стандартном JSON.parse в JS. Его необходимо сериализовать в JSON как строку.'
      },
      {
        q: '3. На одном из воркеров Snowflake демон NTP резко перевёл системные часы назад на 400 мс. Что должен сделать безопасный генератор?',
        options: [
          'Продолжить генерацию с новым временем, так как 12 бит sequence спасут от дублей',
          'Сбросить кастомную эпоху в 1970 год',
          'Обнулить биты datacenter_id',
          'Зафиксировать нарушение монотонности (now < lastTimestamp) и отказать в выдаче / вывести воркер из ротации или переключиться на резервный worker_id'
        ],
        answer: 3,
        explanation: 'Выдача ID со старым timestamp неминуемо повторит уже выданные пары (timestamp, sequence). Небольшой дрейф (до 5–10 мс) можно переждать, а крупный скачок требует отказа или смены worker_id / extension bits.'
      },
      {
        q: '4. Команда запускает 50 подов генератора Snowflake в Kubernetes и вычисляет 10-битный worker_id как hash(pod_name) % 1024. Насколько безопасно это решение?',
        options: [
          'Абсолютно безопасно: 50 намного меньше 1024',
          'Опасно: по парадоксу дней рождения вероятность коллизии двух одинаковых worker_id среди 50 подов превышает 70%, что приведёт к дубликатам ID',
          'Безопасно, если включить NTP slew',
          'Безопасно только в одном дата-центре'
        ],
        answer: 1,
        explanation: 'Для 1024 слотов 50% порог коллизий наступает уже около 38 узлов. Назначайте worker_id детерминированно (lease в etcd/ZooKeeper или индекс StatefulSet).'
      },
      {
        q: '5. Как Meituan Leaf-Segment избегает задержек на границе диапазона ID и переживает кратковременный сбой БД сегментов?',
        options: [
          'Хранит все будущие ID в DNS TXT-записях',
          'Переключается на UUIDv4 при каждом промахе',
          'Использует двойную буферизацию (Double Buffering): заранее в фоне забирает следующий сегмент в резервный буфер, когда текущий израсходован на 10–20%',
          'Блокирует всех клиентов через ZooKeeper'
        ],
        answer: 2,
        explanation: 'Асинхронная предзагрузка следующего блока убирает пики задержки при смене диапазона и даёт запас автономной работы на минуты простоя БД.'
      },
      {
        q: '6. В чём главное преимущество UUIDv7 (RFC 9562) перед Snowflake в большинстве новых сервисов, если 16 байт на ключ не критичны?',
        options: [
          'UUIDv7 даёт k-sortable локальность для B-Tree без выделенного сервиса генерации и без координации уникальных worker_id',
          'UUIDv7 занимает 32 бита вместо 64',
          'UUIDv7 гарантирует строгую глобальную монотонность без часов',
          'UUIDv7 скрывает время создания записи'
        ],
        answer: 0,
        explanation: 'UUIDv7 объединяет 48-битный префикс времени с 74 битами криптостойкой случайности: он отлично ложится в B-Tree и при этом не требует ни etcd, ни управления worker_id.'
      }
    ];

    const quizContainer = rootEl.querySelector('#seqQuizContainer');
    const quizResetBtn = rootEl.querySelector('#seqQuizResetBtn');
    const answersState = {};

    function renderQuiz() {
      if (!quizContainer) return;
      const answeredCount = Object.keys(answersState).length;
      const correctCount = Object.entries(answersState).filter(
        ([idx, chosen]) => quizData[Number(idx)].answer === chosen
      ).length;

      const itemsHTML = quizData
        .map((item, qIdx) => {
          const chosen = answersState[qIdx];
          const isAnswered = chosen !== undefined;
          const optsHTML = item.options
            .map((opt, oIdx) => {
              let cls = 'quiz-opt';
              if (isAnswered) {
                if (oIdx === item.answer) cls += ' correct';
                else if (oIdx === chosen) cls += ' wrong';
              }
              return `<button type="button" class="${cls}" data-q="${qIdx}" data-o="${oIdx}" ${isAnswered ? 'disabled' : ''}>${opt}</button>`;
            })
            .join('');

          return `
            <div class="quiz-item">
              <div class="quiz-q">${item.q}</div>
              <div class="quiz-options">${optsHTML}</div>
              <div class="quiz-feedback ${isAnswered ? 'visible' : ''}">
                <strong>${isAnswered && chosen === item.answer ? 'Верно.' : 'Не совсем.'}</strong> ${item.explanation}
              </div>
            </div>
          `;
        })
        .join('');

      quizContainer.innerHTML = `
        ${itemsHTML}
        <div class="quiz-score-bar">
          <span>Отвечено: ${answeredCount} / ${quizData.length}</span>
          <span>Верных решений: ${correctCount} / ${quizData.length}</span>
        </div>
      `;

      quizContainer.querySelectorAll('.quiz-opt:not([disabled])').forEach((btn) => {
        btn.addEventListener('click', () => {
          answersState[Number(btn.dataset.q)] = Number(btn.dataset.o);
          renderQuiz();
        });
      });
    }

    if (quizResetBtn) {
      quizResetBtn.addEventListener('click', () => {
        Object.keys(answersState).forEach((k) => delete answersState[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 5. Practice Notes Button */
    const notesBtn = rootEl.querySelector('#seqPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
