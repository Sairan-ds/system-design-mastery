window.SD_LESSONS['44-resilience-patterns'] = {
  lead: 'Устойчивая система не обещает, что узлы перестанут падать: она жёстко ограничивает радиус поражения и выбирает, какую часть нагрузки отбросить первой, чтобы критический путь продолжал работать.',
  html: `
    <section class="lesson-section">
      <h2 id="timeouts-deadlines">Таймауты и проброс дедлайнов (Deadline Propagation)</h2>
      <p>Любой сетевой вызов без явного таймаута — мина замедленного действия. Но одних локальных таймаутов мало: если у API Gateway таймаут 1 000 мс, у сервиса A — 800 мс, а у сервиса B — 800 мс, то при медленном A (900 мс) сервис B получит запрос уже после того, как клиент получил ошибку 504, и честно потратит ещё 800 мс CPU и блокировок БД впустую.</p>
      <p>В продакшене передают <strong>абсолютный оставшийся бюджет времени (Deadline Propagation)</strong> — в gRPC это встроенный заголовок <code>grpc-timeout</code>. Каждый узел перед стартом работы проверяет: «осталось ли больше минимально необходимого времени (например, 30 мс)?». Если нет, запрос немедленно отклоняется ещё до похода в базу, обрывая цепочку бесполезной работы.</p>
    </section>

    <section class="lesson-section">
      <h2 id="pattern-selector">Интерактивный выборщик паттернов живучести</h2>
      <p>На интервью и в RFC паттерны часто путают: ставят Rate Limiter вместо Load Shedding или Circuit Breaker вместо Bulkhead. Переключайте механизмы ниже, чтобы увидеть, какую именно аварию каждый из них останавливает и где ломается при неправильной настройке.</p>

      <div class="widget-card" id="resilienceSelectorWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Матрица паттернов живучести: механика, формула и ловушки</div>
            <div class="widget-subtitle">Выберите паттерн для детального разбора уровня Staff</div>
          </div>
          <span class="badge badge-accent">6 механизмов защиты</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist" id="resTabs">
            <button type="button" class="tab-btn active" data-pat="cb">Circuit Breaker</button>
            <button type="button" class="tab-btn" data-pat="bulkhead">Bulkhead</button>
            <button type="button" class="tab-btn" data-pat="acl">Adaptive Concurrency</button>
            <button type="button" class="tab-btn" data-pat="shed">Priority Load Shedding</button>
            <button type="button" class="tab-btn" data-pat="shuffle">Shuffle Sharding</button>
            <button type="button" class="tab-btn" data-pat="cell">Cell Architecture</button>
          </div>
          <div id="resDetail"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="adaptive-shedding">Adaptive Concurrency Limits и приоритетный Load Shedding</h2>
      <p>Статические лимиты RPS («пропускать не больше 2 000 RPS») плохо защищают реальные сервисы: один тяжёлый запрос может стоить в 20 раз дороже лёгкого, а при деградации БД сервер ляжет уже на 400 RPS. Вместо статического RPS используют <strong>закон Литтла</strong> (<code>Limit = Throughput × RTT</code>) и алгоритмы из TCP congestion control (<strong>Netflix Concurrency Limits — Vegas / Gradient</strong>):</p>
      <ul>
        <li>Сервис непрерывно измеряет минимальную задержку без очереди (<code>RTT_noLoad</code>) и текущую задержку (<code>RTT_actual</code>).</li>
        <li>Пока <code>RTT_actual ≈ RTT_noLoad</code>, лимит параллельных запросов (in-flight concurrency) плавно растёт (Additive Increase).</li>
        <li>Как только задержка начинает расти (появилась очередь!), лимит быстро снижается (Multiplicative Decrease), не давая системе войти в зону перегруза.</li>
      </ul>

      <h3>Load Shedding: кого отбрасывать первым</h3>
      <p><strong>Rate Limiting</strong> защищает квоту конкретного клиента («не более 100 RPS на API-ключ»). <strong>Load Shedding</strong> защищает выживание самого сервера, когда суммарный легитимный трафик превысил доступную ёмкость. Отбрасывать запросы случайно — ошибка: вы потеряете платёж ради загрузки аватарки. Каждый запрос на периметре получает класс критичности:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Класс</th>
              <th>Примеры операций</th>
              <th>Порог сброса (загрузка)</th>
              <th>Поведение при сбросе</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><span class="badge badge-rose">Tier-0 · Critical</span></td>
              <td>Оплата, подтверждение заказа, авторизация, аварийные алерты</td>
              <td class="mono">Сбрасывается последним (&gt; 98%)</td>
              <td>Максимум ресурсов, короткие очереди, LIFO при экстремальном пике.</td>
            </tr>
            <tr>
              <td><span class="badge badge-amber">Tier-1 · Important</span></td>
              <td>Поиск каталога, карточка товара, статус доставки</td>
              <td class="mono">&gt; 85%</td>
              <td>Частичная деградация (отдача из кэша с небольшим stale).</td>
            </tr>
            <tr>
              <td><span class="badge badge-accent">Tier-2 · Best Effort</span></td>
              <td>Персональные рекомендации, история просмотров, аналитика</td>
              <td class="mono">&gt; 70%</td>
              <td>Мгновенный отказ 503 или пустой блок без ретраев клиента.</td>
            </tr>
            <tr>
              <td><span class="badge">Tier-3 · Background</span></td>
              <td>Экспорт отчётов, переиндексация, массовые рассылки</td>
              <td class="mono">&gt; 55%</td>
              <td>Постановка на паузу до спада пика.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="shuffle-calculator">Shuffle Sharding: комбинаторика против «шумного соседа»</h2>
      <p>Представьте мультитенантный сервис на 16 воркерах. Если все клиенты делят общий пул, один «ядовитый» клиент (poison pill, шлёт тяжёлые запросы или бажный payload, роняющий процесс) положит <strong>100%</strong> клиентов. Если разбить флот на 4 статических шарда по 4 воркера, «ядовитый» клиент положит <strong>25%</strong> остальных клиентов, попавших с ним на один шард.</p>
      <p><strong>Shuffle Sharding</strong> (активно применяется в AWS Route 53 и SQS) выдаёт каждому клиенту виртуальный шард из <code>k</code> случайных воркеров из общего пула <code>N</code>. Например, при <code>N = 16</code> и <code>k = 2</code> существует <code>C(16, 2) = 120</code> уникальных пар. Если один клиент положил оба своих воркера, шанс, что другой случайный клиент имеет <em>ровно ту же пару</em> и полностью потеряет сервис, равен всего <strong>1 из 120 (0.83%)</strong> — у всех остальных хотя бы один воркер остаётся живым!</p>

      <div class="widget-card" id="shuffleWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор Shuffle Sharding и Cell-изоляции</div>
            <div class="widget-subtitle">Сравните радиус поражения от «ядовитого» тенанта при общем пуле, обычном шардинге и Shuffle Sharding</div>
          </div>
          <span class="badge badge-emerald">Комбинаторика изоляции</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="shufflePresets">
            <button type="button" class="preset-btn" data-preset="small">Малый флот (8 воркеров, k=2)</button>
            <button type="button" class="preset-btn" data-preset="aws">Стандарт (16 воркеров, k=2)</button>
            <button type="button" class="preset-btn" data-preset="r53">Уровень Route 53 (32 воркера, k=4)</button>
            <button type="button" class="preset-btn" data-preset="multi">Два токсичных соседа (N=24, k=3)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="shN">Всего воркеров в ячейке (N)</label>
                <span class="calc-field-val" id="shNVal"></span>
              </div>
              <input type="range" id="shN" min="8" max="64" step="4" value="16" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="shK">Воркеров на одного тенанта (k)</label>
                <span class="calc-field-val" id="shKVal"></span>
              </div>
              <input type="range" id="shK" min="2" max="4" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="shBad">Число «ядовитых» тенантов одновременно</label>
                <span class="calc-field-val" id="shBadVal"></span>
              </div>
              <input type="range" id="shBad" min="1" max="3" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="shCells">Число независимых ячеек (Cells)</label>
                <span class="calc-field-val" id="shCellsVal"></span>
              </div>
              <input type="range" id="shCells" min="1" max="16" step="1" value="4" />
            </div>
          </div>

          <div class="calc-metrics" id="shMetrics"></div>
          <div class="calc-verdict" id="shVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cell-architecture">Клеточная архитектура (Cell-Based Architecture)</h2>
      <p>Даже идеальный Shuffle Sharding на уровне stateless-воркеров не спасёт, если все они ходят в одну общую базу данных, один кластер Kafka и один Redis. При достижении крупного масштаба компании (AWS, Slack, Shopify, DoorDash) переходят к <strong>Cell-Based Architecture</strong>: вся система копируется в виде независимых полных стеков («ячеек»), каждая из которых обслуживает фиксированный срез пользователей (например, 5–10% аудитории) и имеет собственный жёсткий потолок размера.</p>
      <p>Нажмите на узлы схемы, чтобы разобрать требования к тонкому маршрутизатору ячеек и изоляции Control Plane.</p>

      <div class="widget-card" id="cellDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Клеточная архитектура с изоляцией радиуса поражения</div>
            <div class="widget-subtitle">Кликните по компоненту, чтобы увидеть требования к изоляции и риски утечки общего состояния</div>
          </div>
          <span class="badge badge-emerald">Blast Radius ≤ 1 / N</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 285" role="img" aria-label="Схема клеточной архитектуры с тонким маршрутизатором, независимыми ячейками и изолированным Control Plane">
              <defs>
                <marker id="arrow-44" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <path class="svg-arrow" d="M 320 68 L 135 128" marker-end="url(#arrow-44)" />
                <path class="svg-arrow" d="M 410 88 L 410 128" marker-end="url(#arrow-44)" />
                <path class="svg-arrow" d="M 500 68 L 685 128" marker-end="url(#arrow-44)" />
                <!-- Control plane wave deployment -->
                <path class="svg-arrow" d="M 110 56 L 260 56" marker-end="url(#arrow-44)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 560 56 L 710 56" marker-end="url(#arrow-44)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node" data-node="control" tabindex="0">
                <rect x="12" y="20" width="170" height="66" rx="10" />
                <text class="node-label" x="97" y="48" text-anchor="middle">Control Plane</text>
                <text class="node-sub" x="97" y="67" text-anchor="middle">Wave Deploy: Cell 1→N</text>
              </g>

              <g class="svg-node active" data-node="cellrouter" tabindex="0">
                <rect x="262" y="20" width="296" height="66" rx="10" />
                <text class="node-label" x="410" y="48" text-anchor="middle">Thin Stateless Cell Router</text>
                <text class="node-sub" x="410" y="67" text-anchor="middle">tenant_id → Cell ID (без БД!)</text>
              </g>

              <g class="svg-node" data-node="canary" tabindex="0">
                <rect x="634" y="20" width="194" height="66" rx="10" />
                <text class="node-label" x="731" y="48" text-anchor="middle">Canary &amp; Evacuator</text>
                <text class="node-sub" x="731" y="67" text-anchor="middle">Автостоп выката</text>
              </g>

              <!-- Cells Row -->
              <g class="svg-node" data-node="cell1" tabindex="0">
                <rect x="14" y="130" width="244" height="136" rx="12" />
                <text class="node-label" x="136" y="156" text-anchor="middle">Cell 1 (Тенанты A–G)</text>
                <text class="node-sub" x="136" y="178" text-anchor="middle">L7 + Priority Load Shedder</text>
                <text class="node-sub" x="136" y="198" text-anchor="middle">App Bulkheads + Shuffle Pool</text>
                <text class="node-sub" x="136" y="218" text-anchor="middle">Свой Redis + Своя Primary DB</text>
                <text class="node-sub" x="136" y="242" text-anchor="middle" style="fill: var(--emerald);">Статус: Healthy (0% ошибок)</text>
              </g>

              <g class="svg-node" data-node="cell2" tabindex="0">
                <rect x="292" y="130" width="244" height="136" rx="12" />
                <text class="node-label" x="414" y="156" text-anchor="middle">Cell 2 (Тенанты H–P)</text>
                <text class="node-sub" x="414" y="178" text-anchor="middle">L7 + Priority Load Shedder</text>
                <text class="node-sub" x="414" y="198" text-anchor="middle">App Bulkheads + Shuffle Pool</text>
                <text class="node-sub" x="414" y="218" text-anchor="middle">Свой Redis + Своя Primary DB</text>
                <text class="node-sub" x="414" y="242" text-anchor="middle" style="fill: var(--rose);">Сбой / Bad Config (изолирован!)</text>
              </g>

              <g class="svg-node" data-node="celln" tabindex="0">
                <rect x="570" y="130" width="256" height="136" rx="12" />
                <text class="node-label" x="698" y="156" text-anchor="middle">Cell N (Тенанты Q–Z)</text>
                <text class="node-sub" x="698" y="178" text-anchor="middle">L7 + Priority Load Shedder</text>
                <text class="node-sub" x="698" y="198" text-anchor="middle">App Bulkheads + Shuffle Pool</text>
                <text class="node-sub" x="698" y="218" text-anchor="middle">Свой Redis + Своя Primary DB</text>
                <text class="node-sub" x="698" y="242" text-anchor="middle" style="fill: var(--emerald);">Статус: Healthy (0% ошибок)</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="cellInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="resLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: один крупный B2B-клиент запускает тяжёлые выгрузки и регулярно роняет общую платформу для 5 000 остальных клиентов</div>
          </div>
          <span class="badge badge-violet">Кейс: Шумный сосед</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> ставит общий rate limit «100 RPS на каждого клиента» и увеличивает размер сервера базы данных в 2 раза.</p>
            <p><strong>Что сломается:</strong> тяжёлая аналитическая выгрузка кладёт БД уже на 5 RPS — лимит по RPS её не остановит, а вертикальный рост БД лишь отодвинет аварию на месяц.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> лечит симптомы, не разделяет классы нагрузки и не изолирует радиус поражения.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> выносит тяжёлые выгрузки в отдельную асинхронную очередь и отдельный пул воркеров (Bulkhead), переключает чтение отчётов на read-реплику с жёстким <code>statement_timeout</code> и добавляет Circuit Breaker на медленные зависимости.</p>
            <p><strong>Сильные стороны:</strong> снято влияние тяжёлых отчётов на OLTP-запись, есть Bulkhead и таймаут в БД.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> крепкий Senior. Но если «ядовитый» клиент принесёт баг в основном OLTP-пути или перегрузит общий пул воркеров, остальные 5 000 клиентов всё равно пострадают.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Комбинирует защиту по ресурсу и приоритету.</strong> Вводит взвешенное квотирование (cost-based token bucket, где тяжёлый запрос стоит 50 единиц) + Adaptive Concurrency Limits (Vegas) + приоритетный Load Shedding по классам Tier-0..3 на API Gateway.</p>
            <p><strong>2. Изолирует радиус поражения через Shuffle Sharding и Cells.</strong> На уровне stateless-воркеров и очередей включает Shuffle Sharding (<code>k=2</code> из <code>N=16</code>), а данные и БД раскладывает по независимым Cells с выделенными «VIP-ячейками» для китов-клиентов, чтобы ни один шумный сосед не мог задеть больше 1/N платформы.</p>
            <p><strong>3. Защищает маршрутизатор и выкаты.</strong> Cell Router остаётся максимально тонким (локальная реплицированная карта <code>tenant_id → cell_id</code> без синхронных походов в центральную БД), а релизы и конфиги раскатываются волнами по одной ячейке за раз с автоматическим стопом.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> Staff/Principal уровень. Полный стек изоляции: от стоимости одного запроса до клеточной топологии.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 ловушек при внедрении паттернов живучести</h2>
      <div class="accordion-list" id="resTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Circuit Breaker открывается на клиентских ошибках 4xx</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> один клиент шлёт поток невалидных запросов и получает <code>HTTP 400 / 404</code>. Circuit Breaker считает любой статус ≠ 200 ошибкой зависимости, размыкает цепь и отключает здоровый сервис для всех пользователей.</p>
            <p><strong>Защита:</strong> учитывайте в счётчике Circuit Breaker только серверные сбои (5xx, таймауты, сетевые разрывы), а не бизнес-ошибки 4xx.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Утечка общего состояния через «толстый» Cell Router</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> команда построила 10 идеальных ячеек, но Cell Router на каждом запросе ходит в общую центральную PostgreSQL, чтобы узнать, в какой ячейке лежит <code>user_id</code>. Падение этой одной БД роняет все 10 ячеек сразу.</p>
            <p><strong>Защита:</strong> Cell Router должен быть предельно простым и stateless: либо детерминированный хэш <code>hash(tenant_id) % N</code>, либо компактная таблица маршрутизации (несколько мегабайт), асинхронно реплицированная в память каждого роутера.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Слишком мелкая нарезка Bulkhead-пулов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> вы разделили 100 потоков на 25 крошечных пулов по 4 потока. Теперь лёгкий всплеск на одной ручке немедленно упирается в 4 потока и возвращает 503, хотя 80 потоков в соседних пулах простаивают.</p>
            <p><strong>Защита:</strong> изолируйте по <em>классам зависимостей и критичности</em> (обычно 3–5 крупных Bulkhead-пулов), а не по каждому эндпоинту, либо используйте адаптивные семафоры с мягким заимствованием простаивающей ёмкости.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Очередь FIFO вместо LIFO при жёсткой перегрузке</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> при всплеске в обычной FIFO-очереди на 5 000 элементов каждый новый запрос ждёт 4 секунды — больше таймаута клиента (2 с). Сервер честно выгребает очередь, но 100% ответов опаздывают: Goodput = 0%.</p>
            <p><strong>Защита:</strong> ограничивайте размер очереди и при перегрузке переключайтесь на <strong>LIFO + CoDel</strong> (Controlled Delay): свежие запросы успевают обработаться в срок, а протухшие с хвоста очереди отбрасываются немедленно.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Синхронное срабатывание Half-Open на сотнях клиентов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> 500 подов клиента одновременно разомкнули Circuit Breaker ровно на 30 секунд. Через 30 секунд все 500 одновременно перешли в Half-Open и ударили пробными запросами в ещё слабый сервис, снова его уронив.</p>
            <p><strong>Защита:</strong> добавляйте jitter к таймеру Open → Half-Open (например, 20–40 с случайно) и ограничивайте число пробных запросов в Half-Open.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Локальный перегруз при отказе одной ячейки без запаса</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> в системе 2 ячейки, каждая загружена на 80%. При эвакуации пользователей из упавшей Cell 1 на Cell 2 нагрузка на Cell 2 становится 160%, и она падает следом.</p>
            <p><strong>Защита:</strong> держите N ≥ 4 ячеек (при 4 ячейках отказ одной даёт +33%, а не +100% на соседей) и закладывайте резерв по мощности <code>(N-1)/N</code>, либо осознанно ограничивайте радиус 1 ячейкой без автоматического перелива на соседей.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по паттернам живучести</h2>
      <div class="widget-card" id="resQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Resilience Patterns</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="resQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="resQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и спроектируйте систему защиты от перегрузки для API-платформы маркетплейса:</p>
      <ol>
        <li>Разбейте 6 основных эндпоинтов (оплата, корзина, поиск, рекомендации, история заказов, выгрузка отчёта продавца) на классы Tier-0..3 для приоритетного Load Shedding.</li>
        <li>Объясните разницу между Rate Limiting и Load Shedding на примере внезапной распродажи, когда на сайт пришло в 4 раза больше реальных покупателей, но ни один клиент не нарушил свой личный лимит RPS.</li>
        <li>В пуле 24 воркера, используется Shuffle Sharding с <code>k = 3</code>. Посчитайте число уникальных виртуальных шардов и объясните, почему при падении одного «ядовитого» тенанта почти все остальные клиенты не заметят отказа.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>AWS Builders’ Library — «Workload isolation using shuffle-sharding»</strong> — наглядная математика и практика Route 53.</li>
        <li><strong>AWS Builders’ Library — «Using load shedding to avoid overload»</strong> — приоритетный сброс, LIFO и работа с очередями.</li>
        <li><strong>Netflix TechBlog — «Performance Under Load» (concurrency-limits)</strong> — алгоритмы AIMD, Vegas и Gradient на базе закона Литтла.</li>
        <li><strong>Google SRE Book — «Handling Overload» &amp; «Addressing Cascading Failures»</strong> — проброс дедлайнов, критичность запросов и защита от перегрузок.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Resilience Pattern Selector */
    const patterns = {
      cb: {
        title: 'Circuit Breaker (Предохранитель)',
        badge: 'Быстрый отказ вместо ожидания таймаута',
        problem: 'Внешняя зависимость упала или тормозит; тысячи потоков ждут 5-секундный таймаут на каждом запросе, сжигая CPU и добивая соседний сервис.',
        mechanism: 'Конечный автомат на 3 состояниях: <strong>Closed</strong> (трафик идёт) → при превышении порога 5xx/таймаутов (например, > 50% за 20 с при минимуме 20 запросов) переходит в <strong>Open</strong> (мгновенно возвращает ошибку/fallback за 0 мс) → после паузы с jitter переходит в <strong>Half-Open</strong> (пропускает 1–5 пробных запросов для проверки восстановления).',
        good: 'Отлично защищает вызывающий сервис от каскадного зависания и даёт упавшей зависимости передышку для восстановления.',
        trap: 'Нельзя считать клиентские 4xx за отказ цепи; при синхронном переходе Half-Open на сотнях подов возможен новый всплеск без jitter.'
      },
      bulkhead: {
        title: 'Bulkhead (Водонепроницаемые переборки)',
        badge: 'Изоляция пулов ресурсов',
        problem: 'Один медленный сервис (например, отправка SMS или генерация PDF) съедает общий пул потоков или соединений, роняя все остальные ручки процесса.',
        mechanism: 'Разделение потоков, семафоров или пулов соединений на независимые отсеки (например: пул «Платежи» — 60 слотов, пул «Рекомендации» — 15 слотов, пул «Внешние вебхуки» — 10 слотов). Затопление одного отсека не топит корабль целиком.',
        good: 'Гарантирует, что деградация Tier-2 зависимости физически не сможет забрать ресурсы у Tier-0 операций.',
        trap: 'Слишком мелкое дробление (20 пулов по 3 потока) резко ухудшает утилизацию при нормальных локальных всплесках.'
      },
      acl: {
        title: 'Adaptive Concurrency Limits (Vegas / Gradient)',
        badge: 'Динамический лимит по закону Литтла',
        problem: 'Статические лимиты RPS устаревают при любом изменении профиля запросов или деградации БД (один раз сервер тянет 3 000 RPS, в другой падает на 600 RPS).',
        mechanism: 'По закону Литтла <code>L = λ × W</code> измеряет базовую задержку без очереди (<code>RTT_min</code>) и текущую (<code>RTT_curr</code>). При росте градиента <code>RTT_min / RTT_curr &lt; 0.85</code> автоматически сжимает лимит параллельных запросов в полёте, удерживая сервер на пике Goodput без накопления очередей.',
        good: 'Самонастраивается при деплоях, изменении железа и смене тяжести запросов без ручного перебора магических констант.',
        trap: 'На сервисах с сильно разной длительностью эндпоинтов (5 мс vs 3 000 мс) нужен отдельный лимитер на каждый класс эндпоинтов, иначе быстрые запросы исказят RTT_min.'
      },
      shed: {
        title: 'Priority Load Shedding + LIFO / CoDel',
        badge: 'Выживание Tier-0 при перегрузе',
        problem: 'При честном пике трафика ×4 (флеш-распродажа, пуш-рассылка) сервер не может обслужить всех — без сброса нагрузки упадёт 100% запросов.',
        mechanism: 'Сверх лимита конкурентности шлюз отбрасывает запросы в порядке приоритета (сначала Tier-3, затем Tier-2, потом Tier-1), сохраняя 100% ёмкости под Tier-0. Внутри очереди при перегрузе CoDel/LIFO обслуживает свежие запросы и выкидывает просроченные.',
        good: 'Превращает тотальный простой сайта в контролируемую деградацию: выручка и критичные сценарии продолжают идти на 100% ёмкости.',
        trap: 'Бесполезен, если вы сбрасываете нагрузку слишком глубоко внутри приложения (после парсинга JSON и похода в Auth) — сбрасывать нужно на самом краю (Edge/Gateway) максимально дёшево.'
      },
      shuffle: {
        title: 'Shuffle Sharding (Комбинаторная изоляция)',
        badge: 'Защита от «ядовитых» тенантов',
        problem: 'Один клиент шлёт «ядовитый» запрос (bug / heavy regex / DDoS), который валит воркеры. В общем пуле падают все 100% клиентов, в 4 обычных шардах — 25%.',
        mechanism: 'Каждому клиенту назначается детерминированная случайная комбинация из <code>k</code> воркеров из общего пула <code>N</code>. При <code>N=16, k=2</code> число комбинаций <code>C(16,2)=120</code> — шанс полного совпадения двух клиентов всего 0.83%, у остальных остаётся минимум один здоровый воркер.',
        good: 'Даёт почти выделенную изоляцию по цене общего мультитенантного пула без ×100 переплаты за отдельные серверы.',
        trap: 'Требует, чтобы клиент/балансировщик умел быстро переключаться на второй здоровый воркер из своей пары, иначе частичное пересечение всё равно ударит по ошибкам.'
      },
      cell: {
        title: 'Cell-Based Architecture (Клеточная архитектура)',
        badge: 'Жёсткий потолок радиуса поражения',
        problem: 'Даже при идеальных stateless-воркерах общая БД, общий Redis или глобальный выкат конфигурации способны уронить 100% пользователей одновременно.',
        mechanism: 'Платформа делится на N полностью автономных ячеек (свой L7, App, Cache, DB, очередь) с фиксированным максимальным размером. Тонкий stateless Cell Router направляет тенанта в его ячейку; выкаты кода и конфигов идут волнами (Cell 1 → Cell 2 → …).',
        good: 'Ограничивает радиус поражения даже от бага в коде, отравленного конфига или падения БД величиной <code>1 / N</code> и упрощает горизонтальное масштабирование.',
        trap: 'Усложняет кросс-ячеечные операции (глобальный поиск, аналитика, перевод между тенантами в разных ячейках) и требует дисциплины, чтобы ни одна общая БД не просочилась в Cell Router.'
      }
    };

    const resDetail = rootEl.querySelector('#resDetail');
    const resTabs = rootEl.querySelectorAll('#resTabs .tab-btn');

    function renderPattern(key) {
      const p = patterns[key];
      if (!p || !resDetail) return;
      resTabs.forEach((b) => b.classList.toggle('active', b.dataset.pat === key));
      resDetail.innerHTML = `
        <div class="timeline-detail">
          <div class="timeline-detail-head">
            <h4>${p.title}</h4>
            <span class="badge badge-violet">${p.badge}</span>
          </div>
          <p style="margin: 0 0 10px;"><strong>Проблема:</strong> ${p.problem}</p>
          <p style="margin: 0;"><strong>Механика:</strong> ${p.mechanism}</p>
          <div class="timeline-grid">
            <div class="signal-box signal-box-good">
              <div class="signal-box-title">Где даёт максимальный эффект</div>
              <div>${p.good}</div>
            </div>
            <div class="signal-box signal-box-bad">
              <div class="signal-box-title">Главная ловушка внедрения</div>
              <div>${p.trap}</div>
            </div>
          </div>
        </div>
      `;
    }

    resTabs.forEach((btn) => {
      btn.addEventListener('click', () => renderPattern(btn.dataset.pat));
    });
    renderPattern('cb');

    /* 2. Shuffle Sharding & Cell Calculator */
    const shPresets = {
      small: { n: 8, k: 2, bad: 1, cells: 2 },
      aws: { n: 16, k: 2, bad: 1, cells: 4 },
      r53: { n: 32, k: 4, bad: 1, cells: 8 },
      multi: { n: 24, k: 3, bad: 2, cells: 4 }
    };

    const shEls = {
      n: rootEl.querySelector('#shN'),
      k: rootEl.querySelector('#shK'),
      bad: rootEl.querySelector('#shBad'),
      cells: rootEl.querySelector('#shCells'),
      nVal: rootEl.querySelector('#shNVal'),
      kVal: rootEl.querySelector('#shKVal'),
      badVal: rootEl.querySelector('#shBadVal'),
      cellsVal: rootEl.querySelector('#shCellsVal'),
      metrics: rootEl.querySelector('#shMetrics'),
      verdict: rootEl.querySelector('#shVerdict')
    };

    function comb(n, k) {
      if (k > n || k < 0) return 0;
      let res = 1;
      for (let i = 1; i <= k; i++) {
        res = (res * (n - i + 1)) / i;
      }
      return Math.round(res);
    }

    function recalcShuffle() {
      if (!shEls.n) return;
      const n = Number(shEls.n.value);
      const k = Number(shEls.k.value);
      const bad = Number(shEls.bad.value);
      const cells = Number(shEls.cells.value);

      shEls.nVal.textContent = `${n} воркеров`;
      shEls.kVal.textContent = `k = ${k}`;
      shEls.badVal.textContent = `${bad} тенант(а)`;
      shEls.cellsVal.textContent = `${cells} ячеек`;

      const totalCombos = comb(n, k);
      // Poisoned workers (upper bound: min(n, bad * k))
      const poisonedWorkers = Math.min(n, bad * k);
      // Probability a random tenant has ALL k workers inside poisonedWorkers: C(poisoned, k) / C(n, k)
      const fullOutageProb = comb(poisonedWorkers, k) / totalCombos;
      // Probability a random tenant shares ZERO workers with poisoned: C(n - poisoned, k) / C(n, k)
      const untouchedProb = comb(n - poisonedWorkers, k) / totalCombos;
      const partialProb = Math.max(0, 1 - fullOutageProb - untouchedProb);

      // Naive regular sharding into n/k shards of size k:
      const naiveShards = Math.floor(n / k);
      const naiveOutagePct = Math.min(100, (bad / naiveShards) * 100);
      // Global blast radius with Cell architecture (assuming poison hits 1 cell)
      const globalCellBlastPct = (fullOutageProb * 100) / cells;
      const naiveGlobalPct = naiveOutagePct / cells;

      shEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Уникальных виртуальных шардов</div>
          <div class="metric-value">${totalCombos.toLocaleString('ru-RU')}</div>
          <div class="metric-hint">C(${n}, ${k}) внутри одной ячейки</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Полный отказ соседа (Shuffle)</div>
          <div class="metric-value" style="color:${fullOutageProb > 0.05 ? 'var(--amber)' : 'var(--emerald)'};">${(fullOutageProb * 100).toFixed(2)}%</div>
          <div class="metric-hint">обычный шард: ${naiveOutagePct.toFixed(1)}% · общий пул: 100%</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Полностью не задеты в ячейке</div>
          <div class="metric-value">${(untouchedProb * 100).toFixed(1)}%</div>
          <div class="metric-hint">частичное пересечение (живёт): ${(partialProb * 100).toFixed(1)}%</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Выведено воркеров в ячейке</div>
          <div class="metric-value">${poisonedWorkers} / ${n}</div>
          <div class="metric-hint">${Math.round((poisonedWorkers / n) * 100)}% ёмкости ячейки</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Глобальный радиус (с ${cells} Cells)</div>
          <div class="metric-value" style="color:var(--emerald);">${globalCellBlastPct.toFixed(3)}%</div>
          <div class="metric-hint">полный отказ по всей платформе</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Улучшение против обычного шарда</div>
          <div class="metric-value">×${fullOutageProb > 0 ? Math.max(1, Math.round(naiveGlobalPct / Math.max(globalCellBlastPct, 1e-6))) : '∞'}</div>
          <div class="metric-hint">во столько раз меньше пострадавших</div>
        </div>
      `;

      const notes = [];
      if (fullOutageProb < 0.01) {
        notes.push(`Отличная комбинаторная изоляция: вероятность, что случайный сосед попадёт на все ${k} отравленных воркера, всего ${(fullOutageProb * 100).toFixed(2)}% внутри ячейки (${globalCellBlastPct.toFixed(3)}% глобально).`);
      } else {
        notes.push(`При ${bad} ядовитых тенантах поражается ${poisonedWorkers} из ${n} воркеров — доля полностью пострадавших соседей ${(fullOutageProb * 100).toFixed(2)}%. Увеличьте пул N или добавьте ячейки.`);
      }
      if (cells === 1) {
        notes.push('Внимание: при 1 ячейке баг конфигурации или отказ общей БД всё равно затронет 100% платформы — Shuffle Sharding изолирует только воркеры.');
      }

      shEls.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['n', 'k', 'bad', 'cells'].forEach((key) => {
      if (shEls[key]) shEls[key].addEventListener('input', recalcShuffle);
    });

    rootEl.querySelectorAll('#shufflePresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = shPresets[btn.dataset.preset];
        if (!p) return;
        shEls.n.value = p.n;
        shEls.k.value = p.k;
        shEls.bad.value = p.bad;
        shEls.cells.value = p.cells;
        recalcShuffle();
      });
    });
    recalcShuffle();

    /* 3. Cell Architecture Diagram Inspector */
    const cellNodes = {
      control: {
        title: 'Control Plane и волновой выкат (Wave Deploy)',
        latency: 'Асинхронно (не на пути пользовательского трафика)',
        role: 'Управляет деплоями, схемой, квотами и распределением тенантов по ячейкам. Раскатывает изменения строго поэтапно: сначала canary-ячейка (1%), потом по одной ячейке с паузами.',
        failure: 'Сбой Control Plane не должен ронять Data Plane: если оркестратор деплоев упал, все ячейки продолжают обслуживать трафик как обычно (Static Stability).',
        mitigation: 'Полная развязка Control Plane и Data Plane: ячейки кэшируют конфиги локально и работают автономно при потере связи с Control Plane.'
      },
      cellrouter: {
        title: 'Thin Stateless Cell Router',
        latency: '< 1–2 мс',
        role: 'Единственная общая точка на пути запроса: извлекает ключ маршрутизации (<code>tenant_id</code> / <code>org_id</code> из JWT/URL) и проксирует трафик в нужную ячейку.',
        failure: 'Любая сложная бизнес-логика, парсинг тела или синхронный запрос в центральную БД внутри Cell Router обнуляют весь смысл клеточной изоляции.',
        mitigation: 'Держите в роутере только компактную локальную таблицу маршрутизации (или консистентный хэш), минимум кода и редкие выкаты.'
      },
      canary: {
        title: 'Canary Monitor & Auto-Halt',
        latency: 'Обнаружение за 1–3 минуты',
        role: 'Сравнивает SLI (5xx, p99, бизнес-метрики) обновлённой ячейки с контрольными ячейками и автоматически тормозит выкат при аномалии.',
        failure: 'Без автоматического тормоза плохой релиз успевает проехать по всем 8 ячейкам за 10 минут до того, как дежурный заметит алерт.',
        mitigation: 'Обязательное окно выпечки (bake time 15–30 мин) после первой ячейки и автоматический откат по burn-rate SLO.'
      },
      cell1: {
        title: 'Cell 1 — Изолированный стек (Healthy)',
        latency: 'p99 в пределах SLO',
        role: 'Содержит полный автономный набор компонентов: свой L7-балансировщик, сервисы, Bulkhead-пулы, кэш, основную БД и очередь для своего среза тенантов.',
        failure: 'Сбой соседней Cell 2 (даже полное падение её БД или OOM кэша) никак не влияет на задержку и доступность Cell 1.',
        mitigation: 'Фиксированный максимальный размер ячейки: при росте компании вы добавляете новую ячейку, а не раздуваете старую до бесконечности.'
      },
      cell2: {
        title: 'Cell 2 — Изолированный инцидент (Blast Radius = 1/N)',
        latency: 'Деградация ограничена одной ячейкой',
        role: 'Даже если внутри Cell 2 случился баг миграции, шторм от шумного клиента или отказ локального Redis, проблема локализована.',
        failure: 'Опасность «перекрестных» вызовов: если сервисы Cell 1 зачем-то ходят в БД Cell 2, сбой просочится за границы ячейки.',
        mitigation: 'Сетевые политики (NetworkPolicy / Security Groups), физически запрещающие межъячеечный трафик на уровне Data Plane.'
      },
      celln: {
        title: 'Cell N — Горизонтальное масштабирование и VIP-ячейки',
        latency: 'Предсказуемое масштабирование',
        role: 'Крупнейшие клиенты (киты) могут жить в выделенной ячейке, чтобы их пиковые нагрузки и особые комплаенс-требования не затрагивали мелких клиентов.',
        failure: 'Необходимость переселять быстро выросшего клиента из общей ячейки в выделенную без простоя (live tenant migration).',
        mitigation: 'Проектируйте процедуру миграции тенанта заранее (dual-write / CDC в новую ячейку + короткая пауза записи и переключение Cell Router).'
      }
    };

    const cellInspector = rootEl.querySelector('#cellInspector');
    const cellSvgNodes = rootEl.querySelectorAll('#cellDiagramWidget .svg-node');

    function renderCellInspector(key) {
      const info = cellNodes[key];
      if (!info || !cellInspector) return;
      cellSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      cellInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Риск нарушения изоляции</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерное правило</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    cellSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderCellInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderCellInspector(node.dataset.node);
        }
      });
    });
    renderCellInspector('cellrouter');

    /* 4. Tabs */
    const tabsWidget = rootEl.querySelector('#resLevelsWidget');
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

    /* 5. Accordion */
    rootEl.querySelectorAll('#resTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 6. Quiz */
    const quizData = [
      {
        q: '1. Чем Load Shedding принципиально отличается от Rate Limiting?',
        options: [
          'Это два синонима одного и того же алгоритма Token Bucket',
          'Load Shedding работает только на уровне БД',
          'Rate Limiting нельзя применять на API Gateway',
          'Rate Limiting ограничивает конкретного клиента по квоте, а Load Shedding защищает сам сервис от перегрузки, отбрасывая наименее приоритетный трафик, даже если никто не превысил свою личную квоту'
        ],
        answer: 3,
        explanation: 'На флеш-распродаже 100 000 честных пользователей делают по 1 клику — ни один не нарушил Rate Limit, но сервер перегружен. Спасает именно приоритетный Load Shedding.'
      },
      {
        q: '2. Зачем в цепочке микросервисов нужен Deadline Propagation вместо независимых фиксированных таймаутов на каждом сервисе?',
        options: [
          'Чтобы нижние сервисы и БД не тратили ресурсы на выполнение запроса, чей общий клиентский бюджет времени уже истёк на верхних слоях (борьба с zombie work)',
          'Чтобы сократить размер заголовков HTTP',
          'Чтобы синхронизировать физические часы NTP',
          'Чтобы отключить Circuit Breaker'
        ],
        answer: 0,
        explanation: 'Проброс оставшегося дедлайна позволяет мгновенно отклонить уже просроченный запрос до тяжёлой работы, критически снижая паразитную нагрузку при деградации.'
      },
      {
        q: '3. Как адаптивный лимитер конкурентности (Netflix Vegas / Gradient) понимает, что пора снизить лимит in-flight запросов?',
        options: [
          'Когда загрузка диска превышает 90%',
          'По росту текущей задержки относительно базовой минимальной задержки без очереди (RTT_min / RTT_actual), сигнализирующему о начале накопления очередей',
          'По числу открытых вкладок в браузере',
          'Через ручное изменение переменной окружения'
        ],
        answer: 1,
        explanation: 'Рост задержки — самый ранний и точный сигнал насыщения очереди (закон Литтла). Адаптивный лимитер сжимает конкурентность до того, как начнутся таймауты и 500.'
      },
      {
        q: '4. В пуле 16 воркеров применяется Shuffle Sharding с k = 2 воркера на клиента. Один «ядовитый» клиент уронил оба своих воркера. Какая доля других клиентов полностью потеряет доступность?',
        options: [
          '100%',
          '25%',
          'Около 0.83% (1 из C(16,2) = 120 комбинаций)',
          '12.5%'
        ],
        answer: 2,
        explanation: 'Из 120 возможных пар только одна пара полностью совпадает с парой ядовитого клиента. У всех остальных минимум один из двух воркеров продолжает обслуживать запросы.'
      },
      {
        q: '5. Какое главное архитектурное требование к Cell Router в клеточной архитектуре?',
        options: [
          'Он должен быть предельно тонким и stateless (локальная карта маршрутизации или хэш без синхронных вызовов в общую БД), иначе он сам станет единой точкой отказа для всех ячеек',
          'Он должен хранить резервные копии всех баз данных ячеек',
          'Он обязан выполнять бизнес-валидацию и агрегацию ответов',
          'Его нужно перезапускать при каждом деплое любой ячейки'
        ],
        answer: 0,
        explanation: 'Чем проще и стабильнее Cell Router, тем ниже вероятность, что ошибка в нём одновременно затронет все ячейки.'
      },
      {
        q: '6. Почему при глубокой перегрузке сервера очередь обработки LIFO (с проверкой CoDel) часто эффективнее классической FIFO?',
        options: [
          'LIFO занимает меньше оперативной памяти',
          'LIFO гарантирует строгий порядок финансовых транзакций',
          'FIFO не поддерживается в Linux',
          'В перегруженной FIFO все запросы ждут дольше таймаута клиента и 100% работы уходит впустую; LIFO отдаёт приоритет самым свежим запросам, сохраняя высокий Goodput, а просроченный хвост быстро сбрасывает'
        ],
        answer: 3,
        explanation: 'При перегрузке FIFO превращается в фабрику просроченных ответов. LIFO + таймаут ожидания в очереди (CoDel) спасает полезную пропускную способность.'
      }
    ];

    const quizContainer = rootEl.querySelector('#resQuizContainer');
    const quizResetBtn = rootEl.querySelector('#resQuizResetBtn');
    const answers = {};

    function renderQuiz() {
      if (!quizContainer) return;
      const answeredCount = Object.keys(answers).length;
      const correctCount = Object.entries(answers).filter(
        ([idx, chosen]) => quizData[Number(idx)].answer === chosen
      ).length;

      quizContainer.innerHTML =
        quizData
          .map((item, qIdx) => {
            const chosen = answers[qIdx];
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
          .join('') +
        `<div class="quiz-score-bar">
          <span>Отвечено: ${answeredCount} / ${quizData.length}</span>
          <span>Верных решений: ${correctCount} / ${quizData.length}</span>
        </div>`;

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

    /* 6. Practice Notes */
    const practiceBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceBtn) {
      practiceBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
