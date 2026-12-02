window.SD_LESSONS['21-distributed-search'] = {
  lead: 'Полнотекстовый поиск на базе Lucene/Elasticsearch работает за миллисекунды благодаря неизменяемым инвертированным сегментам и FST в памяти, но расплачивается за это near-real-time лагом, слиянием сегментов, искажением IDF между шардами и запретом на глубокую пагинацию.',
  html: `
    <section class="lesson-section">
      <h2 id="inverted-index-fst">Инвертированный индекс, FST и Postings Lists</h2>
      <p>В реляционной БД <code>WHERE description LIKE '%nvme%'</code> вынужден прочитать всю таблицу целиком — B-Tree не умеет искать по середине строки. Поисковый движок (Apache Lucene под капотом Elasticsearch и OpenSearch) строит <strong>инвертированный индекс</strong>: отображение каждого нормализованного слова (терма) в отсортированный список идентификаторов документов (<strong>postings list</strong>).</p>
      <p>Прежде чем попасть в индекс, текст проходит цепочку анализа (<strong>Analyzer Pipeline</strong>): очистка HTML → токенизация на слова → приведение к нижнему регистру → удаление стоп-слов → стемминг или лемматизация («ноутбуки» → «ноутбук»). Ровно тот же анализатор прогоняется над поисковым запросом пользователя.</p>
      <p>Внутри Lucene словарь термов хранится не в гигантской хеш-таблице, а в трёх компактных структурах:</p>
      <ul>
        <li><strong>Term Index (FST — Finite State Transducer):</strong> сжатый префиксный автомат, который целиком помещается в RAM. Он хранит только префиксы термов и смещения на диске в файл Term Dictionary. Позволяет найти нужный блок термов за O(длина слова) без перебора.</li>
        <li><strong>Term Dictionary (.tim):</strong> отсортированный блок термов на диске с указателем на список документов.</li>
        <li><strong>Postings Lists (.doc / .pos):</strong> отсортированные массивы <code>docID</code>, сжатые через <strong>delta-encoding + Frame of Reference (FOR / PFOR)</strong> (вместо <code>[1001, 1004, 1009]</code> хранятся дельты <code>[1001, 3, 5]</code> в нескольких битах на число). Для фразовых запросов (<code>"механическая клавиатура"</code>) дополнительно хранятся позиции слов. Пересечение двух списков (<code>AND</code>) делается за один проход со skip-указателями (Roaring Bitmaps / skip lists).</li>
      </ul>

      <div class="widget-card" id="searchArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Путь индексации и поиска в кластере Elasticsearch / Lucene</div>
            <div class="widget-subtitle">Кликните по компоненту, чтобы разобрать NRT-цикл, память и сбои</div>
          </div>
          <span class="badge badge-accent">Write Path + Scatter-Gather</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Архитектура распределённого полнотекстового поиска">
              <defs>
                <marker id="arrow-21" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="62" x2="152" y2="62" marker-end="url(#arrow-21)" />
                <line class="svg-arrow" x1="286" y1="62" x2="332" y2="62" marker-end="url(#arrow-21)" />
                <line class="svg-arrow" x1="478" y1="62" x2="532" y2="42" marker-end="url(#arrow-21)" />
                <line class="svg-arrow" x1="478" y1="74" x2="532" y2="122" marker-end="url(#arrow-21)" />
                <path class="svg-arrow" d="M 405 162 L 405 104" marker-end="url(#arrow-21)" />
                <path class="svg-arrow" d="M 624 162 L 624 198" marker-end="url(#arrow-21)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 478 228 L 532 228" marker-end="url(#arrow-21)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="sync" tabindex="0">
                <rect x="8" y="26" width="104" height="72" rx="10" />
                <text class="node-label" x="60" y="56" text-anchor="middle">БД + CDC</text>
                <text class="node-sub" x="60" y="76" text-anchor="middle">Bulk Pipeline</text>
              </g>

              <g class="svg-node" data-node="analyzer" tabindex="0">
                <rect x="154" y="26" width="132" height="72" rx="10" />
                <text class="node-label" x="220" y="56" text-anchor="middle">Ingest / Analyzer</text>
                <text class="node-sub" x="220" y="76" text-anchor="middle">Токены + Норм.</text>
              </g>

              <g class="svg-node" data-node="coord" tabindex="0">
                <rect x="334" y="26" width="144" height="72" rx="10" />
                <text class="node-label" x="406" y="56" text-anchor="middle">Coordinating Node</text>
                <text class="node-sub" x="406" y="76" text-anchor="middle">Scatter-Gather</text>
              </g>

              <g class="svg-node" data-node="client" tabindex="0">
                <rect x="334" y="164" width="144" height="92" rx="10" />
                <text class="node-label" x="406" y="200" text-anchor="middle">Поисковый запрос</text>
                <text class="node-sub" x="406" y="220" text-anchor="middle">BM25 + Filters</text>
                <text class="node-sub" x="406" y="238" text-anchor="middle">search_after</text>
              </g>

              <g class="svg-node" data-node="shard1" tabindex="0">
                <rect x="534" y="10" width="178" height="68" rx="10" />
                <text class="node-label" x="623" y="39" text-anchor="middle">Shard 0 (Lucene)</text>
                <text class="node-sub" x="623" y="58" text-anchor="middle">MemBuf + Translog</text>
              </g>

              <g class="svg-node" data-node="shard2" tabindex="0">
                <rect x="534" y="92" width="178" height="68" rx="10" />
                <text class="node-label" x="623" y="121" text-anchor="middle">Shard 1 (Lucene)</text>
                <text class="node-sub" x="623" y="140" text-anchor="middle">Immutable Segments</text>
              </g>

              <g class="svg-node" data-node="pagecache" tabindex="0">
                <rect x="534" y="200" width="178" height="62" rx="10" />
                <text class="node-label" x="623" y="226" text-anchor="middle">OS Page Cache + Merge</text>
                <text class="node-sub" x="623" y="245" text-anchor="middle">50% RAM вне JVM Heap</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="searchInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="nrt-segments">Near Real-Time (NRT) индексация и слияние сегментов</h2>
      <p>Нельзя перестраивать гигабайтный инвертированный индекс целиком при каждой записи одного товара. Поэтому каждый шард Lucene устроен по принципу, близкому к LSM-дереву: он состоит из набора <strong>неизменяемых сегментов</strong>, каждый из которых сам является полноценным мини-индексом.</p>
      <ol>
        <li><strong>Запись (Indexing):</strong> новый документ попадает в два места — в оперативный <strong>in-memory buffer</strong> и в <strong>Translog (WAL)</strong> на диске (для сохранности при краше). Пока документ только в буфере, поиск его ещё не видит.</li>
        <li><strong>Refresh (раз в 1 секунду по умолчанию):</strong> буфер сбрасывается в новый неизменяемый Lucene-сегмент в <strong>OS Page Cache</strong> (без дорогого <code>fsync</code>) и сразу открывается для поиска. Отсюда термин <strong>Near Real-Time (NRT)</strong>: документ становится виден в поиске примерно через 1 секунду. Для пакетной загрузки (bulk) <code>refresh_interval</code> увеличивают до 30–60 секунд или <code>-1</code>, ускоряя индексацию в 3–5 раз.</li>
        <li><strong>Flush:</strong> раз в 30 минут или при росте Translog свыше 512 МБ делается <code>fsync</code> всех сегментов на диск и обрезается старый Translog.</li>
        <li><strong>Удаление и обновление:</strong> неизменяемые сегменты нельзя править на месте. Удаление ставит бит в файле <code>.del</code> (bitset); обновление — это пометка старой версии в <code>.del</code> + вставка нового документа.</li>
        <li><strong>Segment Merge (Слияние):</strong> десятки мелких сегментов в фоне сливаются в крупные, физически вычищая удалённые документы. Слияние требует много дискового I/O и свободного места (вдвое больше размера сливаемых сегментов).</li>
      </ol>
      <div class="callout callout-staff">
        <div class="callout-title">Правило памяти JVM для Elasticsearch / OpenSearch</div>
        <p>Никогда не отдавайте JVM Heap более 50% RAM сервера (и не более ~30–31 ГБ, пока работают сжатые указатели Compressed Oops). Вторая половина RAM жизненно нужна <strong>OS Page Cache</strong>, в котором Lucene держит горячие сегменты, postings lists и doc values. Выделите 56 ГБ из 64 ГБ под JVM — и поиск упадёт в чтение с диска и 10-секундные GC-паузы.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="scatter-gather-bm25">Scatter-Gather, ранжирование BM25 и искажение IDF</h2>
      <p>Когда пользователь вводит запрос, он попадает на <strong>Coordinating Node</strong>, который не знает, на каких из N шардов лежат подходящие документы. Поиск идёт в две фазы (режим <code>query_then_fetch</code>):</p>
      <ol>
        <li><strong>Query Phase (Scatter):</strong> координатор рассылает запрос всем N шардам (или их репликам). Каждый шард локально оценивает документы по BM25 и возвращает координатору не полные JSON-документы, а только компактный Top-K из пар <code>(doc_id, score)</code>.</li>
        <li><strong>Fetch Phase (Gather):</strong> координатор сливает N отсортированных списков (priority queue), выбирает глобальный Top-K и делает точечный <code>MGET</code> только за этими K полными документами.</li>
      </ol>

      <h3>Как работает BM25 и почему фильтры дешевле запросов</h3>
      <p>Стандартная формула релевантности в Lucene — <strong>Okapi BM25</strong> — сочетает три фактора:</p>
      <ul>
        <li><strong>TF (Term Frequency с насыщением):</strong> чем чаще слово встречается в документе, тем выше оценка, но с убывающей отдачей (параметр <code>k1 ≈ 1.2</code>: 50 повторов слова «ноутбук» в спам-описании почти не лучше 5 повторов).</li>
        <li><strong>IDF (Inverse Document Frequency):</strong> редкие слова («thunderbolt») весят намного больше частых («купить»).</li>
        <li><strong>Нормализация длины поля (<code>b ≈ 0.75</code>):</strong> совпадение в коротком заголовке весит сильнее, чем в длинной простыне текста.</li>
      </ul>
      <p><strong>Гибрид Query + Filter:</strong> условия вроде <code>in_stock = true</code>, <code>price BETWEEN 100 AND 500</code> или <code>category_id = 12</code> кладут в <strong>Filter Context</strong>, а не в Query Context. Фильтры не считают BM25 (экономят CPU) и кэшируются в виде битовых масок (Roaring Bitsets) прямо в памяти сегмента — повторная фильтрация отрабатывает за микросекунды.</p>
      <p><strong>Проблема искажённого IDF на маленьких шардах:</strong> по умолчанию каждый шард считает IDF только по <em>своим</em> локальным документам. Если в индексе 10 шардов и всего 1 000 документов (перешардирование), слово «pro» может случайно оказаться редким на Шарде 0 и частым на Шарде 1 — тогда релевантный документ с Шарда 1 проиграет менее релевантному с Шарда 0! Режим <code>dfs_query_then_fetch</code> добавляет предварительный сетевой раундтрип для сбора глобального IDF (точнее, но выше задержка). На больших равномерных шардах (миллионы документов на шард) локальный и глобальный IDF почти совпадают.</p>

      <div class="widget-card" id="bm25Widget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный Inverted Index &amp; Scatter-Gather BM25 Explorer</div>
            <div class="widget-subtitle">Сравните локальный IDF шардов (query_then_fetch) и глобальный IDF (dfs_query_then_fetch) на реальных документах</div>
          </div>
          <span class="badge badge-emerald">Живой расчёт BM25</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="bm25Presets">
            <button type="button" class="preset-btn" data-q="ноутбук pro">Запрос: «ноутбук pro»</button>
            <button type="button" class="preset-btn" data-q="ssd nvme">Запрос: «ssd nvme»</button>
            <button type="button" class="preset-btn" data-q="клавиатура pro">Запрос: «клавиатура pro»</button>
            <button type="button" class="preset-btn" data-q="ноутбук ssd">Запрос: «ноутбук ssd»</button>
          </div>

          <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:16px;">
            <input type="text" id="bm25QueryInput" value="ноутбук pro" style="flex:1;min-width:200px;height:38px;padding:0 12px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-family:var(--font-mono);font-size:13.5px;" />
            <div class="tabs-bar" style="margin:0;" id="bm25ModeBar">
              <button type="button" class="tab-btn active" data-mode="local">query_then_fetch (Local IDF)</button>
              <button type="button" class="tab-btn" data-mode="dfs">dfs_query_then_fetch (Global IDF)</button>
            </div>
          </div>

          <div id="bm25Postings" style="padding:12px 14px;border-radius:var(--radius-md);background:var(--bg);border:1px solid var(--border);margin-bottom:14px;font-size:13px;"></div>
          <div id="bm25Results"></div>
          <div class="calc-verdict" id="bm25Verdict" style="margin-top:14px;"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="sync-pagination">Пайплайн синхронизации с БД и проблема глубокой пагинации</h2>
      <p>Поисковый кластер <strong>никогда не должен быть единственным источником правды (System of Record)</strong>: в нём нет ACID-транзакций между документами, а смена анализатора или маппинга требует полной переиндексации. Источник правды — основная OLTP БД, а в поиск данные текут асинхронно:</p>
      <ul>
        <li><strong>Инкрементальный поток (NRT):</strong> PostgreSQL → Outbox/Debezium CDC → Kafka → Indexing Workers. Воркеры собирают пачки (bulk по 500–2 000 документов или 5 МБ), обогащают связанными сущностями (цена, остатки, рейтинг) и отправляют через <code>_bulk</code> API с <code>external_version</code> (монотонным номером версии / LSN), чтобы опоздавшее старое событие не перезатёрло свежее.</li>
        <li><strong>Полная переиндексация без простоя (Blue-Green Alias):</strong> создаётся новый индекс <code>catalog_v2</code> с новым маппингом, туда заливается снимок БД + догоняется поток из Kafka, после чего алиас <code>catalog_read</code> атомарно переключается с <code>catalog_v1</code> на <code>catalog_v2</code>.</li>
      </ul>

      <h3>Почему глубокая пагинация (<code>from: 10000, size: 20</code>) кладёт кластер</h3>
      <p>Если индекс разбит на 20 шардов, а пользователь (или скрапер) запросил страницу №500 (<code>from = 10000, size = 20</code>), каждый из 20 шардов вынужден отсортировать и переслать координатору по <strong>10 020 документов</strong>. Координатор складывает в JVM Heap <strong>200 400 записей</strong>, сортирует их и выбрасывает первые 10 000. Десять таких запросов одновременно отправляют coordinating node в OOM.</p>
      <p>Поэтому в Elasticsearch жёстко ограничен <code>index.max_result_window = 10000</code>, а для глубокого листания используют <strong><code>search_after</code> + Point in Time (PIT)</strong> — курсорную пагинацию по последнему <code>(score, tie_breaker_doc_id)</code>, где каждый шард возвращает ровно <code>size</code> (20) записей.</p>
    </section>

    <section class="lesson-section">
      <h2 id="levels-search">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Спроектируйте поиск по каталогу маркетплейса из 40 миллионов товаров с фильтрами по цене, бренду и наличию на складе, обновлением цен за пару секунд и нагрузкой 15 000 поисковых QPS»</strong>.</p>

      <div class="widget-card" id="searchLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Отличия архитектуры поиска от Middle к Staff</div>
          </div>
          <span class="badge badge-violet">Кейс: 40M товаров · 15k QPS</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> поставить Elasticsearch, при каждом изменении товара делать синхронный <code>PUT /products/_doc/{id}</code> из бэкенда. Искать запросом <code>match</code> + <code>from/size</code>.</p>
            <p><strong>Что упущено:</strong> синхронная запись в ES ломает карточку товара при замедлении поиска и создаёт dual write; частые обновления остатков (тысячи раз в секунду) переиндексируют весь документ и провоцируют merge storm; нет расчёта числа шардов и защиты от глубокой пагинации.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> базовый CRUD поверх ES, который ляжет на первом пике обновлений цен и остатков.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> синхронизация через CDC/Kafka → Bulk-индексатор; 40M товаров × ~2 КБ ≈ 80–120 ГБ индекса → 4–6 primary шардов (по 20–30 ГБ на шард) + реплики для 15k QPS. Текстовый поиск в Query (BM25), цена/бренд/наличие в Filter Context (кэш битсетов). Глубокая пагинация заменена на <code>search_after</code>, смена схемы через alias Blue-Green.</p>
            <p><strong>Сильные стороны:</strong> грамотный сайзинг шардов (10–50 ГБ на шард), разделение Query/Filter, асинхронный bulk-пайплайн.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Но не разобраны высокочастотные обновления остатков, персонализированный реранкинг и защита от хвоста p99.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет медленные тексты и быстрые остатки/цены.</strong> Полный документ товара меняется редко, а остатки и цены меняются 5 000 раз в секунду. Постоянная переиндексация тяжёлых текстов сжигает CPU и диски на merge. Решение: хранить в ES только грубый флаг <code>in_stock</code> (обновляется лишь при переходе 0↔1, а не с 500 на 499!) и батчить изменения цен, либо подтягивать точную цену/остаток для финальных 40 карточек на этапе Fetch из Redis/Pricing Service.</p>
            <p><strong>2. Двухэтапное ранжирование (Retrieval → Rerank) и бюджет p99.</strong> Lucene быстро (15–30 мс) отбирает Top-200 кандидатов по BM25 + фильтрам (и при необходимости гибриду с векторами). Дальше отдельный ML-сервис (LTR) переранжирует 200 кандидатов с учётом конверсии и персонализации; при его таймауте > 40 мс возвращается базовый BM25 (graceful degradation).</p>
            <p><strong>3. Изоляция ролей и защита от перегрузок.</strong> Отдельные dedicated master-узлы (3 узла), coordinating-узлы и data-узлы (50% RAM в OS Page Cache); <code>external_version</code> против переупорядочивания из Kafka; adaptive replica selection для обхода тормозящего дата-узла и обрезка тяжёлых wildcard-запросов <code>*abc*</code> на входе.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Решены реальные боли продакшен-поиска: write amplification на остатках, двухступенчатое ранжирование и изоляция отказов.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-search">5 продакшен-ловушек распределённого поиска</h2>
      <div class="accordion-list" id="searchTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Перешардирование (Oversharding) съедает всю память и роняет кластер</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> под каждый ежедневный индекс или каждого мелкого тенанта заводят отдельный индекс на 5 шардов. Через год в кластере 15 000 крошечных шардов по 20 МБ. Каждый шард — это отдельный Lucene-индекс со своими буферами, FST, файловыми дескрипторами и метаданными в Cluster State. Master-нода захлёбывается обновлениями состояния, а JVM Heap кончается ещё до прихода запросов.</p>
            <p><strong>Защита:</strong> целевой размер шарда <strong>10–50 ГБ</strong> и правило ≤ 20 шардов на 1 ГБ JVM Heap. Мелких тенантов селить в общий индекс с <code>routing = tenant_id</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Mapping Explosion из-за произвольных JSON-ключей</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> при включённом динамическом маппинге продавец загрузил в JSON поле <code>attributes.sku_982314: "red"</code>. Создаётся по новому полю маппинга на каждый SKU, Cluster State раздувается до сотен мегабайт и блокирует кластер при каждом изменении.</p>
            <p><strong>Защита:</strong> выключать бесконтрольный dynamic mapping (<code>dynamic: strict</code> или <code>flattened</code> / массив <code>nested</code> пар <code>{key, value}</code>) и держать лимит <code>index.mapping.total_fields.limit</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Ведущий wildcard (<code>*phone*</code>) устраивает полный скан FST</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> FST оптимизирован под префиксы. Запрос <code>*phone*</code> заставляет Lucene перебирать миллионы термов словаря на каждом шарде, съедая 100% CPU.</p>
            <p><strong>Защита:</strong> запрещать ведущие wildcard в публичном API; если нужен поиск подстроки (артикулы, номера), индексировать поле через <strong>edge_ngram / n-gram</strong> или специальный тип поля <code>wildcard</code> (на базе триграмм).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Переупорядочивание обновлений из очереди затирает свежую цену старой</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> два воркера параллельно обработали события цены v10 и v11 для одного товара; v10 задержалось в сети и записалось в индекс после v11.</p>
            <p><strong>Защита:</strong> партиционировать поток индексации по <code>product_id</code> и передавать <code>version_type=external</code> с монотонной версией из БД — Lucene сам отклонит устаревшую запись.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Использование <code>refresh=wait_for</code> на каждой записи</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> разработчики хотят видеть изменения в поиске мгновенно и добавляют <code>?refresh=true</code> на каждый запрос. Это порождает тысячи микро-сегментов в секунду и вечный merge storm.</p>
            <p><strong>Защита:</strong> принять NRT-природу поиска (1 с), а для сценария «пользователь отредактировал свой товар и сразу открыл его» читать карточку из основной БД, а не из поискового индекса.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-search">Проверка решений: 6 сценариев по распределённому поиску</h2>
      <div class="widget-card" id="searchQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Elasticsearch / Lucene</div>
            <div class="widget-subtitle">6 производственных задач по индексам, BM25 и масштабированию</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="searchQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="searchQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-search">Практика и первоисточники</h2>
      <p>Откройте заметки (<kbd>N</kbd>) и разберите поиск для сервиса вакансий (5 млн активных вакансий, 100k обновлений/день, 8 000 поисковых QPS):</p>
      <ol>
        <li>Сколько primary-шардов и реплик вы заложите и почему? (Оцените размер индекса ~15–20 ГБ.)</li>
        <li>Какие условия пойдут в Query Context, а какие в Filter Context (город, зарплата, удалёнка, дата публикации)?</li>
        <li>Как вы обновите стеммер/синонимы без секунды даунтайма и без потери свежих вакансий во время переиндексации?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Clinton Gormley, Zachary Tong — «Elasticsearch: The Definitive Guide»</strong> — фундаментальное объяснение NRT, сегментов, распределённого TF/IDF и routing.</li>
        <li><strong>Michael McCandless — «Changing Bits» (блог коммиттера Apache Lucene)</strong> — разбор FST, сжатия postings lists и алгоритма Block-Max WAND для ускорения BM25.</li>
        <li><strong>Stephen Robertson, Hugo Zaragoza — «The Probabilistic Relevance Framework: BM25 and Beyond» (2009)</strong> — оригинальная математика BM25.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Architecture Inspector */
    const nodes = {
      sync: {
        title: 'БД + CDC / Bulk Pipeline',
        latency: 'NRT лаг синхронизации: 0.5–3 с',
        role: 'Читает изменения из WAL (Debezium → Kafka), собирает bulk-пачки по 500–2000 документов и шлёт в поиск с external_version.',
        failure: 'Прямая синхронная запись из приложения создаёт dual write и связывает доступность оформления заказа с доступностью поиска.',
        mitigation: 'Transactional Outbox / CDC + идемпотентные bulk-воркеры с external versioning и DLQ.'
      },
      analyzer: {
        title: 'Ingest Pipeline & Text Analyzer',
        latency: 'Микросекунды на документ (CPU-bound)',
        role: 'Токенизирует текст, применяет синонимы, стемминг и нормализацию перед записью в инвертированный индекс.',
        failure: 'Смена анализатора на живом индексе делает старые и новые документы несовместимыми по словарю термов.',
        mitigation: 'Версионированные индексы + полная переиндексация в новый индекс + переключение alias.'
      },
      coord: {
        title: 'Coordinating Node (Scatter-Gather)',
        latency: 'p50: 10–25 мс · p99 зависит от самого медленного шарда',
        role: 'Рассылает запрос всем шардам (Query phase), сливает Top-K оценок и забирает полные тела документов (Fetch phase).',
        failure: 'Глубокая пагинация (from=50000) или тяжёлые агрегации по миллионам бакетов приводят к OOM на coordinating node.',
        mitigation: 'Лимит max_result_window, курсор search_after + PIT, circuit breakers на память запросов.'
      },
      client: {
        title: 'Поисковый запрос (BM25 + Filter)',
        latency: 'Цель SLO: p99 < 100–200 мс',
        role: 'Сочетает полнотекстовое ранжирование (Query Context) с точными фильтрами (Filter Context) и сортировкой.',
        failure: 'Помещение фильтров цены/категории в Query Context отключает кэш битсетов и тратит CPU на расчёт бесполезного BM25.',
        mitigation: 'Чёткое разделение query (bool.must) и filter (bool.filter), запрет ведущих wildcard.'
      },
      shard1: {
        title: 'Primary Shard (Buffer + Translog)',
        latency: 'Refresh раз в 1 с → видимость в поиске',
        role: 'Принимает записи в памяти, фиксирует в Translog (WAL) для надёжности и реплицирует на Replica Shards.',
        failure: 'Слишком частый принудительный refresh=true плодит тысячи мелких сегментов и убивает производительность.',
        mitigation: 'Оставлять refresh_interval 1–5 с (или 30 с при массовой заливке) и не использовать поиск как transactional read-your-writes.'
      },
      shard2: {
        title: 'Immutable Lucene Segments',
        latency: 'Чтение из FST + compressed postings lists за единицы мс',
        role: 'Неизменяемые файлы индекса на диске. Обновления помечают старую версию в битовой карте .del и пишут новый документ.',
        failure: 'Накопление 40%+ удалённых документов при частых апдейтах раздувает сегменты и замедляет обход postings.',
        mitigation: 'Выносить высокочастотные поля (остатки/счётчики) из частых полных переиндексаций, следить за политикой TieredMergePolicy.'
      },
      pagecache: {
        title: 'OS Page Cache & Background Merge',
        latency: 'RAM ~100 нс vs NVMe ~100 мкс (в 1000 раз быстрее)',
        role: 'Держит горячие сегменты Lucene и doc values в оперативной памяти ОС за пределами JVM Heap.',
        failure: 'Выделение > 50% RAM под JVM лишает Lucene page cache — поиск проваливается на диск и в долгие паузы сборки мусора.',
        mitigation: 'Держать JVM Heap ≤ 50% RAM и ≤ 31 ГБ (Compressed Oops); остальную память отдавать ядру ОС.'
      }
    };

    const insp = rootEl.querySelector('#searchInspector');
    const svgNodes = rootEl.querySelectorAll('#searchArchWidget .svg-node');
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
    renderNode('sync');

    /* 2. Interactive Inverted Index & Scatter-Gather BM25 Explorer */
    // Deliberately skewed distribution across 2 shards so local IDF != global IDF for "pro"
    const docs = [
      { id: 'D1', shard: 0, title: 'Ноутбук Ultrabook Pro 14', text: 'ноутбук pro 14 экран oled ssd nvme 1tb', price: '149 000 ₽' },
      { id: 'D2', shard: 0, title: 'Ноутбук Office Lite 15', text: 'ноутбук офисный ssd 512gb тихий корпус', price: '54 000 ₽' },
      { id: 'D3', shard: 0, title: 'Клавиатура Механическая Mini', text: 'клавиатура механическая компактная usb беспроводная', price: '9 500 ₽' },
      { id: 'D4', shard: 0, title: 'Накопитель SSD NVMe Gen4', text: 'быстрый ssd nvme gen4 чтение 7000 мб с', price: '11 200 ₽' },
      { id: 'D5', shard: 1, title: 'Ноутбук Studio Pro Pro Max', text: 'ноутбук pro 16 pro рабочая станция ssd nvme', price: '235 000 ₽' },
      { id: 'D6', shard: 1, title: 'Клавиатура Studio Pro', text: 'клавиатура pro низкий профиль подсветка bluetooth', price: '14 800 ₽' },
      { id: 'D7', shard: 1, title: 'Мышь Эргономичная Pro', text: 'мышь pro беспроводная сенсор точный', price: '8 900 ₽' },
      { id: 'D8', shard: 1, title: 'Монитор Pro 4K HDR', text: 'монитор pro 4k ips точная цветопередача usb', price: '62 000 ₽' }
    ];

    function tokenize(str) {
      return str
        .toLowerCase()
        .replace(/[^a-zа-яё0-9]+/gi, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    }

    const parsedDocs = docs.map((d) => {
      const tokens = tokenize(d.text);
      const tf = {};
      tokens.forEach((t) => {
        tf[t] = (tf[t] || 0) + 1;
      });
      return { ...d, tokens, len: tokens.length, tf };
    });

    // Build global inverted index for inspection
    const invIndex = {};
    parsedDocs.forEach((d) => {
      Object.entries(d.tf).forEach(([term, freq]) => {
        if (!invIndex[term]) invIndex[term] = [];
        invIndex[term].push({ id: d.id, shard: d.shard, tf: freq });
      });
    });

    let searchMode = 'local'; // 'local' or 'dfs'
    const qInput = rootEl.querySelector('#bm25QueryInput');
    const postingsEl = rootEl.querySelector('#bm25Postings');
    const resultsEl = rootEl.querySelector('#bm25Results');
    const verdictEl = rootEl.querySelector('#bm25Verdict');

    function calcBM25(doc, terms, corpusDocs) {
      const k1 = 1.2;
      const b = 0.75;
      const N = corpusDocs.length;
      const avgdl = corpusDocs.reduce((s, x) => s + x.len, 0) / N;
      let total = 0;
      const breakdown = [];

      terms.forEach((t) => {
        const tf = doc.tf[t] || 0;
        if (tf === 0) return;
        const df = corpusDocs.filter((x) => (x.tf[t] || 0) > 0).length;
        // Standard Lucene BM25 IDF: ln(1 + (N - df + 0.5) / (df + 0.5))
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const score = idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (doc.len / avgdl))));
        total += score;
        breakdown.push(`${t}: tf=${tf}, df=${df}/${N}, idf=${idf.toFixed(2)} → +${score.toFixed(2)}`);
      });
      return { total, breakdown };
    }

    function runSearch() {
      if (!qInput || !postingsEl || !resultsEl) return;
      const terms = Array.from(new Set(tokenize(qInput.value)));
      if (terms.length === 0) {
        postingsEl.innerHTML = 'Введите хотя бы одно слово (например, <code>ноутбук pro</code> или <code>ssd nvme</code>).';
        resultsEl.innerHTML = '';
        verdictEl.innerHTML = '';
        return;
      }

      // Render postings lists for query terms
      const postLines = terms.map((t) => {
        const list = invIndex[t] || [];
        if (list.length === 0) {
          return `<div><code>${t}</code> → <span style="color:var(--text-muted);">нет в словаре FST</span></div>`;
        }
        const items = list
          .map((p) => `<span class="badge" style="margin-right:4px;">${p.id} (S${p.shard}, tf=${p.tf})</span>`)
          .join('');
        return `<div style="margin-bottom:5px;"><code>${t}</code> → ${items}</div>`;
      });
      postingsEl.innerHTML = `<div style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);margin-bottom:6px;">POSTINGS LISTS ДЛЯ ТЕРМОВ ЗАПРОСА (S0 = Shard 0, S1 = Shard 1)</div>${postLines.join('')}`;

      const shard0Docs = parsedDocs.filter((d) => d.shard === 0);
      const shard1Docs = parsedDocs.filter((d) => d.shard === 1);

      const computeRanked = (mode) =>
        parsedDocs
          .map((d) => {
            const corpus = mode === 'dfs' ? parsedDocs : d.shard === 0 ? shard0Docs : shard1Docs;
            const res = calcBM25(d, terms, corpus);
            return { doc: d, ...res };
          })
          .filter((r) => r.total > 0)
          .sort((a, b) => b.total - a.total);

      const activeRanked = computeRanked(searchMode);
      const localRanked = computeRanked('local');
      const dfsRanked = computeRanked('dfs');

      if (activeRanked.length === 0) {
        resultsEl.innerHTML = `<div style="padding:14px;border:1px solid var(--border);border-radius:var(--radius-md);color:var(--text-muted);">Совпадений не найдено. Попробуйте «ноутбук pro», «ssd nvme» или «клавиатура».</div>`;
        verdictEl.innerHTML = '<strong>Совет:</strong> используйте один из готовых пресетов выше, чтобы увидеть расчёт BM25 по шардам.';
        return;
      }

      const rows = activeRanked
        .map(
          (r, idx) => `
          <tr>
            <td class="mono"><strong>#${idx + 1}</strong></td>
            <td><strong>${r.doc.id}</strong> · ${r.doc.title}<div style="font-size:12px;color:var(--text-muted);font-family:var(--font-mono);margin-top:2px;">${r.breakdown.join(' | ')}</div></td>
            <td><span class="badge ${r.doc.shard === 0 ? 'badge-accent' : 'badge-violet'}">Shard ${r.doc.shard}</span></td>
            <td class="mono"><strong>${r.total.toFixed(3)}</strong></td>
          </tr>
        `
        )
        .join('');

      resultsEl.innerHTML = `
        <div class="table-wrap" style="margin:0;">
          <table>
            <thead>
              <tr>
                <th>Место</th>
                <th>Документ и разложение BM25</th>
                <th>Шард</th>
                <th>Score</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;

      const topLocal = localRanked[0]?.doc.id;
      const topDfs = dfsRanked[0]?.doc.id;
      if (topLocal && topDfs && topLocal !== topDfs) {
        verdictEl.innerHTML = `<strong>Замечено искажение IDF между шардами!</strong> При <code>query_then_fetch</code> (локальный IDF) побеждает <strong>${topLocal}</strong>, потому что на его шарде слово редкое, хотя в <code>dfs_query_then_fetch</code> (глобальный IDF) на 1-м месте должен быть <strong>${topDfs}</strong>. Переключите режим выше и сравните <code>df</code> и <code>idf</code>.`;
      } else {
        verdictEl.innerHTML = `<strong>Анализ Scatter-Gather:</strong> в режиме <code>${searchMode === 'local' ? 'query_then_fetch' : 'dfs_query_then_fetch'}</code> лидер — <strong>${activeRanked[0].doc.id}</strong> (score ${activeRanked[0].total.toFixed(3)}). Попробуйте запрос <code>ноутбук pro</code> — там слово «pro» перекошено между Shard 0 (1 из 4) и Shard 1 (4 из 4), что меняет победителя!`;
      }
    }

    if (qInput) qInput.addEventListener('input', runSearch);
    rootEl.querySelectorAll('#bm25ModeBar .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        rootEl.querySelectorAll('#bm25ModeBar .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        searchMode = btn.dataset.mode;
        runSearch();
      });
    });
    rootEl.querySelectorAll('#bm25Presets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (qInput) qInput.value = btn.dataset.q;
        runSearch();
      });
    });
    runSearch();

    /* 3. Level Tabs & Accordion */
    const tabsWidget = rootEl.querySelector('#searchLevelTabs');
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

    rootEl.querySelectorAll('#searchTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. На сервере Elasticsearch стоит 64 ГБ RAM. Сколько памяти стоит отдать под JVM Heap?',
        options: [
          '60 ГБ — чем больше Heap, тем быстрее работает Lucene',
          '4 ГБ — остальное не используется',
          'Около 30–31 ГБ (не более 50% RAM и ниже порога Compressed Oops), а остальную память оставить под OS Page Cache',
          'Ровно 64 ГБ с отключённым swap'
        ],
        answer: 2,
        explanation: 'Lucene хранит горячие сегменты, postings lists и doc values в OS Page Cache, а не в JVM Heap. К тому же выше ~31–32 ГБ отключаются Compressed Oops, и указатели в памяти раздуваются вдвое.'
      },
      {
        q: '2. В каталоге 10 млн товаров и 16 шардов. Пользователь запросил страницу с параметрами from=20000, size=20. Почему это опасный запрос?',
        options: [
          'Каждый из 16 шардов должен собрать и переслать координатору по 20 020 документов (~320 000 записей) ради отдачи 20 штук',
          'Lucene не умеет возвращать более 10 документов за раз',
          'Это запустит фоновый Segment Merge',
          'Это обнулит кэш фильтров'
        ],
        answer: 0,
        explanation: 'Глубокая пагинация через from+size масштабируется как O(N_shards × (from + size)) на координаторе. Используйте курсор search_after + Point in Time.'
      },
      {
        q: '3. Почему условие price BETWEEN 1000 AND 5000 нужно передавать в Filter Context (bool.filter), а не в Query Context (bool.must)?',
        options: [
          'Query Context не поддерживает числа',
          'Filter Context обходит scatter-gather',
          'Filter Context гарантирует строгую согласованность с PostgreSQL',
          'Filter Context не вычисляет BM25-оценку и кэширует результат в виде битовой маски (Roaring Bitset) для сегмента'
        ],
        answer: 3,
        explanation: 'Для диапазонов цены, категорий и флагов наличия не нужна текстовая релевантность. Кэширование битсетов в Filter Context радикально экономит CPU и ускоряет p99.'
      },
      {
        q: '4. После вставки нового товара в Elasticsearch через _doc API клиент через 50 мс делает поисковый запрос и не находит товар, хотя GET /_doc/{id} его возвращает. В чём причина?',
        options: [
          'Документ потерялся в Translog',
          'Индексация Near Real-Time (NRT): документ ещё лежит в in-memory buffer и станет виден в поиске только после ближайшего refresh (обычно раз в 1 с)',
          'На шарде сработало искажение IDF',
          'Был включён dfs_query_then_fetch'
        ],
        answer: 1,
        explanation: 'Точечный GET умеет читать прямо из Translog/буфера, а полнотекстовый поиск работает только по открытым сегментам после refresh.'
      },
      {
        q: '5. В индексе всего 2 000 документов, но разработчики заранее создали 20 шардов «на вырост». Пользователи жалуются, что очевидный точный документ в выдаче проигрывает менее релевантному. Что происходит?',
        options: [
          'На крошечных шардах (~100 документов) сильно искажается локальный IDF, поэтому оценки BM25 между шардами становятся несопоставимы',
          'Сломался стемминг',
          'FST не работает при количестве шардов больше 10',
          'Translog обрезает часть документов'
        ],
        answer: 0,
        explanation: 'На 2 000 документов достаточно 1 шарда. Перешардирование ломает локальную статистику IDF (и тратит лишнюю память на метаданные Lucene).'
      },
      {
        q: '6. Нужно сменить анализатор (добавить словарь синонимов) для индекса на 40 млн товаров без простоя поиска. Какой правильный путь?',
        options: [
          'Изменить анализатор на лету через _settings — Lucene сам переиндексирует сегменты',
          'Удалить все реплики и перезапустить кластер',
          'Создать новый индекс catalog_v2 с новым анализатором, залить данные из БД + догнать свежий поток из Kafka, затем атомарно переключить read-alias',
          'Сделать force_merge до 1 сегмента'
        ],
        answer: 2,
        explanation: 'Смена анализатора требует полной перестройки инвертированного индекса. Паттерн Blue-Green Reindex + атомарное переключение алиаса гарантирует ноль простоя.'
      }
    ];

    const quizContainer = rootEl.querySelector('#searchQuizContainer');
    const quizResetBtn = rootEl.querySelector('#searchQuizReset');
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
