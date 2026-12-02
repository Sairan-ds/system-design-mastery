window.SD_LESSONS['13-cdn'] = {
  lead: 'CDN приближает контент и терминацию TLS к пользователю на десятки миллисекунд, но на масштабе сотен тысяч RPS его главная работа — защищать ваш origin от шторма промахов, счетов за облачный egress и DDoS-атак.',
  html: `
    <section class="lesson-section">
      <h2 id="cdn-tiers">Архитектура PoP и многоуровневое кэширование (Origin Shield)</h2>
      <p>Сеть доставки контента (Content Delivery Network) состоит из десятков или сотен точек присутствия (<strong>PoP — Point of Presence</strong>), размещённых на крупных точках обмена трафиком (IXP) и внутри сетей провайдеров связи. Пользователь через Anycast BGP или GeoDNS попадает на ближайший PoP в 5–20 мс от себя.</p>
      <p>Даже если контент вообще не кэшируется, CDN ускоряет первый байт (TTFB): TCP + TLS 1.3 handshake происходит рядом с пользователем (1–2 коротких RTT по 10 мс вместо 120 мс до другого континента), а от PoP до вашего origin трафик идёт по уже прогретым постоянным TCP/QUIC-соединениям через приватную магистраль провайдера.</p>

      <h3>Зачем между Edge PoP и Origin ставят Origin Shield</h3>
      <p>Представьте, что у CDN 200 периферийных PoP, и вы опубликовали новую главную картинку товара или сбросили кэш категории. Если каждый из 200 PoP промахнётся одновременно, в ваш origin прилетит <strong>200 одинаковых запросов</strong> (или тысячи, если в PoP нет склейки запросов). На длинном хвосте редких объектов 200 независимых кэшей ещё и дробят локальность: один и тот же файл запрашивают в Берлине, Варшаве и Праге — каждый PoP идёт на origin заново.</p>
      <p><strong>Origin Shield (Tiered Caching)</strong> вводит промежуточный региональный кэш-слой рядом с вашим origin. Все 200 Edge PoP при промахе идут не в origin, а в 1–2 узла Shield. В сочетании с <strong>Request Collapsing</strong> (склейка одновременных промахов по одному URL в один исходящий запрос) это сокращает нагрузку и исходящий трафик с origin в 10–50 раз.</p>

      <div class="widget-card" id="cdnArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Многоуровневая архитектура CDN с Origin Shield</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы разобрать его роль, задержку и типовые сбои</div>
          </div>
          <span class="badge badge-emerald">Edge → Shield → Origin</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 220" role="img" aria-label="Схема многоуровневого кэширования CDN с Origin Shield">
              <defs>
                <marker id="arrowhead-13" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="110" x2="156" y2="110" marker-end="url(#arrowhead-13)" />
                <line class="svg-arrow" x1="294" y1="110" x2="342" y2="110" marker-end="url(#arrowhead-13)" />
                <line class="svg-arrow" x1="484" y1="110" x2="530" y2="110" marker-end="url(#arrowhead-13)" />
                <line class="svg-arrow" x1="658" y1="110" x2="700" y2="110" marker-end="url(#arrowhead-13)" />
              </g>

              <g class="svg-node active" data-cdn-node="user" tabindex="0">
                <rect x="10" y="72" width="102" height="76" rx="10" />
                <text class="node-label" x="61" y="103" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="61" y="122" text-anchor="middle">HTTP/3 · QUIC</text>
              </g>

              <g class="svg-node" data-cdn-node="edge" tabindex="0">
                <rect x="160" y="72" width="134" height="76" rx="10" />
                <text class="node-label" x="227" y="103" text-anchor="middle">Edge PoP (×200)</text>
                <text class="node-sub" x="227" y="122" text-anchor="middle">WAF · TLS · L1 Cache</text>
              </g>

              <g class="svg-node" data-cdn-node="shield" tabindex="0">
                <rect x="346" y="72" width="138" height="76" rx="10" />
                <text class="node-label" x="415" y="103" text-anchor="middle">Origin Shield</text>
                <text class="node-sub" x="415" y="122" text-anchor="middle">L2 Cache · Collapsing</text>
              </g>

              <g class="svg-node" data-cdn-node="workers" tabindex="0">
                <rect x="534" y="72" width="124" height="76" rx="10" />
                <text class="node-label" x="596" y="103" text-anchor="middle">Origin LB / API</text>
                <text class="node-sub" x="596" y="122" text-anchor="middle">Динамика / Auth</text>
              </g>

              <g class="svg-node" data-cdn-node="origin" tabindex="0">
                <rect x="704" y="72" width="106" height="76" rx="10" />
                <text class="node-label" x="757" y="103" text-anchor="middle">Object Store</text>
                <text class="node-sub" x="757" y="122" text-anchor="middle">S3 / R2 / GCS</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="cdnArchInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cdn-calculator">Калькулятор Origin Shield: нагрузка на Origin и экономика Egress</h2>
      <p>Облачный исходящий трафик (egress с AWS S3/EC2 в интернет по $0.05–$0.09 за ГБ) часто оказывается одной из крупнейших статей счёта. Посмотрите, как Cache Hit Ratio и Origin Shield меняют RPS на origin и месячный чек за трафик.</p>

      <div class="widget-card" id="cdnCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор нагрузки и стоимости CDN (Edge vs Origin Shield)</div>
            <div class="widget-subtitle">Подвигайте ползунки или выберите типовой профиль нагрузки</div>
          </div>
          <span class="badge badge-accent" id="cdnSavingsBadge">Экономия egress: 0%</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="cdnPresets">
            <button type="button" class="preset-btn active" data-cpreset="ecom">Маркетплейс (150k RPS, картинки)</button>
            <button type="button" class="preset-btn" data-cpreset="video">Видео-чанки HLS (500k RPS, 1.5 МБ)</button>
            <button type="button" class="preset-btn" data-cpreset="longtail">Длинный хвост UGC (80k RPS, 65% hit)</button>
            <button type="button" class="preset-btn" data-cpreset="api">Кэшируемый каталог API (300k RPS)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cdnRps">Входящий трафик на CDN (тыс. RPS)</label>
                <span class="calc-field-val" id="cdnRpsVal">150K</span>
              </div>
              <input type="range" id="cdnRps" min="10" max="1000" step="10" value="150" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cdnHit">Edge Cache Hit Ratio (%)</label>
                <span class="calc-field-val" id="cdnHitVal">92%</span>
              </div>
              <input type="range" id="cdnHit" min="50" max="99" step="1" value="92" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cdnObjKb">Средний размер объекта (КБ)</label>
                <span class="calc-field-val" id="cdnObjKbVal">80 КБ</span>
              </div>
              <input type="range" id="cdnObjKb" min="4" max="2048" step="4" value="80" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cdnPops">Число активных Edge PoP</label>
                <span class="calc-field-val" id="cdnPopsVal">120</span>
              </div>
              <input type="range" id="cdnPops" min="10" max="300" step="10" value="120" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cdnEgressPrice">Цена Cloud Origin Egress ($ / ГБ)</label>
                <span class="calc-field-val" id="cdnEgressPriceVal">$0.08</span>
              </div>
              <input type="range" id="cdnEgressPrice" min="0.01" max="0.12" step="0.01" value="0.08" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label>Origin Shield + Request Collapsing</label>
                <span class="calc-field-val" id="cdnShieldStateVal">Включён</span>
              </div>
              <div style="display: flex; gap: 8px; margin-top: 2px;">
                <button type="button" class="preset-btn active" data-shield="on">Shield ON (L2 кэш)</button>
                <button type="button" class="preset-btn" data-shield="off">Shield OFF (напрямую)</button>
              </div>
            </div>
          </div>

          <div class="calc-metrics" id="cdnCalcMetrics"></div>
          <div class="calc-verdict" id="cdnCalcVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="pull-vs-push">Pull CDN против Push CDN и стратегии инвалидации</h2>
      <p>Контент попадает на узлы CDN двумя способами:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>Pull CDN (ленивое заполнение)</th>
              <th>Push CDN (предварительная заливка)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Как работает</strong></td>
              <td>При первом промахе Edge сам забирает объект с origin и кэширует по HTTP-заголовкам</td>
              <td>Ваш CI/CD или медиа-пайплайн заранее загружает файлы на серверы CDN</td>
            </tr>
            <tr>
              <td><strong>Плюсы</strong></td>
              <td>Простая эксплуатация, кэшируется только реально востребованный контент, экономия диска</td>
              <td>Нулевая задержка первого пользователя (нет cold miss), origin вообще не нужен на раздаче</td>
            </tr>
            <tr>
              <td><strong>Минусы</strong></td>
              <td>Первый запрос в каждом PoP (или Shield) идёт на origin; риск шторма при массовом сбросе</td>
              <td>Дорогое хранение редких файлов во всех регионах, сложнее синхронизировать удаления</td>
            </tr>
            <tr>
              <td><strong>Где применяют</strong></td>
              <td>95% веба, API-каталоги, картинки маркетплейсов, пользовательский контент (UGC)</td>
              <td>Крупные релизы игр/прошивок (десятки ГБ), премьеры фильмов (Netflix Open Connect заливает ночью)</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Инвалидация без задержек и управление кэшем через HTTP</h3>
      <p>Ручной сброс кэша по wildcard (<code>/products/*</code>) в распределённой сети из 250 PoP стоит дорого, часто работает с задержкой и мгновенно создаёт волну промахов на origin. На уровне Senior/Staff используют три проверенных механизма:</p>
      <ol>
        <li><strong>Версионирование URL (Content Hashing) для статики.</strong> Имя файла включает хеш содержимого: <code>app.8f3a91c.js</code>, а заголовок отдаётся как <code>Cache-Control: public, max-age=31536000, immutable</code>. Инвалидация вообще не нужна: новая сборка меняет URL в HTML, а старый файл спокойно вытесняется по LRU.</li>
        <li><strong>Теги кэша (Surrogate-Key / Cache-Tag) + Soft Purge.</strong> Для страниц каталога и API-ответов бэкенд прикладывает заголовок <code>Surrogate-Key: product-42 category-phones</code>. При изменении цены товара 42 система шлёт один вызов Instant Purge по тегу <code>product-42</code> (срабатывает за 150–500 мс по всей планете). В режиме <strong>Soft Purge</strong> объект не удаляется, а помечается устаревшим (stale), и первый запрос получает его мгновенно, пока CDN фоном обновляет копию с origin.</li>
        <li><strong>Директивы <code>s-maxage</code>, <code>stale-while-revalidate</code> и <code>stale-if-error</code>.</strong></li>
      </ol>
      <pre><code>Cache-Control: public, max-age=60, s-maxage=3600, stale-while-revalidate=300, stale-if-error=86400
# Браузер держит 60 с; CDN хранит 1 час (s-maxage);
# Ещё 5 минут после истечения CDN отдаёт старую копию мгновенно, обновляя её в фоне;
# Если origin лёг с 5xx, CDN спасёт пользователей, отдавая кэш до 24 часов!</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="edge-ddos">Динамический контент, Edge Workers и защита от DDoS</h2>
      <p>Современный CDN давно вышел за рамки кэша картинок и CSS. На периферии исполняется прикладной код и фильтрация атак.</p>

      <h3>Edge Compute (Cloudflare Workers, Fastly Compute, Lambda@Edge)</h3>
      <p>Вместо тяжёлых виртуальных машин или контейнеров (холодный старт 100–500 мс) edge-платформы запускают код в <strong>V8 Isolates</strong> или <strong>WebAssembly</strong> с холодным стартом меньше 5 мс и расходом памяти в единицы мегабайт. Что имеет смысл выносить на Edge:</p>
      <ul>
        <li>Проверку JWT-подписей и отсечение неавторизованных запросов до похода в регион.</li>
        <li>A/B-тестирование, редиректы по геолокации, нормализацию ключей кэша (удаление мусорных <code>utm_*</code> параметров, чтобы они не плодили дубли кэша).</li>
        <li>Сборку страниц с персональными вставками (Edge Side Includes / streaming HTML).</li>
      </ul>
      <p><strong>Чего НЕ стоит переносить на Edge:</strong> тяжёлые транзакции с центральной БД. Если Worker на Edge в Сиднее делает 4 последовательных SQL-запроса к единственному мастеру PostgreSQL в Вирджинии (RTT 220 мс × 4 = 880 мс), вы не ускорили сервис, а сломали его задержку.</p>

      <h3>Периметровая защита от DDoS</h3>
      <ul>
        <li><strong>L3/L4 объёмные атаки (SYN Flood, UDP Amplification):</strong> поглощаются глобальной Anycast-ёмкостью сети CDN (десятки–сотни Тбит/с). Пакеты отбрасываются в eBPF/XDP на ближайших к ботнету PoP задолго до вашего канала.</li>
        <li><strong>L7 прикладные атаки (HTTP Flood, Cache-Busting):</strong> атакующий добавляет случайный query-параметр <code>?r=982341</code>, пробивая кэш и отправляя 100% трафика на origin. Защита: нормализация/игнорирование неизвестных query-параметров в Cache Key, WAF-правила, rate limiting на Edge и JS/Proof-of-Work челленджи для аномальных ASN и TLS-отпечатков (JA3/JA4).</li>
      </ul>

      <div class="widget-card" id="cdnLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Сделайте быструю раздачу карточек товаров и фото (400k RPS), когда цены меняются каждые пару минут»</div>
          </div>
          <span class="badge badge-violet">CDN + Инвалидация</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> подключим CDN перед нашим сервером и поставим TTL 24 часа на всё. Когда цена обновится, будем делать полный сброс кэша (Purge All).</p>
            <p><strong>Что сломается:</strong> <code>Purge All</code> каждые 2 минуты обнуляет весь кэш во всех PoP — hit ratio падает почти до нуля, а 400k RPS пробивают CDN и кладут базу данных.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> смешение неизменяемых медиа с часто меняющимися данными и опасная инвалидация.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> разделим маршруты. Фотографии — неизменяемые content-hashed URL с <code>max-age=1 год</code>. JSON карточек товаров — короткий TTL (60 с) плюс точечный purge по URL товара при смене цены и включённый Origin Shield.</p>
            <p><strong>Что ещё важно:</strong> очистка query-параметров (UTM) в ключе кэша, защита от утечки персональных данных в публичном кэше и разделение статической части карточки от динамической цены/наличия.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. Сняты главные риски перегрузки origin.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Декомпозирует карточку по частоте изменений.</strong> Описание, характеристики и галерея меняются редко (CDN <code>s-maxage=86400</code> + <code>Surrogate-Key</code>). Цена и остаток живут в лёгком API-ответе с <code>stale-while-revalidate</code> + событийным Soft Purge из CDC/Kafka при обновлении цены — это держит hit ratio выше 96% без потери актуальности.</p>
            <p><strong>2. Управляет ключом кэша и безопасностью.</strong> Вырезает маркетинговые параметры (<code>utm_*</code>, <code>fbclid</code>) из Cache Key, запрещает <code>Vary: User-Agent</code> (заменяя его на 2–3 класса устройств на Edge), и жёстко разделяет публичный кэш от авторизованных ответов (<code>Cache-Control: private, no-store</code>), чтобы исключить утечку чужой корзины.</p>
            <p><strong>3. Продумывает экономику и деградацию.</strong> Включает Origin Shield + Request Collapsing, автоматическую конвертацию форматов (WebP/AVIF на Edge с нормализацией <code>Accept</code>), <code>stale-if-error=86400</code> на случай аварии origin и план переключения на резервный CDN (Multi-CDN) для Tier-0 трафика.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Продуманы кэш-ключи, защита PII, экономика egress и живучесть при отказе origin.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cdn-traps">5 производственных ловушек CDN</h2>
      <div class="accordion-list" id="cdnTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Утечка персональных данных (Web Cache Deception / забытый private)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> правило CDN кэширует всё по расширению <code>.css</code> или при отсутствии явного <code>Cache-Control: private, no-store</code>. Один пользователь открывает <code>/profile/avatar.css</code> (или страницу с кукой сессии), CDN кэширует HTML с его личными данными и раздаёт этот ответ тысячам других пользователей.</p>
            <p><strong>Защита:</strong> по умолчанию не кэшируйте ответы, содержащие <code>Set-Cookie</code> или пришедшие с заголовком <code>Authorization</code>; всегда явно выставляйте <code>Cache-Control: private, no-store</code> для персонализированных ручек и изолируйте статику на отдельный cookieless-домен.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Убийство Hit Ratio заголовком Vary: User-Agent или Cookie</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> бэкенд добавляет <code>Vary: User-Agent</code>, чтобы отдавать разную вёрстку мобильным и десктопам. У пользователей существуют десятки тысяч уникальных строк User-Agent — CDN создаёт отдельный слот кэша под каждую версию браузера, и Hit Ratio падает с 95% до 15%.</p>
            <p><strong>Защита:</strong> нормализуйте заголовок на Edge в 2–3 значения (<code>X-Device: mobile | desktop</code>) и используйте <code>Vary: Accept-Encoding, X-Device</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Cache-Busting через маркетинговые параметры (utm_source, fbclid)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> рекламная кампания ведёт миллион кликов с уникальным <code>?fbclid=...</code>. Если query string целиком входит в ключ кэша CDN, каждый клик становится промахом и бьёт в origin.</p>
            <p><strong>Защита:</strong> формируйте Cache Key по белому списку значимых параметров (например, <code>page</code>, <code>sort</code>, <code>lang</code>), игнорируя трекинговые метки на уровне кэша.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Атака напрямую на IP Origin в обход CDN</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> атакующий находит реальный IP вашего origin в истории DNS (SecurityTrails) или в заголовках исходящей почты и направляет DDoS прямо на него, полностью минуя WAF и защиту CDN.</p>
            <p><strong>Защита:</strong> закройте входящий порт 443 на origin файрволом — принимайте трафик только с IP-диапазонов вашего CDN и проверяйте клиентский сертификат (Authenticated Origin Pulls / mTLS).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Недооценка эффекта «холодного переключения» при Multi-CDN</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> компания держит второго CDN-провайдера «в холодном резерве» (0% трафика). Когда основной CDN падает, весь трафик резко перекидывают на резервный с пустыми кэшами — лавина промахов мгновенно кладёт origin.</p>
            <p><strong>Защита:</strong> держите на резервном CDN постоянную долю живого трафика (5–15% active-active), чтобы его горячий кэш был прогрет, и включайте Origin Shield на обоих провайдерах.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cdn-quiz">Проверка решений: 6 сценариев по CDN и Edge</h2>
      <div class="widget-card" id="cdnQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по CDN, Origin Shield и кэш-стратегиям</div>
            <div class="widget-subtitle">6 практических задач с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="cdnQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="cdnQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cdn-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проведите аудит раздачи контента для вашего текущего сервиса (или крупного сайта через <code>curl -I</code>):</p>
      <ol>
        <li>Какие заголовки <code>Cache-Control</code> и <code>Vary</code> сейчас приходят на главную страницу, на JS/CSS-бандлы и на API-запросы?</li>
        <li>Включены ли Origin Shield и нормализация query-параметров (чтобы <code>?utm_source=test</code> не пробивал кэш)?</li>
        <li>Что произойдёт, если origin начнёт отдавать HTTP 503 на 5 минут — спасёт ли <code>stale-if-error</code> витрину?</li>
        <li>Закрыт ли прямой доступ к IP вашего origin в обход CDN через Security Group / mTLS?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="cdnPracticeNotesBtn">Открыть заметки для аудита CDN</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>RFC 9111 — HTTP Caching</strong> — официальная спецификация <code>Cache-Control</code>, <code>Vary</code>, валидации <code>ETag</code> и stale-директив.</li>
        <li><strong>Fastly Architecture Notes — Origin Shielding, Request Collapsing &amp; Instant Purge</strong> — разбор многоуровневого кэширования и Surrogate-Keys.</li>
        <li><strong>Cloudflare Engineering Blog — Pingora, Tiered Cache &amp; Workers</strong> — как устроен высоконагруженный Edge-прокси и изоляция V8 Isolates.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Multi-Tier CDN SVG Inspector */
    const cdnNodes = {
      user: {
        title: 'Клиент (Браузер / Мобильное приложение)',
        latency: '5–20 мс до ближайшего Edge PoP',
        role: 'Держит локальный браузерный кэш (max-age), открывает HTTP/3 (QUIC) или HTTP/2 до ближайшего PoP и принимает сжатые ответы (Brotli / AVIF).',
        failure: 'Большой max-age на неверсионированный JS/CSS застревает в браузерах пользователей, и сброс кэша на CDN до них не дотянется.',
        mitigation: 'Разделять браузерный max-age (короткий или immutable с хешем в URL) и CDN-кэш через s-maxage.'
      },
      edge: {
        title: 'Edge PoP (Периферийный узел L1)',
        latency: 'Cache Hit: 5–18 мс · 80–98% трафика гасится здесь',
        role: 'Терминирует TLS близко к пользователю, фильтрует DDoS/WAF, исполняет Edge Workers и отдаёт горячие объекты из локальной RAM/NVMe.',
        failure: 'При 200 независимых PoP массовый промах или длинный хвост редких объектов бьют по origin в 200 раз сильнее.',
        mitigation: 'Направлять промахи L1 не напрямую на origin, а в промежуточный слой Origin Shield.'
      },
      shield: {
        title: 'Origin Shield (Региональный L2 кэш)',
        latency: '+10–25 мс на промахе L1, экономит 70–95% запросов к Origin',
        role: 'Схлопывает промахи от всех Edge PoP (Request Collapsing) и аккумулирует общую популярность объектов в одном крупном кэше рядом с origin.',
        failure: 'При отключённом Request Collapsing одновременный сброс горячего ключа всё равно пропускает пачку дублирующих запросов.',
        mitigation: 'Включать Request Collapsing, Soft Purge и резервировать Shield в двух соседних локациях.'
      },
      workers: {
        title: 'Origin LB / API-кластер',
        latency: '15–80 мс (только на промахах L1 + L2)',
        role: 'Генерирует динамические ответы, выставляет Cache-Control / Surrogate-Key и управляет доступом.',
        failure: 'Утечка реального IP origin позволяет DDoS в обход CDN; отсутствие private на личных ответах приводит к утечке PII в общий кэш.',
        mitigation: 'Принимать трафик только от IP CDN + mTLS (Authenticated Origin Pulls) и выставлять строгие заголовки приватности.'
      },
      origin: {
        title: 'Object Storage (S3 / R2 / GCS)',
        latency: '20–60 мс · Главная статья расходов на Egress',
        role: 'Долговечный первоисточник медиафайлов, статики и видео-чанков.',
        failure: 'Высокий cloud egress ($0.05–$0.09/ГБ) при низком Hit Ratio или атаке cache-busting за выходные сжигает месячный бюджет.',
        mitigation: 'Максимизировать Hit Ratio (нормализация Cache Key + Shield) или использовать хранилища с нулевым/льготным egress к CDN (peering / Bandwidth Alliance / R2).'
      }
    };

    const archInspector = rootEl.querySelector('#cdnArchInspector');
    const archNodes = rootEl.querySelectorAll('[data-cdn-node]');

    function renderCdnNode(key) {
      const info = cdnNodes[key];
      if (!info || !archInspector) return;
      archNodes.forEach((n) => n.classList.toggle('active', n.dataset.cdnNode === key));
      archInspector.innerHTML = `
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

    archNodes.forEach((n) => {
      n.addEventListener('click', () => renderCdnNode(n.dataset.cdnNode));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderCdnNode(n.dataset.cdnNode);
        }
      });
    });
    renderCdnNode('user');

    /* 2. Origin Shield & Egress Calculator */
    const cEls = {
      rps: rootEl.querySelector('#cdnRps'),
      hit: rootEl.querySelector('#cdnHit'),
      objKb: rootEl.querySelector('#cdnObjKb'),
      pops: rootEl.querySelector('#cdnPops'),
      price: rootEl.querySelector('#cdnEgressPrice'),
      rpsVal: rootEl.querySelector('#cdnRpsVal'),
      hitVal: rootEl.querySelector('#cdnHitVal'),
      objKbVal: rootEl.querySelector('#cdnObjKbVal'),
      popsVal: rootEl.querySelector('#cdnPopsVal'),
      priceVal: rootEl.querySelector('#cdnEgressPriceVal'),
      shieldVal: rootEl.querySelector('#cdnShieldStateVal'),
      savingsBadge: rootEl.querySelector('#cdnSavingsBadge'),
      metrics: rootEl.querySelector('#cdnCalcMetrics'),
      verdict: rootEl.querySelector('#cdnCalcVerdict')
    };

    const shieldBtns = rootEl.querySelectorAll('[data-shield]');
    const presetBtns = rootEl.querySelectorAll('#cdnPresets .preset-btn');
    let shieldOn = true;

    const cPresets = {
      ecom: { rps: 150, hit: 92, objKb: 80, pops: 120, price: 0.08, shield: true },
      video: { rps: 500, hit: 96, objKb: 1500, pops: 200, price: 0.07, shield: true },
      longtail: { rps: 80, hit: 65, objKb: 240, pops: 150, price: 0.09, shield: true },
      api: { rps: 300, hit: 85, objKb: 12, pops: 100, price: 0.08, shield: true }
    };

    function fmtRps(v) {
      if (v >= 1000) return (v / 1000).toFixed(1) + 'K';
      return Math.round(v).toString();
    }

    function fmtUsd(v) {
      if (v >= 1000) return '$' + Math.round(v).toLocaleString('en-US');
      return '$' + v.toFixed(0);
    }

    function recalcCdn() {
      if (!cEls.rps) return;
      const totalRps = Number(cEls.rps.value) * 1000;
      const edgeHitPct = Number(cEls.hit.value);
      const objKb = Number(cEls.objKb.value);
      const pops = Number(cEls.pops.value);
      const egressPrice = Number(cEls.price.value);

      cEls.rpsVal.textContent = `${cEls.rps.value}K`;
      cEls.hitVal.textContent = `${edgeHitPct}%`;
      cEls.objKbVal.textContent = objKb >= 1024 ? `${(objKb / 1024).toFixed(1)} МБ` : `${objKb} КБ`;
      cEls.popsVal.textContent = `${pops} PoP`;
      cEls.priceVal.textContent = `$${egressPrice.toFixed(2)}`;
      cEls.shieldVal.textContent = shieldOn ? 'Включён' : 'Выключен';
      shieldBtns.forEach((b) => b.classList.toggle('active', (b.dataset.shield === 'on') === shieldOn));

      // Edge misses before shield
      const edgeMissRps = totalRps * (1 - edgeHitPct / 100);

      // Origin Shield efficiency grows with PoP count (more PoPs = more redundant misses collapsed)
      // Typical Shield hit ratio + collapsing removes 60%..88% of edge misses depending on PoP count
      const shieldEfficiency = Math.min(0.88, 0.45 + Math.log10(pops) * 0.18);
      const originRpsNoShield = edgeMissRps;
      const originRps = shieldOn ? edgeMissRps * (1 - shieldEfficiency) : originRpsNoShield;

      // Total user-facing egress Gbps vs Origin egress Gbps
      const edgeBandwidthGbps = (totalRps * objKb * 8) / (1024 * 1024);
      const originBandwidthGbps = (originRps * objKb * 8) / (1024 * 1024);

      // Monthly origin egress GB (30 days = 2,592,000 s)
      const originMonthlyGB = (originRps * objKb * 2592000) / (1024 * 1024);
      const originMonthlyCost = originMonthlyGB * egressPrice;

      const noCdnMonthlyGB = (totalRps * objKb * 2592000) / (1024 * 1024);
      const noShieldCost = ((originRpsNoShield * objKb * 2592000) / (1024 * 1024)) * egressPrice;
      const totalReductionPct = ((1 - originRps / totalRps) * 100).toFixed(2);

      if (cEls.savingsBadge) {
        cEls.savingsBadge.textContent = `Снято с Origin: ${totalReductionPct}% RPS`;
      }

      if (cEls.metrics) {
        cEls.metrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Запросов в Origin</div>
            <div class="metric-value">${fmtRps(originRps)} RPS</div>
            <div class="metric-hint">без Shield: ${fmtRps(originRpsNoShield)} RPS</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Исходящая полоса Origin</div>
            <div class="metric-value">${originBandwidthGbps.toFixed(2)} Гбит/с</div>
            <div class="metric-hint">на периметре CDN: ${edgeBandwidthGbps.toFixed(1)} Гбит/с</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Счёт Cloud Origin Egress / мес</div>
            <div class="metric-value">${fmtUsd(originMonthlyCost)}</div>
            <div class="metric-hint">${shieldOn ? 'без Shield: ' + fmtUsd(noShieldCost) : 'включите Shield для сравнения'}</div>
          </div>
        `;
      }

      if (cEls.verdict) {
        const notes = [];
        if (shieldOn) {
          notes.push(`При ${pops} Edge PoP слой Origin Shield + Request Collapsing отсекает около ${Math.round(shieldEfficiency * 100)}% промахов периферии, экономя ${fmtUsd(Math.max(0, noShieldCost - originMonthlyCost))}/мес только на cloud egress.`);
        } else {
          notes.push(`Origin Shield выключен: все ${pops} PoP независимо стучатся в origin, создавая ${fmtRps(originRps)} RPS и счёт ${fmtUsd(originMonthlyCost)}/мес за egress.`);
        }
        if (edgeHitPct < 75) {
          notes.push('Низкий Edge Hit Ratio (< 75%): проверьте фрагментацию Cache Key (UTM-метки, лишний Vary) и длинный хвост редких файлов.');
        }
        if (originMonthlyCost > 25000) {
          notes.push(`Трафик с origin (${(originMonthlyGB / 1024).toFixed(1)} ТБ/мес) становится дорогой статьёй — рассмотрите объектное хранилище с нулевым egress (Cloudflare R2, частный пиринг CDN или прямую интеграцию Bandwidth Alliance).`);
        }
        cEls.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
      }
    }

    ['rps', 'hit', 'objKb', 'pops', 'price'].forEach((k) => {
      if (cEls[k]) cEls[k].addEventListener('input', () => {
        presetBtns.forEach((b) => b.classList.remove('active'));
        recalcCdn();
      });
    });

    shieldBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        shieldOn = btn.dataset.shield === 'on';
        recalcCdn();
      });
    });

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = cPresets[btn.dataset.cpreset];
        if (!p) return;
        presetBtns.forEach((b) => b.classList.toggle('active', b === btn));
        cEls.rps.value = String(p.rps);
        cEls.hit.value = String(p.hit);
        cEls.objKb.value = String(p.objKb);
        cEls.pops.value = String(p.pops);
        cEls.price.value = String(p.price);
        shieldOn = p.shield;
        recalcCdn();
      });
    });
    recalcCdn();

    /* 3. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#cdnLevelsWidget');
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
    rootEl.querySelectorAll('#cdnTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. После добавления заголовка Vary: User-Agent Cache Hit Ratio на CDN рухнул с 94% до 18%, а нагрузка на origin выросла в 12 раз. Почему?',
        options: [
          'CDN полностью отключает кэширование, если видит любой заголовок Vary',
          'Заголовок Vary ломает сжатие Brotli',
          'Существуют десятки тысяч уникальных строк User-Agent, поэтому CDN вынужден хранить отдельный вариант кэша под каждую версию браузера',
          'User-Agent нельзя передавать по HTTP/3'
        ],
        answer: 2,
        explanation: 'Высокая кардинальность поля в Vary дробит ключ кэша на десятки тысяч фрагментов. Решение — классифицировать устройства на Edge в 2–3 группы (mobile/desktop) и делать Vary по этому нормализованному заголовку.'
      },
      {
        q: '2. Зачем в архитектуре крупного CDN добавляют слой Origin Shield между 200 периферийными PoP и вашим сервером?',
        options: [
          'Чтобы шифровать DNS-запросы клиентов',
          'Чтобы полностью отказаться от HTTPS на периферии',
          'Чтобы заменить реляционную базу данных на Edge',
          'Чтобы схлопывать одновременные промахи от всех PoP в один L2-кэш, снижая RPS и платный cloud egress с origin'
        ],
        answer: 3,
        explanation: 'Без Origin Shield каждый из 200 PoP при промахе или сбросе кэша самостоятельно идёт на origin. Shield + Request Collapsing снижают число обращений к origin и стоимость egress в разы.'
      },
      {
        q: '3. Как лучше всего обновлять JS/CSS-бандлы на CDN, чтобы не ждать истечения TTL и не делать массовый Purge?',
        options: [
          'Включать хеш содержимого в имя файла (app.9c2f1a.js) и отдавать Cache-Control: public, max-age=31536000, immutable',
          'Ставить Cache-Control: no-cache на все бандлы',
          'Вызывать Purge All после каждого коммита',
          'Переключиться с Pull CDN на FTP-сервер'
        ],
        answer: 0,
        explanation: 'Неизменяемые URL с хешем содержимого полностью снимают проблему инвалидации: браузеры и CDN кэшируют старую версию на год, а новый HTML сразу ссылается на новый URL.'
      },
      {
        q: '4. Что даёт директива Cache-Control: s-maxage=300, stale-while-revalidate=60, stale-if-error=3600?',
        options: [
          'Запрещает браузеру кэшировать ответ',
          'CDN отдаёт кэш 5 минут, ещё минуту отвечает мгновенно устаревшей копией с фоновым обновлением, а при 5xx на origin спасает витрину кэшем до часа',
          'Автоматически сжимает картинки в WebP',
          'Гарантирует строгую линейризуемость данных'
        ],
        answer: 1,
        explanation: 'stale-while-revalidate скрывает задержку ревалидации от пользователя, а stale-if-error обеспечивает graceful degradation при аварии origin.'
      },
      {
        q: '5. Во время рекламной кампании трафик на сайт вырос в 5 раз, при этом 90% запросов прошли мимо кэша CDN и положили серверы. В логах видны URL вида /catalog?fbclid=IwAR... В чём причина?',
        options: [
          'Рекламный трафик не поддерживается Anycast BGP',
          'Браузеры отключили HTTP/2 из-за редиректа',
          'Уникальные маркетинговые query-параметры входили в ключ кэша CDN, превращая каждый переход в cache miss',
          'Истёк срок действия TLS-сертификата на Origin Shield'
        ],
        answer: 2,
        explanation: 'По умолчанию полная строка запроса (query string) входит в Cache Key. Уникальные метки вроде fbclid или utm_* нужно исключать из Cache Key и оставлять белый список параметров.'
      },
      {
        q: '6. Вы закрыли сайт за CDN с WAF, но DDoS-атака всё равно положила ваши бэкенд-серверы, хотя на дашборде CDN трафик остался нормальным. Что произошло?',
        options: [
          'CDN пропустил трафик из-за слишком короткого TTL',
          'Включился режим Push CDN',
          'Сработал stale-if-error',
          'Атакующий узнал реальный IP вашего origin и ударил напрямую по нему в обход CDN'
        ],
        answer: 3,
        explanation: 'Если origin открыт всему интернету, злоумышленник найдёт его IP по старым DNS-записям или сертификатам. Origin должен принимать трафик только от IP-сетей CDN и желательно с проверкой mTLS.'
      }
    ];

    const quizContainer = rootEl.querySelector('#cdnQuizContainer');
    const quizResetBtn = rootEl.querySelector('#cdnQuizResetBtn');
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
    const notesBtn = rootEl.querySelector('#cdnPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
