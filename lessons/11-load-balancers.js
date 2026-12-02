window.SD_LESSONS['11-load-balancers'] = {
  lead: 'Один балансировщик не справится с миллионами соединений, а наивный Round Robin превращает один замедлившийся под в глобальный рост p99. В продакшене трафик проходит многослойный конвейер от BGP ECMP до L7-прокси.',
  html: `
    <section class="lesson-section">
      <h2 id="tiered-lb">Многоуровневая балансировка: от GSLB до подов</h2>
      <p>На схеме из учебника перед серверами рисуют один прямоугольник «Load Balancer». Если на входе 500 000 RPS и 40 Гбит/с трафика, этот прямоугольник сам становится единой точкой отказа и упирается в сетевую карту и CPU на терминации TLS.</p>
      <p>Крупные сервисы выстраивают четырёхуровневую воронку, где каждый слой делает ровно то, в чём он максимально быстр. Нажмите на любой узел схемы ниже, чтобы увидеть пропускную способность, состояние и риски этого слоя.</p>

      <div class="widget-card" id="lbArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Конвейер балансировки трафика в дата-центре</div>
            <div class="widget-subtitle">Кликните по уровню, чтобы разобрать протокол, пропускную способность и отказы</div>
          </div>
          <span class="badge badge-accent">Tiered LB (Google Maglev / AWS NLB+ALB)</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 220" role="img" aria-label="Многоуровневая архитектура балансировки нагрузки">
              <defs>
                <marker id="arrowhead-11" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="120" y1="110" x2="162" y2="110" marker-end="url(#arrowhead-11)" />
                <line class="svg-arrow" x1="296" y1="110" x2="338" y2="110" marker-end="url(#arrowhead-11)" />
                <line class="svg-arrow" x1="480" y1="110" x2="522" y2="110" marker-end="url(#arrowhead-11)" />
                <path class="svg-arrow" d="M 656 90 L 704 52" marker-end="url(#arrowhead-11)" />
                <line class="svg-arrow" x1="656" y1="110" x2="704" y2="110" marker-end="url(#arrowhead-11)" />
                <path class="svg-arrow" d="M 656 130 L 704 168" marker-end="url(#arrowhead-11)" />
              </g>

              <g class="svg-node active" data-lb-node="gslb" tabindex="0">
                <rect x="10" y="74" width="110" height="72" rx="10" />
                <text class="node-label" x="65" y="104" text-anchor="middle">GSLB / DNS</text>
                <text class="node-sub" x="65" y="123" text-anchor="middle">Выбор региона</text>
              </g>

              <g class="svg-node" data-lb-node="ecmp" tabindex="0">
                <rect x="166" y="74" width="130" height="72" rx="10" />
                <text class="node-label" x="231" y="104" text-anchor="middle">BGP ECMP</text>
                <text class="node-sub" x="231" y="123" text-anchor="middle">L3 · Stateless hash</text>
              </g>

              <g class="svg-node" data-lb-node="l4" tabindex="0">
                <rect x="342" y="74" width="138" height="72" rx="10" />
                <text class="node-label" x="411" y="104" text-anchor="middle">L4 LB (Maglev)</text>
                <text class="node-sub" x="411" y="123" text-anchor="middle">TCP/UDP · DSR / NAT</text>
              </g>

              <g class="svg-node" data-lb-node="l7" tabindex="0">
                <rect x="526" y="74" width="130" height="72" rx="10" />
                <text class="node-label" x="591" y="104" text-anchor="middle">L7 Proxy</text>
                <text class="node-sub" x="591" y="123" text-anchor="middle">Envoy / Nginx · TLS</text>
              </g>

              <g class="svg-node" data-lb-node="backends" tabindex="0">
                <rect x="708" y="24" width="102" height="48" rx="8" />
                <text class="node-label" x="759" y="52" text-anchor="middle">App Pod A</text>
                <rect x="708" y="86" width="102" height="48" rx="8" />
                <text class="node-label" x="759" y="114" text-anchor="middle">App Pod B</text>
                <rect x="708" y="148" width="102" height="48" rx="8" />
                <text class="node-label" x="759" y="176" text-anchor="middle">App Pod C</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="lbArchInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="l4-vs-l7">L4 (NAT, DSR, Maglev) против L7 (Envoy / Nginx)</h2>
      <p>Разница между L4 и L7 заключается в том, разрывает ли балансировщик TCP-соединение и читает ли прикладной протокол (HTTP, gRPC).</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>L4 (IPVS, Katran, Maglev, AWS NLB)</th>
              <th>L7 (Envoy, Nginx, HAProxy, AWS ALB)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Видимость трафика</strong></td>
              <td>Только 5-tuple (src/dst IP, src/dst port, протокол)</td>
              <td>Полный HTTP/gRPC: URL, заголовки, cookies, JWT, метод, коды ответа</td>
            </tr>
            <tr>
              <td><strong>Терминация TCP/TLS</strong></td>
              <td>Нет (сквозное соединение клиент ↔ L7/бэкенд)</td>
              <td>Да: два отдельных TCP-соединения (client ↔ proxy и proxy ↔ backend)</td>
            </tr>
            <tr>
              <td><strong>Пропускная способность одного узла</strong></td>
              <td class="mono">10–40 млн пакетов/с (XDP/DPDK), задержка &lt; 0.2 мс</td>
              <td class="mono">50–250k RPS на 32 vCPU (зависит от TLS и размера тела), задержка 1–5 мс</td>
            </tr>
            <tr>
              <td><strong>Балансировка HTTP/2 и gRPC</strong></td>
              <td>Плохая: мультиплексирует тысячи RPC в одно TCP-соединение и прибивает их к одному поду</td>
              <td>Точная: разбирает фреймы HTTP/2 и распределяет каждый отдельный RPC по разным подам</td>
            </tr>
            <tr>
              <td><strong>Типичные задачи</strong></td>
              <td>Горизонтальный вход на VIP, защита от L4-флуда, передача трафика на флот L7</td>
              <td>Маршрутизация, canary-выкатки, rate limiting, mTLS, ретраи, circuit breaking</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>NAT против DSR (Direct Server Return) и хеширование Maglev</h3>
      <p>В режиме <strong>NAT</strong> весь входящий и исходящий трафик проходит через L4-балансировщик: он переписывает адреса и держит таблицу состояний соединений (<code>conntrack</code>). Для видео, картинок и API с большими ответами исходящий трафик в 10–50 раз больше входящего, и L4 быстро упирается в сетевой интерфейс.</p>
      <p>В режиме <strong>DSR (Direct Server Return)</strong> L4-узел оборачивает входящий пакет (IP-in-IP или GRE) и пересылает его на бэкенд, на loopback-интерфейсе которого настроен тот же VIP. Бэкенд отвечает напрямую клиенту через маршрутизатор, минуя L4. Пропускная способность кластера вырастает на порядок.</p>
      <p>Но у распределённого L4 есть проблема: если перед 10 узлами L4 стоит stateless BGP ECMP, и один узел L4 перезагрузится, ECMP пересчитает хеш, и часть активных TCP-соединений попадёт на другой узел L4. Чтобы эти соединения не оборвались, <strong>Google Maglev</strong> (и Facebook Katran) используют <em>консистентное хеширование с таблицей перестановок (lookup table)</em> и локальную таблицу активных потоков. Все узлы L4 независимо вычисляют один и тот же бэкенд для 5-tuple, поэтому перенаправление пакета через соседний L4 не рвёт TCP-сессию.</p>
    </section>

    <section class="lesson-section">
      <h2 id="lb-simulator">Симулятор алгоритмов балансировки и Health Checks</h2>
      <p>Классический Round Robin считает, что все серверы одинаково быстры, а все запросы стоят одинаково. В реальности один сервер может попасть в паузу GC, деградировать по диску или принимать тяжёлые запросы. Посмотрите, как ведут себя четыре алгоритма при деградации одного узла и при массовом сбое (Panic Mode).</p>

      <div class="widget-card" id="lbSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный симулятор L7-балансировщика</div>
            <div class="widget-subtitle">Выберите алгоритм и сценарий отказа, затем прогоните пачку из 100 запросов</div>
          </div>
          <span class="badge badge-emerald" id="lbSimStatusBadge">Режим: штатная работа</span>
        </div>
        <div class="widget-body">
          <div class="calc-controls" style="margin-bottom: 14px;">
            <div class="calc-field">
              <div class="calc-field-top">
                <label>Алгоритм выбора бэкенда</label>
              </div>
              <div class="calc-presets" id="lbAlgoBar" style="margin-bottom: 0;">
                <button type="button" class="preset-btn active" data-algo="rr">Round Robin</button>
                <button type="button" class="preset-btn" data-algo="lc">Least Connections</button>
                <button type="button" class="preset-btn" data-algo="p2c">Power of Two Choices</button>
                <button type="button" class="preset-btn" data-algo="ewma">Peak EWMA</button>
              </div>
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <label>Сценарий состояния флота</label>
              </div>
              <div class="calc-presets" id="lbFaultBar" style="margin-bottom: 0;">
                <button type="button" class="preset-btn active" data-fault="slow">Pod-3 тормозит (GC 320 мс)</button>
                <button type="button" class="preset-btn" data-fault="err500">Pod-3 даёт 500 (Outlier Ejection)</button>
                <button type="button" class="preset-btn" data-fault="panic">Деградация 3 из 4 (Panic Mode)</button>
              </div>
            </div>
          </div>

          <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px;">
            <button type="button" class="btn btn-sm btn-primary" id="lbRunBurstBtn">Отправить 100 запросов</button>
            <button type="button" class="btn btn-sm btn-secondary" id="lbResetSimBtn">Сбросить счётчики</button>
          </div>

          <div id="lbBackendsGrid" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin-bottom: 14px;"></div>
          <div class="calc-metrics" id="lbSimMetrics"></div>
          <div class="calc-verdict" id="lbSimVerdict"></div>
        </div>
      </div>

      <h3>Почему Power of Two Choices (P2C) и Peak EWMA стали стандартом</h3>
      <ul>
        <li><strong>Least Connections</strong> требует знать текущее число активных запросов на каждом узле. При нескольких независимых инстансах L7 без синхронизации возникает эффект толпы (herd behavior): все прокси одновременно видят самый свободный новый под и заливают его трафиком за одну миллисекунду.</li>
        <li><strong>Power of Two Choices (P2C)</strong> выбирает <em>два случайных</em> здоровых бэкенда и отправляет запрос на менее нагруженный из них. По теореме Митценмахера такой простой выбор за <code>O(1)</code> снижает максимальную очередь с <code>O(log N / log log N)</code> до <code>O(log log N)</code> и почти полностью убирает эффект толпы между независимыми прокси.</li>
        <li><strong>Peak EWMA</strong> (экспоненциально взвешенное скользящее среднее задержки, помноженное на число активных запросов) дополнительно учитывает фактическую скорость ответа бэкенда. Если Pod-3 начал отвечать по 300 мс вместо 15 мс, но быстро рвёт соединения ошибками 500, чистый Least Connections пошлёт на него ещё больше трафика (ошибки освобождают слот быстрее всех!), а Peak EWMA + Outlier Detection мгновенно уведут с него нагрузку.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="health-drain">Health Checks, Panic Threshold и Graceful Drain без 502</h2>
      <p>Неправильно настроенные проверки здоровья и остановка подов дают больше кратковременных инцидентов, чем реальные аппаратные поломки.</p>

      <h3>Active против Passive Health Checks и ловушка «убийства всех подов»</h3>
      <ul>
        <li><strong>Active health checks:</strong> балансировщик периодически шлёт <code>GET /healthz</code> раз в 2–5 секунд. Опасная ошибка — проверять внутри <code>/healthz</code> доступность внешней БД или соседнего сервиса. Если БД моргнула на 3 секунды, все 50 подов одновременно ответят 500, балансировщик выведет из ротации весь кластер, а оркестратор начнёт их перезапускать (death spiral).</li>
        <li><strong>Passive health checks (Outlier Detection):</strong> прокси анализирует реальные пользовательские ответы. Если конкретный под выдал 5 ошибок <code>5xx</code> подряд или его p99 выбивается из медианы кластера, его временно исключают на 30 секунд.</li>
        <li><strong>Panic Threshold (Envoy):</strong> если доля здоровых подов падает ниже порога (обычно <strong>50%</strong>), балансировщик <em>отключает</em> фильтрацию и снова шлёт трафик на все узлы. Логика простая: лучше обслужить часть запросов со сбоями, чем перелить 100% трафика на 2 оставшихся пода и мгновенно добить их.</li>
      </ul>

      <h3>Почему при обычном деплое в Kubernetes проскакивают 502</h3>
      <p>При остановке пода Kubernetes делает два действия <strong>асинхронно и параллельно</strong>: отправляет процессу сигнал <code>SIGTERM</code> и рассылает обновление Endpoints в <code>kube-proxy</code> / Ingress / Envoy. Если приложение закрывает слушающий сокет мгновенно по <code>SIGTERM</code>, то ещё 1–5 секунд балансировщики (не успевшие получить свежий список endpoints) продолжают слать новые запросы на мёртвый порт и отдают клиентам <code>502 Bad Gateway</code>.</p>
      <pre><code>Правильная последовательность Graceful Shutdown:
1. Pod получает preStop hook → переводит /readyz в 503 и ждёт 5–10 сек (пропагация endpoints)
2. По истечении паузы приходит SIGTERM → сервер перестаёт принимать новые соединения
   (HTTP/1.1: Connection: close, HTTP/2: кадр GOAWAY)
3. Сервер дообрабатывает активные in-flight запросы в пределах terminationGracePeriodSeconds (30–60 сек)
4. Закрывает пулы к БД/очередям и завершается с кодом 0</code></pre>

      <div class="widget-card" id="lbLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Балансировка gRPC-сервиса на 200k RPS с деплоями 10 раз в день без 502 и перекосов»</div>
          </div>
          <span class="badge badge-violet">gRPC + Zero-Downtime</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> поставим перед подами Kubernetes ClusterIP / AWS NLB (L4) с Round Robin. Трафик распределится по всем подам автоматически.</p>
            <p><strong>Что сломается:</strong> gRPC работает поверх одного долгоживущего HTTP/2 TCP-соединения. L4 привяжет все 200k RPS от клиента к тем же старым подам. Новые поды при автоскейлинге останутся с нулевой нагрузкой, а старые упадут от перегрева CPU.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> классическая ошибка — не учтено мультиплексирование HTTP/2 на уровне L4.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> переведём балансировку на L7 (Envoy или клиентскую балансировку gRPC через xDS), включим алгоритм Least Request / P2C и добавим <code>preStop: sleep 10</code> перед <code>SIGTERM</code>.</p>
            <p><strong>Что ещё стоит продумать:</strong> как не положить сервис при одновременном переподключении тысяч клиентов, как защититься от медленного пода с 500-ками и что будет при деградации целой зоны доступности.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. Сняты главные проблемы gRPC и деплоев.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Выбирает между Envoy L7 и lookaside xDS по бюджету задержки.</strong> Для внутрикластерных 200k RPS Envoy-прокси добавит лишний сетевой хоп и ~15–20% CPU-накладных; клиентская балансировка через gRPC xDS с P2C/Peak EWMA экономит 1–2 мс и железо, но усложняет разнородные клиенты.</p>
            <p><strong>2. Контролирует жизненный цикл соединений.</strong> Настраивает <code>MAX_CONNECTION_AGE</code> (например, 5 мин + случайный jitter ±20%), чтобы соединения плавно перераспределялись на новые поды без синхронного шторма реконнектов, и отправляет двойной <code>GOAWAY</code> при дренаже.</p>
            <p><strong>3. Ограничивает радиус отказов.</strong> Включает zone-aware routing (трафик остаётся внутри своей AZ, снижая кросс-AZ egress и задержку), Outlier Detection с <code>max_ejection_percent: 30%</code> и <code>panic_threshold: 50%</code>, а также slow-start mode для свежезапущенных JVM/JIT-подов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Учтены экономика трафика между AZ, прогрев новых подов, джиттер соединений и защита от каскадного выброса узлов.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="lb-traps">5 производственных ловушек балансировки</h2>
      <div class="accordion-list" id="lbTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Парадокс Least Connections на падающем бэкенде</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> один под потерял соединение с БД и мгновенно (за 0.5 мс) отвечает <code>500 Internal Server Error</code>, тогда как здоровые поды честно работают по 40 мс. У сломанного пода число активных соединений всегда минимально — алгоритм Least Connections заливает в него 80% всего трафика кластера (blackholing).</p>
            <p><strong>Защита:</strong> всегда комбинируйте Least Connections / P2C с пассивным Outlier Detection по доле 5xx-ошибок.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Исчерпание ephemeral ports и таблицы conntrack на L4/L7 NAT</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> между одним IP L7-прокси и одним IP бэкенда на порт 8080 можно открыть не более ~28 000–60 000 исходящих TCP-портов. Без HTTP keep-alive сокеты застревают в <code>TIME_WAIT</code> на 60 секунд, и на 1 000 RPS на бэкенд порты заканчиваются.</p>
            <p><strong>Защита:</strong> включайте persistent connection pools (HTTP/1.1 keep-alive или HTTP/2) от L7 к бэкендам, расширяйте <code>ip_local_port_range</code> и мониторьте заполнение <code>nf_conntrack_count</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Холодный старт (Cold Start) нового пода под полным трафиком</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при автоскейлинге JVM/Python-под сразу получает 100% доли трафика до прогрева JIT, локального кэша и пулов БД. Его p99 улетает в секунды, проба <code>liveness</code> не успевает ответить, и Kubernetes убивает его в цикле.</p>
            <p><strong>Защита:</strong> используйте Envoy <code>slow_start_config</code> (плавный рост веса нового узла за 30–60 секунд) и прогревайте пулы до перевода <code>/readyz</code> в 200.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Рассинхронизация TLS Session Ticket Keys в кластере L7</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> каждый узел Nginx/Envoy генерирует свои ключи TLS-сессий локально. При повторном визите клиент попадает на другой L7-узел, TLS resumption не срабатывает, и серверы тратят лишний CPU и +1 RTT на полный TLS handshake.</p>
            <p><strong>Защита:</strong> синхронно ротируйте общие ключи TLS Session Ticket между всеми узлами L7-кластера (каждый час, с хранением предыдущего ключа только на расшифровку).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Sticky Sessions по IP офиса (NAT)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> привязка сессий по клиентскому IP (<code>ip_hash</code>) отправляет десятки тысяч пользователей мобильного оператора за CGNAT на один-единственный бэкенд.</p>
            <p><strong>Защита:</strong> выносите состояние сессий в Redis/JWT и делайте бэкенды stateless; если аффинность действительно нужна (локальный кэш, WebSocket), балансируйте по консистентному хешу <code>user_id</code> или signed cookie на L7.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="lb-quiz">Проверка решений: 6 сценариев по балансировке</h2>
      <div class="widget-card" id="lbQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по L4/L7 балансировке и отказам</div>
            <div class="widget-subtitle">6 практических задач с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="lbQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="lbQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="lb-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проверьте настройки балансировки одного из ваших сервисов по четырём пунктам:</p>
      <ol>
        <li>Что проверяет ваш <code>/readyz</code> и <code>/healthz</code>? Может ли краткий сбой внешней БД вывести все поды из балансировщика одновременно?</li>
        <li>Настроен ли у подов <code>preStop</code>-интервал перед <code>SIGTERM</code> и соответствует ли он времени обновления endpoints в вашем Ingress/L7?</li>
        <li>Какой алгоритм балансировки включён (Round Robin, Least Request, P2C) и есть ли пассивный Outlier Detection с ограничением <code>max_ejection</code>?</li>
        <li>Если используется gRPC или HTTP/2 внутри кластера, как именно балансируются отдельные RPC между подами при автоскейлинге?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="lbPracticeNotesBtn">Открыть заметки для аудита балансировщика</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Eisenbud et al. — «Maglev: A Fast and Reliable Software Network Load Balancer» (Google, NSDI 2016)</strong> — как устроен программный L4-балансировщик с консистентным хешированием без общей таблицы сессий.</li>
        <li><strong>Envoy Proxy Architecture Documentation</strong> — разделы Load Balancing (P2C, Least Request, Slow Start), Outlier Detection и Panic Threshold.</li>
        <li><strong>Michael Mitzenmacher — «The Power of Two Choices in Randomized Load Balancing» (2001)</strong> — математика того, почему выбор из двух случайных серверов экспоненциально уменьшает перекос очередей.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Tiered LB SVG Inspector */
    const archNodes = {
      gslb: {
        title: 'GSLB / GeoDNS (Глобальный уровень)',
        latency: '0–45 мс (кэшируется)',
        role: 'Направляет пользователя в ближайший здоровый регион или дата-центр на основе географии, задержки и состояния региональных кластеров.',
        failure: 'Не видит перегрузку отдельных серверов и медленно переключает трафик при аварии из-за TTL и кэшей ISP.',
        mitigation: 'Короткий TTL (30–60 с), кворумные проверки из разных регионов, сочетание с Anycast на периметре.'
      },
      ecmp: {
        title: 'BGP ECMP (Equal-Cost Multi-Path, L3)',
        latency: '< 0.05 мс (аппаратный ASIC)',
        role: 'Аппаратные маршрутизаторы дата-центра делят входящие пакеты на один VIP между десятками программных L4-балансировщиков по хешу 5-tuple.',
        failure: 'При выпадении одного узла L4 классический ECMP-хеш (hash % N) перетасовывает почти все потоки и рвёт TCP-соединения.',
        mitigation: 'За ECMP ставят L4-узлы с консистентным хешированием Maglev, чтобы пакет, попавший на другой L4, всё равно ушёл на тот же L7-прокси.'
      },
      l4: {
        title: 'L4 Балансировщик (Maglev / Katran / IPVS)',
        latency: '0.1–0.3 мс · до 10–40 Mpps на узел',
        role: 'Обрабатывает пакеты на уровне TCP/UDP без расшифровки TLS, держит высокую полосу, гасит L4-флуд и распределяет TCP-соединения по пулу L7-прокси.',
        failure: 'В режиме NAT упирается в исходящую полосу и размер таблицы conntrack; не умеет балансировать отдельные RPC внутри одного HTTP/2 соединения.',
        mitigation: 'Использование DSR (Direct Server Return) для отдачи ответов напрямую, eBPF/XDP-ускорение и передача трафика на слой L7.'
      },
      l7: {
        title: 'L7 Прокси (Envoy / Nginx / HAProxy)',
        latency: '1–5 мс (терминация TLS + маршрутизация)',
        role: 'Терминирует TLS и HTTP/2/3, маршрутизирует по URL/заголовкам, применяет rate limiting, P2C/Peak EWMA, ретраи, circuit breaking и сбор метрик.',
        failure: 'Тяжёлый по CPU (TLS и парсинг); агрессивные ретраи с L7 при деградации бэкендов легко вызывают retry storm и добивают кластер.',
        mitigation: 'Горизонтальный автоскейлинг флота L7, бюджет ретраев (retry budget ≤ 10–20%), Outlier Detection и Panic Threshold.'
      },
      backends: {
        title: 'Пул приложений (App Pods / Stateless Backends)',
        latency: '5–80 мс (бизнес-логика + БД)',
        role: 'Исполняют бизнес-логику, управляют локальным graceful shutdown и отдают честные сигналы готовности (/readyz).',
        failure: 'Немедленный выход по SIGTERM даёт всплеск 502; проверка внешней БД внутри readiness-пробы выводит из балансировки сразу весь флот.',
        mitigation: 'Shallow health checks, preStop пауза на время распространения endpoints, GOAWAY и slow-start прогрев новых подов.'
      }
    };

    const archInspector = rootEl.querySelector('#lbArchInspector');
    const archSvgNodes = rootEl.querySelectorAll('[data-lb-node]');

    function renderArchNode(key) {
      const info = archNodes[key];
      if (!info || !archInspector) return;
      archSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.lbNode === key));
      archInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Узкое место / сбой</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Как защищают в продакшене</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    archSvgNodes.forEach((n) => {
      n.addEventListener('click', () => renderArchNode(n.dataset.lbNode));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderArchNode(n.dataset.lbNode);
        }
      });
    });
    renderArchNode('gslb');

    /* 2. L4/L7 Algorithm & Health-Check Simulator */
    let simAlgo = 'rr';
    let simFault = 'slow';
    let rrCursor = 0;

    function createInitialBackends(fault) {
      if (fault === 'slow') {
        return [
          { id: 'Pod-1', baseMs: 18, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 18, consecErr: 0 },
          { id: 'Pod-2', baseMs: 20, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 20, consecErr: 0 },
          { id: 'Pod-3', baseMs: 320, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 40, consecErr: 0, note: 'GC паузы / медленный диск' },
          { id: 'Pod-4', baseMs: 19, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 19, consecErr: 0 }
        ];
      }
      if (fault === 'err500') {
        return [
          { id: 'Pod-1', baseMs: 22, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 22, consecErr: 0 },
          { id: 'Pod-2', baseMs: 24, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 24, consecErr: 0 },
          { id: 'Pod-3', baseMs: 1.5, errRate: 0.95, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 25, consecErr: 0, note: 'Быстрые 500 (упала связь с БД)' },
          { id: 'Pod-4', baseMs: 21, errRate: 0, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 21, consecErr: 0 }
        ];
      }
      // panic mode: 3 out of 4 failing health checks
      return [
        { id: 'Pod-1', baseMs: 35, errRate: 0.05, healthy: true, reqs: 0, errs: 0, inflight: 0, ewma: 35, consecErr: 0, note: 'Единственный здоровый' },
        { id: 'Pod-2', baseMs: 95, errRate: 0.35, healthy: false, reqs: 0, errs: 0, inflight: 0, ewma: 95, consecErr: 5, note: 'Деградирует (35% 5xx)' },
        { id: 'Pod-3', baseMs: 110, errRate: 0.4, healthy: false, reqs: 0, errs: 0, inflight: 0, ewma: 110, consecErr: 5, note: 'Деградирует (40% 5xx)' },
        { id: 'Pod-4', baseMs: 90, errRate: 0.3, healthy: false, reqs: 0, errs: 0, inflight: 0, ewma: 90, consecErr: 5, note: 'Деградирует (30% 5xx)' }
      ];
    }

    let backends = createInitialBackends(simFault);
    let latencies = [];
    let totalReqs = 0;
    let totalErrs = 0;
    let panicTriggered = false;

    const algoBtns = rootEl.querySelectorAll('#lbAlgoBar .preset-btn');
    const faultBtns = rootEl.querySelectorAll('#lbFaultBar .preset-btn');
    const backendsGrid = rootEl.querySelector('#lbBackendsGrid');
    const simMetrics = rootEl.querySelector('#lbSimMetrics');
    const simVerdict = rootEl.querySelector('#lbSimVerdict');
    const simBadge = rootEl.querySelector('#lbSimStatusBadge');

    function resetSim() {
      backends = createInitialBackends(simFault);
      latencies = [];
      totalReqs = 0;
      totalErrs = 0;
      rrCursor = 0;
      panicTriggered = false;
      runBurst(100);
    }

    function pickBackend(pool) {
      if (simAlgo === 'rr') {
        const chosen = pool[rrCursor % pool.length];
        rrCursor += 1;
        return chosen;
      }
      if (simAlgo === 'lc') {
        // Least connections with rotating tie-breaker so equal inflight spreads across pods
        const start = rrCursor % pool.length;
        rrCursor += 1;
        let best = pool[start];
        for (let offset = 1; offset < pool.length; offset += 1) {
          const candidate = pool[(start + offset) % pool.length];
          if (candidate.inflight < best.inflight - 0.001) best = candidate;
        }
        return best;
      }
      if (simAlgo === 'p2c') {
        if (pool.length === 1) return pool[0];
        const aIdx = Math.floor(Math.random() * pool.length);
        let bIdx = Math.floor(Math.random() * (pool.length - 1));
        if (bIdx >= aIdx) bIdx += 1;
        return pool[aIdx].inflight <= pool[bIdx].inflight ? pool[aIdx] : pool[bIdx];
      }
      // Peak EWMA with P2C sampling
      if (pool.length === 1) return pool[0];
      const aIdx = Math.floor(Math.random() * pool.length);
      let bIdx = Math.floor(Math.random() * (pool.length - 1));
      if (bIdx >= aIdx) bIdx += 1;
      const costA = pool[aIdx].ewma * (pool[aIdx].inflight + 1);
      const costB = pool[bIdx].ewma * (pool[bIdx].inflight + 1);
      return costA <= costB ? pool[aIdx] : pool[bIdx];
    }

    function runBurst(count) {
      // Inter-arrival dt = 4 ms (~250 RPS across 4 pods):
      // healthy pods (18-24 ms) drain ~0.2 req/tick and hold steady inflight;
      // slow pod (320 ms) drains 0.0125 req/tick and builds a queue;
      // fast-500 pod (1.5 ms) drains >1 req/tick back to 0 -> classic LC blackholing!
      const interArrivalMs = 4;
      for (let i = 0; i < count; i += 1) {
        backends.forEach((b) => {
          const drain = interArrivalMs / b.baseMs;
          b.inflight = Math.max(0, b.inflight - drain);
        });

        // Outlier detection works for p2c & ewma; for plain rr/lc show the classic trap when err500
        const healthyList = backends.filter((b) => b.healthy);
        const healthyRatio = healthyList.length / backends.length;
        let pool;
        if (healthyRatio < 0.5) {
          panicTriggered = true;
          pool = backends; // Envoy Panic Mode: route to all nodes to prevent total collapse
        } else {
          panicTriggered = false;
          pool = healthyList;
        }

        const target = pickBackend(pool);
        target.reqs += 1;
        target.inflight += 1;
        totalReqs += 1;

        const isErr = Math.random() < target.errRate;
        // Queueing delay if inflight grows
        const reqLatency = isErr
          ? target.baseMs
          : target.baseMs + Math.max(0, target.inflight - 2) * 8;

        latencies.push(reqLatency);

        if (isErr) {
          target.errs += 1;
          totalErrs += 1;
          target.consecErr += 1;
          // Penalty in EWMA for 5xx so Peak EWMA avoids fast-failing pods
          target.ewma = target.ewma * 0.6 + 600 * 0.4;
          // Passive Outlier Ejection kicks in for P2C and EWMA after 5 consecutive 5xx
          if ((simAlgo === 'p2c' || simAlgo === 'ewma') && simFault === 'err500' && target.consecErr >= 5) {
            target.healthy = false;
          }
        } else {
          target.consecErr = 0;
          target.ewma = target.ewma * 0.75 + reqLatency * 0.25;
        }
      }
      renderSim();
    }

    function renderSim() {
      algoBtns.forEach((b) => b.classList.toggle('active', b.dataset.algo === simAlgo));
      faultBtns.forEach((b) => b.classList.toggle('active', b.dataset.fault === simFault));

      if (simBadge) {
        if (panicTriggered) {
          simBadge.className = 'badge badge-rose';
          simBadge.textContent = 'PANIC MODE: здоровых < 50%';
        } else if (backends.some((b) => !b.healthy)) {
          simBadge.className = 'badge badge-amber';
          simBadge.textContent = 'Outlier Ejection активен';
        } else {
          simBadge.className = 'badge badge-emerald';
          simBadge.textContent = 'Все узлы в ротации';
        }
      }

      if (backendsGrid) {
        backendsGrid.innerHTML = backends
          .map((b) => {
            const share = totalReqs ? Math.round((b.reqs / totalReqs) * 100) : 0;
            const statusTag = !b.healthy
              ? panicTriggered
                ? '<span class="badge badge-amber">Panic Route</span>'
                : '<span class="badge badge-rose">Ejected</span>'
              : b.baseMs > 100
              ? '<span class="badge badge-amber">Медленный</span>'
              : '<span class="badge badge-emerald">Healthy</span>';
            return `
              <div class="inspector-cell">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                  <strong>${b.id}</strong>
                  ${statusTag}
                </div>
                <div style="font-size: 12.5px; color: var(--text-secondary); margin-bottom: 6px;">
                  Запросов: <strong class="mono">${b.reqs} (${share}%)</strong> · Ошибок 5xx: <strong class="mono">${b.errs}</strong> · EWMA: <strong class="mono">${Math.round(b.ewma)} мс</strong>
                </div>
                <div style="height: 6px; border-radius: 99px; background: var(--bg-subtle); overflow: hidden;">
                  <div style="height: 100%; width: ${Math.min(100, share)}%; background: ${b.errs > 10 || b.baseMs > 100 ? 'var(--rose)' : 'var(--accent)'};"></div>
                </div>
                ${b.note ? `<div style="font-size: 11.5px; color: var(--text-muted); margin-top: 5px;">${b.note}</div>` : ''}
              </div>
            `;
          })
          .join('');
      }

      const sorted = [...latencies].sort((a, b) => a - b);
      const p50 = sorted.length ? sorted[Math.floor(sorted.length * 0.5)] : 0;
      const p99 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] : 0;
      const errPct = totalReqs ? ((totalErrs / totalReqs) * 100).toFixed(1) : '0.0';

      if (simMetrics) {
        simMetrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Медиана задержки (p50)</div>
            <div class="metric-value">${Math.round(p50)} мс</div>
            <div class="metric-hint">всего запросов: ${totalReqs}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Хвостовая задержка (p99)</div>
            <div class="metric-value">${Math.round(p99)} мс</div>
            <div class="metric-hint">чувствительна к медленному поду</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Доля ошибок 5xx</div>
            <div class="metric-value">${errPct}%</div>
            <div class="metric-hint">${totalErrs} сбойных ответов</div>
          </div>
        `;
      }

      if (simVerdict) {
        let msg = '';
        if (simFault === 'slow') {
          if (simAlgo === 'rr') {
            msg = 'Round Robin упорно шлёт 25% запросов в тормозящий Pod-3. Очередь на нём растёт, и p99 всего сервиса взлетает выше 350 мс.';
          } else if (simAlgo === 'lc') {
            msg = 'Least Connections видит накопление активных запросов на Pod-3 и автоматически снижает его долю, но на нескольких прокси без синхронизации даёт всплески на свежих подах.';
          } else if (simAlgo === 'p2c') {
            msg = 'Power of Two Choices удерживает долю медленного Pod-3 низкой без глобальной синхронизации состояния между балансировщиками.';
          } else {
            msg = 'Peak EWMA быстрее всех замечает рост задержки на Pod-3 и переносит почти весь трафик на быстрые узлы, удерживая p99 минимальным.';
          }
        } else if (simFault === 'err500') {
          if (simAlgo === 'lc') {
            msg = 'Ловушка blackholing! Pod-3 отвечает ошибкой 500 за 1.5 мс, его счётчик активных соединений всегда около нуля, и Least Connections без Outlier Detection сливает в него львиную долю трафика.';
          } else if (simAlgo === 'rr') {
            msg = 'Без пассивного Outlier Detection Round Robin продолжает отдавать четверть пользователей сломанному поду (около 24% ошибок).';
          } else {
            msg = 'Пассивный Outlier Detection после 5 подряд 5xx временно исключает Pod-3 из пула (Ejected), сбивая процент ошибок к единицам процентов.';
          }
        } else {
          msg = 'Сработал Envoy Panic Threshold: здоровым остался только 1 под из 4 (25% < 50%). Чтобы не убить последний живой узел 4-кратной перегрузкой, балансировщик игнорирует статус health checks и размазывает нагрузку по всем 4 подам.';
        }
        simVerdict.innerHTML = `<strong>Наблюдение симулятора:</strong> ${msg}`;
      }
    }

    algoBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        simAlgo = btn.dataset.algo;
        resetSim();
      });
    });
    faultBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        simFault = btn.dataset.fault;
        resetSim();
      });
    });

    const runBtn = rootEl.querySelector('#lbRunBurstBtn');
    const resetBtn = rootEl.querySelector('#lbResetSimBtn');
    if (runBtn) runBtn.addEventListener('click', () => runBurst(100));
    if (resetBtn) resetBtn.addEventListener('click', resetSim);
    resetSim();

    /* 3. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#lbLevelsWidget');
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
    rootEl.querySelectorAll('#lbTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Сервис принимает 150k gRPC RPS. После масштабирования с 10 до 20 подов за L4-балансировщиком новые 10 подов почти не получают трафика. Почему?',
        options: [
          'gRPC мультиплексирует все вызовы в долгоживущие HTTP/2 соединения, которые L4 привязывает к старым подам на уровне TCP',
          'L4-балансировщик не поддерживает протокол TCP',
          'Новые поды не прошли DNS-резолвинг',
          'В gRPC отключён алгоритм Round Robin'
        ],
        answer: 0,
        explanation: 'L4 видит только открытие TCP-соединения. Пока клиент держит открытый HTTP/2 канал к старому поду, L4 не перенаправит отдельные RPC на новые поды. Нужна L7-балансировка (Envoy) или клиентский xDS + MAX_CONNECTION_AGE.'
      },
      {
        q: '2. Один из 10 бэкендов потерял связь с базой и отвечает 500 за 1 мс (здоровые работают 50 мс). Включён Least Connections без Outlier Detection. Что произойдёт?',
        options: [
          'Нагрузка равномерно поделится по 10% на каждый узел',
          'Балансировщик сам переключится в режим DSR',
          'Сломанный бэкенд перетянет на себя основную часть трафика (blackholing), потому что быстрее всех освобождает соединения',
          'Ошибки останутся строго на уровне 10%'
        ],
        answer: 2,
        explanation: 'Узел, мгновенно отдающий 500, всегда имеет минимальное число активных соединений. Least Connections без проверки кодов ответа (Outlier Detection) или штрафа ошибок в EWMA превращает локальную поломку одного узла в массовую аварию.'
      },
      {
        q: '3. Зачем в Envoy существует механизм Panic Threshold (обычно 50%)?',
        options: [
          'Чтобы полностью выключить балансировщик при росте нагрузки',
          'Чтобы автоматически перезапускать Kubernetes-кластер',
          'Чтобы принудительно включить сжатие gzip',
          'Чтобы при провале health checks более чем у половины флота прекратить исключать узлы и не добить оставшиеся поды многократной перегрузкой'
        ],
        answer: 3,
        explanation: 'Если 8 из 10 подов выглядят нездоровыми, перенаправление 100% трафика на оставшиеся 2 пода гарантированно уронит и их (каскадный отказ). В Panic Mode прокси распределяет трафик по всем узлам, давая шанс выжить.'
      },
      {
        q: '4. Чем режим DSR (Direct Server Return) на L4-балансировщике выгоден для видео- или медиа-сервиса?',
        options: [
          'Он позволяет инспектировать HTTP-заголовки и куки',
          'Исходящие ответы (гигабиты медиа) уходят от бэкендов напрямую клиенту, минуя сетевой интерфейс L4-балансировщика',
          'Он автоматически шифрует трафик через mTLS',
          'Он устраняет необходимость в BGP ECMP'
        ],
        answer: 1,
        explanation: 'Входящий HTTP-запрос весит сотни байт, а ответ — мегабайты. DSR пропускает через L4 только входящие пакеты, снимая узкое место по исходящей полосе (egress) балансировщика.'
      },
      {
        q: '5. Во время rolling-деплоя в Kubernetes каждый раз проскакивают короткие всплески 502 Bad Gateway, хотя код приложения обрабатывает SIGTERM. Что наиболее вероятно забыли?',
        options: [
          'Добавить задержку в preStop hook (например, 5–10 с), пока обновлённые Endpoints доезжают до kube-proxy и Ingress/Envoy',
          'Увеличить размер MTU на сетевой карте',
          'Переключить балансировщик с L7 на L4',
          'Отключить keep-alive на клиентах'
        ],
        answer: 0,
        explanation: 'Удаление пода из Endpoints и отправка SIGTERM происходят асинхронно. Без паузы preStop сервер закрывает сокет раньше, чем все балансировщики перестанут слать ему новые запросы.'
      },
      {
        q: '6. Зачем Google Maglev использует собственную таблицу консистентного хеширования за маршрутизатором BGP ECMP?',
        options: [
          'Чтобы заменить DNS в интернете',
          'Чтобы кэшировать статические картинки в памяти маршрутизатора',
          'Чтобы при отказе одного L4-узла и перераспределении пакетов через ECMP другой L4-узел отправил тот же TCP-поток на тот же бэкенд без обрыва сессии',
          'Чтобы обойти ограничение в 65 535 портов TCP'
        ],
        answer: 2,
        explanation: 'Без согласованного хеширования смена L4-узла после сбоя ECMP отправила бы пакеты существующего TCP-соединения на другой бэкенд, что вызвало бы TCP RST и обрыв всех клиентских сессий.'
      }
    ];

    const quizContainer = rootEl.querySelector('#lbQuizContainer');
    const quizResetBtn = rootEl.querySelector('#lbQuizResetBtn');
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
    const notesBtn = rootEl.querySelector('#lbPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
