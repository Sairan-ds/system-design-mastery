window.SD_LESSONS['24-sharded-counters'] = {
  lead: 'Один UPDATE likes = likes + 1 работает на десяти кликах в секунду, но кладёт базу на вирусном посте. Шардированные счётчики, пакетная агрегация и вероятностные структуры (HyperLogLog, Count-Min Sketch) решают эту задачу, но приносят свою цену в точности и чтении.',
  html: `
    <section class="lesson-section">
      <h2 id="write-contention">Почему <code>UPDATE counter = counter + 1</code> кладёт базу</h2>
      <p>В реляционной БД обновление одной строки берёт эксклюзивную блокировку (row-level lock) на всё время транзакции до записи WAL и <code>COMMIT</code>. Допустим, одна транзакция держит блокировку всего <strong>2 миллисекунды</strong>. Тогда физический предел пропускной способности ровно по одной строке — <code>1000 / 2 = 500 записей/с</code>, сколько бы ядер CPU ни стояло на сервере.</p>
      <p>Когда популярный блогер публикует пост или стартует прямой эфир, на один и тот же <code>post_id</code> прилетает <strong>50 000 лайков в секунду</strong>. За 100 миллисекунд 5 000 транзакций встают в очередь на одну блокировку, исчерпывают весь пул соединений PgBouncer/PostgreSQL, и вместе с лайками ложится публикация постов, авторизация и оплата.</p>
      <p>Даже в Redis (<code>INCR post:42:likes</code>) один горячий ключ живёт ровно на одном шарде в одном потоке CPU и упирается в потолок ~80–120k операций/с, попутно забирая 100% ядра у всех остальных ключей того же шарда.</p>

      <div class="widget-card" id="counterArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура шардированных счётчиков и идемпотентных лайков</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы разобрать поток записи, чтения и отказы</div>
          </div>
          <span class="badge badge-accent">Write Sharding + Cached Read</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Архитектура шардированных счётчиков">
              <defs>
                <marker id="arrow-24" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="106" y1="68" x2="146" y2="68" marker-end="url(#arrow-24)" />
                <line class="svg-arrow" x1="278" y1="54" x2="328" y2="38" marker-end="url(#arrow-24)" />
                <line class="svg-arrow" x1="278" y1="84" x2="328" y2="120" marker-end="url(#arrow-24)" />
                <line class="svg-arrow" x1="478" y1="38" x2="532" y2="38" marker-end="url(#arrow-24)" />
                <line class="svg-arrow" x1="478" y1="120" x2="532" y2="120" marker-end="url(#arrow-24)" />
                <line class="svg-arrow" x1="678" y1="120" x2="714" y2="120" marker-end="url(#arrow-24)" />
                <path class="svg-arrow" d="M 605 156 L 605 196" marker-end="url(#arrow-24)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 403 156 L 403 196" marker-end="url(#arrow-24)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="8" y="32" width="98" height="72" rx="10" />
                <text class="node-label" x="57" y="62" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="57" y="82" text-anchor="middle">Like / View</text>
              </g>

              <g class="svg-node" data-node="api" tabindex="0">
                <rect x="148" y="32" width="130" height="72" rx="10" />
                <text class="node-label" x="213" y="62" text-anchor="middle">Counter API</text>
                <text class="node-sub" x="213" y="82" text-anchor="middle">Dedup + Routing</text>
              </g>

              <g class="svg-node" data-node="userstate" tabindex="0">
                <rect x="330" y="6" width="148" height="64" rx="10" />
                <text class="node-label" x="404" y="34" text-anchor="middle">User-Like Store</text>
                <text class="node-sub" x="404" y="53" text-anchor="middle">(user_id, post_id)</text>
              </g>

              <g class="svg-node" data-node="buffer" tabindex="0">
                <rect x="330" y="88" width="148" height="68" rx="10" />
                <text class="node-label" x="404" y="117" text-anchor="middle">Write Buffer / Bus</text>
                <text class="node-sub" x="404" y="136" text-anchor="middle">In-Memory / Kafka</text>
              </g>

              <g class="svg-node" data-node="hll" tabindex="0">
                <rect x="330" y="198" width="148" height="64" rx="10" />
                <text class="node-label" x="404" y="226" text-anchor="middle">HyperLogLog</text>
                <text class="node-sub" x="404" y="245" text-anchor="middle">Уникальные (12 КБ)</text>
              </g>

              <g class="svg-node" data-node="shardeddb" tabindex="0">
                <rect x="534" y="88" width="144" height="68" rx="10" />
                <text class="node-label" x="606" y="117" text-anchor="middle">Sharded Counters</text>
                <text class="node-sub" x="606" y="136" text-anchor="middle">post_id#0 .. #N-1</text>
              </g>

              <g class="svg-node" data-node="compactor" tabindex="0">
                <rect x="534" y="198" width="144" height="64" rx="10" />
                <text class="node-label" x="606" y="226" text-anchor="middle">Compactor / Fold</text>
                <text class="node-sub" x="606" y="245" text-anchor="middle">Свёртка N → 1</text>
              </g>

              <g class="svg-node" data-node="readcache" tabindex="0">
                <rect x="716" y="88" width="116" height="68" rx="10" />
                <text class="node-label" x="774" y="117" text-anchor="middle">Read Cache</text>
                <text class="node-sub" x="774" y="136" text-anchor="middle">TTL 1–5 с (Sum)</text>
              </g>

              <g class="svg-node" data-node="edgeflag" tabindex="0">
                <rect x="534" y="6" width="144" height="64" rx="10" />
                <text class="node-label" x="606" y="34" text-anchor="middle">Read-Your-Writes</text>
                <text class="node-sub" x="606" y="53" text-anchor="middle">Локальный +1 в UI</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="counterInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="sharding-strategies">Фиксированное и адаптивное шардирование счётчиков</h2>
      <p>Идея <strong>Sharded Counter</strong> проста: вместо одной строки <code>(post_id = 42, count)</code> заводят <code>N</code> независимых строк-подсчётчиков <code>(post_id = 42, shard_id = 0..N-1)</code>. При каждом лайке воркер выбирает случайный шард <code>rand(0, N-1)</code> и увеличивает его на <code>+1</code>. Конкуренция за блокировку падает ровно в <code>N</code> раз.</p>
      <p><strong>Цена на чтение:</strong> чтобы узнать общее число лайков, нужно прочитать и сложить все <code>N</code> строк (<code>SELECT SUM(count) FROM post_counters WHERE post_id = 42</code> или <code>MGET</code> по N ключам в Redis). Отсюда фундаментальный компромисс:</p>
      <ul>
        <li>Слишком малое <code>N</code> (например, <code>N = 4</code>) не спасёт вирусный пост от блокировок записи.</li>
        <li>Слишком большое фиксированное <code>N</code> (например, <code>N = 100</code> для <em>каждого</em> из 500 миллионов обычных постов с двумя лайками) раздует таблицу в 100 раз и заставит на каждое чтение собирать 100 строк вместо одной.</li>
      </ul>
      <p>Поэтому в продакшене применяют <strong>адаптивное (динамическое) шардирование</strong> и <strong>предварительную батчевую агрегацию</strong>:</p>
      <ol>
        <li><strong>Адаптивное число шардов:</strong> каждый новый пост стартует с <code>N = 1</code>. Как только частота записей по <code>post_id</code> превышает порог (например, 50 записей/с за последние 5 секунд), сервис поднимает <code>shard_count</code> в метаданных до <code>8 → 32 → 128</code>. Важно: число шардов можно безопасно <em>увеличивать</em> на лету (старые значения остаются в шардах 0..7, новые пишутся в 0..31), а <em>уменьшать</em> — только через фоновую свёртку.</li>
        <li><strong>In-memory Micro-Batching (флаш раз в 1–2 секунды):</strong> вместо 50 000 отдельных <code>INCRBY +1</code> в секунду каждый API-инстанс (или Kafka Streams воркер) копит дельты в локальной хеш-таблице (<code>deltas[post_id] += 1</code>) и раз в 500–2 000 мс сбрасывает <strong>один</strong> <code>UPDATE ... SET count = count + 412</code>. Это снижает нагрузку на хранилище в 100–1 000 раз; риск — при внезапной смерти инстанса потеряется до 1 секунды буфера (для лайков и просмотров это допустимо, для биллинга — нет).</li>
        <li><strong>Чтение с кэшированием и фоновая свёртка (Compaction):</strong> сумма по <code>N</code> шардам кэшируется в Redis на 1–5 секунд (с защитой от stampede через singleflight). Когда пост остывает (нет записей 24 часа), фоновый компактор атомарно сворачивает 128 строк обратно в одну строку <code>shard_id = 0</code>.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="exact-vs-approx">Точные против приближённых счётчиков: HyperLogLog и Count-Min Sketch</h2>
      <p>Не все счётчики одинаковы. Посчитать «общее число кликов» легко — это одно 64-битное число. Настоящая боль начинается, когда продукт просит <strong>«число УНИКАЛЬНЫХ пользователей, посмотревших видео»</strong> (distinct count / cardinality) или <strong>«Топ-100 самых популярных хештегов за последний час»</strong> (heavy hitters).</p>
      <p>Точный подсчёт уникальных зрителей требует хранить множество всех <code>user_id</code> (HashSet / Redis Set). Если ролик посмотрели <strong>50 миллионов человек</strong> (по 8 байт на <code>int64</code> + оверхед хеш-таблицы ≈ 32–50 байт), один-единственный пост съест <strong>1.5–2.5 ГБ RAM</strong>. На тысяче вирусных постов память кончится мгновенно.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Структура данных</th>
              <th>Задача</th>
              <th>Память на 50M элементов</th>
              <th>Погрешность</th>
              <th>Можно ли сливать (Merge)?</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>HashSet / Redis Set</strong></td>
              <td>Точное число уникальных + проверка принадлежности (<code>SISMEMBER</code>)</td>
              <td class="mono">~1.5 – 2.5 ГБ</td>
              <td class="mono">0% (точно)</td>
              <td>Да, но дорого (O(N)).</td>
            </tr>
            <tr>
              <td><strong>Roaring Bitmap</strong></td>
              <td>Точное число уникальных для плотных 32-битных ID</td>
              <td class="mono">~6 – 30 МБ</td>
              <td class="mono">0% (точно)</td>
              <td>Да, побитовое <code>OR</code> за мс.</td>
            </tr>
            <tr>
              <td><strong>HyperLogLog (HLL)</strong></td>
              <td>Приближённое число уникальных (<code>PFADD / PFCOUNT</code> в Redis)</td>
              <td class="mono"><strong>12 КБ</strong> (фиксировано!)</td>
              <td class="mono">~0.81% (станд. ошибка)</td>
              <td>Да! Поэлементный <code>max</code> двух массивов регистров за микросекунды (<code>PFMERGE</code>).</td>
            </tr>
            <tr>
              <td><strong>Count-Min Sketch (CMS)</strong></td>
              <td>Частота каждого элемента в потоке / поиск Top-K и Hot Keys</td>
              <td class="mono">десятки КБ – пара МБ</td>
              <td>Только завышает (<code>est ≥ real</code>) с контролируемой границей ε, δ</td>
              <td>Да, поэлементное сложение матриц.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p><strong>Как HyperLogLog укладывает 10<sup>9</sup> уникальных ID в 12 КБ:</strong> HLL хеширует каждый <code>user_id</code> в 64-битное число. Первые <code>b</code> бит (в Redis <code>b = 14</code> → <code>m = 2^14 = 16 384</code> регистров по 6 бит ≈ 12 КБ) выбирают номер регистра. В оставшихся битах считается позиция первой единицы (число ведущих нулей + 1). Если в случайном потоке встретилось 20 нулей подряд, это случается раз на ~2<sup>20</sup> ≈ 1 миллион уникальных элементов. Гармоническое среднее по 16 384 независимым регистрам даёт стандартную ошибку <code>1.04 / √16384 ≈ 0.81%</code> независимо от того, прошло 10 тысяч или 1 миллиард пользователей. Минус HLL: он <strong>не умеет отвечать на вопрос «лайкал ли этот конкретный пользователь»</strong> и не поддерживает удаление элемента.</p>

      <div class="widget-card" id="counterCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор шардирования счётчиков и калькулятор HyperLogLog</div>
            <div class="widget-subtitle">Подберите число шардов N под вирусный пик и сравните память точного Set против HLL</div>
          </div>
          <span class="badge badge-emerald">Contention + HLL Math</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="cntPresets">
            <button type="button" class="preset-btn" data-preset="normal">Обычный пост (200 RPS)</button>
            <button type="button" class="preset-btn" data-preset="viral">Вирусный пост (30k RPS)</button>
            <button type="button" class="preset-btn" data-preset="live">Прямой эфир финала (150k RPS)</button>
            <button type="button" class="preset-btn" data-preset="uniques">100M уникальных зрителей (HLL)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cntWriteQps">Пик записей на 1 горячий пост (RPS)</label>
                <span class="calc-field-val" id="cntWriteQpsVal"></span>
              </div>
              <input type="range" id="cntWriteQps" min="100" max="200000" step="100" value="30000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cntLockMs">Время удержания блокировки строки (мс)</label>
                <span class="calc-field-val" id="cntLockMsVal"></span>
              </div>
              <input type="range" id="cntLockMs" min="0.5" max="10" step="0.5" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cntShards">Число шардов счётчика (N)</label>
                <span class="calc-field-val" id="cntShardsVal"></span>
              </div>
              <input type="range" id="cntShards" min="1" max="256" step="1" value="32" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cntBatch">Размер микро-батча (записей в 1 flush)</label>
                <span class="calc-field-val" id="cntBatchVal"></span>
              </div>
              <input type="range" id="cntBatch" min="1" max="100" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cntUniques">Уникальных пользователей (млн, для HLL)</label>
                <span class="calc-field-val" id="cntUniquesVal"></span>
              </div>
              <input type="range" id="cntUniques" min="1" max="200" step="1" value="50" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cntHllBits">Точность HyperLogLog (бит b → m = 2^b)</label>
                <span class="calc-field-val" id="cntHllBitsVal"></span>
              </div>
              <input type="range" id="cntHllBits" min="10" max="16" step="1" value="14" />
            </div>
          </div>

          <div class="calc-metrics" id="cntMetrics"></div>
          <div class="calc-verdict" id="cntVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="like-idempotency">Идемпотентность: как не засчитать один лайк дважды</h2>
      <p>Шардированный счётчик сам по себе <strong>не помнит, кто уже нажал лайк</strong>. Если пользователь в метро дважды нажал кнопку или мобильный клиент сделал ретрай по таймауту, наивный <code>INCR +1</code> накрутит счётчик дважды. Ещё хуже: когда пользователь откроет пост заново, нужно подсветить красное сердечко («вы уже лайкнули этот пост»).</p>
      <p>Поэтому в реальных соцсетях всегда разделяют <strong>два разных хранилища</strong>:</p>
      <ol>
        <li><strong>Таблица фактов лайков (User-Like State Store):</strong> первичный ключ <code>(user_id, post_id)</code> или <code>(post_id, user_id)</code> в шардированной KV/SQL БД (или графовом кэше вроде Facebook TAO).
          <br/>При запросе <code>PUT /posts/{id}/like</code> сначала выполняется идемпотентная вставка:
          <pre><code>INSERT INTO post_likes (post_id, user_id, created_at)
VALUES ($1, $2, NOW())
ON CONFLICT (post_id, user_id) DO NOTHING
RETURNING 1;</code></pre>
          <strong>Критическое правило:</strong> событие дельты <code>+1</code> отправляется в шардированный счётчик <strong>только если вставка реально изменила 1 строку</strong> (а <code>-1</code> при снятии лайка — только если <code>DELETE</code> реально удалил 1 строку). Это полностью исключает двойной учёт от ретраев и гонок!</li>
        <li><strong>Шардированный агрегат счётчика:</strong> принимает поток подтверждённых дельт <code>(+1 / -1)</code> асинхронно (через Kafka / буфер) и отдаёт итоговое число из кэша. Чтобы пользователь мгновенно видел «+1» после своего клика (Read-Your-Writes) при 2-секундном лаге агрегатора, фронтенд оптимистично прибавляет 1 локально, пока статус лайка уже подтверждён в User-Like Store.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="levels-counter">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Спроектируйте подсистему лайков и счётчиков уникальных просмотров для соцсети со 100M DAU, где 99% постов набирают до 50 лайков, а 0.01% постов звёзд получают 100 000 лайков и 500 000 просмотров в секунду»</strong>.</p>

      <div class="widget-card" id="cntLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как строится гибридная система счётчиков для длинного хвоста и звёзд</div>
          </div>
          <span class="badge badge-violet">Кейс: 100M DAU · 100k лайков/с</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> в таблице <code>posts</code> колонки <code>likes_count</code> и <code>views_count</code>. При лайке транзакция вставляет строку в <code>likes</code> и делает <code>UPDATE posts SET likes_count = likes_count + 1</code>. Для уникальных просмотров — <code>COUNT(DISTINCT user_id)</code> или Redis Set.</p>
            <p><strong>Что упущено:</strong> горячая строка поста звезды положит БД на первых секундах; Redis Set на 50M просмотров одного ролика съест 2 ГБ RAM; нет кэширования сумм.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> полностью ломается на первом же вирусном посте.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> факт лайка пишется в шардированную БД <code>(post_id, user_id)</code>; при успехе событие уходит в Kafka, воркеры обновляют шардированные счётчики в Redis/БД (по 32 шарда на пост) и кэшируют сумму. Уникальные просмотры считаются через Redis HyperLogLog (<code>PFADD / PFCOUNT</code> — 12 КБ на пост).</p>
            <p><strong>Сильные стороны:</strong> снята блокировка горячей строки, обеспечена идемпотентность лайка, выбрана правильная структура для уникальных просмотров.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Но не разобраны проблема горячего шарда в таблице likes по <code>post_id</code>, перерасход 32 шардов на холодных постах и сверка дрейфа счётчиков.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Правильный ключ шардирования для таблицы фактов лайков.</strong> Если шардировать <code>post_likes</code> по <code>post_id</code>, все 100 000 записей/с по посту звезды ударят в один шард БД! Если шардировать по <code>user_id</code> (или <code>hash(user_id, post_id)</code>), запись лайков звезды размажется равномерно по всем шардам кластера, а проверка «лайкнул ли текущий пользователь эти 20 постов ленты» превратится в <strong>один</strong> локальный запрос на шард этого пользователя.</p>
            <p><strong>2. Адаптивные шарды + Micro-Batching + фоновая сверка.</strong> Холодные посты держат 1 счётчик (быстрое чтение); при превышении порога (детектится локальным Count-Min Sketch) включаются N шардов и 1-секундный micro-batching в памяти агрегаторов. Раз в сутки/при расхождении идёт асинхронный reconciliation для исправления мелкого дрейфа, а отрицательные значения от гонки <code>+1/-1</code> зажимаются снизу нулём.</p>
            <p><strong>3. Двухрежимный HyperLogLog и защита Tier-0.</strong> Для постов с &lt; 1 000 просмотров Redis использует разреженное представление HLL (сотни байт вместо 12 КБ), автоматически переходя в плотные 12 КБ на вирусных постах. Счётчики просмотров помечены как Tier-2: при пиковой перегрузке шлюз сбрасывает часть событий просмотров (load shedding), не мешая постингу и лайкам.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Увидел скрытый hot-shard в таблице дедупликации, сэкономил память на длинном хвосте и защитил критический путь.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-counter">5 продакшен-ловушек шардированных счётчиков</h2>
      <div class="accordion-list" id="cntTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Таблица дедупликации <code>post_likes</code> шардирована по <code>post_id</code></span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> вы аккуратно шардировали счётчик на 64 куска, но проверку уникальности <code>INSERT INTO post_likes</code> шардировали по <code>post_id</code>. На посте знаменитости все 100 000 вставок в секунду всё равно бьют в один шард БД и валят его.</p>
            <p><strong>Защита:</strong> шардируйте таблицу фактов лайков по <code>user_id</code> (или составному хешу <code>hash(user_id, post_id)</code>) — и заодно получите мгновенный батч-запрос «какие посты в ленте лайкнул этот пользователь» с одного шарда.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Использование HyperLogLog там, где нужна финансовая точность или удаление</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> HLL имеет стандартную ошибку ~0.81% и не умеет удалять элементы. Если прикрутить HLL к рекламному биллингу (оплата за уникальные показы) или к числу лайков (где можно нажать «снять лайк»), цифры разойдутся с актами сверки.</p>
            <p><strong>Защита:</strong> HLL — для продуктовых метрик и UI-счётчиков просмотров; для денег — неизменяемый журнал событий и точная пакетная дедупликация/сверка.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Отрицательный счётчик из-за переупорядочивания <code>+1</code> и <code>-1</code></span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> пользователь поставил лайк и через секунду убрал его. Событие <code>-1</code> попало в шард #5, а <code>+1</code> задержалось в шарде #12 — пользователь видит «−1 лайк» под новым постом.</p>
            <p><strong>Защита:</strong> суммируйте все шарды при чтении и ограничивайте отображение снизу (<code>max(0, sum)</code>), а на шарде не делайте <code>GREATEST(0, shard_val - 1)</code> — иначе потеряете баланс между разными шардами, когда <code>+1</code> и <code>-1</code> ушли в разные бакеты!</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Дрейф счётчика из-за потери буфера или дублей в очереди</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> при at-least-once доставке из Kafka повторная обработка батча прибавит <code>+500</code> второй раз, а при краше in-memory буфера потеряется <code>+120</code>. За месяцы счётчик может заметно разойтись с реальной таблицей лайков.</p>
            <p><strong>Защита:</strong> для критичных счётчиков — периодическая сверка (reconciliation job) для активных сущностей либо идемпотентный учёт батчей по <code>(partition, offset)</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Потеря Read-Your-Writes раздражает пользователя</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> у поста 0 лайков, пользователь нажал лайк, обновил страницу через 1 секунду и снова увидел «0» (потому что кэш суммы протухает раз в 5 секунд).</p>
            <p><strong>Защита:</strong> на клиенте оптимистично обновлять счётчик; на бэкенде при <code>user_has_liked == true && cached_count == 0</code> отдавать минимум <code>1</code>, а для малых постов (<code>count &lt; 100</code>) не включать длинный кэш суммы.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-counter">Проверка решений: 6 сценариев по шардированным счётчикам</h2>
      <div class="widget-card" id="cntQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Sharded Counters &amp; HyperLogLog</div>
            <div class="widget-subtitle">6 производственных задач по блокировкам, памяти и точности</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="cntQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="cntQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-counter">Практика и первоисточники</h2>
      <p>Откройте заметки (<kbd>N</kbd>) и спроектируйте систему счётчиков для видеохостинга (лайки, дизлайки и уникальные просмотры на 1 млрд видео):</p>
      <ol>
        <li>Посчитайте, сколько памяти займут уникальные просмотры для 100 000 популярных роликов в Redis Set против HyperLogLog.</li>
        <li>Опишите, как предотвратить накрутку лайков при повторных ретраях мобильного приложения в нестабильной сети.</li>
        <li>Объясните, почему нельзя ограничивать значение отдельного шарда снизу нулём (<code>shard = max(0, shard - 1)</code>), если <code>+1</code> и <code>-1</code> попадают в случайные шарды.</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Philippe Flajolet et al. — «HyperLogLog: the analysis of a near-optimal cardinality estimation algorithm» (2007)</strong> — оригинальная работа по алгоритму HLL и выводу формулы ошибки <code>1.04 / √m</code>.</li>
        <li><strong>Redis Documentation — HyperLogLog internals (PFADD / PFCOUNT / PFMERGE)</strong> — разреженное и плотное представление за 12 КБ.</li>
        <li><strong>Graham Cormode, S. Muthukrishnan — «An Improved Data Stream Summary: The Count-Min Sketch» (2005)</strong> — поиск горячих ключей и частот в потоке за сублинейную память.</li>
        <li><strong>Twitter Engineering — «Rainbird: Real-time Analytics &amp; Distributed Counting at Scale»</strong> — практический опыт потокового агрегирования счётчиков.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Architecture Inspector */
    const nodes = {
      client: {
        title: 'Клиент (Мобилка / Web)',
        latency: 'Оптимистичный +1 в UI за 0 мс',
        role: 'Отправляет идемпотентный PUT /like или событие просмотра; отображает мгновенный отклик до обновления асинхронного кэша.',
        failure: 'Повторная отправка PUT /like при таймауте сети способна дважды увеличить счётчик без дедупликации.',
        mitigation: 'Идемпотентный API (PUT вместо слепого POST /increment) + проверка факта в User-Like Store.'
      },
      api: {
        title: 'Counter API (Deduplication + Adaptive Router)',
        latency: 'p50: 3–8 мс на запись факта + отправку дельты',
        role: 'Проверяет новизну лайка в User-Like Store, отслеживает горячие post_id (Count-Min Sketch) и решает, сколько шардов N использовать.',
        failure: 'Отказ кэша или синхронный пересчёт SUM по 128 шардам на каждый GET кладёт базу на чтении.',
        mitigation: 'Кэшировать сумму с TTL 1–5 с + singleflight; просмотры защищать load shedding как Tier-2.'
      },
      userstate: {
        title: 'User-Like State Store',
        latency: 'p50: 2–5 мс (шардирование по user_id)',
        role: 'Хранит точный факт (user_id, post_id) для дедупликации лайков и подсветки «лайкнуто» в ленте.',
        failure: 'Шардирование по post_id создаёт горячую точку на вирусном посте знаменитости.',
        mitigation: 'Шардирование по user_id (или hash(user_id, post_id)): записи звезды равномерно размазываются по всем узлам.'
      },
      buffer: {
        title: 'Write Buffer / Kafka + Micro-Batching',
        latency: 'Флаш агрегированных дельт каждые 0.5–2 с',
        role: 'Схлопывает тысячи одиночных +1 в один батч (+412) перед записью в шардированный счётчик.',
        failure: 'Краш инстанса теряет до 1 с невыгруженного RAM-буфера.',
        mitigation: 'Для просмотров/лайков 1 с буфера допустима; при необходимости надёжности писать события в Kafka и батчить в консьюмере до commit offset.'
      },
      hll: {
        title: 'HyperLogLog (Уникальные просмотры)',
        latency: 'PFADD / PFCOUNT < 0.5 мс · ровно 12 КБ на пост',
        role: 'Считает число уникальных зрителей с ошибкой ~0.81% и позволяет объединять окна (PFMERGE) за микросекунды.',
        failure: 'Нельзя удалить элемент и нельзя использовать для финансового биллинга без сверки.',
        mitigation: 'Использовать для UI-счётчиков уникальных просмотров и оперативной аналитики; для денег — точный журнал событий.'
      },
      shardeddb: {
        title: 'Sharded Counters (post_id#0 .. #N-1)',
        latency: 'Конкуренция снижена в N раз',
        role: 'Распределяет инкременты одного горячего поста по N независимым строкам/ключам.',
        failure: 'Фиксированные N=128 для всех 500M холодных постов раздувают хранилище в 100× и замедляют чтение.',
        mitigation: 'Адаптивный рост N (1 → 8 → 32 → 128) только для горячих постов.'
      },
      compactor: {
        title: 'Background Compactor (Свёртка N → 1)',
        latency: 'Фоновый процесс для остывших постов',
        role: 'Сворачивает 128 шардов остывшего поста обратно в 1 строку и периодически сверяет дрейф с таблицей фактов.',
        failure: 'Наивное удаление шарда во время активных записей теряет часть дельт.',
        mitigation: 'Сворачивать только посты без записей за последние N часов либо переводить шард в режим drain перед удалением.'
      },
      readcache: {
        title: 'Read Cache (Суммарный счётчик)',
        latency: 'p50: 0.5–1.5 мс (99% чтений без SUM по N шардам)',
        role: 'Хранит предвычисленную сумму по N шардам на короткий TTL (1–5 с) или обновляется пушем от агрегатора.',
        failure: 'Cache Stampede при истечении TTL популярного поста отправляет тысячи SUM-запросов в БД одновременно.',
        mitigation: 'Singleflight / probabilistic early expiration или фоновое обновление кэша самим агрегатором (push-обновление).'
      },
      edgeflag: {
        title: 'Read-Your-Writes Слой',
        latency: 'Мгновенная консистентность для автора клика',
        role: 'Гарантирует, что пользователь сразу видит свой лайк, даже пока асинхронный счётчик догоняет за 1–2 с.',
        failure: 'Обновление страницы показывает «0 лайков» при красном сердечке.',
        mitigation: 'Локальный оптимистичный стейт + правило на чтении: если user_liked = true, показывать max(1, cached_count).'
      }
    };

    const insp = rootEl.querySelector('#counterInspector');
    const svgNodes = rootEl.querySelectorAll('#counterArchWidget .svg-node');
    function renderNode(key) {
      const info = nodes[key];
      if (!info || !insp) return;
      svgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      insp.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Как ломается в продакшене</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерная защита</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }
    svgNodes.forEach((n) => {
      n.addEventListener('click', () => renderNode(n.dataset.node));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderNode(n.dataset.node);
        }
      });
    });
    renderNode('client');

    /* 2. Sharded Counter Contention & HyperLogLog Calculator */
    const presets = {
      normal: { qps: 200, lock: 2, shards: 1, batch: 1, uniq: 1, bits: 14 },
      viral: { qps: 30000, lock: 2, shards: 32, batch: 10, uniq: 20, bits: 14 },
      live: { qps: 150000, lock: 2, shards: 64, batch: 25, uniq: 50, bits: 14 },
      uniques: { qps: 50000, lock: 1.5, shards: 32, batch: 20, uniq: 100, bits: 14 }
    };

    const els = {
      qps: rootEl.querySelector('#cntWriteQps'),
      lock: rootEl.querySelector('#cntLockMs'),
      shards: rootEl.querySelector('#cntShards'),
      batch: rootEl.querySelector('#cntBatch'),
      uniq: rootEl.querySelector('#cntUniques'),
      bits: rootEl.querySelector('#cntHllBits'),
      qpsVal: rootEl.querySelector('#cntWriteQpsVal'),
      lockVal: rootEl.querySelector('#cntLockMsVal'),
      shardsVal: rootEl.querySelector('#cntShardsVal'),
      batchVal: rootEl.querySelector('#cntBatchVal'),
      uniqVal: rootEl.querySelector('#cntUniquesVal'),
      bitsVal: rootEl.querySelector('#cntHllBitsVal'),
      metrics: rootEl.querySelector('#cntMetrics'),
      verdict: rootEl.querySelector('#cntVerdict')
    };

    function recalc() {
      if (!els.qps) return;
      const writeQps = Number(els.qps.value);
      const lockMs = Number(els.lock.value);
      const shards = Number(els.shards.value);
      const batchSize = Number(els.batch.value);
      const uniqM = Number(els.uniq.value);
      const hllBits = Number(els.bits.value);

      const m = Math.pow(2, hllBits);
      els.qpsVal.textContent = writeQps >= 1000 ? `${(writeQps / 1000).toFixed(1)}k RPS` : `${writeQps} RPS`;
      els.lockVal.textContent = `${lockMs} мс`;
      els.shardsVal.textContent = `N = ${shards}`;
      els.batchVal.textContent = `×${batchSize}`;
      els.uniqVal.textContent = `${uniqM}M юзеров`;
      els.bitsVal.textContent = `b=${hllBits} (${m.toLocaleString('ru-RU')} рег.)`;

      // Effective DB updates per second after batching
      const effectiveUpdates = writeQps / batchSize;
      const maxOneRowQps = 1000 / lockMs;
      const perShardQps = effectiveUpdates / shards;
      const lockUtilPct = (perShardQps / maxOneRowQps) * 100;
      const recommendedShards = Math.max(1, Math.ceil(effectiveUpdates / (maxOneRowQps * 0.7)));

      // Memory comparison for unique viewers
      // Exact HashSet / Redis Set ~ 40 bytes/entry (int64 + pointer/bucket overhead)
      const exactSetGB = (uniqM * 1e6 * 40) / 1e9;
      // HLL: 6 bits per register in Redis
      const hllKB = (m * 6) / (8 * 1024);
      const hllErrPct = (1.04 / Math.sqrt(m)) * 100;
      const compressionRatio = Math.round((exactSetGB * 1e6) / hllKB);

      const utilColor = lockUtilPct > 95 ? 'var(--rose)' : lockUtilPct > 70 ? 'var(--amber)' : 'var(--emerald)';

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Записей в 1 шард БД</div>
          <div class="metric-value">${perShardQps >= 1000 ? (perShardQps / 1000).toFixed(1) + 'k' : Math.round(perShardQps)} / с</div>
          <div class="metric-hint">потолок 1 строки: ${Math.round(maxOneRowQps)} / с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Загрузка блокировки шарда</div>
          <div class="metric-value" style="color: ${utilColor};">${lockUtilPct > 999 ? '> 999' : Math.round(lockUtilPct)}%</div>
          <div class="metric-hint">рекомендуемый N ≥ ${recommendedShards}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Стоимость холодного чтения</div>
          <div class="metric-value">${shards} строк</div>
          <div class="metric-hint">SUM по N шардам при промахе кэша</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Точный HashSet (${uniqM}M ID)</div>
          <div class="metric-value" style="color: var(--rose);">${exactSetGB.toFixed(2)} ГБ</div>
          <div class="metric-hint">на ОДИН вирусный пост!</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">HyperLogLog (b=${hllBits})</div>
          <div class="metric-value" style="color: var(--emerald);">${hllKB.toFixed(1)} КБ</div>
          <div class="metric-hint">экономия памяти в ~${compressionRatio.toLocaleString('ru-RU')}×</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Стандартная ошибка HLL</div>
          <div class="metric-value">±${hllErrPct.toFixed(2)}%</div>
          <div class="metric-hint">±${Math.round((uniqM * 1e6 * hllErrPct) / 100).toLocaleString('ru-RU')} на ${uniqM}M</div>
        </div>
      `;

      const notes = [];
      if (lockUtilPct > 90) {
        notes.push(`<strong>Перегрузка блокировок!</strong> Загрузка каждого шарда ${Math.round(lockUtilPct)}% — очереди транзакций положат БД. Поднимите число шардов N минимум до ${recommendedShards} или увеличьте микро-батчинг (сейчас ×${batchSize}).`);
      } else if (shards > recommendedShards * 4 && shards > 8) {
        notes.push(`Шардов (${shards}) сильно больше необходимого (${recommendedShards}) — вы переплачиваете на каждом чтении SUM. Применяйте адаптивное шардирование: держите N=1 для холодных постов и расширяйте только горячие.`);
      } else {
        notes.push(`Конкуренция на запись под контролем (${Math.round(lockUtilPct)}% от потолка строки). Обязательно кэшируйте сумму N шардов на 1–5 с с singleflight.`);
      }
      notes.push(`Для ${uniqM}M уникальных зрителей HyperLogLog (b=${hllBits}) требует всего ${hllKB.toFixed(1)} КБ вместо ${exactSetGB.toFixed(2)} ГБ у HashSet при ошибке ±${hllErrPct.toFixed(2)}%.`);
      els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['qps', 'lock', 'shards', 'batch', 'uniq', 'bits'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalc);
    });
    rootEl.querySelectorAll('#cntPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.qps.value = p.qps;
        els.lock.value = p.lock;
        els.shards.value = p.shards;
        els.batch.value = p.batch;
        els.uniq.value = p.uniq;
        els.bits.value = p.bits;
        recalc();
      });
    });
    recalc();

    /* 3. Level Tabs & Accordion */
    const tabsWidget = rootEl.querySelector('#cntLevelTabs');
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

    rootEl.querySelectorAll('#cntTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. Транзакция UPDATE posts SET likes = likes + 1 WHERE id = 42 держит блокировку строки 2 мс. Сервер имеет 64 ядра CPU. Сколько лайков в секунду максимум выдержит этот один пост?',
        options: [
          'Не более ~500 лайков/с — все 64 ядра будут ждать последовательно освобождения одной row-level блокировки',
          '32 000 лайков/с (500 × 64 ядра)',
          'Ограничено только скоростью NVMe (100 000 IOPS)',
          'Бесконечно, если включён MVCC'
        ],
        answer: 0,
        explanation: 'MVCC не отменяет эксклюзивную блокировку записи на одну и ту же строку. 1000 мс / 2 мс = 500 последовательных обновлений/с независимо от числа ядер CPU.'
      },
      {
        q: '2. Вы разбили счётчик лайков на N=64 шарда. В какой ситуации фиксированные N=64 для ВСЕХ постов в системе станут проблемой?',
        options: [
          'На вирусном посте знаменитости',
          'При использовании Redis вместо PostgreSQL',
          'Ни в какой — 64 всегда лучше 1',
          'На 99% обычных постов с 3 лайками: таблица раздуется в 64 раза, а каждое холодное чтение будет собирать 64 строки вместо 1'
        ],
        answer: 3,
        explanation: 'Поэтому используют адаптивное шардирование: новые посты стартуют с N=1 и расширяются до 8/32/128 только при росте частоты записей.'
      },
      {
        q: '3. Почему в шардированном счётчике с поддержкой снятия лайка (-1) НЕЛЬЗЯ ограничивать значение отдельного шарда снизу нулём (shard = GREATEST(0, shard - 1))?',
        options: [
          'SQL не поддерживает GREATEST',
          'Потому что +1 мог попасть в шард #3 (итог 1), а -1 в шард #7 (итог 0 вместо -1) — сумма шардов останется 1 вместо реального 0 и счётчик начнёт бесконечно расти вверх',
          'Это замедлит работу HyperLogLog',
          'Это приведёт к deadlock в БД'
        ],
        answer: 1,
        explanation: 'Отдельные шарды обязаны принимать отрицательные значения, чтобы баланс дельт сходился в сумме. Ограничивать max(0, sum) можно только на итоговой сумме при отображении.'
      },
      {
        q: '4. Нужно показать счётчик уникальных зрителей под каждым из 10 млн видео. Для какого требования HyperLogLog (12 КБ, ошибка 0.81%) НЕ подойдёт?',
        options: [
          'Показать в интерфейсе «Посмотрели ~12.4 млн человек»',
          'Объединить уникальных зрителей за 7 дней через PFMERGE',
          'Проверить, смотрел ли конкретный user_id = 777 это видео, или выставить точный счёт рекламодателю за каждый уникальный показ',
          'Уложиться в фиксированный бюджет RAM независимо от вирусности ролика'
        ],
        answer: 2,
        explanation: 'HyperLogLog не отвечает на вопрос принадлежности (SISMEMBER), не поддерживает удаление и имеет погрешность ~0.81%, недопустимую для биллинга.'
      },
      {
        q: '5. Как гарантировать, что двойной клик или сетевой ретрай мобильного приложения не засчитает лайк дважды в асинхронном шардированном счётчике?',
        options: [
          'Сначала сделать идемпотентную вставку в таблицу фактов (user_id, post_id) с ON CONFLICT DO NOTHING и отправлять дельту +1 в счётчик только если реально вставилась новая строка',
          'Отключить ретраи в мобильном приложении',
          'Положить user_id в HyperLogLog',
          'Увеличить число шардов счётчика до 256'
        ],
        answer: 0,
        explanation: 'Шардированный счётчик хранит только сумму. Источником истины для дедупликации служит таблица фактов (user_id, post_id), шардированная по user_id.'
      },
      {
        q: '6. Какая структура данных за фиксированные десятки килобайт в памяти позволяет в реальном времени находить «горячие» посты (heavy hitters), чтобы вовремя включать для них адаптивное шардирование?',
        options: [
          'B-Tree индекс в PostgreSQL',
          'Merkle Tree',
          'Write-Ahead Log',
          'Count-Min Sketch'
        ],
        answer: 3,
        explanation: 'Count-Min Sketch оценивает частоту любого ключа в потоке за O(1) времени и малую память; он может слегка завысить оценку (ложное срабатывание), но никогда не занизит (не пропустит горячий ключ).'
      }
    ];

    const quizContainer = rootEl.querySelector('#cntQuizContainer');
    const quizResetBtn = rootEl.querySelector('#cntQuizReset');
    const answers = {};
    function renderQuiz() {
      if (!quizContainer) return;
      const answeredCount = Object.keys(answers).length;
      const correctCount = Object.entries(answers).filter(([i, c]) => quizData[Number(i)].answer === c).length;
      quizContainer.innerHTML =
        quizData
          .map((item, qIdx) => {
            const chosen = answers[qIdx];
            const isAnswered = chosen !== undefined;
            const opts = item.options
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
                <div class="quiz-options">${opts}</div>
                <div class="quiz-feedback ${isAnswered ? 'visible' : ''}">
                  <strong>${isAnswered && chosen === item.answer ? 'Верно.' : 'Не совсем.'}</strong> ${item.explanation}
                </div>
              </div>
            `;
          })
          .join('') +
        `<div class="quiz-score-bar"><span>Отвечено: ${answeredCount} / ${quizData.length}</span><span>Верных решений: ${correctCount} / ${quizData.length}</span></div>`;

      quizContainer.querySelectorAll('.quiz-opt:not([disabled])').forEach((btn) => {
        btn.addEventListener('click', () => {
          answers[Number(btn.dataset.q)] = Number(btn.dataset.o);
          renderQuiz();
        });
      });
    }
    if (quizResetBtn) {
      quizResetBtn.addEventListener('click', () => {
        Object.keys(answers).forEach((k) => delete answers[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    const practiceBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceBtn) {
      practiceBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
