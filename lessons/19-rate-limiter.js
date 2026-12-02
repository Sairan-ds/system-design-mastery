window.SD_LESSONS['19-rate-limiter'] = {
  lead: 'Rate Limiter защищает квоты и деньги от конкретных клиентов, но на миллионах RPS сам легко превращается в единую точку отказа, источник лишних сетевых RTT и причину шторма повторных запросов.',
  html: `
    <section class="lesson-section">
      <h2 id="rl-algorithms">5 алгоритмов Rate Limiting: память, точность и всплески</h2>
      <p>Выбор алгоритма ограничения частоты запросов определяет три вещи: сколько байтов в памяти съест один ключ (IP, <code>user_id</code>, <code>api_key</code>), разрешает ли система короткие легитимные всплески (burst) и можно ли обойти лимит на границе временного окна.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Алгоритм</th>
              <th>Память на 1 ключ</th>
              <th>Точность и всплески</th>
              <th>Как устроен в Redis / памяти</th>
              <th>Где применять</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Token Bucket</strong></td>
              <td class="mono">~16–32 байта (tokens, last_ts)</td>
              <td>Пропускает контролируемый всплеск до размера ведра <code>B</code>, средняя скорость ограничена <code>R</code>.</td>
              <td>2 поля в Hash/String + атомарный Lua-скрипт пересчёта <code>tokens</code> по времени (или GCRA — 1 число <code>TAT</code>).</td>
              <td>По умолчанию для публичных API (Stripe, AWS API Gateway, Envoy).</td>
            </tr>
            <tr>
              <td><strong>Leaky Bucket</strong></td>
              <td class="mono">~16 байт (уровень) или O(Q) для FIFO-очереди</td>
              <td>Сглаживает поток до строго постоянной скорости <code>R</code>; при переполнении буфера отбрасывает запросы.</td>
              <td>Либо счётчик «уровня воды» (математически близок к Token Bucket / GCRA), либо реальная FIFO-очередь.</td>
              <td>Защита медленного стороннего API с жёстким лимитом RPS, шейпинг сетевого трафика.</td>
            </tr>
            <tr>
              <td><strong>Fixed Window Counter</strong></td>
              <td class="mono">~8–16 байт (1 счётчик)</td>
              <td><strong>Дыра на границе окна:</strong> при лимите 100/мин клиент шлёт 100 запросов в 00:59 и 100 в 01:01 — за 2 секунды проходит 200 (×2).</td>
              <td><code>INCR key:minute</code> + <code>EXPIRE</code>. Минимум CPU и памяти.</td>
              <td>Внутренние грубые квоты (суточные лимиты, биллинг-счётчики), где 2× на границе не страшно.</td>
            </tr>
            <tr>
              <td><strong>Sliding Window Log</strong></td>
              <td class="mono">O(limit) · до сотен КБ</td>
              <td>Абсолютно точен на любом скользящем интервале.</td>
              <td>Redis Sorted Set (<code>ZREMRANGEBYSCORE</code> + <code>ZCARD</code> + <code>ZADD</code>).</td>
              <td>Только малые лимиты (например, 5 SMS в час на номер), иначе убьёт RAM.</td>
            </tr>
            <tr>
              <td><strong>Sliding Window Counter</strong></td>
              <td class="mono">~32 байта (2 счётчика: текущее и прошлое окно)</td>
              <td>Погрешность &lt; 0.01–1% (Cloudflare измерил 0.003% на 400M запросов); убирает 2×-пик на границе.</td>
              <td>Взвешенная сумма: <code>prev * (1 - elapsed/W) + curr</code>.</td>
              <td>Крупные API и DDoS-защита (Cloudflare), когда нужна точность без памяти Log.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-tip">
        <div class="callout-title">GCRA (Generic Cell Rate Algorithm) — Token Bucket за 8 байт</div>
        <p>Вместо хранения двух полей (остаток токенов + время последнего обновления) продакшен-библиотеки (например, <code>redis_rate</code> в Go и лимитеры Stripe) хранят одно число — <code>TAT</code> (Theoretical Arrival Time). Это экономит память вдвое и сводит проверку к одному сравнению меток времени.</p>
      </div>

      <div class="widget-card" id="rlSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный симулятор алгоритмов Rate Limiter</div>
            <div class="widget-subtitle">Проверьте всплеск на границе окна и поведение 5 алгоритмов вживую</div>
          </div>
          <span class="badge badge-accent" id="rlAlgoBadge">Token Bucket</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" id="rlAlgoTabs">
            <button type="button" class="tab-btn active" data-algo="token">Token Bucket</button>
            <button type="button" class="tab-btn" data-algo="leaky">Leaky Bucket</button>
            <button type="button" class="tab-btn" data-algo="fixed">Fixed Window</button>
            <button type="button" class="tab-btn" data-algo="sliding-counter">Sliding Counter</button>
            <button type="button" class="tab-btn" data-algo="sliding-log">Sliding Log</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="rlLimit">Лимит запросов на окно (10 с)</label>
                <span class="calc-field-val" id="rlLimitVal"></span>
              </div>
              <input type="range" id="rlLimit" min="4" max="20" step="2" value="10" />
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="rlBurst">Вместимость burst / буфера</label>
                <span class="calc-field-val" id="rlBurstVal"></span>
              </div>
              <input type="range" id="rlBurst" min="2" max="20" step="1" value="10" />
            </div>
          </div>

          <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px;">
            <button type="button" class="btn btn-sm btn-primary" id="rlSendOne">+1 запрос</button>
            <button type="button" class="btn btn-sm btn-secondary" id="rlSendBurst">Всплеск +6</button>
            <button type="button" class="btn btn-sm btn-secondary" id="rlTick">Шаг времени +1 с</button>
            <button type="button" class="btn btn-sm btn-secondary" id="rlBoundaryDemo">Тест «Граничный всплеск»</button>
            <button type="button" class="btn btn-sm btn-secondary" id="rlReset">Сброс</button>
          </div>

          <div class="calc-metrics" id="rlSimMetrics"></div>
          <div id="rlTimelineBox" style="padding: 14px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--border); margin-bottom: 14px;"></div>
          <div class="calc-verdict" id="rlSimVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="rl-placement">Где размещать лимитер и как убрать лишние RTT</h2>
      <p>У лимитера есть три этажа размещения, и в крупных системах они работают одновременно — у каждого своя задача:</p>
      <ul>
        <li><strong>Edge / CDN / L4 (Cloudflare, AWS WAF):</strong> отсекает объёмные DDoS-атаки по IP/ASN и TLS-отпечатку за миллисекунды, пока пакет не долетел до вашего дата-центра. Не знает про бизнес-тариф клиента и содержимое тела запроса.</li>
        <li><strong>API Gateway / L7 Proxy (Envoy, Kong, Nginx):</strong> основное место для продуктовых квот по <code>api_key</code>, <code>user_id</code> и маршруту (например, 100 RPS на <code>GET /orders</code>, 10 RPS на <code>POST /checkout</code>). Запросы отбрасываются до десериализации и походов в БД приложения.</li>
        <li><strong>Уровень приложения (Application Middleware):</strong> нужен для сложных правил по стоимости запроса (GraphQL query complexity, число токенов LLM, вес батча) и для защиты конкретных операций внутри бизнес-логики.</li>
      </ul>

      <div class="widget-card" id="rlArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Распределённый Rate Limiter на 1 000 000 RPS (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому слою, чтобы увидеть задержки, риски и защиту</div>
          </div>
          <span class="badge badge-emerald">Цель: +0.3–2 мс к p99</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 265" role="img" aria-label="Архитектура распределённого Rate Limiter">
              <defs>
                <marker id="arrow-19" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="72" x2="152" y2="72" marker-end="url(#arrow-19)" />
                <line class="svg-arrow" x1="274" y1="72" x2="316" y2="72" marker-end="url(#arrow-19)" />
                <line class="svg-arrow" x1="472" y1="72" x2="520" y2="72" marker-end="url(#arrow-19)" />
                <line class="svg-arrow" x1="654" y1="72" x2="696" y2="72" marker-end="url(#arrow-19)" />
                <path class="svg-arrow" d="M 394 110 L 394 162" marker-end="url(#arrow-19)" />
                <path class="svg-arrow" d="M 588 110 L 588 162" marker-end="url(#arrow-19)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="36" width="102" height="72" rx="10" />
                <text class="node-label" x="61" y="66" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="61" y="86" text-anchor="middle">Backoff + Jitter</text>
              </g>

              <g class="svg-node" data-node="edge" tabindex="0">
                <rect x="154" y="36" width="120" height="72" rx="10" />
                <text class="node-label" x="214" y="66" text-anchor="middle">Edge / WAF</text>
                <text class="node-sub" x="214" y="86" text-anchor="middle">IP / L4 Flood</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="318" y="36" width="154" height="72" rx="10" />
                <text class="node-label" x="395" y="66" text-anchor="middle">L7 Gateway (Envoy)</text>
                <text class="node-sub" x="395" y="86" text-anchor="middle">Local Quota + Rules</text>
              </g>

              <g class="svg-node" data-node="redis" tabindex="0">
                <rect x="318" y="164" width="154" height="72" rx="10" />
                <text class="node-label" x="395" y="194" text-anchor="middle">Redis Cluster</text>
                <text class="node-sub" x="395" y="214" text-anchor="middle">Lua / GCRA Atomic</text>
              </g>

              <g class="svg-node" data-node="app" tabindex="0">
                <rect x="522" y="36" width="132" height="72" rx="10" />
                <text class="node-label" x="588" y="66" text-anchor="middle">App Service</text>
                <text class="node-sub" x="588" y="86" text-anchor="middle">Concurrency Limit</text>
              </g>

              <g class="svg-node" data-node="config" tabindex="0">
                <rect x="522" y="164" width="132" height="72" rx="10" />
                <text class="node-label" x="588" y="194" text-anchor="middle">Rules Store</text>
                <text class="node-sub" x="588" y="214" text-anchor="middle">etcd / Push Watch</text>
              </g>

              <g class="svg-node" data-node="backend" tabindex="0">
                <rect x="698" y="36" width="130" height="72" rx="10" />
                <text class="node-label" x="763" y="66" text-anchor="middle">Primary DB</text>
                <text class="node-sub" x="763" y="86" text-anchor="middle">Защищённый ресурс</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="rlInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="rl-redis-atomicity">Атомарность в Redis, локальные квоты и мультирегион</h2>
      <p>Наивная реализация лимитера поверх Redis делает два сетевых вызова: <code>GET key</code> → проверка в приложении → <code>SET/INCR key</code>. Под конкуренцией 50 инстансов шлюза одновременно прочитают значение 99 при лимите 100 и пропустят 149 запросов (race condition). Решение — исполнять чтение, расчёт токенов и запись <strong>внутри одного Lua-скрипта</strong> (Redis исполняет Lua атомарно в одном потоке без переключения контекста) или через модуль <code>redis-cell</code> (команда <code>CL.THROTTLE</code> на базе GCRA).</p>

      <pre><code>-- Атомарный Token Bucket в Redis (Lua)
-- KEYS[1] = "rl:" .. client_id, ARGV = {rate_per_sec, burst, now_ms, cost}
local rate, burst, now, cost = tonumber(ARGV[1]), tonumber(ARGV[2]), tonumber(ARGV[3]), tonumber(ARGV[4])
local data = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(data[1]) or burst
local last_ts = tonumber(data[2]) or now

local delta = math.max(0, now - last_ts) / 1000.0
tokens = math.min(burst, tokens + delta * rate)

local allowed = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
end

local ttl_sec = math.ceil((burst / rate) * 2)
redis.call('HMSET', KEYS[1], 'tokens', tokens, 'ts', now)
redis.call('EXPIRE', KEYS[1], ttl_sec)
return {allowed, math.floor(tokens)}</code></pre>

      <h3>Как не ходить в Redis на каждый из 1 000 000 RPS</h3>
      <p>Один шард Redis выдерживает ~80–120k Lua-вызовов в секунду. На 1M RPS и тем более при одном «горячем» корпоративном клиенте с лимитом 200k RPS один ключ в Redis упрётся в потолок одного ядра CPU. Чтобы убрать этот потолок и сэкономить RTT:</p>
      <ul>
        <li><strong>Локальные квоты (Quota Leasing / Batching):</strong> инстанс Envoy/Gateway забирает из Redis не по 1 токену, а пачку (например, 100 токенов или 50 мс квоты) и раздаёт их из своей памяти без сети. Запросов в Redis становится в 20–100 раз меньше. Цена — небольшая неточность (если 50 шлюзов взяли по 10 токенов, на коротком отрезке квота может просесть или чуть перерасходоваться).</li>
        <li><strong>Асинхронная синхронизация (Eventual Sync):</strong> шлюзы ведут локальные счётчики в RAM, раз в 100–500 мс сбрасывают дельты в Redis через <code>INCRBY</code> и забирают глобальную сумму. Отлично подходит для мягких квот (например, защита от скрапинга), но не годится для строгих финансовых лимитов (5 попыток ввода PIN-кода).</li>
        <li><strong>Мультирегиональность:</strong> синхронизировать каждый запрос между Европой и США через 100 мс RTT невозможно. Обычно либо делят лимит по регионам (в каждом регионе свой Redis с долей квоты + фоновое перераспределение), либо привязывают клиента к домашнему региону по GeoDNS/Anycast.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="rl-vs-shedding">Rate Limiting против Load Shedding и протокол 429</h2>
      <p>На интервью уровня Senior эти два механизма часто путают, хотя они решают разные задачи:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Критерий</th>
              <th>Rate Limiting (квотирование)</th>
              <th>Load Shedding (сброс перегрузки)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>От чего защищает</strong></td>
              <td>От одного агрессивного клиента, превышения тарифного плана, перебора паролей и скрапинга.</td>
              <td>От падения всего сервера под суммарной нагрузкой легитимных пользователей или при замедлении БД.</td>
            </tr>
            <tr>
              <td><strong>На что смотрит</strong></td>
              <td>Статическое правило: «клиент X может делать ≤ 100 RPS».</td>
              <td>Текущее состояние сервиса: число одновременных запросов (in-flight concurrency), длина очереди, рост p99 задержки (Little’s Law, Vegas/AIMD).</td>
            </tr>
            <tr>
              <td><strong>HTTP-код ответа</strong></td>
              <td><code>429 Too Many Requests</code></td>
              <td><code>503 Service Unavailable</code> (или деградация второстепенных блоков).</td>
            </tr>
            <tr>
              <td><strong>Приоритезация</strong></td>
              <td>По клиенту / тарифу / эндпоинту.</td>
              <td>По критичности трафика: сначала сбрасывают Tier-2 (аналитика, рекомендации), последними — Tier-0 (оплата, логин).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Контракт HTTP 429 и клиентский Backoff с Jitter</h3>
      <p>Если просто вернуть пустой <code>429</code>, десятки тысяч мобильных клиентов немедленно сделают повторный запрос через 100 мс, превратив перегрузку в самоподдерживающийся <strong>Retry Storm</strong>. Правильный ответ лимитера включает стандартные заголовки (черновик IETF RateLimit Headers и RFC 6585):</p>
      <pre><code>HTTP/1.1 429 Too Many Requests
Retry-After: 4
RateLimit-Limit: 100
RateLimit-Remaining: 0
RateLimit-Reset: 4</code></pre>
      <p>На стороне клиента повторная попытка должна использовать <strong>Exponential Backoff + Full Jitter</strong> (<code>sleep = random(0, min(cap, base * 2^attempt))</code>) и жёсткий лимит попыток (retry budget — не более 10% от общего трафика). Без случайного разброса (jitter) все клиенты проснутся в одну и ту же секунду и снова положат сервис.</p>
    </section>

    <section class="lesson-section">
      <h2 id="levels-rl">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Спроектируйте систему ограничения нагрузки для публичного платёжного API (как Stripe) на 500 000 RPS в двух регионах с разными тарифными планами и защитой от всплесков»</strong>.</p>

      <div class="widget-card" id="rlLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Переключайте уровни для сравнения архитектурных решений</div>
          </div>
          <span class="badge badge-violet">Кейс: Rate Limiter уровня Stripe</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> в приложении ставят middleware, который делает <code>INCR</code> в одном сервере Redis по ключу <code>user_id:second</code>. Если больше 100 — возвращают 429.</p>
            <p><strong>Что упущено:</strong> Fixed Window даёт ×2 на границе секунды; один Redis — SPOF и не вытянет 500k RPS; гонка <code>INCR</code> + <code>EXPIRE</code> оставляет вечные ключи при сбое; нет разделения чтения и тяжёлых платежей.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> базовое понимание без учёта масштаба, атомарности и отказоустойчивости.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> лимитер вынесен на API Gateway (Envoy), использует Token Bucket через атомарный Lua-скрипт в Redis Cluster. Правила кэшируются на шлюзах. Возвращаются <code>429</code> и <code>Retry-After</code>. При падении Redis включается стратегия fail-open с локальным аварийным лимитом.</p>
            <p><strong>Сильные стороны:</strong> снята гонка в Redis, продумано горизонтальное шардирование ключей и поведение при отказе кэша.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Но не разобраны горячий корпоративный ключ, отличие rate limiting от concurrency limiting и мультирегион.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Четыре независимых лимитера (как в Stripe).</strong> Отдельно ограничиваются: (а) Request Rate Limiter (Token Bucket / GCRA по <code>merchant_id</code>), (б) Concurrent Requests Limiter (сколько тяжёлых <code>POST /charges</code> в работе прямо сейчас — спасает воркеры при медленном банке), (в) Fleet Usage Load Shedder (резервирует 10–20% ёмкости под критические платежи, сбрасывая аналитику и вебхуки при нагрузке) и (г) Worker Utilization Shedder на самих бэкендах.</p>
            <p><strong>2. Убирает горячий ключ и лишний RTT.</strong> Для крупных мерчантов (50k+ RPS) шлюзы берут локальные квоты пачками из Redis Cluster, сокращая число обращений в Redis на порядок. Ключ шардируется на регион с фоновой ребалансировкой квот между двумя регионами.</p>
            <p><strong>3. Управляет режимами отказа дифференцированно.</strong> Для обычного API при недоступности Redis срабатывает <strong>fail-open</strong> + локальный запасной лимит на шлюзе (чтобы не остановить платежи). Для эндпоинтов безопасности (логин, проверка CVV, выпуск ключей) — строгий <strong>fail-closed</strong> или жёсткий локальный потолок.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Чётко разделены продуктовые квоты, конкурентность, защита железа и экономика отказов.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-rl">5 продакшен-ловушек Rate Limiter</h2>
      <div class="accordion-list" id="rlTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Упавший Redis роняет весь продакшен (Fail-Closed по ошибке)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> таймаут на Redis стоит 2 секунды, а при ошибке шлюз возвращает 500/429. Во время перезапуска шарда Redis все потоки шлюза зависают на 2 секунды, и падает весь API.</p>
            <p><strong>Защита:</strong> жёсткий таймаут на вызов лимитера (5–15 мс), circuit breaker и осознанный выбор политики: <strong>fail-open</strong> + локальный in-memory лимит на инстанс для бизнес-трафика, <strong>fail-closed</strong> только для защиты от брутфорса и дорогих операций.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Лимит по IP блокирует целую корпоративную сеть или мобильного оператора</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> тысячи пользователей мобильного оператора (CGNAT) или офиса сидят за одним публичным IPv4. Строгий лимит 20 RPS на IP отрезает всех клиентов сразу.</p>
            <p><strong>Защита:</strong> для авторизованного трафика лимитируйте по <code>user_id</code> / <code>api_key</code> / <code>tenant_id</code>; по IP ставьте только высокий защитный потолок на Edge + отдельные правила для анонимных ручек.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Дешёвый» и «дорогой» эндпоинты делят одну квоту</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> лимит 500 RPS одинаково считает <code>GET /health</code> (0.5 мс) и <code>POST /reports/export</code> (4 секунды CPU и полный скан таблицы). Клиент в рамках лимита легко кладёт базу десятью экспортами в секунду.</p>
            <p><strong>Защита:</strong> используйте взвешенные токены (cost-based token bucket: чтение = 1 токен, экспорт = 50 токенов) и отдельный <strong>Concurrency Limiter</strong> на тяжёлые операции.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Операция INCR + EXPIRE без Lua оставляет «бессмертные» ключи</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> клиент сделал <code>INCR</code>, и соединение оборвалось до <code>EXPIRE</code>. Ключ остался в Redis без TTL навсегда — через месяц пользователь оказывается забанен навсегда, а память Redis течёт.</p>
            <p><strong>Защита:</strong> всегда ставить счётчик и TTL атомарно в одном Lua-скрипте (или <code>SET ... EX ... NX</code> + <code>INCR</code> внутри скрипта).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Синхронный Retry Storm после короткого окна 429</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> все клиенты получили <code>Retry-After: 5</code> и ровно через 5.0 секунд снова ударили волной в API. Сервис переходит в режим пилообразной перегрузки и не может восстановиться.</p>
            <p><strong>Защита:</strong> добавляйте небольшой случайный разброс прямо в заголовок <code>Retry-After</code> на сервере и закладывайте full jitter в официальные SDK.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-rl">Проверка решений: 6 сценариев по Rate Limiting</h2>
      <div class="widget-card" id="rlQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Rate Limiting и Load Shedding</div>
            <div class="widget-subtitle">6 вопросов с разбором продакшен-последствий</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="rlQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="rlQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-rl">Практика и первоисточники</h2>
      <p>Откройте панель заметок (<kbd>N</kbd>) и за 15 минут разберите защиту вашего главного API:</p>
      <ol>
        <li>Какие 3 разных лимитера нужны вашему сервису (по RPS, по числу одновременных запросов, по стоимости/весу запроса)?</li>
        <li>Что случится при 30-секундной недоступности Redis лимитера: fail-open или fail-closed, и отличается ли это для разных эндпоинтов?</li>
        <li>Посчитайте память Redis для 20 млн активных ключей для Token Bucket (GCRA) против Sliding Window Log (при лимите 100/мин).</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Stripe Engineering — «Scaling your API with rate limiters»</strong> — классический разбор 4 типов лимитеров (Request Rate, Concurrent, Fleet Load Shedder, Worker Utilization).</li>
        <li><strong>Cloudflare Blog — «How we built rate limiting capable of scaling to millions of domains»</strong> — практика Sliding Window Counter и погрешность 0.003% в продакшене.</li>
        <li><strong>AWS Architecture Blog — «Timeouts, retries, and backoff with jitter»</strong> — математика Full Jitter против Retry Storm.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive 5-Algorithm Rate Limiter Simulator */
    const WINDOW_SEC = 10;
    const simState = {
      algo: 'token',
      limit: 10,
      burst: 10,
      now: 0, // seconds
      tokens: 10,
      lastTs: 0,
      leakyWater: 0,
      fixedCounts: {},
      log: [], // timestamps of accepted requests
      events: [], // { t, ok, note }
      allowed: 0,
      rejected: 0
    };

    const algoNames = {
      token: 'Token Bucket',
      leaky: 'Leaky Bucket',
      fixed: 'Fixed Window',
      'sliding-counter': 'Sliding Window Counter',
      'sliding-log': 'Sliding Window Log'
    };

    const rlEls = {
      badge: rootEl.querySelector('#rlAlgoBadge'),
      limit: rootEl.querySelector('#rlLimit'),
      burst: rootEl.querySelector('#rlBurst'),
      limitVal: rootEl.querySelector('#rlLimitVal'),
      burstVal: rootEl.querySelector('#rlBurstVal'),
      metrics: rootEl.querySelector('#rlSimMetrics'),
      timeline: rootEl.querySelector('#rlTimelineBox'),
      verdict: rootEl.querySelector('#rlSimVerdict')
    };

    function resetSim() {
      simState.now = 0;
      simState.tokens = simState.burst;
      simState.lastTs = 0;
      simState.leakyWater = 0;
      simState.fixedCounts = {};
      simState.log = [];
      simState.events = [];
      simState.allowed = 0;
      simState.rejected = 0;
      renderSim();
    }

    function advanceTime(dt) {
      simState.now = Number((simState.now + dt).toFixed(1));
      const rate = simState.limit / WINDOW_SEC;
      // Refill token bucket
      simState.tokens = Math.min(simState.burst, simState.tokens + dt * rate);
      // Drain leaky bucket
      simState.leakyWater = Math.max(0, simState.leakyWater - dt * rate);
      simState.lastTs = simState.now;
      // Prune sliding log
      simState.log = simState.log.filter((ts) => ts > simState.now - WINDOW_SEC);
    }

    function processRequest() {
      const t = simState.now;
      let ok = false;
      const winIdx = Math.floor(t / WINDOW_SEC);
      const elapsedInWin = t - winIdx * WINDOW_SEC;

      if (simState.algo === 'token') {
        if (simState.tokens >= 1) {
          simState.tokens -= 1;
          ok = true;
        }
      } else if (simState.algo === 'leaky') {
        if (simState.leakyWater + 1 <= simState.burst) {
          simState.leakyWater += 1;
          ok = true;
        }
      } else if (simState.algo === 'fixed') {
        const cur = simState.fixedCounts[winIdx] || 0;
        if (cur < simState.limit) {
          simState.fixedCounts[winIdx] = cur + 1;
          ok = true;
        }
      } else if (simState.algo === 'sliding-counter') {
        const cur = simState.fixedCounts[winIdx] || 0;
        const prev = simState.fixedCounts[winIdx - 1] || 0;
        const weight = 1 - elapsedInWin / WINDOW_SEC;
        const est = prev * weight + cur;
        if (est + 1 <= simState.limit + 1e-9) {
          simState.fixedCounts[winIdx] = cur + 1;
          ok = true;
        }
      } else if (simState.algo === 'sliding-log') {
        simState.log = simState.log.filter((ts) => ts > t - WINDOW_SEC);
        if (simState.log.length < simState.limit) {
          simState.log.push(t);
          ok = true;
        }
      }

      if (ok) simState.allowed += 1;
      else simState.rejected += 1;
      simState.events.push({ t, ok });
      if (simState.events.length > 48) simState.events.shift();
    }

    function renderSim() {
      if (!rlEls.metrics) return;
      rlEls.badge.textContent = algoNames[simState.algo];
      rlEls.limitVal.textContent = `${simState.limit} req / ${WINDOW_SEC}с (${(simState.limit / WINDOW_SEC).toFixed(1)} RPS)`;
      rlEls.burstVal.textContent = `${simState.burst} req`;

      const winIdx = Math.floor(simState.now / WINDOW_SEC);
      const elapsedInWin = simState.now - winIdx * WINDOW_SEC;
      let stateLabel = '';
      let stateVal = '';
      let memHint = '';

      if (simState.algo === 'token') {
        stateLabel = 'Остаток токенов в ведре';
        stateVal = `${simState.tokens.toFixed(1)} / ${simState.burst}`;
        memHint = '~16 байт / ключ (GCRA: 8 байт)';
      } else if (simState.algo === 'leaky') {
        stateLabel = 'Заполнение буфера';
        stateVal = `${simState.leakyWater.toFixed(1)} / ${simState.burst}`;
        memHint = '~16 байт / ключ (или очередь)';
      } else if (simState.algo === 'fixed') {
        stateLabel = `Окно #${winIdx} (${winIdx * WINDOW_SEC}–${(winIdx + 1) * WINDOW_SEC}с)`;
        stateVal = `${simState.fixedCounts[winIdx] || 0} / ${simState.limit}`;
        memHint = '~8–16 байт / ключ';
      } else if (simState.algo === 'sliding-counter') {
        const cur = simState.fixedCounts[winIdx] || 0;
        const prev = simState.fixedCounts[winIdx - 1] || 0;
        const est = prev * (1 - elapsedInWin / WINDOW_SEC) + cur;
        stateLabel = 'Взвешенный счётчик';
        stateVal = `${est.toFixed(1)} / ${simState.limit}`;
        memHint = '~32 байта / ключ (2 окна)';
      } else {
        const cnt = simState.log.filter((ts) => ts > simState.now - WINDOW_SEC).length;
        stateLabel = 'Меток в скользящем логе';
        stateVal = `${cnt} / ${simState.limit}`;
        memHint = `~${cnt * 16 + 64} байт (растёт O(limit))`;
      }

      // Compute accepted in last 10s actual window
      const acceptedLast10s = simState.events.filter((e) => e.ok && e.t > simState.now - WINDOW_SEC).length;

      rlEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Текущее время</div>
          <div class="metric-value">t = ${simState.now.toFixed(1)} с</div>
          <div class="metric-hint">окно ${WINDOW_SEC} с · шаг +1 с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">${stateLabel}</div>
          <div class="metric-value">${stateVal}</div>
          <div class="metric-hint">${memHint}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">200 OK / 429 Rejected</div>
          <div class="metric-value" style="font-size: 17px;"><span style="color: var(--emerald);">${simState.allowed}</span> / <span style="color: var(--rose);">${simState.rejected}</span></div>
          <div class="metric-hint">принято за последние 10с: ${acceptedLast10s}</div>
        </div>
      `;

      // Render visual pills of recent requests
      if (simState.events.length === 0) {
        rlEls.timeline.innerHTML = `<div style="font-size: 13px; color: var(--text-muted);">Нажмите «+1 запрос», «Всплеск +6» или «Тест „Граничный всплеск“», чтобы увидеть, какие запросы прошли (200), а какие получили 429.</div>`;
      } else {
        const pills = simState.events
          .map(
            (ev) => `<span style="display:inline-flex;align-items:center;padding:3px 7px;border-radius:5px;font-family:var(--font-mono);font-size:11px;font-weight:600;border:1px solid ${ev.ok ? 'var(--emerald-border)' : 'var(--rose-border)'};background:${ev.ok ? 'var(--emerald-soft)' : 'var(--rose-soft)'};color:${ev.ok ? 'var(--emerald)' : 'var(--rose)'};">t=${ev.t}s ${ev.ok ? '200' : '429'}</span>`
          )
          .join(' ');
        rlEls.timeline.innerHTML = `<div style="font-size:11.5px;color:var(--text-muted);margin-bottom:8px;font-family:var(--font-mono);">ЛОГ ПОСЛЕДНИХ ЗАПРОСОВ (200 OK vs 429 TOO MANY REQUESTS)</div><div style="display:flex;flex-wrap:wrap;gap:5px;">${pills}</div>`;
      }

      let verdict = '';
      if (acceptedLast10s > simState.limit) {
        verdict = `<strong>Обнаружен граничный пробой!</strong> За скользящие 10 секунд прошло <strong>${acceptedLast10s}</strong> запросов при лимите ${simState.limit}. Fixed Window сбрасывает счётчик ровно на границе t=10с, позволяя пропустить до 2× лимита за пару секунд.`;
      } else if (simState.algo === 'token') {
        verdict = `<strong>Token Bucket:</strong> допускает мгновенный burst до ${simState.burst} запросов, затем пополняется со скоростью ${(simState.limit / WINDOW_SEC).toFixed(1)} req/с. Стандарт для публичных API.`;
      } else if (simState.algo === 'leaky') {
        verdict = `<strong>Leaky Bucket:</strong> ограничивает темп выхода строго на уровне ${(simState.limit / WINDOW_SEC).toFixed(1)} req/с; всё, что не помещается в буфер (${simState.burst}), отбрасывается с 429.`;
      } else if (simState.algo === 'fixed') {
        verdict = `<strong>Fixed Window:</strong> самый дешёвый алгоритм (1 счётчик), но попробуйте нажать «Тест „Граничный всплеск“», чтобы увидеть пропуск 2× на стыке окон t=9с и t=10с.`;
      } else if (simState.algo === 'sliding-counter') {
        verdict = `<strong>Sliding Window Counter:</strong> взвешивает прошлое и текущее окно за O(1) памяти и перекрывает 2×-дыру на границе t=10с.`;
      } else {
        verdict = `<strong>Sliding Window Log:</strong> абсолютная точность на любом 10-секундном отрезке, но хранит каждую метку времени — на 100k RPS съест гигабайты RAM.`;
      }
      rlEls.verdict.innerHTML = verdict;
    }

    rootEl.querySelectorAll('#rlAlgoTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        rootEl.querySelectorAll('#rlAlgoTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        simState.algo = btn.dataset.algo;
        resetSim();
      });
    });

    if (rlEls.limit) {
      rlEls.limit.addEventListener('input', () => {
        simState.limit = Number(rlEls.limit.value);
        resetSim();
      });
    }
    if (rlEls.burst) {
      rlEls.burst.addEventListener('input', () => {
        simState.burst = Number(rlEls.burst.value);
        resetSim();
      });
    }

    rootEl.querySelector('#rlSendOne')?.addEventListener('click', () => {
      processRequest();
      renderSim();
    });
    rootEl.querySelector('#rlSendBurst')?.addEventListener('click', () => {
      for (let i = 0; i < 6; i++) processRequest();
      renderSim();
    });
    rootEl.querySelector('#rlTick')?.addEventListener('click', () => {
      advanceTime(1);
      renderSim();
    });
    rootEl.querySelector('#rlBoundaryDemo')?.addEventListener('click', () => {
      resetSim();
      advanceTime(9); // t = 9s (end of window 0)
      for (let i = 0; i < simState.limit; i++) processRequest();
      advanceTime(1); // t = 10s (start of window 1)
      for (let i = 0; i < simState.limit; i++) processRequest();
      renderSim();
    });
    rootEl.querySelector('#rlReset')?.addEventListener('click', resetSim);
    resetSim();

    /* 2. Architecture SVG Inspector */
    const rlNodes = {
      client: {
        title: 'Клиент / Официальный SDK',
        latency: 'Пауза по Retry-After + Full Jitter',
        role: 'Обрабатывает HTTP 429 корректно, распределяя повторные попытки во времени.',
        failure: 'Цикл while(status == 429) без паузы и jitter устраивает собственный DDoS на шлюз.',
        mitigation: 'Exponential backoff с full jitter, общий retry budget ≤ 10% трафика и уважение Retry-After.'
      },
      edge: {
        title: 'Edge / CDN / L4-L7 WAF',
        latency: 'p50: < 1 мс на PoP-узле',
        role: 'Отбивает L3/L4 флуд, ботов и примитивный скрапинг по IP/ASN до попадания в облачный дата-центр.',
        failure: 'Жёсткие лимиты по IPv4 отсекают целые офисы и мобильных операторов за CGNAT.',
        mitigation: 'Высокие пороги на IP, TLS/JA3-фингерпринтинг, челленджи вместо глухого бана для сомнительного трафика.'
      },
      gateway: {
        title: 'API Gateway / Envoy Proxy',
        latency: 'p50: 0.3–1.5 мс (с локальной квотой ~0.1 мс)',
        role: 'Применяет продуктовые правила по api_key/tenant_id, берёт локальные батчи квот из Redis и проставляет заголовки 429.',
        failure: 'При зависании Redis Cluster шлюз копит открытые соединения и падает по памяти или таймаутам.',
        mitigation: 'Таймаут на Redis 5–10 мс, локальный fallback-лимит в памяти, circuit breaker и fail-open для бизнес-ручек.'
      },
      redis: {
        title: 'Redis Cluster (Lua / GCRA)',
        latency: 'p50: 0.4–1 мс · p99: 3–6 мс в одном AZ',
        role: 'Хранит глобальное состояние счётчиков и выполняет проверку/списание атомарно в одном Lua-скрипте.',
        failure: 'Один корпоративный клиент на 150k RPS попадает в один слот Redis и упирается в 100% одного ядра CPU.',
        mitigation: 'Локальные квоты (quota leasing) на шлюзах либо шардирование горячего ключа на K бакетов с делением лимита на K.'
      },
      app: {
        title: 'App Service (Concurrency Limiter & Load Shedding)',
        latency: 'Локально в памяти процесса: < 0.05 мс',
        role: 'Ограничивает число одновременно исполняемых запросов (in-flight) и сбрасывает низкоприоритетный трафик при росте задержек.',
        failure: 'Даже при соблюдении RPS-лимита замедление БД с 10 мс до 500 мс увеличивает число активных потоков в 50 раз (закон Литтла) и роняет сервис.',
        mitigation: 'Адаптивный Concurrency Limit (AIMD / Vegas, Netflix concurrency-limits) и приоритетный load shedding по Tier-0/1/2.'
      },
      config: {
        title: 'Rules Store (etcd / Control Plane)',
        latency: 'Чтение из локального кэша шлюза: 0 мс',
        role: 'Раздаёт тарифные лимиты и экстренные блокировки на флот шлюзов по watch/push без перезапуска.',
        failure: 'Опечатка в конфиге (например, лимит 0 вместо 1000) за секунду отключает весь публичный API.',
        mitigation: 'Валидация схем правил, режим shadow/dry-run (логировать, но не блокировать), поэтапная раскатка (canary).'
      },
      backend: {
        title: 'Защищаемая БД / Внешний PSP',
        latency: 'Предсказуемый p99 благодаря защите на входе',
        role: 'Получает только тот поток запросов, который способен переварить без деградации.',
        failure: 'Прямой трафик в обход шлюза (например, от внутренних фоновых воркеров) всё равно может положить базу.',
        mitigation: 'Квотировать внутренние батч-задачи отдельным пулом и отдельными коннектами БД.'
      }
    };

    const rlInspector = rootEl.querySelector('#rlInspector');
    const rlSvgNodes = rootEl.querySelectorAll('#rlArchWidget .svg-node');
    function renderRlNode(key) {
      const info = rlNodes[key];
      if (!info || !rlInspector) return;
      rlSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      rlInspector.innerHTML = `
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
    rlSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderRlNode(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderRlNode(node.dataset.node);
        }
      });
    });
    renderRlNode('client');

    /* 3. Level Tabs */
    const tabsWidget = rootEl.querySelector('#rlLevelTabs');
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
    rootEl.querySelectorAll('#rlTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. API использует Fixed Window Counter с лимитом 1 000 запросов в минуту. Клиент прислал 1 000 запросов в 12:00:58 и ещё 1 000 запросов в 12:01:02. Что произойдёт?',
        options: [
          'Вторая тысяча получит 429',
          'Все 2 000 запросов пройдут за 4 секунды, потому что попали в разные календарные минуты',
          'Алгоритм усреднит их по 500 запросов',
          'Redis автоматически заблокирует ключ'
        ],
        answer: 1,
        explanation: 'Это классическая проблема границы окна (boundary burst) у Fixed Window Counter. Для её устранения применяют Sliding Window Counter или Token Bucket.'
      },
      {
        q: '2. В сервисе 20 млн активных пользователей с лимитом 120 запросов в минуту. Почему Sliding Window Log в Redis — плохая идея для этой задачи?',
        options: [
          'Он неточный на границах окна',
          'Redis не поддерживает Sorted Sets',
          'При полном использовании лимита нужно хранить до 120 меток времени на каждого пользователя — десятки гигабайт RAM ради одних счётчиков',
          'Он не работает за API Gateway'
        ],
        answer: 2,
        explanation: 'Sliding Window Log требует O(limit) памяти на ключ. Sliding Window Counter или Token Bucket (GCRA) обходятся 8–32 байтами на ключ.'
      },
      {
        q: '3. База данных начала отвечать по 800 мс вместо 20 мс. При этом входящий трафик не вырос и целиком укладывается в RPS-лимиты клиентов. Почему обычный Rate Limiter не спас сервис от падения?',
        options: [
          'Потому что Rate Limiter проверяет частоту по клиентам, а не число одновременно висящих запросов (concurrency); при росте задержки в 40 раз пул потоков и коннектов забился',
          'Потому что нужен Leaky Bucket вместо Token Bucket',
          'Потому что не был включён заголовок Retry-After',
          'Потому что Redis работал в однопоточном режиме'
        ],
        answer: 0,
        explanation: 'По закону Литтла (L = λ × W) при росте времени ответа W в 40 раз число активных запросов L растёт в 40 раз при том же λ. От этого защищают Concurrency Limiter и адаптивный Load Shedding.'
      },
      {
        q: '4. Один крупный клиент шлёт 150 000 RPS на шлюз, состоящий из 50 подов Envoy. Прямой вызов Lua-скрипта в Redis на каждый запрос упёрся в CPU одного шарда Redis. Как решить проблему?',
        options: [
          'Перевести лимитер на PostgreSQL',
          'Внедрить локальные квоты (quota leasing): каждый под Envoy забирает из Redis пачки по 100–500 токенов и раздаёт их из памяти',
          'Увеличить таймаут до Redis до 5 секунд',
          'Отключить лимиты для крупных клиентов'
        ],
        answer: 1,
        explanation: 'Батчинг квот (quota leasing) снижает нагрузку на Redis в 100 раз и убирает сетевой RTT с горячего пути ценой небольшой допустимой погрешности.'
      },
      {
        q: '5. Кластер Redis, обслуживающий Rate Limiter, стал недоступен на 40 секунд. Какую политику выбрать для: (А) корзины интернет-магазина и (Б) ручки проверки SMS-кода входа?',
        options: [
          'Fail-closed для обеих — безопасность важнее всего',
          'Fail-open для обеих — доступность важнее всего',
          'Для корзины — fail-open + локальный аварийный лимит на шлюзе; для проверки SMS-кода — fail-closed (или строгий локальный лимит)',
          'Переключиться на Fixed Window без Redis'
        ],
        answer: 2,
        explanation: 'Отказ вспомогательного лимитера не должен останавливать выручку (корзина → fail-open + local fallback), но открывать эндпоинт проверки 4-значного SMS-кода без лимита — прямая дыра под брутфорс.'
      },
      {
        q: '6. Зачем в клиентских повторных попытках после HTTP 429 к экспоненциальной паузе добавляют Full Jitter?',
        options: [
          'Чтобы сократить размер HTTP-заголовков',
          'Чтобы синхронно получившие 429 клиенты не проснулись в одну и ту же миллисекунду новой волной (Retry Storm)',
          'Чтобы обойти лимиты API Gateway быстрее',
          'Для совместимости с HTTP/3'
        ],
        answer: 1,
        explanation: 'Без случайного разброса (jitter) клиенты, отбитые во время короткого пика, выстраиваются в синхронные волны и не дают серверу восстановиться.'
      }
    ];

    const quizContainer = rootEl.querySelector('#rlQuizContainer');
    const quizResetBtn = rootEl.querySelector('#rlQuizReset');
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
