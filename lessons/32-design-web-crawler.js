window.SD_LESSONS['32-design-web-crawler'] = {
  lead: 'Веб-краулер упирается не в скачивание HTML, а в три инженерные проблемы: не положить чужие сайты частыми запросами, не утонуть в дубликатах страниц и не застрять в бесконечных ссылочных ловушках.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, границы и расчёт масштаба</h2>
      <p>На интервью задачу «спроектируйте Web Crawler» часто превращают в скрипт с очередью и пулом потоков. В продакшене краулер поисковой системы или платформы для обучения LLM обходит миллиарды страниц на десятках миллионов разных доменов с непредсказуемой скоростью ответа, битой разметкой и враждебными ловушками.</p>

      <h3>Функциональные требования и non-goals</h3>
      <ul>
        <li><strong>Обход по списку seed URL:</strong> загрузка HTML (и при необходимости рендеринг JS), извлечение исходящих ссылок, постановка новых адресов в очередь.</li>
        <li><strong>Вежливость (Politeness):</strong> строгое соблюдение <code>robots.txt</code>, <code>Crawl-delay</code> и ограничение параллельных запросов к одному хосту (обычно не более 1 запроса за раз на домен с паузой).</li>
        <li><strong>Дедупликация:</strong> отсеивание уже просмотренных URL и почти одинакового контента (зеркала, страницы с разными UTM-метками, версии для печати).</li>
        <li><strong>Приоритизация и свежесть:</strong> новостной сайт переобходят каждые 10 минут, архивный блог — раз в месяц.</li>
        <li><strong>Non-goals:</strong> построение поискового индекса и ранжирование выдачи (PageRank/BM25 работают поверх собранного корпуса), обход контента за логином и обход капч.</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Зафиксируем масштаб поискового краулера среднего уровня: нужно обходить <strong>1 миллиард уникальных страниц в месяц</strong>, хранить корпус за последние 5 лет и держать свежесть горячих доменов.</p>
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
              <td>Средняя скорость скачивания</td>
              <td class="mono">10<sup>9</sup> / (30 × 86 400) ≈ 386 стр/с (~400 QPS)</td>
              <td>Пик ×3 даст ~1 200 стр/с. Одной машины не хватит из-за сетевых таймаутов и DNS, нужен распределённый пул фетчеров.</td>
            </tr>
            <tr>
              <td>Средний размер HTML + метаданные</td>
              <td class="mono">500 КБ raw (~100 КБ после zstd)</td>
              <td>Без сжатия входящий канал составит <code>400 × 500 КБ × 8 ≈ 1.6 Гбит/с</code> в среднем и ~5 Гбит/с в пике.</td>
            </tr>
            <tr>
              <td>Объём хранилища за месяц / 5 лет</td>
              <td class="mono">Сжатый контент: 100 ТБ/мес → 6 ПБ за 5 лет</td>
              <td>Контент кладут в объектное хранилище (S3/HDFS) пачками в формате WARC, а не строками в SQL.</td>
            </tr>
            <tr>
              <td>Память под список посещённых URL</td>
              <td class="mono">10<sup>10</sup> уникальных URL × 100 байт ≈ 1 ТБ</td>
              <td>Хранить все строки URL в RAM дорого. Нужен Bloom Filter в памяти (~12–18 ГБ) перед шардированной KV-базой на SSD.</td>
            </tr>
            <tr>
              <td>DNS-запросы</td>
              <td class="mono">400–1 200 стр/с → десятки тысяч хостов</td>
              <td>Синхронный системный <code>getaddrinfo()</code> заблокирует потоки. Обязателен собственный асинхронный DNS-резолвер с локальным кэшем.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Принцип уровня Staff</div>
        <p>Среднее число страниц в секунду (400 QPS) звучит скромно, пока не учитываешь сетевой I/O. Если удалённый сайт отвечает 2 секунды, то для 1 200 стр/с нужно одновременно держать минимум 2 400 открытых соединений, а с учётом таймаутов на мёртвых хостах (10–15 с) — десятки тысяч корутин. Поэтому фетчеры всегда строят на асинхронном event-loop (epoll/io_uring), а не на модели «один OS-поток на запрос».</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Схема данных и внутренние контракты</h2>
      <p>У веб-краулера нет публичного клиентского API, но есть жёсткие внутренние контракты между конвейером планирования (Frontier), загрузчиками (Fetchers) и хранилищем. Главная цель схемы — избежать случайных записей на диск на каждой ссылке.</p>

      <pre><code>// 1. Таблица состояния URL (RocksDB / Bigtable / Cassandra, партиционирование по hash(host))
url_state {
  host_hash:       uint64      // ключ партиции — все URL одного домена на одном шарде
  url_hash:        bytes(16)   // SHA-256 (усечённый до 128 бит) нормализованного URL
  url:             string
  status:          enum(QUEUED, FETCHED, FAILED, ROBOTS_BLOCKED)
  last_crawled_at: timestamp
  next_crawl_at:   timestamp   // пересчитывается по частоте изменений страницы
  etag:            string      // для условных GET (If-None-Match → 304 Not Modified)
  simhash_64:      uint64      // отпечаток текста для поиска почти-дубликатов
  warc_ref:        string      // s3://crawl-2026/part-0412.warc.gz#offset=184920&len=42110
}

// 2. Метаданные хоста (Redis / локальный кэш воркеров)
host_policy {
  host:            string
  robots_rules:    bytes       // распарсенный robots.txt (TTL 24 часа)
  crawl_delay_ms:  int         // минимум max(robots.crawl_delay, 10 × last_rtt_ms)
  next_allowed_at: timestamp   // когда хост снова свободен для запроса
  error_streak:    int         // для circuit breaker по мёртвым/5xx хостам
}

// 3. Внутренний gRPC-контракт выдачи задач фетчеру
rpc LeaseUrls(LeaseRequest { worker_id, max_batch: 64 })
  returns (LeaseResponse { items: [{ url, host, etag, deadline_ms }] })

rpc ReportCrawlResult(CrawlResult { url_hash, http_status, rtt_ms, simhash_64, outlinks[] })
  returns (Ack)</code></pre>

      <p>Обратите внимание на поле <code>etag</code> и заголовок <code>If-Modified-Since</code>. При повторном обходе сервер возвращает <code>304 Not Modified</code> без тела страницы, что экономит до 40–60% входящего трафика на стабильных доменах.</p>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Высокоуровневая архитектура (модель Mercator)</h2>
      <p>Промышленным стандартом распределённого краулера остаётся архитектура <strong>Mercator</strong> (Heydon & Najork, Compaq Research). Её сильная сторона в том, что планирование приоритетов и соблюдение вежливости разделены на два независимых слоя очередей, а каждый этап конвейера масштабируется горизонтально.</p>
      <p>Кликните по любому компоненту на схеме, чтобы разобрать его роль, типичные сбои и инженерную защиту.</p>

      <div class="widget-card" id="crawlerArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Конвейер распределённого Web Crawler</div>
            <div class="widget-subtitle">Нажмите на узел, чтобы посмотреть нагрузку, отказ и способы защиты</div>
          </div>
          <span class="badge badge-accent">Mercator Pipeline</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 300" role="img" aria-label="Архитектура распределённого веб-краулера">
              <defs>
                <marker id="arrowhead-32" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="68" x2="146" y2="68" marker-end="url(#arrowhead-32)" />
                <line class="svg-arrow" x1="278" y1="68" x2="314" y2="68" marker-end="url(#arrowhead-32)" />
                <line class="svg-arrow" x1="436" y1="68" x2="474" y2="68" marker-end="url(#arrowhead-32)" />
                <line class="svg-arrow" x1="610" y1="68" x2="646" y2="68" marker-end="url(#arrowhead-32)" />
                <!-- DNS lookup from Fetcher -->
                <path class="svg-arrow" d="M 375 104 L 375 170" marker-end="url(#arrowhead-32)" />
                <!-- Parser to Storage -->
                <path class="svg-arrow" d="M 542 104 L 542 170" marker-end="url(#arrowhead-32)" />
                <!-- Parser to URL Dedup -->
                <path class="svg-arrow" d="M 716 104 L 716 170" marker-end="url(#arrowhead-32)" />
                <!-- Loop back from URL Dedup to Frontier -->
                <path class="svg-arrow" d="M 646 206 L 610 206 L 610 264 L 212 264 L 212 108" marker-end="url(#arrowhead-32)" stroke-dasharray="5 4" />
              </g>

              <g class="svg-node active" data-node="seeds" tabindex="0">
                <rect x="12" y="34" width="100" height="68" rx="10" />
                <text class="node-label" x="62" y="62" text-anchor="middle">Seed URLs</text>
                <text class="node-sub" x="62" y="81" text-anchor="middle">Точки входа</text>
              </g>

              <g class="svg-node" data-node="frontier" tabindex="0">
                <rect x="148" y="34" width="130" height="68" rx="10" />
                <text class="node-label" x="213" y="62" text-anchor="middle">URL Frontier</text>
                <text class="node-sub" x="213" y="81" text-anchor="middle">Priority + Politeness</text>
              </g>

              <g class="svg-node" data-node="fetcher" tabindex="0">
                <rect x="316" y="34" width="120" height="68" rx="10" />
                <text class="node-label" x="376" y="62" text-anchor="middle">HTML Fetchers</text>
                <text class="node-sub" x="376" y="81" text-anchor="middle">Async I/O + JS</text>
              </g>

              <g class="svg-node" data-node="parser" tabindex="0">
                <rect x="476" y="34" width="134" height="68" rx="10" />
                <text class="node-label" x="543" y="62" text-anchor="middle">Parser &amp; SimHash</text>
                <text class="node-sub" x="543" y="81" text-anchor="middle">HTML + Content Dedup</text>
              </g>

              <g class="svg-node" data-node="filter" tabindex="0">
                <rect x="648" y="34" width="144" height="68" rx="10" />
                <text class="node-label" x="720" y="62" text-anchor="middle">URL Filter &amp; Norm</text>
                <text class="node-sub" x="720" y="81" text-anchor="middle">Trap Guard + Robots</text>
              </g>

              <g class="svg-node" data-node="dns" tabindex="0">
                <rect x="310" y="172" width="132" height="68" rx="10" />
                <text class="node-label" x="376" y="200" text-anchor="middle">DNS Resolver</text>
                <text class="node-sub" x="376" y="219" text-anchor="middle">Local Cache + Async</text>
              </g>

              <g class="svg-node" data-node="storage" tabindex="0">
                <rect x="476" y="172" width="134" height="68" rx="10" />
                <text class="node-label" x="543" y="200" text-anchor="middle">WARC / Blob Store</text>
                <text class="node-sub" x="543" y="219" text-anchor="middle">S3 + Zstd Batch</text>
              </g>

              <g class="svg-node" data-node="seen" tabindex="0">
                <rect x="648" y="172" width="144" height="68" rx="10" />
                <text class="node-label" x="720" y="200" text-anchor="middle">URL Seen (Bloom)</text>
                <text class="node-sub" x="720" y="219" text-anchor="middle">RAM Filter + RocksDB</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="crawlerInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: Frontier, дедупликация и ловушки</h2>

      <h3>1. Двухслойный URL Frontier: приоритет и вежливость</h3>
      <p>Обычная FIFO-очередь вроде Kafka не годится в качестве URL Frontier. Если на одной странице Wikipedia нашлось 500 ссылок на <code>en.wikipedia.org</code>, все 500 попадут в очередь подряд, и сотни фетчеров одновременно ударят по одному серверу, устроив DDoS.</p>
      <p>В схеме Mercator Frontier состоит из двух каскадов:</p>
      <ul>
        <li><strong>Front Queues (приоритет, F1…Fk):</strong> Prioritizer оценивает важность URL (PageRank домена, частота обновлений, глубина от корня) и кладёт ссылку в одну из <code>k</code> очередей приоритета. Роутер забирает ссылки из более приоритетных очередей чаще (weighted round-robin).</li>
        <li><strong>Back Queues (вежливость, B1…Bm) + Min-Heap:</strong> каждая back-очередь в конкретный момент привязана ровно к одному хосту (через таблицу соответствия <code>host → queue_id</code>). В мин-куче (Min-Heap) хранятся пары <code>(next_allowed_timestamp, back_queue_id)</code>. Свободный воркер берёт корень кучи, ждёт наступления <code>next_allowed_timestamp</code>, скачивает одну страницу, вычисляет задержку <code>delay = max(crawl_delay, 10 × download_time)</code> и возвращает очередь обратно в кучу с новым временем.</li>
      </ul>
      <p>Число back-очередей <code>B</code> должно быть в 3–5 раз больше числа параллельных потоков скачивания, чтобы у воркеров всегда находился готовый хост и они не простаивали в ожидании чужой паузы.</p>

      <h3>2. Дедупликация контента: почему MD5 недостаточно</h3>
      <p>По данным исследований веба, около 25–30% страниц в интернете — полные или частичные дубликаты. Обычный криптографический хеш (SHA-256 / MD5) поймает только побайтовое совпадение: достаточно измениться дате в футере, рекламному баннеру или ID сессии в меню, и SHA-256 станет совершенно другим.</p>
      <p>Для поиска почти-дубликатов (near-duplicates) используют locality-sensitive hashing:</p>
      <ul>
        <li><strong>SimHash (64 бита):</strong> текст разбивают на шинглы (n-граммы слов), каждому присваивают вес (TF-IDF) и 64-битный хеш, затем суммируют веса по каждому биту (+w для единицы, -w для нуля) и берут знак суммы. У похожих документов расстояние Хэмминга между 64-битными отпечатками не превышает 3 бит.</li>
        <li><strong>Быстрый поиск на миллиардах страниц:</strong> линейный перебор 10 миллиардов отпечатков невозможен. Применяют принцип Дирихле (разбиение 64 бит на 4 блока по 16 бит): если два отпечатка отличаются не более чем в 3 битах, хотя бы один из 4 блоков у них обязан совпасть точно. Хранят 4 таблицы с отсортированными перестановками блоков — проверка сводится к 4 быстрым поискам по префиксу в памяти.</li>
        <li><strong>MinHash:</strong> альтернатива для оценки коэффициента Жаккара на наборах шинглов; удобна, когда нужно сравнивать документы сильно разной длины или объединять кластеры дубликатов.</li>
      </ul>

      <h3>3. Spider Traps и рендеринг JavaScript</h3>
      <p><strong>Spider trap</strong> — структура URL, порождающая бесконечное число уникальных адресов с бесполезным контентом: календарь с кнопкой «следующий месяц» до 9999 года, комбинаторные фильтры интернет-магазина (<code>?color=red&amp;size=42&amp;sort=asc&amp;brand=...</code>), символические ссылки вроде <code>/a/b/a/b/a/b/</code>.</p>
      <p>Полностью алгоритмически отфильтровать все ловушки нельзя, поэтому комбинируют эвристики:</p>
      <ul>
        <li>Жёсткий лимит длины URL (например, 2 048 символов) и максимальной глубины пути (не более 15 сегментов, отлов повторяющихся сегментов).</li>
        <li>Нормализация URL: сортировка query-параметров, удаление трекинговых ключей (<code>utm_*</code>, <code>fbclid</code>, <code>sessionid</code>), удаление фрагмента <code>#anchor</code>, приведение схемы и хоста к нижнему регистру.</li>
        <li>Бюджет страниц на хост (crawl budget) и детектор аномалий: если на домене 90% новых страниц имеют одинаковый SimHash или подозрительно длинные query-строки, домен автоматически троттлится и уходит в ручной список правил.</li>
      </ul>
      <p><strong>Динамический JS-контент:</strong> запуск полноценного headless Chromium стоит в 20–50 раз дороже по CPU и RAM, чем обычный HTTP GET. В продакшене (как у Googlebot) делают двухфазный обход: сначала быстро скачивают сырой HTML, и только если на странице мало текста, много <code>&lt;script&gt;</code>-тегов или домен помечен как SPA, URL отправляют в отдельную очередь <em>Rendering Pool</em> с квотой CPU.</p>

      <div class="widget-card" id="crawlerCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор URL Frontier и Bloom Filter</div>
            <div class="widget-subtitle">Подберите масштаб обхода и оцените память под дедупликацию, число back-queues и сетевую полосу</div>
          </div>
          <span class="badge badge-emerald">Интерактивный расчёт</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="crawlerPresets">
            <button type="button" class="preset-btn" data-preset="niche">Нишевый индекс (50M URL)</button>
            <button type="button" class="preset-btn" data-preset="search">Поисковик (1B стр/мес)</button>
            <button type="button" class="preset-btn" data-preset="llm">LLM-корпус (10B URL)</button>
            <button type="button" class="preset-btn" data-preset="news">Новостной краулер (быстрый)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="crUrls">Уникальных URL в Bloom Filter (млрд)</label>
                <span class="calc-field-val" id="crUrlsVal"></span>
              </div>
              <input type="range" id="crUrls" min="0.05" max="20" step="0.05" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="crFpr">Допустимый False Positive Rate (%)</label>
                <span class="calc-field-val" id="crFprVal"></span>
              </div>
              <input type="range" id="crFpr" min="0.01" max="5" step="0.01" value="0.5" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="crPagesSec">Целевая скорость (стр/сек)</label>
                <span class="calc-field-val" id="crPagesSecVal"></span>
              </div>
              <input type="range" id="crPagesSec" min="50" max="5000" step="50" value="400" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="crRtt">Среднее время ответа хоста (мс)</label>
                <span class="calc-field-val" id="crRttVal"></span>
              </div>
              <input type="range" id="crRtt" min="100" max="2500" step="50" value="600" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="crPolite">Множитель вежливости (× времени ответа)</label>
                <span class="calc-field-val" id="crPoliteVal"></span>
              </div>
              <input type="range" id="crPolite" min="2" max="20" step="1" value="10" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="crPageKb">Средний размер сырого HTML (КБ)</label>
                <span class="calc-field-val" id="crPageKbVal"></span>
              </div>
              <input type="range" id="crPageKb" min="50" max="1500" step="50" value="500" />
            </div>
          </div>

          <div class="calc-metrics" id="crawlerMetrics"></div>
          <div class="calc-verdict" id="crawlerVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="failures-traps">Отказы, свежесть и ловушки продакшена</h2>
      <p>Краулер работает неделями без остановки. Любая утечка памяти, застрявшая очередь или ошибка шардирования со временем превращается в деградацию всего кластера. Разберём шесть типичных аварий.</p>

      <div class="accordion-list" id="crawlerTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Синхронный DNS валит пропускную способность в 10 раз</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> системный резолвер ОС часто блокирует поток на время UDP/TCP-запроса, а публичные DNS-серверы (8.8.8.8) режут запросы по rate limit при тысячах доменов в секунду.</p>
            <p><strong>Защита:</strong> собственный кластер рекурсивных DNS-резолверов (Unbound / c-ares) рядом с фетчерами, асинхронный префетчинг DNS в момент постановки хоста в back-queue и кэширование записей с уважением минимального TTL (обычно clamp в диапазоне 5 мин – 24 ч).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Упавший фетчер и потеря состояния Frontier</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> URL Frontier держит активные очереди в памяти для скорости. При перезагрузке узла теряются миллионы накопленных ссылок и таймеры вежливости, после чего краулер начинает обход с нуля или повторно бьёт по тем же хостам.</p>
            <p><strong>Защита:</strong> периодический чекпоинтинг Frontier на диск (или хранение хвоста back-queues в RocksDB с WAL), партиционирование Frontier по <code>consistent_hash(host)</code> (каждый шард владеет своим набором доменов) и lease-механизм выдачи URL воркерам с таймаутом возврата.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Гигантские» домены и перекос шардов (Wikipedia / Amazon)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> на одном домене вроде <code>en.wikipedia.org</code> или <code>github.com</code> лежат десятки миллионов страниц. Шард Frontier, которому достался этот домен, раздувается по диску и памяти, пока остальные шарды простаивают.</p>
            <p><strong>Защита:</strong> хранение хвоста длинных back-queues на диске (в памяти держат только «голову» из 500–1000 URL на хост), квоты на максимальный размер очереди для одного домена и выделенная политика обхода для крупных хостов (иногда через официальные sitemaps и согласованные лимиты).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Мягкие 404, редирект-петли и бесконечные потоки (tarpits)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> вредоносный сервер отдаёт <code>HTTP 200 OK</code> и цедит по 1 байту каждые 5 секунд бесконечно (HTTP tarpit), либо гоняет фетчер по цепочке 302-редиректов, занимая сокеты и память.</p>
            <p><strong>Защита:</strong> раздельные таймауты на TCP-connect (3 с), первый байт TTFB (5 с) и полную загрузку (15 с); жёсткий лимит размера тела (например, 5–10 МБ, с обрывом чтения на лету) и максимум 5 редиректов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Ложные срабатывания Bloom Filter навсегда скрывают новые страницы</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> при FPR = 1% Bloom Filter ошибочно скажет «URL уже видели» для 10 миллионов новых страниц из миллиарда, и они никогда не попадут в индекс. Кроме того, из классического Bloom Filter нельзя удалять URL при переобходе.</p>
            <p><strong>Защита:</strong> для поисковика, где полнота критична, используют Bloom Filter с низким FPR (0.1%) либо проверяют положительный ответ по шардированной RocksDB/LSM-базе на NVMe (инвертированная роль: быстрый пропуск точно новых, а на потенциальный дубль — чтение SSD, либо Cuckoo Filter / периодическая пересборка с учётом переобхода).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Правовые риски, бан IP-подсетей и неактуальный robots.txt</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> если проигнорировать <code>robots.txt</code> или скрывать User-Agent, владельцы сайтов и WAF (Cloudflare/Akamai) блокируют целую ASN-подсеть краулера. При 5xx на запросе <code>robots.txt</code> наивный краулер считает, что запретов нет, и начинает скачивать закрытые разделы.</p>
            <p><strong>Защита:</strong> прозрачный User-Agent со ссылкой на страницу бота и контактом abuse; трактовка 5xx на <code>robots.txt</code> как временный полный запрет обхода хоста (fail-closed, по RFC 9309), а 404 — как отсутствие ограничений.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="crawlerLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Web Crawler» на разных грейдах</div>
            <div class="widget-subtitle">Переключайте вкладки, чтобы увидеть отличия в глубине проработки</div>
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
            <p><strong>Ответ:</strong> берём RabbitMQ или Redis List как очередь URL, поднимаем 50 воркеров, которые качают HTML, вытаскивают ссылки регулярками и проверяют наличие URL в таблице PostgreSQL с <code>UNIQUE(url)</code>. Контент сохраняем в ту же базу.</p>
            <p><strong>Проблемы:</strong> регулярки ломаются на реальном HTML; один индекс PostgreSQL на миллиарде строк захлебнётся в случайных записях на диск; воркеры положат чужие домены отсутствием вежливости; нет защиты от дубликатов контента и spider traps.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень скрипта для парсинга одного сайта, но не распределённого веб-краулера.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> разделяет URL Frontier на очереди приоритета и вежливости по хостам (Mercator), добавляет кэш <code>robots.txt</code> и собственный DNS-кэш. Для дедупликации URL ставит Bloom Filter, для контента — SimHash. Сырой HTML пишет в S3, парсинг и извлечение ссылок выносит в асинхронный конвейер.</p>
            <p><strong>Чего не хватает до L6:</strong> не проработано шардирование самого Frontier без кросс-нодового шума, хранение гигантских очередей на диске, экономика JS-рендеринга, обработка tarpits, условные GET (304) и политика переобхода по скорости изменения страниц.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Понимает все классические компоненты краулера.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Партиционирование по домену (Host-sharded Frontier):</strong> консистентно хеширует <code>host</code>, чтобы один шард целиком владел политикой вежливости, <code>robots.txt</code> и back-queue конкретного домена — это снимает необходимость глобальных распределённых блокировок между фетчерами.</p>
            <p><strong>2. Двухфазный рендеринг и экономика железа:</strong> считает стоимость CPU для headless-браузеров и отделяет лёгкий HTTP-пул от тяжёлого JS-пула. Вводит WARC-батчинг для S3, чтобы не платить за миллиарды мелких PUT-запросов, и использует <code>ETag</code> / <code>If-Modified-Since</code> для экономии канала.</p>
            <p><strong>3. Свежесть и защита от ловушек в бою:</strong> строит адаптивный планировщик переобхода (экспоненциальное увеличение интервала, если SimHash не меняется; ускорение для новостных лент). Проговаривает fail-closed обработку 5xx для <code>robots.txt</code> (RFC 9309), защиту от HTTP tarpits и автоматическое выявление spider traps по распределению SimHash внутри домена.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Staff/Principal сигнал — архитектура опирается на экономику, сетевые аномалии веба и изоляцию отказов.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="crawlerQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена Web Crawler</div>
            <div class="widget-subtitle">Выберите решение и сверьте с инженерным разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="crawlerQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="crawlerQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Закрепите тему расчётом собственной конфигурации. Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и за 15 минут пропишите ответы:</p>
      <ol>
        <li>Как вы партиционируете URL Frontier на 32 узла так, чтобы ни один домен никогда не получил два одновременных запроса от разных узлов, и что произойдёт при падении одного из 32 узлов?</li>
        <li>Почему для поиска дубликатов по 64-битному SimHash с расстоянием Хэмминга ≤ 3 нужно ровно 4 таблицы перестановок (принцип Дирихле), и сколько памяти они займут на 1 млрд документов?</li>
        <li>Ваш краулер застрял на интернет-магазине с 500 000 URL вида <code>/catalog?sort=...&amp;filter=...</code>. Какие метрики покажут аномалию и какое автоматическое правило её остановит?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Allan Heydon, Marc Najork — «Mercator: A Scalable, Extensible Web Crawler» (1999)</strong> — базовая статья о двухслойном URL Frontier, DNS-кэшировании и контрольных точках.</li>
        <li><strong>Gurmeet Singh Manku, Arvind Jain, Anish Das Sarma — «Detecting Near-Duplicates for Web Crawling» (Google, WWW 2007)</strong> — применение 64-битного SimHash и разбиения на таблицы для поиска по Хэммингу на миллиардах страниц.</li>
        <li><strong>RFC 9309 — Robots Exclusion Protocol (2022)</strong> — официальный стандарт обработки <code>robots.txt</code>, включая поведение при HTTP 4xx и 5xx.</li>
        <li><strong>Common Crawl Architecture Notes</strong> — практический опыт хранения петабайт веба в формате WARC на S3.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Architecture Diagram */
    const nodes = {
      seeds: {
        title: 'Seed URLs (Стартовые адреса)',
        latency: 'Загрузка батчами / по расписанию',
        role: 'Задают входные домены, разбитые по регионам, языкам и категориям (новости, документация, каталоги), чтобы граф обхода не застрял в одном изолированном сегменте веба.',
        failure: 'Плохо подобранный набор сидов приводит к перекосу индекса (например, 80% страниц на одном языке) или потере свежих доменов, на которые ещё мало внешних ссылок.',
        mitigation: 'Регулярное пополнение сидов из sitemaps, RSS/Atom-лент, логов поисковых запросов и мониторинга новых доменов.'
      },
      frontier: {
        title: 'URL Frontier (Front Priority + Back Politeness Queues)',
        latency: 'p99 выдачи задачи < 5 мс (из RAM-головы очередей)',
        role: 'Управляет порядком обхода: front-очереди задают приоритет, back-очереди и min-heap гарантируют, что к одному хосту идёт не более одного запроса за интервал вежливости.',
        failure: 'Хранение всех очередей в RAM ведёт к OOM на крупных доменах; отсутствие шардирования по хосту создаёт гонку вежливости между воркерами.',
        mitigation: 'Шардирование по consistent_hash(host), гибридное хранение (голова в RAM, хвост в RocksDB на NVMe), лимит глубины очереди на домен.'
      },
      fetcher: {
        title: 'HTML Fetchers + Headless JS Pool',
        latency: 'p50: 200–600 мс · таймаут 10–15 с',
        role: 'Асинхронно скачивают страницы (HTTP/1.1, HTTP/2, TLS), отправляют If-None-Match/If-Modified-Since, соблюдают лимит размера ответа. Страницы с пустым SSR уходят в отдельный пул headless-браузеров.',
        failure: 'HTTP tarpits (медленная отдача по байту) и редирект-петли выедают сокеты и файловые дескрипторы; рендеринг JS на всех страницах подряд взрывает счёт за CPU.',
        mitigation: 'Строгие таймауты (connect/TTFB/total), потоковый обрыв при превышении 5–10 МБ, двухфазный рендеринг только для SPA-кандидатов.'
      },
      parser: {
        title: 'Content Parser & SimHash Dedup',
        latency: '2–15 мс на документ',
        role: 'Извлекает чистый текст, канонический URL (rel=canonical), исходящие ссылки и считает 64-битный SimHash. Отбрасывает почти-дубликаты до сохранения в корпус.',
        failure: 'Битый HTML и «zip-бомбы» (10 КБ gzip разворачиваются в 10 ГБ нулей) валят парсер по памяти (OOM).',
        mitigation: 'Потоковая декомпрессия с жёстким лимитом распакованного размера, запуск парсера в изолированных воркерах с ограничением памяти и времени.'
      },
      filter: {
        title: 'URL Normalizer, Robots & Trap Guard',
        latency: '< 1 мс на ссылку (в памяти)',
        role: 'Приводит URL к каноническому виду, срезает utm-параметры, проверяет правила robots.txt, фильтрует бинарники (.zip/.iso) и отсекает spider traps (длинные пути, повторяющиеся сегменты).',
        failure: 'Слабая нормализация порождает сотни копий одной страницы (?a=1&b=2 vs ?b=2&a=1), перегружая и Bloom Filter, и фетчеры.',
        mitigation: 'Детерминированная сортировка query-параметров, белые/чёрные списки расширений, динамический троттлинг доменов с высокой долей дублей.'
      },
      dns: {
        title: 'Асинхронный DNS Resolver с локальным кэшем',
        latency: 'p50: < 1 мс (кэш) · p99: 40–120 мс (промах)',
        role: 'Преобразует доменные имена в IP без блокировки потоков фетчера и защищает краулер от лимитов публичных DNS.',
        failure: 'Системный getaddrinfo() на Linux блокирует поток и деградирует при десятках тысяч доменов; кэширование на слишком долгий срок ломает доступ к сайтам за CDN с меняющимися IP.',
        mitigation: 'Собственные рекурсивные резолверы (Unbound) в той же зоне, асинхронный префетчинг IP до выдачи URL фетчеру, TTL в рамках 5 мин – 24 ч.'
      },
      storage: {
        title: 'WARC / Object Storage (S3 / HDFS)',
        latency: 'Асинхронная запись батчами по 256–1024 МБ',
        role: 'Хранит сжатые сырые HTML-ответы, HTTP-заголовки и метаданные в стандартных архивах WARC.GZ / WARC.ZST для последующей индексации и переобработки.',
        failure: 'Запись каждой страницы отдельным объектом в S3 приводит к огромным расходам на PUT-операции (1 млрд PUT ≈ $5 000/мес только за API) и деградации листинга.',
        mitigation: 'Локальная буферизация на NVMe и сброс укрупнёнными WARC-сегментами по 512 МБ–1 ГБ с сохранением (file, offset, length) в метаданных.'
      },
      seen: {
        title: 'URL Seen Store (Bloom Filter + RocksDB)',
        latency: 'RAM: ~50 нс · SSD при совпадении: 0.2–1 мс',
        role: 'Отвечает на вопрос «ставили ли мы уже этот URL в очередь». Фильтр Блума в RAM отсеивает 99%+ точно новых URL без единого обращения к диску.',
        failure: 'При переполнении Bloom Filter резко растёт False Positive Rate, и краулер начинает пропускать новые страницы.',
        mitigation: 'Шардирование Bloom Filter по host_hash, расчёт битового массива с запасом ×1.5, ротация/пересборка или проверка положительных срабатываний в RocksDB.'
      }
    };

    const inspectorEl = rootEl.querySelector('#crawlerInspector');
    const svgNodes = rootEl.querySelectorAll('#crawlerArchWidget .svg-node');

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

    svgNodes.forEach((node) => {
      node.addEventListener('click', () => renderNode(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderNode(node.dataset.node);
        }
      });
    });
    renderNode('seeds');

    /* 2. URL Frontier & Bloom Filter Calculator */
    const presets = {
      niche: { urls: 0.05, fpr: 0.5, pagesSec: 100, rtt: 500, polite: 10, pageKb: 350 },
      search: { urls: 2, fpr: 0.5, pagesSec: 400, rtt: 600, polite: 10, pageKb: 500 },
      llm: { urls: 10, fpr: 0.1, pagesSec: 2500, rtt: 700, polite: 10, pageKb: 450 },
      news: { urls: 0.5, fpr: 1.0, pagesSec: 1200, rtt: 300, polite: 5, pageKb: 300 }
    };

    const cEls = {
      urls: rootEl.querySelector('#crUrls'),
      fpr: rootEl.querySelector('#crFpr'),
      pagesSec: rootEl.querySelector('#crPagesSec'),
      rtt: rootEl.querySelector('#crRtt'),
      polite: rootEl.querySelector('#crPolite'),
      pageKb: rootEl.querySelector('#crPageKb'),
      urlsVal: rootEl.querySelector('#crUrlsVal'),
      fprVal: rootEl.querySelector('#crFprVal'),
      pagesSecVal: rootEl.querySelector('#crPagesSecVal'),
      rttVal: rootEl.querySelector('#crRttVal'),
      politeVal: rootEl.querySelector('#crPoliteVal'),
      pageKbVal: rootEl.querySelector('#crPageKbVal'),
      metrics: rootEl.querySelector('#crawlerMetrics'),
      verdict: rootEl.querySelector('#crawlerVerdict')
    };

    function recalcCrawler() {
      if (!cEls.urls) return;
      const nBillions = Number(cEls.urls.value);
      const n = nBillions * 1e9;
      const fprPct = Number(cEls.fpr.value);
      const p = fprPct / 100;
      const pagesSec = Number(cEls.pagesSec.value);
      const rttMs = Number(cEls.rtt.value);
      const politeMult = Number(cEls.polite.value);
      const pageKb = Number(cEls.pageKb.value);

      cEls.urlsVal.textContent = nBillions < 1 ? `${Math.round(nBillions * 1000)}M` : `${nBillions.toFixed(2).replace(/\.00$/, '')}B`;
      cEls.fprVal.textContent = `${fprPct.toFixed(2)}%`;
      cEls.pagesSecVal.textContent = `${pagesSec} стр/с`;
      cEls.rttVal.textContent = `${rttMs} мс`;
      cEls.politeVal.textContent = `×${politeMult} (${((rttMs * politeMult) / 1000).toFixed(1)} с)`;
      cEls.pageKbVal.textContent = `${pageKb} КБ`;

      // Bloom filter optimal bits m = -(n * ln(p)) / (ln(2)^2), hash count k = (m/n) * ln(2)
      const ln2 = Math.LN2;
      const mBits = -(n * Math.log(p)) / (ln2 * ln2);
      const bloomGB = mBits / 8 / (1024 ** 3);
      const bitsPerItem = mBits / n;
      const kHashes = Math.max(1, Math.round(bitsPerItem * ln2));

      // Little's Law for concurrent in-flight fetches
      const concurrentFetches = Math.ceil(pagesSec * (rttMs / 1000));
      // Minimum distinct active hosts (back-queues) to avoid violating politeness:
      // Each host can serve 1 page every (rtt * (1 + politeMult)) seconds
      const hostCycleSec = (rttMs * (1 + politeMult)) / 1000;
      const minBackQueues = Math.ceil(pagesSec * hostCycleSec);
      const recommendedBackQueues = Math.ceil(minBackQueues * 1.5);

      // Network bandwidth (Gbps) and monthly compressed storage (TB, ~5x compression)
      const bandwidthGbps = (pagesSec * pageKb * 8) / (1024 * 1024);
      const monthlyPages = pagesSec * 86400 * 30;
      const monthlyCompressedTB = (monthlyPages * (pageKb / 5)) / (1024 ** 3);

      const bloomDisplay = bloomGB >= 1 ? `${bloomGB.toFixed(2)} ГБ` : `${Math.round(bloomGB * 1024)} МБ`;

      cEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Память Bloom Filter</div>
          <div class="metric-value">${bloomDisplay}</div>
          <div class="metric-hint">${bitsPerItem.toFixed(1)} бит/URL · k = ${kHashes} хешей</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Параллельных загрузок</div>
          <div class="metric-value">${concurrentFetches.toLocaleString('ru-RU')}</div>
          <div class="metric-hint">по закону Литтла (без учёта таймаутов)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Минимум Back Queues</div>
          <div class="metric-value">${recommendedBackQueues.toLocaleString('ru-RU')}</div>
          <div class="metric-hint">уникальных хостов в работе (с запасом ×1.5)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Входящий канал (avg)</div>
          <div class="metric-value">${bandwidthGbps >= 1 ? bandwidthGbps.toFixed(2) + ' Гбит/с' : Math.round(bandwidthGbps * 1000) + ' Мбит/с'}</div>
          <div class="metric-hint">пик ×3: ${(bandwidthGbps * 3).toFixed(2)} Гбит/с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Обход за месяц</div>
          <div class="metric-value">${(monthlyPages / 1e9).toFixed(2)}B стр.</div>
          <div class="metric-hint">~${monthlyCompressedTB.toFixed(0)} ТБ/мес в WARC+zstd</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Ложных пропусков на ${cEls.urlsVal.textContent}</div>
          <div class="metric-value">${((n * p) / 1e6).toFixed(1)}M</div>
          <div class="metric-hint">URL при проверке только по Bloom</div>
        </div>
      `;

      const notes = [];
      if (bloomGB > 16) {
        notes.push(`Bloom Filter (${bloomDisplay}) уже тяжело держать на одном узле: шардируйте его по <code>host_hash</code> вместе с Frontier.`);
      } else {
        notes.push(`Bloom Filter (${bloomDisplay}) свободно помещается в RAM одного узла или реплицируется на пул парсеров.`);
      }
      if (fprPct >= 1) {
        notes.push(`При FPR ${fprPct.toFixed(2)}% потеряете заметную долю новых страниц — либо снижайте FPR до 0.1%, либо подтверждайте совпадения в RocksDB.`);
      }
      if (bandwidthGbps * 3 > 10) {
        notes.push(`Пиковый трафик (${(bandwidthGbps * 3).toFixed(1)} Гбит/с) превышает 10G-линк: раскидывайте фетчеры по нескольким узлам и включайте <code>Accept-Encoding: gzip, br</code> + условные GET (304).`);
      } else {
        notes.push(`Сетевой канал укладывается в один 10 Gbps линк; узким местом станет не полоса, а DNS-резолвинг и длинные таймауты мёртвых сайтов.`);
      }

      cEls.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['urls', 'fpr', 'pagesSec', 'rtt', 'polite', 'pageKb'].forEach((k) => {
      if (cEls[k]) cEls[k].addEventListener('input', recalcCrawler);
    });

    rootEl.querySelectorAll('#crawlerPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        cEls.urls.value = p.urls;
        cEls.fpr.value = p.fpr;
        cEls.pagesSec.value = p.pagesSec;
        cEls.rtt.value = p.rtt;
        cEls.polite.value = p.polite;
        cEls.pageKb.value = p.pageKb;
        recalcCrawler();
      });
    });
    recalcCrawler();

    /* 3. Traps Accordion */
    rootEl.querySelectorAll('#crawlerTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Level Tabs */
    const lvlWidget = rootEl.querySelector('#crawlerLevels');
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
        q: '1. Почему в URL Frontier Mercator делают отдельные Front Queues и Back Queues вместо одной общей Priority Queue?',
        options: [
          'Чтобы сократить объём памяти в два раза',
          'Потому что Java/Go не поддерживают многопоточные Priority Queue',
          'Чтобы разделить бизнес-приоритет страницы (Front) и вежливость к конкретному хосту (Back), иначе популярный домен забьёт очередь и получит DDoS',
          'Чтобы быстрее считать SimHash до скачивания страницы'
        ],
        answer: 2,
        explanation: 'Если сортировать общую очередь только по приоритету, сотни ссылок с одного крупного новостного сайта окажутся наверху подряд и уйдут на него одновременно. Back-очереди гарантируют один хост — один запрос в единицу времени.'
      },
      {
        q: '2. Краулер запросил /robots.txt у сайта и получил HTTP 503 Service Unavailable. Как он должен поступить по стандарту RFC 9309?',
        options: [
          'Временно отложить обход всего хоста (fail-closed) и повторить запрос robots.txt с экспоненциальной задержкой',
          'Считать, что запретов нет, и начать скачивать сайт',
          'Навсегда удалить домен из индекса',
          'Переключиться на другой IP-адрес и скачать страницы без проверки robots.txt'
        ],
        answer: 0,
        explanation: '5xx означает сбой сервера: мы не знаем, какие разделы запрещены, и к тому же сервер уже перегружен. По RFC 9309 при 5xx обход хоста ставят на паузу (если нет свежего кэша), а 404 трактуют как отсутствие ограничений.'
      },
      {
        q: '3. Почему SHA-256 от HTML-страницы плохо решает задачу дедупликации контента в веб-краулере?',
        options: [
          'SHA-256 слишком медленно вычисляется на современных CPU',
          'У SHA-256 слишком много коллизий на 1 млрд документов',
          'SHA-256 нельзя хранить в S3',
          'Малейшее отличие (таймстамп, случайный баннер, счётчик просмотров) полностью меняет SHA-256, и почти одинаковые страницы не распознаются'
        ],
        answer: 3,
        explanation: 'Криптографические хеши обладают лавинным эффектом. Для поиска почти-дубликатов нужен locality-sensitive hashing (SimHash / MinHash), где малое изменение текста меняет лишь несколько бит отпечатка.'
      },
      {
        q: '4. Как распределить URL Frontier по 64 узлам кластера, чтобы сохранить строгую вежливость без центрального координатора блокировок?',
        options: [
          'Распределять URL случайным образом (Round Robin) по всем 64 узлам',
          'Шардировать по consistent_hash(host), чтобы все URL одного домена попадали строго на один узел Frontier',
          'Шардировать по полному hash(url)',
          'Использовать распределённый замок Redlock перед каждым HTTP-запросом'
        ],
        answer: 1,
        explanation: 'При партиционировании по host один узел владеет очередью и таймером вежливости конкретного домена локально в памяти. Никаких межсетевых блокировок на каждый запрос не нужно.'
      },
      {
        q: '5. Вы решили рендерить каждую страницу в headless Chromium, чтобы не пропустить контент на React/Vue. Что произойдёт на объёме 1 000 стр/с?',
        options: [
          'Расходы на CPU и RAM вырастут в десятки раз; правильное решение — двухфазный конвейер, где JS-рендеринг вызывается только для страниц с признаками SPA',
          'Ничего страшного, headless Chromium потребляет столько же ресурсов, сколько curl',
          'Сайты перестанут отдавать robots.txt',
          'Увеличится только сетевой трафик, но не CPU'
        ],
        answer: 0,
        explanation: 'Исполнение JS, построение DOM и загрузка sub-resources в браузере в 20–50 раз дороже обычного HTTP GET. Двухфазная схема (быстрый HTML-фетч → селективная очередь рендеринга) держит бюджет под контролем.'
      },
      {
        q: '6. Почему сырые HTML-страницы выгоднее писать в S3 укрупнёнными WARC-архивами по 512 МБ, а не по одному объекту на страницу?',
        options: [
          'S3 не умеет хранить файлы меньше 1 МБ',
          'Потому что WARC автоматически удаляет JavaScript',
          'Укрупнение в WARC радикально снижает стоимость API-запросов (PUT), улучшает степень сжатия и даёт последовательное чтение для пайплайнов индексации',
          'Иначе нельзя посчитать SimHash'
        ],
        answer: 2,
        explanation: 'Миллиард отдельных PUT-запросов в S3 стоит тысячи долларов каждый месяц и превращает пакетную обработку (Spark/MapReduce) в шторм мелких чтений. WARC-сегменты сжимают схожие HTML лучше и читаются потоково.'
      }
    ];

    const quizContainer = rootEl.querySelector('#crawlerQuizContainer');
    const quizReset = rootEl.querySelector('#crawlerQuizReset');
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
