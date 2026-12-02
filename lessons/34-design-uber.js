window.SD_LESSONS['34-design-uber'] = {
  lead: 'Сервис такси вроде Uber — это конвейер из миллиона GPS-координат в секунду, быстрый пространственный поиск по гексагонам H3 и атомарный матчинг, где одного водителя нельзя случайно отдать двум пассажирам.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, границы и расчёт нагрузки</h2>
      <p>Проектирование Uber распадается на два мира с противоположными требованиями к хранилищам. <strong>Поток локаций водителей</strong> — сверхвысокая частота записей, данные устаревают через 5 секунд, строгая сохранность каждого пинга не нужна. <strong>Состояние поездки (Trip)</strong> — относительно редкие переходы по конечной машине состояний, где потеря события или двойное назначение водителя сразу ломает бизнес и деньги.</p>

      <h3>Функциональные требования и non-goals</h3>
      <ul>
        <li><strong>Сбор GPS-координат:</strong> активные водители отправляют широту, долготу, скорость и направление каждые 3–5 секунд.</li>
        <li><strong>Поиск и матчинг:</strong> пассажир запрашивает поездку → система находит свободных водителей поблизости, ранжирует их по дорожному ETA (а не по прямой!), отправляет оффер и атомарно закрепляет принявшего водителя.</li>
        <li><strong>Динамическое ценообразование (Surge Pricing):</strong> расчёт повышающего коэффициента в реальном времени по балансу спроса и предложения в локальных геозонах.</li>
        <li><strong>Жизненный цикл поездки и трекинг:</strong> <code>REQUESTED → MATCHED → ARRIVING → IN_PROGRESS → COMPLETED / CANCELLED</code> с трансляцией координат машины пассажиру.</li>
        <li><strong>Non-goals:</strong> собственный картографический рендеринг и прокладка маршрутов с нуля (разбирается в уроке 35 — здесь ETA-движок выступает внешним сервисом), расчёт выплат и эквайринг (урок 38).</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Ориентир глобального сервиса уровня Uber: <strong>20M поездок в день</strong>, <strong>5M активных водителей на линии</strong> в пике (свободные + на заказе).</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>Расчёт</th>
              <th>Инженерный вывод</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Поток GPS-пинга (write QPS)</td>
              <td class="mono">5M водителей / 4 сек = 1.25M write QPS</td>
              <td>Ни одна дисковая RDBMS не выдержит 1.25M случайных UPDATE/с на геоиндексе. Текущие позиции живут строго в RAM, шардированные по регионам/ячейкам.</td>
            </tr>
            <tr>
              <td>Память под геоиндекс всех водителей</td>
              <td class="mono">5M × ~80 байт (id, lat, lon, h3, status, ts) ≈ 400 МБ</td>
              <td>Все активные водители планеты легко помещаются в RAM даже с запасом ×10 на структуры индекса (~4–6 ГБ). Узкое место — CPU и сеть при обновлении, а не объём памяти.</td>
            </tr>
            <tr>
              <td>Создание поездок (Trip Writes)</td>
              <td class="mono">20M / 86 400 ≈ 230 TPS средн. · пик ~1 200 TPS</td>
              <td>Поездки — классический OLTP, шардированный по <code>city_id / trip_id</code>. Пик в 1 200 TPS легко обслуживается шардированным SQL или распределённым Docstore.</td>
            </tr>
            <tr>
              <td>Входящий GPS-трафик</td>
              <td class="mono">1.25M/с × ~80 байт (Protobuf) ≈ 100 МБ/с (~800 Мбит/с)</td>
              <td>Суммарный трафик умеренный, но 5M постоянных клиентских соединений требуют распределённого слоя терминации (gRPC / WebSocket / QUIC) по регионам.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Почему «по прямой» (Haversine) не годится для матчинга</div>
        <p>Водитель в 300 метрах через реку без моста или на противоположной стороне скоростной магистрали с отбойником приедет за 14 минут, а водитель в 1.2 км по пути движения — за 3 минуты. Поэтому матчинг всегда двухступенчатый: <strong>1) быстрый пространственный фильтр по H3</strong> отбирает 20–50 ближайших кандидатов за < 2 мс; <strong>2) Matrix ETA-сервис</strong> считает реальное время доезда по дорожному графу и ранжирует кандидатов.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Схема данных и контракты API</h2>
      <p>Хранилища разделены по физическим свойствам: эфемерный геоиндекс в памяти, журнал поездок с транзакциями и append-only телеметрия для аналитики, антифрода и расчёта Surge.</p>

      <pre><code>// 1. В памяти Geo-Index (шардировано по city / региону)
// Инвертированный индекс: H3 cell (res 8 или 9) -> Set<driver_id>
// Таблица состояния водителя:
driver_live_state {
  driver_id:     uint64
  lat, lon:      float32
  h3_cell_res8:  uint64     // 64-битный индекс гексагона H3 (~0.74 км²)
  status:        enum(AVAILABLE, OFFERED, ON_TRIP, OFFLINE)
  offer_lock_id: uuid       // ID активного оффера (TTL 15 сек)
  updated_at:    int64      // если > 30 сек без пинга → eviction из индекса
}

// 2. Поездка (Шардированный PostgreSQL / Spanner / Uber Docstore)
trips {
  trip_id:       uuid PRIMARY KEY
  city_id:       int
  rider_id:      uuid
  driver_id:     uuid NULL
  status:        enum(REQUESTED, MATCHED, ARRIVING, IN_PROGRESS, COMPLETED, CANCELLED)
  pickup_h3:     uint64
  dropoff_h3:    uint64
  quoted_fare:   bigint     // фиксированная цена в минорных единицах (центы)
  surge_mult:    decimal(3,2)
  version:       int        // для optimistic locking переходов state machine
  created_at:    timestamp
}

// 3. API (gRPC / HTTPS)
// Водитель → Location Service (каждые 3–5 с по постоянному потоку)
POST /v1/drivers/location  { driver_id, lat, lon, heading, speed, ts }

// Пассажир → Trip Service (обязательный Idempotency-Key против двойного заказа!)
POST /v1/trips  Headers: { Idempotency-Key: "req-991a" }
Body: { pickup: [lat, lon], dropoff: [lat, lon], tier: "comfort", quote_token: "..." }</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура диспетчеризации (DISCO)</h2>
      <p>В основе архитектуры Uber лежит движок диспетчеризации (исторически <strong>DISCO</strong> — Dispatch Optimization), партиционированный по географическим регионам. Так как поездка в Берлине никогда не пересекается с водителем в Токио, данные и вычисления идеально изолируются по городам/регионам (cell-based architecture).</p>
      <p>Кликните по любому узлу схемы, чтобы разобрать его роль, задержки и сбои.</p>

      <div class="widget-card" id="uberArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сквозная архитектура Uber: Location → H3 → Dispatch</div>
            <div class="widget-subtitle">Нажмите на компонент для разбора нагрузки и инженерной защиты</div>
          </div>
          <span class="badge badge-accent">Geo-Partitioned Architecture</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 310" role="img" aria-label="Архитектура Uber">
              <defs>
                <marker id="arrowhead-34" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Driver -> Edge -> LocIngest -> GeoIndex -->
                <line class="svg-arrow" x1="118" y1="64" x2="156" y2="64" marker-end="url(#arrowhead-34)" />
                <line class="svg-arrow" x1="274" y1="64" x2="314" y2="64" marker-end="url(#arrowhead-34)" />
                <line class="svg-arrow" x1="450" y1="64" x2="494" y2="64" marker-end="url(#arrowhead-34)" />
                <!-- LocIngest -> Kafka -->
                <path class="svg-arrow" d="M 382 98 L 382 142 L 690 142 L 690 64 L 710 64" marker-end="url(#arrowhead-34)" stroke-dasharray="4 4" />
                <!-- Rider -> Edge -> Dispatch -->
                <path class="svg-arrow" d="M 118 214 L 156 214" marker-end="url(#arrowhead-34)" />
                <line class="svg-arrow" x1="274" y1="214" x2="314" y2="214" marker-end="url(#arrowhead-34)" />
                <!-- Dispatch <-> GeoIndex -->
                <path class="svg-arrow" d="M 410 180 L 410 156 L 560 156 L 560 100" marker-end="url(#arrowhead-34)" />
                <!-- Dispatch -> ETA & Surge -->
                <line class="svg-arrow" x1="450" y1="214" x2="494" y2="214" marker-end="url(#arrowhead-34)" />
                <!-- Dispatch -> Trip DB -->
                <path class="svg-arrow" d="M 382 248 L 382 282 L 760 282 L 760 250" marker-end="url(#arrowhead-34)" />
                <!-- Kafka -> Surge -->
                <path class="svg-arrow" d="M 762 98 L 762 150 L 564 150 L 564 178" marker-end="url(#arrowhead-34)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="driver" tabindex="0">
                <rect x="10" y="30" width="108" height="68" rx="10" />
                <text class="node-label" x="64" y="58" text-anchor="middle">Driver App</text>
                <text class="node-sub" x="64" y="77" text-anchor="middle">GPS раз в 4 с</text>
              </g>

              <g class="svg-node" data-node="edge" tabindex="0">
                <rect x="158" y="30" width="116" height="68" rx="10" />
                <text class="node-label" x="216" y="58" text-anchor="middle">Edge / gRPC</text>
                <text class="node-sub" x="216" y="77" text-anchor="middle">GeoDNS + QUIC</text>
              </g>

              <g class="svg-node" data-node="ingest" tabindex="0">
                <rect x="316" y="30" width="134" height="68" rx="10" />
                <text class="node-label" x="383" y="58" text-anchor="middle">Location Ingest</text>
                <text class="node-sub" x="383" y="77" text-anchor="middle">Map Match + H3</text>
              </g>

              <g class="svg-node" data-node="geoindex" tabindex="0">
                <rect x="496" y="30" width="140" height="68" rx="10" />
                <text class="node-label" x="566" y="58" text-anchor="middle">H3 Geo-Index</text>
                <text class="node-sub" x="566" y="77" text-anchor="middle">In-Memory Shards</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="712" y="30" width="114" height="68" rx="10" />
                <text class="node-label" x="769" y="58" text-anchor="middle">Kafka Stream</text>
                <text class="node-sub" x="769" y="77" text-anchor="middle">Demand / Supply</text>
              </g>

              <g class="svg-node" data-node="rider" tabindex="0">
                <rect x="10" y="180" width="108" height="68" rx="10" />
                <text class="node-label" x="64" y="208" text-anchor="middle">Rider App</text>
                <text class="node-sub" x="64" y="227" text-anchor="middle">Заказ + Трекинг</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="158" y="180" width="116" height="68" rx="10" />
                <text class="node-label" x="216" y="208" text-anchor="middle">API Gateway</text>
                <text class="node-sub" x="216" y="227" text-anchor="middle">Idempotency</text>
              </g>

              <g class="svg-node" data-node="dispatch" tabindex="0">
                <rect x="316" y="180" width="134" height="68" rx="10" />
                <text class="node-label" x="383" y="208" text-anchor="middle">Dispatch Engine</text>
                <text class="node-sub" x="383" y="227" text-anchor="middle">Matching + Locks</text>
              </g>

              <g class="svg-node" data-node="eta" tabindex="0">
                <rect x="496" y="180" width="140" height="68" rx="10" />
                <text class="node-label" x="566" y="208" text-anchor="middle">ETA &amp; Surge</text>
                <text class="node-sub" x="566" y="227" text-anchor="middle">Road Graph + H3</text>
              </g>

              <g class="svg-node" data-node="tripdb" tabindex="0">
                <rect x="712" y="180" width="114" height="68" rx="10" />
                <text class="node-label" x="769" y="208" text-anchor="middle">Trip Store</text>
                <text class="node-sub" x="769" y="227" text-anchor="middle">Sharded SQL</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="uberInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: Geohash vs QuadTree vs S2 vs H3, матчинг и Surge</h2>

      <h3>1. Почему Uber создал гексагональный индекс H3</h3>
      <p>Поиск ближайших точек на сфере через <code>WHERE lat BETWEEN ... AND lon BETWEEN ...</code> в обычном B-Tree работает плохо (два диапазона не используют один составной индекс эффективно). Поэтому двумерные координаты сворачивают в одномерный пространственный индекс. Сравним четыре подхода:</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Индекс</th>
              <th>Форма ячейки</th>
              <th>Обновление координат</th>
              <th>Слабое место</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Geohash</strong></td>
              <td>Прямоугольник (Base32 префикс)</td>
              <td>O(1) — пересчёт строки из lat/lon</td>
              <td>Искажение формы у полюсов; краевой эффект (два дома в 10 м могут иметь разные префиксы); 8 соседей на разном расстоянии (диагональ в √2 дальше).</td>
            </tr>
            <tr>
              <td><strong>QuadTree</strong></td>
              <td>Адаптивные квадраты (делятся при росте плотности)</td>
              <td>Дорого при 1.25M write/s: постоянные сплиты/слияния и блокировки дерева</td>
              <td>Отлично подходит для статичных объектов (рестораны, Yelp), но плохо терпит миллион движущихся машин в секунду.</td>
            </tr>
            <tr>
              <td><strong>Google S2</strong></td>
              <td>Сферические квадраты (кривая Гильберта на кубе)</td>
              <td>O(1) через 64-битный CellID</td>
              <td>Точная геометрия без искажений у полюсов, но у квадрата всё равно 4 ближних и 4 диагональных соседа на разной дистанции.</td>
            </tr>
            <tr>
              <td><strong>Uber H3</strong></td>
              <td>Иерархическая сетка гексагонов (16 уровней, 64-bit ID)</td>
              <td>O(1) хеш-таблица <code>h3_id → Set&lt;driver&gt;</code></td>
              <td>Дочерние 7 гексагонов не полностью вкладываются в родительский (небольшая погрешность границ), зато все <strong>6 соседей равноудалены</strong> — идеально для радиуса поиска и сглаживания Surge!</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p>В H3 поиск водителей в радиусе <code>k</code> колец (<code>gridDisk(originCell, k)</code>) проверяет ровно <code>1 + 3k(k + 1)</code> равноудалённых гексагонов. Если в <code>k = 1</code> (7 ячеек) мало свободных машин, сервис расширяет поиск до <code>k = 2</code> (19 ячеек) и далее. Переход водителя из одной ячейки в соседнюю сводится к двум O(1) операциям в хеш-таблице (<code>remove(old_h3)</code> и <code>add(new_h3)</code>), а если ячейка не изменилась — обновляются только координаты и timestamp.</p>

      <h3>2. Матчинг без двойного назначения и пакетная оптимизация</h3>
      <p>Жадный матчинг («отдать ближайшего свободного первому пассажиру») субоптимален: если два пассажира заказали такси с разницей в 1 секунду, жадный алгоритм может суммарно увеличить время подачи на 5–7 минут. Поэтому современный Dispatch собирает заказы в короткие окна <strong>2–5 секунд (Batch Matching)</strong> в пределах города и решает задачу двудольного назначения (Bipartite Matching / Hungarian algorithm) с целью минимизировать суммарный ETA по всем пассажирам.</p>
      <p><strong>Защита от двойного назначения водителя:</strong> когда алгоритм выбрал водителя <code>D</code> для поездки <code>T</code>, на водителя ставится атомарная аренда (lease) с TTL 15 секунд (например, Redis <code>SET driver_lock:{D} {trip_id} NX EX 15</code> или CAS в акторе города):</p>
      <ol>
        <li>Только получив lock, сервис переводит статус водителя в <code>OFFERED</code> и шлёт push-оффер в приложение водителя.</li>
        <li>Пока висит lock, другие запросы матчинга пропускают водителя <code>D</code>.</li>
        <li>Если водитель нажал «Принять», Dispatch проверяет владение токеном (<code>lock_value == trip_id</code>) и в транзакции Trip DB фиксирует <code>status = MATCHED, driver_id = D</code>.</li>
        <li>Если за 15 секунд водитель не ответил или отказался, lock истекает, водитель возвращается в <code>AVAILABLE</code>, а поездка переходит к следующему кандидату из списка.</li>
      </ol>

      <h3>3. Динамическое ценообразование (Surge Pricing) по ячейкам H3</h3>
      <p>Surge решает задачу балансировки рынка: поднимает цену в зоне дефицита, чтобы привлечь водителей из соседних районов и отсечь несрочный спрос. Потоковый процессор (Apache Flink / Samza) читает из Kafka события открытых экранов заказа (спрос) и GPS свободных водителей (предложение), агрегируя их по ячейкам <strong>H3 resolution 7–8</strong> в скользящих окнах по 1–2 минуты. Благодаря гексагонам легко делать пространственное сглаживание по 6 равноудалённым соседям, чтобы цена не скакала резко с ×1.0 до ×2.5 при переходе через улицу. Полученный коэффициент фиксируется в подписанном <code>quote_token</code> с TTL 2–3 минуты: если пассажир подтверждает заказ, система списывает именно обещанную цену.</p>

      <div class="widget-card" id="uberCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор геоиндекса H3 и потока GPS-координат</div>
            <div class="widget-subtitle">Измените масштаб флота, частоту пинга и разрешение H3 — оцените QPS, RAM и охват поиска</div>
          </div>
          <span class="badge badge-emerald">H3 &amp; GPS Sizing</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="uberPresets">
            <button type="button" class="preset-btn" data-preset="city">Мегаполис (100K водителей)</button>
            <button type="button" class="preset-btn" data-preset="rush">Час пик страны (1M)</button>
            <button type="button" class="preset-btn" data-preset="global">Глобальный Uber (5M)</button>
            <button type="button" class="preset-btn" data-preset="nye">Новогодняя ночь (пик ×2)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ubDrivers">Активных водителей на линии</label>
                <span class="calc-field-val" id="ubDriversVal"></span>
              </div>
              <input type="range" id="ubDrivers" min="50" max="10000" step="50" value="5000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ubInterval">Интервал GPS-пинга (сек)</label>
                <span class="calc-field-val" id="ubIntervalVal"></span>
              </div>
              <input type="range" id="ubInterval" min="1" max="15" step="1" value="4" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ubH3Res">Разрешение H3 (Resolution)</label>
                <span class="calc-field-val" id="ubH3ResVal"></span>
              </div>
              <input type="range" id="ubH3Res" min="7" max="9" step="1" value="8" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ubKring">Радиус поиска k-ring (колец)</label>
                <span class="calc-field-val" id="ubKringVal"></span>
              </div>
              <input type="range" id="ubKring" min="1" max="5" step="1" value="2" />
            </div>
          </div>

          <div class="calc-metrics" id="uberMetrics"></div>
          <div class="calc-verdict" id="uberVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="failures-traps">Отказы, деградация и ловушки продакшена</h2>
      <div class="accordion-list" id="uberTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>«Прыгающий» GPS в плотной застройке и тоннелях (Urban Canyon)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> отражение спутникового сигнала от небоскрёбов смещает координаты машины на 50–150 метров. Машина на экране пассажира «прыгает» по крышам, а ETA-движок считает, что водитель съехал на встречную полосу.</p>
            <p><strong>Защита:</strong> фильтр Калмана и HMM Map Matching (привязка серии точек с учётом скорости и вектора движения к реальному сегменту дорожного графа), а также фильтрация нефизичных скачков скорости (> 200 км/ч).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Гонка на границе таймаута оффера (Late Accept)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> водителю дали 15 секунд на принятие заказа. На 14.9 с он нажал «Принять», пакет шёл по мобильной сети 1.2 секунды. За это время lease истёк, и Dispatch успел отдать поездку водителю #2.</p>
            <p><strong>Защита:</strong> оптимистичная проверка версии в Trip DB (<code>UPDATE trips SET driver_id=$1, status='MATCHED', version=version+1 WHERE trip_id=$2 AND status='REQUESTED' AND offer_id=$3</code>). Опоздавший водитель получает явный ответ «Заказ уже передан другому», исключая ситуацию, когда к одному пассажиру едут две машины.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Аэропорт и стадион: горячая H3-ячейка на 2 000 водителей</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> в накопителе аэропорта стоит 1 500 водителей в одной ячейке H3. При каждом запросе пассажира расчёт дорожного ETA для всех 1 500 машин положит Routing-сервис.</p>
            <p><strong>Защита:</strong> для аэропортов и крупных вокзалов включают отдельную геозону с виртуальной FIFO-очередью водителей (кто дольше ждёт — тому заказ) и ограничивают выборку на ETA-расчёт (top 30–50 ближайших либо первых в очереди).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Падение регионального шарда Geo-Index</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> узел с in-memory геоиндексом Лондона перезагрузился. Нужно ли восстанавливать его из дискового бэкапа?</p>
            <p><strong>Защита:</strong> нет! Бэкап минутной давности бесполезен — машины уже уехали. Так как каждый активный водитель шлёт GPS каждые 4 секунды, свежеподнятый узел (или горячая standby-реплика) полностью восстанавливает актуальную карту города за 5–8 секунд естественным потоком пингов. Чтобы переключение прошло без провала в поиске, держат активную репликацию (consistent hash ring с RF=2–3).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Сбой ETA-сервиса во время пикового часа</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> сервис дорожного графа перегружен и отвечает по 3 секунды, блокируя весь матчинг.</p>
            <p><strong>Защита:</strong> деградация (graceful degradation) по короткому таймауту (150–250 мс) с фоллбэком на предвычисленную матрицу средних скоростей между H3-ячейками (или Haversine × локальный коэффициент кривизны дорог 1.35). Матчинг продолжает работать с небольшой потерей точности ETA.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="uberLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Uber» на разных грейдах</div>
            <div class="widget-subtitle">Сравните глубину проработки геоиндексов, матчинга и отказов</div>
          </div>
          <span class="badge badge-violet">Калибровка грейда</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ответ:</strong> сохраняем координаты водителей в таблицу PostgreSQL с PostGIS, на заказ пассажира делаем <code>SELECT ... ORDER BY ST_Distance(...) LIMIT 5</code> и отправляем пуш ближайшему водителю.</p>
            <p><strong>Проблемы:</strong> 1.25M UPDATE/сек на PostGIS-индексе мгновенно убьют диск и VACUUM; поиск по прямой игнорирует дороги и реки; нет защиты от одновременного предложения одного водителя двум пассажирам.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> решение работает до нескольких сотен водителей, но полностью рассыпается на реальном масштабе.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> выносит живые координаты в память (Redis GEO / Geohash или H3), разделяет Location Service и Trip Service, добавляет двухшаговый поиск (геоиндекс + ETA), блокировку водителя на время оффера и Kafka для аналитики и Surge.</p>
            <p><strong>Чего не хватает до L6:</strong> поверхностное сравнение QuadTree/Geohash/H3, нет разбора batch matching (оптимизация по окну 2–5 с), нет защиты от гонки на границе TTL оффера, нет адаптивного интервала пинга и обработки горячих точек (аэропорт).</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Основной каркас верный, но не хватает эксплуатационных деталей.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Геометрия и физика хранения:</strong> аргументирует выбор H3 (6 равноудалённых соседей, O(1) обновление без перестройки дерева как в QuadTree, естественное сглаживание Surge) и доказывает, что весь живой индекс помещается в гигабайты RAM и сам «прогревается» за 5–8 секунд после рестарта без дисковых бэкапов.</p>
            <p><strong>2. Глобальная оптимизация и строгие инварианты:</strong> заменяет жадный матчинг на оконный Batch Bipartite Matching по дорожному ETA, разделяет идемпотентность заказа, lease на водителя и CAS-переходы в Trip State Machine (защита от Late Accept).</p>
            <p><strong>3. Краевые случаи реального мира:</strong> выделяет FIFO-очереди для аэропортов, HMM Map Matching против шумного GPS в мегаполисах, cell-based изоляцию по городам (падение Лондона не затрагивает Париж) и фоллбэк ETA при перегрузке дорожного графа.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff/Principal уровень — инженер видит связь алгоритмов, геометрии, консистентности и бизнес-метрик.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="uberQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена геосервисов и диспетчеризации</div>
            <div class="widget-subtitle">Проверьте свои решения на реальных узких местах</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="uberQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="uberQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и пропишите разбор трёх задач:</p>
      <ol>
        <li>Как меняется частота GPS-пинга водителя, если он стоит на месте, едет свободным по трассе или приближается к точке подачи пассажира (adaptive location polling), и сколько батареи/QPS это экономит?</li>
        <li>Пассажир видит на карте 6 машинок вокруг себя до заказа. Должна ли эта картинка запрашивать точный ETA и блокировать водителей, или её можно строить из асинхронной реплики H3 с допустимым лагом 3–5 секунд?</li>
        <li>Как спроектировать защиту от GPS-спуфинга (водители подделывают координаты, чтобы встать в зону высокого Surge или в начало очереди аэропорта)?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Uber Engineering — «H3: Uber’s Hexagonal Hierarchical Spatial Index» (2018)</strong> — почему гексагоны победили Geohash и S2 для матчинга и динамического ценообразования.</li>
        <li><strong>Uber Engineering — «Schemaless / Docstore: Distributed Database at Uber»</strong> — как Uber хранит и масштабирует поездки с высокой доступностью.</li>
        <li><strong>Uber Marketplace Matching &amp; Batch Dispatch Notes</strong> — математика оконного двудольного матчинга вместо жадного выбора ближайшего водителя.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive SVG Diagram */
    const nodes = {
      driver: {
        title: 'Driver App (Мобильный клиент водителя)',
        latency: 'Пинг каждые 3–5 с (адаптивно)',
        role: 'Собирает сырые координаты GPS + гироскоп/акселерометр, шлёт их по постоянному соединению и принимает push-офферы на поездки.',
        failure: 'Потеря сотовой связи в подземной парковке или тоннеле обрывает пинги; на слабом 3G пакеты приходят с задержкой и не по порядку.',
        mitigation: 'Локальная буферизация маршрута для трека поездки, клиентский timestamp, отбрасывание устаревших пингов на сервере, эвикция водителя из поиска после 30 с тишины.'
      },
      edge: {
        title: 'GeoDNS + Edge Termination (gRPC / QUIC)',
        latency: '15–40 мс до ближайшего региона',
        role: 'Направляет мобильных клиентов в ближайший региональный дата-центр (cell), держит миллионы долгих соединений и гасит переподключения.',
        failure: 'Мобильный клиент постоянно меняет соты и Wi-Fi на LTE — смена IP рвёт обычные TCP-сессии.',
        mitigation: 'HTTP/3 (QUIC) с Connection Migration сохраняет сессию при смене сети без повторного TLS handshake.'
      },
      ingest: {
        title: 'Location Ingestion & Map Matching',
        latency: 'p99 < 10 мс на обработку пакета',
        role: 'Принимает 1.25M пингов/с, фильтрует GPS-выбросы, привязывает точку к дорожному сегменту (HMM Map Matching), вычисляет H3 CellID и обновляет геоиндекс + шлёт в Kafka.',
        failure: 'Замедление Kafka не должно тормозить обновление оперативного геоиндекса.',
        mitigation: 'Асинхронная отправка в Kafka с локальным ring-buffer и дропом старых телеметрических кадров при перегрузке (load shedding).'
      },
      geoindex: {
        title: 'H3 In-Memory Geo-Index',
        latency: 'p99 чтения k-ring < 2 мс',
        role: 'Хранит отображение h3_cell → множество свободных водителей и таблицу driver_id → live_state. Шардирован по городам и регионам.',
        failure: 'Потеря узла стирает данные в RAM.',
        mitigation: 'Активная репликация (RF=2) плюс естественное самовосстановление за 5–8 секунд из потока GPS-пингов — дисковые бэкапы не нужны.'
      },
      kafka: {
        title: 'Kafka Telemetry & Events Stream',
        latency: 'Асинхронная обработка (секунды)',
        role: 'Питает расчёт Surge Pricing в Flink, построение пробок, аналитику, антифрод и аудит маршрутов для разбора споров по цене.',
        failure: 'Перекос партиций, если партиционировать строго по city_id (Мехико или Нью-Йорк забьют одну партицию).',
        mitigation: 'Партиционирование по (city_id, h3_res6) или driver_id для равномерной нагрузки по консьюмерам.'
      },
      rider: {
        title: 'Rider App (Приложение пассажира)',
        latency: 'Открытие карты < 300 мс · Подбор машины 2–15 с',
        role: 'Показывает доступные машины вокруг, запрашивает фиксированную цену (quote), инициирует поездку с Idempotency-Key и получает живую позицию назначенного водителя.',
        failure: 'Двойное нажатие «Заказать» при плохой сети может создать две параллельные поездки.',
        mitigation: 'Уникальный Idempotency-Key на каждую попытку заказа и отображение активной поездки при ретрае.'
      },
      gateway: {
        title: 'API Gateway (Auth, Rate Limit, Idempotency)',
        latency: '2–8 мс',
        role: 'Аутентифицирует пользователя, проверяет квоты и маршрутизирует запрос в нужный региональный cell по координатам pickup.',
        failure: 'Кросс-региональный трафик при ошибке гео-роутинга добавляет 100+ мс и ломает локальность шарда.',
        mitigation: 'Маршрутизация по pickup_city_id на уровне L7-прокси прямо в локальный кластер города.'
      },
      dispatch: {
        title: 'Dispatch & Matching Engine',
        latency: 'Окно батча 2–5 с · Lock < 5 мс',
        role: 'Собирает открытые заказы, запрашивает кандидатов из H3 Geo-Index, получает матрицу ETA, решает задачу назначения, ставит атомарный lock на водителя и управляет офферами.',
        failure: 'Двойное назначение водителя или гонка при опоздавшем ответе (Late Accept).',
        mitigation: 'Атомарный lease на driver_id (TTL 15 с) с привязкой к trip_id + условный CAS-переход в Trip Store.'
      },
      eta: {
        title: 'ETA Routing & Surge Pricing',
        latency: 'Matrix ETA p99 < 80 мс · Surge lookup < 3 мс',
        role: 'Считает дорожное время подачи для топ-30 кандидатов и отдаёт текущий множитель Surge по ячейке H3 (предвычисленный Flink в Redis).',
        failure: 'Всплеск запросов в дождь/час пик перегружает расчёт матрицы маршрутов.',
        mitigation: 'Кэширование ETA между популярными парами H3-ячеек и фоллбэк на предвычисленные таблицы скоростей по таймауту.'
      },
      tripdb: {
        title: 'Trip Store (Шардированный SQL / Docstore)',
        latency: 'p99 транзакции: 10–25 мс',
        role: 'Источник правды по состоянию поездки, привязанному водителю, согласованной цене и истории переходов статусов.',
        failure: 'Несогласованность между сменой статуса поездки и списанием оплаты в конце.',
        mitigation: 'Transactional Outbox для публикации события TRIP_COMPLETED в платёжную систему и оптимистичная блокировка по version.'
      }
    };

    const inspectorEl = rootEl.querySelector('#uberInspector');
    const svgNodes = rootEl.querySelectorAll('#uberArchWidget .svg-node');

    function renderNode(key) {
      const info = nodes[key];
      if (!info || !inspectorEl) return;
      svgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Типичный сбой</div>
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
    renderNode('driver');

    /* 2. H3 & GPS Ingestion Calculator */
    const h3Specs = {
      7: { edgeKm: 1.22, areaKm2: 5.16, desc: 'крупные районы / Surge на окраинах' },
      8: { edgeKm: 0.46, areaKm2: 0.74, desc: 'стандарт Uber для матчинга и городского Surge' },
      9: { edgeKm: 0.17, areaKm2: 0.11, desc: 'плотный центр мегаполиса / квартальный уровень' }
    };

    const presets = {
      city: { drivers: 100, interval: 4, res: 8, kring: 2 },
      rush: { drivers: 1000, interval: 4, res: 8, kring: 2 },
      global: { drivers: 5000, interval: 4, res: 8, kring: 2 },
      nye: { drivers: 9000, interval: 3, res: 9, kring: 3 }
    };

    const uEls = {
      drivers: rootEl.querySelector('#ubDrivers'),
      interval: rootEl.querySelector('#ubInterval'),
      res: rootEl.querySelector('#ubH3Res'),
      kring: rootEl.querySelector('#ubKring'),
      driversVal: rootEl.querySelector('#ubDriversVal'),
      intervalVal: rootEl.querySelector('#ubIntervalVal'),
      resVal: rootEl.querySelector('#ubH3ResVal'),
      kringVal: rootEl.querySelector('#ubKringVal'),
      metrics: rootEl.querySelector('#uberMetrics'),
      verdict: rootEl.querySelector('#uberVerdict')
    };

    function recalcUber() {
      if (!uEls.drivers) return;
      const driversK = Number(uEls.drivers.value);
      const drivers = driversK * 1000;
      const interval = Number(uEls.interval.value);
      const res = Number(uEls.res.value);
      const k = Number(uEls.kring.value);
      const spec = h3Specs[res];

      uEls.driversVal.textContent = driversK >= 1000 ? `${(driversK / 1000).toFixed(2).replace(/\.00$/, '')}M` : `${driversK}K`;
      uEls.intervalVal.textContent = `раз в ${interval} с`;
      uEls.resVal.textContent = `Res ${res} (ребро ~${spec.edgeKm} км)`;
      uEls.kringVal.textContent = `k = ${k}`;

      const writeQps = drivers / interval;
      const rawRamMB = (drivers * 96) / (1024 * 1024); // ~96 bytes per driver + map overhead
      const indexRamGB = (rawRamMB * 3) / 1024; // ~3x structure + replicas
      const bandwidthMbps = (writeQps * 80 * 8) / (1024 * 1024);
      const cellsChecked = 1 + 3 * k * (k + 1);
      const coveredAreaKm2 = cellsChecked * spec.areaKm2;
      const approxRadiusKm = spec.edgeKm * (1.732 * k + 0.87);

      const qpsDisplay = writeQps >= 1e6 ? `${(writeQps / 1e6).toFixed(2)}M / с` : `${Math.round(writeQps / 1000)}K / с`;

      uEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Поток записей GPS</div>
          <div class="metric-value">${qpsDisplay}</div>
          <div class="metric-hint">входящие обновления координат</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">RAM под геоиндекс (с запасом)</div>
          <div class="metric-value">${indexRamGB >= 1 ? indexRamGB.toFixed(2) + ' ГБ' : Math.round(indexRamGB * 1024) + ' МБ'}</div>
          <div class="metric-hint">чистые записи: ${Math.round(rawRamMB)} МБ</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Сетевой трафик GPS</div>
          <div class="metric-value">${bandwidthMbps >= 1000 ? (bandwidthMbps / 1000).toFixed(2) + ' Гбит/с' : Math.round(bandwidthMbps) + ' Мбит/с'}</div>
          <div class="metric-hint">80 байт Protobuf на пакет</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Ячеек в k-ring поиске</div>
          <div class="metric-value">${cellsChecked}</div>
          <div class="metric-hint">формула 1 + 3k(k + 1)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Площадь зоны поиска</div>
          <div class="metric-value">${coveredAreaKm2.toFixed(1)} км²</div>
          <div class="metric-hint">примерный радиус ~${approxRadiusKm.toFixed(1)} км</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Профиль ячейки H3 Res ${res}</div>
          <div class="metric-value">${spec.areaKm2} км²</div>
          <div class="metric-hint">${spec.desc}</div>
        </div>
      `;

      const notes = [];
      if (writeQps > 500000) {
        notes.push(`При ${qpsDisplay} шардируйте H3-индекс по регионам/городам (cell-based): каждый региональный кластер обслуживает локальный срез в десятки тысяч QPS полностью в памяти.`);
      } else {
        notes.push(`Нагрузка ${qpsDisplay} спокойно держится небольшим пулом in-memory шардов (Redis / Go-сервисы с RWMutex на шардах H3).`);
      }
      if (cellsChecked > 37) {
        notes.push(`k = ${k} проверяет ${cellsChecked} ячеек за запрос — для больших радиусов лучше перейти на более крупное разрешение H3 (например, Res ${Math.max(7, res - 1)}) или искать итеративно, расширяя k только если машин не хватило.`);
      }
      if (interval <= 2) {
        notes.push(`Интервал ${interval} с удваивает нагрузку на ingest и садит батарею водителя: используйте частый пинг только для машин в статусе ARRIVING/IN_PROGRESS, а для свободных — 4–6 с.`);
      }

      uEls.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['drivers', 'interval', 'res', 'kring'].forEach((k) => {
      if (uEls[k]) uEls[k].addEventListener('input', recalcUber);
    });
    rootEl.querySelectorAll('#uberPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        uEls.drivers.value = p.drivers;
        uEls.interval.value = p.interval;
        uEls.res.value = p.res;
        uEls.kring.value = p.kring;
        recalcUber();
      });
    });
    recalcUber();

    /* 3. Accordion */
    rootEl.querySelectorAll('#uberTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Level Tabs */
    const lvlWidget = rootEl.querySelector('#uberLevels');
    if (lvlWidget) {
      const btns = lvlWidget.querySelectorAll('.tab-btn');
      const panels = lvlWidget.querySelectorAll('.tab-panel');
      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.tab;
          btns.forEach((b) => b.classList.toggle('active', b === btn));
          panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === id));
        });
      });
    }

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Почему для живого индекса движущихся водителей Uber H3 предпочтительнее QuadTree?',
        options: [
          'QuadTree не работает в Южном полушарии',
          'H3 не требует оперативной памяти и работает прямо поверх CSV-файлов',
          'QuadTree не умеет искать в радиусе',
          'В H3 смена ячейки водителя стоит O(1) без перестройки и блокировок дерева, а у каждого гексагона ровно 6 равноудалённых соседей без диагонального искажения'
        ],
        answer: 3,
        explanation: 'QuadTree хорош для статичных объектов (POI), но при 1.25M обновлений/с постоянное перераспределение узлов создаёт write contention. H3 даёт O(1) доступ по 64-битному ID и ровную геометрию k-ring.'
      },
      {
        q: '2. Зачем после отбора 30 ближайших водителей через H3 Dispatch всё равно вызывает отдельный ETA-сервис?',
        options: [
          'Евклидово расстояние не учитывает реки, односторонние улицы, развязки и пробки; водитель в 400 м по прямой может ехать 12 минут',
          'Потому что H3 не знает широту и долготу водителя',
          'Чтобы искусственно замедлить поиск и показать анимацию в приложении',
          'Чтобы списать комиссию с водителя'
        ],
        answer: 0,
        explanation: 'Пространственный индекс быстро отсекает 99.99% лишних машин, но финальное ранжирование обязано опираться на дорожный граф и живые пробки.'
      },
      {
        q: '3. Сервер с in-memory геоиндексом для всего Чикаго внезапно перезагрузился. Как правильно восстановить его состояние?',
        options: [
          'Загрузить ночной дамп из S3 и проиграть WAL за последний час',
          'Остановить приём заказов на 10 минут до полной переиндексации',
          'Переключить трафик на горячую реплику; поднятый узел сам заполнится актуальными координатами за 5–8 секунд из потока GPS-пингов',
          'Переключиться на чтение координат из аналитического ClickHouse'
        ],
        answer: 2,
        explanation: 'GPS-координаты устаревают через несколько секунд. Дисковый WAL здесь бессмысленен: достаточно репликации в памяти (RF=2) и естественного прогрева из живого потока.'
      },
      {
        q: '4. Два пассажира в одном квартале вызвали такси в одну миллисекунду, и оба алгоритма выбрали водителя D-77. Как гарантировать, что водитель не получит два заказа одновременно?',
        options: [
          'Полагаться на то, что мобильное приложение водителя скроет второй экран',
          'Ставить атомарный lease (SET NX EX 15) на driver_id перед отправкой оффера и фиксировать принятие через CAS-переход в Trip DB',
          'Запускать глобальный 2PC между всеми городами',
          'Удалять водителя из таблицы пользователей на время оффера'
        ],
        answer: 1,
        explanation: 'Атомарная аренда с коротким TTL отсекает конкурентные офферы, а условный UPDATE (CAS) в Trip DB страхует от гонки на границе истечения таймаута (Late Accept).'
      },
      {
        q: '5. Почему современный Dispatch собирает заказы в батчи по 2–5 секунд вместо мгновенного жадного назначения?',
        options: [
          'Потому что SQL-база не умеет делать INSERT быстрее чем раз в 5 секунд',
          'Чтобы успеть показать рекламу пассажиру',
          'Чтобы снизить частоту GPS-пингов',
          'Оконный двудольный матчинг (Bipartite Matching) глобально минимизирует суммарное время подачи для всех пассажиров в районе, а не только для первого пришедшего запроса'
        ],
        answer: 3,
        explanation: 'Жадный алгоритм может отдать единственную удобную машину первому пассажиру с выигрышем 30 секунд и заставить второго ждать 9 минут. Батч-оптимизация на 2–5 секунд резко улучшает средний ETA.'
      },
      {
        q: '6. В аэропорту стоит 1 200 свободных водителей в одной ячейке H3. Что сломается при наивной реализации матчинга?',
        options: [
          'Каждый заказ пассажира отправит 1 200 пар на расчёт дорожного ETA, перегрузив Routing-сервис, и нарушит справедливую очередь ожидания',
          'Закончатся 64-битные идентификаторы H3',
          'У всех водителей разрядится GPS-модуль',
          'Kafka перестанет принимать сообщения'
        ],
        answer: 0,
        explanation: 'Горячие геозоны вроде аэропортов выделяют в специальную логику с виртуальной FIFO-очередью и жёстким лимитом кандидатов на расчёт ETA.'
      }
    ];

    const quizContainer = rootEl.querySelector('#uberQuizContainer');
    const quizReset = rootEl.querySelector('#uberQuizReset');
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

    if (quizReset) {
      quizReset.addEventListener('click', () => {
        Object.keys(answers).forEach((k) => delete answers[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 6. Practice Notes */
    const notesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const toggle = document.getElementById('notesToggleBtn');
        if (toggle) toggle.click();
      });
    }
  }
};
