window.SD_LESSONS['23-distributed-task-scheduler'] = {
  lead: 'Запустить 100 задач по cron умеет один PostgreSQL. Запустить 50 миллионов отложенных задач в нужную секунду без двойного списания денег, мёртвых воркеров и ночного шторма в 00:00:00 — отдельная распределённая система.',
  html: `
    <section class="lesson-section">
      <h2 id="scheduler-limits">Отложенные задачи и почему <code>SKIP LOCKED</code> упирается в потолок</h2>
      <p>Распределённый планировщик отвечает за два класса задач: <strong>одноразовые отложенные (one-shot delayed)</strong> — например, отменить неоплаченную бронь ровно через 15 минут или отправить пуш за час до вылета; и <strong>периодические (cron / recurring)</strong> — рекуррентное списание подписки 1-го числа в 09:00 по локальному времени клиента.</p>
      <p>На старте почти любая команда делает таблицу <code>jobs</code> в PostgreSQL с индексом по <code>(status, run_at)</code> и запускает пул воркеров с запросом:</p>
      <pre><code>UPDATE jobs
SET status = 'RUNNING', leased_until = NOW() + INTERVAL '60 seconds', attempt = attempt + 1
WHERE id IN (
  SELECT id FROM jobs
  WHERE status = 'PENDING' AND run_at &lt;= NOW()
  ORDER BY run_at
  LIMIT 50
  FOR UPDATE SKIP LOCKED
)
RETURNING *;</code></pre>
      <p><strong>До ~1 000–3 000 задач/с это отличное, честное решение</strong>: транзакционное, простое и без лишних сервисов. Но при росте до 20 000+ задач/с и десятков миллионов будущих задач <code>FOR UPDATE SKIP LOCKED</code> ломается по четырём причинам:</p>
      <ol>
        <li><strong>Конкуренция поллеров (Polling Contention):</strong> 200 воркеров каждую секунду бьют в левый край одного B-Tree индекса по <code>run_at</code>, сканируя и пропуская заблокированные строки и выжигая CPU базы.</li>
        <li><strong>Раздутие таблицы и мёртвые кортежи (MVCC Bloat):</strong> каждая задача обновляется 3–4 раза (<code>PENDING → RUNNING → DONE/RETRY</code>). При 10 000 задач/с это 40 000 <code>UPDATE</code>/с — PostgreSQL <code>autovacuum</code> перестаёт успевать, индекс пухнет в разы, и падает весь мастер.</li>
        <li><strong>Нельзя горизонтально шардировать:</strong> глобальный <code>ORDER BY run_at</code> на одном мастере упирается в IOPS и CPU одного узла.</li>
        <li><strong>Шумный сосед (Noisy Neighbor):</strong> один клиент загрузил 5 миллионов задач на 12:00:00 — все остальные клиенты ждут в общей очереди часами.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="two-tier-arch">Двухуровневое расписание: бакеты времени + очереди исполнения</h2>
      <p>Чтобы снять потолок одной БД и переваривать сотни тысяч запусков в секунду (как в <strong>Temporal / Uber Cadence</strong> и облачных планировщиках), <strong>хранение будущего расписания</strong> отделяют от <strong>исполнения задач</strong>:</p>
      <ul>
        <li><strong>Уровень 1 — Долгосрочное хранилище по бакетам времени (Time-Bucketed Sharded DB):</strong> задачи на часы, дни и месяцы вперёд хранятся в шардированной БД (Cassandra / ScyllaDB / шардированный PostgreSQL или MySQL) с ключом партиционирования <code>(time_bucket_minute, shard_id)</code> и сортировкой по <code>(run_at, task_id)</code>.
          <br/>Почему именно <code>(time_bucket_minute, shard_id)</code>: если партиционировать только по минуте, все 500 000 cron-задач на 00:00 упадут в одну партицию (hot partition). Добавление <code>shard_id = hash(task_id) % K</code> (например, K = 64) размазывает одну секунду по 64 независимым шардам.</li>
        <li><strong>Уровень 2 — Диспетчеры (Pollers) и буферные очереди / Timing Wheel:</strong> за 30–60 секунд до наступления минуты <code>T</code> выделенный диспетчер (владение шардом закреплено через Raft/etcd или консистентное хеширование с lease) вычитывает ровно свой бакет <code>(T, shard_i)</code> последовательным range-сканом и перекладывает задачи в быстрые очереди исполнения (Kafka / Redis / in-memory <strong>Hashed Timing Wheel</strong> для субсекундной точности).</li>
      </ul>

      <div class="widget-card" id="schedArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Двухуровневый распределённый Task Scheduler (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по узлу, чтобы разобрать масштабирование, отказы и защиту</div>
          </div>
          <span class="badge badge-accent">Storage Tier + Dispatch Tier</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Архитектура двухуровневого распределённого планировщика задач">
              <defs>
                <marker id="arrow-23" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="68" x2="152" y2="68" marker-end="url(#arrow-23)" />
                <line class="svg-arrow" x1="294" y1="68" x2="338" y2="68" marker-end="url(#arrow-23)" />
                <line class="svg-arrow" x1="482" y1="68" x2="526" y2="68" marker-end="url(#arrow-23)" />
                <line class="svg-arrow" x1="668" y1="68" x2="704" y2="68" marker-end="url(#arrow-23)" />
                <path class="svg-arrow" d="M 410 176 L 410 106" marker-end="url(#arrow-23)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 766 106 L 766 176" marker-end="url(#arrow-23)" />
                <path class="svg-arrow" d="M 702 212 L 222 212 L 222 106" marker-end="url(#arrow-23)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="api" tabindex="0">
                <rect x="8" y="32" width="104" height="72" rx="10" />
                <text class="node-label" x="60" y="62" text-anchor="middle">Submit API</text>
                <text class="node-sub" x="60" y="82" text-anchor="middle">Idempotency Key</text>
              </g>

              <g class="svg-node" data-node="buckets" tabindex="0">
                <rect x="154" y="32" width="140" height="72" rx="10" />
                <text class="node-label" x="224" y="62" text-anchor="middle">Time-Bucket DB</text>
                <text class="node-sub" x="224" y="82" text-anchor="middle">(minute, shard_id)</text>
              </g>

              <g class="svg-node" data-node="dispatcher" tabindex="0">
                <rect x="340" y="32" width="142" height="72" rx="10" />
                <text class="node-label" x="411" y="62" text-anchor="middle">Dispatcher Pool</text>
                <text class="node-sub" x="411" y="82" text-anchor="middle">Timing Wheel (T-60s)</text>
              </g>

              <g class="svg-node" data-node="coord" tabindex="0">
                <rect x="340" y="178" width="142" height="66" rx="10" />
                <text class="node-label" x="411" y="206" text-anchor="middle">Shard Coordinator</text>
                <text class="node-sub" x="411" y="225" text-anchor="middle">etcd / Raft Leases</text>
              </g>

              <g class="svg-node" data-node="queues" tabindex="0">
                <rect x="528" y="32" width="140" height="72" rx="10" />
                <text class="node-label" x="598" y="62" text-anchor="middle">Task Queues</text>
                <text class="node-sub" x="598" y="82" text-anchor="middle">Priority + Fair Quotas</text>
              </g>

              <g class="svg-node" data-node="workers" tabindex="0">
                <rect x="706" y="32" width="124" height="72" rx="10" />
                <text class="node-label" x="768" y="62" text-anchor="middle">Worker Pool</text>
                <text class="node-sub" x="768" y="82" text-anchor="middle">Lease + Heartbeat</text>
              </g>

              <g class="svg-node" data-node="history" tabindex="0">
                <rect x="706" y="178" width="124" height="66" rx="10" />
                <text class="node-label" x="768" y="206" text-anchor="middle">Next Cron / DLQ</text>
                <text class="node-sub" x="768" y="225" text-anchor="middle">Retry + Audit Log</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="schedInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="lease-heartbeat">Аренда задачи (Lease), Heartbeat, Fencing Tokens и симулятор</h2>
      <p>В распределённой системе нельзя просто выдать задачу воркеру и забыть о ней: воркер может умереть от OOM через 3 секунды после старта. Если задача осталась в статусе <code>RUNNING</code> без срока годности, она зависнет навечно.</p>
      <p>Поэтому воркер получает не вечное владение, а <strong>временную аренду (Lease / Visibility Timeout)</strong>, например на 30 секунд:</p>
      <ul>
        <li>Если задача короткая (2 секунды), воркер завершает её и шлёт <code>ACK</code> — аренда закрывается.</li>
        <li>Если задача долгая (например, генерация отчёта за 4 минуты), воркер каждые 10 секунд шлёт <strong>Heartbeat</strong>, продлевая <code>leased_until</code> ещё на 30 секунд.</li>
        <li>Если воркер упал (crash), heartbeat пропадает. По истечении 30 секунд планировщик переводит задачу обратно в доступные и выдаёт другому воркеру (<strong>at-least-once</strong>).</li>
      </ul>

      <h3>Ловушка «Зомби-воркера» (GC-пауза дольше lease)</h3>
      <p>Предположим, Воркер A взял задачу списания денег с арендой 30 секунд и монотонным <strong>fencing token = 1</strong>. На 5-й секунде Воркер A попал в сетевой разрыв или длинную GC-паузу на 40 секунд. На 30-й секунде планировщик решил, что Воркер A мёртв, и выдал ту же задачу Воркеру B с <strong>fencing token = 2</strong>. Воркер B успешно выполнил работу. На 45-й секунде Воркер A «очнулся» и попытался записать свой устаревший результат!</p>
      <p>Защищаются двумя механизмами:</p>
      <ol>
        <li><strong>Fencing Token (монотонный номер попытки/эпохи):</strong> целевая БД или хранилище проверяет <code>WHERE task_id = $1 AND last_fencing_token &lt; $token</code>. Старый запрос Воркера A с токеном 1 будет гарантированно отклонён.</li>
        <li><strong>Идемпотентный ключ (Idempotency Key):</strong> при вызове внешнего API (например, Stripe/банка) передаётся детерминированный ключ, производный от <code>(task_id, scheduled_run_time)</code> (но <strong>не</strong> от <code>attempt_id</code>!). Тогда повторный вызов того же запуска вернёт кэшированный результат, а не спишет деньги дважды.</li>
      </ol>

      <div class="widget-card" id="schedSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный симулятор Lease, Heartbeat и отказов планировщика</div>
            <div class="widget-subtitle">Выберите продакшен-сценарий и настройте тайминги, чтобы увидеть поведение системы по секундам</div>
          </div>
          <span class="badge badge-emerald">Пошаговая модель</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" id="schedScenarioTabs">
            <button type="button" class="tab-btn active" data-sc="normal">Штатное выполнение</button>
            <button type="button" class="tab-btn" data-sc="crash">Краш воркера</button>
            <button type="button" class="tab-btn" data-sc="zombie">Зомби-воркер (GC-пауза)</button>
            <button type="button" class="tab-btn" data-sc="midnight">Шторм cron в 00:00:00</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="scLease">Длительность аренды (Lease / Visibility Timeout)</label>
                <span class="calc-field-val" id="scLeaseVal"></span>
              </div>
              <input type="range" id="scLease" min="10" max="60" step="5" value="25" />
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="scHb">Интервал Heartbeat (сек)</label>
                <span class="calc-field-val" id="scHbVal"></span>
              </div>
              <input type="range" id="scHb" min="3" max="20" step="1" value="8" />
            </div>
          </div>

          <div class="calc-metrics" id="scMetrics"></div>
          <div id="scTimeline" style="padding:14px;border-radius:var(--radius-md);background:var(--bg);border:1px solid var(--border);margin-bottom:14px;"></div>
          <div class="calc-verdict" id="scVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="idempotency-quotas">Cron на масштабе, идемпотентность и квоты по тенантам</h2>
      <p>Периодическая cron-задача (<code>0 9 * * *</code>) — это не миллион заранее сгенерированных строк на 10 лет вперёд. В таблице расписаний хранится <strong>определение правила (Schedule Definition)</strong>, а в Time-Bucket DB кладётся ровно <strong>один ближайший запуск</strong>. Когда диспетчер берёт запуск на <code>09:00</code> (или воркер завершает его), планировщик в той же идемпотентной операции вычисляет и планирует следующий запуск на завтра <code>09:00</code> (с уникальным ключом <code>schedule_id + fire_time</code>, чтобы двойной расчёт не породил две параллельные цепочки).</p>
      <p><strong>Защита от шторма «ровно в полночь»:</strong> миллионы пользователей и интеграций ставят cron на <code>0 0 * * *</code>. Чтобы не получить 50× пик нагрузки на 00:00:00, планировщики поддерживают <strong>Schedule Jitter</strong> (например, <code>jitter = 300s</code> размазывает старт случайным образом по 5 минутам для некритичных рассылок и отчётов).</p>
      <p><strong>Изоляция тенантов (Fair Queuing):</strong> в мультитенантном планировщике (вебхуки, биллинг, SaaS-автоматизации) один крупный клиент может поставить 1 млн задач на одну минуту. Если складывать всех в общую FIFO-очередь, мелкие клиенты получат задержку в часы. Решение — <strong>отдельные логические очереди на тенанта + Weighted Fair Queuing (или квота max concurrent workers per tenant)</strong>, чтобы один тенант не мог забрать более 10–20% пула воркеров.</p>
    </section>

    <section class="lesson-section">
      <h2 id="levels-sched">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Спроектируйте распределённый планировщик на 50 миллионов активных отложенных и cron-задач с пиком 50 000 запусков в секунду (напоминания, рекуррентные платежи, доставка вебхуков). Точность старта — в пределах 1–2 секунд»</strong>.</p>

      <div class="widget-card" id="schedLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">От таблицы в PostgreSQL до двухуровневой платформы уровня Temporal</div>
          </div>
          <span class="badge badge-violet">Кейс: 50k запусков/с</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> таблица <code>tasks</code> в PostgreSQL с колонкой <code>run_at</code>. Раз в секунду 20 воркеров делают <code>SELECT ... FOR UPDATE SKIP LOCKED</code> и выполняют задачи.</p>
            <p><strong>Что упущено:</strong> на 50k запусков/с один PostgreSQL мгновенно захлебнётся в блокировках, IOPS и MVCC-раздутии; нет обработки зависших воркеров (lease); нет защиты от двойного списания и шумных тенантов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> подойдёт до 2 000 задач/с, но на 50k/с архитектура рухнет.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> двухуровневая схема — шардированная БД с бакетами времени <code>(minute, shard_id)</code> + пул диспетчеров (координация через etcd) + очереди Kafka/RabbitMQ + воркеры с lease/heartbeat, экспоненциальными ретраями и DLQ. Внешним сервисам передаётся ключ идемпотентности.</p>
            <p><strong>Сильные стороны:</strong> снято узкое место одной БД, продумана отказоустойчивость воркеров и базовые ретраи.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Но не разобраны зомби-воркеры (fencing tokens), субсекундная точность (Timing Wheel), честное распределение между тенантами и переводы часов (DST).</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Субсекундный диспатч без нагрузки на БД.</strong> Диспетчер-владелец шарда выгружает минутный бакет за T−30с одним последовательным чтением в локальный <strong>Hashed Timing Wheel</strong> в RAM и стреляет задачами в очередь исполнения ровно в нужную секунду. При падении диспетчера другой узел подхватывает lease шарда через etcd и дочитывает незавершённые задачи из бакета (idempotent dispatch).</p>
            <p><strong>2. Защита от двойного списания при зомби-воркерах.</strong> При каждой выдаче аренды инкрементируется монотонный <code>fencing_token</code> (epoch), проверяемый при фиксации результата. Для рекуррентных платежей передаётся детерминированный <code>Idempotency-Key = hash(schedule_id, fire_timestamp)</code>, одинаковый на всех ретраях одного срабатывания.</p>
            <p><strong>3. Мультитенантность, приоритеты и реальный мир cron.</strong> Очереди разделены на классы (Tier-0 платежи vs Tier-2 вебхуки/напоминания) с per-tenant concurrency quota (WFQ), чтобы один шумный клиент не положил остальных. Для некритичных cron добавляется jitter против шторма 00:00:00. Расписание хранится в IANA timezone (<code>Europe/Berlin</code>) с явной политикой при переходе на летнее/зимнее время (DST: не пропустить 02:30 весной и не запустить дважды осенью).</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Закрыты все тонкие отказы времени, конкурентности и мультитенантной эксплуатации.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-sched">5 продакшен-ловушек планировщиков задач</h2>
      <div class="accordion-list" id="schedTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Переход на летнее/зимнее время (DST) дублирует или пропускает cron</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> весной часы прыгают с 01:59 сразу на 03:00 (02:30 не существует — задача пропадает); осенью 02:30 наступает дважды (биллинг списывает деньги дважды).</p>
            <p><strong>Защита:</strong> внутри хранилища все <code>run_at</code> лежат строго в <strong>UTC</strong>, а при вычислении следующего запуска из IANA-таймзоны явно задаётся правило (пропущенное время запускать в 03:00, дублирующееся — только один раз).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Лавина «проснувшихся» cron после 2-часового простоя (Catch-up Storm)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> планировщик лежал 2 часа. После подъёма он пытается немедленно выполнить все 120 пропущенных минутных запусков для каждой задачи одновременно, тут же роняя downstream-сервисы.</p>
            <p><strong>Защита:</strong> явная <strong>Misfire Policy</strong> у каждой задачи: <code>SKIP</code> (для мониторинга и кэшей), <code>COLLAPSE_TO_ONE</code> (выполнить один раз за пропущенный период) или <code>RUN_ALL_THROTTLED</code> (для финансов, но с квотой скорости).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Размножение» цепочки cron из-за дублирования планирования следующего шага</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> воркер выполнил задачу и вставил следующий запуск на завтра, но не успел сделать ACK; второй воркер повторил задачу и вставил ещё один запуск на завтра. Через неделю одна подписка запускается 128 раз в день (экспоненциальное размножение).</p>
            <p><strong>Защита:</strong> уникальный ключ в БД по <code>(schedule_id, scheduled_fire_time)</code> (<code>INSERT ... ON CONFLICT DO NOTHING</code>).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Неверный ключ идемпотентности (привязка к <code>attempt_id</code>)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> воркер генерирует новый UUID на каждую попытку исполнения и передаёт его платёжному шлюзу. При сетевом таймауте на ответе ретрай идёт с новым ключом и списывает деньги второй раз.</p>
            <p><strong>Защита:</strong> ключ идемпотентности должен зависеть только от логического запуска <code>(task_id, fire_time)</code>, но никогда от номера попытки.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Неконтролируемые ретраи мёртвых вебхуков забивают воркеры</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> сервер внешнего клиента отвечает таймаутом 30 секунд. Воркеры бесконечно ретраят его вебхуки, занимая 100% пула потоков и блокируя доставку всем здоровым клиентам.</p>
            <p><strong>Защита:</strong> per-tenant circuit breaker, экспоненциальный backoff (1м → 5м → 30м → DLQ) и ограничение числа одновременных задач на одного клиента.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-sched">Проверка решений: 6 сценариев по планировщику задач</h2>
      <div class="widget-card" id="schedQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Distributed Task Scheduler</div>
            <div class="widget-subtitle">6 вопросов по бакетам времени, lease и идемпотентности</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="schedQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="schedQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-sched">Практика и первоисточники</h2>
      <p>Откройте заметки (<kbd>N</kbd>) и спроектируйте планировщик автоотмены неоплаченных заказов (30 минут после создания) и ежедневных отчётов для продавцов (в 08:00 локального времени):</p>
      <ol>
        <li>Определите схему ключа партиционирования в Time-Bucket DB, чтобы пик в 08:00 утра не положил один шард.</li>
        <li>Опишите, что произойдёт, если клиент оплатил заказ на 29:59, а воркер отмены сработал ровно в 30:00 (гонка состояния).</li>
        <li>Задайте Misfire Policy и ключ идемпотентности для каждого из двух типов задач.</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Temporal / Uber Cadence Architecture Docs</strong> — устройство Task Queues, History Shards, таймеров и гарантированного исполнения Workflow.</li>
        <li><strong>George Varghese, Anthony Lauck — «Hashed and Hierarchical Timing Wheels» (SOSP, 1987)</strong> — структура данных O(1) для миллионов таймеров в памяти.</li>
        <li><strong>Martin Kleppmann — «How to do distributed locking»</strong> — почему lease без fencing tokens не защищает от зомби-воркеров.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Architecture Inspector */
    const nodes = {
      api: {
        title: 'Submit API (Приём расписаний)',
        latency: 'p50: 5–12 мс (запись в Time-Bucket DB)',
        role: 'Валидирует cron-выражения и таймзоны (IANA), проверяет Idempotency-Key и раскладывает задачу в нужный минутный бакет.',
        failure: 'Повторный вызов клиента при сетевом таймауте создаёт дубликат задачи в расписании.',
        mitigation: 'Уникальный (tenant_id, idempotency_key) или (schedule_id, fire_time) при вставке.'
      },
      buckets: {
        title: 'Time-Bucketed Sharded DB',
        latency: '1 последовательный range-scan на бакет за T-30с',
        role: 'Надёжно хранит миллионы будущих задач с ключом партиционирования (minute_bucket, shard_id).',
        failure: 'Партиционирование только по минуте без shard_id валит один узел в 00:00:00.',
        mitigation: 'Составной ключ (minute_bucket, hash(task_id) % K) и автоочистка старых партиций через DROP/TTL вместо массового DELETE.'
      },
      dispatcher: {
        title: 'Dispatcher Pool + Hashed Timing Wheel',
        latency: 'Точность старта ≤ 1 с без постоянного поллинга БД',
        role: 'Заранее загружает свой шард ближайшей минуты в память (Timing Wheel) и отправляет задачи в очереди исполнения точно по времени.',
        failure: 'Split-brain двух диспетчеров на одном шарде приводит к двойной отправке всех задач минуты.',
        mitigation: 'Аренда владения шардом через etcd/Raft + идемпотентный статус задачи + дедупликация в очереди.'
      },
      coord: {
        title: 'Shard Coordinator (etcd / ZooKeeper / Raft)',
        latency: 'Heartbeat владения шардами каждые 3–5 с',
        role: 'Распределяет K шардов между живыми диспетчерами и переназначает шарды за секунды при падении узла.',
        failure: 'Долгий TTL сессии (5 минут) задерживает запуск задач на 5 минут при падении одного диспетчера.',
        mitigation: 'Короткий lease владения шардом (10–15 с) и graceful handoff при плановом деплое.'
      },
      queues: {
        title: 'Task Queues (Приоритеты + Fair Quotas)',
        latency: 'Доставка воркеру < 20 мс',
        role: 'Разделяет критические задачи (биллинг) и массовые (вебхуки), изолирует шумных тенантов через per-tenant лимиты.',
        failure: 'Общая FIFO-очередь застревает на 2 часа, когда один клиент ставит миллион тяжёлых задач.',
        mitigation: 'Раздельные пулы по приоритетам и Weighted Fair Queuing (лимит активных задач на тенанта).'
      },
      workers: {
        title: 'Worker Pool (Lease + Heartbeat + Fencing)',
        latency: 'At-least-once исполнение с автопродлением аренды',
        role: 'Исполняет бизнес-логику, продлевает lease через heartbeat и передаёт fencing_token / Idempotency-Key в целевые системы.',
        failure: 'Зомби-воркер после GC-паузы дольше lease перезаписывает результат уже завершённой повторной попытки.',
        mitigation: 'Проверка монотонного fencing_token в хранилище и стабильный Idempotency-Key по (task_id, fire_time).'
      },
      history: {
        title: 'Next Cron Generator & DLQ',
        latency: 'Асинхронное планирование следующего шага',
        role: 'Вычисляет следующее срабатывание cron (в UTC с учётом DST), складывает исчерпавшие ретраи задачи в DLQ и пишет аудит.',
        failure: 'Двойной расчёт следующего шага при ретрае порождает экспоненциальное клонирование cron-цепочек.',
        mitigation: 'Уникальный constraint (schedule_id, fire_time) и политика misfire (SKIP / COLLAPSE / THROTTLED).'
      }
    };

    const insp = rootEl.querySelector('#schedInspector');
    const svgNodes = rootEl.querySelectorAll('#schedArchWidget .svg-node');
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
    renderNode('api');

    /* 2. Lease, Heartbeat & Failure Scenario Simulator */
    let activeScenario = 'normal';
    const leaseEl = rootEl.querySelector('#scLease');
    const hbEl = rootEl.querySelector('#scHb');
    const leaseVal = rootEl.querySelector('#scLeaseVal');
    const hbVal = rootEl.querySelector('#scHbVal');
    const scMetrics = rootEl.querySelector('#scMetrics');
    const scTimeline = rootEl.querySelector('#scTimeline');
    const scVerdict = rootEl.querySelector('#scVerdict');

    function renderScenario() {
      if (!leaseEl || !hbEl || !scMetrics) return;
      const lease = Number(leaseEl.value);
      const hb = Number(hbEl.value);
      leaseVal.textContent = `${lease} с`;
      hbVal.textContent = `каждые ${hb} с`;

      const hbRatioBad = hb >= lease * 0.6;
      let steps = [];
      let totalTime = 0;
      let duplicates = 0;
      let statusBadge = '';
      let verdict = '';

      if (activeScenario === 'normal') {
        const taskDur = Math.max(lease + 10, 35);
        totalTime = taskDur;
        steps.push({ t: 0, who: 'Dispatcher', msg: `Выдал задачу Воркеру A (lease до t=${lease}с, fencing_token=1)`, tone: 'accent' });
        let curLeaseEnd = lease;
        for (let t = hb; t < taskDur; t += hb) {
          if (t >= curLeaseEnd) {
            duplicates = 1;
            steps.push({ t: curLeaseEnd, who: 'Scheduler', msg: `Heartbeat опоздал! Аренда истекла — ложный перезапуск на Воркере B (token=2)`, tone: 'rose' });
            break;
          }
          curLeaseEnd = t + lease;
          steps.push({ t, who: 'Worker A', msg: `Heartbeat OK → аренда продлена до t=${curLeaseEnd}с`, tone: 'emerald' });
        }
        if (duplicates === 0) {
          steps.push({ t: taskDur, who: 'Worker A', msg: `Задача выполнена, ACK принят (token=1). Следующий cron запланирован.`, tone: 'emerald' });
        }
        statusBadge = duplicates ? 'Риск ложного ретрая' : 'Успешно, 1 запуск';
        verdict = hbRatioBad
          ? `<strong>Внимание:</strong> интервал Heartbeat (${hb} с) слишком близок к длительности Lease (${lease} с). Одна сетевая задержка вызовет ложное истечение аренды. Держите Heartbeat ≤ Lease / 3 (здесь ≤ ${Math.max(3, Math.floor(lease / 3))} с).`
          : `<strong>Штатный режим:</strong> Heartbeat (${hb} с) успевает продлевать аренду (${lease} с) с запасом ~${Math.floor(lease / hb)} пропусков подряд без ложного перезапуска.`;
      } else if (activeScenario === 'crash') {
        const crashT = Math.min(hb + 2, lease - 2);
        const redeliverT = crashT <= hb ? lease : hb + lease;
        totalTime = redeliverT + 12;
        duplicates = 1;
        steps = [
          { t: 0, who: 'Dispatcher', msg: `Выдал задачу Воркеру A (lease=${lease}с, token=1)`, tone: 'accent' },
          { t: crashT, who: 'Worker A', msg: `OOM Kill / падение узла! Heartbeat прекращается.`, tone: 'rose' },
          { t: redeliverT, who: 'Scheduler', msg: `Lease истёк → задача возвращена и выдана Воркеру B (token=2)`, tone: 'amber' },
          { t: totalTime, who: 'Worker B', msg: `Успешное выполнение с тем же Idempotency-Key. ACK (token=2).`, tone: 'emerald' }
        ];
        statusBadge = `Восстановлено за ${redeliverT - crashT} с`;
        verdict = `<strong>Компромисс длины Lease:</strong> чем длиннее аренда (${lease} с), тем дольше задача висит мёртвой после краша воркера (${redeliverT - crashT} с простоя). Слишком короткая аренда без частых heartbeat увеличит нагрузку на координатор и риск ложных ретраев.`;
      } else if (activeScenario === 'zombie') {
        const pauseStart = 4;
        const pauseEnd = lease + 10;
        totalTime = pauseEnd + 2;
        duplicates = 1;
        steps = [
          { t: 0, who: 'Dispatcher', msg: `Выдал платёжную задачу Воркеру A (lease=${lease}с, fencing_token=1)`, tone: 'accent' },
          { t: pauseStart, who: 'Worker A', msg: `Длинная Stop-The-World GC-пауза / разрыв сети на ${pauseEnd - pauseStart} с`, tone: 'amber' },
          { t: lease, who: 'Scheduler', msg: `Lease истёк! Выдал задачу Воркеру B (fencing_token=2)`, tone: 'amber' },
          { t: lease + 6, who: 'Worker B', msg: `Списал платёж (Idempotency-Key=task42_0900) и записал token=2 в БД.`, tone: 'emerald' },
          { t: pauseEnd, who: 'Worker A (Зомби)', msg: `Проснулся и попытался записать результат с token=1 → БД ОТКЛОНИЛА (1 < 2)!`, tone: 'rose' }
        ];
        statusBadge = 'Защищено Fencing Token';
        verdict = `<strong>Почему одного Lease мало:</strong> Воркер A не знал, что потерял аренду. Без проверки монотонного <code>fencing_token</code> в БД и стабильного <code>Idempotency-Key</code> во внешнем API произошла бы порча данных или двойное списание.`;
      } else {
        totalTime = 300;
        duplicates = 0;
        steps = [
          { t: 0, who: '00:00:00 UTC', msg: `1 200 000 cron-задач одновременно назначены на 00:00:00.`, tone: 'rose' },
          { t: 1, who: 'Без Jitter & Shards', msg: `Все 1.2M бьют в 1 партицию БД и 1 очередь → p99 старта улетает в 40 минут.`, tone: 'rose' },
          { t: 2, who: 'С 64 бакетами', msg: `Ключ (00:00, shard 0..63) даёт по ~18.7k задач на шард — 64 диспетчера читают их параллельно.`, tone: 'accent' },
          { t: 5, who: 'Schedule Jitter', msg: `Некритичные отчёты/пуши размазаны jitter=300с (4 000/с вместо 1.2M/с); Tier-0 платежи идут без задержки.`, tone: 'emerald' }
        ];
        statusBadge = 'Пик сглажен в 60×';
        verdict = `<strong>Защита от полночи:</strong> сочетание <code>(minute, shard_id)</code> + приоритетные очереди + Schedule Jitter для некритичных cron превращает катастрофический пик 00:00:00 в ровную нагрузку.`;
      }

      scMetrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Статус сценария</div>
          <div class="metric-value" style="font-size:16px;">${statusBadge}</div>
          <div class="metric-hint">Lease: ${lease} с · Heartbeat: ${hb} с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Время до финала</div>
          <div class="metric-value">${totalTime} с</div>
          <div class="metric-hint">от старта сценария</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Повторных выдач</div>
          <div class="metric-value">${duplicates}</div>
          <div class="metric-hint">требует идемпотентности</div>
        </div>
      `;

      const toneColors = {
        accent: 'var(--accent)',
        emerald: 'var(--emerald)',
        amber: 'var(--amber)',
        rose: 'var(--rose)'
      };
      scTimeline.innerHTML = steps
        .map(
          (s) => `
          <div style="display:flex;gap:12px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--border);font-size:13.5px;">
            <span class="mono" style="min-width:54px;font-weight:700;color:${toneColors[s.tone]};">t=${s.t}s</span>
            <span style="min-width:130px;font-weight:600;color:var(--text);">${s.who}</span>
            <span style="color:var(--text-secondary);">${s.msg}</span>
          </div>
        `
        )
        .join('');
      scVerdict.innerHTML = verdict;
    }

    rootEl.querySelectorAll('#schedScenarioTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        rootEl.querySelectorAll('#schedScenarioTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        activeScenario = btn.dataset.sc;
        renderScenario();
      });
    });
    if (leaseEl) leaseEl.addEventListener('input', renderScenario);
    if (hbEl) hbEl.addEventListener('input', renderScenario);
    renderScenario();

    /* 3. Level Tabs & Accordion */
    const tabsWidget = rootEl.querySelector('#schedLevelTabs');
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

    rootEl.querySelectorAll('#schedTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. Почему схема с SELECT ... FOR UPDATE SKIP LOCKED на одной таблице PostgreSQL перестаёт масштабироваться при 30 000 задач/с?',
        options: [
          'PostgreSQL не поддерживает индекс по TIMESTAMP',
          'SKIP LOCKED не гарантирует уникальность выдачи задачи',
          'В PostgreSQL нельзя хранить cron-строки',
          'Все поллеры бьют в один край B-Tree, а 3–4 UPDATE на каждую задачу вызывают 100k+ записей/с и MVCC-раздутие (autovacuum не успевает)'
        ],
        answer: 3,
        explanation: 'До 1–3k задач/с SKIP LOCKED прост и надёжен, но на десятках тысяч задач/с упирается в конкуренцию по индексу и write amplification MVCC.'
      },
      {
        q: '2. В шардированной БД расписания выбрали ключ партиционирования только по минуте запуска: partition_key = minute_bucket. Что пойдёт не так?',
        options: [
          'В 00:00:00 и начале каждого часа 100% задач этой минуты упадут на один шард, вызвав горячую точку (hot partition)',
          'Нельзя будет отменить задачу',
          'Задачи начнут выполняться на час раньше',
          'Перестанет работать heartbeat воркеров'
        ],
        answer: 0,
        explanation: 'Составной ключ (minute_bucket, shard_id), где shard_id = hash(task_id) % K, равномерно распределяет нагрузку одной горячей минуты по K шардам.'
      },
      {
        q: '3. Воркер A получил задачу с арендой (lease) 30 с, подвис на GC-паузе 45 с, а планировщик уже перевыдал задачу Воркеру B. Как гарантировать, что проснувшийся Воркер A не испортит состояние?',
        options: [
          'Увеличить lease до 10 часов',
          'Запретить повторную выдачу задач после таймаута',
          'Передавать при записи монотонный fencing token (номер попытки/эпохи) и проверять его на стороне хранилища + использовать стабильный Idempotency-Key для внешних API',
          'Отключить сборку мусора на воркерах'
        ],
        answer: 2,
        explanation: 'Аренда сама по себе не останавливает уже запущенный зомби-процесс. Только проверка fencing token на стороне хранилища и идемпотентность защищают данные.'
      },
      {
        q: '4. Как правильно формировать Idempotency-Key при отправке рекуррентного платежа из планировщика в платёжный шлюз?',
        options: [
          'UUID.randomUUID() перед каждым HTTP-вызовом',
          'hash(schedule_id + scheduled_fire_timestamp)',
          'hash(task_id + attempt_number)',
          'Текущее системное время в миллисекундах'
        ],
        answer: 1,
        explanation: 'Все ретраи одного и того же запланированного срабатывания (например, подписка #42 за 2026-12-01) обязаны нести один и тот же ключ идемпотентности.'
      },
      {
        q: '5. Один крупный клиент загрузил 2 миллиона вебхук-задач на 14:00. Из-за этого уведомления 500 остальных клиентов задержались на 3 часа. Какой механизм решает эту проблему?',
        options: [
          'Перейти на Fixed Window Rate Limiter',
          'Уменьшить интервал heartbeat воркеров',
          'Отключить DLQ',
          'Weighted Fair Queuing (логические очереди по тенантам и лимит max concurrent workers на одного тенанта)'
        ],
        answer: 3,
        explanation: 'Изоляция шумного соседа через квоты конкурентности на тенанта и честное планирование очередей не даёт одному клиенту занять весь пул воркеров.'
      },
      {
        q: '6. После 3-часового простоя планировщика для каждой ежеминутной cron-задачи накопилось по 180 пропущенных запусков. Как не уронить сервисы после восстановления?',
        options: [
          'Использовать настраиваемую Misfire Policy (например, COLLAPSE_TO_ONE для синхронизаций, SKIP для health-проверок и троттлинг для биллинга)',
          'Запустить все 180 копий параллельно',
          'Удалить все задачи из БД вручную',
          'Увеличить число шардов в 10 раз'
        ],
        answer: 0,
        explanation: 'Явная Misfire Policy определяет поведение после простоя и защищает downstream от лавины запоздалых запусков (catch-up storm).'
      }
    ];

    const quizContainer = rootEl.querySelector('#schedQuizContainer');
    const quizResetBtn = rootEl.querySelector('#schedQuizReset');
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
