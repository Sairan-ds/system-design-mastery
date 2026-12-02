window.SD_LESSONS['01-system-design-mindset'] = {
  lead: 'Чтобы спроектировать систему, сначала фиксируют ограничения: бюджет задержки, деньги, допустимую цену ошибки и то, что сломается первым под пиковой нагрузкой.',
  html: `
    <section class="lesson-section">
      <h2 id="what-is-sd">Системный дизайн — это работа с ограничениями</h2>
      <p>Частая ошибка при подготовке к System Design: заучивать готовые схемы вроде «для чата бери WebSocket и Cassandra, для ленты ставь Redis, для всего остального добавь Kafka». На простых задачах уровня Senior это ещё проходит. На уровне Staff и в продакшене такой подход разваливается в первые пять минут.</p>
      <p>У одной и той же продуктовой задачи бывают совершенно разные архитектуры. Возьмём сервис коротких ссылок:</p>
      <ul>
        <li>Если это внутренний инструмент компании на 50 запросов в секунду, ему хватит одного экземпляра PostgreSQL, пары контейнеров с приложением и резервной копии раз в сутки. Кластер Cassandra здесь принесёт только счета за серверы и ночные дежурства.</li>
        <li>Если это публичный сервис на 200 000 переходов в секунду с аналитикой кликов по странам, один узел БД захлебнётся в соединениях и блокировках записи. Понадобятся многоуровневое кэширование, разделение путей чтения и аналитики и защита от ботов.</li>
      </ul>
      <p>Слова «спроектируйте сервис X» сами по себе ничего не значат. Архитектура появляется только в тот момент, когда вы фиксируете ограничения и выбираете, чем готовы пожертвовать. В продакшене любая система зажата между четырьмя осями:</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Ось ограничений</th>
              <th>О чём спрашивает инженер</th>
              <th>Типичный компромисс</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Время ответа и пропускная способность</strong></td>
              <td>Какой p99 допустим? Насколько рваные пики трафика?</td>
              <td>Кэши и асинхронность ускоряют ответ, но приносят устаревшие данные и сложную отладку.</td>
            </tr>
            <tr>
              <td><strong>Согласованность и сохранность</strong></td>
              <td>Можно ли потерять 0,1% событий или показать счётчик с задержкой 5 секунд?</td>
              <td>Строгая согласованность (linearizability) стоит сетевых раундтрипов и снижает доступность при разрыве связи.</td>
            </tr>
            <tr>
              <td><strong>Деньги и железо</strong></td>
              <td>Сколько стоит хранение 1 ТБ, перенос трафика между зонами доступности и аренда GPU?</td>
              <td>3-кратная репликация проще, но Erasure Coding экономит вдвое больше дисков на петабайтах.</td>
            </tr>
            <tr>
              <td><strong>Сложность эксплуатации</strong></td>
              <td>Сколько человек будут дежурить за этой системой в три часа ночи?</td>
              <td>Знакомый команде PostgreSQL с продуманным шардированием часто надёжнее экзотической БД, которую никто не умеет чинить.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Принцип уровня Staff</div>
        <p>Никогда не вводите компонент на схему без объяснения, какую конкретную проблему он снимает и какую новую проблему приносит взамен. Кэш ускоряет чтение, но добавляет инвалидацию и риск обрушить базу при холодном старте. Очередь сглаживает пики, но приносит дубли, переупорядочивание и лаг обработки.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Как отвечают Middle, Senior и Staff на одну задачу</h2>
      <p>Разницу между грейдами проще увидеть на конкретном примере, чем по общим описаниям. Представьте постановку на интервью: <strong>«Спроектируйте систему учёта и отображения просмотров карточек товаров на крупном маркетплейсе»</strong>. Посмотрите, как меняется глубина рассуждений от L4 к L6.</p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Переключайте уровни, чтобы увидеть, на что смотрит интервьюер</div>
          </div>
          <span class="badge badge-violet">Кейс: просмотры товаров</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> клиент открывает карточку, шлёт <code>POST /items/{id}/view</code>. Бэкенд делает <code>UPDATE items SET views = views + 1 WHERE id = $1</code> в PostgreSQL. Чтобы карточка открывалась быстрее, поверх таблицы добавляют Redis с кэшированием на 5 минут.</p>
            <p><strong>Что упущено:</strong> при распродаже 10 000 человек одновременно откроют один популярный смартфон. Все 10 000 транзакций встанут в очередь на блокировку одной строки в PostgreSQL. Пул соединений базы закончится за пару секунд, и вместе со счётчиком просмотров ляжет оформление заказов.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> функционально верно для пет-проекта, но не учитывает конкурентную запись, изоляцию отказов и масштаб.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> запись просмотров отделена от показа карточки. Фронтенд отправляет событие асинхронно в отдельный сервис сбора, тот пишет в Kafka (партиционирование по <code>item_id</code>). Воркеры вычитывают пачки событий раз в несколько секунд, суммируют дельты в памяти и обновляют счётчики в ClickHouse или шардированном хранилище. Чтение идёт из Redis с коротким TTL.</p>
            <p><strong>Сильные стороны:</strong> снята блокировка горячей строки в основной БД, чтение и запись развязаны, есть буфер на случай пиков, продумано горизонтальное масштабирование.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> крепкий Senior. Система выдержит нагрузку, но почти не затронуты продуктовая точность, защита от ботов, перекос партиций и деградация.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Сначала уточняет бизнес-смысл цифры.</strong> Если счётчик нужен только покупателю («товар смотрели ~12 тыс. раз»), допустимы погрешность 1–2% и задержка 30 секунд. Если по просмотрам списывается рекламный бюджет продавцов, нужны дедупликация, аудит, защита от скликивания и неизменяемый журнал событий. Это две разные системы с разной ценой.</p>
            <p><strong>2. Замечает скрытую ловушку партиционирования.</strong> Если партиционировать Kafka строго по <code>item_id</code>, один вирусный товар положит конкретную партицию и её консьюмера (hot partition). Вместо этого на узлах приёма делают предварительную агрегацию в памяти со сбросом батчами каждые 2–5 секунд по ключу <code>item_id + shard_salt</code> либо распределяют события случайно и сворачивают их на следующем шаге.</p>
            <p><strong>3. Защищает критический путь.</strong> Карточка товара и покупка относятся к Tier-0, а просмотры к Tier-2. При перегрузке сборщика клиент или edge-прокси молча отбрасывает события просмотров (load shedding), не тратя ретраи и не нагружая сеть.</p>
            <p><strong>4. Считает стоимость и жизненный цикл данных.</strong> Сырые события хранятся в холодном объектном хранилище 7–30 дней для пересчёта и антифрода, в горячей БД лежат только минутные и суточные агрегаты. Продумана дедупликация повторных обновлений страницы (например, окно по <code>user_id / device_hash</code> через HyperLogLog для уникальных просмотров).</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> явный Staff-сигнал. Инженер связывает архитектуру с бизнесом, видит перекосы нагрузки до их появления и управляет радиусом поражения при сбоях.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="reshaded">Фреймворк RESHADED на 45-минутном интервью</h2>
      <p>На реальной работе проектирование занимает недели: вы читаете метрики, пишете RFC, спорите с командой и проводите нагрузочные тесты. На собеседовании всё это сжато в 45 минут. Чтобы не утонуть в деталях в первые десять минут и не остаться без схемы к концу встречи, в программе <em>Grokking Modern System Design</em> используют структуру <strong>RESHADED</strong>.</p>
      <p>Нажмите на любой этап ниже, чтобы увидеть тайминг, конкретную цель, сильные ходы и ошибки.</p>

      <div class="widget-card" id="reshadedWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Таймлайн 45-минутного интервью по RESHADED</div>
            <div class="widget-subtitle">Кликните по букве этапа, чтобы открыть разбор</div>
          </div>
          <span class="badge badge-accent" id="reshadedTotalBadge">Всего: 45 мин</span>
        </div>
        <div class="widget-body">
          <div class="timeline-track" id="reshadedTrack"></div>
          <div class="timeline-detail" id="reshadedDetail"></div>
        </div>
      </div>

      <div class="callout callout-note">
        <div class="callout-title">Когда отступать от фреймворка</div>
        <p>Фреймворк задаёт порядок мысли, но подстраиваться под собеседника важнее. Если интервьюер сам говорит «давай пропустим расчёт объёма диска и сразу разберём, как не продать один билет дважды», немедленно переходите к его вопросу. На грейде L6 умение управлять временем и вовремя отбрасывать второстепенное ценится выше, чем аккуратное заполнение всех восьми пунктов.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="request-anatomy">Анатомия одного запроса и бюджет задержки</h2>
      <p>Часто кандидаты отрываются от физики железа и сети. На доске обещают, что лента новостей откроется за 50 миллисекунд, хотя запрос последовательно проходит через шесть микросервисов в разных дата-центрах и два синхронных похода в базу.</p>
      <p>Прежде чем проектировать сложные распределённые алгоритмы, нужно чувствовать путь обычного HTTP-запроса и понимать, где в нём рождается задержка и где прячутся точки отказа. Нажмите на любой узел схемы, чтобы разобрать его показатели и типичные аварии.</p>

      <div class="widget-card" id="archDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Путь запроса и бюджет задержки (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому компоненту, чтобы увидеть разбор p50 / p99 и рисков</div>
          </div>
          <span class="badge badge-emerald">Цель SLO: p99 &lt; 250 мс</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 260" role="img" aria-label="Схема прохождения HTTP-запроса через компоненты распределённой системы">
              <defs>
                <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <!-- Arrows -->
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="70" x2="152" y2="70" marker-end="url(#arrowhead)" />
                <line class="svg-arrow" x1="252" y1="70" x2="292" y2="70" marker-end="url(#arrowhead)" />
                <line class="svg-arrow" x1="402" y1="70" x2="442" y2="70" marker-end="url(#arrowhead)" />
                <line class="svg-arrow" x1="552" y1="70" x2="592" y2="70" marker-end="url(#arrowhead)" />
                <!-- Branch from App to Cache / DB / Queue -->
                <path class="svg-arrow" d="M 655 104 L 655 154" marker-end="url(#arrowhead)" />
                <path class="svg-arrow" d="M 630 104 L 630 132 L 495 132 L 495 154" marker-end="url(#arrowhead)" />
                <path class="svg-arrow" d="M 680 104 L 680 132 L 760 132 L 760 154" marker-end="url(#arrowhead)" stroke-dasharray="4 4" />
              </g>

              <!-- Row 1: Client -> DNS -> Edge/LB -> Gateway -> App -->
              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="12" y="36" width="100" height="68" rx="10" />
                <text class="node-label" x="62" y="65" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="62" y="84" text-anchor="middle">Мобилка / Web</text>
              </g>

              <g class="svg-node" data-node="dns" tabindex="0">
                <rect x="154" y="36" width="98" height="68" rx="10" />
                <text class="node-label" x="203" y="65" text-anchor="middle">DNS / Geo</text>
                <text class="node-sub" x="203" y="84" text-anchor="middle">0–45 мс</text>
              </g>

              <g class="svg-node" data-node="edge" tabindex="0">
                <rect x="294" y="36" width="108" height="68" rx="10" />
                <text class="node-label" x="348" y="65" text-anchor="middle">Edge / L4 LB</text>
                <text class="node-sub" x="348" y="84" text-anchor="middle">TLS + 15–60 мс</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="444" y="36" width="108" height="68" rx="10" />
                <text class="node-label" x="498" y="65" text-anchor="middle">L7 Gateway</text>
                <text class="node-sub" x="498" y="84" text-anchor="middle">Auth / Limits</text>
              </g>

              <g class="svg-node" data-node="app" tabindex="0">
                <rect x="594" y="36" width="122" height="68" rx="10" />
                <text class="node-label" x="655" y="65" text-anchor="middle">App Service</text>
                <text class="node-sub" x="655" y="84" text-anchor="middle">Бизнес-логика</text>
              </g>

              <!-- Row 2: Cache, DB, Async Queue -->
              <g class="svg-node" data-node="cache" tabindex="0">
                <rect x="435" y="156" width="120" height="68" rx="10" />
                <text class="node-label" x="495" y="185" text-anchor="middle">Redis Cache</text>
                <text class="node-sub" x="495" y="204" text-anchor="middle">0.5–3 мс</text>
              </g>

              <g class="svg-node" data-node="db" tabindex="0">
                <rect x="595" y="156" width="120" height="68" rx="10" />
                <text class="node-label" x="655" y="185" text-anchor="middle">Primary DB</text>
                <text class="node-sub" x="655" y="204" text-anchor="middle">3–40 мс</text>
              </g>

              <g class="svg-node" data-node="queue" tabindex="0">
                <rect x="728" y="156" width="84" height="68" rx="10" />
                <text class="node-label" x="770" y="185" text-anchor="middle">Kafka</text>
                <text class="node-sub" x="770" y="204" text-anchor="middle">Async</text>
              </g>
            </svg>
          </div>

          <div class="diagram-inspector" id="diagramInspector"></div>
        </div>
      </div>

      <h3>Почему среднее время ответа врёт: математика p99</h3>
      <p>Среднее арифметическое скрывает проблемы. Если 99 запросов выполнились за 10 мс, а 1 запрос завис на 2 секунды, среднее составит около 30 мс — на дашборде всё выглядит зелёным. В реальности каждый сотый запрос ждёт две секунды.</p>
      <p>Ещё хуже ситуация в микросервисной архитектуре с веерными запросами (fan-out). Предположим, страница заказа параллельно опрашивает 20 бэкенд-сервисов, и у каждого из них отличный p99 — 99% запросов укладываются в 40 мс, а 1% тормозит до секунды. Какова вероятность, что <em>хотя бы один</em> из 20 вызовов попадёт в медленный 1% и задержит всю страницу?</p>
      <pre><code>P(все 20 быстрые)      = 0.99 ^ 20 ≈ 0.818 (81.8%)
P(хотя бы 1 медленный) = 1 - 0.818 ≈ 0.182 (18.2%)</code></pre>
      <p>При 20 параллельных вызовах уже почти <strong>каждый пятый пользователь</strong> (18,2%) поймает хвостовую задержку. При 100 вызовах в хвост попадёт 63% запросов. Именно поэтому в статье Джеффа Дина <em>The Tail at Scale</em> описаны специальные приёмы: жёсткие бюджеты таймаутов (deadline propagation), спекулятивные повторные запросы (hedged requests) для идемпотентных чтений и деградация необязательных блоков страницы.</p>
    </section>

    <section class="lesson-section">
      <h2 id="estimation-sandbox">Расчёты на салфетке: цифры, которые меняют архитектуру</h2>
      <p>Кандидаты часто тратят пять минут на умножение байтов, выписывают «нам нужно 14,3 ТБ за 5 лет» и больше никогда не возвращаются к этому числу. Такой расчёт не приносит пользы. Расчёт нужен ровно для того, чтобы ответить на четыре архитектурных вопроса:</p>
      <ol>
        <li>Поместятся ли данные (или хотя бы горячие индексы) на одном сервере, или придётся шардировать?</li>
        <li>Упрёмся ли мы в число записей на диск (IOPS), в память, в CPU или в сетевую карту?</li>
        <li>Нужен ли кэш перед базой, и какой объём RAM потребуется для 80–90% попаданий?</li>
        <li>Какой запас мощности закладывать под пики (обычно x3–x5 к среднему, для флеш-распродаж и пушей — x10–x50)?</li>
      </ol>

      <h3>Базовые ориентиры, которые стоит знать наизусть</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Величина</th>
              <th>Ориентир</th>
              <th>Зачем помнить</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Секунд в сутках</td>
              <td class="mono">86 400 ≈ 10<sup>5</sup></td>
              <td>Делите суточное число событий на 10<sup>5</sup> — мгновенно получаете средний QPS.</td>
            </tr>
            <tr>
              <td>Секунд в году</td>
              <td class="mono">3.15 × 10<sup>7</sup> ≈ 3 × 10<sup>7</sup></td>
              <td>Быстрая оценка объёма логов и таблиц на горизонте 1–5 лет.</td>
            </tr>
            <tr>
              <td>Чтение из RAM / Redis в одном AZ</td>
              <td class="mono">~0.1 мкс (RAM) / 0.5–1.5 мс (Redis по сети)</td>
              <td>Сеть внутри дата-центра на порядки медленнее локальной памяти.</td>
            </tr>
            <tr>
              <td>Случайное чтение с NVMe SSD</td>
              <td class="mono">~50–150 мкс</td>
              <td>Современный NVMe тянет сотни тысяч IOPS, но fsync и конкуренция всё равно ограничивают запись.</td>
            </tr>
            <tr>
              <td>RTT внутри региона / между континентами</td>
              <td class="mono">~0.5–2 мс / 80–150 мс</td>
              <td>Скорость света не обойти: синхронный кворум между США и Европой автоматически добавит ~100 мс.</td>
            </tr>
            <tr>
              <td>Один сильный узел PostgreSQL (OLTP)</td>
              <td class="mono">~5–15k write TPS / 30–80k simple reads</td>
              <td>Даёт здравый смысл: на 500 write TPS шардинг не нужен, на 100 000 write TPS — обязателен.</td>
            </tr>
            <tr>
              <td>Один узел Redis</td>
              <td class="mono">~80–150k простых команд/с</td>
              <td>Ограничен одним потоком исполнения команд и сетевым I/O; тяжёлые команды вроде <code>KEYS *</code> блокируют всех.</td>
            </tr>
            <tr>
              <td>Сетевой канал 10 Gbps</td>
              <td class="mono">~1.25 ГБ/с (реально ~800–900 МБ/с)</td>
              <td>В медиа-сервисах (видео, картинки) сеть кончается раньше CPU и дисков.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="calcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Песочница Back-of-the-Envelope</div>
            <div class="widget-subtitle">Подвигайте параметры или выберите пресет — посмотрите, где меняется архитектура</div>
          </div>
          <span class="badge badge-accent">Интерактивный расчёт</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="calcPresets">
            <button type="button" class="preset-btn" data-preset="b2b">B2B SaaS (50K DAU)</button>
            <button type="button" class="preset-btn" data-preset="tinyurl">TinyURL (50M DAU)</button>
            <button type="button" class="preset-btn" data-preset="marketplace">Маркетплейс (20M DAU)</button>
            <button type="button" class="preset-btn" data-preset="social">Соцсеть уровня X (200M DAU)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="calcDau">Активных пользователей в день (DAU)</label>
                <span class="calc-field-val" id="calcDauVal"></span>
              </div>
              <input type="range" id="calcDau" min="1" max="500" step="1" value="20" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="calcWritesPerUser">Записей на пользователя в день</label>
                <span class="calc-field-val" id="calcWritesVal"></span>
              </div>
              <input type="range" id="calcWritesPerUser" min="1" max="50" step="1" value="4" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="calcReadRatio">Соотношение Чтение : Запись</label>
                <span class="calc-field-val" id="calcReadRatioVal"></span>
              </div>
              <input type="range" id="calcReadRatio" min="1" max="100" step="1" value="20" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="calcPeak">Пиковый коэффициент (к среднему)</label>
                <span class="calc-field-val" id="calcPeakVal"></span>
              </div>
              <input type="range" id="calcPeak" min="2" max="20" step="1" value="4" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="calcPayload">Размер одной записи (КБ)</label>
                <span class="calc-field-val" id="calcPayloadVal"></span>
              </div>
              <input type="range" id="calcPayload" min="0.5" max="100" step="0.5" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="calcRepl">Фактор репликации (RF)</label>
                <span class="calc-field-val" id="calcReplVal"></span>
              </div>
              <input type="range" id="calcRepl" min="1" max="5" step="1" value="3" />
            </div>
          </div>

          <div class="calc-metrics" id="calcMetrics"></div>
          <div class="calc-verdict" id="calcVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="seven-traps">7 ловушек, на которых срезаются сильные инженеры</h2>
      <p>Опыт продакшена не гарантирует успешного интервью и сильного RFC. Ниже семь повторяющихся ошибок, из-за которых кандидаты уровня Senior получают отказ или заниженный грейд. Нажмите на пункт, чтобы открыть разбор и рабочий приём защиты.</p>

      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Преждевременное шардирование и микросервисы «по привычке»</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> на нагрузке 800 RPS и 300 ГБ данных кандидат с ходу рисует 12 шардов, оркестратор Saga и распределённый кэш. Шардирование ломает простые <code>JOIN</code>, транзакции и усложняет миграции.</p>
            <p><strong>Как лучше:</strong> начните с самой простой рабочей архитектуры, опираясь на расчёт. Затем явно назовите порог, при котором вы перейдёте к шардированию или вынесению сервисов: «До 5 000 write TPS и 2 ТБ нам хватит одного мастера PostgreSQL с read-репликами; при росте выше заложим шардирование по <code>tenant_id</code>».</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>«Просто поставим Kafka» как магическая таблетка</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> брокер ставят между двумя сервисами без ответа на вопросы: как записать в БД и отправить событие атомарно (проблема dual write), что делать с дубликатами при at-least-once доставке и куда девать «отравленное» сообщение, которое роняет консьюмера.</p>
            <p><strong>Как лучше:</strong> если добавляете асинхронную шину, сразу проговорите Transactional Outbox / CDC, ключ партиционирования, идемпотентность потребителя и Dead Letter Queue (DLQ).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Расчёты в вакууме, которые никак не влияют на схему</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> пять минут уходит на аккуратное перемножение мегабайт, но потом вы выбираете те же компоненты, что и без расчёта.</p>
            <p><strong>Как лучше:</strong> каждую цифру привязывайте к выводу. Например: «Вышло 18 ГБ горячих ссылок в сутки — это целиком помещается в один Redis на 64 ГБ с репликой, шардить кэш по памяти не нужно, но нужен запас по сети на 400k read QPS».</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Игнорирование неравномерности нагрузки (Hot Keys / Skew)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> считать, что 100 000 RPS равномерно размажутся по 10 шардам по 10 000 RPS. В реальных продуктах (соцсети, маркетплейсы, билеты) действует степенное распределение: один популярный аккаунт или товар забирает 30% всего трафика и валит ровно один шард.</p>
            <p><strong>Как лучше:</strong> для каждого шардированного узла задавайте вопрос «что случится, если 20% трафика придёт по одному ключу?» — и имейте в арсенале локальный кэш, шардирование ключей с солью или гибридный fan-out.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Счастливый путь без анализа отказов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> архитектура работает идеально, пока все зелёное. Стоит спросить «что будет, если Redis перезагрузится или сеть между AZ начнёт терять 10% пакетов?», как система рассыпается.</p>
            <p><strong>Как лучше:</strong> пройдите по своей схеме с «красным маркером»: уберите по очереди кэш, один дата-центр, медленный внешний API. Покажите, где сработают таймауты, circuit breaker, деградация функциональности и защита базы от шторма запросов (cache stampede).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Монолог у доски вместо диалога</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> 25 минут безостановочно рассказывать про детали схемы, пока интервьюер пытается вставить вопрос про совсем другой узел.</p>
            <p><strong>Как лучше:</strong> после каждого крупного блока делайте короткую сверку на 10 секунд: «Высокоуровневая схема готова. Мне кажется, главные риски здесь — конкурентное бронирование и защита от дублей платежа. Предлагаю углубиться в них, или вам интереснее разобрать поиск?» Это показывает зрелую коммуникацию.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">07</span>Разговор названиями продуктов вместо свойств систем</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> «Возьмём Cassandra, потому что она хорошо масштабируется». На вопрос «почему не PostgreSQL с шардированием и чем Cassandra заплатит за запись?» — тишина.</p>
            <p><strong>Как лучше:</strong> сначала сформулируйте требуемые свойства хранилища (append-heavy, поиск по ключу и диапазону времени, отсутствие сложных джойнов, допустимость eventual consistency), и только потом приводите конкретный продукт как пример реализации этих свойств (LSM-движок, leaderless-репликация).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 инженерных развилок</h2>
      <p>Здесь шесть практических сценариев с жёсткими ограничениями. Выберите один вариант в каждом вопросе и сверьте свою логику с разбором последствий в продакшене.</p>

      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений уровня Senior → Staff</div>
            <div class="widget-subtitle">6 вопросов с разбором последствий в продакшене</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Чтение без применения быстро выветривается. Чтобы закрепить этот урок, сделайте короткий разбор любой системы, с которой вы работаете сейчас (или публичного сервиса вроде сервиса доставки еды). Откройте панель <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и за 15 минут запишите ответы на пять вопросов:</p>
      <ol>
        <li>Какой один сценарий в этой системе — Tier-0 (падение напрямую бьёт по выручке или безопасности), а какие сценарии можно отключить при перегрузке?</li>
        <li>Из чего складывается бюджет p99 для самого важного эндпоинта? Сколько синхронных сетевых походов он делает?</li>
        <li>Сколько в среднем и на пике (x5) write TPS и read QPS приходит в основную базу? Какой запас остался до потолка текущего железа?</li>
        <li>Какой ключ или сущность может стать горячей точкой (hot key) при всплеске трафика?</li>
        <li>Что случится с системой, если прямо сейчас на 2 минуты отвалится кэш или замедлится самый медленный внешний API?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Что почитать в оригинале к этому модулю</h3>
      <ul>
        <li><strong>Jeff Dean, Luiz André Barroso — «The Tail at Scale» (Communications of the ACM, 2013)</strong> — короткая (10 страниц) классическая статья о том, почему p99 ломает распределённые системы и как с этим борются в Google.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications» (глава 1)</strong> — лучший фундамент по терминам reliability, scalability и maintainability без маркетинговой шелухи.</li>
        <li><strong>Google SRE Book — глава «Embracing Risk»</strong> — объясняет, почему 100% доступности почти всегда бессмысленно дорого и как использовать Error Budget как инструмент управления разработкой.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Level Comparison Tabs */
    const tabsWidget = rootEl.querySelector('#levelTabsWidget');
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

    /* 2. RESHADED 45-Minute Interactive Timeline */
    const reshadedSteps = [
      {
        letter: 'R',
        name: 'Requirements — Требования и границы',
        time: '0–5 мин',
        goal: 'Сузить размытую задачу до 3–4 конкретных сценариев, явно отсечь лишнее (non-goals) и зафиксировать нефункциональные цели: задержку, согласованность, масштаб и доступность.',
        good: 'Спрашивает о бизнес-целях, разделяет строгие и мягкие требования: «Для списания денег нужна строгая согласованность, для ленты рекомендаций — eventual consistency с лагом до минуты».',
        bad: 'Задаёт 15 шаблонных вопросов подряд («сколько пользователей? есть ли мобилка?») и никак не использует полученные ответы, либо сразу бежит рисовать базу данных.'
      },
      {
        letter: 'E',
        name: 'Estimation — Оценка масштаба',
        time: '5–9 мин',
        goal: 'За 3–4 минуты оценить средний и пиковый QPS, пропускную способность сети, объём хранилища на 3–5 лет и размер горячего набора данных в памяти.',
        good: 'Округляет смело (86 400 ≈ 10^5), сразу делает инженерный вывод из каждой цифры: «120 ТБ за 5 лет и 80k write QPS — в один узел SQL не влезем, понадобится шардирование».',
        bad: 'Тонет в точных расчётах с дробями на 12 минут, ошибается на три порядка (путает МБ и ГБ) или забывает про пиковую нагрузку и репликацию.'
      },
      {
        letter: 'S',
        name: 'Storage Schema — Модель данных и выбор БД',
        time: '9–14 мин',
        goal: 'Определить главные сущности, паттерны чтения и записи (access patterns) и выбрать тип хранилища под эти паттерны.',
        good: 'Сначала выписывает основные запросы («получить последние 50 сообщений чата по убыванию времени»), и только под них выбирает индексы, ключ партиционирования и класс БД.',
        bad: 'Рисует 15 нормализованных таблиц со всеми полями профиля или говорит «возьмём MongoDB, потому что данные в JSON» без анализа нагрузки и транзакций.'
      },
      {
        letter: 'H',
        name: 'High-Level Design — Базовая архитектура',
        time: '14–21 мин',
        goal: 'Нарисовать рабочий сквозной путь для главных операций записи и чтения: клиент, балансировка, сервисы, хранилища и асинхронные связи.',
        good: 'Проходит пальцем по схеме для каждого основного сценария от клика до ответа, проверяя, что ничего не висит в воздухе. Затем сверяется с интервьюером, куда копать глубже.',
        bad: 'Перегружает верхний уровень всеми возможными компонентами (CDN + Kafka + Elastic + Spark + Redis + K8s), когда даже базовый поток данных ещё не объяснён.'
      },
      {
        letter: 'A',
        name: 'API Design — Контракты взаимодействия',
        time: '21–24 мин',
        goal: 'Описать компактные и безопасные контракты основных ручек: протокол (REST, gRPC, WebSocket), пагинацию, ключи идемпотентности и лимиты.',
        good: 'Сразу учитывает курсорную пагинацию вместо OFFSET на живых списках, передачу <code>Idempotency-Key</code> на мутирующие запросы и защиту от избыточных полей.',
        bad: 'Тратит время на перечисление стандартных HTTP-кодов 200/404/500 и полных JSON-тел с десятками второстепенных полей.'
      },
      {
        letter: 'D',
        name: 'Detailed Design — Разбор узких мест',
        time: '24–35 мин',
        goal: 'Самая важная часть на грейдах Senior и Staff. Разобрать 2–3 критических узла: гонки при записи, горячие ключи, лаг репликации, инвалидацию кэша, отказоустойчивость.',
        good: 'Сам находит слабые места своей же схемы, сравнивает 2–3 альтернативных решения с плюсами и минусами и обосновывает выбор под заданные ограничения.',
        bad: 'Ждёт наводящих вопросов интервьюера, защищает первое пришедшее в голову решение любой ценой и не видит, как система поведёт себя при сбое.'
      },
      {
        letter: 'E',
        name: 'Evaluation — Проверка по требованиям и сбоям',
        time: '35–41 мин',
        goal: 'Проверить архитектуру против исходных нефункциональных целей: единые точки отказа (SPOF), бюджет задержки, мониторинг, деградация и стоимость.',
        good: 'Называет конкретные SLI/SLO, проверяет поведение при падении дата-центра, переполнении очереди или холодном кэше, проговаривает стратегию безопасного выката.',
        bad: 'Ограничивается фразой «поставим Prometheus и Grafana, и реплицируем базу в другой регион» без понимания RPO/RTO и цены синхронной репликации.'
      },
      {
        letter: 'D',
        name: 'Distinctive Component — «Изюминка» задачи',
        time: '41–45 мин',
        goal: 'У каждой крупной системы есть уникальный инженерный узел: OT/CRDT в Google Docs, геоиндекс H3 в Uber, DAG-транскодирование в YouTube, гибридный fan-out в X.',
        good: 'Заранее выделяет этот главный узел (часто его имеет смысл разбирать ещё внутри Detailed Design) и показывает понимание его реальных ограничений на масштабе.',
        bad: 'Тратит 40 минут на авторизацию, загрузку аватарок и CRUD, не дойдя до той единственной проблемы, ради которой задача вообще существует.'
      }
    ];

    const trackEl = rootEl.querySelector('#reshadedTrack');
    const detailEl = rootEl.querySelector('#reshadedDetail');

    function renderReshaded(activeIdx) {
      if (!trackEl || !detailEl) return;
      trackEl.innerHTML = reshadedSteps
        .map(
          (step, idx) => `
          <button type="button" class="timeline-step ${idx === activeIdx ? 'active' : ''}" data-step="${idx}">
            <span class="timeline-letter">${step.letter}</span>
            <span class="timeline-time">${step.time}</span>
          </button>
        `
        )
        .join('');

      const s = reshadedSteps[activeIdx];
      detailEl.innerHTML = `
        <div class="timeline-detail-head">
          <h4>${s.name}</h4>
          <span class="badge badge-accent">${s.time}</span>
        </div>
        <p style="margin: 0;">${s.goal}</p>
        <div class="timeline-grid">
          <div class="signal-box signal-box-good">
            <div class="signal-box-title">Сигнал найма (Senior / Staff)</div>
            <div>${s.good}</div>
          </div>
          <div class="signal-box signal-box-bad">
            <div class="signal-box-title">Красный флаг</div>
            <div>${s.bad}</div>
          </div>
        </div>
      `;

      trackEl.querySelectorAll('.timeline-step').forEach((btn) => {
        btn.addEventListener('click', () => renderReshaded(Number(btn.dataset.step)));
      });
    }
    renderReshaded(0);

    /* 3. Interactive SVG Architecture Node Inspector */
    const nodeDetails = {
      client: {
        title: 'Клиент (Мобильное приложение / Браузер)',
        latency: 'Зависит от сети: 20–120 мс RTT на мобильном 4G/5G',
        role: 'Формирует запрос, управляет локальным кэшем, таймаутами и повторными попытками.',
        failure: 'Агрессивные ретраи без случайной задержки (jitter) превращают краткий лаг сервера в лавину (Retry Storm), которая не даёт системе подняться.',
        mitigation: 'Экспоненциальный backoff с full jitter, передача Idempotency-Key на записи, отмена устаревших запросов и локальное кэширование.'
      },
      dns: {
        title: 'DNS и GeoDNS / Anycast',
        latency: 'p50: 0 мс (кэш ОС) · p99: 25–60 мс (холодный резолвинг)',
        role: 'Преобразует домен в IP ближайшего доступного узла (PoP) или балансировщика.',
        failure: 'Некорректно большой TTL (например, 24 часа) мешает быстро увести трафик с упавшего дата-центра: часть провайдеров игнорирует обновления часами.',
        mitigation: 'Короткий TTL (30–60 с) для критичных записей, Anycast BGP для мгновенного переключения на уровне маршрутизации, мониторинг с внешних точек.'
      },
      edge: {
        title: 'Edge / CDN / L4 Балансировщик',
        latency: 'p50: 15–35 мс (терминация TLS близко к пользователю) · p99: 60–90 мс',
        role: 'Завершает TCP/TLS (HTTP/2, QUIC) рядом с клиентом, отдаёт статику, гасит L3/L4 DDoS и распределяет соединения по L7-прокси.',
        failure: 'Если пересоздавать TCP + TLS на каждый запрос без keep-alive или HTTP/2, вы тратите 2–3 лишних сетевых раундтрипа ещё до первого байта ответа.',
        mitigation: 'Терминация TLS на ближайшем Edge PoP, постоянные пулы соединений до origin, HTTP/3 (QUIC) для нестабильных мобильных сетей.'
      },
      gateway: {
        title: 'API Gateway / L7 Балансировщик (Envoy / Nginx)',
        latency: 'p50: 2–5 мс · p99: 15–25 мс',
        role: 'Маршрутизация по URL, проверка JWT/аутентификация, rate limiting, сбор метрик и трассировки.',
        failure: 'Неудачный health check (например, проверка зависимости от БД внутри readiness-пробы) может одновременно вывести из балансировки все живые поды сервиса.',
        mitigation: 'Пассивное выведение сбойных узлов с ограничением (max ejection 30–50%), жёсткие лимиты соединений и приоритетный load shedding.'
      },
      app: {
        title: 'Сервис приложения (Stateless App)',
        latency: 'p50: 5–15 мс (свой CPU) · p99: 40–100 мс (GC-паузы, очереди потоков, fan-out)',
        role: 'Исполняет бизнес-логику, оркестрирует походы в кэш, БД и соседние сервисы.',
        failure: 'Скрытая проблема N+1 запросов к БД, отсутствие таймаутов на исходящие HTTP/gRPC вызовы или исчерпание пула потоков/соединений при замедлении соседа.',
        mitigation: 'Проброс дедлайнов (context timeout), ограничение конкурентности (bulkhead), отказ от длинных синхронных цепочек, профилирование p99.'
      },
      cache: {
        title: 'Распределённый кэш (Redis / Memcached)',
        latency: 'p50: 0.6–1.5 мс · p99: 4–10 мс (в одном AZ)',
        role: 'Снимает 80–98% повторных чтений с базы данных и хранит горячие данные в оперативной памяти.',
        failure: 'Cache Stampede (Thundering Herd): истекает TTL популярного ключа, и 5 000 потоков одновременно бегут пересчитывать его в основную базу.',
        mitigation: 'Coalescing запросов (singleflight), небольшой случайный разброс к TTL (jitter), защита от несуществующих ключей (кэширование пустого ответа / Bloom Filter).'
      },
      db: {
        title: 'Основная база данных (PostgreSQL / Шардированное хранилище)',
        latency: 'p50: 3–10 мс (по индексу) · p99: 35–150 мс (блокировки, checkpoint, чтение с диска)',
        role: 'Хранит состояние системы надёжно (durability), обеспечивает транзакции и уникальность.',
        failure: 'Конкуренция за блокировку одной строки, исчерпание лимита соединений без пулера (PgBouncer), или тяжёлый запрос без индекса, съедающий весь I/O диска.',
        mitigation: 'Connection pooling, жёсткий <code>statement_timeout</code>, разделение OLTP и аналитических запросов (read replicas / OLAP), регулярный разбор <code>EXPLAIN ANALYZE</code>.'
      },
      queue: {
        title: 'Брокер сообщений (Kafka / RabbitMQ)',
        latency: 'Асинхронно: запись в брокер 2–8 мс, обработка фоном от миллисекунд до минут',
        role: 'Убирает с критического пути всё, чего пользователь не обязан ждать: письма, аналитику, переиндексацию поиска, вебхуки.',
        failure: 'Потребитель падает на одном «битом» сообщении и бесконечно ретраит его, останавливая всю партицию; растёт lag и съедается ретеншен.',
        mitigation: 'Идемпотентный консьюмер, ограничение числа попыток + Dead Letter Queue (DLQ), алерт на рост consumer lag, Transactional Outbox для гарантированной отправки.'
      }
    };

    const inspectorEl = rootEl.querySelector('#diagramInspector');
    const svgNodes = rootEl.querySelectorAll('.svg-node');

    function renderNodeInspector(nodeKey) {
      const info = nodeDetails[nodeKey];
      if (!info || !inspectorEl) return;

      svgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === nodeKey));
      inspectorEl.innerHTML = `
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

    svgNodes.forEach((node) => {
      node.addEventListener('click', () => renderNodeInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderNodeInspector(node.dataset.node);
        }
      });
    });
    renderNodeInspector('client');

    /* 4. Back-of-the-Envelope Calculator */
    const presets = {
      b2b: { dau: 1, writes: 10, readRatio: 15, peak: 4, payload: 4, repl: 2 },
      tinyurl: { dau: 50, writes: 1, readRatio: 100, peak: 5, payload: 0.5, repl: 3 },
      marketplace: { dau: 20, writes: 4, readRatio: 25, peak: 6, payload: 2, repl: 3 },
      social: { dau: 200, writes: 5, readRatio: 50, peak: 5, payload: 1.5, repl: 3 }
    };

    const calcEls = {
      dau: rootEl.querySelector('#calcDau'),
      writes: rootEl.querySelector('#calcWritesPerUser'),
      readRatio: rootEl.querySelector('#calcReadRatio'),
      peak: rootEl.querySelector('#calcPeak'),
      payload: rootEl.querySelector('#calcPayload'),
      repl: rootEl.querySelector('#calcRepl'),
      dauVal: rootEl.querySelector('#calcDauVal'),
      writesVal: rootEl.querySelector('#calcWritesVal'),
      readRatioVal: rootEl.querySelector('#calcReadRatioVal'),
      peakVal: rootEl.querySelector('#calcPeakVal'),
      payloadVal: rootEl.querySelector('#calcPayloadVal'),
      replVal: rootEl.querySelector('#calcReplVal'),
      metrics: rootEl.querySelector('#calcMetrics'),
      verdict: rootEl.querySelector('#calcVerdict')
    };

    function fmtNum(n) {
      if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
      return Math.round(n).toString();
    }

    function fmtBytes(gb) {
      if (gb >= 1024) return (gb / 1024).toFixed(2) + ' ТБ';
      if (gb >= 1) return gb.toFixed(1) + ' ГБ';
      return Math.round(gb * 1024) + ' МБ';
    }

    function recalc() {
      if (!calcEls.dau) return;
      const dauMillions = Number(calcEls.dau.value);
      const dauCount = dauMillions === 1 ? 50_000 : dauMillions * 1_000_000;
      const writesPerUser = Number(calcEls.writes.value);
      const readRatio = Number(calcEls.readRatio.value);
      const peakFactor = Number(calcEls.peak.value);
      const payloadKB = Number(calcEls.payload.value);
      const rf = Number(calcEls.repl.value);

      calcEls.dauVal.textContent = dauMillions === 1 ? '50K' : `${dauMillions}M`;
      calcEls.writesVal.textContent = `${writesPerUser} / день`;
      calcEls.readRatioVal.textContent = `${readRatio} : 1`;
      calcEls.peakVal.textContent = `×${peakFactor}`;
      calcEls.payloadVal.textContent = `${payloadKB} КБ`;
      calcEls.replVal.textContent = `RF = ${rf}`;

      const dailyWrites = dauCount * writesPerUser;
      const dailyReads = dailyWrites * readRatio;

      const avgWriteQps = dailyWrites / 86400;
      const avgReadQps = dailyReads / 86400;
      const peakWriteQps = avgWriteQps * peakFactor;
      const peakReadQps = avgReadQps * peakFactor;

      // Объём хранения на 5 лет с учётом репликации и +30% на индексы/WAL
      const rawPerDayGB = (dailyWrites * payloadKB) / (1024 * 1024);
      const storage5yGB = rawPerDayGB * 365 * 5 * rf * 1.3;

      // Горячий кэш: 20% уникальных суточных записей/чтений (ограничим разумно до суточного объёма)
      const hotCacheGB = Math.max(0.5, rawPerDayGB * 3 * 0.2);

      // Пиковый исходящий сетевой трафик на чтения (Мбит/с)
      const peakReadMbps = (peakReadQps * payloadKB * 8) / 1024;
      const peakReadDisplay =
        peakReadMbps >= 1000 ? `${(peakReadMbps / 1000).toFixed(2)} Гбит/с` : `${Math.round(peakReadMbps)} Мбит/с`;

      calcEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Запись (средн. / пик)</div>
          <div class="metric-value">${fmtNum(avgWriteQps)} / ${fmtNum(peakWriteQps)}</div>
          <div class="metric-hint">запросов в секунду</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Чтение (средн. / пик)</div>
          <div class="metric-value">${fmtNum(avgReadQps)} / ${fmtNum(peakReadQps)}</div>
          <div class="metric-hint">запросов в секунду</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Диск за 5 лет (RF=${rf} + 30%)</div>
          <div class="metric-value">${fmtBytes(storage5yGB)}</div>
          <div class="metric-hint">сырые данные + индексы/WAL</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Пиковый трафик чтения</div>
          <div class="metric-value">${peakReadDisplay}</div>
          <div class="metric-hint">исходящая полоса (egress)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Ориентир горячего кэша</div>
          <div class="metric-value">${fmtBytes(hotCacheGB)}</div>
          <div class="metric-hint">примерный рабочий набор RAM</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Записей в сутки</div>
          <div class="metric-value">${fmtNum(dailyWrites)}</div>
          <div class="metric-hint">прирост ${fmtBytes(rawPerDayGB)}/день (raw)</div>
        </div>
      `;

      // Автоматический инженерный вердикт
      const notes = [];
      if (peakWriteQps < 3000 && storage5yGB < 4096) {
        notes.push('Один мощный мастер PostgreSQL с репликой справится с записью и объёмом — шардирование на старте не нужно.');
      } else if (peakWriteQps < 20000) {
        notes.push('Запись приближается к потолку одного узла SQL: закладывайте вертикальное разделение, партиционирование или 4–8 шардов.');
      } else {
        notes.push(`Пик ${fmtNum(peakWriteQps)} write QPS один мастер БД не выдержит — нужен горизонтальный шардинг (или LSM-кластер вроде Cassandra/ScyllaDB) и буферизация некритичных записей.`);
      }

      if (peakReadQps > 15000) {
        notes.push(`Высокая нагрузка на чтение (${fmtNum(peakReadQps)} peak QPS): без распределённого кэша (Redis/Memcached) и/или CDN база захлебнётся.`);
      } else {
        notes.push('Нагрузку на чтение можно закрыть read-репликами и точечным кэшем для самых тяжёлых запросов.');
      }

      if (peakReadMbps > 8000) {
        notes.push(`Трафик чтения ${peakReadDisplay} превышает один 10 Gbps интерфейс — критично сжимать ответы (zstd/brotli), выносить статику в CDN и балансировать по нескольким узлам.`);
      }

      calcEls.verdict.innerHTML = `<strong>Архитектурный вывод из цифр:</strong> ${notes.join(' ')}`;
    }

    ['dau', 'writes', 'readRatio', 'peak', 'payload', 'repl'].forEach((k) => {
      if (calcEls[k]) calcEls[k].addEventListener('input', recalc);
    });

    rootEl.querySelectorAll('#calcPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        calcEls.dau.value = p.dau;
        calcEls.writes.value = p.writes;
        calcEls.readRatio.value = p.readRatio;
        calcEls.peak.value = p.peak;
        calcEls.payload.value = p.payload;
        calcEls.repl.value = p.repl;
        recalc();
      });
    });
    recalc();

    /* 5. Traps Accordion */
    rootEl.querySelectorAll('#trapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 6. Interactive Quiz */
    const quizData = [
      {
        q: '1. Вы проектируете сервис бронирования переговорных для компании на 4 000 сотрудников (пик — 40 RPS, объём базы за 5 лет — 12 ГБ). Что выбрать для хранения?',
        options: [
          'Кластер Cassandra из 6 узлов для высокой доступности на запись',
          'Один кластер PostgreSQL (Primary + Standby с синхронной репликой) с уникальным ограничением по интервалу времени',
          'Redis Cluster как основную БД, потому что он быстрее',
          'Шардированный MySQL на 16 шардов на вырост'
        ],
        answer: 1,
        explanation: 'При 40 RPS и 12 ГБ данных сложность Cassandra или 16 шардов ничем не оправдана. PostgreSQL даёт транзакции и исключающие ограничения (EXCLUDE USING gist) против двойного бронирования одной комнаты из коробки.'
      },
      {
        q: '2. Страница профиля параллельно опрашивает 15 независимых микросервисов. У каждого p99 = 50 мс, но 1% запросов зависает на 1,5 секунды. Какая доля пользователей столкнётся с тормозами?',
        options: [
          'Ровно 1%, потому что запросы идут параллельно',
          'Около 14% — вероятность, что задержится хотя бы один из 15 вызовов',
          '15% только при последовательных запросах, при параллельных — меньше 1%',
          'Почти 50%'
        ],
        answer: 1,
        explanation: 'Вероятность, что все 15 вызовов окажутся быстрыми, равна 0.99^15 ≈ 0.86. Значит, ~14% пользователей получат медленный ответ, потому что страница ждёт самого медленного участника (tail latency amplification).'
      },
      {
        q: '3. В интернет-магазине сервис рекомендаций (блок «С этим покупают») начал отвечать по 8 секунд вместо 40 мс. Что должна сделать карточка товара?',
        options: [
          'Ждать ответа до конца, иначе пользователь не увидит рекомендации',
          'Сделать 5 синхронных ретраев подряд, чтобы точно получить ответ',
          'Оборвать вызов по короткому таймауту (например, 80–150 мс) и отдать страницу без блока рекомендаций или с кэшированным запасным списком',
          'Вернуть пользователю HTTP 503, чтобы не показывать неполную страницу'
        ],
        answer: 2,
        explanation: 'Рекомендации — второстепенная функция (Tier-2), покупка товара — критическая (Tier-0). Graceful degradation и короткий таймаут спасают выручку, а ретраи без ограничений только добьют деградирующий сервис.'
      },
      {
        q: '4. В начале интервью вы уточняете требования к системе аналитики рекламных кликов. Какой вопрос сильнее всего повлияет на выбор архитектуры?',
        options: [
          'На каком языке программирования написан фронтенд?',
          'Будем использовать REST или GraphQL?',
          'По этим счётчикам списываются деньги с рекламодателей (нужна точность и аудит) или это ориентировочный график в кабинете (допустима погрешность 1%)?',
          'Нужна ли тёмная тема в админке?'
        ],
        answer: 2,
        explanation: 'Финансовые списания требуют дедупликации, неизменяемого лога и сверки (reconciliation). Приближённую статистику можно считать потоково с HyperLogLog и батчами в разы дешевле.'
      },
      {
        q: '5. Сервис пишет события в PostgreSQL и сразу отправляет уведомление в Kafka: db.Insert(); kafka.Publish(). Какая скрытая проблема есть в этой связке?',
        options: [
          'Никакой, если обернуть оба вызова в один try/catch',
          'Процесс может упасть между коммитом в БД и отправкой в Kafka — данные в базе останутся, а событие потеряется навсегда (проблема dual write)',
          'Kafka не работает вместе с PostgreSQL',
          'Это замедлит чтение из БД в 10 раз'
        ],
        answer: 1,
        explanation: 'Невозможно атомарно записать в две независимые системы без координации. Надёжное решение — Transactional Outbox (писать событие в таблицу той же транзакцией БД и вычитывать воркером или через CDC/Debezium).'
      },
      {
        q: '6. Вы рассчитали, что на пике в сервис коротких ссылок приходит 150 000 read QPS, но всего 300 write QPS. При этом 20% ссылок дают 80% всех переходов. Какое решение даст максимальный эффект за минимальную цену?',
        options: [
          'Шардировать основную БД на 64 узла',
          'Поставить распределённый кэш (Redis) и при необходимости CDN/Edge-кэш перед базой, оставив запись на простой реплицируемой БД',
          'Переписать редирект через Kafka',
          'Отключить репликацию БД, чтобы ускорить запись'
        ],
        answer: 1,
        explanation: 'Нагрузка на запись (300 QPS) крошечная, а чтение сильно скошено на горячие ссылки (80/20). Кэш снимет основную часть чтений и избавит от ненужного шардирования базы.'
      }
    ];

    const quizContainer = rootEl.querySelector('#quizContainer');
    const quizResetBtn = rootEl.querySelector('#quizResetBtn');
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

    /* 7. Practice Notes Button */
    const practiceNotesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceNotesBtn) {
      practiceNotesBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
