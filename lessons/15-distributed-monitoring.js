window.SD_LESSONS['15-distributed-monitoring'] = {
  lead: 'Мониторинг, который будит дежурного на CPU > 80%, но молчит при потере 2% платежей, хуже отсутствия мониторинга. Хорошая система наблюдаемости опирается на SLO, компактное хранение временных рядов и многооконные burn-rate алерты.',
  html: `
    <section class="lesson-section">
      <h2 id="signals-sli-slo">Сигналы здоровья: Golden Signals, RED/USE и SLI/SLO</h2>
      <p>Частая ошибка на старте — обвешать дашборд сотней системных графиков (CPU, RAM, context switches) и не понимать, страдают ли сейчас реальные пользователи. Индустрия сводит первичный мониторинг к трём компактным методологиям:</p>
      <ul>
        <li><strong>Four Golden Signals (Google SRE):</strong> <em>Latency</em> (задержка, отдельно для успешных и ошибочных ответов), <em>Traffic</em> (RPS/QPS), <em>Errors</em> (явные 5xx и неявные бизнес-ошибки с кодом 200), <em>Saturation</em> (насколько близка к насыщению очередь, пул соединений или диск).</li>
        <li><strong>RED</strong> (для микросервисов и API): <em>Rate</em>, <em>Errors</em>, <em>Duration</em> — смотрим глазами клиента сервиса.</li>
        <li><strong>USE</strong> (для железа и инфраструктурных ресурсов — CPU, NIC, NVMe, пулы БД): <em>Utilization</em>, <em>Saturation</em>, <em>Errors</em>.</li>
      </ul>

      <h3>SLI, SLO и Error Budget как инструмент управления</h3>
      <p><strong>SLI (Indicator)</strong> — измеримая доля «хороших» событий, например: <code>good_requests / total_requests</code>, где хорошим считается ответ без 5xx быстрее 250 мс. <strong>SLO (Objective)</strong> — целевое значение SLI за окно времени (обычно 28 или 30 дней), например <strong>99.9%</strong>. <strong>Error Budget</strong> — оставшиеся <code>1 − SLO</code> (0.1%): это квота на сбои, рискованные релизы и эксперименты.</p>
      <p>Если Error Budget исчерпан (вы сожгли все 43.8 минуты простоя за первую неделю месяца), команда автоматически замораживает продуктовые фичи и тратит спринт на надёжность. Бюджет ошибок снимает вечный конфликт между продуктом («выкатываем быстрее») и инфраструктурой («ничего не трогаем»).</p>

      <div class="callout callout-trap">
        <div class="callout-title">Математическая ошибка: усреднение p99 по подам</div>
        <p>Никогда не агрегируйте предвычисленные квантили <code>AVG(p99)</code> по 20 подам — результат математически бессмысленен (под с 10 RPS и под с 10 000 RPS получат одинаковый вес, а хвост исказится). Для распределённых перцентилей серверы экспортируют <strong>гистограммы бакетов</strong> (Prometheus Histogram / Native Histograms, DDSketch, HDR Histogram): бакеты суммируются по всем подам, и только потом вычисляется общий <code>histogram_quantile(0.99, ...)</code>.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="burn-rate-calculator">Калькулятор SLO, Error Budget и Burn-Rate алертов</h2>
      <p>Почему нельзя алертить по простому порогу «ошибок больше 0.1% за 5 минут»? Потому что на тихом сервисе 2 случайные ошибки за 5 минут поднимут дежурного в три ночи, хотя за месяц они сожгут менее 0.5% бюджета. В <em>Google SRE Workbook</em> используют <strong>Multi-Window, Multi-Burn-Rate</strong>: скорость сгорания бюджета <code>burn_rate = current_error_rate / (1 - SLO)</code> проверяют одновременно на длинном и коротком окне (например, 1 час и 5 минут), чтобы алерт срабатывал быстро, но сам гас сразу после починки.</p>

      <div class="widget-card" id="sloCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор Error Budget и Burn-Rate (окно 30 дней)</div>
            <div class="widget-subtitle">Подберите целевой SLO и текущую долю ошибок — посмотрите время выгорания и тип алерта</div>
          </div>
          <span class="badge badge-emerald" id="sloAlertBadge">Статус: в норме</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="sloPresets">
            <button type="button" class="preset-btn active" data-spreset="api">Основной API (99.9%, 0.5% err)</button>
            <button type="button" class="preset-btn" data-spreset="payments">Платежи Tier-0 (99.99%, 0.15% err)</button>
            <button type="button" class="preset-btn" data-spreset="slowleak">Медленная утечка (99.9%, 0.25% err)</button>
            <button type="button" class="preset-btn" data-spreset="incident">Крупный сбой (99.9%, 2.0% err)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sloTarget">Целевой SLO за 30 дней</label>
                <span class="calc-field-val" id="sloTargetVal">99.9%</span>
              </div>
              <input type="range" id="sloTarget" min="99.0" max="99.99" step="0.01" value="99.9" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sloErrRate">Текущая доля плохих запросов (%)</label>
                <span class="calc-field-val" id="sloErrRateVal">0.50%</span>
              </div>
              <input type="range" id="sloErrRate" min="0.01" max="5.0" step="0.01" value="0.50" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="sloRps">Средний трафик сервиса (RPS)</label>
                <span class="calc-field-val" id="sloRpsVal">10 000 RPS</span>
              </div>
              <input type="range" id="sloRps" min="100" max="100000" step="100" value="10000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label>Правило Google SRE</label>
                <span class="calc-field-val" id="sloRuleVal">Fast / Slow Burn</span>
              </div>
              <div style="font-size: 12px; color: var(--text-secondary); padding-top: 2px;">
                14.4× (1ч/5м) → Page · 6× (6ч/30м) → Page · 1–3× (1–3д) → Ticket
              </div>
            </div>
          </div>

          <div class="calc-metrics" id="sloMetrics"></div>
          <div class="calc-verdict" id="sloVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="tsdb-gorilla">Архитектура TSDB, сжатие Gorilla и проблема высокой кардинальности</h2>
      <p>Хранить миллионы точек метрик в обычной реляционной БД невозможно: при 100 000 активных временных рядов с шагом 15 секунд в базу прилетает ~6 700 вставок в секунду (почти 600 млн строк в сутки). Для этого созданы базы временных рядов (<strong>TSDB</strong>: Prometheus TSDB, VictoriaMetrics, Mimir, InfluxDB, Facebook Gorilla).</p>

      <div class="widget-card" id="monArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Конвейер распределённого мониторинга (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы разобрать протокол, сжатие и точки отказа</div>
          </div>
          <span class="badge badge-accent">Metrics Pipeline</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 210" role="img" aria-label="Архитектура системы распределённого мониторинга">
              <defs>
                <marker id="arrowhead-15" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="126" y1="105" x2="174" y2="105" marker-end="url(#arrowhead-15)" />
                <line class="svg-arrow" x1="316" y1="105" x2="364" y2="105" marker-end="url(#arrowhead-15)" />
                <line class="svg-arrow" x1="514" y1="105" x2="562" y2="105" marker-end="url(#arrowhead-15)" />
                <path class="svg-arrow" d="M 632 142 L 632 178 L 748 178 L 748 142" marker-end="url(#arrowhead-15)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="686" y1="105" x2="714" y2="105" marker-end="url(#arrowhead-15)" />
              </g>

              <g class="svg-node active" data-mon-node="targets" tabindex="0">
                <rect x="10" y="68" width="116" height="74" rx="10" />
                <text class="node-label" x="68" y="99" text-anchor="middle">App / Exporters</text>
                <text class="node-sub" x="68" y="118" text-anchor="middle">/metrics · OTel</text>
              </g>

              <g class="svg-node" data-mon-node="collector" tabindex="0">
                <rect x="178" y="68" width="138" height="74" rx="10" />
                <text class="node-label" x="247" y="99" text-anchor="middle">Scraper / Collector</text>
                <text class="node-sub" x="247" y="118" text-anchor="middle">Pull SD / Push OTLP</text>
              </g>

              <g class="svg-node" data-mon-node="tsdb" tabindex="0">
                <rect x="368" y="68" width="146" height="74" rx="10" />
                <text class="node-label" x="441" y="99" text-anchor="middle">TSDB (Gorilla)</text>
                <text class="node-sub" x="441" y="118" text-anchor="middle">WAL · 2h Chunks · S3</text>
              </g>

              <g class="svg-node" data-mon-node="query" tabindex="0">
                <rect x="566" y="68" width="120" height="74" rx="10" />
                <text class="node-label" x="626" y="99" text-anchor="middle">Query / Rules</text>
                <text class="node-sub" x="626" y="118" text-anchor="middle">PromQL · Recording</text>
              </g>

              <g class="svg-node" data-mon-node="alert" tabindex="0">
                <rect x="716" y="68" width="96" height="74" rx="10" />
                <text class="node-label" x="764" y="99" text-anchor="middle">Alertmanager</text>
                <text class="node-sub" x="764" y="118" text-anchor="middle">Dedup · Pager</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="monArchInspector"></div>
        </div>
      </div>

      <h3>Как Gorilla сжимает 16 байт точки в 1.37 байта</h3>
      <p>Несжатая пара <code>(int64 timestamp, float64 value)</code> занимает 16 байт. В статье Facebook <strong>Gorilla (2015)</strong> описан алгоритм, который лежит в основе Prometheus, Mimir и VictoriaMetrics:</p>
      <ul>
        <li><strong>Для времени — Delta-of-Delta:</strong> метрики собираются почти регулярно (например, каждые 15 с). Первая разница <code>Δt = t[n] - t[n-1] ≈ 15</code>, а разница разниц <code>D = Δt[n] - Δt[n-1]</code> почти всегда равна <strong>0</strong>. Вместо 64 бит пишется <strong>один бит <code>0</code></strong>!</li>
        <li><strong>Для значений — XOR-кодирование float64:</strong> соседние замеры (CPU, память, RPS) меняются слабо. Вычисляется <code>XOR = val[n] ^ val[n-1]</code>: если значение не изменилось, пишется 1 бит <code>0</code>; если изменилось слегка, кодируются только значимые средние биты без ведущих и хвостовых нулей.</li>
      </ul>
      <p>Итог: в среднем <strong>~1.37 байта на точку</strong> (сжатие ~12×). Запись идёт последовательно в WAL и открытые в памяти 2-часовые чанки (Head Block), которые затем сбрасываются на диск и в S3 неизменяемыми блоками с даунсэмплингом (1м / 5м / 1ч) для долгого хранения.</p>

      <h3>Проблема высокой кардинальности (High Cardinality Explosion)</h3>
      <p>В TSDB каждый уникальный набор меток (<code>metric_name{env="prod", service="pay", status="200"}</code>) образует отдельный временной ряд (series) с записью в инвертированном индексе в RAM (примерно 3–5 КБ памяти на активный ряд). Если разработчик случайно добавит в метки <code>user_id</code>, <code>trace_id</code> или сырой URL <code>/users/891234/orders</code>, число рядов скакнёт с 50 000 до <strong>50 000 000</strong>. Инвертированный индекс мгновенно съест сотни гигабайт RAM и уронит TSDB по OOM.</p>
    </section>

    <section class="lesson-section">
      <h2 id="pull-vs-push">Сбор метрик: Pull (Prometheus) против Push (OTel / StatsD)</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Критерий</th>
              <th>Pull (Prometheus / VictoriaMetrics Agent)</th>
              <th>Push (OpenTelemetry OTLP / StatsD / Datadog)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Обнаружение целей</strong></td>
              <td>Требует Service Discovery (Kubernetes API, Consul, EC2 tags)</td>
              <td>Сервисы сами шлют метрики на адрес коллектора / балансировщика</td>
            </tr>
            <tr>
              <td><strong>Детекция упавшего узла</strong></td>
              <td>Встроенная (<code>up == 0</code>), сразу видно, что под перестал отвечать</td>
              <td>Нужны отдельные dead-man's switch алерты на отсутствие данных (absent)</td>
            </tr>
            <tr>
              <td><strong>Защита от перегрузки (Backpressure)</strong></td>
              <td>Коллектор сам регулирует темп опроса и просто замедляется/режет scrape</td>
              <td>Всплеск метрик от тысячи подов способен завалить коллектор (нужен буфер и sampling)</td>
            </tr>
            <tr>
              <td><strong>Короткоживущие задачи (Cron / Serverless)</strong></td>
              <td>Неудобно: задача успевает завершиться до следующего scrape; нужен Pushgateway</td>
              <td>Естественно: задача отправляет метрики перед выходом</td>
            </tr>
            <tr>
              <td><strong>Сети за NAT / файрволом</strong></td>
              <td>Сложно достучаться до агента снаружи</td>
              <td>Работает просто через исходящий HTTPS/gRPC</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="monLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Спроектируйте мониторинг и алертинг для платёжного шлюза из 40 микросервисов с SLO 99.95%»</div>
          </div>
          <span class="badge badge-violet">Мониторинг и SLO</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> поставим один Prometheus и Grafana, повесим алерты в Slack на CPU &gt; 80%, RAM &gt; 85% и ошибки &gt; 10 в минуту по каждому поду. В метки добавим <code>user_id</code>, чтобы быстро искать проблемного клиента.</p>
            <p><strong>Что сломается:</strong> метка <code>user_id</code> убьёт Prometheus по OOM в первый день; алерты по CPU заспамят дежурного шумом, а один Prometheus внутри того же кластера упадёт вместе с продакшеном.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> смешение метрик с логами/трейсами (высокая кардинальность) и отсутствие связи алертов с пользовательским опытом.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> собираем RED-метрики (с нормализованными путями роутов без ID) через Prometheus / OTel в кластер Mimir/Thanos с объектным хранилищем. Строим гистограммы задержки, определяем SLI/SLO по платежам и настраиваем burn-rate алерты в Alertmanager с маршрутизацией по командам.</p>
            <p><strong>Что ещё важно на L6:</strong> изоляция контура мониторинга (out-of-band), контроль стоимости кардинальности на входе, blackbox-пробы с внешней сети и защита от «тихого падения» самого алертинга.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior — правильные сигналы, масштабируемая TSDB и SLO-алертинг.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Выносит наблюдаемость из зоны поражения продакшена.</strong> TSDB, Alertmanager и синтетические пробы (blackbox probing из внешних регионов) живут в отдельном аккаунте/кластере. Работает непрерывный <em>Dead Man's Switch</em> (watchdog-алерт каждые 5 минут во внешний сервис вроде PagerDuty/Healthchecks): если сломался сам мониторинг, дежурный узнает об этом через 5 минут.</p>
            <p><strong>2. Управляет кардинальностью и бюджетом на уровне платформы.</strong> На коллекторе/ingest стоят жёсткие лимиты активных рядов на команду (per-tenant limits) и relabeling-фильтры. Высококардинальные детали (<code>payment_id</code>, <code>user_id</code>) привязываются к метрикам не через метки, а через <strong>Exemplars</strong> (ссылка на <code>trace_id</code> прямо из точки гистограммы).</p>
            <p><strong>3. Связывает мониторинг с бизнес-метриками и автодеградацией.</strong> Помимо HTTP 5xx, считает сквозной бизнес-SLI (доля успешных платежей, прошедших до финального статуса банка за ≤ 3 с), использует recording rules для тяжёлых PromQL-запросов и привязывает multi-window burn-rate к автоматическому откату canary-релиза.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Продуманы независимость контура, Exemplars вместо взрыва кардинальности, watchdog и автооткат по SLO.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mon-traps">5 производственных ловушек мониторинга</h2>
      <div class="accordion-list" id="monTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Взрыв кардинальности из-за сырых URL или ID в метках</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> HTTP-middleware кладёт в метку <code>path</code> реальный URL (<code>/orders/9812731</code>) вместо шаблона роута (<code>/orders/:id</code>), или бот сканирует миллион случайных 404-путей. За 10 минут TSDB ложится по OOM.</p>
            <p><strong>Защита:</strong> всегда подставляйте шаблон маршрута из роутера, схлопывайте все неизвестные пути в <code>path="unmatched"</code> и ставьте <code>sample_limit</code> / <code>series_limit</code> на каждый scrape-таргет.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Устаревшие метрики в Prometheus Pushgateway</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> cron-задача отправила в Pushgateway метрику <code>job_failed=1</code> и упала. Pushgateway хранит последнее присланное значение вечно, пока его не перезапишут или не удалят вручную — алерт горит днями, либо старая <code>job_success=1</code> скрывает, что крон вообще перестал запускаться.</p>
            <p><strong>Защита:</strong> для пакетных задач экспортируйте <code>last_success_timestamp_seconds</code> и алертите по возрасту (<code>time() - last_success_timestamp_seconds &gt; 86400</code>).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Зелёный дашборд» при полностью упавшем сервисе</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> балансировщик перестал пропускать трафик к сервису (DNS/TLS авария). Внутренний счётчик 5xx равен нулю, нагрузка равна нулю — внутренний мониторинг рисует 100% успеха, пока клиенты не могут открыть сайт.</p>
            <p><strong>Защита:</strong> сочетайте внутренний whitebox-мониторинг с внешними синтетическими проверками (blackbox probing) из нескольких регионов и алертами на резкое падение трафика.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Мониторинг живёт в том же облаке/кластере, что и продакшен</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> падает регион <code>eu-central-1</code> вместе с Kubernetes-кластером, в котором крутились и продакшен, и Prometheus с Alertmanager. Ни один алерт не уходит; о падении команда узнаёт из чата поддержки через 20 минут.</p>
            <p><strong>Защита:</strong> держите контур алертинга в отдельном регионе/провайдере и включите внешний Watchdog (Dead Man's Switch).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Ложные ночные вызовы из-за причин, а не симптомов (Alert Fatigue)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> дежурного будят в 4 утра на «CPU пода = 87%» или «один под перезапустился», хотя автоскейлинг сам справился и пользователи ничего не заметили. Через месяц дежурные начинают машинально закрывать алерты и пропускают реальную аварию.</p>
            <p><strong>Защита:</strong> правило SRE: будить человека (Page) только по <strong>симптомам, бьющим по пользователям (burn-rate SLO)</strong> или неминуемой угрозе потери данных (диск заполнится через 2 часа). Причины (CPU, GC, рестарты) — это графики для диагностики, а не пейджер.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mon-quiz">Проверка решений: 6 сценариев по мониторингу и SLO</h2>
      <div class="widget-card" id="monQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по TSDB, SLO и алертингу</div>
            <div class="widget-subtitle">6 практических задач с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="monQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="monQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mon-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и спроектируйте SLO-контракт для одного из ваших ключевых сервисов:</p>
      <ol>
        <li>Сформулируйте точный SLI (что именно считается хорошим событием: статус-коды, порог задержки, исключённые клиентские 4xx) и реалистичный SLO за 30 дней.</li>
        <li>Проверьте текущие метрики сервиса на потенциальный взрыв кардинальности (есть ли метки с неограниченным числом значений?).</li>
        <li>Какие из ваших текущих ночных алертов можно удалить или перевести в тикеты, заменив их двумя multi-window burn-rate правилами (14.4× и 6×)?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="monPracticeNotesBtn">Открыть заметки и расписать SLO</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Tuomas Pelkonen et al. — «Gorilla: A Fast, Scalable, In-Memory Time Series Database» (Facebook, VLDB 2015)</strong> — алгоритмы delta-of-delta и XOR-сжатия временных рядов.</li>
        <li><strong>Google SRE Workbook — глава 5 «Alerting on SLOs»</strong> — математика multi-window multi-burn-rate алертов без шума.</li>
        <li><strong>Fabian Reinartz — «Writing a Time Series Database from Scratch»</strong> — устройство Prometheus TSDB (Head Block, WAL, Inverted Index, Compaction).</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SLO Error Budget & Burn-Rate Calculator */
    const sEls = {
      target: rootEl.querySelector('#sloTarget'),
      errRate: rootEl.querySelector('#sloErrRate'),
      rps: rootEl.querySelector('#sloRps'),
      targetVal: rootEl.querySelector('#sloTargetVal'),
      errRateVal: rootEl.querySelector('#sloErrRateVal'),
      rpsVal: rootEl.querySelector('#sloRpsVal'),
      badge: rootEl.querySelector('#sloAlertBadge'),
      metrics: rootEl.querySelector('#sloMetrics'),
      verdict: rootEl.querySelector('#sloVerdict')
    };

    const sPresets = rootEl.querySelectorAll('#sloPresets .preset-btn');
    const presetMap = {
      api: { target: 99.9, errRate: 0.5, rps: 10000 },
      payments: { target: 99.99, errRate: 0.15, rps: 4000 },
      slowleak: { target: 99.9, errRate: 0.25, rps: 15000 },
      incident: { target: 99.9, errRate: 2.0, rps: 25000 }
    };

    function fmtDuration(hours) {
      if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} мин`;
      if (hours < 48) return `${hours.toFixed(1)} ч`;
      return `${(hours / 24).toFixed(1)} дн.`;
    }

    function fmtBig(n) {
      if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B';
      if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
      return Math.round(n).toString();
    }

    function recalcSlo() {
      if (!sEls.target) return;
      const sloPct = Number(sEls.target.value);
      const errPct = Number(sEls.errRate.value);
      const rps = Number(sEls.rps.value);

      sEls.targetVal.textContent = `${sloPct.toFixed(2)}%`;
      sEls.errRateVal.textContent = `${errPct.toFixed(2)}%`;
      sEls.rpsVal.textContent = `${rps.toLocaleString('ru-RU')} RPS`;

      const budgetPct = Math.max(0.0001, 100 - sloPct); // e.g., 0.1% for 99.9%
      const burnRate = errPct / budgetPct; // 1.0 = exhausts 100% budget in 30 days (720h)
      const hoursToExhaust = 720 / burnRate;
      const budget1hPct = (burnRate / 720) * 100;
      const budget6hPct = (burnRate * 6 / 720) * 100;

      const totalReqs30d = rps * 30 * 86400;
      const allowedBadReqs = totalReqs30d * (budgetPct / 100);
      const allowedDowntimeMin = 30 * 24 * 60 * (budgetPct / 100);

      let severity = 'OK';
      let badgeCls = 'badge badge-emerald';
      let badgeTxt = 'Норма (бюджет не перерасходован)';

      if (burnRate >= 14.4) {
        severity = 'PAGE_FAST';
        badgeCls = 'badge badge-rose';
        badgeTxt = 'PAGE (1ч/5м): Быстрое выгорание ≥ 14.4×';
      } else if (burnRate >= 6.0) {
        severity = 'PAGE_SLOW';
        badgeCls = 'badge badge-rose';
        badgeTxt = 'PAGE (6ч/30м): Ускоренное выгорание ≥ 6×';
      } else if (burnRate >= 1.0) {
        severity = 'TICKET';
        badgeCls = 'badge badge-amber';
        badgeTxt = 'TICKET (1–3д): Медленная утечка ≥ 1×';
      }

      if (sEls.badge) {
        sEls.badge.className = badgeCls;
        sEls.badge.textContent = badgeTxt;
      }

      if (sEls.metrics) {
        sEls.metrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Burn Rate (скорость сгорания)</div>
            <div class="metric-value" style="color: ${burnRate >= 6 ? 'var(--rose)' : burnRate >= 1 ? 'var(--amber)' : 'var(--emerald)'};">${burnRate.toFixed(1)}×</div>
            <div class="metric-hint">1× = выгорание за 30 дней</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">До полного исчерпания бюджета</div>
            <div class="metric-value">${fmtDuration(hoursToExhaust)}</div>
            <div class="metric-hint">за 1ч сгорит ${budget1hPct.toFixed(2)}% · за 6ч: ${budget6hPct.toFixed(1)}%</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Месячный Error Budget (${budgetPct.toFixed(2)}%)</div>
            <div class="metric-value">${allowedDowntimeMin < 60 ? allowedDowntimeMin.toFixed(1) + ' мин' : (allowedDowntimeMin / 60).toFixed(1) + ' ч'}</div>
            <div class="metric-hint">или ${fmtBig(allowedBadReqs)} плохих запросов</div>
          </div>
        `;
      }

      if (sEls.verdict) {
        let msg = '';
        if (severity === 'PAGE_FAST') {
          msg = `При burn rate ${burnRate.toFixed(1)}× за 1 час сгорает ${budget1hPct.toFixed(1)}% месячного бюджета (выше порога 2% / 14.4×). Срабатывает немедленный ночной пейджер по окну 1ч + 5м — дежурный реагирует в течение минут.`;
        } else if (severity === 'PAGE_SLOW') {
          msg = `Burn rate ${burnRate.toFixed(1)}× (≥ 6×): за 6 часов сгорает ${budget6hPct.toFixed(1)}% бюджета (выше порога 5%). Быстрый алерт 14.4× промолчал бы, но второе окно 6ч + 30м вовремя поднимет дежурного до потери всего бюджета за 5 дней.`;
        } else if (severity === 'TICKET') {
          msg = `Burn rate ${burnRate.toFixed(1)}× (от 1× до 6×): инцидент не требует ночного пробуждения, но к концу месяца бюджет (${allowedDowntimeMin.toFixed(1)} мин) будет исчерпан. Система создаёт тикет на рабочий день.`;
        } else {
          msg = `Burn rate ${burnRate.toFixed(2)}× (< 1×): текущая доля ошибок ${errPct.toFixed(2)}% укладывается в SLO ${sloPct.toFixed(2)}%. Команда может спокойно выкатывать новые релизы.`;
        }
        sEls.verdict.innerHTML = `<strong>Вердикт SRE-алертинга:</strong> ${msg}`;
      }
    }

    ['target', 'errRate', 'rps'].forEach((k) => {
      if (sEls[k]) sEls[k].addEventListener('input', () => {
        sPresets.forEach((b) => b.classList.remove('active'));
        recalcSlo();
      });
    });

    sPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presetMap[btn.dataset.spreset];
        if (!p) return;
        sPresets.forEach((b) => b.classList.toggle('active', b === btn));
        sEls.target.value = String(p.target);
        sEls.errRate.value = String(p.errRate);
        sEls.rps.value = String(p.rps);
        recalcSlo();
      });
    });
    recalcSlo();

    /* 2. Monitoring Pipeline SVG Inspector */
    const monNodes = {
      targets: {
        title: 'Приложения и Экспортеры (/metrics, OTel SDK)',
        latency: 'In-memory атомарные счётчики (~50 нс на инкремент)',
        role: 'Обновляют Counter, Gauge и Histogram локально в памяти приложения без сетевых вызовов на критическом пути запроса.',
        failure: 'Сырые URL или user_id в метках (labels) порождают миллионы временных рядов и роняют как память приложения, так и TSDB.',
        mitigation: 'Нормализованные шаблоны маршрутов, ограниченный набор меток, передача trace_id через Exemplars.'
      },
      collector: {
        title: 'Сборщик (Prometheus Agent / OpenTelemetry Collector)',
        latency: 'Интервал сбора 10–30 с · батчевая отправка по Remote Write / OTLP',
        role: 'Опрашивает цели через Service Discovery (pull) или принимает потоки (push), фильтрует шум (relabeling) и шлёт сжатые батчи в хранилище.',
        failure: 'При потере связи с TSDB буфер коллектора переполняется; при push-шторме от подов коллектор захлёбывается без rate limit.',
        mitigation: 'Локальный WAL-буфер на диске коллектора, лимиты рядов на таргет (sample_limit) и горизонтальное шардирование скраперов.'
      },
      tsdb: {
        title: 'TSDB (Prometheus TSDB / Mimir / VictoriaMetrics)',
        latency: 'Сжатие Gorilla ~1.37 Б/точку · запись в WAL + Head Block в RAM',
        role: 'Хранит горячие 2-часовые чанки в памяти, сжимает их алгоритмом Gorilla/XOR и выгружает неизменяемые блоки в S3 для долгой истории и даунсэмплинга.',
        failure: 'Высокая кардинальность раздувает инвертированный индекс в RAM; тяжёлые запросы за 30 дней без даунсэмплинга вешают хранилище.',
        mitigation: 'Квоты на активные ряды по тенантам, разделение ingest и query пути, фоновый compaction и downsampling (1м/5м/1ч).'
      },
      query: {
        title: 'Query Engine & Recording Rules (PromQL)',
        latency: '10–500 мс (для предвычисленных Recording Rules — единицы мс)',
        role: 'Вычисляет агрегации по гистограммам, дашборды Grafana и периодически проверяет правила burn-rate SLO.',
        failure: 'Десятки пользователей одновременно открывают тяжёлый дашборд за 7 дней по сырым рядам — Query Engine упирается в CPU и задерживает вычисление алертов.',
        mitigation: 'Предвычисление SLI через Recording Rules, кэширование результатов запросов (query-frontend) и выделенный контур оценки алертов.'
      },
      alert: {
        title: 'Alertmanager (Дедупликация, Группировка, Маршрутизация)',
        latency: 'Доставка в PagerDuty / Opsgenie за 5–15 с',
        role: 'Склеивает 200 однотипных алертов от упавшей стойки в одно уведомление, подавляет вторичные симптомы (inhibition) и шлёт watchdog.',
        failure: 'Работает в том же кластере, что и продакшен — при падении кластера замолкает вместе с ним.',
        mitigation: 'HA-кластер Alertmanager (gossip) в независимом регионе плюс внешний Dead Man’s Switch.'
      }
    };

    const monInspector = rootEl.querySelector('#monArchInspector');
    const monSvgNodes = rootEl.querySelectorAll('[data-mon-node]');

    function renderMonNode(key) {
      const info = monNodes[key];
      if (!info || !monInspector) return;
      monSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.monNode === key));
      monInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Риск в продакшене</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерная защита</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    monSvgNodes.forEach((n) => {
      n.addEventListener('click', () => renderMonNode(n.dataset.monNode));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderMonNode(n.dataset.monNode);
        }
      });
    });
    renderMonNode('targets');

    /* 3. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#monLevelsWidget');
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
    rootEl.querySelectorAll('#monTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Разработчик добавил в Prometheus-метрику http_requests_total метку customer_id (5 млн активных клиентов). Что произойдёт с кластером мониторинга?',
        options: [
          'Ничего страшного, Gorilla сожмёт все значения в 1.37 байта',
          'Prometheus автоматически переключится в режим Push',
          'Задержка запросов приложения вырастет в 10 раз из-за сети',
          'Взрыв кардинальности раздует инвертированный индекс в памяти на десятки гигабайт и уронит TSDB по OOM'
        ],
        answer: 3,
        explanation: 'Сжатие Gorilla экономит место внутри одного временного ряда, но каждая уникальная комбинация меток создаёт новый ряд в инвертированном индексе RAM. Высококардинальные ID принадлежат логам, трейсам и Exemplars, а не меткам TSDB.'
      },
      {
        q: '2. Сервис работает на 20 подах. Каждый под сам вычисляет локальный p99, а дашборд показывает AVG(pod_p99). Почему эта цифра неверна?',
        options: [
          'Квантили математически не агрегируются через среднее: нужно суммировать бакеты гистограмм по всем подам и вычислять p99 по суммарной гистограмме',
          'Потому что Prometheus не поддерживает функцию AVG',
          'Потому что p99 можно считать только в Push-системах',
          'Потому что у подов рассинхронизированы часы NTP'
        ],
        answer: 0,
        explanation: 'Среднее от перцентилей искажает картину при неравномерном трафике и тяжёлых хвостах. Корректный способ — агрегировать счётчики бакетов гистограммы (или DDSketch/Native Histograms) и вычислять перцентиль поверх суммы.'
      },
      {
        q: '3. За счёт чего алгоритм сжатия Gorilla (Facebook) уменьшает размер точки временного ряда с 16 байт до ~1.37 байта?',
        options: [
          'Удаляет каждую вторую точку при записи (потеря точности)',
          'Использует delta-of-delta кодирование для регулярных меток времени и XOR-кодирование для слабо меняющихся float64-значений',
          'Хранит все метрики в формате gzip JSON',
          'Переносит данные в Bloom Filter'
        ],
        answer: 1,
        explanation: 'При регулярном сборе разница разниц времени (delta-of-delta) почти всегда равна 0 (1 бит), а XOR соседних значений float64 содержит длинные серии нулей — сжатие без потерь достигает ~12×.'
      },
      {
        q: '4. У сервиса SLO = 99.9% за 30 дней (Error Budget = 0.1%). Внезапно доля ошибок выросла до 1.5%. Каков текущий burn rate и сколько времени осталось до выгорания всего месячного бюджета?',
        options: [
          'Burn rate = 1.5×, хватит на 20 дней',
          'Burn rate = 0.15×, всё в пределах нормы',
          'Burn rate = 15×, весь месячный бюджет выгорит за 48 часов (сработает быстрый Page-алерт ≥ 14.4×)',
          'Burn rate = 150×, бюджет сгорит за 5 минут'
        ],
        answer: 2,
        explanation: 'burn_rate = 1.5% / 0.1% = 15×. 720 часов / 15 = 48 часов. По рекомендациям Google SRE скорость ≥ 14.4× (2% бюджета за час) требует немедленного пейджера.'
      },
      {
        q: '5. Зачем в Google SRE Burn-Rate алерте проверяют сразу два окна — длинное (например, 1 час) и короткое (5 минут)?',
        options: [
          'Длинное окно подтверждает значимый расход бюджета без шума, а короткое окно обеспечивает быстрое закрытие алерта сразу после устранения сбоя',
          'Чтобы удвоить нагрузку на TSDB',
          'Чтобы отдельно мониторить CPU и RAM',
          'Потому что PromQL не умеет считать окна длиннее 5 минут'
        ],
        answer: 0,
        explanation: 'Если проверять только 1-часовое окно, алерт будет продолжать звенеть ещё 55 минут после того, как вы уже откатили сломанный релиз. Условие AND с коротким окном 5м мгновенно снимает тревогу при восстановлении.'
      },
      {
        q: '6. Как гарантировать, что команда узнает о падении самой системы мониторинга или Alertmanager?',
        options: [
          'Настроить алерт внутри того же Prometheus на его собственное падение',
          'Уменьшить интервал scrape с 15 с до 1 с',
          'Перейти с Pull на StatsD',
          'Вынести контур алертинга в независимый регион/кластер и настроить Dead Man’s Switch (постоянный heartbeat-алерт во внешний сервис)'
        ],
        answer: 3,
        explanation: 'Упавший Prometheus не сможет отправить алерт о собственном падении. Внешний Dead Man’s Switch поднимает тревогу, если регулярный «пульс» от вашей системы мониторинга перестал приходить.'
      }
    ];

    const quizContainer = rootEl.querySelector('#monQuizContainer');
    const quizResetBtn = rootEl.querySelector('#monQuizResetBtn');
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
    const notesBtn = rootEl.querySelector('#monPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
