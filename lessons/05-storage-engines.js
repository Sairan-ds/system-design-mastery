window.SD_LESSONS['05-storage-engines'] = {
  lead: 'Спор «SQL против NoSQL» почти всегда бьёт мимо цели. Реальная разница производительности, задержек и цены дисков скрыта уровнем ниже — в том, как движок кладёт байты на диск: перезаписывает страницы B+Tree на месте или дописывает неизменяемые сегменты LSM-дерева.',
  html: `
    <section class="lesson-section">
      <h2 id="btree">B+Tree: страницы, сплиты, WAL и checkpoint</h2>
      <p>Реляционные СУБД (PostgreSQL, MySQL InnoDB, SQLite, Oracle) хранят данные и индексы в структурах <strong>B+Tree</strong>. Минимальная единица чтения и записи на диск — фиксированная страница (<strong>page</strong>): <code>8 КБ</code> в PostgreSQL и <code>16 КБ</code> в InnoDB. Внутренние узлы дерева содержат только ключи и указатели на дочерние страницы, а все значения (или указатели на кучу строк) лежат в листьях, связанных двусвязным списком для быстрых диапазонных сканов (<code>BETWEEN</code>, <code>ORDER BY</code>).</p>
      <p>Благодаря высокому коэффициенту ветвления (fan-out ~300–500 ключей на страницу) дерево на <strong>1 миллиард строк</strong> имеет высоту всего <strong>4 уровня</strong>. Верхние 2–3 уровня помещаются в оперативной памяти (<code>shared_buffers</code> / <code>innodb_buffer_pool</code>), поэтому поиск по ключу занимает максимум 1 случайное чтение с диска.</p>

      <h3>Как B+Tree не теряет данные и почему оно дорого на случайную запись</h3>
      <ul>
        <li><strong>Обновление на месте (in-place update):</strong> чтобы изменить 40 байт одной строки, БД считывает в RAM всю страницу (8–16 КБ), меняет её и позже сбрасывает обратно на диск целиком. Если вставка не помещается на заполненную страницу, происходит <strong>page split</strong> — выделяется новая страница, половина ключей переносится, обновляется родитель. При случайных ключах вроде UUIDv4 страницы расщепляются постоянно, оставаясь заполненными лишь на ~50–65% (фрагментация).</li>
        <li><strong>Write-Ahead Log (WAL):</strong> перезаписывать страницы дерева напрямую при каждом <code>COMMIT</code> опасно — падение питания посреди сплита разрушит дерево. Поэтому любое изменение сначала дописывается последовательно в журнал <strong>WAL</strong> с вызовом <code>fsync()</code>, и только потом «грязные» страницы (dirty pages) асинхронно сбрасываются на диск фоновым процессом <strong>checkpoint</strong>.</li>
        <li><strong>Full-Page Writes (PostgreSQL) / Doublewrite Buffer (InnoDB):</strong> файловая система и SSD пишут секторами по 4 КБ, а страница БД весит 8–16 КБ. Если электричество пропадёт на полпути, страница окажется «разорванной» (torn page). Чтобы защититься, PostgreSQL после каждого чекпойнта при первом изменении страницы пишет в WAL <em>всю 8 КБ страницу целиком</em>, что дополнительно раздувает <strong>Write Amplification</strong>.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="lsm-tree">LSM-Tree: MemTable, SSTable, Bloom Filter и Compaction</h2>
      <p>Движки вроде <strong>RocksDB</strong>, <strong>LevelDB</strong>, <strong>Cassandra</strong>, <strong>ScyllaDB</strong>, <strong>HBase</strong> и <strong>Pebble</strong> (в CockroachDB) используют <strong>Log-Structured Merge-Tree (LSM-Tree)</strong>. Их главная идея: превратить любую случайную запись в быструю последовательную запись (append-only), полностью отказавшись от перезаписи файлов на месте.</p>
      <p>Кликните по любому элементу схемы ниже, чтобы разобрать путь записи, путь чтения и то, где в LSM рождаются скрытые тормоза.</p>

      <div class="widget-card" id="lsmDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Внутреннее устройство LSM-Tree (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому компоненту пути записи и чтения, чтобы увидеть детали и риски</div>
          </div>
          <span class="badge badge-emerald">Append-Only + Compaction</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 265" role="img" aria-label="Архитектура LSM-Tree: WAL, MemTable, SSTables уровней L0-L2, Bloom Filter и Compaction">
              <defs>
                <marker id="arrow-05" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="68" x2="156" y2="68" marker-end="url(#arrow-05)" />
                <path class="svg-arrow" d="M 62 102 L 62 162 L 156 162" marker-end="url(#arrow-05)" />
                <line class="svg-arrow" x1="286" y1="68" x2="334" y2="68" marker-end="url(#arrow-05)" />
                <line class="svg-arrow" x1="468" y1="68" x2="516" y2="68" marker-end="url(#arrow-05)" />
                <line class="svg-arrow" x1="650" y1="68" x2="692" y2="68" marker-end="url(#arrow-05)" />
                <path class="svg-arrow" d="M 401 102 L 401 148" marker-end="url(#arrow-05)" stroke-dasharray="4 3" />
                <path class="svg-arrow" d="M 583 102 L 583 148" marker-end="url(#arrow-05)" stroke-dasharray="4 3" />
              </g>

              <text x="158" y="22" fill="var(--accent)" font-size="11" font-family="var(--font-mono)" font-weight="700">RAM (ПАМЯТЬ)</text>
              <text x="336" y="22" fill="var(--emerald)" font-size="11" font-family="var(--font-mono)" font-weight="700">ДИСК (НЕИЗМЕНЯЕМЫЕ SSTABLE-ФАЙЛЫ)</text>

              <g class="svg-node active" data-node="write_client" tabindex="0">
                <rect x="12" y="34" width="100" height="68" rx="10" />
                <text class="node-label" x="62" y="63" text-anchor="middle">PUT / DEL</text>
                <text class="node-sub" x="62" y="82" text-anchor="middle">Запрос записи</text>
              </g>

              <g class="svg-node" data-node="memtable" tabindex="0">
                <rect x="158" y="34" width="128" height="68" rx="10" />
                <text class="node-label" x="222" y="63" text-anchor="middle">MemTable</text>
                <text class="node-sub" x="222" y="82" text-anchor="middle">SkipList в RAM</text>
              </g>

              <g class="svg-node" data-node="wal" tabindex="0">
                <rect x="158" y="130" width="128" height="64" rx="10" />
                <text class="node-label" x="222" y="158" text-anchor="middle">WAL (Диск)</text>
                <text class="node-sub" x="222" y="177" text-anchor="middle">Append-only</text>
              </g>

              <g class="svg-node" data-node="l0" tabindex="0">
                <rect x="336" y="34" width="132" height="68" rx="10" />
                <text class="node-label" x="402" y="63" text-anchor="middle">L0 SSTables</text>
                <text class="node-sub" x="402" y="82" text-anchor="middle">Перекрыв. ключи</text>
              </g>

              <g class="svg-node" data-node="compaction" tabindex="0">
                <rect x="518" y="34" width="132" height="68" rx="10" />
                <text class="node-label" x="584" y="63" text-anchor="middle">L1..Ln SSTables</text>
                <text class="node-sub" x="584" y="82" text-anchor="middle">Сортир. уровни</text>
              </g>

              <g class="svg-node" data-node="tombstones" tabindex="0">
                <rect x="694" y="34" width="114" height="68" rx="10" />
                <text class="node-label" x="751" y="63" text-anchor="middle">Compaction</text>
                <text class="node-sub" x="751" y="82" text-anchor="middle">Merge + GC</text>
              </g>

              <g class="svg-node" data-node="bloom" tabindex="0">
                <rect x="336" y="150" width="314" height="68" rx="10" />
                <text class="node-label" x="493" y="179" text-anchor="middle">Bloom Filters + Block Cache (путь чтения)</text>
                <text class="node-sub" x="493" y="198" text-anchor="middle">~10 бит/ключ → отсекают ~99% лишних SSTables</text>
              </g>

              <text x="410" y="248" text-anchor="middle" fill="var(--text-muted)" font-size="11.5" font-family="var(--font-sans)">
                Удаление (DELETE) в LSM не стирает байты — оно дописывает специальную запись-надгробие (Tombstone)
              </text>
            </svg>
          </div>
          <div class="diagram-inspector" id="lsmInspector"></div>
        </div>
      </div>

      <h3>Три неизбежных компромисса: RUM Conjecture (Read / Update / Memory-Space)</h3>
      <p>Исследователи из Гарварда (Manos Athanassoulis et al.) сформулировали правило <strong>RUM</strong>: любой движок хранения может оптимизировать максимум два из трёх параметров — усиление чтения (<strong>Read Amplification</strong>), усиление записи (<strong>Write Amplification</strong>) и усиление пространства (<strong>Space Amplification</strong>) — за счёт третьего.</p>
      <ul>
        <li><strong>Leveled Compaction (RocksDB по умолчанию, LevelDB):</strong> каждый уровень L1..Ln в ~10× больше предыдущего и не имеет перекрывающихся диапазонов ключей. Низкий Space Amp (~1.11×) и предсказуемое чтение, но высокий Write Amp (данные переписываются при спусках по уровням до 10–30×).</li>
        <li><strong>Size-Tiered / Universal Compaction (Cassandra по умолчанию):</strong> сливает несколько файлов примерно одного размера. Низкий Write Amp (подходит под огромный поток вставок), но Space Amp достигает <strong>2×</strong> (на диске нужно держать 50% свободного места под слияние гигантских SSTables) и выше Read Amp.</li>
      </ul>

      <div class="widget-card" id="engineSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор B+Tree vs LSM-Tree: усиление записи, чтения и диска</div>
            <div class="widget-subtitle">Подберите профиль нагрузки и сравните, как поведут себя движки под капотом</div>
          </div>
          <span class="badge badge-accent">RUM Trade-off</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="enginePresets">
            <button type="button" class="preset-btn" data-preset="oltp">Классический OLTP (80% read, 20% update)</button>
            <button type="button" class="preset-btn" data-preset="events">Журнал событий / Чат (85% write, append)</button>
            <button type="button" class="preset-btn" data-preset="uuid4">Случайные вставки UUIDv4 (60% write)</button>
            <button type="button" class="preset-btn" data-preset="kv_scan">KV с частым чтением отсутствующих ключей</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="engWritePct">Доля операций записи (Write %)</label>
                <span class="calc-field-val" id="engWriteVal"></span>
              </div>
              <input type="range" id="engWritePct" min="5" max="95" step="5" value="20" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="engRandPct">Случайность ключей (0% = sequential, 100% = UUIDv4)</label>
                <span class="calc-field-val" id="engRandVal"></span>
              </div>
              <input type="range" id="engRandPct" min="0" max="100" step="10" value="30" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="engValBytes">Размер записи (байт)</label>
                <span class="calc-field-val" id="engValBytesVal"></span>
              </div>
              <input type="range" id="engValBytes" min="64" max="4096" step="64" value="256" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="engCompact">Compaction в LSM (0 = Leveled, 1 = Size-Tiered)</label>
                <span class="calc-field-val" id="engCompactVal"></span>
              </div>
              <input type="range" id="engCompact" min="0" max="1" step="1" value="0" />
            </div>
          </div>

          <div class="calc-metrics" id="engineMetrics"></div>
          <div class="calc-verdict" id="engineVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mvcc-vacuum">MVCC и сборка мусора: PostgreSQL VACUUM против MySQL Undo Log</h2>
      <p>Чтобы читатели не блокировали писателей, современные реляционные БД используют <strong>MVCC (Multi-Version Concurrency Control)</strong>: вместо перезаписи строки на месте БД сохраняет несколько её версий с метками транзакций, и каждая транзакция видит согласованный снимок (snapshot) на момент своего старта. Но две главные открытые СУБД реализуют MVCC принципиально по-разному — и это вызывает разные производственные аварии.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Механизм</th>
              <th>PostgreSQL (Heap + Tuple Versions)</th>
              <th>MySQL InnoDB (Clustered Index + Undo Log)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Где лежат старые версии</strong></td>
              <td>Прямо в основной таблице (heap) рядом со свежими строками (<code>xmin / xmax</code>).</td>
              <td>В отдельном буфере <strong>Undo Log</strong>; в таблице (clustered index по PK) лежит только актуальная версия.</td>
            </tr>
            <tr>
              <td><strong>Цена <code>UPDATE</code></strong></td>
              <td>Создаёт новую копию строки в heap. Если изменилась индексируемая колонка (не HOT-update), приходится обновлять <em>все</em> вторичные индексы (write amplification Uber 2016!).</td>
              <td>Обновляет строку на месте, старую дельту кладёт в Undo Log. Вторичные индексы хранят PK, а не физический адрес — их не трогают, если колонка индекса не менялась.</td>
            </tr>
            <tr>
              <td><strong>Сборка мусора</strong></td>
              <td>Фоновый <code>autovacuum</code> вычищает мёртвые кортежи. Если он не успевает — таблица пухнет (<strong>bloat</strong>), а через 2 млрд транзакций грозит <strong>XID wraparound</strong>.</td>
              <td>Фоновый purge thread очищает Undo Log. Длинная открытая транзакция растит <em>History List Length</em> и замедляет чтения.</td>
            </tr>
            <tr>
              <td><strong>Вторичный индекс → строка</strong></td>
              <td>Хранит физический адрес <code>ctid</code> (номер страницы + слот): быстрый прямой переход, но дорого при update.</td>
              <td>Хранит значение Primary Key: дополнительный поиск по clustered B+Tree (double lookup), но дешёвый update.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-note">
        <div class="callout-title">Почему Uber в 2016 переехал с PostgreSQL на MySQL</div>
        <p>В знаменитой статье инженеров Uber одна из главных причин — именно архитектура MVCC в PostgreSQL: при частом обновлении неключевых полей (статус поездки, координаты) с несколькими вторичными индексами каждый <code>UPDATE</code> порождал новые записи во всех индексах (если не срабатывал HOT-update) и раздувал объём WAL при репликации. В InnoDB вторичные индексы ссылаются на логический PK, поэтому обновление неиндексированного поля не трогает индексы.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="columnar">Колоночные хранилища (ClickHouse, Parquet) и OLAP</h2>
      <p>В OLTP-системе (заказы, переводы, профили) вы читаете и обновляете 1–10 строк целиком — здесь побеждает построчное хранение (row-oriented). В аналитике (OLAP) запрос звучит иначе: <code>SELECT country, avg(price) FROM orders WHERE date &gt;= '2026-01-01' GROUP BY country</code>. Из таблицы на 80 колонок и 10 миллиардов строк вам нужны всего <strong>3 колонки</strong>.</p>
      <ul>
        <li><strong>Построчная БД</strong> вынуждена прочитать с диска все 80 колонок (терабайты мусора ради 3 полей).</li>
        <li><strong>Колоночное хранилище</strong> (ClickHouse MergeTree, Apache Parquet, Snowflake, BigQuery) кладёт каждую колонку в отдельный непрерывный файл/блок. Запрос читает только 3 колонки (в 20–30× меньше I/O).</li>
        <li><strong>Экстремальное сжатие:</strong> значения внутри одной колонки однородны (например, <code>country</code> или отсортированный <code>timestamp</code>). Кодирование Delta, Run-Length Encoding (RLE), Dictionary и ZSTD сжимают данные в <strong>5–15 раз</strong>.</li>
        <li><strong>Векторизованное исполнение (SIMD):</strong> процессор складывает по 8–16 чисел из непрерывного массива за одну инструкцию AVX2/AVX-512 вместо построчной интерпретации.</li>
      </ul>
      <p><strong>Цена колоночного хранения:</strong> точечные <code>UPDATE</code> и <code>DELETE</code> по одной строке крайне дороги (приходится переписывать целые сжатые блоки/парты). Поэтому в ClickHouse данные вставляют крупными батчами (тысячи строк за запрос), а изменения делают через добавление версий (<code>ReplacingMergeTree</code>) или фоновые мутации.</p>
    </section>

    <section class="lesson-section">
      <h2 id="db-matrix">Матрица выбора БД по паттерну нагрузки</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Паттерн нагрузки</th>
              <th>Оптимальный класс движка</th>
              <th>Типичные представители</th>
              <th>Чего избегать</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Транзакции, сложные связи, уникальность, деньги</td>
              <td>Row-oriented B+Tree + ACID</td>
              <td>PostgreSQL, MySQL InnoDB, CockroachDB / Spanner</td>
              <td>Eventual KV без транзакций; колоночные OLAP.</td>
            </tr>
            <tr>
              <td>Сверхвысокая запись по ключу + чтение по ключу/диапазону (чаты, таймлайны, IoT)</td>
              <td>Распределённый LSM-Tree (Wide-Column / KV)</td>
              <td>Cassandra, ScyllaDB, DynamoDB, RocksDB/MyRocks</td>
              <td>Один узел B+Tree с множеством вторичных индексов.</td>
            </tr>
            <tr>
              <td>Аналитика, агрегации по миллиардам строк, логи и метрики</td>
              <td>Columnar / TSDB</td>
              <td>ClickHouse, Parquet + DuckDB/Trino, VictoriaMetrics</td>
              <td><code>GROUP BY</code> по 500 млн строк в боевом PostgreSQL.</td>
            </tr>
            <tr>
              <td>Субмиллисекундные чтения, сессии, рейтинги, rate limiter</td>
              <td>In-memory Data Structures</td>
              <td>Redis / Valkey, Memcached, Dragonfly</td>
              <td>Использовать кэш как единственную БД без понимания RPO при краше.</td>
            </tr>
            <tr>
              <td>Полнотекстовый поиск, фасеты, морфология</td>
              <td>Inverted Index (Lucene)</td>
              <td>Elasticsearch, OpenSearch, Meilisearch</td>
              <td><code>LIKE '%query%'</code> в SQL и хранение единственного источника истины в Elastic.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: выбор хранилища для чата и аналитики</h2>
      <p>Задача: <strong>«Мессенджер принимает 120 000 сообщений в секунду (до 2 ТБ новых данных в сутки). Пользователи читают последние 50 сообщений своего чата, а продукт-менеджеры строят отчёты по активности по странам за последний год».</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Выбор движка хранения: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как физика движков разделяет операционное и аналитическое хранилище</div>
          </div>
          <span class="badge badge-violet">Кейс: 120k msg/s + отчёты за год</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> положить всё в MongoDB или один крупный PostgreSQL с индексом по <code>(chat_id, created_at)</code>, а отчёты гонять по ночам тяжёлым SQL-запросом с read-реплики.</p>
            <p><strong>Что сломается:</strong> 120 000 write TPS и 2 ТБ/сутки (730 ТБ/год!) разорвут один экземпляр B+Tree по IOPS и по размеру WAL/VACUUM в первый же день. Аналитический запрос по годовой истории перегреет кэш реплики и положит чтение.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не учёл ни потолок записи одного B+Tree, ни конфликт OLTP/OLAP паттернов.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> для самих сообщений — шардированный LSM-кластер (ScyllaDB / Cassandra) с ключом партиции <code>(chat_id, bucket_month)</code> и clustering key <code>message_id DESC</code> (Snowflake/TimeUUID). Параллельно события летят через Kafka в ClickHouse для годовой аналитики.</p>
            <p><strong>Сильные стороны:</strong> LSM глотает 120k append-only вставок линейно, чтение последних 50 сообщений — один последовательный диапазон в одном бакете, аналитика полностью изолирована в колоночном движке.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior — идеально разведены движки под паттерны доступа.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Предотвращает «раздутые партиции» и шторм компакшена.</strong> Замечает, что без временного бакета <code>bucket_month</code> (или адаптивного бакета для огромных каналов) один групповой чат на миллион сообщений создаст гигантскую партицию (>100 МБ), тормозящую compaction и GC в Cassandra. Для append-only чатов выбирает <strong>TimeWindowCompactionStrategy (TWCS)</strong>, чтобы старые SSTables никогда не переписывались.</p>
            <p><strong>2. Контролирует удаления (tombstones) и бюджет диска.</strong> Объясняет, что удаление чатов по TTL с TWCS сбрасывает целые файлы SSTable без генерации миллионных tombstones. Старые чаты старше 90 дней переносит в холодный слой (S3/Parquet или сжатый блок), экономя миллионы долларов на NVMe при 730 ТБ/год.</p>
            <p><strong>3. Гарантирует порядок и метаданные отдельно.</strong> Сами сообщения лежат в LSM (ScyllaDB), а список участников, права и непрочитанные счётчики могут жить в более компактном транзакционном хранилище или шардированном SQL, где нужны строгие инварианты.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-инженер знает конкретные стратегии compaction (TWCS), ограничения размера партиции и экономику петабайтного хранения.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 производственных сбоя движков хранения</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>UUIDv4 как первичный ключ в B+Tree</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> после перехода с <code>BIGSERIAL</code> на случайный UUIDv4 скорость вставок падает в 5–10×, как только индекс перестаёт целиком влезать в RAM.</p>
            <p><strong>Механика:</strong> каждая вставка попадает в случайную листовую страницу (промах кэша → случайное чтение с диска → сплит страницы → запись 8–16 КБ в WAL/диск). Замена на монотонно растущий <strong>UUIDv7</strong> или <strong>Snowflake ID</strong> возвращает локальность вставки в правый край дерева.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>PostgreSQL Autovacuum Starvation и XID Wraparound</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> забытая транзакция в статусе <code>idle in transaction</code> висит 12 часов; autovacuum не может удалить мёртвые версии строк новее неё. Таблица раздувается в 4×, а при исчерпании 32-битного счётчика XID (~2 млрд) PostgreSQL принудительно останавливает все записи в базу.</p>
            <p><strong>Защита:</strong> настраивайте <code>idle_in_transaction_session_timeout</code> (например, 30–60 с), агрессивный <code>autovacuum</code> для hot-таблиц и алерт на <code>age(datfrozenxid)</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>LSM Write Stalls (замирание записей из-за Compaction)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при длительном пике вставок в RocksDB/Cassandra фоновый compaction не успевает сливать L0 SSTables. Когда число файлов L0 достигает лимита (например, 20–36), движок принудительно <strong>тормозит или останавливает все новые записи</strong>, и p99 улетает с 5 мс до нескольких секунд.</p>
            <p><strong>Защита:</strong> мониторьте глубину очереди L0 и pending compaction bytes, выделяйте достаточно IOPS/потоков на compaction и избегайте забивания диска выше 70%.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Очередь задач поверх LSM-БД (Tombstone Storm)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> команда строит очередь задач в Cassandra: воркеры добавляют записи и тут же удаляют обработанные. Через неделю чтение 10 актуальных задач занимает 5 секунд и падает с <code>TombstoneOverwhelmingException</code>.</p>
            <p><strong>Механика:</strong> каждое удаление создаёт tombstone, который не стирается до истечения <code>gc_grace_seconds</code> (по умолчанию 10 дней) и compaction. Сканер диапазона вынужден пролистать миллионы надгробий, прежде чем найти первую живую строку. Для очередей используйте брокер (Kafka/RabbitMQ/SQS), а не LSM-таблицу.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 вопросов по внутренностям БД</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: B+Tree, LSM-Tree, MVCC и колоночные БД</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и разберите главную таблицу вашего рабочего проекта:</p>
      <ol>
        <li>Какой движок хранения лежит под ней (B+Tree, LSM, колоночный)? Какой тип первичного ключа используется — монотонный или случайный?</li>
        <li>Сколько на таблице вторичных индексов и как часто происходит <code>UPDATE</code>? Есть ли риск MVCC bloat или лишней write amplification?</li>
        <li>Какой один запрос из вашего приложения сейчас бьёт в OLTP-базу, хотя по физике должен жить в колоночном хранилище или кэше?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Alex Petrov — «Database Internals» (O’Reilly, 2019)</strong> — подробнейший инженерный разбор страниц B+Tree, LSM-Tree, compaction и форматов хранения на диске.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications» (глава 3: Storage and Retrieval)</strong> — классическое сравнение B-Tree, LSM, OLTP и колоночных форматов.</li>
        <li><strong>RocksDB Wiki — «Leveled vs Universal Compaction» &amp; «Write Stalls»</strong> — боевые детали эксплуатации LSM-движка от Meta.</li>
        <li><strong>Uber Engineering — «Why Uber Engineering Switched from Postgres to MySQL» (2016)</strong> — показательный разбор MVCC, вторичных индексов и WAL-амплификации в продакшене.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive LSM-Tree SVG Inspector */
    const lsmDetails = {
      write_client: {
        title: 'Входящая запись (PUT / DELETE)',
        badge: 'O(log M) в RAM + append WAL',
        role: 'Запись не ищет место на диске. Движок добавляет запись в конец WAL и вставляет её в отсортированную структуру в памяти (MemTable).',
        failure: 'Если скорость вставок долго превышает скорость фонового сброса (flush) и compaction, срабатывает backpressure — Write Stall.',
        mitigation: 'Используйте батчевые записи (WriteBatch), контролируйте размер MemTable и лимит L0-файлов.'
      },
      wal: {
        title: 'Write-Ahead Log (Журнал предзаписи)',
        badge: 'Последовательный I/O (append-only)',
        role: 'Гарантирует сохранность (durability) данных из MemTable при внезапном падении питания. После успешного сброса MemTable в L0 старый WAL удаляется.',
        failure: 'Вызов <code>fsync()</code> на каждую одиночную запись ограничивает TPS латентностью диска (~2–5k/s); без group commit запись упирается в fsync.',
        mitigation: 'Group commit (объединение fsync десятков параллельных транзакций в один сброс) и быстрые NVMe диски с защитой от потери питания (PLP).'
      },
      memtable: {
        title: 'MemTable (SkipList / Red-Black Tree в RAM)',
        badge: 'Обычно 64–256 МБ на экземпляр',
        role: 'Хранит свежие записи отсортированными по ключу в памяти. Когда MemTable заполняется, она становится неизменяемой (Immutable) и фоном сбрасывается на диск как файл L0 SSTable.',
        failure: 'Слишком большой размер MemTable увеличивает время восстановления из WAL при рестарте и расход RAM; слишком маленький плодит сотни мелких L0-файлов.',
        mitigation: 'Балансируйте <code>write_buffer_size</code> (64–128 МБ) и держите 2–4 буфера для плавного переключения.'
      },
      l0: {
        title: 'L0 SSTables (Нулевой уровень на диске)',
        badge: 'Диапазоны ключей перекрываются!',
        role: 'Прямые дампы MemTable на диск. Каждый файл отсортирован внутри, но разные файлы L0 покрывают пересекающиеся диапазоны ключей.',
        failure: 'При чтении ключа, отсутствующего в MemTable, движок обязан проверить ВСЕ файлы L0 (пока compaction не сольёт их в L1). Накопление L0 резко бьёт по p99 чтения и вызывает Write Stall.',
        mitigation: 'Bloom Filters в памяти для каждого SSTable и достаточное число потоков compaction из L0 в L1.'
      },
      compaction: {
        title: 'SSTables уровней L1..Ln',
        badge: 'В Leveled диапазоны НЕ пересекаются',
        role: 'Отсортированные неизменяемые файлы данных. В Leveled Compaction на каждом уровне ≥ L1 ключ может находиться максимум в одном файле — его легко найти бинарным поиском по метаданным (Manifest).',
        failure: 'Каждый спуск данных на следующий уровень переписывает уже записанные байты (Write Amplification 10–30×), изнашивая ресурс записи SSD (TBW).',
        mitigation: 'Для крупных значений (>1–4 КБ) используют WiscKey / BlobDB (хранят ключи в LSM, а значения отдельно в append-only blob-файлах).'
      },
      tombstones: {
        title: 'Compaction (Слияние и очистка Tombstones)',
        badge: 'Фоновый Merge-Sort',
        role: 'Сливает старые SSTables в новые: отбрасывает перезаписанные версии ключей и удаляет ключи с истёкшими Tombstones (надгробиями).',
        failure: 'Фоновый compaction конкурирует с пользовательскими запросами за полосу NVMe и кэш ОС (page cache), вызывая скачки p99 чтения.',
        mitigation: 'Rate limiting скорости compaction, Direct I/O для фонового слияния и стратегия TWCS для временных рядов.'
      },
      bloom: {
        title: 'Bloom Filter и Block Cache',
        badge: 'Ключ к быстрому чтению в LSM',
        role: 'Вероятностная структура в памяти (~10 бит на ключ → ~1% ложных срабатываний). Если Bloom Filter говорит «ключа нет в этом SSTable», файл вообще не читается с диска.',
        failure: 'Bloom Filter не работает для диапазонных запросов (<code>range scan</code> без prefix bloom) — сканирование диапазона вынуждено мержить итераторы по всем уровням.',
        mitigation: 'Включайте Prefix Bloom Filters для шаблонов вида <code>chat_id:*</code> и держите горячие блоки индексов/фильтров закреплёнными в Block Cache.'
      }
    };

    const lsmInspector = rootEl.querySelector('#lsmInspector');
    const lsmNodes = rootEl.querySelectorAll('#lsmDiagramWidget .svg-node');

    function renderLsm(key) {
      const info = lsmDetails[key];
      if (!info || !lsmInspector) return;
      lsmNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      lsmInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-emerald">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Слабое место</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерный приём</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    lsmNodes.forEach((node) => {
      node.addEventListener('click', () => renderLsm(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderLsm(node.dataset.node);
        }
      });
    });
    renderLsm('write_client');

    /* 2. B+Tree vs LSM-Tree Amplification Simulator */
    const engPresets = {
      oltp: { write: 20, rand: 30, val: 256, compact: 0 },
      events: { write: 85, rand: 10, val: 512, compact: 1 },
      uuid4: { write: 60, rand: 100, val: 128, compact: 0 },
      kv_scan: { write: 15, rand: 80, val: 256, compact: 0 }
    };

    const eEls = {
      write: rootEl.querySelector('#engWritePct'),
      rand: rootEl.querySelector('#engRandPct'),
      val: rootEl.querySelector('#engValBytes'),
      compact: rootEl.querySelector('#engCompact'),
      writeVal: rootEl.querySelector('#engWriteVal'),
      randVal: rootEl.querySelector('#engRandVal'),
      valBytesVal: rootEl.querySelector('#engValBytesVal'),
      compactVal: rootEl.querySelector('#engCompactVal'),
      metrics: rootEl.querySelector('#engineMetrics'),
      verdict: rootEl.querySelector('#engineVerdict')
    };

    function updateEngineSim() {
      if (!eEls.write) return;
      const writePct = Number(eEls.write.value);
      const randPct = Number(eEls.rand.value);
      const valBytes = Number(eEls.val.value);
      const isSizeTiered = Number(eEls.compact.value) === 1;

      eEls.writeVal.textContent = `${writePct}% write / ${100 - writePct}% read`;
      eEls.randVal.textContent = `${randPct}% random`;
      eEls.valBytesVal.textContent = `${valBytes} байт`;
      eEls.compactVal.textContent = isSizeTiered ? 'Size-Tiered (STCS)' : 'Leveled (LCS)';

      // B+Tree models (8KB page = 8192 bytes)
      // Random small updates rewrite full 8KB page + WAL (+ FPW)
      const pageRatio = Math.max(1, 8192 / Math.max(64, valBytes));
      const btreeWA = (1.5 + (randPct / 100) * Math.min(35, pageRatio * 0.7)).toFixed(1);
      const btreeRA = (1.0 + (randPct / 100) * 0.4).toFixed(1); // ~1 leaf I/O when upper levels cached
      const btreeSA = (1.25 + (randPct / 100) * 0.45).toFixed(2); // page split fragmentation

      // LSM models
      const lsmWA = isSizeTiered ? (4.5 + (randPct / 100) * 3).toFixed(1) : (12 + (randPct / 100) * 14).toFixed(1);
      // Read Amp: with Bloom filter ~1.1-1.6 for leveled, higher for size-tiered (2.5-4.5)
      const lsmRA = isSizeTiered ? (2.4 + (writePct / 100) * 1.8).toFixed(1) : (1.2 + (writePct / 100) * 0.7).toFixed(1);
      const lsmSA = isSizeTiered ? '1.85' : '1.12';

      const btreeBetter = writePct <= 35 && randPct <= 60;
      const lsmClearWin = writePct >= 55 || (randPct >= 70 && valBytes <= 512);

      eEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Write Amplification (B+Tree vs LSM)</div>
          <div class="metric-value">${btreeWA}× <span style="color:var(--text-muted);font-size:14px;">vs</span> ${lsmWA}×</div>
          <div class="metric-hint">байт на диск / логический байт записи</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Read Amplification (I/O на чтение)</div>
          <div class="metric-value">${btreeRA}× <span style="color:var(--text-muted);font-size:14px;">vs</span> ${lsmRA}×</div>
          <div class="metric-hint">с учётом Bloom Filter в LSM</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Space Amplification (объём диска)</div>
          <div class="metric-value">${btreeSA}× <span style="color:var(--text-muted);font-size:14px;">vs</span> ${lsmSA}×</div>
          <div class="metric-hint">${isSizeTiered ? 'STCS требует ~50% свободного места' : 'Leveled компактен (~1.12×)'}</div>
        </div>
      `;

      let rec = '';
      if (lsmClearWin) {
        rec = `<strong>Преимущество у LSM-Tree (${isSizeTiered ? 'Size-Tiered' : 'Leveled'}):</strong> при ${writePct}% записей и ${randPct}% случайных ключей по ${valBytes} байт B+Tree тратит ~${btreeWA}× трафика диска на перезапись полных 8 КБ страниц и page splits. LSM принимает записи последовательно в WAL+MemTable, сохраняя низкий p99 записи.${isSizeTiered ? ' Размерный compaction (STCS) держит минимальный WA, но закладывайте ×2 диска под слияния.' : ''}`;
      } else if (btreeBetter) {
        rec = `<strong>Преимущество у B+Tree (PostgreSQL / InnoDB):</strong> преобладают чтения (${100 - writePct}%) и умеренная случайность ключей. B+Tree даёт стабильное чтение за 1 обращение к листу, быстрые range scans без слияния уровней и отсутствие фоновых compaction-штормов.`;
      } else {
        rec = `<strong>Пограничный профиль:</strong> оба движка жизнеспособны. Если критичны сложные ACID-транзакции и вторичные индексы — выбирайте B+Tree (желательно с монотонными ключами UUIDv7). Если важны горизонтальное масштабирование записи и компактность на терабайтах — LSM-Tree (RocksDB/ScyllaDB).`;
      }
      eEls.verdict.innerHTML = rec;
    }

    ['write', 'rand', 'val', 'compact'].forEach((k) => {
      if (eEls[k]) eEls[k].addEventListener('input', updateEngineSim);
    });
    rootEl.querySelectorAll('#enginePresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = engPresets[btn.dataset.preset];
        if (!p) return;
        eEls.write.value = p.write;
        eEls.rand.value = p.rand;
        eEls.val.value = p.val;
        eEls.compact.value = p.compact;
        updateEngineSim();
      });
    });
    updateEngineSim();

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
        q: '1. Вы записываете по 200 байт на ключ в базу с B+Tree (размер страницы 8 КБ) по случайным UUIDv4. Почему нагрузка на NVMe диск на запись в 20–40 раз выше объёма ваших полезных данных?',
        options: [
          'UUIDv4 занимает 8 КБ в памяти',
          'Каждая случайная вставка промахивается мимо кэша, модифицирует и сбрасывает целую страницу 8 КБ, вызывает частые page splits и full-page writes в WAL',
          'B+Tree всегда дублирует каждую строку 30 раз',
          'NVMe не поддерживает запись меньше 1 МБ'
        ],
        answer: 1,
        explanation: 'Обновление на месте в B+Tree оперирует страницами по 8–16 КБ. Случайные ключи разрушают локальность, заставляют сбрасывать полупустые страницы и кратно усиливают WAL.'
      },
      {
        q: '2. Зачем в LSM-Tree (RocksDB, Cassandra) нужен Bloom Filter при чтении по ключу?',
        options: [
          'Чтобы шифровать SSTable на диске',
          'Чтобы ускорить сортировку внутри MemTable',
          'Чтобы быстро отбросить SSTables, в которых искомого ключа точно нет, избегая лишних обращений к диску',
          'Чтобы сжимать колонки в аналитических запросах'
        ],
        answer: 2,
        explanation: 'Без Bloom Filter чтение отсутствующего ключа вынуждено проверять каждый SSTable в L0 и по одному файлу на каждом уровне L1..Ln. Фильтр в памяти (~10 бит/ключ) отсекает ~99% лишних чтений.'
      },
      {
        q: '3. В чём ключевое отличие реализации MVCC в PostgreSQL от MySQL InnoDB?',
        options: [
          'PostgreSQL не поддерживает MVCC',
          'PostgreSQL хранит старые версии строк прямо в таблице (heap) и убирает их через VACUUM, а InnoDB обновляет строку на месте в clustered index и выносит старые дельты в Undo Log',
          'InnoDB не использует WAL/redo log',
          'В PostgreSQL вторичные индексы ссылаются на Primary Key'
        ],
        answer: 1,
        explanation: 'Из-за хранения всех версий в heap и ссылок вторичных индексов на физический ctid PostgreSQL чувствителен к частым UPDATE по индексированным полям и требует исправного autovacuum.'
      },
      {
        q: '4. Почему построение высоконагруженной очереди задач (быстрая вставка + быстрое удаление) в Cassandra/RocksDB — антипаттерн?',
        options: [
          'LSM-деревья не поддерживают оператор DELETE',
          'Удаления превращаются в миллионы Tombstones, которые остаются на диске до compaction и заставляют сканирования пролистывать огромное число удалённых записей',
          'В Cassandra нельзя хранить строки короче 1 КБ',
          'LSM-деревья не поддерживают репликацию'
        ],
        answer: 1,
        explanation: 'Поскольку SSTables неизменяемы, удаление лишь дописывает маркер-надгробие (tombstone). Накопление надгробий в начале очереди уничтожает производительность чтения.'
      },
      {
        q: '5. Почему аналитический запрос "SELECT region, SUM(revenue) FROM events GROUP BY region" по 5 млрд строк работает в ClickHouse в десятки раз быстрее, чем в PostgreSQL?',
        options: [
          'ClickHouse хранит всю базу целиком в RAM',
          'ClickHouse читает с диска только 2 нужные колонки вместо всех 50, использует сильное колоночное сжатие и векторизованную SIMD-обработку',
          'PostgreSQL не умеет считать SUM()',
          'ClickHouse отключает сетевой стек TCP'
        ],
        answer: 1,
        explanation: 'В аналитике узкое место — пропускная способность чтения с диска и пропускная способность памяти CPU. Колоночный формат, сжатие однородных данных и SIMD-векторизация решают обе задачи.'
      },
      {
        q: '6. Что произойдёт в RocksDB при длительном всплеске записи, если фоновый compaction не успевает разбирать уровень L0?',
        options: [
          'Новые данные будут тихо отброшены без ошибки',
          'Движок автоматически переключится на B+Tree',
          'При достижении лимита L0-файлов движок включит Write Stall — начнёт искусственно замедлять или блокировать входящие записи, чтобы не убить чтение и память',
          'База очистит таблицу целиком'
        ],
        answer: 2,
        explanation: 'Write Stall — защитный механизм LSM: без него накопление сотен L0-файлов разрушило бы производительность чтения и переполнило память метаданными. В продакшене это проявляется резкими всплесками p99 записи.'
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
