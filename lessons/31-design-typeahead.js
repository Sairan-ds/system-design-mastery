window.SD_LESSONS['31-design-typeahead'] = {
  lead: 'Поисковые подсказки обязаны отвечать за 50–100 миллисекунд на каждое нажатие клавиши при сотнях тысяч запросов в секунду. Здесь решает связка: префиксное дерево с предвычисленным Top-K, клиентский debounce, экспоненциальное затухание и переключение снимков по Blue-Green.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы задачи и оценка нагрузки</h2>
      <p>Человек печатает слово примерно со скоростью 4–6 символов в секунду (около 180 мс между нажатиями). Если выпадающий список подсказок приходит дольше 100 мс, интерфейс кажется «вязким», а если дольше 200 мс — пользователь уже успел набрать следующую букву, и подсказка бессмысленно мигает. Задача Typeahead проверяет, умеете ли вы уложить поиск в строжайший бюджет задержки, не мутировать боевое дерево на лету и бороться с перекосом буквенных префиксов.</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Префиксные подсказки (Top-K):</strong> по введённому префиксу (например, <code>sys</code> или <code>рас</code>) вернуть до <code>K = 5..10</code> самых популярных завершений, отсортированных по актуальной частотности.</li>
        <li><strong>Обучение на логах поиска:</strong> новые трендовые запросы (новости, релизы, события) должны появляться в подсказках через 15–60 минут, а старые — постепенно затухать.</li>
        <li><strong>Безопасность и фильтрация:</strong> стоп-листы, удаление персональных данных (телефоны, номера карт) и модерация нежелательных подсказок.</li>
        <li><strong>Поддержка языков и нормализация:</strong> регистр, лишние пробелы, кириллица и латиница.</li>
      </ul>

      <h3>Что выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Исправление сложных опечаток (fuzzy edit distance &gt; 2) и семантический векторный поиск (их обычно подключают вторым контуром, если префиксный Trie вернул меньше K вариантов).</li>
        <li>Глубокая персонализация по истории каждого пользователя (в конце урока обсудим, как легко подмешать персональные 2–3 подсказки поверх глобального Top-K).</li>
      </ul>

      <h3>Оценка масштаба</h3>
      <p>Возьмём крупный поисковик или маркетплейс: 100 млн DAU, каждый делает 10 поисковых сессий в день, в среднем набирая 15 символов (итого 15 млрд нажатий в сутки). С учётом клиентского debounce и локального кэша до серверов доходит ~40% нажатий (6 млрд запросов/сутки). Цель: серверный <code>p99 &lt; 40 мс</code> (E2E с сетью &lt; 100 мс), доступность 99,99%.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Метрика</th>
              <th>Расчёт</th>
              <th>Архитектурный вывод</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Read QPS (средний / пик ×4)</strong></td>
              <td class="mono">6×10<sup>9</sup> / 86 400 ≈ 70 000 RPS · пик ~280 000 RPS</td>
              <td>Никаких <code>SELECT ... LIKE 'sys%'</code> в SQL и никаких обходов диска на горячем пути — только чтение из RAM за <code>O(len(prefix))</code>.</td>
            </tr>
            <tr>
              <td><strong>Сырой поток поисковых логов</strong></td>
              <td class="mono">10<sup>9</sup> завершённых запросов/день ≈ 11 500 RPS · ~15% новых фраз</td>
              <td>Полный учёт каждого клика не нужен для глобального Top-K: сэмплирование 1 из 100 (или 1 из 1 000) сохраняет точность популярных фраз и срезает цену агрегации на два порядка.</td>
            </tr>
            <tr>
              <td><strong>Уникальных запросов в активном Trie</strong></td>
              <td class="mono">~50 млн уникальных фраз (после отсечки «хвоста» с частотой &lt; 5)</td>
              <td>Длинный хвост редких уникальных запросов («как починить кран 1984 года в гараже») выкидывается на этапе агрегации — он никогда не попадёт в Top-10.</td>
            </tr>
            <tr>
              <td><strong>Объём Trie в RAM (с Top-5 в узлах)</strong></td>
              <td class="mono">~50M фраз × ~15 символов → сжатый Radix/Compact Trie ≈ 15–40 ГБ RAM</td>
              <td>Весь глобальный словарь помещается на 1–2 больших машинах (или 4–8 префиксных шардах с репликами для пропускной способности и отказоустойчивости).</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">API, бюджет 100 мс и структура Trie с Top-K</h2>
      <p>Разложим бюджет задержки 100 мс на составляющие:</p>
      <ul>
        <li>Мобильная или проводная сеть до ближайшего Edge PoP (RTT): <strong>30–50 мс</strong>.</li>
        <li>Edge / Gateway + маршрутизация на префиксный шард: <strong>5–10 мс</strong>.</li>
        <li>Поиск узла в in-memory Trie и сериализация 5 строк: <strong>1–5 мс</strong>.</li>
        <li>Рендеринг списка на клиенте: <strong>5–10 мс</strong>.</li>
      </ul>
      <p>Остаётся крошечный запас: любая блокировка записи, поход на диск или сборка мусора (GC-пауза) немедленно выбивают запрос за 100 мс.</p>

      <pre><code>// Запрос подсказок (GET → отлично кэшируется на браузере и CDN Edge!)
GET /v1/suggest?q=sys&amp;lang=en&amp;region=us&amp;limit=5
Response 200 OK
Cache-Control: public, max-age=300, stale-while-revalidate=600
{
  "prefix": "sys",
  "suggestions": [
    { "text": "system design interview", "score": 9840 },
    { "text": "system design primer", "score": 8120 },
    { "text": "systemd service restart", "score": 6490 },
    { "text": "sysctl tcp tuning", "score": 4120 },
    { "text": "system monitor linux", "score": 3210 }
  ]
}</code></pre>

      <h3>Почему обычный Trie медленный, а Trie с кэшем Top-K — O(L)</h3>
      <p>Если хранить в классическом Trie частоты только в листьях, то на короткий префикс <code>«a»</code> или <code>«s»</code> серверу придётся обойти миллионы потомков поддерева и отсортировать их — это десятки миллисекунд CPU на один запрос. В продакшене применяют три оптимизации структуры данных:</p>
      <ol>
        <li><strong>Предвычисленный Top-K в каждом узле:</strong> каждый узел префиксного дерева (вплоть до максимальной глубины, например 30–50 символов) хранит готовый отсортированный массив из 5–10 лучших завершений (или компактных целочисленных ID фраз из общей таблицы строк, чтобы не дублировать сами строки по всему дереву). Чтение занимает строго <code>O(L)</code>, где <code>L</code> — длина префикса (обычно &lt; 20 переходов по памяти, то есть микросекунды).</li>
        <li><strong>Сжатие путей (Radix Tree / Patricia Trie или FST):</strong> цепочки узлов с одним потомком схлопываются в одно ребро (<code>d → e → s → i → g → n</code> → одно ребро <code>"design"</code>), что сокращает расход памяти в 3–5 раз и улучшает попадания в кэш процессора.</li>
        <li><strong>Неизменяемый (Immutable) снимок в RAM:</strong> боевое дерево работает <strong>только на чтение (read-only)</strong>. Никаких мьютексов, никакой фрагментации heap и никаких пауз при обновлении.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура и живая песочница Trie Top-K</h2>
      <p>Система состоит из двух полностью развязанных контуров: <strong>Query Path (Read-only RAM + CDN)</strong> и <strong>Data Gathering Pipeline (Offline/Near-RT сборка снимка + Blue-Green переключение)</strong>. Изучите схему, а затем попробуйте живой движок префиксного дерева ниже.</p>

      <div class="widget-card" id="typeaheadDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура Typeahead: Read-only Trie, Exponential Decay и Blue-Green</div>
            <div class="widget-subtitle">Кликните по любому компоненту для разбора ролей, отказов и защиты</div>
          </div>
          <span class="badge badge-emerald">SLO Server p99 &lt; 40 мс · E2E &lt; 100 мс</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 340" role="img" aria-label="Схема архитектуры поисковых подсказок Typeahead">
              <defs>
                <marker id="arrow-31" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Read path top -->
                <line class="svg-arrow" x1="108" y1="64" x2="148" y2="64" marker-end="url(#arrow-31)" />
                <line class="svg-arrow" x1="258" y1="64" x2="298" y2="64" marker-end="url(#arrow-31)" />
                <line class="svg-arrow" x1="414" y1="64" x2="458" y2="64" marker-end="url(#arrow-31)" />
                <line class="svg-arrow" x1="598" y1="64" x2="642" y2="64" marker-end="url(#arrow-31)" />
                <!-- Async write/build path bottom -->
                <path class="svg-arrow" d="M 356 96 L 356 150" marker-end="url(#arrow-31)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="414" y1="182" x2="458" y2="182" marker-end="url(#arrow-31)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="598" y1="182" x2="642" y2="182" marker-end="url(#arrow-31)" stroke-dasharray="4 4" />
                <!-- Builder -> S3 Snapshot -> Blue/Green Reload -->
                <path class="svg-arrow" d="M 734 214 L 734 246" marker-end="url(#arrow-31)" />
                <path class="svg-arrow" d="M 642 276 L 528 276 L 528 98" marker-end="url(#arrow-31)" stroke-dasharray="5 3" />
                <path class="svg-arrow" d="M 298 182 L 198 182 L 198 246" marker-end="url(#arrow-31)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="32" width="98" height="64" rx="10" />
                <text class="node-label" x="59" y="59" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="59" y="77" text-anchor="middle">Debounce + LRU</text>
              </g>

              <g class="svg-node" data-node="cdn" tabindex="0">
                <rect x="150" y="32" width="108" height="64" rx="10" />
                <text class="node-label" x="204" y="59" text-anchor="middle">Edge / CDN</text>
                <text class="node-sub" x="204" y="77" text-anchor="middle">1–3 симв. кэш</text>
              </g>

              <g class="svg-node" data-node="router" tabindex="0">
                <rect x="300" y="32" width="114" height="64" rx="10" />
                <text class="node-label" x="357" y="59" text-anchor="middle">Prefix Router</text>
                <text class="node-sub" x="357" y="77" text-anchor="middle">Range Map</text>
              </g>

              <g class="svg-node" data-node="trieNodes" tabindex="0">
                <rect x="460" y="32" width="138" height="64" rx="10" />
                <text class="node-label" x="529" y="59" text-anchor="middle">Trie Shards (RAM)</text>
                <text class="node-sub" x="529" y="77" text-anchor="middle">Read-only Top-K</text>
              </g>

              <g class="svg-node" data-node="filter" tabindex="0">
                <rect x="644" y="32" width="184" height="64" rx="10" />
                <text class="node-label" x="736" y="59" text-anchor="middle">Personal + Blocklist</text>
                <text class="node-sub" x="736" y="77" text-anchor="middle">Мгновенный бан фраз</text>
              </g>

              <g class="svg-node" data-node="logs" tabindex="0">
                <rect x="300" y="152" width="114" height="62" rx="10" />
                <text class="node-label" x="357" y="178" text-anchor="middle">Kafka Logs</text>
                <text class="node-sub" x="357" y="196" text-anchor="middle">Sampling 1:100</text>
              </g>

              <g class="svg-node" data-node="agg" tabindex="0">
                <rect x="460" y="152" width="138" height="62" rx="10" />
                <text class="node-label" x="529" y="178" text-anchor="middle">Stream Aggregator</text>
                <text class="node-sub" x="529" y="196" text-anchor="middle">Exp. Decay Score</text>
              </g>

              <g class="svg-node" data-node="builder" tabindex="0">
                <rect x="644" y="152" width="184" height="62" rx="10" />
                <text class="node-label" x="736" y="178" text-anchor="middle">Offline Trie Builder</text>
                <text class="node-sub" x="736" y="196" text-anchor="middle">Сжатие + Top-K</text>
              </g>

              <g class="svg-node" data-node="snapshot" tabindex="0">
                <rect x="644" y="248" width="184" height="62" rx="10" />
                <text class="node-label" x="736" y="274" text-anchor="middle">S3 Trie Snapshots</text>
                <text class="node-sub" x="736" y="292" text-anchor="middle">Blue-Green Swap</text>
              </g>

              <g class="svg-node" data-node="safety" tabindex="0">
                <rect x="114" y="248" width="168" height="62" rx="10" />
                <text class="node-label" x="198" y="274" text-anchor="middle">PII &amp; Safety Filter</text>
                <text class="node-sub" x="198" y="292" text-anchor="middle">Очистка до сборки</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="typeaheadInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="trieDemoWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивное префиксное дерево (Live Trie Top-5 Demo)</div>
            <div class="widget-subtitle">Введите префикс или нажмите пресет — увидите путь по узлам, предвычисленный Top-5 и префиксный шард</div>
          </div>
          <span class="badge badge-accent">Live Trie Engine</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="triePresets">
            <button type="button" class="preset-btn" data-q="sys">sys</button>
            <button type="button" class="preset-btn" data-q="red">red</button>
            <button type="button" class="preset-btn" data-q="kaf">kaf</button>
            <button type="button" class="preset-btn" data-q="pos">pos</button>
            <button type="button" class="preset-btn" data-q="рас">рас</button>
            <button type="button" class="preset-btn" data-q="кэш">кэш</button>
          </div>

          <div style="margin-bottom: 14px;">
            <label for="trieInput" style="display: block; font-size: 13px; color: var(--text-secondary); margin-bottom: 6px;">Введите поисковый префикс (EN или RU):</label>
            <input type="text" id="trieInput" value="sys" autocomplete="off" placeholder="Например: sys, red, kaf, рас, кэш..."
              style="width: 100%; padding: 10px 14px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--bg); color: var(--text); font-family: var(--font-mono); font-size: 14px; outline: none;" />
          </div>

          <div class="calc-controls" style="margin-bottom: 14px;">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="trieDebounce">Клиентский Debounce (мс)</label>
                <span class="calc-field-val" id="trieDebounceVal"></span>
              </div>
              <input type="range" id="trieDebounce" min="0" max="250" step="25" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="trieDecay">Коэффициент свежести (Decay γ за неделю)</label>
                <span class="calc-field-val" id="trieDecayVal"></span>
              </div>
              <input type="range" id="trieDecay" min="0.2" max="0.95" step="0.05" value="0.7" />
            </div>
          </div>

          <div class="timeline-detail" id="trieOutput"></div>
          <div class="calc-metrics" id="trieMetrics" style="margin-top: 14px;"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: клиент, шардирование, Decay и Blue-Green</h2>

      <h3>1. Клиентские оптимизации, которые режут 60% QPS бесплатно</h3>
      <p>Прежде чем масштабировать серверы, оптимизируют клиент — в Typeahead это даёт кратную экономию:</p>
      <ul>
        <li><strong>Debounce (75–120 мс):</strong> если пользователь быстро набирает <code>kubernetes</code>, не отправлять 10 HTTP-запросов на каждую букву. Ждём паузу 100 мс после последнего нажатия — вместо 10 запросов уходит 2–3.</li>
        <li><strong>Отмена устаревших запросов (<code>AbortController</code> + sequence number):</strong> мобильная сеть не гарантирует порядок ответов. Запрос на <code>«re»</code> может прийти <em>позже</em> ответа на <code>«red»</code> и затереть свежие подсказки старыми! Клиент хранит монотонный <code>req_seq</code> и отбрасывает ответы с <code>seq &lt; latest_applied_seq</code>.</li>
        <li><strong>Локальный кэш + клиентская фильтрация:</strong> браузер кэширует ответы в памяти на время сессии. Если нажали Backspace (<code>«redi» → «red»</code>), ответ берётся мгновенно из памяти. Если по префиксу <code>«red»</code> вернулось всего 3 варианта (меньше <code>limit=5</code>), значит все возможные продолжения уже на клиенте — при дописывании <code>«redi»</code> можно вообще не ходить на сервер, а отфильтровать локально!</li>
        <li><strong>CDN-кэширование коротких префиксов:</strong> 1–3-символьные префиксы (<code>a</code>, <code>s</code>, <code>re</code>, <code>ка</code>) дают 40–50% всего трафика, но их число конечно (для 2 букв латиницы всего <code>26² = 676</code> ключей). Кэширование <code>GET /v1/suggest</code> на Edge CDN с TTL 5–10 минут мгновенно снимает половину нагрузки с origin.</li>
      </ul>

      <h3>2. Шардирование Trie без перекоса по буквам</h3>
      <p>Самая частая ошибка на собеседовании: «Разобьём Trie на 26 шардов по первой букве: A..Z». В английском языке на букву <code>S</code> и <code>C</code> приходится в 15–20 раз больше запросов, чем на <code>X</code>, <code>Q</code> и <code>Z</code> — шард <code>S</code> сгорит, а шард <code>Z</code> будет простаивать.</p>
      <p>Правильный способ — <strong>адаптивное диапазонное шардирование по исторической частотности (Range Partitioning)</strong>:</p>
      <ul>
        <li>Офлайн-анализатор смотрит распределение запросов и режет пространство префиксов на равные по весу (памяти и QPS) диапазоны, например: Шард 1 = <code>[a .. am]</code>, Шард 2 = <code>[an .. b]</code>, ..., Шард 7 = <code>[sa .. sh]</code>, Шард 8 = <code>[si .. sz]</code>, Шард 16 = <code>[u .. z]</code>.</li>
        <li>Компактная таблица маршрутизации (16–64 диапазона) кэшируется в <code>Prefix Router</code> и обновляется вместе со снимками Trie.</li>
        <li>Если весь словарь (15–30 ГБ) помещается на одну современную машину (128 ГБ RAM), можно вообще <strong>не шардировать по данным, а только реплицировать</strong> (scatter не нужен — любой сервер отвечает на любой префикс). Шардирование по префиксам нужно, только когда индекс вырастает за границы RAM одного узла (например, сотни миллионов фраз по 50 языкам и регионам).</li>
      </ul>

      <h3>3. Агрегация частотности и Exponential Decay</h3>
      <p>Если просто суммировать запросы за последние 5 лет, то старый мем 2021 года с 50 млн поисков будет вечно висеть на первом месте, а сегодняшняя важная новость не пробьётся в Top-5 неделю. Поэтому вместо сырой суммы используют <strong>экспоненциальное затухание (Exponential Decay)</strong>:</p>
      <pre><code>score_new(query) = score_old(query) * γ + count_last_window(query)
// где γ ∈ (0, 1), например γ = 0.7 за неделю (или γ = 0.95 за сутки)</code></pre>
      <p>Старые запросы плавно теряют вес, а резкий всплеск в текущем окне (например, за последние 15–60 минут) быстро поднимает актуальную фразу в Top-5. Дополнительно для срочных новостей (breaking news) рядом с основным офлайн-Trie держат крошечный <strong>Hot/Trending Overlay</strong> (обновляется каждые 2–5 минут из Flink-окна) и смешивают его с основным Top-K на чтении.</p>

      <h3>4. Сборка нового снимка и обновление без простоя (Blue-Green / mmap)</h3>
      <p>Почему нельзя делать <code>trie.insert(query)</code> в боевом сервисе?</p>
      <ul>
        <li>Запись требует пересчёта списков Top-K по всему пути от листа до корня и захвата блокировок, что мгновенно ломает p99 чтения на 280 000 RPS.</li>
        <li>Вместо мутации на месте <code>Offline Trie Builder</code> раз в час (или раз в 15–30 минут) собирает свежий бинарный сериализованный файл снимка (например, компактный FST / FlatBuffers / mmap-массив) и кладёт его в S3.</li>
        <li><strong>Обновление без простоя:</strong> либо <strong>Blue-Green</strong> на уровне пула серверов (поднимаем новую версию подов с загруженным снимком, прогреваем кэши, переключаем трафик), либо <strong>двойная буферизация в памяти (atomic pointer swap / mmap)</strong> на том же узле: фоновый поток скачивает новый файл, проверяет контрольную сумму и тестовые запросы, мапит его в память и атомарно переключает указатель <code>currentTriePtr</code>, освобождая старый снимок после завершения текущих чтений.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Отказы, деградация и 5 продакшен-ловушек</h2>
      <p>Поисковые подсказки — ускоритель UX (Tier-1/Tier-2), но не критический путь самого поиска: даже если Typeahead полностью лёг, пользователь всё равно может допечатать запрос и нажать Enter.</p>
      <ul>
        <li><strong>Отказ пайплайна сборки (Flink / Builder):</strong> боевые серверы просто продолжают обслуживать предыдущий валидный снимок из S3. Качество слегка устареет на пару часов, но <code>p99</code> и доступность останутся 99,99%.</li>
        <li><strong>Порча свежего снимка (баг в агрегации, пустой Trie):</strong> перед переключением указателя/Blue-Green работает автоматический canary-гейт (проверка размера словаря ±10%, наличие топ-100 контрольных запросов и отсутствие стоп-слов). Битый снимок отклоняется автоматически.</li>
        <li><strong>Мгновенный бан токсичной подсказки:</strong> нельзя ждать час до следующей пересборки Trie, если в подсказках всплыла утечка персональных данных или спам-атака. На слое ответа (<code>Personal + Blocklist</code>) работает лёгкий динамический фильтр в памяти, обновляемый через pub/sub за 1–2 секунды.</li>
      </ul>

      <div class="accordion-list" id="typeaheadTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Мутация боевого Trie на горячем пути ради «мгновенной свежести»</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> попытка обновлять узлы дерева в реальном времени при каждом поиске создаёт жёсткую конкуренцию за rw-локи на верхних узлах (корне и 1-буквенных префиксах) и GC-паузы — задержка улетает за 300 мс.</p>
            <p><strong>Защита:</strong> неизменяемые (immutable) снимки Trie + атомарная подмена (Blue-Green / pointer swap). Если нужна свежесть 2 минуты для новостей — держите рядом маленький read-only слой трендов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Гонка асинхронных ответов на клиенте (Out-of-Order Responses)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> пользователь набрал <code>«kaf»</code>, затем <code>«kafka»</code>. Запрос на <code>«kafka»</code> вернулся за 35 мс, а старый запрос на <code>«kaf»</code> застрял в мобильной сети и пришёл через 90 мс, перезаписав подсказки на экране.</p>
            <p><strong>Защита:</strong> <code>AbortController</code> для отмены предыдущего запроса + проверка монотонного <code>request_seq</code> (или сравнение возвращённого <code>prefix</code> с текущим значением поля ввода).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Наивное шардирование по 26 буквам алфавита</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> шард <code>S</code> получает в 20 раз больше запросов и в 15 раз больше ключей, чем <code>X</code> или <code>Q</code>. Кластер либо перегружен на одном узле, либо переплачивает за железо на пустых шардах.</p>
            <p><strong>Защита:</strong> балансировка диапазонов префиксов по реальному весу трафика (<code>sa..sh</code>, <code>si..sz</code>), либо полная репликация компактного Trie без шардирования, если индекс влезает в RAM одной машины.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Утечка персональных данных (PII) и отравление подсказок ботами</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> сотрудники колл-центра часто вбивают в поиск чужие номера телефонов или email; либо бот-ферма 50 000 раз ищет спам-домен, чтобы пропихнуть его в глобальные подсказки.</p>
            <p><strong>Защита:</strong> regex-фильтрация PII (телефоны, карты, email) до агрегации, подсчёт <strong>уникальных пользователей/сессий</strong> (не сырых запросов с одного IP) и динамический blocklist на слое отдачи.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Использование PostgreSQL LIKE или Elasticsearch на 250K RPS без кэша</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> универсальная БД тратит миллисекунды на парсинг запросов, планировщик и сканирование B-Tree/сегментов. На 250K RPS кластер требует сотен дорогих нод и не держит p99 &lt; 40 мс.</p>
            <p><strong>Защита:</strong> специализированный in-memory Compact Trie / FST с предвычисленным Top-K + CDN-кэширование 1–3-символьных префиксов.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="typeaheadLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Грейдирование ответа на задачу Typeahead / Autocomplete</div>
            <div class="widget-subtitle">Переключайте вкладки для сравнения</div>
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
            <p><strong>Решение:</strong> таблица <code>queries(text, count)</code> в PostgreSQL с B-Tree индексом и запросом <code>SELECT text FROM queries WHERE text LIKE 'sys%' ORDER BY count DESC LIMIT 5</code>. При каждом поиске делает <code>UPDATE count = count + 1</code>.</p>
            <p><strong>Пробелы:</strong> индекс по префиксу всё равно требует сортировать миллионы подходящих строк по <code>count</code> на каждом нажатии клавиши; конкурентные <code>UPDATE</code> повесят базу; нет клиентского debounce.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не укладывается в бюджет 100 мс даже на средней нагрузке.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> in-memory Trie с кэшированием Top-K в узлах (O(L) на чтение), разделение пути чтения и офлайн-сборки через Kafka + MapReduce/Flink, сэмплирование логов, клиентский debounce и кэширование коротких префиксов в Redis/CDN.</p>
            <p><strong>Сильные стороны:</strong> понимает, почему нельзя мутировать боевое дерево, и решает главную алгоритмическую проблему чтения.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. До Staff не хватает борьбы с перекосом буквенных шардов, Exponential Decay, Blue-Green/canary-гейта и защиты от PII/ботов.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Инженерия данных и памяти:</strong> оценка реального объёма Compact Trie / FST (15–40 ГБ: сперва репликация, а шардирование только при выходе за RAM одного узла, причём диапазонами по весу трафика, а не по A–Z), хранение целочисленных ID строк вместо копий текста.</p>
            <p><strong>2. Свежесть и релиз без простоя:</strong> Exponential Decay + маленький горячий оверлей трендов, неизменяемые снимки с canary-валидацией и атомарным pointer swap / Blue-Green, плюс мгновенный runtime blocklist.</p>
            <p><strong>3. Сквозной UX и безопасность:</strong> клиентский debounce + AbortController + seq против гонки ответов + локальная фильтрация при ответе &lt; K, фильтрация PII и подсчёт уникальных пользователей против отравления подсказок ботами.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff+. Проработаны и алгоритмы, и сетевой бюджет 100 мс, и эксплуатация.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по Typeahead</h2>
      <div class="widget-card" id="typeaheadQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: поисковые подсказки</div>
            <div class="widget-subtitle">6 практических вопросов с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="typeaheadQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="typeaheadQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проработайте два реалистичных расширения для Typeahead:</p>
      <ol>
        <li><strong>Персонализация:</strong> пользователь часто ищет запросы из своей истории (например, «рейсы в Алматы»). Как подмешать до 2 персональных подсказок поверх глобального Top-5, не увеличив серверный p99 выше 40 мс?</li>
        <li><strong>Мультиязычность и раскладка:</strong> пользователь забыл переключить клавиатуру и ввёл <code>«rfgrf»</code> вместо <code>«кафка»</code> или допустил 1 опечатку (<code>«kafak»</code>). На каком этапе пайплайна и с какой структурой (SymSpell / BK-tree / транслитерация раскладки) это лучше обрабатывать?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Grokking Modern System Design Interview</strong> — глава «Design Typeahead Suggestion System».</li>
        <li><strong>Andrew Gallant — «Index 1,600,000,000 Keys with Automata and Rust» (FST)</strong> — как Finite State Transducers сжимают префиксные словари в разы лучше классических Trie.</li>
        <li><strong>Google Search Engineering Blog — «How Google Autocomplete Works»</strong> — свежесть трендов, география и политики фильтрации подсказок.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Diagram Inspector */
    const nodes = {
      client: {
        title: 'Клиент (Браузер / Мобильное приложение)',
        latency: 'Debounce 75–120 мс + локальный LRU кэш',
        role: 'Сглаживает частые нажатия клавиш, отменяет устаревшие запросы через AbortController + seq и фильтрует локально, если предыдущий ответ вернул меньше K элементов.',
        failure: 'Устаревший медленный ответ затирает свежие подсказки (out-of-order response).',
        mitigation: 'Строгая проверка монотонного req_seq и соответствия prefix текущему значению input.'
      },
      cdn: {
        title: 'Edge / CDN Cache',
        latency: 'p50: 8–20 мс (снимает 40–50% QPS)',
        role: 'Кэширует GET-запросы на короткие 1–3-символьные префиксы с Cache-Control: public, max-age=300, stale-while-revalidate=600.',
        failure: 'Заблокированная токсичная подсказка остаётся в кэше CDN на 5 минут.',
        mitigation: 'Мгновенный CDN Purge по префиксу при срабатывании экстренного blocklist.'
      },
      router: {
        title: 'Prefix Router / Query Gateway',
        latency: 'p50: 1–3 мс',
        role: 'Нормализует запрос (lowercase, trim, язык/регион) и направляет префикс на нужный диапазон шардов по таблице весов.',
        failure: 'Тяжёлый запрос с длинной строкой (500 символов) тратит лишний CPU.',
        mitigation: 'Жёсткая отсечка длины префикса (например, > 50 символов не отправляются в Trie).'
      },
      trieNodes: {
        title: 'Trie Shards (In-Memory Read-Only)',
        latency: 'p50: 0.5–2 мс · p99: < 8 мс',
        role: 'Держат неизменяемый Compact Trie / FST с предвычисленным Top-K в каждом узле. Поиск занимает строго O(len(prefix)) без блокировок.',
        failure: 'GC-паузы или фрагментация памяти при обновлении данных.',
        mitigation: 'Off-heap / mmap неизменяемые снимки и атомарная подмена (pointer swap или Blue-Green).'
      },
      filter: {
        title: 'Personal Merge & Dynamic Blocklist',
        latency: 'p50: 1–3 мс',
        role: 'Подмешивает 1–2 недавних личных запроса пользователя (из быстрого кэша) и вырезает экстренно заблокированные фразы за секунды без пересборки Trie.',
        failure: 'Медленный сервис персонализации тормозит общую выдачу.',
        mitigation: 'Жёсткий таймаут 10 мс на персональную ветку: при просрочке отдаём чистый глобальный Top-K.'
      },
      logs: {
        title: 'Kafka Query Logs (Sampling 1:100)',
        latency: 'Асинхронно',
        role: 'Принимает сэмплированный поток завершённых поисковых запросов (а не промежуточных нажатий клавиш!).',
        failure: 'Логирование промежуточных недопечатанных префиксов портит словарь мусором.',
        mitigation: 'В лог частотности попадают только реально отправленные (submitted) или кликнутые запросы.'
      },
      agg: {
        title: 'Stream / Batch Aggregator (Exponential Decay)',
        latency: 'Окна 15–60 мин',
        role: 'Обновляет веса запросов по формуле score = score * γ + count, отсекает длинный хвост редких фраз и считает уникальных пользователей против ботов.',
        failure: 'Бот-накрутка выталкивает спам-запрос в глобальный Top-5.',
        mitigation: 'Учёт уникальных сессий/устройств (HLL) вместо сырых кликов и детектор аномалий по IP.'
      },
      builder: {
        title: 'Offline Trie Builder',
        latency: 'Сборка 5–15 мин',
        role: 'Строит сжатое дерево, вычисляет Top-K в каждом узле (через слияние снизу вверх), прогоняет canary-тесты и сериализует бинарный снимок.',
        failure: 'Ошибочная агрегация создаёт пустой или сломанный снимок.',
        mitigation: 'Автоматический validation gate: сравнение числа узлов и контрольного набора топ-запросов до публикации.'
      },
      snapshot: {
        title: 'S3 Snapshots & Blue-Green Reload',
        latency: 'Атомарное переключение < 1 мс',
        role: 'Хранит версионированные бинарные снимки Trie для быстрого скачивания, прогрева и мгновенного отката на прошлую версию.',
        failure: 'Одновременная перезагрузка всех подов при выкатке нового снимка.',
        mitigation: 'Постепенный rolling reload (по 10% флота) или Blue-Green пулы.'
      },
      safety: {
        title: 'PII & Safety Filter',
        latency: 'Этап перед сборкой Trie',
        role: 'Удаляет номера телефонов, банковских карт, email, адреса и запрещённые фразы ещё до попадания в словарь подсказок.',
        failure: 'Случайная публикация персональных данных в глобальных подсказках.',
        mitigation: 'Многослойная фильтрация: regex/NER до сборки + порог минимум N разных пользователей + runtime blocklist.'
      }
    };

    const inspectorEl = rootEl.querySelector('#typeaheadInspector');
    const svgNodes = rootEl.querySelectorAll('#typeaheadDiagramWidget .svg-node');
    function selectNode(key) {
      const n = nodes[key];
      if (!n || !inspectorEl) return;
      svgNodes.forEach((el) => el.classList.toggle('active', el.dataset.node === key));
      inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${n.title}</div>
          <span class="badge badge-accent">${n.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${n.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Точка отказа</div>
            <div>${n.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Защита</div>
            <div>${n.mitigation}</div>
          </div>
        </div>
      `;
    }
    svgNodes.forEach((el) => {
      el.addEventListener('click', () => selectNode(el.dataset.node));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectNode(el.dataset.node);
        }
      });
    });
    selectNode('client');

    /* 2. Live Interactive Trie Top-5 Engine */
    // Словарь фраз: [фраза, исторический_вес, свежий_всплеск_за_час]
    const corpus = [
      ['system design interview', 9200, 1400],
      ['system design primer', 8500, 600],
      ['system design tinyurl', 4200, 950],
      ['system design whatsapp', 5100, 1200],
      ['system design typeahead', 3400, 2600],
      ['systemd service restart', 6300, 400],
      ['sysctl linux tuning', 3100, 200],
      ['redis cluster sharding', 7800, 900],
      ['redis cache stampede', 5400, 1900],
      ['redis hyperloglog', 4100, 500],
      ['redis singleflight', 2900, 1500],
      ['redis streams vs kafka', 6200, 1100],
      ['redlock distributed lock', 4800, 700],
      ['kafka transactional outbox', 6900, 1700],
      ['kafka consumer lag', 7400, 800],
      ['kafka partition hot key', 4300, 2100],
      ['kafka zero copy sendfile', 5200, 600],
      ['kafka dead letter queue', 4900, 500],
      ['postgresql mvcc vacuum', 8100, 700],
      ['postgresql sharding instagram', 4600, 1800],
      ['postgresql b-tree vs lsm', 6400, 1200],
      ['postgresql pgbouncer pool', 5900, 650],
      ['postgresql explain analyze', 7600, 500],
      ['распределённый кэш redis', 6100, 1300],
      ['распределённые транзакции saga', 7200, 1600],
      ['распределённый консенсус raft', 6800, 900],
      ['расчёт нагрузки qps', 5300, 1100],
      ['распределённый планировщик задач', 4400, 800],
      ['кэш инвалидация стратегии', 6500, 1000],
      ['кэш stampede singleflight', 4800, 2200],
      ['кэш bloom filter penetration', 4200, 1400],
      ['кэш cdn origin shield', 5100, 900],
      ['кэш lru vs lfu', 5900, 600]
    ];

    function buildTrie(gamma) {
      const root = { children: {}, top: [] };
      const scored = corpus.map(([text, hist, fresh]) => ({
        text,
        score: Math.round(hist * gamma + fresh),
        hist,
        fresh
      }));
      scored.sort((a, b) => b.score - a.score);

      for (const item of scored) {
        let node = root;
        for (const ch of item.text) {
          if (!node.children[ch]) {
            node.children[ch] = { children: {}, top: [] };
          }
          node = node.children[ch];
          if (node.top.length < 5) {
            node.top.push(item);
          }
        }
      }
      return root;
    }

    function getShardRange(prefix) {
      if (!prefix) return 'Router (пустой префикс)';
      const first = prefix[0];
      if (first >= 'a' && first <= 'f') return 'Shard-EN-1 [a..f]';
      if (first >= 'g' && first <= 'm') return 'Shard-EN-2 [g..m]';
      if (first >= 'n' && first <= 'r') return 'Shard-EN-3 [n..r]';
      if (first === 's') return prefix.slice(0, 2) <= 'sh' ? 'Shard-EN-4a [sa..sh]' : 'Shard-EN-4b [si..sz]';
      if (first >= 't' && first <= 'z') return 'Shard-EN-5 [t..z]';
      if (first >= 'а' && first <= 'м') return 'Shard-RU-1 [а..м]';
      return 'Shard-RU-2 [н..я]';
    }

    const inputEl = rootEl.querySelector('#trieInput');
    const debounceEl = rootEl.querySelector('#trieDebounce');
    const decayEl = rootEl.querySelector('#trieDecay');
    const outEl = rootEl.querySelector('#trieOutput');
    const metricsEl = rootEl.querySelector('#trieMetrics');

    function renderTrieDemo() {
      if (!inputEl || !outEl) return;
      const raw = inputEl.value.trim().toLowerCase();
      const debounceMs = Number(debounceEl.value);
      const gamma = Number(decayEl.value);

      rootEl.querySelector('#trieDebounceVal').textContent = `${debounceMs} мс`;
      rootEl.querySelector('#trieDecayVal').textContent = `γ = ${gamma.toFixed(2)}`;

      const trie = buildTrie(gamma);
      let node = trie;
      const pathChars = [];
      let found = true;

      for (const ch of raw) {
        if (node.children[ch]) {
          node = node.children[ch];
          pathChars.push(ch);
        } else {
          found = false;
          break;
        }
      }

      const suggestions = raw.length === 0 ? [] : found ? node.top : [];
      const shard = getShardRange(raw);
      const isCdnCached = raw.length >= 1 && raw.length <= 3;
      const serverMs = isCdnCached ? 12 : Math.max(1, 2 + raw.length * 0.4);
      const e2eMs = Math.round((isCdnCached ? 18 : 42) + serverMs);
      const qpsSavedPct = debounceMs === 0 ? 0 : Math.min(75, Math.round((debounceMs / 250) * 70));

      const pathDisplay = raw.length === 0
        ? 'root'
        : 'root → ' + pathChars.map((c) => `<code>${c === ' ' ? '␣' : c}</code>`).join(' → ') + (found ? '' : ' → <span style="color: var(--rose);">MISS</span>');

      const listHtml = raw.length === 0
        ? '<p style="margin: 8px 0 0; font-size: 13.5px; color: var(--text-muted);">Начните вводить префикс (например: <code>sys</code>, <code>red</code>, <code>kaf</code>, <code>pos</code>, <code>рас</code>, <code>кэш</code>).</p>'
        : suggestions.length === 0
        ? '<p style="margin: 8px 0 0; font-size: 13.5px; color: var(--text-muted);">В демо-словаре нет продолжений для этого префикса (в продакшене здесь сработает fallback на fuzzy/опечатки).</p>'
        : `<div style="display: flex; flex-direction: column; gap: 6px; margin-top: 10px;">
            ${suggestions
              .map(
                (s, i) => `
              <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-radius: 7px; background: var(--surface); border: 1px solid var(--border); font-size: 13.5px;">
                <span><strong style="color: var(--accent); margin-right: 8px;">#${i + 1}</strong><span class="mono"><strong>${s.text.slice(0, raw.length)}</strong>${s.text.slice(raw.length)}</span></span>
                <span class="badge">${s.score} (свеж. +${s.fresh})</span>
              </div>`
              )
              .join('')}
          </div>`;

      outEl.innerHTML = `
        <div class="timeline-detail-head">
          <h4>Путь в Trie: ${pathDisplay}</h4>
          <span class="badge ${isCdnCached ? 'badge-emerald' : 'badge-violet'}">${isCdnCached ? 'Edge CDN Hit (1–3 симв.)' : shard}</span>
        </div>
        ${listHtml}
      `;

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Шагов по памяти Trie</div>
          <div class="metric-value">O(${raw.length})</div>
          <div class="metric-hint">без обхода поддерева (Top-5 в узле)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка E2E задержки</div>
          <div class="metric-value">${e2eMs} мс</div>
          <div class="metric-hint">${isCdnCached ? 'ответ с ближайшего Edge PoP' : 'сеть + поиск в RAM ~' + serverMs.toFixed(1) + ' мс'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Экономия QPS от Debounce</div>
          <div class="metric-value">~${qpsSavedPct}%</div>
          <div class="metric-hint">пауза ${debounceMs} мс на клиенте</div>
        </div>
      `;
    }

    if (inputEl) inputEl.addEventListener('input', renderTrieDemo);
    if (debounceEl) debounceEl.addEventListener('input', renderTrieDemo);
    if (decayEl) decayEl.addEventListener('input', renderTrieDemo);
    rootEl.querySelectorAll('#triePresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!inputEl) return;
        inputEl.value = btn.dataset.q;
        renderTrieDemo();
      });
    });
    renderTrieDemo();

    /* 3. Accordion */
    rootEl.querySelectorAll('#typeaheadTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#typeaheadLevelsWidget');
    if (lvlWidget) {
      const btns = lvlWidget.querySelectorAll('.tab-btn');
      const panels = lvlWidget.querySelectorAll('.tab-panel');
      btns.forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.dataset.tab;
          btns.forEach((x) => x.classList.toggle('active', x === b));
          panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === id));
        });
      });
    }

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Зачем хранить предвычисленный список Top-K прямо в каждом узле префиксного дерева (Trie)?',
        options: [
          'Чтобы сократить объём оперативной памяти в 10 раз',
          'Чтобы можно было использовать SQL JOIN поверх Trie',
          'Чтобы шифровать подсказки',
          'Чтобы отвечать на любой префикс за O(длина префикса), не обходя и не сортируя миллионы потомков поддерева на каждом нажатии клавиши'
        ],
        answer: 3,
        explanation: 'Это классический обмен памяти на скорость (space-time trade-off): на префиксе «s» без кэша Top-K пришлось бы сканировать миллионы узлов.'
      },
      {
        q: '2. Почему боевые Trie-серверы не обновляют дерево на месте при каждом новом поисковом запросе, а пересобирают неизменяемые снимки и переключают их по Blue-Green / pointer swap?',
        options: [
          'Потому что Trie нельзя изменять после создания в Java/Go/C++',
          'Мутации на горячем пути требуют блокировок верхних узлов и вызывают GC-паузы, ломая p99 < 40 мс на 250K RPS, а мгновенная точность до секунды для глобальных подсказок не нужна',
          'Потому что Kafka не поддерживает чтение в реальном времени',
          'Чтобы не использовать S3'
        ],
        answer: 1,
        explanation: 'Read-only снимок в памяти работает полностью без локов и предсказуемо по задержке, а для срочных новостей достаточно маленького горячего оверлея.'
      },
      {
        q: '3. Пользователь быстро набрал «red» → «redis» в метро. Из-за мобильной сети ответ на «red» пришёл позже ответа на «redis». Как защитить интерфейс?',
        options: [
          'Отменять предыдущий запрос (AbortController) и игнорировать ответы с порядковым номером меньше последнего применённого (req_seq)',
          'Перейти на синхронные блокирующие XMLHttpRequest',
          'Увеличить TTL в CDN до 24 часов',
          'Хранить весь глобальный Trie (30 ГБ) в браузере'
        ],
        answer: 0,
        explanation: 'Сетевые пакеты могут обгонять друг друга. Проверка req_seq и отмена устаревших fetch-запросов полностью устраняют мигание и «откат» подсказок.'
      },
      {
        q: '4. В подсказках внезапно всплыла фраза с утечкой номера телефона клиента. Пересборка глобального снимка Trie идёт 30 минут. Как убрать фразу за 5 секунд?',
        options: [
          'Остановить весь кластер Typeahead на 30 минут',
          'Прогнать ручной UPDATE по всем узлам in-memory Trie',
          'Добавить фразу в динамический runtime Blocklist (обновляется через pub/sub на всех серверах за 1–2 с) и сделать CDN Purge для затронутых коротких префиксов',
          'Увеличить коэффициент Exponential Decay'
        ],
        answer: 2,
        explanation: 'Тонкий слой runtime-фильтрации на выходе (blocklist в памяти) даёт мгновенную реакцию безопасности, не нарушая неизменяемость основного Trie.'
      },
      {
        q: '5. Почему разбиение Trie на 26 шардов строго по первой букве алфавита (A..Z) плохо работает в продакшене?',
        options: [
          'Потому что в английском алфавите 27 букв',
          'Потому что префиксный роутер не умеет смотреть на первую букву',
          'Потому что шардировать Trie вообще невозможно',
          'Частота первых букв крайне неравномерна (на S и C трафика в 15–20 раз больше, чем на Q, X, Z) — возникают горячие перегруженные шарды и простаивающие пустые'
        ],
        answer: 3,
        explanation: 'Шардирование строят по весовым диапазонам префиксов (sa..sh, si..sz), выровненным по реальному QPS и памяти, либо сначала просто реплицируют весь Trie целиком.'
      },
      {
        q: '6. Зачем в пайплайне агрегации частотности Typeahead применяют Exponential Decay (score = score * γ + new_count) вместо обычного счётчика за всё время?',
        options: [
          'Чтобы старые популярные запросы постепенно теряли вес, а свежие тренды и события быстро поднимались в Top-K',
          'Чтобы избежать переполнения 64-битного счётчика',
          'Чтобы ускорить обход Trie на чтении',
          'Чтобы отключить сэмплирование логов'
        ],
        answer: 0,
        explanation: 'Без затухания история прошлых лет «цементирует» выдачу, и новые актуальные запросы не могут пробиться в подсказки.'
      }
    ];

    const quizContainer = rootEl.querySelector('#typeaheadQuizContainer');
    const quizReset = rootEl.querySelector('#typeaheadQuizReset');
    const quizState = {};
    function renderQuiz() {
      if (!quizContainer) return;
      const answered = Object.keys(quizState).length;
      const correct = Object.entries(quizState).filter(([i, c]) => quizData[Number(i)].answer === c).length;
      quizContainer.innerHTML =
        quizData
          .map((item, qIdx) => {
            const chosen = quizState[qIdx];
            const isAns = chosen !== undefined;
            const opts = item.options
              .map((o, oIdx) => {
                let cls = 'quiz-opt';
                if (isAns) {
                  if (oIdx === item.answer) cls += ' correct';
                  else if (oIdx === chosen) cls += ' wrong';
                }
                return `<button type="button" class="${cls}" data-q="${qIdx}" data-o="${oIdx}" ${isAns ? 'disabled' : ''}>${o}</button>`;
              })
              .join('');
            return `
              <div class="quiz-item">
                <div class="quiz-q">${item.q}</div>
                <div class="quiz-options">${opts}</div>
                <div class="quiz-feedback ${isAns ? 'visible' : ''}">
                  <strong>${isAns && chosen === item.answer ? 'Верно.' : 'Не совсем.'}</strong> ${item.explanation}
                </div>
              </div>`;
          })
          .join('') +
        `<div class="quiz-score-bar"><span>Отвечено: ${answered} / ${quizData.length}</span><span>Верных решений: ${correct} / ${quizData.length}</span></div>`;

      quizContainer.querySelectorAll('.quiz-opt:not([disabled])').forEach((btn) => {
        btn.addEventListener('click', () => {
          quizState[Number(btn.dataset.q)] = Number(btn.dataset.o);
          renderQuiz();
        });
      });
    }
    if (quizReset) {
      quizReset.addEventListener('click', () => {
        Object.keys(quizState).forEach((k) => delete quizState[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 6. Practice Notes Button */
    const notesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const toggle = document.getElementById('notesToggleBtn');
        if (toggle) toggle.click();
      });
    }
  }
};
