window.SD_LESSONS['07-partitioning-sharding'] = {
  lead: 'Шардирование — единственный способ пробить потолок одного сервера по записи и объёму диска. Но как только данные разрезаны на куски, ломаются джойны, вторичные индексы и глобальные транзакции, а один популярный ключ может уложить ровно один из ста серверов.',
  html: `
    <section class="lesson-section">
      <h2 id="shard-key">Выбор ключа шардирования: Range против Hash</h2>
      <p>Шардировать базу стоит только после того, как исчерпаны вертикальный рост, индексы, кэширование и read-реплики. Когда один мастер упирается в ~10–15k write TPS или объём диска переваливает за 2–4 ТБ, приходится разрезать данные на независимые партиции (шарды). От выбора <strong>ключа шардирования (partition key)</strong> зависит, проживёт ли схема три года или развалится в первый месяц.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Стратегия</th>
              <th>Как работает</th>
              <th>Сильные стороны</th>
              <th>Главная ловушка</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Range Partitioning</strong> (по диапазонам)</td>
              <td>Ключи отсортированы; каждый шард отвечает за интервал <code>[A..F)</code>, <code>[2026-01..2026-02)</code>.</td>
              <td>Быстрые диапазонные запросы (<code>WHERE ts BETWEEN ...</code>) идут в 1–2 шарда.</td>
              <td><strong>Hot Spot на вставку:</strong> если ключ — <code>timestamp</code>, все 100% текущих записей бьют в последний шард, остальные простаивают.</td>
            </tr>
            <tr>
              <td><strong>Hash Partitioning</strong> (по хешу)</td>
              <td>Берётся <code>hash(key)</code> (Murmur3, xxHash, MD5) и отображается на диапазон шардов.</td>
              <td>Равномерно размазывает последовательные ключи по всему кластеру.</td>
              <td>Диапазонный запрос (<code>WHERE user_id &gt; 100</code>) превращается в <strong>scatter-gather</strong> по всем шардам; не спасает от горячего <em>одного</em> ключа.</td>
            </tr>
            <tr>
              <td><strong>Составной ключ</strong> (Cassandra / DynamoDB)</td>
              <td><code>(partition_key, clustering_key)</code>: хеш по первой части, сортировка по второй внутри шарда.</td>
              <td>Лучшее из двух миров: все сообщения одного <code>chat_id</code> лежат на одном шарде и отсортированы по времени.</td>
              <td>Раздутая партиция (unbounded partition), если не ограничить её временным бакетом <code>(chat_id, month)</code>.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Четыре вопроса при выборе Shard Key</div>
        <p>Хороший ключ шардирования обладает высокой <strong>кардинальностью</strong> (миллионы уникальных значений, а не <code>country_code</code>), равномерным <strong>распределением нагрузки</strong>, покрывает <strong>80–90% основных запросов</strong> без кросс-шардовых походов и <strong>неизменен</strong> (если пользователь меняет email, шардить по email нельзя — строка будет вынуждена мигрировать между шардами).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="consistent-hashing">Consistent Hashing, Virtual Nodes, Jump Hash и Rendezvous Hashing</h2>
      <p>Наивный способ распределить ключи — <code>shard = hash(key) % N</code>. Его фатальная проблема проявляется при добавлении или потере одного сервера: при переходе с <code>N = 10</code> на <code>N = 11</code> формула меняет назначение примерно у <strong>91% всех ключей</strong>. В распределённом кэше это вызывает лавину промахов (Cache Stampede), а в БД — перенос почти всего объёма диска по сети.</p>
      <p><strong>Consistent Hashing (Каргер и др., 1997)</strong> замыкает пространство хешей <code>[0, 2³² − 1]</code> в кольцо. Серверы и ключи хешируются на это же кольцо; ключ обслуживается первым сервером по часовой стрелке. При добавлении нового узла мигрирует только <code>1 / N</code> ключей (с одного соседа). Но у базового кольца с 1 точкой на сервер есть перекос: случайные дуги могут отличаться по длине в 3–5 раз.</p>
      <p>Проблему перекоса решают <strong>виртуальные узлы (vnodes)</strong>: каждый физический сервер размещает на кольце <code>50–256</code> виртуальных точек. Чем больше vnodes, тем ниже стандартное отклонение нагрузки (при 100–200 vnodes разброс падает до ~5–10%) и тем равномернее нагрузка переезжает при падении сервера (нагрузка распределяется по всем выжившим узлам, а не валит одного соседа). Попробуйте поуправлять кольцом в симуляторе ниже.</p>

      <div class="widget-card" id="chSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор кольца Consistent Hashing и Virtual Nodes</div>
            <div class="widget-subtitle">Добавляйте/удаляйте узлы и меняйте число vnodes — сравните переезд ключей и дисбаланс</div>
          </div>
          <span class="badge badge-emerald">1 000 ключей на кольце</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" style="align-items: center;">
            <button type="button" class="btn btn-sm btn-primary" id="chAddNodeBtn">+ Добавить сервер</button>
            <button type="button" class="btn btn-sm btn-secondary" id="chRemoveNodeBtn">− Удалить сервер</button>
            <button type="button" class="preset-btn" data-vnodes="1">1 vnode (без vnodes)</button>
            <button type="button" class="preset-btn" data-vnodes="8">8 vnodes</button>
            <button type="button" class="preset-btn" data-vnodes="32">32 vnodes</button>
            <button type="button" class="preset-btn" data-vnodes="128">128 vnodes</button>
          </div>

          <div class="diagram-canvas" style="display: grid; grid-template-columns: minmax(240px, 320px) 1fr; gap: 18px; align-items: center;">
            <svg id="chRingSvg" viewBox="0 0 300 300" style="width: 100%; max-width: 300px; margin: 0 auto; display: block;" role="img" aria-label="Кольцо консистентного хеширования с узлами и виртуальными точками"></svg>
            <div id="chLoadBars"></div>
          </div>

          <div class="calc-metrics" id="chMetrics"></div>
          <div class="calc-verdict" id="chVerdict"></div>
        </div>
      </div>

      <h3>Альтернативы кольцу, которые стоит знать на Staff-уровне</h3>
      <ul>
        <li><strong>Rendezvous Hashing (Highest Random Weight, HRW):</strong> для ключа <code>k</code> вычисляется вес <code>hash(k, node_i)</code> для каждого узла, побеждает узел с максимальным весом. Никакого кольца и vnodes не нужно, идеальный баланс и минимальный переезд <code>1/N</code>. Минус: сложность выбора <code>O(N)</code> на запрос — отлично работает до сотен узлов, но медленно для десятков тысяч.</li>
        <li><strong>Jump Consistent Hash (Google, 2014):</strong> ~10 строк кода, нулевое потребление памяти, скорость <code>O(ln N)</code>, идеальный баланс. Главный минус: узлы нумеруются строго <code>0..N-1</code>, поэтому нельзя удалить произвольный узел из середины — подходит для фиксированных логических шардов (buckets), но не для живого пула кеш-серверов, где узлы падают вразнобой.</li>
        <li><strong>Фиксированное число логических шардов (Fixed Partitions):</strong> самый популярный вариант в продакшене (Elasticsearch, Redis Cluster с 16 384 слотами, Riak). Пространство сразу делится на, например, 1 024 виртуальных шарда, которые таблица маршрутизации (в etcd/ZooKeeper) раскладывает по физическим серверам. Перебалансировка сводится к переносу готовых слотов целиком без перехеширования ключей.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="secondary-indexes">Вторичные индексы в шардированной БД: Local против Global</h2>
      <p>Шардировать таблицу по <code>order_id</code> просто, пока все запросы приходят по <code>order_id</code>. Но как выполнить <code>SELECT * FROM orders WHERE seller_id = 42 AND status = 'paid'</code>? Существует ровно два архитектурных подхода — кликните по элементам схемы ниже, чтобы сравнить их цену на запись и на чтение.</p>

      <div class="widget-card" id="secIdxWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Вторичные индексы в шардах: Local (Document) vs Global (Term)</div>
            <div class="widget-subtitle">Кликните по подходу, чтобы сравнить scatter-gather чтение и распределённую запись</div>
          </div>
          <span class="badge badge-violet">Главный компромисс шардирования</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 220" role="img" aria-label="Сравнение локальных и глобальных вторичных индексов в шардированной базе данных">
              <defs>
                <marker id="arrow-07" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g class="svg-node active" data-node="local_idx" tabindex="0">
                <rect x="16" y="18" width="378" height="184" rx="12" />
                <text class="node-label" x="205" y="44" text-anchor="middle">Local Index (Document-Partitioned)</text>
                <text class="node-sub" x="205" y="62" text-anchor="middle">Каждый шард индексирует только СВОИ данные</text>
                <rect x="145" y="76" width="120" height="28" rx="6" />
                <text class="node-sub" x="205" y="94" text-anchor="middle">Query Router</text>
                <rect x="34" y="142" width="100" height="42" rx="6" style="fill: var(--amber-soft); stroke: var(--amber);" />
                <text class="node-sub" x="84" y="160" text-anchor="middle">Shard 1</text>
                <text class="node-sub" x="84" y="175" text-anchor="middle">+ Idx(S1)</text>
                <rect x="155" y="142" width="100" height="42" rx="6" style="fill: var(--amber-soft); stroke: var(--amber);" />
                <text class="node-sub" x="205" y="160" text-anchor="middle">Shard 2</text>
                <text class="node-sub" x="205" y="175" text-anchor="middle">+ Idx(S2)</text>
                <rect x="276" y="142" width="100" height="42" rx="6" style="fill: var(--amber-soft); stroke: var(--amber);" />
                <text class="node-sub" x="326" y="160" text-anchor="middle">Shard 3</text>
                <text class="node-sub" x="326" y="175" text-anchor="middle">+ Idx(S3)</text>
                <line class="svg-arrow" x1="175" y1="104" x2="88" y2="140" marker-end="url(#arrow-07)" />
                <line class="svg-arrow" x1="205" y1="104" x2="205" y2="140" marker-end="url(#arrow-07)" />
                <line class="svg-arrow" x1="235" y1="104" x2="322" y2="140" marker-end="url(#arrow-07)" />
              </g>

              <g class="svg-node" data-node="global_idx" tabindex="0">
                <rect x="426" y="18" width="378" height="184" rx="12" />
                <text class="node-label" x="615" y="44" text-anchor="middle">Global Index (Term-Partitioned)</text>
                <text class="node-sub" x="615" y="62" text-anchor="middle">Индекс сам шардирован по значению индексируемого поля</text>
                <rect x="555" y="76" width="120" height="28" rx="6" />
                <text class="node-sub" x="615" y="94" text-anchor="middle">Query Router</text>
                <rect x="444" y="142" width="104" height="42" rx="6" />
                <text class="node-sub" x="496" y="160" text-anchor="middle">Idx [A..M]</text>
                <text class="node-sub" x="496" y="175" text-anchor="middle">→ S1, S3</text>
                <rect x="564" y="142" width="104" height="42" rx="6" style="fill: var(--emerald-soft); stroke: var(--emerald);" />
                <text class="node-sub" x="616" y="160" text-anchor="middle">Idx [N..Z]</text>
                <text class="node-sub" x="616" y="175" text-anchor="middle">1 точный поход</text>
                <rect x="684" y="142" width="104" height="42" rx="6" />
                <text class="node-sub" x="736" y="160" text-anchor="middle">Async CDC</text>
                <text class="node-sub" x="736" y="175" text-anchor="middle">Update lag</text>
                <line class="svg-arrow" x1="615" y1="104" x2="615" y2="140" marker-end="url(#arrow-07)" />
                <line class="svg-arrow" x1="668" y1="163" x2="682" y2="163" stroke-dasharray="3 3" />
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="secIdxInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="online-resharding">Онлайн-решардинг без простоя (Vitess, CockroachDB)</h2>
      <p>Самый страшный момент в жизни шардированной БД — когда один шард переполнился и его нужно распилить пополам (shard split) прямо под боевым трафиком без остановки записи. В современных системах (Vitess VReplication поверх MySQL, CockroachDB Range Split, Citus) это делают четырёхфазным пайплайном:</p>
      <ol>
        <li><strong>Snapshot Copy:</strong> создаются два новых целевых шарда (например, <code>[00..40)</code> и <code>[40..80)</code> вместо старого <code>[00..80)</code>), туда копируется согласованный снимок данных (с троттлингом I/O, чтобы не уронить прод).</li>
        <li><strong>Stream Catch-Up (CDC / Binlog):</strong> пока шла копия, старый шард продолжал принимать записи. Поток репликации (VReplication / logical WAL) накатывает дельту изменений на новые шарды, фильтруя ключи по целевым диапазонам, пока лаг не упадёт ниже ~100 мс.</li>
        <li><strong>Verification (VDiff):</strong> фоновая сверка контрольных сумм строк между старым и новыми шардами, чтобы убедиться в отсутствии расхождений.</li>
        <li><strong>Atomic Cutover (Switch Writes):</strong> маршрутизатор (VTGate) на 50–500 мс ставит запись в этот шард в буфер (pause), дожидается применения последних событий binlog на новых шардах, переключает таблицу маршрутизации и включает обратную репликацию (чтобы при проблеме можно было откатиться за секунду без потери новых записей!).</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="hot-keys">Борьба с горячими ключами (Hot Keys / Skew)</h2>
      <p>Даже идеальный Consistent Hashing бессилен, если 25% трафика приходит ровно по одному ключу (знаменитость в X, вирусный товар на распродаже, крупнейший корпоративный клиент в B2B SaaS). Есть пять рабочих способов погасить перекос:</p>
      <ul>
        <li><strong>Key Salting (соление ключа):</strong> для горячих ключей к ключу дописывают случайный суффикс от <code>0</code> до <code>K-1</code> (например, <code>celeb_42#0 .. celeb_42#9</code>). Запись размазывается по <code>K</code> разным шардам. Цена: чтение вынуждено опрашивать все <code>K</code> ключей и склеивать результат, поэтому соль применяют <em>только</em> к узкому списку горячих ключей (hot-key registry), а не ко всей таблице.</li>
        <li><strong>Локальный / L1 кэш в памяти приложения (in-process cache):</strong> для горячих <em>чтений</em> (профиль звезды, конфиг распродажи) короткий кэш на 1–5 секунд прямо в RAM веб-серверов снимает 99,9% нагрузки с шарда и даже с Redis.</li>
        <li><strong>Выделенный шард (Tenant Pinning / Dedicated Silo):</strong> в B2B SaaS гигантского клиента выносят на персональный шард (или группу шардов), чтобы его пики не портили SLO мелким клиентам (изоляция noisy neighbor).</li>
        <li><strong>Агрегация и батчинг на входе (Write Coalescing):</strong> для счётчиков и лайков суммируйте дельты в памяти приёмника за 1–2 секунды и сбрасывайте одним <code>+482</code> вместо 482 конкурентных апдейтов.</li>
        <li><strong>Динамический Range Split:</strong> в системах вроде CockroachDB и Spanner горячий диапазон ключей автоматически дробится на мелкие ранжи по статистике QPS (load-based splitting), а не только по размеру в мегабайтах.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: шардирование B2B SaaS</h2>
      <p>Задача: <strong>«У вас мультитенантная CRM (PostgreSQL) с 50 000 компаний-клиентов. Общий объём вырос до 12 ТБ, запись — 25 000 TPS. При этом 10 крупнейших корпоративных клиентов генерируют 40% всей нагрузки и данных».</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Стратегия шардирования: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как победить noisy neighbor и не потерять JOIN внутри тенанта</div>
          </div>
          <span class="badge badge-violet">Кейс: Multi-tenant SaaS (12 ТБ)</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> шардировать каждую таблицу по её собственному первичному ключу (<code>deal_id</code>, <code>contact_id</code>, <code>message_id</code>) через <code>id % 16</code>.</p>
            <p><strong>Что сломается:</strong> любой CRM-запрос («показать все сделки и контакты компании X») превратится в распределённый JOIN по всем 16 шардам. Производительность упадёт ниже, чем на одном сервере, а добавить 17-й шард будет невозможно без перелива всей базы.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> шардирование по разным PK без co-location убивает реляционные запросы.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> шардировать все таблицы по единому ключу <code>tenant_id</code> (co-location: все данные одной компании живут на одном шарде, сохраняя локальные JOIN и ACID-транзакции). Использовать каталог маршрутизации (lookup table <code>tenant_id → shard_id</code>) вместо жёсткого <code>% N</code>, чтобы можно было переносить тенантов между шардами.</p>
            <p><strong>Сильные стороны:</strong> 99% бизнес-запросов и транзакций остаются локальными в пределах одного шарда.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior — правильный co-location и гибкий роутинг.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Клеточная/гибридная раскладка для китов (Whale Tenants).</strong> 49 990 мелких и средних компаний пакуются плотно по логическим шардам (например, 16 общих шардов). Десять корпоративных гигантов выносятся на <strong>выделенные физические шарды</strong> (или отдельные ячейки с собственным автоскейлингом и SLA), устраняя проблему шумного соседа.</p>
            <p><strong>2. Продумывает перерастание одного «кита» за пределы одного сервера.</strong> Если один гигант перерастёт 3 ТБ, внутри него заложен второй уровень партиционирования (например, по времени <code>created_at</code> для логов/писем с выносом архива старше года в S3/ClickHouse, либо композитный ключ <code>(tenant_id, entity_bucket)</code>).</p>
            <p><strong>3. Закрывает кросс-тенантные задачи и онлайн-миграцию.</strong> Глобальный поиск или биллинг по всем тенантам строит асинхронно через CDC (Debezium) в отдельную аналитическую/поисковую БД, не трогая боевые шарды. Для переезда растущего клиента с общего шарда на выделенный закладывает онлайн-пайплайн миграции (logical replication + short write pause + reverse sync).</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень — решает одновременно co-location, шумного соседа, рост одного гиганта и нулевой простой при переезде.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 ловушки шардирования в продакшене</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Scatter-Gather по 64 шардам без учёта p99</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> добавили «невинный» запрос поиска по локальному вторичному индексу, который веером опрашивает все 64 шарда. При p99 = 1% на каждом шарде <code>1 - 0.99^64 = 47%</code> всех пользовательских запросов начали тормозить, а общий QPS на кластер вырос в 64 раза.</p>
            <p><strong>Защита:</strong> запрещайте scatter-gather на горячем пользовательском пути (только точечный роутинг по partition key или глобальный асинхронный индекс/поисковый движок).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Глобальная уникальность и автоинкрементные ID</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> после распила таблицы пользователей на 8 шардов локальные <code>SERIAL</code> начали выдавать одинаковые ID на разных шардах, а <code>UNIQUE(email)</code> перестал защищать от дубликатов между шардами.</p>
            <p><strong>Защита:</strong> для ID используйте Snowflake / UUIDv7 (урок 14). Для глобальной уникальности email держите отдельную лёгкую таблицу-реестр (lookup/unique index, шардированный по <code>hash(email)</code>) с двухшаговым резервированием.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Автоматический решардинг запускает каскадную аварию</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> один узел замедлился от пиковой нагрузки, контроллер счёл его мёртвым и запустил автоматический перенос терабайтов его шардов на соседей. Сетевой и дисковый шторм от переноса перегрузил соседей — контроллер начал переносить их шарды, положив весь кластер.</p>
            <p><strong>Защита:</strong> ставьте задержку перед авторебалансом (grace period 5–15 минут), жёсткий rate limit на стриминг данных и участие оператора в крупных переносах.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Слишком мало виртуальных узлов на кольце Consistent Hashing</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> в кластере из 5 серверов без vnodes один сервер случайно получил 42% дуги кольца, а другой — 7%. При падении первого сервера все его 42% трафика свалились целиком на одного соседа, который мгновенно лёг по OOM (эффект домино).</p>
            <p><strong>Защита:</strong> используйте 64–256 vnodes на физический сервер (пропорционально его мощности RAM/CPU), чтобы нагрузка при отказе равномерно размазывалась по всему кластеру.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 задач по шардированию</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: ключи шардирования, Consistent Hashing и горячие ключи</div>
            <div class="widget-subtitle">6 практических кейсов с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и спроектируйте схему шардирования для сервиса доставки еды (заказы, рестораны, курьеры):</p>
      <ol>
        <li>По какому ключу вы бы шардировали таблицу <code>orders</code> (по <code>order_id</code>, <code>user_id</code>, <code>restaurant_id</code> или <code>city_id</code>)? Какие запросы станут быстрыми, а какие потребуют вторичного индекса?</li>
        <li>Что произойдёт вечером в пятницу, когда крупная сеть фастфуда запустит промокод и создаст hot key? Как вы защитите шард?</li>
        <li>Опишите по шагам, как перенести горячий шард на новое железо без остановки приёма заказов.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>David Karger et al. — «Consistent Hashing and Random Trees» (STOC, 1997)</strong> — оригинальная работа по консистентному хешированию для распределённых кэшей.</li>
        <li><strong>John Lamping, Eric Veach — «A Fast, Minimal Memory, Consistent Hash Algorithm» (Google, 2014)</strong> — статья про Jump Consistent Hash.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications» (глава 6: Partitioning)</strong> — полный разбор range/hash, вторичных индексов и ребалансировки.</li>
        <li><strong>Vitess Documentation — «VReplication &amp; Resharding Architecture»</strong> — реальный продакшен-механизм онлайн-разделения шардов MySQL в YouTube и Slack.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Consistent Hashing Ring Simulator */
    const palette = ['#2563EB', '#0F766E', '#D97706', '#DC2626', '#7C3AED', '#0891B2', '#DB2777', '#4F46E5'];
    let nodeIds = [1, 2, 3, 4];
    let nextNodeId = 5;
    let vnodesPerNode = 16;

    // Deterministic FNV-1a 32-bit hash
    function fnv1a(str) {
      let h = 2166136261;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    }

    // Pre-generate 1000 keys
    const sampleKeys = [];
    for (let i = 0; i < 1000; i++) {
      sampleKeys.push(fnv1a(`order_key_${i}_prod`));
    }

    let prevOwnerMap = null;
    let prevModuloMap = null;
    let lastMovedCH = 0;
    let lastMovedMod = 0;

    const ringSvg = rootEl.querySelector('#chRingSvg');
    const loadBars = rootEl.querySelector('#chLoadBars');
    const chMetrics = rootEl.querySelector('#chMetrics');
    const chVerdict = rootEl.querySelector('#chVerdict');

    function computeAssignments() {
      const ring = [];
      nodeIds.forEach((id) => {
        for (let v = 0; v < vnodesPerNode; v++) {
          ring.push({
            pos: fnv1a(`srv-${id}-vnode-${v * 31 + 7}`),
            nodeId: id
          });
        }
      });
      ring.sort((a, b) => a.pos - b.pos);

      const chAssign = new Array(sampleKeys.length);
      const modAssign = new Array(sampleKeys.length);
      const counts = {};
      nodeIds.forEach((id) => (counts[id] = 0));

      for (let i = 0; i < sampleKeys.length; i++) {
        const kh = sampleKeys[i];
        // Binary search first ring point >= kh
        let lo = 0;
        let hi = ring.length - 1;
        let idx = 0;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          if (ring[mid].pos >= kh) {
            idx = mid;
            hi = mid - 1;
          } else {
            lo = mid + 1;
          }
        }
        const owner = ring[idx].nodeId;
        chAssign[i] = owner;
        counts[owner]++;
        modAssign[i] = nodeIds[kh % nodeIds.length];
      }

      if (prevOwnerMap) {
        let movedCH = 0;
        let movedMod = 0;
        for (let i = 0; i < sampleKeys.length; i++) {
          if (chAssign[i] !== prevOwnerMap[i]) movedCH++;
          if (modAssign[i] !== prevModuloMap[i]) movedMod++;
        }
        lastMovedCH = movedCH;
        lastMovedMod = movedMod;
      }
      prevOwnerMap = chAssign;
      prevModuloMap = modAssign;

      return { ring, counts };
    }

    function renderRing() {
      if (!ringSvg || !loadBars) return;
      const { ring, counts } = computeAssignments();
      const cx = 150;
      const cy = 150;
      const r = 112;
      const maxHash = 4294967296;

      // Render ring dots (cap visual dots to 240 so SVG stays crisp)
      const step = Math.max(1, Math.floor(ring.length / 220));
      let dotsSvg = '';
      for (let i = 0; i < ring.length; i += step) {
        const pt = ring[i];
        const angle = (pt.pos / maxHash) * Math.PI * 2 - Math.PI / 2;
        const x = cx + r * Math.cos(angle);
        const y = cy + r * Math.sin(angle);
        const color = palette[(pt.nodeId - 1) % palette.length];
        const rad = vnodesPerNode <= 8 ? 5.5 : 3.5;
        dotsSvg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad}" fill="${color}" opacity="0.9" />`;
      }

      ringSvg.innerHTML = `
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border-strong)" stroke-width="2" />
        ${dotsSvg}
        <text x="${cx}" y="${cy - 8}" text-anchor="middle" fill="var(--text)" font-family="var(--font-mono)" font-size="16" font-weight="700">${nodeIds.length} серв.</text>
        <text x="${cx}" y="${cy + 14}" text-anchor="middle" fill="var(--text-muted)" font-family="var(--font-mono)" font-size="12">${vnodesPerNode} vnodes/серв.</text>
        <text x="${cx}" y="${cy + 32}" text-anchor="middle" fill="var(--text-muted)" font-family="var(--font-mono)" font-size="11">всего ${ring.length} точек</text>
      `;

      const avg = 1000 / nodeIds.length;
      let maxLoad = 0;
      let minLoad = 1000;
      let sqSum = 0;

      const barsHTML = nodeIds
        .map((id) => {
          const c = counts[id];
          if (c > maxLoad) maxLoad = c;
          if (c < minLoad) minLoad = c;
          sqSum += Math.pow(c - avg, 2);
          const pct = (c / 1000) * 100;
          const color = palette[(id - 1) % palette.length];
          return `
            <div style="margin-bottom: 10px;">
              <div style="display:flex; justify-content:space-between; font-size:12.5px; font-family:var(--font-mono); margin-bottom:4px;">
                <span><strong style="color:${color};">●</strong> Server-${id}</span>
                <span>${c} ключей (${pct.toFixed(1)}%)</span>
              </div>
              <div style="height:8px; border-radius:99px; background:var(--bg-subtle); overflow:hidden;">
                <div style="height:100%; width:${Math.min(100, pct * 1.6)}%; background:${color}; border-radius:99px; transition:width 0.2s;"></div>
              </div>
            </div>
          `;
        })
        .join('');

      loadBars.innerHTML = barsHTML;

      const stdDevPct = (Math.sqrt(sqSum / nodeIds.length) / avg) * 100;
      const skewRatio = minLoad > 0 ? (maxLoad / minLoad).toFixed(2) : '∞';

      chMetrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Разброс нагрузки (StdDev)</div>
          <div class="metric-value" style="color: ${stdDevPct > 25 ? 'var(--rose)' : stdDevPct > 12 ? 'var(--amber)' : 'var(--emerald)'};">${stdDevPct.toFixed(1)}%</div>
          <div class="metric-hint">max / min = ${skewRatio}× (идеал 1.00×)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Переехало ключей (Ring)</div>
          <div class="metric-value" style="color: var(--emerald);">${(lastMovedCH / 10).toFixed(1)}%</div>
          <div class="metric-hint">при последнем изменении кластера</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Переехало бы при hash % N</div>
          <div class="metric-value" style="color: var(--rose);">${(lastMovedMod / 10).toFixed(1)}%</div>
          <div class="metric-hint">почти весь кэш/данные в сброс</div>
        </div>
      `;

      chVerdict.innerHTML =
        vnodesPerNode <= 4
          ? `<strong>Сильный перекос без vnodes (StdDev ${stdDevPct.toFixed(1)}%, разброс ${skewRatio}×):</strong> самый загруженный сервер получает в ${skewRatio} раза больше ключей, чем самый свободный. Нажмите «32 vnodes» или «128 vnodes» и посмотрите, как выравнивается нагрузка.`
          : `<strong>Баланс с ${vnodesPerNode} vnodes на узел:</strong> отклонение упало до ${stdDevPct.toFixed(1)}%. Нажмите «+ Добавить сервер» или «− Удалить сервер», чтобы увидеть разницу: на кольце переезжает ~${(100 / Math.max(1, nodeIds.length)).toFixed(0)}% ключей вместо ~${(100 - 100 / Math.max(2, nodeIds.length)).toFixed(0)}% при <code>hash(k) % N</code>.`;
    }

    const addBtn = rootEl.querySelector('#chAddNodeBtn');
    const remBtn = rootEl.querySelector('#chRemoveNodeBtn');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        if (nodeIds.length >= 8) {
          if (helpers && helpers.showToast) helpers.showToast('Максимум 8 серверов в симуляторе');
          return;
        }
        nodeIds.push(nextNodeId++);
        renderRing();
      });
    }
    if (remBtn) {
      remBtn.addEventListener('click', () => {
        if (nodeIds.length <= 2) {
          if (helpers && helpers.showToast) helpers.showToast('Минимум 2 сервера для сравнения');
          return;
        }
        nodeIds.pop();
        renderRing();
      });
    }
    rootEl.querySelectorAll('#chSimWidget .preset-btn[data-vnodes]').forEach((btn) => {
      btn.addEventListener('click', () => {
        vnodesPerNode = Number(btn.dataset.vnodes);
        prevOwnerMap = null; // reset move counter when changing vnode count
        lastMovedCH = 0;
        lastMovedMod = 0;
        renderRing();
      });
    });
    renderRing();

    /* 2. Secondary Index SVG Inspector */
    const idxDetails = {
      local_idx: {
        title: 'Local Secondary Index (Document-Partitioned)',
        badge: 'Быстрая локальная запись · Дорогое scatter-gather чтение',
        role: 'Каждый шард поддерживает свой независимый вторичный индекс только по строкам, живущим на этом шарде. При записи (INSERT/UPDATE) меняется только один шард — распределённые транзакции не нужны.',
        failure: 'Чтение по вторичному индексу вынуждено веером опрашивать ВСЕ шарды (scatter-gather) и объединять результаты. При 64 шардах резко растёт p99 и CPU нагрузка.',
        mitigation: 'Используется в MongoDB, Cassandra, Elasticsearch, Riak. Хорош, если запросы по вторичному индексу редкие, или если в условии всегда указан и partition key (тогда опрашивается 1 шард).'
      },
      global_idx: {
        title: 'Global Secondary Index (Term-Partitioned)',
        badge: 'Точечное чтение (1 шард) · Сложная кросс-шардовая запись',
        role: 'Вторичный индекс сам шардирован по значению индексируемого поля (например, по seller_id) и хранит ссылки на основные шарды. Чтение по seller_id идёт строго в 1 индексный шард.',
        failure: 'Одна запись документа затрагивает несколько шардов (основной шард + шарды всех глобальных индексов). Синхронное обновление требует 2PC (медленно и хрупко), а асинхронное (DynamoDB GSI, CDC) приносит лаг согласованности.',
        mitigation: 'В DynamoDB GSI обновляются асинхронно (eventual consistency); в CockroachDB / Spanner — синхронно через распределённые транзакции с платой в latency.'
      }
    };

    const idxInspector = rootEl.querySelector('#secIdxInspector');
    const idxNodes = rootEl.querySelectorAll('#secIdxWidget .svg-node');

    function renderIdx(key) {
      const info = idxDetails[key];
      if (!info || !idxInspector) return;
      idxNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      idxInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-violet">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Компромисс</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Где применяют</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    idxNodes.forEach((node) => {
      node.addEventListener('click', () => renderIdx(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderIdx(node.dataset.node);
        }
      });
    });
    renderIdx('local_idx');

    /* 3. Level Comparison Tabs */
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

    /* 4. Accordion */
    rootEl.querySelectorAll('#trapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Вы шардируете таблицу логов датчиков по диапазонам (Range Partitioning) с ключом timestamp. В кластере 20 серверов. Какая проблема возникнет немедленно?',
        options: [
          'Все 100% текущих вставок пойдут в один-единственный последний шард (hot spot), а остальные 19 шардов будут простаивать на запись',
          'Диапазонные запросы за прошлый час перестанут работать',
          'Потребуется 2PC для каждой вставки',
          'Consistent Hashing несовместим с timestamp'
        ],
        answer: 0,
        explanation: 'Монотонно растущий ключ при range-шардировании всегда бьёт в правый край. Решение — составной ключ (sensor_id, timestamp) или префикс/соль.'
      },
      {
        q: '2. Зачем в кольце Consistent Hashing каждому физическому серверу назначают 100–200 виртуальных узлов (vnodes)?',
        options: [
          'Чтобы увеличить объём диска сервера в 100 раз',
          'Чтобы убрать необходимость в сетевом соединении',
          'Чтобы выровнять распределение ключей между узлами и при отказе одного сервера размазать его нагрузку по всему кластеру, а не на одного соседа',
          'Чтобы поддержать SQL JOIN между шардами'
        ],
        answer: 2,
        explanation: 'Без vnodes случайное размещение узлов даёт сильный перекос, а падение узла передаёт 100% его трафика единственному следующему узлу по часовой стрелке.'
      },
      {
        q: '3. В распределённом кэше на 10 серверов использовали hash(key) % 10. Один сервер вышел из строя, осталось 9. Какая примерно доля кэш-ключей промахнётся и ударит в БД?',
        options: [
          'Ровно 10% (ключи упавшего сервера)',
          '0%, потому что Redis сам перенесёт ключи',
          'Ровно 50%',
          'Около 90% всех ключей, потому что остаток от деления на 9 почти не совпадает с остатком от деления на 10'
        ],
        answer: 3,
        explanation: 'При смене делителя с 10 на 9 совпадают лишь ~10% остатков — остальные ~90% ключей сменят целевой сервер, вызвав шторм промахов в базу.'
      },
      {
        q: '4. В соцсети таблица постов шардирована по author_id (hash). У 99,9% пользователей по 200 подписчиков, но у 50 знаменитостей — по 20 миллионов, и их ключ author_id кладёт один шард. Что поможет лучше всего?',
        options: [
          'Увеличить число шардов с 16 до 128 — ключ знаменитости размажется сам',
          'Применить Key Salting (celeb_id#0..N) для записи + локальный/распределённый кэш для чтения горячих профилей',
          'Перейти с Hash на Range Partitioning по author_id',
          'Отключить репликацию на этом шарде'
        ],
        answer: 1,
        explanation: 'Увеличение числа шардов не делит ОДИН ключ: он всё равно попадёт ровно в один шард. Нужен либо кэш (для чтений), либо выборочный salting / выделенная обработка для записей.'
      },
      {
        q: '5. Чем Global Secondary Index (например, в DynamoDB) отличается от Local Secondary Index?',
        options: [
          'Global индекс всегда требует scatter-gather по всем шардам на чтение',
          'Local индекс нельзя использовать вместе с Hash Partitioning',
          'Global индекс шардирован по индексируемому полю (быстрое точечное чтение с 1 индексного шарда), но его обновление при записи затрагивает другой шард и обычно выполняется асинхронно',
          'Global индекс хранится только в браузере клиента'
        ],
        answer: 2,
        explanation: 'Local индекс делает запись дешёвой, но чтение дорогим (scatter-gather). Global индекс переворачивает компромисс: чтение точечное, но запись требует кросс-шардовой синхронизации (чаще асинхронной с небольшим лагом).'
      },
      {
        q: '6. Как Vitess выполняет разделение переполненного шарда MySQL на два новых шарда в продакшене без длительного простоя?',
        options: [
          'Копирует снапшот, догоняет изменения по потоку binlog (VReplication), сверяет данные (VDiff) и делает короткое атомарное переключение записи (cutover на сотни миллисекунд) с обратной репликацией для отката',
          'Останавливает весь сервис на 4 часа и переносит SQL-дамп',
          'Просто меняет формулу % N и удаляет старые данные',
          'Создаёт новый пустой шард и теряет старую историю'
        ],
        answer: 0,
        explanation: 'Четырёхфазный онлайн-решардинг (Copy → Catch-up → Verify → Atomic Cutover + Reverse Replication) позволяет делить терабайтные шарды почти незаметно для пользователей.'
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

    /* 6. Practice Notes Button */
    const practiceNotesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceNotesBtn) {
      practiceNotesBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
