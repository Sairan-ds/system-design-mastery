window.SD_LESSONS['35-design-google-maps'] = {
  lead: 'Картографический сервис планетарного масштаба решает две разные задачи: отдавать триллионы потенциальных тайлов без взрыва хранилища и строить кратчайший маршрут по графу из миллиарда перекрёстков за 50 миллисекунд с учётом живых пробок.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, границы и математика планеты</h2>
      <p>Google Maps сочетает экстремальный read-heavy трафик отображения карты с тяжёлыми графовыми вычислениями навигации и потоковой аналитикой пробок. Спроектировать все три подсистемы на одном хранилище невозможно: у них разные профили кэширования и обновления данных.</p>

      <h3>Функциональные требования и non-goals</h3>
      <ul>
        <li><strong>Рендеринг карты:</strong> плавное панорамирование и масштабирование по 22 уровням зума (<code>z = 0..21</code>) на мобильных устройствах и в вебе.</li>
        <li><strong>Построение маршрута и ETA:</strong> поиск оптимального пути (авто, пешком) с учётом живых пробок, ограничений поворотов и альтернативных веток за p99 < 300–500 мс.</li>
        <li><strong>Пошаговая навигация и перестроение:</strong> отслеживание позиции пользователя, определение съезда с маршрута (off-route) и быстрый пересчёт пути.</li>
        <li><strong>Живые пробки (Traffic):</strong> приём обезличенной GPS-телеметрии и обновление весов дорожных сегментов в течение 1–2 минут.</li>
        <li><strong>Non-goals:</strong> Street View (панорамы), отзывы о заведениях и поиск POI по тексту (это отдельный поисковый индекс вроде урока 21).</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Зададим масштаб: <strong>1 миллиард DAU</strong>, <strong>5M одновременных навигационных сессий</strong>, дорожный граф планеты ~1 миллиард узлов и ~2.5 миллиарда направленных рёбер.</p>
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
              <td>Теоретическое число тайлов на z = 21</td>
              <td class="mono">4<sup>21</sup> = 4 398 046 511 104 (~4.4 трлн тайлов)</td>
              <td>Если отрендерить всю планету в PNG по 50 КБ, выйдет ~200 ПБ! 71% Земли — океаны, ещё 20% — пустыни и леса. Хранить все растровые тайлы заранее бессмысленно.</td>
            </tr>
            <tr>
              <td>Реальный объём векторных тайлов (MVT)</td>
              <td class="mono">~1–2% освоенной суши на z=15..16 (overzoom до z=21) → десятки ТБ</td>
              <td>Переход с растра (PNG) на векторные тайлы (Protobuf MVT) и overzoom на клиенте сжимает хранение на 3–4 порядка и позволяет вращать карту в 3D.</td>
            </tr>
            <tr>
              <td>Память под дорожный граф планеты</td>
              <td class="mono">1B узлов × 16 Б + 2.5B рёбер × 16 Б ≈ 56 ГБ raw (~150–250 ГБ с CH/CRP)</td>
              <td>Граф целого континента (Европа или США) легко помещается в RAM одного мощного сервера (128–256 ГБ)! Не нужно распределять один Dijkstra по сети.</td>
            </tr>
            <tr>
              <td>Поток GPS-телеметрии навигаторов</td>
              <td class="mono">5M активных сессий, батч каждые 15 с → ~330K write QPS (по 15 точек в пакете)</td>
              <td>Клиент батчит GPS-точки и отправляет раз в 15–30 секунд — это режет число HTTP/gRPC-запросов в 15 раз и бережёт батарею.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Почему граф маршрутизации держат целиком в RAM региона, а не в графовой БД</div>
        <p>Классическая ошибка на интервью — предложить Neo4j или шардировать граф дорог по 20 узлам. Обход графа (Dijkstra / A* / CH) делает миллионы случайных переходов по указателям. Один сетевой хоп (0.5 мс) на каждом переходе превратит поиск пути в десятки секунд. В продакшене дорожный граф компилируют в компактные бинарные массивы (CSR — Compressed Sparse Row) и загружают целиком в оперативную память stateless-воркеров маршрутизации по крупным регионам (Европа, Северная Америка, Азия).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Форматы тайлов, структура графа и API</h2>
      <pre><code>// 1. Адресация картографических тайлов (Web Mercator Slippy Map)
GET https://tiles.cdn.example/v3/{z}/{x}/{y}.mvt
// Cache-Control: public, max-age=86400, stale-while-revalidate=604800
// Тело: Mapbox Vector Tile (Protobuf + brotli/gzip), геометрия дорог, зданий, подписей

// 2. Компактное представление графа в памяти (Compressed Sparse Row)
Node { id: uint32, lat_e7: int32, lon_e7: int32, edge_offset: uint32 }
Edge { target_node: uint32, length_m: uint16, base_time_ds: uint16, road_class: uint8 }
// Живые веса пробок хранятся в отдельном массиве float/uint16 live_time[edge_id],
// чтобы обновлять скорости каждую минуту без пересборки топологии графа!

// 3. API построения маршрута
POST /v1/directions
{
  "origin": [52.5200, 13.4050],
  "destination": [48.1351, 11.5820],
  "mode": "driving",
  "depart_at": "now",
  "alternatives": 2
}
// Ответ: polyline (encoded), distance_m, eta_sec, turn_by_turn[], route_version_id

// 4. Батчевая отправка телеметрии (для расчёта пробок)
POST /v1/telemetry/batch  { session_hash, points: [{ lat, lon, speed, ts }, ...] }</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура Google Maps</h2>
      <p>Система разделена на три независимых контура: <strong>Map Tile Delivery</strong> (CDN-first), <strong>Routing &amp; ETA Engine</strong> (in-memory граф с быстрой кастомизацией весов) и <strong>Traffic Telemetry Pipeline</strong> (потоковый расчёт скоростей и детекция перекрытий).</p>

      <div class="widget-card" id="mapsArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура картографии, маршрутизации и пробок</div>
            <div class="widget-subtitle">Кликните по любому компоненту, чтобы увидеть его нагрузку и сценарии сбоя</div>
          </div>
          <span class="badge badge-accent">Tiles + Routing + Traffic</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 310" role="img" aria-label="Архитектура Google Maps">
              <defs>
                <marker id="arrowhead-35" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Client -> CDN -> Tile Builder -> Object Store -->
                <line class="svg-arrow" x1="122" y1="64" x2="168" y2="64" marker-end="url(#arrowhead-35)" />
                <line class="svg-arrow" x1="302" y1="64" x2="350" y2="64" marker-end="url(#arrowhead-35)" />
                <line class="svg-arrow" x1="490" y1="64" x2="540" y2="64" marker-end="url(#arrowhead-35)" />
                <!-- Client -> Routing API -> Routing Engine -> Graph Store -->
                <path class="svg-arrow" d="M 66 98 L 66 196 L 166 196" marker-end="url(#arrowhead-35)" />
                <line class="svg-arrow" x1="302" y1="196" x2="350" y2="196" marker-end="url(#arrowhead-35)" />
                <line class="svg-arrow" x1="490" y1="196" x2="540" y2="196" marker-end="url(#arrowhead-35)" />
                <!-- Telemetry -> Traffic Stream -> Live Weights into Routing -->
                <path class="svg-arrow" d="M 678 196 L 716 196" marker-end="url(#arrowhead-35)" />
                <path class="svg-arrow" d="M 768 162 L 768 98" marker-end="url(#arrowhead-35)" />
                <path class="svg-arrow" d="M 716 64 L 680 64" marker-end="url(#arrowhead-35)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 608 162 L 608 134 L 420 134 L 420 160" marker-end="url(#arrowhead-35)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="12" y="30" width="110" height="68" rx="10" />
                <text class="node-label" x="67" y="58" text-anchor="middle">Maps SDK</text>
                <text class="node-sub" x="67" y="77" text-anchor="middle">WebGL / Metal</text>
              </g>

              <g class="svg-node" data-node="cdn" tabindex="0">
                <rect x="170" y="30" width="132" height="68" rx="10" />
                <text class="node-label" x="236" y="58" text-anchor="middle">Tile CDN (PoP)</text>
                <text class="node-sub" x="236" y="77" text-anchor="middle">99% Cache Hit</text>
              </g>

              <g class="svg-node" data-node="tilegen" tabindex="0">
                <rect x="352" y="30" width="138" height="68" rx="10" />
                <text class="node-label" x="421" y="58" text-anchor="middle">Tile Pipeline</text>
                <text class="node-sub" x="421" y="77" text-anchor="middle">MVT + Prebuild</text>
              </g>

              <g class="svg-node" data-node="blob" tabindex="0">
                <rect x="542" y="30" width="136" height="68" rx="10" />
                <text class="node-label" x="610" y="58" text-anchor="middle">Map Blob Store</text>
                <text class="node-sub" x="610" y="77" text-anchor="middle">S3 / Tile Archives</text>
              </g>

              <g class="svg-node" data-node="mapdata" tabindex="0">
                <rect x="718" y="30" width="108" height="68" rx="10" />
                <text class="node-label" x="772" y="58" text-anchor="middle">Road Graph DB</text>
                <text class="node-sub" x="772" y="77" text-anchor="middle">OSM / Edits</text>
              </g>

              <g class="svg-node" data-node="routeapi" tabindex="0">
                <rect x="170" y="162" width="132" height="68" rx="10" />
                <text class="node-label" x="236" y="190" text-anchor="middle">Routing Gateway</text>
                <text class="node-sub" x="236" y="209" text-anchor="middle">Snap + Region</text>
              </g>

              <g class="svg-node" data-node="engine" tabindex="0">
                <rect x="352" y="162" width="138" height="68" rx="10" />
                <text class="node-label" x="421" y="190" text-anchor="middle">CRP / CH Engine</text>
                <text class="node-sub" x="421" y="209" text-anchor="middle">In-Memory Graph</text>
              </g>

              <g class="svg-node" data-node="traffic" tabindex="0">
                <rect x="542" y="162" width="136" height="68" rx="10" />
                <text class="node-label" x="610" y="190" text-anchor="middle">Traffic &amp; ETA ML</text>
                <text class="node-sub" x="610" y="209" text-anchor="middle">Live Speeds (GNN)</text>
              </g>

              <g class="svg-node" data-node="telemetry" tabindex="0">
                <rect x="718" y="162" width="108" height="68" rx="10" />
                <text class="node-label" x="772" y="190" text-anchor="middle">Telemetry Bus</text>
                <text class="node-sub" x="772" y="209" text-anchor="middle">Kafka + Flink</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="mapsInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: векторные тайлы, Contraction Hierarchies и CRP</h2>

      <h3>1. Векторные тайлы против растровых (и почему z = 21 не хранят)</h3>
      <p>Мир проецируют на квадрат (Web Mercator) и режут квадродеревом: на зуме <code>z = 0</code> вся Земля — 1 тайл; на зуме <code>z</code> сетка состоит из <code>2^z × 2^z = 4^z</code> тайлов. Ранние карты (Google Maps 2005) отдавали растровые PNG 256×256 пикселей. У растра три системных недостатка:</p>
      <ul>
        <li>Каждый стиль карты (дневной, ночной, с пробками, без подписей) требует отдельного комплекта тайлов в CDN.</li>
        <li>При вращении карты (навигация по направлению движения) надписи переворачиваются вверх ногами.</li>
        <li>Хранение глубоких уровней зума (<code>z = 17..21</code>) стоит астрономически дорого.</li>
      </ul>
      <p><strong>Векторные тайлы (MVT)</strong> содержат не пиксели, а сжатую геометрию (полилинии дорог, полигоны зданий, метки), которую GPU телефона рисует на лету. Базовые тайлы генерируют максимум до <code>z = 14..16</code>; на <code>z = 17..21</code> клиент делает <strong>overzoom</strong> (увеличивает векторный тайл уровня 15–16 без потери чёткости и без лишних сетевых запросов). Трафик снижается в 3–5 раз, а ночная тема и поворот надписей работают локально.</p>

      <h3>2. Почему чистый Dijkstra не работает на континенте — и как его ускоряют</h3>
      <p>На графе США (~50 млн перекрёстков) маршрут от Нью-Йорка до Лос-Анджелеса заставит обычный алгоритм Дейкстры просмотреть почти всю страну — десятки миллионов узлов и <strong>3–8 секунд CPU на один запрос</strong>. Даже <strong>A*</strong> (с эвристикой по прямой) и <strong>Bidirectional Dijkstra</strong> (поиск одновременно от старта и финиша) ускоряют запрос лишь в 2–10 раз — всё ещё сотни миллисекунд.</p>
      <p>Прорыв дали алгоритмы с предвычислением структуры графа:</p>
      <ul>
        <li><strong>Contraction Hierarchies (CH, Geisberger et al., 2008):</strong> на этапе препроцессинга вершины ранжируют по «важности» (дворы → улицы → проспекты → автобаны) и «стягивают» (contract) менее важные узлы, добавляя короткие рёбра-шорткаты (shortcuts), сохраняющие кратчайшие расстояния. В рантайме двунаправленный поиск идёт <em>только вверх по иерархии</em> (от двора к шоссе со старта и от двора к шоссе с финиша) и встречается на магистрали. Вместо 20 000 000 узлов алгоритм посещает <strong>~500 узлов за 0.5–2 мс</strong>!</li>
        <li><strong>Главное ограничение CH и решение — CRP / MLD (Customizable Route Planning):</strong> если на шоссе случилась авария и вес одного ребра вырос в 10 раз, в классическом CH придётся пересобирать иерархию и шорткаты по всей стране (десятки минут CPU). В <strong>CRP (Delling et al., Microsoft / OSRM MLD)</strong> задачу разбили на две фазы:
          <ol>
            <li><em>Топологическое разбиение (Metric-Independent, раз в день):</em> граф режут на иерархию ячеек (overlays, например, районы → области → страны) и фиксируют граничные вершины.</li>
            <li><em>Кастомизация весов (Metric-Dependent, раз в 1–2 минуты):</em> когда приходят свежие пробки, система пересчитывает кратчайшие пути внутри маленьких ячеек параллельно на многоядерном CPU всего за <strong>1–3 секунды</strong>! Поиск маршрута занимает ~2–5 мс и полностью учитывает живые пробки, закрытые мосты и платные дороги.</li>
          </ol>
        </li>
      </ul>

      <div class="widget-card" id="mapsCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор тайлов по зуму + Сравнение алгоритмов маршрутизации</div>
            <div class="widget-subtitle">Исследуйте экспоненциальный рост сетки тайлов и сравните стоимость поиска пути на 500 км</div>
          </div>
          <span class="badge badge-emerald">Интерактивная модель</span>
        </div>
        <div class="widget-body">
          <div class="calc-controls" style="grid-template-columns: 1fr;">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="mpZoom">Уровень масштабирования карты (Zoom Level z)</label>
                <span class="calc-field-val" id="mpZoomVal"></span>
              </div>
              <input type="range" id="mpZoom" min="0" max="21" step="1" value="14" />
            </div>
          </div>

          <div class="calc-metrics" id="mapsTileMetrics"></div>
          <div class="calc-verdict" id="mapsTileVerdict" style="margin-bottom: 20px;"></div>

          <div style="font-weight: 700; font-size: 14px; margin-bottom: 10px;">Проводник алгоритмов маршрутизации (маршрут 500 км по Европе, ~40M узлов)</div>
          <div class="tabs-bar" id="routeAlgoTabs">
            <button type="button" class="tab-btn" data-algo="dijkstra">Dijkstra</button>
            <button type="button" class="tab-btn" data-algo="bidir">Bidirectional A*</button>
            <button type="button" class="tab-btn" data-algo="ch">Contraction Hierarchies</button>
            <button type="button" class="tab-btn active" data-algo="crp">CRP / MLD (Живые пробки)</button>
          </div>
          <div id="routeAlgoDetail" class="timeline-detail"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traffic-traps">Пробки, перестроение маршрута и ловушки продакшена</h2>
      <p>Даже идеальный алгоритм поиска пути бесполезен, если веса рёбер устарели или навигатор ведёт 10 000 машин на узкую дворовую улицу.</p>

      <div class="accordion-list" id="mapsTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Эффект самосбывающегося прогноза (Routing Oscillation)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> на магистрали авария. Навигатор видит свободную двухполосную объездную дорогу и отправляет на неё сразу 3 000 водителей. Через 4 минуты объезд встаёт намертво, система перекидывает поток на соседнюю улицу, и обе дороги стоят.</p>
            <p><strong>Защита:</strong> учёт пропускной способности сегмента (capacity-aware routing) и прогнозирование будущего трафика с помощью графовых нейросетей (DeepMind + Google Maps GNN предсказывают скорость не на «сейчас», а на момент, когда машина реально доедет до этого участка через 25 минут) + рандомизированное распределение потока между близкими альтернативами.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Эстакады, дублёры и ложное перестроение маршрута</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> машина едет по эстакаде, прямо под которой проходит дублёр. Погрешность GPS в 15 метров «приклеивает» водителя к дублёру, и навигатор судорожно перестраивает маршрут каждые 5 секунд.</p>
            <p><strong>Защита:</strong> HMM Map Matching с учётом истории предыдущих точек (вероятность телепортации с эстакады на дублёр без съезда почти нулевая), скорости движения, барометра/высоты и порога гистерезиса (rerouting запускается только после 2–3 последовательных точек вне коридора маршрута).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Потеря сети в тоннеле или за городом во время навигации</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> если клиент загружает тайлы только для текущего экрана, в тоннеле или в роуминге карта превращается в серую сетку, а при промахе мимо съезда навигация умирает.</p>
            <p><strong>Защита:</strong> упреждающая загрузка (prefetch) коридора векторных тайлов вдоль всего построенного маршрута + локальный облегчённый граф офлайн-региона для аварийного перестроения на устройстве; в тоннелях — dead reckoning по датчикам скорости и гироскопу.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Одиночный медленный водитель «красит» пустую дорогу в красный</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> по ночной улице едет курьер на велосипеде с включённой автомобильной навигацией или человек остановился на обочине на 5 минут, не выключив приложение. Наивный агрегатор решает, что на улице пробка 5 км/ч.</p>
            <p><strong>Защита:</strong> минимальный кворум независимых устройств на сегменте (минимум N машин для смены живого веса), отсечение выбросов (медиана / усечённое среднее вместо среднего), фильтрация стоячих точек и смешивание живых данных с историческим профилем (день недели + час).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Недопустимые повороты (Turn Restrictions) ломают обычный граф перекрёстков</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> если моделировать перекрёсток одной вершиной, алгоритм не может выразить правило «с улицы A на улицу B поворот налево запрещён, а с C на B — разрешён» или разную задержку светофора для поворота налево и проезда прямо.</p>
            <p><strong>Защита:</strong> переход на edge-expanded graph (рёберный граф): вершинами выступают направленные дорожные сегменты, а рёбрами — разрешённые манёвры между ними с индивидуальным штрафом времени на левый поворот/светофор.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="mapsLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Google Maps» на разных грейдах</div>
            <div class="widget-subtitle">Переключайте вкладки для сравнения архитектурной зрелости</div>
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
            <p><strong>Ответ:</strong> нарезаем карту мира на PNG-картинки и кладём в S3 с CDN. Дорожный граф храним в Neo4j или таблице рёбер PostgreSQL и запускаем алгоритм Дейкстры на каждый запрос маршрута.</p>
            <p><strong>Проблемы:</strong> PNG на 21 уровне зума займут сотни петабайт; Дейкстра по БД займёт десятки секунд; не учтены живые пробки, повороты и перестроение маршрута.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> оторвано от чисел и физики графовых алгоритмов.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> переходит на векторные тайлы (MVT) через CDN и хранение только освоенной суши, выносит граф дорог в RAM и ускоряет поиск через A* или Contraction Hierarchies; добавляет Kafka-пайплайн для телеметрии и расчёта пробок.</p>
            <p><strong>Чего не хватает до L6:</strong> не видит, что классический CH ломается от минутных обновлений пробок (нужен CRP/MLD); не затрагивает edge-expanded граф для запретов поворотов, overzoom на высоких зумах, защиту от routing oscillation и батчинг телеметрии.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Понимает базовые блоки картографии и ускорения маршрутизации.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Экономика тайлов:</strong> считает <code>4^21</code>, обосновывает переход на векторные MVT + генерацию до z=15..16 с клиентским overzoom + агрессивное кэширование CDN и коридорный prefetch для офлайна.</p>
            <p><strong>2. Инженерия графа маршрутизации:</strong> объясняет CSR-представление в RAM континентальных воркеров, edge-expanded граф для turn restrictions и главное — разделение метрико-независимой топологии и быстрой кастомизации весов (<strong>CRP / MLD</strong>) вместо пересборки CH на каждую пробку.</p>
            <p><strong>3. Телеметрия и обратные связи:</strong> проектирует батчинг GPS (раз в 15 с), кворумную фильтрацию выбросов, HMM Map Matching против эстакад, предсказание пробок в будущем (time-dependent ETA / GNN) и предотвращение массового перенаправления потока на один узкий объезд.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Staff/Principal ответ, закрывающий все реальные проблемы картографического продакшена.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="mapsQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена картографии и навигации</div>
            <div class="widget-subtitle">Выберите инженерное решение и проверьте обоснование</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="mapsQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="mapsQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и запишите короткий RFC-разбор на три вопроса:</p>
      <ol>
        <li>Почему на межконтинентальном маршруте клиент может видеть 3 альтернативных пути? Как алгоритм находит осмысленно разные альтернативы, а не три почти совпадающие дороги с разницей в один поворот?</li>
        <li>Внезапно перекрыли мост через реку (авария). Как ваша система отличит временную остановку от полного перекрытия за 2–3 минуты и доставит изменение веса во все 200 инстансов Routing Engine?</li>
        <li>Как хранить и обновлять векторные тайлы при правках карты (построили новую развязку), чтобы не инвалидировать весь кэш CDN по планете?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Robert Geisberger et al. — «Contraction Hierarchies: Faster and Simpler Hierarchical Routing in Road Networks» (2008)</strong> — классическая работа по субмиллисекундному поиску пути.</li>
        <li><strong>Daniel Delling, Andrew Goldberg et al. — «Customizable Route Planning in Road Networks» (CRP, 2015)</strong> — как обновлять веса графа от живых пробок за секунды без потери скорости поиска.</li>
        <li><strong>DeepMind &amp; Google Maps — «Traffic Prediction with Advanced Graph Neural Networks» (2020)</strong> — как предсказывают ETA с учётом динамики суперсегментов дорог.</li>
        <li><strong>Mapbox Vector Tile (MVT) Specification</strong> — стандарт упаковки векторных тайлов в Protocol Buffers.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Architecture Diagram */
    const nodes = {
      client: {
        title: 'Maps Client SDK (WebGL / Metal / Vulkan)',
        latency: '60 FPS локальный рендер векторных тайлов',
        role: 'Запрашивает векторные тайлы MVT, рисует карту на GPU (стили, 3D-здания, поворот подписей), делает overzoom на z=17..21, кэширует коридор маршрута и шлёт GPS-батчи.',
        failure: 'Частые перерисовки и загрузка лишних тайлов при быстром зуме перегружают память и сеть смартфона.',
        mitigation: 'Локальный LRU-кэш тайлов на диске, отмена неактуальных запросов при скролле и батчинг телеметрии раз в 15–30 секунд.'
      },
      cdn: {
        title: 'Global Tile CDN (PoP Edge Cache)',
        latency: 'p50: 10–25 мс · Cache Hit > 98%',
        role: 'Отдаёт неизменяемые версионированные векторные тайлы по URL /v{version}/{z}/{x}/{y}.mvt максимально близко к пользователю.',
        failure: 'Массовый сброс кэша при обновлении карты создаёт шторм запросов на origin (Tile Pipeline / S3).',
        mitigation: 'Версионирование манифеста тайлов по регионам (обновляются только изменённые ячейки), Origin Shield и stale-while-revalidate.'
      },
      tilegen: {
        title: 'Tile Builder Pipeline (Офлайн + On-Demand)',
        latency: 'Пакетная сборка регионов + рендер редких тайлов < 150 мс',
        role: 'Преобразует геоданные (дороги, здания, рельеф) в упрощённые векторные тайлы для каждого уровня зума (генерализация геометрии на малых зумах).',
        failure: 'Попытка заранее отрендерить пустые океаны и леса на z=15 сжигает бюджет вычислений и хранения.',
        mitigation: 'Предгенерация только населённых регионов до z=14..15, один шаблонный «водный» тайл для океана и on-demand сборка редких пустынных квадратов.'
      },
      blob: {
        title: 'Map Tile Object Store (S3 / PMTiles / Archives)',
        latency: 'Чтение блока: 15–40 мс при промахе CDN',
        role: 'Хранит упакованные архивы векторных тайлов (например, пространственно сгруппированные блоки по кривой Гильберта, как PMTiles).',
        failure: 'Хранение миллиардов мелких MVT-файлов отдельными объектами дорого по метаданным и PUT-запросам.',
        mitigation: 'Упаковка тысяч соседних тайлов в единые архивные сегменты с чтением по HTTP Range-запросам.'
      },
      mapdata: {
        title: 'Road Graph & Geospatial Master DB',
        latency: 'Офлайн-редактирование и ежедневные/часовые компиляции',
        role: 'Хранит эталонную геометрию дорог, односторонние движения, запреты поворотов, скоростные лимиты, мосты и платные участки.',
        failure: 'Битая правка (разорванное ребро на трассе или неверный запрет поворота) может сломать маршрутизацию целого города.',
        mitigation: 'Автоматические тесты связности графа, сравнение контрольных маршрутов (golden routes) до выката и поэтапный canary-релиз графа.'
      },
      routeapi: {
        title: 'Routing Gateway (Snap-to-Road & Region Router)',
        latency: '5–15 мс',
        role: 'Привязывает координаты старта и финиша к ближайшему направленному дорожному сегменту (snap-to-road) с учётом курса движения и направляет запрос в нужный континентальный пул.',
        failure: 'Привязка к встречной полосе на шоссе заставляет навигатор предложить разворот через 10 км.',
        mitigation: 'Передача вектора направления (heading) и последних 3–5 точек GPS для однозначного выбора полосы движения.'
      },
      engine: {
        title: 'CRP / CH Routing Engine (In-Memory Graph)',
        latency: 'p50: 3–15 мс · p99 < 80 мс (даже на 1 000 км)',
        role: 'Держит скомпилированный CSR-граф региона целиком в RAM, применяет живые массивы весов пробок через фазу CRP Customization каждые 1–2 мин и строит маршрут + альтернативы.',
        failure: 'Пауза при полной замене графа в памяти вызывает скачок p99.',
        mitigation: 'Двойная буферизация массива весов (atomic pointer swap после пересчёта CRP-кастомизации в фоновом потоке).'
      },
      traffic: {
        title: 'Traffic Aggregator & ETA ML (GNN)',
        latency: 'Обновление скоростей каждые 60 секунд',
        role: 'Агрегирует скорости машин по дорожным сегментам, фильтрует выбросы, смешивает живой поток с историей и предсказывает будущую загрузку дорог.',
        failure: 'Малое число машин ночью даёт шумные оценки скорости.',
        mitigation: 'Кворумный порог, байесовское сглаживание с историческим профилем сегмента и отдельная детекция полных перекрытий.'
      },
      telemetry: {
        title: 'Telemetry Ingestion (Kafka + Flink)',
        latency: 'Сквозной лаг 15–45 секунд',
        role: 'Принимает обезличенные GPS-батчи от миллионов устройств, запускает потоковый Map Matching и отдаёт скорости сегментов в Traffic Service.',
        failure: 'Хранение GPS-треков с привязкой к user_id создаёт серьёзные риски приватности.',
        mitigation: 'Анонимизация на периметре (временный ротируемый session_hash, обрезка первых/последних 200 м поездки у дома/офиса).'
      }
    };

    const inspectorEl = rootEl.querySelector('#mapsInspector');
    const svgNodes = rootEl.querySelectorAll('#mapsArchWidget .svg-node');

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
    renderNode('client');

    /* 2. Tile Zoom Calculator + Routing Algorithm Explorer */
    const zoomInput = rootEl.querySelector('#mpZoom');
    const zoomVal = rootEl.querySelector('#mpZoomVal');
    const tileMetrics = rootEl.querySelector('#mapsTileMetrics');
    const tileVerdict = rootEl.querySelector('#mapsTileVerdict');

    function fmtBigCount(n) {
      if (n >= 1e12) return (n / 1e12).toFixed(2) + ' трлн';
      if (n >= 1e9) return (n / 1e9).toFixed(2) + ' млрд';
      if (n >= 1e6) return (n / 1e6).toFixed(2) + ' млн';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + ' тыс';
      return n.toString();
    }

    function fmtStorage(bytes) {
      const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ', 'ПБ'];
      let v = bytes;
      let i = 0;
      while (v >= 1024 && i < units.length - 1) {
        v /= 1024;
        i += 1;
      }
      return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
    }

    function recalcZoom() {
      if (!zoomInput) return;
      const z = Number(zoomInput.value);
      const gridSide = Math.pow(2, z);
      const totalTiles = Math.pow(4, z);
      const equatorKm = 40075;
      const tileWidthKm = equatorKm / gridSide;

      // Naive raster PNG (50 KB per tile across whole Earth)
      const naiveRasterBytes = totalTiles * 50 * 1024;

      // Realistic vector MVT (cap generation at z=15 with overzoom, only ~5% populated/interesting land at high zoom)
      const effectiveZ = Math.min(z, 15);
      const effectiveTiles = Math.pow(4, effectiveZ);
      const landFactor = effectiveZ <= 6 ? 1.0 : effectiveZ <= 10 ? 0.35 : 0.05;
      const realisticVectorBytes = Math.max(1, effectiveTiles * landFactor) * 18 * 1024;

      const scaleDesc =
        z <= 3 ? 'Весь мир / континенты' :
        z <= 7 ? 'Страны и регионы' :
        z <= 11 ? 'Крупные города и трассы' :
        z <= 14 ? 'Районы и улицы' :
        z <= 16 ? 'Дома, развязки и полосы (граница генерации MVT)' :
        'Детальные здания (клиентский overzoom из z=15..16)';

      zoomVal.textContent = `z = ${z} (${gridSide.toLocaleString('ru-RU')} × ${gridSide.toLocaleString('ru-RU')})`;

      tileMetrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Всего тайлов на уровне z=${z}</div>
          <div class="metric-value">${fmtBigCount(totalTiles)}</div>
          <div class="metric-hint">формула 4^${z}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Ширина 1 тайла (на экваторе)</div>
          <div class="metric-value">${tileWidthKm >= 1 ? tileWidthKm.toFixed(1) + ' км' : Math.round(tileWidthKm * 1000) + ' м'}</div>
          <div class="metric-hint">${scaleDesc}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Наивный растр (100% планеты)</div>
          <div class="metric-value">${fmtStorage(naiveRasterBytes)}</div>
          <div class="metric-hint">PNG 50 КБ × все тайлы</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Реальный вектор MVT (суша + overzoom)</div>
          <div class="metric-value">${fmtStorage(realisticVectorBytes)}</div>
          <div class="metric-hint">${z > 15 ? 'overzoom с z=15: 0 лишних байт!' : '18 КБ сжатый MVT × освоенная суша'}</div>
        </div>
      `;

      if (z > 15) {
        tileVerdict.innerHTML = `<strong>Вывод по z=${z}:</strong> наивный растр требует <strong>${fmtStorage(naiveRasterBytes)}</strong>. В продакшене тайлы на уровне z=${z} вообще не хранят — клиент масштабирует векторную геометрию уровня z=15..16 локально на GPU (overzoom).`;
      } else if (z >= 11) {
        tileVerdict.innerHTML = `<strong>Вывод по z=${z}:</strong> океаны и пустыни занимают > 90% площади, поэтому строят тайлы только для населённых квадратов (~5%) и пакуют их в архивы (PMTiles/S3) за CDN.`;
      } else {
        tileVerdict.innerHTML = `<strong>Вывод по z=${z}:</strong> весь мир на этом уровне занимает <strong>${fmtStorage(realisticVectorBytes)}</strong> — этот слой полностью прогрет в оперативной памяти каждого edge PoP CDN.`;
      }
    }

    if (zoomInput) zoomInput.addEventListener('input', recalcZoom);
    recalcZoom();

    /* Routing Algo Explorer */
    const algos = {
      dijkstra: {
        name: 'Классический Dijkstra',
        badge: 'Непригоден для продакшена',
        visited: '~15 000 000 узлов',
        latency: '2 500 – 6 000 мс',
        preproc: '0 сек (без препроцессинга)',
        traffic: 'Любые живые веса работают сразу',
        good: 'Идеально прост, точен и не требует подготовки графа.',
        bad: 'Расширяет «круг» во все стороны по стране; на континентальном графе упирается в секунды CPU на каждый запрос.'
      },
      bidir: {
        name: 'Bidirectional A* (с эвристикой по координатам)',
        badge: 'Слишком медленно на длинных маршрутах',
        visited: '~800 000 – 2 000 000 узлов',
        latency: '180 – 600 мс',
        preproc: '0 сек (или ALT-маяки)',
        traffic: 'Работает с живыми весами, если эвристика не переоценивает скорость',
        good: 'Направленный поиск с двух концов сокращает область просмотра в ~10 раз по сравнению с Dijkstra.',
        bad: 'На дистанциях 500+ км всё ещё просматривает сотни тысяч перекрёстков, не укладываясь в бюджет p99 при высоком QPS.'
      },
      ch: {
        name: 'Contraction Hierarchies (CH)',
        badge: 'Рекорд скорости на статичном графе',
        visited: '~400 – 1 200 узлов',
        latency: '0.5 – 2 мс',
        preproc: '15 – 40 мин на континент (зависит от весов!)',
        traffic: 'Плохо: изменение пробок ломает предвычисленные шорткаты',
        good: 'Сверхбыстрый поиск (доли миллисекунды) за счёт иерархии шорткатов от локальных улиц к магистралям.',
        bad: 'Порядок стягивания и шорткаты жёстко привязаны к весам рёбер — пересобирать CH каждую минуту под пробки слишком дорого.'
      },
      crp: {
        name: 'Customizable Route Planning (CRP / OSRM MLD)',
        badge: 'Промышленный стандарт с живыми пробками',
        visited: '~2 000 – 6 000 узлов',
        latency: '2 – 8 мс',
        preproc: 'Топология: 1 раз в день · Кастомизация пробок: 1 – 3 сек!',
        traffic: 'Отлично: полная поддержка минутных пробок, перекрытий и профилей',
        good: 'Разделяет медленное разбиение топологии и сверхбыстрый пересчёт весов внутри ячеек (overlays) — живые пробки попадают в маршруты за секунды.',
        bad: 'Чуть сложнее в реализации и занимает немного больше RAM, чем чистый CH, но выигрывает гибкостью в реальном мире.'
      }
    };

    const algoDetail = rootEl.querySelector('#routeAlgoDetail');
    function renderAlgo(key) {
      const a = algos[key];
      if (!a || !algoDetail) return;
      rootEl.querySelectorAll('#routeAlgoTabs .tab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.algo === key);
      });
      algoDetail.innerHTML = `
        <div class="timeline-detail-head">
          <h4>${a.name}</h4>
          <span class="badge badge-accent">${a.badge}</span>
        </div>
        <div class="calc-metrics" style="margin-top: 10px;">
          <div class="metric-tile">
            <div class="metric-label">Посещённых узлов</div>
            <div class="metric-value" style="font-size: 15px;">${a.visited}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Время запроса</div>
            <div class="metric-value" style="font-size: 15px;">${a.latency}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Препроцессинг</div>
            <div class="metric-value" style="font-size: 14px;">${a.preproc}</div>
          </div>
        </div>
        <p style="margin: 8px 0 0; font-size: 13.5px;"><strong>Живые пробки:</strong> ${a.traffic}</p>
        <div class="timeline-grid">
          <div class="signal-box signal-box-good">
            <div class="signal-box-title">Сильная сторона</div>
            <div>${a.good}</div>
          </div>
          <div class="signal-box signal-box-bad">
            <div class="signal-box-title">Ограничение</div>
            <div>${a.bad}</div>
          </div>
        </div>
      `;
    }
    rootEl.querySelectorAll('#routeAlgoTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => renderAlgo(btn.dataset.algo));
    });
    renderAlgo('crp');

    /* 3. Accordion */
    rootEl.querySelectorAll('#mapsTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Level Tabs */
    const lvlWidget = rootEl.querySelector('#mapsLevels');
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
        q: '1. Почему в современных картах (Google Maps / Mapbox) отказались от растровых PNG-тайлов в пользу векторных (MVT)?',
        options: [
          'Браузеры больше не поддерживают PNG',
          'Потому что векторные тайлы уже содержат готовый маршрут Dijkstra',
          'Векторные тайлы в разы меньше по трафику, поддерживают overzoom на z=17..21 без хранения триллионов файлов, локальную смену тем и поворот надписей',
          'Растровые тайлы нельзя кэшировать в CDN'
        ],
        answer: 2,
        explanation: 'MVT отделяет геометрию от стиля отрисовки и снимает взрыв хранения на глубоких уровнях зума за счёт клиентского overzoom.'
      },
      {
        q: '2. Почему классические Contraction Hierarchies (CH) плохо подходят в чистом виде для навигатора с минутным обновлением пробок?',
        options: [
          'Препроцессинг CH (ранжирование и шорткаты) зависит от весов рёбер и занимает десятки минут — его невозможно пересчитывать каждую минуту при смене пробок',
          'CH находит приближённый, а не кратчайший путь',
          'CH работает только на неориентированных графах',
          'CH требует хранения графа в PostgreSQL'
        ],
        answer: 0,
        explanation: 'В CRP (Customizable Route Planning) разбиение топологии отделено от весов, поэтому фаза кастомизации под свежие пробки занимает 1–3 секунды вместо десятков минут.'
      },
      {
        q: '3. Как правильно хранить дорожный граф Европы (~40M узлов) для Routing Service?',
        options: [
          'В шардированной по 16 узлам графовой БД Neo4j',
          'Скомпилированным в компактный бинарный массив (CSR) целиком в RAM каждого stateless-узла маршрутизации этого региона',
          'В таблице PostgreSQL с индексом по node_id',
          'В Elasticsearch как JSON-документы перекрёстков'
        ],
        answer: 1,
        explanation: 'Граф континента занимает ~20–40 ГБ в RAM. Локальная память даёт наносекундный доступ к рёбрам без сетевых хопов, а масштабирование по QPS идёт простым добавлением реплик.'
      },
      {
        q: '4. Как представить запрет левого поворота с улицы A на улицу B в дорожном графе?',
        options: [
          'Удалить улицу B из графа',
          'Хранить запреты в отдельном Redis и проверять после завершения Dijkstra',
          'Увеличить вес всей улицы A в 100 раз',
          'Использовать edge-expanded graph (рёберный граф), где вершинами выступают направленные дорожные сегменты, а рёбрами — разрешённые переходы между ними'
        ],
        answer: 3,
        explanation: 'В обычном вершинном графе перекрёсток не помнит, с какого ребра вы на него приехали. Edge-expanded представление естественно кодирует запреты поворотов и задержки светофоров.'
      },
      {
        q: '5. Навигатор отправляет телеметрию для расчёта пробок. Почему мобильный клиент копит точки и шлёт их батчем раз в 15–30 секунд, а не по одному пакету каждую секунду?',
        options: [
          'Батчинг снижает число запросов (QPS) в 15–30 раз, уменьшает накладные расходы TLS/заголовков и радикально экономит батарею (радиомодуль не просыпается каждую секунду)',
          'GPS-приёмник телефона обновляется только раз в 30 секунд',
          'Kafka не принимает сообщения чаще одного раза в 15 секунд',
          'Чтобы точнее вычислять векторные тайлы'
        ],
        answer: 0,
        explanation: 'Для расчёта пробок лаг в 15–30 секунд не критичен, а экономия на радиомодуле смартфона и на серверном ingest-слое — на порядок.'
      },
      {
        q: '6. Навигатор перенаправил всех водителей с вставшей магистрали на пустую соседнюю улицу, и через 5 минут встала и она. Как с этим борются в системах уровня Google Maps?',
        options: [
          'Запрещают объезжать пробки',
          'Отключают обновление пробок в час пик',
          'Учитывают пропускную способность дорог, прогнозируют будущие пробки на момент прибытия (time-dependent ETA / GNN) и распределяют поток между альтернативами',
          'Увеличивают TTL векторных тайлов в CDN'
        ],
        answer: 2,
        explanation: 'Маршрутизация только по «мгновенной» текущей скорости вызывает осцилляции трафика. Прогнозные модели и распределение потока сглаживают пики на объездах.'
      }
    ];

    const quizContainer = rootEl.querySelector('#mapsQuizContainer');
    const quizReset = rootEl.querySelector('#mapsQuizReset');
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
