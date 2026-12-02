window.SD_LESSONS['22-distributed-logging'] = {
  lead: 'Система логирования и трейсинга должна переваривать терабайты данных в сутки, не замедляя основное приложение, не утекая персональными данными и не разоряя компанию на счёте за хранение.',
  html: `
    <section class="lesson-section">
      <h2 id="log-collection">Агент сбора, буферизация и backpressure на узле</h2>
      <p>Главная ошибка при построении логирования — отправлять логи напрямую из бизнес-процесса по HTTP/TCP в удалённый кластер Elasticsearch. Как только приёмник логов начнёт тормозить или отвалится сеть, потоки приложения заблокируются в ожидании записи лога, и второстепенная телеметрия положит критический платёжный сервис.</p>
      <p>В продакшене логирование строят строго асинхронно, развязывая приложение и сеть через <strong>локальный агент на хосте</strong> (DaemonSet в Kubernetes: <strong>Fluent Bit</strong>, <strong>Vector</strong>, <strong>OpenTelemetry Collector</strong>):</p>
      <ol>
        <li><strong>Приложение</strong> пишет структурированный JSON (или OTLP protobuf) в неблокирующий stdout / локальный ring-buffer или ротируемый файл на диске. При переполнении локального буфера приложение <strong>отбрасывает</strong> низкоприоритетные логи (<code>DEBUG/INFO</code>), но никогда не блокирует обработку пользовательского запроса.</li>
        <li><strong>Агент сбора (Vector / Fluent Bit)</strong> читает файлы с локального диска (отслеживая inode и смещение, как <code>tail -F</code>), обогащает метаданными пода/хоста, маскирует PII, сжимает батчи (<code>zstd</code>/<code>gzip</code>) и шлёт дальше в буферную шину (Kafka / Pulsar).</li>
        <li><strong>Backpressure и дисковый буфер:</strong> если Kafka или хранилище логов перегружены, агент переключается на ограниченный дисковый буфер (например, 2–5 ГБ на узел) и применяет политику <code>drop_newest</code> или <code>drop_debug</code>. Без жёсткой квоты диска (<code>max-size</code>, <code>max-file</code> в Docker/containerd) бесконечный цикл ошибок в коде забьёт <code>/var/log</code> за 10 минут и уронит весь хост.</li>
      </ol>

      <div class="widget-card" id="logArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Конвейер Observability: логи, W3C Trace Context и Tail Sampling</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы разобрать риски, память и меры защиты</div>
          </div>
          <span class="badge badge-accent">Интерактивная схема</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Архитектура распределённого логирования и трейсинга">
              <defs>
                <marker id="arrow-22" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="68" x2="152" y2="68" marker-end="url(#arrow-22)" />
                <line class="svg-arrow" x1="286" y1="68" x2="328" y2="68" marker-end="url(#arrow-22)" />
                <line class="svg-arrow" x1="454" y1="68" x2="498" y2="68" marker-end="url(#arrow-22)" />
                <line class="svg-arrow" x1="654" y1="54" x2="700" y2="38" marker-end="url(#arrow-22)" />
                <line class="svg-arrow" x1="654" y1="84" x2="700" y2="120" marker-end="url(#arrow-22)" />
                <path class="svg-arrow" d="M 219 104 L 219 178" marker-end="url(#arrow-22)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 576 104 L 576 178" marker-end="url(#arrow-22)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="app" tabindex="0">
                <rect x="8" y="32" width="104" height="72" rx="10" />
                <text class="node-label" x="60" y="62" text-anchor="middle">App + OTel</text>
                <text class="node-sub" x="60" y="82" text-anchor="middle">JSON + TraceID</text>
              </g>

              <g class="svg-node" data-node="agent" tabindex="0">
                <rect x="154" y="32" width="132" height="72" rx="10" />
                <text class="node-label" x="220" y="62" text-anchor="middle">Node Agent</text>
                <text class="node-sub" x="220" y="82" text-anchor="middle">Vector / PII Mask</text>
              </g>

              <g class="svg-node" data-node="pii" tabindex="0">
                <rect x="154" y="180" width="132" height="68" rx="10" />
                <text class="node-label" x="220" y="209" text-anchor="middle">Disk Ring Buffer</text>
                <text class="node-sub" x="220" y="228" text-anchor="middle">Backpressure Cap</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="330" y="32" width="124" height="72" rx="10" />
                <text class="node-label" x="392" y="62" text-anchor="middle">Kafka Buffer</text>
                <text class="node-sub" x="392" y="82" text-anchor="middle">Сглаживание пиков</text>
              </g>

              <g class="svg-node" data-node="tailsampler" tabindex="0">
                <rect x="500" y="32" width="154" height="72" rx="10" />
                <text class="node-label" x="577" y="62" text-anchor="middle">Tail Collector Tier</text>
                <text class="node-sub" x="577" y="82" text-anchor="middle">Hash(trace_id) RAM</text>
              </g>

              <g class="svg-node" data-node="router" tabindex="0">
                <rect x="500" y="180" width="154" height="68" rx="10" />
                <text class="node-label" x="577" y="209" text-anchor="middle">Load-Balancing Exp.</text>
                <text class="node-sub" x="577" y="228" text-anchor="middle">Routing по TraceID</text>
              </g>

              <g class="svg-node" data-node="hotstore" tabindex="0">
                <rect x="702" y="6" width="130" height="66" rx="10" />
                <text class="node-label" x="767" y="34" text-anchor="middle">Hot Store</text>
                <text class="node-sub" x="767" y="53" text-anchor="middle">ClickHouse / Loki</text>
              </g>

              <g class="svg-node" data-node="coldstore" tabindex="0">
                <rect x="702" y="92" width="130" height="68" rx="10" />
                <text class="node-label" x="767" y="121" text-anchor="middle">Cold S3 / Parquet</text>
                <text class="node-sub" x="767" y="140" text-anchor="middle">90–365 дн. Аудит</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="logInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="hot-cold-storage">Горячее и холодное хранение: OpenSearch vs ClickHouse vs Loki</h2>
      <p>Хранить 10 ТБ сырых логов в день в инвертированном индексе Elasticsearch в течение года — один из самых быстрых способов потратить миллион долларов в год на пустую инфраструктуру. При полнотекстовой индексации каждого поля индекс весит <strong>1.2–1.8×</strong> от сырых данных, а с 1 репликой — <strong>3×</strong>. При этом 95% обращений инженеров идут к логам за последние 24–72 часа во время расследования инцидента.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Движок хранения</th>
              <th>Как индексирует логи</th>
              <th>Коэфф. размера на диске</th>
              <th>Сильные и слабые стороны</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Elasticsearch / OpenSearch</strong></td>
              <td>Полный инвертированный индекс по всем токенам текста.</td>
              <td class="mono">1.2× – 2.0× (до реплик)</td>
              <td>Мгновенный поиск произвольной подстроки; самый дорогой по RAM, CPU и дискам.</td>
            </tr>
            <tr>
              <td><strong>ClickHouse (Колоночный)</strong></td>
              <td>Сортировка по <code>(service, timestamp)</code> + сжатие колонок <code>zstd</code> + bloom/ngram skip-индексы.</td>
              <td class="mono">0.12× – 0.25× (сжатие 5–10×)</td>
              <td>В 5–10 раз дешевле ES на больших объёмах, мощная SQL-аналитика по логам и трейсам.</td>
            </tr>
            <tr>
              <td><strong>Grafana Loki</strong></td>
              <td>Индексирует только низкокардинальные метки (<code>service, env, pod</code>); тело логов лежит сжатыми чанками в S3.</td>
              <td class="mono">0.10× – 0.18×</td>
              <td>Минимальная цена, но полнотекстовый grep по широкому окну времени требует сканирования чанков параллельными воркерами.</td>
            </tr>
            <tr>
              <td><strong>Холодный архив (S3 + Parquet)</strong></td>
              <td>Партиции по <code>date/hour/service</code> в объектном хранилище.</td>
              <td class="mono">0.08× – 0.15× (~$1–4/ТБ)</td>
              <td>Идеально для комплаенса 1–5 лет и редких запросов через Trino / Athena / DuckDB.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p><strong>Двухконтурный стандарт:</strong> горячий слой (ClickHouse / Loki / OpenSearch) держит <strong>7–14 дней</strong> для мгновенного дебага и алертов, а параллельный коннектор сразу сливает сжатые Parquet-файлы в S3 на <strong>90–365 дней</strong> (холодный слой с Lifecycle в Glacier).</p>
    </section>

    <section class="lesson-section">
      <h2 id="distributed-tracing">Распределённый трейсинг: Trace ID, Span ID и W3C Propagation</h2>
      <p>Логи показывают, что случилось внутри одного сервиса. Когда пользовательский запрос проходит через 15 микросервисов и 2 очереди Kafka, по разрозненным логам невозможно понять, какой именно узел съел 1.8 секунды из двухсекундного p99. Для этого нужен <strong>распределённый трейсинг</strong> (идея Google Dapper, современный стандарт — <strong>OpenTelemetry</strong>):</p>
      <ul>
        <li><strong>Trace (Трейс):</strong> дерево выполнения одного сквозного запроса, объединённое общим 128-битным <code>trace_id</code>.</li>
        <li><strong>Span (Спан):</strong> одна операция внутри трейса (HTTP-вызов, SQL-запрос, чтение из Redis) со своим 64-битным <code>span_id</code>, ссылкой на <code>parent_span_id</code>, временем старта/длительности и атрибутами.</li>
        <li><strong>Context Propagation (W3C Trace Context):</strong> каждый сервис обязан пробросить HTTP-заголовок <code>traceparent</code> дальше по цепочке (и в заголовки сообщений Kafka/SQS для асинхронных переходов!):</li>
      </ul>
      <pre><code>traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             │  └────────── trace_id (16B) ──────────┘ └── parent_id (8B) ──┘ └ flags (01 = sampled)
             └ version</code></pre>
      <p><strong>Корреляция логов и трейсов:</strong> каждый структурированный лог приложения автоматически включает поля <code>trace_id</code> и <code>span_id</code> из текущего контекста. Тогда из медленного спана на графике трейса инженер в один клик открывает все связанные логи по 15 сервисам.</p>
    </section>

    <section class="lesson-section">
      <h2 id="head-vs-tail">Head-based против Tail-based сэмплирования и калькулятор стоимости</h2>
      <p>На нагрузке 50 000 RPS с 12 спанами на запрос система генерирует <strong>600 000 спанов в секунду</strong> — десятки терабайт трейсов в день. Сохранять 100% успешных 200 OK запросов бессмысленно. Вопрос в том, <em>в какой момент</em> принимать решение «сохранить или выкинуть»:</p>
      <ul>
        <li><strong>Head-based Sampling (на входе):</strong> решение принимается на самом первом сервисе (edge/gateway) ещё <em>до</em> выполнения запроса — например, случайно сохраняется 1% запросов (бит <code>sampled=01</code> в <code>traceparent</code>).
          <br/><em>Плюс:</em> дёшево, не требует памяти в коллекторах, экономит 99% сетевого трафика внутри конвейера телеметрии.
          <br/><em>Фатальный минус:</em> в момент входа неизвестно, упадёт ли запрос с <code>500</code> на 10-м микросервисе или зависнет на 4 секунды. При 1% head-сэмплинге вы <strong>теряете 99% всех редких ошибок и p99-тормозов</strong>.</li>
        <li><strong>Tail-based Sampling (в хвосте):</strong> все 100% спанов долетают до специального слоя коллекторов (Tail-Sampling Collectors), которые буферизуют спаны в оперативной памяти в течение окна ожидания (обычно 15–30 секунд), пока не соберётся весь трейс. Как только трейс завершён, коллектор применяет умные правила: <strong>сохранить 100% трейсов с ошибками, 100% трейсов дольше 500 мс, 100% трейсов VIP-клиентов и лишь 0.5% обычных быстрых 200 OK</strong>.
          <br/><em>Архитектурная цена Tail Sampling:</em> все спаны одного <code>trace_id</code> от 300 разных микросервисов обязаны прилететь на <strong>один и тот же экземпляр коллектора</strong>! Поэтому перед слоем tail-сэмплинга ставят маршрутизирующий балансировщик (OTel Load-Balancing Exporter) с <strong>консистентным хешированием по <code>trace_id</code></strong>, а сами коллекторы требуют десятки гигабайт RAM под 30-секундный буфер.</li>
      </ul>

      <div class="widget-card" id="logCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор Head vs Tail Sampling и стоимости Observability</div>
            <div class="widget-subtitle">Оцените объём данных, потерю ошибок, память Tail-коллекторов и месячный счёт</div>
          </div>
          <span class="badge badge-emerald">Интерактивный расчёт</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="logPresets">
            <button type="button" class="preset-btn" data-preset="mid">Средний сервис (10k RPS)</button>
            <button type="button" class="preset-btn" data-preset="ecom">Маркетплейс (80k RPS)</button>
            <button type="button" class="preset-btn" data-preset="fintech">Платёжный контур (30k RPS, строгий аудит)</button>
            <button type="button" class="preset-btn" data-preset="mega">Высоконагруженная платформа (200k RPS)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="lgRps">Входящий поток запросов (RPS)</label>
                <span class="calc-field-val" id="lgRpsVal"></span>
              </div>
              <input type="range" id="lgRps" min="2000" max="250000" step="2000" value="50000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="lgSpans">Среднее число спанов на запрос</label>
                <span class="calc-field-val" id="lgSpansVal"></span>
              </div>
              <input type="range" id="lgSpans" min="2" max="40" step="1" value="12" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="lgErrPct">Доля ошибок и медленных трейсов (%)</label>
                <span class="calc-field-val" id="lgErrPctVal"></span>
              </div>
              <input type="range" id="lgErrPct" min="0.1" max="5" step="0.1" value="1.0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="lgHeadPct">Head Sampling (% случайных трейсов)</label>
                <span class="calc-field-val" id="lgHeadPctVal"></span>
              </div>
              <input type="range" id="lgHeadPct" min="1" max="20" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="lgWindow">Окно буфера Tail Collector (сек)</label>
                <span class="calc-field-val" id="lgWindowVal"></span>
              </div>
              <input type="range" id="lgWindow" min="10" max="60" step="5" value="30" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="lgHotDays">Горячее хранение (дней) / Холодное 180 дн.</label>
                <span class="calc-field-val" id="lgHotDaysVal"></span>
              </div>
              <input type="range" id="lgHotDays" min="3" max="30" step="1" value="14" />
            </div>
          </div>

          <div class="calc-metrics" id="logMetrics"></div>
          <div class="calc-verdict" id="logVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="pii-cost">Маскирование PII и контроль стоимости хранения</h2>
      <p>Утечка номера банковской карты, JWT-токена, пароля или паспорта в логи — классический инцидент безопасности (PCI DSS / GDPR). Как только чувствительные данные попали в неизменяемый индекс OpenSearch или в Parquet-архив на S3, вычистить их задним числом крайне дорого и долго.</p>
      <p>Надёжную защиту строят в три эшелона:</p>
      <ol>
        <li><strong>Запрет в коде и логгере:</strong> типизированный allowlist полей вместо слепого логирования <code>request.body</code> и <code>headers</code>; переопределение <code>toString()/MarshalJSON()</code> для секретных структур.</li>
        <li><strong>Редактирование на узловом агенте (до отправки в сеть):</strong> Vector / OTel Collector прогоняет правила маскирования по ключам (<code>authorization</code>, <code>password</code>, <code>card_number</code>) и регулярным выражениям (алгоритм Луна для PAN карт, паттерны Bearer/API-ключей) <em>до</em> записи в Kafka.</li>
        <li><strong>Контроль стоимости (Log Budgets &amp; Quotas):</strong> каждая команда получает квоту на объём логов в ГБ/день. В продакшене <code>DEBUG</code> выключен по умолчанию, повторяющиеся идентичные ошибки схлопываются (log deduplication / rate-limit на агенте), а в дашборде стоимости видно топ-10 самых «болтливых» сервисов.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="levels-log">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Спроектируйте централизованную платформу логов и распределённого трейсинга для 300 микросервисов с суммарным потоком 20 ТБ телеметрии в сутки. Бюджет жёстко ограничен, при этом дежурные обязаны находить причину любого редкого 500-сбоя за 2 минуты»</strong>.</p>

      <div class="widget-card" id="logLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как строится экономичная и отказоустойчивая Observability-платформа</div>
          </div>
          <span class="badge badge-violet">Кейс: 300 сервисов · 20 ТБ/сут</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> все 300 сервисов шлют логи напрямую в кластер Elasticsearch (ELK), а для трейсов подключён Jaeger со 100% записью. Хранение — 90 дней.</p>
            <p><strong>Что упущено:</strong> 20 ТБ/день × 90 дней × 3× (индекс + реплики) ≈ 5.4 ПБ в Elasticsearch — астрономический счёт; прямой HTTP-вызов из приложения роняет сервисы при лаге ES; нет маскирования PII.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> нежизнеспособно по деньгам и опасно для стабильности продакшена.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> локальный агент Fluent Bit/Vector на хостах → Kafka → ClickHouse/OpenSearch (горячий слой 14 дней) + S3 Parquet (холодный слой 180 дней). Для трейсов — OpenTelemetry с W3C <code>traceparent</code> и корреляцией по <code>trace_id</code> в логах. На агенте маскируются PII-поля, для трейсов включён Head Sampling 2%.</p>
            <p><strong>Сильные стороны:</strong> приложение изолировано от падений телеметрии, решена экономика горячего/холодного хранения, есть единый <code>trace_id</code>.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Но при Head Sampling 2% дежурные потеряют 98% редких 500-ошибок — нарушено требование кейса.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Комбинированный Tail-Based Sampling с консистентной маршрутизацией.</strong> Вместо слепого 2% head-сэмплинга ставится двухуровневый OTel Collector: первый уровень роутит спаны по <code>hash(trace_id)</code> (Load-Balancing Exporter), второй держит 30-секундный буфер в RAM и сохраняет <strong>100% ошибок и медленных p99-трейсов</strong> + 1% обычных 200 OK. Предварительно на входе отрезаются <code>/health</code> и <code>/metrics</code> (экономия 30% объёма).</p>
            <p><strong>2. Перевод горячих логов и трейсов на колоночный ClickHouse (сжатие 7×).</strong> Это снижает счёт на диски и RAM в 5–8 раз против Elasticsearch, при этом сохраняет быстрый поиск по <code>trace_id</code>, <code>service</code> и SQL-агрегациям. Сырой архив аудита льётся в S3 Parquet с Lifecycle в Glacier.</p>
            <p><strong>3. Защита от «шумных» сервисов и утечек.</strong> У каждой команды есть дневная квота ГБ/сутки + автоматический log rate-limiting на агенте при бесконечном цикле ошибок; W3C-контекст пробрасывается через заголовки Kafka/SQS; маскирование PII идёт на агенте до попадания в общую шину; метрики RED генерируются прямо из 100% потока спанов (Span Metrics Connector) <em>до</em> сэмплирования, чтобы графики RPS и p99 оставались точными.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Сочетает 100% поимку ошибок, точные метрики до сэмплирования, жёсткий контроль бюджета и безопасность PII.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-log">5 продакшен-ловушек логирования и трейсинга</h2>
      <div class="accordion-list" id="logTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Синхронное логирование на переполненный диск вешает потоки приложения</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> сервис пишет синхронно в <code>stdout</code> (pipe в containerd). Когда агент сбора завис или диск переполнился, буфер pipe (64 КБ) заполняется, системный вызов <code>write()</code> блокируется, и рабочие потоки приложения замирают намертво.</p>
            <p><strong>Защита:</strong> асинхронный неблокирующий логгер с политикой сброса (drop on full) и жёсткие лимиты ротации логов контейнера.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Tail Sampling без маршрутизации по <code>trace_id</code> рвёт трейсы на куски</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> перед 10 коллекторами Tail Sampling стоит обычный Round-Robin балансировщик. Спаны одного запроса разлетаются по 6 разным коллекторам: коллектор с 500-ошибкой сохраняет только свой обрывок, а остальные 5 коллекторов видят «200 OK» и выкидывают родительские спаны.</p>
            <p><strong>Защита:</strong> обязательный двухслойный OTel Collector с Load-Balancing Exporter (consistent hashing по <code>trace_id</code>).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Разрыв <code>trace_id</code> на границах Kafka / SQS и фоновых воркеров</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> HTTP-библиотека пробрасывает <code>traceparent</code> автоматически, а при публикации события в Kafka заголовки никто не скопировал. Трейс обрывается на продьюсере, а консьюмер стартует новый несвязанный <code>trace_id</code>.</p>
            <p><strong>Защита:</strong> инструментация Kafka/SQS-обёрток (inject/extract W3C context в headers сообщения) и использование Span Links для батч-обработчиков.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Расчёт метрик RPS/ошибок по уже сэмплированным трейсам</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> Tail Sampling оставил 100% ошибок и 1% нормальных запросов. Кто-то построил график Error Rate по базе трейсов и увидел «50% ошибок» при реальных 0.5%.</p>
            <p><strong>Защита:</strong> RED-метрики (Rate, Errors, Duration) всегда считаются из 100% потока (на сервисе или в Span Metrics Connector <em>до</em> сэмплирования).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Высокая кардинальность меток (Labels) кладёт Loki</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> разработчик положил <code>user_id</code> или <code>trace_id</code> в индексируемые метки (labels) Loki. Создались миллионы мелких потоков (streams), индекс и память ingester-узлов рухнули.</p>
            <p><strong>Защита:</strong> в метки Loki кладут только поля с малой кардинальностью (<code>env, service, cluster, level</code>); <code>trace_id</code> и <code>user_id</code> остаются внутри JSON-тела (или Structured Metadata).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-log">Проверка решений: 6 сценариев по логированию и трейсингу</h2>
      <div class="widget-card" id="logQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Логирование и OpenTelemetry</div>
            <div class="widget-subtitle">6 вопросов по сэмплированию, стоимости и надёжности</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="logQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="logQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-log">Практика и первоисточники</h2>
      <p>Откройте заметки (<kbd>N</kbd>) и проведите аудит наблюдаемости вашей системы за 15 минут:</p>
      <ol>
        <li>Сколько ГБ логов в день пишет самый «болтливый» ваш сервис, и какая доля из этого реально используется в расследованиях?</li>
        <li>Обрывается ли ваш <code>trace_id</code> при прохождении через очереди сообщений (Kafka/RabbitMQ/SQS) или cron-воркеры?</li>
        <li>Проверьте, как маскируются <code>Authorization</code>, телефоны и email до записи в централизованное хранилище логов.</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Benjamin H. Sigelman et al. — «Dapper, a Large-Scale Distributed Systems Tracing Infrastructure» (Google, 2010)</strong> — первоисточник распределённого трейсинга, деревьев спанов и стоимости сэмплирования.</li>
        <li><strong>W3C Trace Context &amp; OpenTelemetry Specification</strong> — стандарты заголовка <code>traceparent</code>, Span Links и архитектуры Tail-Based Sampling Collector.</li>
        <li><strong>ClickHouse Blog — «Building an Observability Platform at Petabyte Scale»</strong> — сравнение сжатия и стоимости хранения логов/трейсов в ClickHouse против OpenSearch.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Architecture Inspector */
    const nodes = {
      app: {
        title: 'Приложение + OpenTelemetry SDK',
        latency: 'Накладные расходы < 1–2% CPU, 0 блокировок сети',
        role: 'Генерирует структурированные JSON-логи с trace_id/span_id, пробрасывает W3C traceparent в HTTP/gRPC/Kafka.',
        failure: 'Синхронная отправка логов по сети или переполнение stdout pipe блокирует рабочие потоки приложения.',
        mitigation: 'Неблокирующий локальный буфер с политикой drop при переполнении и чёткий allowlist полей (без дампов тела запросов).'
      },
      agent: {
        title: 'Узловой агент (Vector / Fluent Bit / OTel Agent)',
        latency: 'Фоновый процесс на хосте (DaemonSet)',
        role: 'Читает логи с диска, маскирует PII (карты, токены), режет шумные /health, сжимает батчи zstd и шлёт в Kafka.',
        failure: 'Тяжёлые регулярки парсинга съедают CPU хоста и начинают конкурировать с бизнес-контейнерами.',
        mitigation: 'Писать сразу валидный JSON без парсинга многострочного текста, выставить жёсткие cgroup CPU/RAM лимиты агенту.'
      },
      pii: {
        title: 'Локальный Disk Ring Buffer (Backpressure)',
        latency: 'Защита от сбоя сети и приёмника',
        role: 'Сглаживает кратковременную недоступность Kafka (10–30 минут), удерживая батчи в выделенной квоте диска.',
        failure: 'Без лимита размера буфера бесконечный поток ошибок приложения забивает диск узла на 100% и роняет хост.',
        mitigation: 'Фиксированный потолок буфера (2–5 ГБ) и автоматический сброс DEBUG/INFO при достижении 80%.'
      },
      kafka: {
        title: 'Kafka Buffer (Буфер телеметрии)',
        latency: 'Retention 12–24 ч, сжатие zstd/lz4',
        role: 'Гасит 10×-всплески логов во время аварий, не давая упасть горячему хранилищу и Tail-коллекторам.',
        failure: 'Общий кластер Kafka для бизнес-заказов и логов: шторм логов во время аварии забивает диск и роняет бизнес-очереди.',
        mitigation: 'Выделенный кластер телеметрии, полностью изолированный от бизнес-шины.'
      },
      tailsampler: {
        title: 'Tail-Sampling Collector Tier',
        latency: 'Буфер в RAM 15–30 с (ожидание конца трейса)',
        role: 'Собирает все спаны одного trace_id, оставляет 100% ошибок и медленных p99-трейсов и лишь 0.5–1% быстрых 200 OK.',
        failure: 'При скачке трафика в 5× не хватает RAM под 30-секундное окно — коллектор падает в OOM и теряет трейсы.',
        mitigation: 'Memory Limiter processor, предварительный отсев health-чеков и расчёт RAM с 2–3× запасом на пики.'
      },
      router: {
        title: 'Load-Balancing Exporter (Consistent Hashing)',
        latency: '< 1 мс внутри кластера',
        role: 'Маршрутизирует все спаны с одинаковым trace_id строго на один и тот же экземпляр Tail Collector.',
        failure: 'Обычный Round-Robin раскидывает спаны одного запроса по разным коллекторам, делая Tail Sampling нерабочим.',
        mitigation: 'Двухслойная топология OTel Collector с маршрутизацией по trace_id.'
      },
      hotstore: {
        title: 'Горячее хранилище (ClickHouse / Loki / OpenSearch)',
        latency: 'Поиск по trace_id < 500 мс · глубина 7–14 дней',
        role: 'Обслуживает оперативный разбор инцидентов дежурными и дашборды.',
        failure: 'Хранение 180 дней в Elasticsearch и индексация мусорных полей сжигают бюджет и память.',
        mitigation: 'Колоночный ClickHouse или Loki для горячего слоя 7–14 дней + квоты по командам.'
      },
      coldstore: {
        title: 'Холодный архив (S3 / Parquet)',
        latency: 'Ad-hoc SQL через Trino / Athena за секунды–минуты',
        role: 'Дешёвое долговременное хранение (90–365+ дней) для аудита, комплаенса и ретроспективного анализа.',
        failure: 'Попадание немаскированных PII в неизменяемые архивы S3 превращает удаление по GDPR в кошмар.',
        mitigation: 'Обязательное маскирование PII на агенте до попадания в Kafka и S3.'
      }
    };

    const insp = rootEl.querySelector('#logInspector');
    const svgNodes = rootEl.querySelectorAll('#logArchWidget .svg-node');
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
    renderNode('app');

    /* 2. Head vs Tail Sampling & Cost Calculator */
    const presets = {
      mid: { rps: 10000, spans: 8, err: 0.8, head: 5, win: 20, hot: 14 },
      ecom: { rps: 80000, spans: 14, err: 1.0, head: 2, win: 30, hot: 14 },
      fintech: { rps: 30000, spans: 18, err: 0.4, head: 5, win: 30, hot: 30 },
      mega: { rps: 200000, spans: 15, err: 0.5, head: 1, win: 30, hot: 7 }
    };

    const els = {
      rps: rootEl.querySelector('#lgRps'),
      spans: rootEl.querySelector('#lgSpans'),
      err: rootEl.querySelector('#lgErrPct'),
      head: rootEl.querySelector('#lgHeadPct'),
      win: rootEl.querySelector('#lgWindow'),
      hot: rootEl.querySelector('#lgHotDays'),
      rpsVal: rootEl.querySelector('#lgRpsVal'),
      spansVal: rootEl.querySelector('#lgSpansVal'),
      errVal: rootEl.querySelector('#lgErrPctVal'),
      headVal: rootEl.querySelector('#lgHeadPctVal'),
      winVal: rootEl.querySelector('#lgWindowVal'),
      hotVal: rootEl.querySelector('#lgHotDaysVal'),
      metrics: rootEl.querySelector('#logMetrics'),
      verdict: rootEl.querySelector('#logVerdict')
    };

    function recalc() {
      if (!els.rps) return;
      const rps = Number(els.rps.value);
      const spansPerReq = Number(els.spans.value);
      const errPct = Number(els.err.value);
      const headPct = Number(els.head.value);
      const winSec = Number(els.win.value);
      const hotDays = Number(els.hot.value);

      els.rpsVal.textContent = `${(rps / 1000).toFixed(0)}k RPS`;
      els.spansVal.textContent = `${spansPerReq} спанов`;
      els.errVal.textContent = `${errPct.toFixed(1)}%`;
      els.headVal.textContent = `${headPct}%`;
      els.winVal.textContent = `${winSec} с`;
      els.hotVal.textContent = `${hotDays} дн.`;

      // Avg span size ~600 bytes raw JSON/OTLP, in-memory struct in Go collector ~1.8 KB
      const spansPerSec = rps * spansPerReq;
      const rawTBPerDay = (spansPerSec * 600 * 86400) / 1e12;

      // Head sampling keeps headPct% of all traces, captures only headPct% of errors!
      const headTBPerDay = rawTBPerDay * (headPct / 100);
      const headMissedErrorsPct = 100 - headPct;

      // Tail sampling keeps 100% of error/slow traces + 1% of normal traces
      const tailEffectivePct = Math.min(100, errPct + (100 - errPct) * 0.01);
      const tailTBPerDay = rawTBPerDay * (tailEffectivePct / 100);

      // Tail collector RAM needed for winSec buffer (all 100% spans held for winSec at ~1.8 KB each + 1.5x Go overhead)
      const tailRamGB = (spansPerSec * winSec * 1800 * 1.5) / 1e9;

      // Monthly hot storage cost (compressed ~5x in ClickHouse, RF=2, SSD+compute ~$180/TB/mo stored) vs ES (~1.5x, RF=2, ~$650/TB/mo)
      const hotStoredClickHouseTB = (tailTBPerDay * hotDays * 2) / 5;
      const hotStoredEsTB = tailTBPerDay * hotDays * 1.5 * 2;
      const monthlyCHCost = hotStoredClickHouseTB * 180 + rawTBPerDay * 0.15 * 180 * 4; // + cold S3 180d compressed 0.15x at $4/TB
      const monthlyEsNoSampleCost = rawTBPerDay * hotDays * 1.5 * 2 * 450;

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Сырой поток (100% спанов)</div>
          <div class="metric-value">${rawTBPerDay.toFixed(1)} ТБ/сут</div>
          <div class="metric-hint">${(spansPerSec / 1e6).toFixed(2)}M спанов/с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Потери ошибок при Head ${headPct}%</div>
          <div class="metric-value" style="color: var(--rose);">${headMissedErrorsPct}%</div>
          <div class="metric-hint">Head пишет ${headTBPerDay.toFixed(2)} ТБ/сут</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Поимка ошибок при Tail</div>
          <div class="metric-value" style="color: var(--emerald);">100%</div>
          <div class="metric-hint">Tail пишет ${tailTBPerDay.toFixed(2)} ТБ/сут (${tailEffectivePct.toFixed(1)}%)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">RAM для Tail Collector (${winSec}с)</div>
          <div class="metric-value">${tailRamGB >= 1000 ? (tailRamGB / 1000).toFixed(2) + ' ТБ' : Math.round(tailRamGB) + ' ГБ'}</div>
          <div class="metric-hint">минимум ${Math.max(2, Math.ceil(tailRamGB / 32))} подов по 32 ГБ</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">ClickHouse (${hotDays}д) + S3 (180д)</div>
          <div class="metric-value">$${Math.round(monthlyCHCost).toLocaleString('ru-RU')}/мес</div>
          <div class="metric-hint">горячий диск: ${hotStoredClickHouseTB.toFixed(1)} ТБ (сжатие 5×)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Для сравнения: 100% в ES (${hotDays}д)</div>
          <div class="metric-value" style="color: var(--rose);">$${Math.round(monthlyEsNoSampleCost / 1000).toLocaleString('ru-RU')}K/мес</div>
          <div class="metric-hint">индекс после Tail в ES: ${hotStoredEsTB.toFixed(1)} ТБ</div>
        </div>
      `;

      const notes = [];
      notes.push(`При чистом Head Sampling (${headPct}%) вы теряете ${headMissedErrorsPct}% всех сбоев и p99-тормозов.`);
      if (tailRamGB > 256) {
        notes.push(`Буфер Tail Sampling на 100% потока требует ~${Math.round(tailRamGB)} ГБ RAM (${Math.ceil(tailRamGB / 32)} подов). Чтобы сократить память в 2–3 раза, фильтруйте health-чеки на агентах и уменьшите окно до 15–20 с.`);
      } else {
        notes.push(`Для 100% поимки ошибок через Tail Sampling хватит ~${Math.round(tailRamGB)} ГБ RAM в слое коллекторов с consistent hashing по trace_id.`);
      }
      notes.push(`Перевод горячего слоя на ClickHouse вместо несемплированного Elasticsearch экономит десятки тысяч долларов ежемесячно.`);
      els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['rps', 'spans', 'err', 'head', 'win', 'hot'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalc);
    });
    rootEl.querySelectorAll('#logPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.rps.value = p.rps;
        els.spans.value = p.spans;
        els.err.value = p.err;
        els.head.value = p.head;
        els.win.value = p.win;
        els.hot.value = p.hot;
        recalc();
      });
    });
    recalc();

    /* 3. Level Tabs & Accordion */
    const tabsWidget = rootEl.querySelector('#logLevelTabs');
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

    rootEl.querySelectorAll('#logTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. Почему сервисы в продакшене пишут логи в локальный буфер/файл для узлового агента (Vector/Fluent Bit), а не отправляют их напрямую по HTTP в Elasticsearch?',
        options: [
          'Прямая отправка связывает доступность бизнес-сервиса с доступностью хранилища логов: при замедлении ES потоки приложения встанут на таймаутах',
          'Elasticsearch не поддерживает HTTP',
          'Узловой агент ускоряет выполнение SQL в приложении',
          'JSON нельзя передавать по HTTP напрямую'
        ],
        answer: 0,
        explanation: 'Наблюдаемость не должна ронять наблюдаемую систему. Локальный агент с ограниченным буфером изолирует приложение от сетевых сбоев и перегрузок хранилища.'
      },
      {
        q: '2. Команда включила Head-Based Sampling на 1%, чтобы сэкономить деньги. На следующий день у 0.05% пользователей упала оплата с редким 500-багом. Что произойдёт при расследовании?',
        options: [
          'Все трейсы с ошибкой 500 автоматически сохранятся',
          'Трейс сохранится, но без trace_id',
          'С вероятностью 99% трейс конкретной редкой ошибки был отброшен ещё на входе, до того как ошибка вообще случилась',
          'Ошибка сохранится в холодном S3-архиве'
        ],
        answer: 2,
        explanation: 'Head Sampling бросает монетку на старте запроса, когда исход неизвестен. Чтобы гарантированно ловить 100% ошибок и хвостов p99, используют Tail-Based Sampling.'
      },
      {
        q: '3. Для Tail-Based Sampling подняли 12 подов OpenTelemetry Collector за обычным Kubernetes Service (Round-Robin). Почему в UI трейсы стали неполными и битыми?',
        options: [
          '12 подов — слишком мало для OpenTelemetry',
          'Kubernetes Service удаляет заголовок traceparent',
          'Tail Sampling работает только на одном сервере',
          'Разные спаны одного trace_id попали на разные поды коллектора, поэтому ни один под не увидел трейс целиком и часть спанов была выброшена'
        ],
        answer: 3,
        explanation: 'Для Tail Sampling нужен маршрутизирующий слой (Load-Balancing Exporter) с консистентным хешированием по trace_id, чтобы все спаны одного трейса стекались в один коллектор.'
      },
      {
        q: '4. В системе с Tail Sampling (100% ошибок + 1% успешных запросов) инженер построил график Error Rate по таблице трейсов. Почему график врёт?',
        options: [
          'ClickHouse не умеет считать проценты',
          'Выборка смещена в сторону ошибок в 100 раз — реальный Error Rate 0.5% на графике по трейсам выглядит как ~33%',
          'Tail Sampling удаляет HTTP-коды ответов',
          'W3C traceparent не передаёт статус ответа'
        ],
        answer: 1,
        explanation: 'Метрики RPS, ошибок и перцентилей (RED) нужно считать по 100% потока (на сервисе или через Span Metrics Connector до сэмплирования).'
      },
      {
        q: '5. В Grafana Loki разработчик добавил поля user_id и request_id в список индексируемых меток (labels). К чему это приведёт на 50 000 RPS?',
        options: [
          'Взрыв кардинальности (миллионы уникальных потоков/streams), переполнение памяти ingester-ов и деградация кластера Loki',
          'Поиск по user_id станет мгновенным без минусов',
          'Loki автоматически перенесёт их в S3 Glacier',
          'Уменьшится размер чанков'
        ],
        answer: 0,
        explanation: 'Loki рассчитан на низкокардинальные метки (service, env, pod). Уникальные идентификаторы хранят в теле JSON или в Structured Metadata.'
      },
      {
        q: '6. Где правильнее всего маскировать номера банковских карт и Bearer-токены, если логи идут по цепочке App → Node Agent → Kafka → ClickHouse + S3 Archive?',
        options: [
          'Только на уровне UI при показе дежурному',
          'Ночным скриптом, который переписывает файлы в S3',
          'На уровне логгера в приложении (allowlist) И повторно на Node Agent до отправки в Kafka и неизменяемые хранилища',
          'Только в ClickHouse через SQL VIEW'
        ],
        answer: 2,
        explanation: 'Как только PII попали в Kafka или S3, утечка уже произошла. Маскировать нужно на границе приложения и страховать на узловом агенте до выхода данных в общую шину.'
      }
    ];

    const quizContainer = rootEl.querySelector('#logQuizContainer');
    const quizResetBtn = rootEl.querySelector('#logQuizReset');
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
