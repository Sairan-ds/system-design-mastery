window.SD_COURSE = {
  title: 'System Design Mastery',
  subtitle: 'Персональный инженерный курс до уровня Staff и Principal',
  sourceBasis: 'База программы — Grokking Modern System Design Interview (Educative), расширенная разбором внутренних механизмов БД, консенсуса, отказоустойчивости и практики написания RFC.',
  modules: [
    {
      id: 'm1-foundations',
      code: '01',
      title: 'Инженерное мышление и фундамент',
      summary: 'Как формулировать ограничения, считать нагрузки, раскладывать задержку по этапам и принимать решения без догм.',
      lessons: [
        {
          id: '01-system-design-mindset',
          number: '01',
          title: 'Как устроен System Design и как мыслят Staff-инженеры',
          level: 'Core → Staff+',
          readTime: '35 мин',
          summary: 'Системный дизайн как работа с ограничениями, фреймворк RESHADED на 45-минутном интервью, разбор ответов L4/L5/L6, бюджет задержек и песочница расчётов.',
          topics: ['Ограничения и компромиссы', 'Фреймворк RESHADED', 'Сравнение ответов L4 / L5 / L6', 'Бюджет задержки (Latency Budget)', '7 ловушек на интервью', 'Калькулятор QPS и хранения'],
          references: ['Jeff Dean — The Tail at Scale (2013)', 'Martin Kleppmann — DDIA, гл. 1', 'Google SRE Book — Embracing Risk']
        },
        {
          id: '02-abstractions-and-primitives',
          number: '02',
          title: 'Абстракции распределённых систем: сеть, время и частичные отказы',
          level: 'Core',
          readTime: '30 мин',
          summary: 'Почему сеть ненадёжна, чем физические часы опасны для порядка событий, RPC против REST/gRPC, таймауты и идемпотентность.',
          topics: ['8 заблуждений о распределённых вычислениях', 'Частичные отказы и таймауты', 'Физические, монотонные и логические часы (Lamport, HLC)', 'TCP, HTTP/2, HTTP/3 (QUIC), gRPC', 'Идемпотентность и семантики доставки'],
          references: ['Peter Deutsch — Fallacies of Distributed Computing', 'DDIA, гл. 8: The Trouble with Distributed Systems']
        },
        {
          id: '03-non-functional-requirements',
          number: '03',
          title: 'Доступность, надёжность, консистентность: CAP, PACELC и модели согласованности',
          level: 'Senior',
          readTime: '35 мин',
          summary: 'Математика «девяток» доступности, линейризуемость против последовательной и каузальной согласованности, практический смысл CAP и PACELC.',
          topics: ['Availability vs Reliability vs Durability', 'Сложение SLA цепочки сервисов', 'CAP и почему её часто понимают неверно', 'PACELC: задержка при нормальной работе', 'Спектр моделей консистентности (Jepsen)'],
          references: ['Eric Brewer — CAP Twelve Years Later', 'Daniel Abadi — PACELC (2012)', 'Kyle Kingsbury — Strong Consistency Models']
        },
        {
          id: '04-back-of-the-envelope-math',
          number: '04',
          title: 'Расчёты на салфетке: QPS, память, диски, закон Литтла и хвостовые задержки',
          level: 'Core → Senior',
          readTime: '30 мин',
          summary: 'Как за три минуты оценить объём данных, полосу пропускания, число серверов и понять, почему при p99 = 50 мс цепочка из 10 вызовов ломает SLO.',
          topics: ['Справочник задержек современного железа (NVMe, RAM, L3, WAN)', 'Закон Литтла и очереди (M/M/1, точка насыщения)', 'Fan-out и амплификация p99', 'Оценка хранилища с учётом индексов и WAL', 'Проверка реалистичности оценок'],
          references: ['Jeff Dean — Latency Numbers Every Programmer Should Know', 'Brendan Gregg — Systems Performance']
        }
      ]
    },
    {
      id: 'm2-data-internals',
      code: '02',
      title: 'Хранение, репликация и консенсус',
      summary: 'Что происходит внутри баз данных на диске и в сети, чтобы выбор хранилища опирался на физику, а не на привычку.',
      lessons: [
        {
          id: '05-storage-engines',
          number: '05',
          title: 'Движки хранения: B-Tree, LSM-Tree, WAL, MVCC и выбор между SQL и NoSQL',
          level: 'Senior',
          readTime: '40 мин',
          summary: 'Write amplification, read amplification, compaction в RocksDB/Cassandra против страниц и vacuum в PostgreSQL. Индексы, колоночное хранение и OLAP.',
          topics: ['B+Tree: страницы, сплиты, WAL и checkpoint', 'LSM-Tree: MemTable, SSTable, Bloom Filter, Compaction', 'MVCC и сборка мусора (PostgreSQL VACUUM vs Undo Log)', 'Колоночные хранилища (ClickHouse, Parquet)', 'Матрица выбора БД по паттерну нагрузки'],
          references: ['Alex Petrov — Database Internals', 'DDIA, гл. 3: Storage and Retrieval']
        },
        {
          id: '06-replication',
          number: '06',
          title: 'Репликация: Single-Leader, Multi-Leader, Leaderless и кворумы',
          level: 'Senior',
          readTime: '35 мин',
          summary: 'Синхронная и асинхронная репликация, проблемы лага (read-your-writes, monotonic reads), конфликты в Multi-Leader, кворумы R + W > N и sloppy quorums.',
          topics: ['Failover и риск split-brain', 'Аномалии лага репликации и как их лечить', 'Multi-Leader и разрешение конфликтов (LWW, CRDT)', 'Leaderless (Dynamo): read repair, anti-entropy, hinted handoff', 'Когда R + W > N всё равно даёт устаревшие данные'],
          references: ['Amazon Dynamo Paper (2007)', 'DDIA, гл. 5: Replication']
        },
        {
          id: '07-partitioning-sharding',
          number: '07',
          title: 'Партиционирование и шардирование: консистентное хеширование и горячие ключи',
          level: 'Senior → Staff+',
          readTime: '35 мин',
          summary: 'Range vs Hash шардирование, виртуальные ноды, вторичные индексы (local vs global), миграция шардов без простоя и борьба со скошенной нагрузкой.',
          topics: ['Выбор ключа шардирования', 'Consistent Hashing, Jump Hash и Rendezvous Hashing', 'Вторичные индексы в шардированной БД', 'Онлайн-решардинг (Vitess, CockroachDB)', 'Горячие ключи: соль, сплит, кэширование'],
          references: ['Karger et al. — Consistent Hashing (1997)', 'DDIA, гл. 6: Partitioning']
        },
        {
          id: '08-transactions-isolation',
          number: '08',
          title: 'Транзакции, уровни изоляции и распределённые транзакции (2PC, Saga, Outbox)',
          level: 'Staff+',
          readTime: '40 мин',
          summary: 'Dirty Read, Lost Update, Write Skew, Snapshot Isolation против Serializable (SSI). Почему 2PC плохо масштабируется и как строят Saga и Transactional Outbox.',
          topics: ['ACID без маркетинга', 'Аномалии конкурентного доступа на живых примерах', 'SSI и 2PL', 'Two-Phase Commit (2PC) и блокировка координатора', 'Transactional Outbox, CDC и оркестрация Saga'],
          references: ['Berenson et al. — A Critique of ANSI SQL Isolation Levels', 'DDIA, гл. 7 и 9']
        },
        {
          id: '09-consensus-coordination',
          number: '09',
          title: 'Консенсус и координация: Raft, Paxos, etcd/ZooKeeper и fencing tokens',
          level: 'Staff+',
          readTime: '40 мин',
          summary: 'Зачем нужен консенсус, как работает выбор лидера и репликация лога в Raft, почему распределённые блокировки без fencing tokens не защищают данные.',
          topics: ['Проблема двух генералов и FLP-теорема', 'Raft: термы, выборы, log matching, split vote', 'ZooKeeper (ZAB) и etcd в продакшене', 'Распределённые блокировки: Redlock vs fencing tokens', 'Когда консенсус НЕ нужен'],
          references: ['Ongaro & Ousterhout — In Search of an Understandable Consensus Algorithm (Raft)', 'Martin Kleppmann — How to do distributed locking']
        }
      ]
    },
    {
      id: 'm3-building-blocks',
      code: '03',
      title: 'Строительные блоки систем (Building Blocks)',
      summary: 'Полный набор модулей из Grokking Modern System Design: из этих узлов собирается любая крупная распределённая система.',
      lessons: [
        {
          id: '10-dns',
          number: '10',
          title: 'DNS: резолвинг, кэширование, Anycast и GeoDNS',
          level: 'Core',
          readTime: '25 мин',
          summary: 'Путь DNS-запроса от браузера до авторитетного сервера, TTL и его ловушки при авариях, маршрутизация пользователей к ближайшему дата-центру.',
          topics: ['Рекурсивный и итеративный резолвинг', 'Типы записей (A, AAAA, CNAME, SRV, ALIAS)', 'TTL, негативное кэширование и проблема «прилипания»', 'Anycast BGP и GeoDNS', 'DNS как точка отказа: разбор реальных сбоев'],
          references: ['RFC 1034 / 1035', 'Cloudflare Engineering Blog — DNS & Anycast']
        },
        {
          id: '11-load-balancers',
          number: '11',
          title: 'Балансировщики нагрузки: L4 vs L7, алгоритмы и отказоустойчивость',
          level: 'Core → Senior',
          readTime: '30 мин',
          summary: 'Как устроен трафик от BGP ECMP через L4 (Maglev/IPVS) до L7 (Envoy/Nginx), Power of Two Choices, health checks и graceful shutdown без 502.',
          topics: ['Глобальная (GSLB) и локальная балансировка', 'L4 (NAT, DSR, Maglev) против L7 (TLS termination, маршрутизация)', 'Алгоритмы: Round Robin, Least Connections, EWMA, P2C', 'Active/Passive health checks и ловушка «убийства всех подов»', 'Graceful drain при деплое'],
          references: ['Google Maglev Paper (2016)', 'Envoy Proxy Architecture Docs']
        },
        {
          id: '12-databases-and-kv-store',
          number: '12',
          title: 'Распределённое Key-Value хранилище уровня Dynamo',
          level: 'Senior → Staff+',
          readTime: '35 мин',
          summary: 'Проектируем собственное отказоустойчивое KV-хранилище: кольцо партиций, векторные часы, Merkle-деревья, gossip-протокол и путь чтения/записи.',
          topics: ['Архитектура без единой точки отказа', 'Консистентное хеширование и размещение реплик по стойкам', 'Векторные часы и версионирование конфликтов', 'Обнаружение отказов через Gossip (SWIM)', 'Синхронизация реплик с помощью Merkle-деревьев'],
          references: ['DeCandia et al. — Dynamo: Amazon’s Highly Available Key-value Store']
        },
        {
          id: '13-cdn',
          number: '13',
          title: 'CDN и Edge-вычисления: Pull vs Push, инвалидация и защита Origin',
          level: 'Core → Senior',
          readTime: '25 мин',
          summary: 'Как PoP-узлы сокращают TTFB, Origin Shield против шторма промахов кэша, Cache-Control, stale-while-revalidate и версионирование статики.',
          topics: ['Архитектура PoP и многоуровневое кэширование (Origin Shield)', 'Pull CDN vs Push CDN', 'Стратегии инвалидации без задержек', 'Динамический контент и Edge Workers', 'Защита от DDoS на периметре'],
          references: ['Fastly / Cloudflare Architecture Notes']
        },
        {
          id: '14-sequencer',
          number: '14',
          title: 'Распределённый генератор уникальных ID (Sequencer / Snowflake / UUIDv7)',
          level: 'Core → Senior',
          readTime: '25 мин',
          summary: 'Почему UUIDv4 убивает производительность B-Tree индексов, побитовая структура Twitter Snowflake, проблема отката часов NTP и сравнение с UUIDv7/ULID.',
          topics: ['Требования: уникальность, сортируемость по времени, 64 бита', 'UUIDv4 vs UUIDv7 vs ULID vs Snowflake', 'Побитовый разбор Snowflake и лимиты на миллисекунду', 'Обработка clock drift (NTP jump)', 'Альтернатива: диапазоны ID (Flickr / Leaf-segment)'],
          references: ['RFC 9562 (UUIDv7)', 'Twitter Engineering — Announcing Snowflake']
        },
        {
          id: '15-distributed-monitoring',
          number: '15',
          title: 'Распределённый мониторинг: метрики, SLI/SLO, TSDB и алертинг',
          level: 'Senior',
          readTime: '30 мин',
          summary: 'Проектируем систему мониторинга: push vs pull сбор метрик, хранение временных рядов (Gorilla compression), гистограммы перцентилей и burn-rate алерты.',
          topics: ['Четыре золотых сигнала, RED и USE', 'SLI, SLO и Error Budget в принятии решений', 'Архитектура TSDB: Gorilla/XOR сжатие и проблема высокой кардинальности', 'Pull (Prometheus) vs Push (OpenTelemetry/StatsD)', 'Многооконные burn-rate алерты без шума'],
          references: ['Facebook Gorilla Paper (2015)', 'Google SRE Workbook — Alerting on SLOs']
        },
        {
          id: '16-distributed-cache',
          number: '16',
          title: 'Распределённый кэш: стратегии, вытеснение, Cache Stampede и Hot Keys',
          level: 'Senior',
          readTime: '35 мин',
          summary: 'Cache-Aside, Read-Through, Write-Through, Write-Behind; LRU/LFU/TinyLFU; защита от thundering herd (singleflight, вероятностное раннее обновление) и кэш-пенетрации.',
          topics: ['Паттерны взаимодействия кэша и БД', 'Алгоритмы вытеснения и фрагментация памяти (slab allocator)', 'Cache Stampede / Dogpile и singleflight', 'Cache Penetration (Bloom Filter) и Cache Avalanche (jitter TTL)', 'Репликация и кластеризация (Redis Cluster vs Memcached + Mcrouter)'],
          references: ['Nishtala et al. — Scaling Memcache at Facebook (2013)']
        },
        {
          id: '17-distributed-messaging-queue',
          number: '17',
          title: 'Распределённая очередь сообщений: RabbitMQ, SQS и Kafka изнутри',
          level: 'Senior',
          readTime: '35 мин',
          summary: 'Точечные очереди против append-only лога, visibility timeout, Dead Letter Queues, порядок сообщений, backpressure и идемпотентный консьюмер.',
          topics: ['Point-to-point очередь vs лог событий', 'Гарантии доставки: at-most-once, at-least-once, effectively-once', 'Visibility timeout, heartbeats и poison pills (DLQ)', 'Хранение на диске: sequential I/O и zero-copy (sendfile)', 'Масштабирование консьюмеров и ребалансировка'],
          references: ['Jay Kreps — The Log', 'Apache Kafka Architecture Documentation']
        },
        {
          id: '18-pub-sub',
          number: '18',
          title: 'Системы Pub-Sub и потоковая обработка событий',
          level: 'Senior',
          readTime: '30 мин',
          summary: 'Топики, партиции, фильтрация подписок, эволюция схем (Schema Registry), Change Data Capture (Debezium) и обработка событий с окнами времени.',
          topics: ['Fan-out на тысячи подписчиков', 'Контракты событий и совместимость схем (Protobuf/Avro)', 'CDC (Debezium) вместо двойной записи', 'Event time vs Processing time и watermarks', 'Реплей событий и изоляция медленных подписчиков'],
          references: ['Tyler Akidau — Streaming Systems']
        },
        {
          id: '19-rate-limiter',
          number: '19',
          title: 'Rate Limiter: алгоритмы и распределённые лимиты на миллионах RPS',
          level: 'Senior',
          readTime: '30 мин',
          summary: 'Token Bucket, Leaky Bucket, Fixed/Sliding Window Log и Counter; атомарные Lua-скрипты в Redis, гонки при синхронизации между дата-центрами и честная деградация.',
          topics: ['Сравнение 5 алгоритмов по памяти и точности', 'Размещение: Edge, API Gateway или приложение', 'Атомарность в Redis и снижение RTT через локальные квоты', 'Rate limiting vs Load shedding (разные задачи)', 'Заголовки HTTP 429, Retry-After и клиентский backoff с jitter'],
          references: ['Stripe Engineering — Scaling Your API with Rate Limiters']
        },
        {
          id: '20-blob-store',
          number: '20',
          title: 'Объектное хранилище (Blob Store уровня S3)',
          level: 'Senior → Staff+',
          readTime: '35 мин',
          summary: 'Разделение метаданных и данных, блочное хранение (chunks), Erasure Coding (Reed-Solomon) против 3x репликации, Multipart Upload, сборка мусора и контроль целостности.',
          topics: ['Плоское пространство имён и шардирование метаданных', 'Потоковая загрузка (Multipart) и возобновляемость', 'Репликация против Erasure Coding (математика 11 девяток durability)', 'Борьба с bit rot (фоновая проверка контрольных сумм)', 'Холодные классы хранения и lifecycle-политики'],
          references: ['Beaver et al. — Finding a needle in Haystack (Facebook)', 'AWS S3 Strong Consistency Architecture']
        },
        {
          id: '21-distributed-search',
          number: '21',
          title: 'Распределённый полнотекстовый поиск (Elasticsearch / Lucene под капотом)',
          level: 'Senior → Staff+',
          readTime: '35 мин',
          summary: 'Инвертированный индекс, токенизация, неизменяемые сегменты, scatter-gather запрос, BM25 и проблема глубокой пагинации.',
          topics: ['Инвертированный индекс, FST и postings lists', 'Near Real-Time (NRT) индексация и слияние сегментов', 'Scatter-gather по шардам и искажение IDF на маленьких шардах', 'Ранжирование BM25 и гибрид с фильтрами', 'Пайплайн синхронизации из основной БД в поисковый индекс'],
          references: ['Elasticsearch Definitive Guide', 'Lucene Internals']
        },
        {
          id: '22-distributed-logging',
          number: '22',
          title: 'Распределённое логирование и трейсинг на больших объёмах',
          level: 'Senior',
          readTime: '25 мин',
          summary: 'Как собирать терабайты логов без влияния на основное приложение, структурные логи, контекст трейсинга (W3C Trace Context), head-based и tail-based сэмплирование.',
          topics: ['Агент сбора, буферизация и backpressure на узле', 'Разделение горячего и холодного хранения логов', 'Распределённый трейсинг: Trace ID, Span ID, propagation', 'Head-based против Tail-based сэмплирования', 'Маскирование PII и контроль стоимости хранения'],
          references: ['Google Dapper Paper (2010)', 'OpenTelemetry Specification']
        },
        {
          id: '23-distributed-task-scheduler',
          number: '23',
          title: 'Распределённый планировщик задач (Task Scheduler / Cron на масштабе)',
          level: 'Senior → Staff+',
          readTime: '30 мин',
          summary: 'Как запустить миллион отложенных задач в нужную секунду: сегментирование по времени, lease-механизм воркеров, ретраи, приоритизация и защита от дублей.',
          topics: ['Отложенные и периодические (cron) задачи', 'Почему SELECT ... FOR UPDATE SKIP LOCKED упирается в потолок', 'Двухуровневое расписание (БД + очереди по окнам времени)', 'Аренда задачи (lease), heartbeat и обработка зависших воркеров', 'Идемпотентность исполнения и квоты по тенантам'],
          references: ['Temporal / Uber Cadence Architecture']
        },
        {
          id: '24-sharded-counters',
          number: '24',
          title: 'Шардированные счётчики: миллионы лайков и просмотров без блокировок',
          level: 'Senior',
          readTime: '25 мин',
          summary: 'Почему один UPDATE counter = counter + 1 кладёт базу на вирусном посте, динамическое число шардов, батчевая агрегация и приближённые структуры (HyperLogLog).',
          topics: ['Проблема write contention на горячей строке', 'Фиксированное и адаптивное шардирование счётчиков', 'Чтение с кэшированием и фоновая свёртка', 'Точные против приближённых счётчиков (HyperLogLog, Count-Min Sketch)', 'Идемпотентность: как не засчитать один лайк дважды'],
          references: ['Redis HyperLogLog', 'Twitter Rainbird / Distributed Counters']
        }
      ]
    },
    {
      id: 'm4-classic-cases',
      code: '04',
      title: 'Проектирование реальных систем (Case Studies)',
      summary: 'Полные разборы классических задач от требований и расчётов до схем БД, узких мест и компромиссов в продакшене.',
      lessons: [
        {
          id: '25-design-tinyurl',
          number: '25',
          title: 'Проектируем сервис коротких ссылок (TinyURL / Bitly)',
          level: 'Core',
          readTime: '30 мин',
          summary: 'Base62 и выбор длины ключа, генерация ID без коллизий (Key Generation Service vs Snowflake), 301 против 302 для аналитики и защита от перебора.',
          topics: ['Расчёт пространства ключей (62^7)', 'Хеширование против прегенерации диапазонов ID', 'HTTP 301 vs 302 и влияние на кэш браузера и статистику кликов', 'Асинхронная аналитика переходов без торможения редиректа', 'Срок жизни ссылок, кастомные алиасы и защита от спама'],
          references: ['Grokking Modern System Design — TinyURL']
        },
        {
          id: '26-design-pastebin',
          number: '26',
          title: 'Проектируем Pastebin и сервис обмена сниппетами',
          level: 'Core',
          readTime: '25 мин',
          summary: 'Разделение метаданных и текста в Blob Store, сжатие на лету, автоудаление по TTL, дедупликация одинаковых вставок и защита от злоупотреблений.',
          topics: ['Оценка объёма текста и пропускной способности', 'Хранение тела в Object Storage, метаданных в SQL/KV', 'Ленивое и фоновое удаление по TTL', 'Кэширование популярных паст', 'Ограничения на размер и защита от публикации секретов'],
          references: ['Grokking Modern System Design — Pastebin']
        },
        {
          id: '27-design-twitter-newsfeed',
          number: '27',
          title: 'Проектируем X (Twitter) и ленту новостей',
          level: 'Senior',
          readTime: '40 мин',
          summary: 'Fan-out on Write против Fan-out on Read, гибридная модель для аккаунтов-миллионников, хранение социального графа, кэш лент и курсорная пагинация.',
          topics: ['Модель данных постов и графа подписок', 'Fan-out on Write, Fan-out on Read и гибрид для селебрити', 'Почему OFFSET пагинация ломается в живой ленте', 'Ранжирование и дедупликация при склейке', 'Поиск по твитам и тренды в реальном времени'],
          references: ['Twitter Engineering — Timelines at Scale']
        },
        {
          id: '28-design-instagram',
          number: '28',
          title: 'Проектируем Instagram: медиа-конвейер, лента и социальный граф',
          level: 'Senior',
          readTime: '35 мин',
          summary: 'Прямая загрузка фото по pre-signed URL, асинхронный ресайз и генерация WebP/AVIF, графовый кэш TAO, шардирование медиа-метаданных по времени и пользователю.',
          topics: ['Загрузка через Pre-signed URLs в обход API-серверов', 'Конвейер обработки изображений и CDN', 'Шардирование таблиц постов (Snowflake ID с номером шарда)', 'Сравнение хранения графа (TAO / графовая БД / шардированный SQL)', 'Stories: короткий TTL и просмотры'],
          references: ['Instagram Engineering — Sharding & IDs', 'Facebook TAO Paper (2013)']
        },
        {
          id: '29-design-youtube-netflix',
          number: '29',
          title: 'Проектируем YouTube / Netflix: видеоконвейер, ABR и доставка',
          level: 'Senior → Staff+',
          readTime: '40 мин',
          summary: 'Разбиение видео на GOP-чанки, параллельное транскодирование в DAG-пайплайне, адаптивный стриминг HLS/DASH, Open Connect (ISP-кэши) и дедупликация контента.',
          topics: ['Загрузка больших файлов: resumable upload', 'DAG-конвейер транскодирования: кодеки (H.264, VP9, AV1) и разрешения', 'Адаптивный битрейт (HLS / MPEG-DASH)', 'Экономика доставки: CDN и серверы внутри провайдеров (Open Connect)', 'Продолжить с места остановки и защита прав (DRM)'],
          references: ['Netflix TechBlog — Open Connect & Encoding Pipeline']
        },
        {
          id: '30-design-whatsapp',
          number: '30',
          title: 'Проектируем WhatsApp / Messenger: чаты, присутствие и E2EE',
          level: 'Senior → Staff+',
          readTime: '40 мин',
          summary: 'Долгоживущие WebSocket-соединения, роутинг между шлюзами, статусы доставки (отправлено/доставлено/прочитано), групповые чаты, офлайн-очередь и сквозное шифрование.',
          topics: ['Stateful-шлюзы (Chat Servers) и реестр сессий', 'Хранение истории: Cassandra/HBase и шардирование по chat_id', 'Порядок сообщений в распределённом чате', 'Групповые чаты (fan-out) и индикаторы онлайн/печатает', 'Мультиустройства и основы Signal Protocol (E2EE)'],
          references: ['WhatsApp / Discord Engineering — How Discord Stores Trillions of Messages']
        },
        {
          id: '31-design-typeahead',
          number: '31',
          title: 'Проектируем поисковые подсказки (Typeahead / Autocomplete)',
          level: 'Senior',
          readTime: '30 мин',
          summary: 'Префиксное дерево (Trie) с предвычисленным Top-K в узлах, шардирование по префиксам без перекосов, сэмплирование логов запросов и обновление дерева без простоя.',
          topics: ['Бюджет задержки 50–100 мс на каждое нажатие клавиши', 'Trie с кэшем Top-K на каждом узле', 'Клиентские оптимизации: debounce, локальный кэш, отмена старых запросов', 'Асинхронная агрегация частотности (Exponential Decay)', 'Сборка нового снимка Trie и переключение по Blue-Green'],
          references: ['Grokking Modern System Design — Typeahead']
        },
        {
          id: '32-design-web-crawler',
          number: '32',
          title: 'Проектируем Web Crawler: обход интернета, вежливость и дедупликация',
          level: 'Senior → Staff+',
          readTime: '35 мин',
          summary: 'URL Frontier с очередями приоритета и вежливости по хостам, DNS-кэш, дедупликация URL (Bloom Filter) и контента (SimHash), ловушки бесконечных календарей.',
          topics: ['Архитектура URL Frontier (Politeness + Priority)', 'robots.txt и ограничение частоты запросов на домен', 'Дедупликация страниц: SimHash и MinHash', 'Защита от spider traps и динамического JS-контента', 'Распределённый обход и свежесть индекса'],
          references: ['Mercator: A Scalable, Extensible Web Crawler']
        },
        {
          id: '33-design-google-docs',
          number: '33',
          title: 'Проектируем Google Docs: совместное редактирование, OT и CRDT',
          level: 'Staff+',
          readTime: '45 мин',
          summary: 'Почему простые блокировки и diff-патчи не работают, как Operational Transformation разрешает конфликты через сервер и чем CRDT (RGA/Yjs) лучше для P2P и офлайна.',
          topics: ['Модель документа как потока операций', 'Operational Transformation (OT): инварианты и центральный координатор', 'CRDT для текста (RGA, YATA): плюсы и накладные расходы памяти', 'Хранение: журнал операций + периодические снимки (snapshots)', 'Курсоры присутствия, история версий и права доступа'],
          references: ['Martin Kleppmann — CRDTs: The Hard Parts', 'Google Wave OT Whitepaper']
        },
        {
          id: '34-design-uber',
          number: '34',
          title: 'Проектируем Uber: геоиндексы, поток координат и матчинг поездок',
          level: 'Staff+',
          readTime: '40 мин',
          summary: 'Сравнение Geohash, QuadTree и Uber H3 (гексагональная сетка), приём миллионов GPS-пинга в секунду, поиск ближайших водителей, диспатч без двойного назначения и surge pricing.',
          topics: ['Поток геоданных: запись каждые 3–5 секунд и хранение в памяти', 'Geohash vs QuadTree vs Google S2 vs Uber H3', 'Матчинг и распределённая блокировка водителя на время оффера', 'Расчёт ETA по графу дорог', 'Динамическое ценообразование (Surge) по ячейкам H3'],
          references: ['Uber Engineering — H3 Hexagonal Hierarchical Spatial Index']
        },
        {
          id: '35-design-google-maps',
          number: '35',
          title: 'Проектируем Google Maps: тайлы, граф дорог и маршрутизация',
          level: 'Staff+',
          readTime: '40 мин',
          summary: 'Векторные и растровые тайлы по уровням зума, почему чистый Dijkstra не успеет по планете, Contraction Hierarchies / A*, и обновление весов рёбер от пробок.',
          topics: ['Рендеринг и кэширование тайлов (21 уровень зума)', 'Представление дорожного графа и разбиение на сегменты', 'Ускорение поиска пути: A*, Bidirectional Dijkstra, Contraction Hierarchies', 'Поток телеметрии и расчёт пробок в реальном времени', 'Перестроение маршрута при отклонении'],
          references: ['Geisberger et al. — Contraction Hierarchies']
        },
        {
          id: '36-design-quora',
          number: '36',
          title: 'Проектируем Quora: эволюция архитектуры и гибридное хранение',
          level: 'Senior',
          readTime: '30 мин',
          summary: 'Классический кейс Educative: как эволюционировать от простой архитектуры к вертикальному шардированию MySQL, MyRocks, разделению пулов воркеров и кэшированию длинных тредов.',
          topics: ['Разделение синхронного и асинхронного трафика (пулы задач)', 'Вертикальное партиционирование и MyRocks для лент', 'Долгие опросы и обновление счётчиков просмотров', 'Защита от каскадных отказов через разделение очередей', 'Поэтапная эволюция без преждевременных микросервисов'],
          references: ['Quora Engineering Blog — Architecture Evolution']
        },
        {
          id: '37-design-ticketmaster',
          number: '37',
          title: 'Проектируем Ticketmaster / Flash Sales: бронирование без оверселлинга',
          level: 'Staff+',
          readTime: '40 мин',
          summary: 'Пиковая конкуренция за 50 000 мест за 10 секунд: виртуальная комната ожидания (Virtual Waiting Room), временная бронь с TTL, пессимистичные vs оптимистичные блокировки и примирение с платёжным шлюзом.',
          topics: ['Разделение просмотра карты зала и транзакции бронирования', 'Virtual Waiting Room для сглаживания шторма трафика', 'Блокировка места на 10 минут: БД vs Redis и возврат в пул', 'Почему нельзя держать транзакцию БД открытой во время оплаты', 'Защита от ботов и перепродажи'],
          references: ['Cloudflare Waiting Room', 'System Design — High Contention Booking']
        },
        {
          id: '38-design-payment-system',
          number: '38',
          title: 'Проектируем платёжную систему и двойную запись (Ledger)',
          level: 'Staff+',
          readTime: '45 мин',
          summary: 'Идемпотентность платежей, неизменяемый журнал двойной записи (Double-Entry Ledger), интеграция с внешними PSP, асинхронные вебхуки и автоматическая сверка (Reconciliation).',
          topics: ['Модель Double-Entry Bookkeeping (дебет/кредит, неизменяемость)', 'Ключи идемпотентности и защита от двойного списания при ретрае', 'Машина состояний платежа и зависшие транзакции', 'Сверка (Reconciliation) с банком и обработка расхождений', 'Безопасность, PCI DSS и изоляция данных карт'],
          references: ['Stripe Engineering — Designing Robust and Predictable APIs with Idempotency', 'Uber Engineering — Ledger Architecture']
        }
      ]
    },
    {
      id: 'm5-ai-native',
      code: '05',
      title: 'AI-Native System Design',
      summary: 'Архитектура систем с большими языковыми моделями, векторным поиском и ограничениями GPU-инференса.',
      lessons: [
        {
          id: '39-vector-db-and-rag',
          number: '39',
          title: 'Векторные БД, ANN-индексы (HNSW / IVF) и продакшен-RAG',
          level: 'Senior → Staff+',
          readTime: '35 мин',
          summary: 'Как работает приближённый поиск ближайших соседей, гибридный поиск (BM25 + dense vectors + RRF), чанкинг, реранкинг, права доступа (ACL) и оценка качества.',
          topics: ['HNSW, IVF-PQ и квантизация (память против recall)', 'Гибридный поиск и Reciprocal Rank Fusion', 'Фильтрация по метаданным и ACL-права до/после поиска', 'Пайплайн индексации документов и обновление устаревших чанков', 'Оценка RAG: recall@k, faithfulness и регрессии'],
          references: ['Malkov & Yashunin — HNSW Paper', 'Pinecone / Qdrant Architecture Notes']
        },
        {
          id: '40-llm-serving-infra',
          number: '40',
          title: 'Инфраструктура инференса LLM: KV-кэш, Continuous Batching и PagedAttention',
          level: 'Staff+',
          readTime: '40 мин',
          summary: 'Разница фаз Prefill (compute-bound) и Decode (memory-bandwidth-bound), TTFT против TPOT, управление памятью GPU в vLLM, prefix caching и маршрутизация запросов.',
          topics: ['Метрики LLM: TTFT, TPOT/ITL, Goodput', 'Prefill vs Decode и дезагрегация пулов GPU', 'KV-кэш и PagedAttention (vLLM)', 'Continuous Batching и Speculative Decoding', 'Семантическое кэширование, квоты токенов и fallback-модели'],
          references: ['Kwon et al. — Efficient Memory Management for LLM Serving with PagedAttention (vLLM)']
        },
        {
          id: '41-design-chatgpt',
          number: '41',
          title: 'Проектируем ChatGPT: стриминг, память диалога и масштабирование',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'SSE-стриминг токенов, управление контекстным окном и сжатие истории, лимитирование по токенам в минуту (TPM), модерация контента и вызов внешних инструментов.',
          topics: ['End-to-end поток запроса со стримингом (SSE)', 'Хранение веток диалогов и суммаризация длинных сессий', 'Токен-ориентированный Rate Limiter (RPM + TPM)', 'Конвейер безопасности и модерации ввода/вывода', 'Экономика и маршрутизация между лёгкой и тяжёлой моделями'],
          references: ['Grokking Modern System Design — Design ChatGPT']
        },
        {
          id: '42-design-ai-code-assistant',
          number: '42',
          title: 'Проектируем AI-ассистента для кода (уровня Copilot / Cursor)',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Инкрементальная индексация репозитория через AST и Merkle-деревья, бюджет задержки автодополнения (< 250 мс), Fill-in-the-Middle (FIM) и изоляция приватного кода.',
          topics: ['Два разных контура: Tab-автодополнение (< 250 мс) vs агентский чат', 'Сбор контекста: открытые вкладки, AST, граф импортов, векторный индекс', 'Инкрементальная синхронизация локальных изменений (Merkle tree)', 'Кэширование префиксов и отмена устаревших запросов при наборе', 'Приватность, отсутствие обучения на коде клиента и песочница исполнения'],
          references: ['Cursor / Sourcegraph Cody Engineering Notes']
        }
      ]
    },
    {
      id: 'm6-principal-production',
      code: '06',
      title: 'Аварии продакшена, живучесть и уровень Principal',
      summary: 'Почему хорошо нарисованные системы всё равно падают и как проектировать так, чтобы деградация была предсказуемой.',
      lessons: [
        {
          id: '43-spectacular-failures',
          number: '43',
          title: 'Громкие аварии (Spectacular Failures): анатомия каскадных отказов',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Разбор реальных механизмов падения крупных платформ: retry storms, метастабильные отказы, отравленные конфигурации, BGP-утечки и исчерпание пулов соединений.',
          topics: ['Метастабильные отказы (Metastable Failures)', 'Retry Storms и экспоненциальный backoff с full jitter', 'Ошибки выката конфигураций и «эффект домино» кэша', 'Исчерпание connection pools и thread starvation', 'Чек-лист поиска скрытых общих точек отказа'],
          references: ['Bronson et al. — Metastable Failures in Distributed Systems (HotOS 2021)', 'AWS Builders’ Library']
        },
        {
          id: '44-resilience-patterns',
          number: '44',
          title: 'Паттерны живучести: Circuit Breaker, Bulkhead, Load Shedding и Cell Architecture',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Как не дать одному медленному сервису утащить всю систему: адаптивное ограничение конкурентности (Little’s Law / Vegas), приоритетный сброс нагрузки, shuffle sharding и клеточная архитектура.',
          topics: ['Таймауты и проброс дедлайнов (Deadline Propagation)', 'Circuit Breaker и Bulkhead-изоляция', 'Adaptive Concurrency Limits и приоритетный Load Shedding', 'Shuffle Sharding против шумных соседей', 'Cell-based Architecture для ограничения радиуса поражения'],
          references: ['AWS Builders’ Library — Shuffle Sharding & Load Shedding', 'Netflix Concurrency Limits']
        },
        {
          id: '45-multi-region-dr',
          number: '45',
          title: 'Мультирегиональность и Disaster Recovery: Active-Active, RPO/RTO и геймдеи',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Цена геораспределённости: Active-Passive против Active-Active, задержка скорости света, региональная привязка пользователей, переключение трафика и регулярная проверка DR.',
          topics: ['RPO и RTO в деньгах и архитектуре', 'Backup & Restore, Pilot Light, Warm Standby, Active-Active', 'Скорость света и проблема глобальных транзакций (Spanner / CockroachDB)', 'Региональные ячейки и переключение DNS/BGP при отказе региона', 'Почему непроверенный план DR не работает: Chaos Engineering и Game Days'],
          references: ['AWS Well-Architected Reliability Pillar', 'Google Spanner Paper']
        },
        {
          id: '46-rfc-and-staff-review',
          number: '46',
          title: 'Как писать сильные RFC / Design Docs и проводить архитектурные ревью',
          level: 'Staff+',
          readTime: '30 мин',
          summary: 'Как перенести навыки System Design из интервью в реальную работу Staff-инженера: структура сильного Design Doc, фиксация альтернатив, план миграции и отката, аргументация компромиссов.',
          topics: ['Зачем нужен Design Doc до написания кода', 'Структура документа: контекст, non-goals, варианты, риски, rollout', 'Как сравнивать альтернативы честно, без подгонки под любимую технологию', 'План миграции данных без простоя (Expand-Contract / Dual Write)', 'Как проводить архитектурное ревью, не превращаясь в блокера'],
          references: ['Will Larson — Staff Engineer', 'Google Engineering Practices — Design Docs']
        },
        {
          id: '47-api-contracts-and-idempotency',
          number: '47',
          title: 'Контракты API на масштабе: REST vs gRPC/Protobuf vs GraphQL, идемпотентность и Webhooks',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Эволюция API-контрактов при росте команд и ИИ-генерации кода, честный выбор между REST, gRPC и GraphQL, совместимость схем, ключи идемпотентности с in-flight lock, курсорная пагинация и безопасные Webhooks.',
          topics: ['Contract-First и защита от дрейфа схем (buf breaking, oasdiff)', 'REST vs gRPC/Protobuf vs GraphQL на реальной нагрузке', 'Backward/Forward Compatibility и датированное версионирование', 'Idempotency-Key: In-Flight Lock, SHA-256 тела и TTL', 'Курсорная (keyset) пагинация против OFFSET', 'Надёжные Webhooks: HMAC-подпись, anti-replay и защита от SSRF'],
          references: ['Stripe Engineering — Designing Robust and Predictable APIs with Idempotency', 'Google API Design Guide (AIP)', 'Standard Webhooks Specification']
        },
        {
          id: '48-tech-debt-and-legacy-migration',
          number: '48',
          title: 'Управление техдолгом и миграция legacy: Strangler Fig, риски и язык бизнеса',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Как отличать осознанный долг от структурного яда на горячем пути, почему проваливается Big Bang Rewrite, как устроен Strangler Fig с Shadow Traffic и Parity Checks и как защитить 15–20% буфер на языке бизнеса.',
          topics: ['Таксономия техдолга и правило горячих точек (Churn × Complexity)', 'Почему заморозка фич и Big Bang Rewrite почти всегда проваливаются', 'Strangler Fig, Branch by Abstraction и Anti-Corruption Layer', 'Shadow Traffic (Dark Launch), Parity Checks и Reverse CDC', 'Экономика техдолга: цена промедления против поэтапной миграции', 'Перевод долга на язык бизнеса и постоянный буфер 15–20%'],
          references: ['Martin Fowler — StranglerFigApplication & TechnicalDebtQuadrant', 'Sam Newman — Monolith to Microservices', 'Adam Tornhill — Your Code as a Crime Scene']
        },
        {
          id: '49-architectural-negotiations-and-adr',
          number: '49',
          title: 'Архитектурные переговоры: влияние без власти, работа со стейкхолдерами и ADR',
          level: 'Staff+',
          readTime: '35 мин',
          summary: 'Как Staff-инженер выравнивает 3–5 команд без административной власти: pre-alignment до общего митинга, короткие ADR против тяжёлых RFC, разбор тупиковых холиваров, опции A/B/C для руководства и Disagree and Commit.',
          topics: ['Влияние без формальной власти и правило отсутствия сюрпризов', 'Цикл принятия сложного решения и pre-alignment 1:1', 'ADR (Architecture Decision Records) против тяжёлых RFC', 'Разбор холиваров: монолит vs микросервисы, выбор БД, SDK vs дублирование', 'Перевод технических компромиссов в опции A / B / C для руководства', 'Disagree and Commit и измеримые Revisit Triggers'],
          references: ['Michael Nygard — Documenting Architecture Decisions', 'Tanya Reilly — The Staff Engineer’s Path', 'Gregor Hohpe — The Software Architect Elevator']
        }
      ]
    }
  ]
};
