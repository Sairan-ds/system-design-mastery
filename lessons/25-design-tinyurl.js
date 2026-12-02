window.SD_LESSONS['25-design-tinyurl'] = {
  lead: 'Сервис коротких ссылок кажется тривиальным CRUD на две колонки, пока нагрузка не вырастет до 200 000 редиректов в секунду с вирусными ссылками, аналитикой кликов и защитой от фишинга.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы задачи и расчёт масштаба</h2>
      <p>На собеседовании «спроектируйте TinyURL» часто проваливают из-за излишней простоты ответа. Кандидат рисует таблицу <code>(short_code, long_url)</code>, добавляет Redis и замолкает через десять минут. На уровне Staff задача проверяет другое: умеете ли вы выбирать длину ключа из математики, различать HTTP 301 и 302 по последствиям для аналитики и отзыва ссылок, изолировать критический путь редиректа от аналитики и защищать сервис от скраперов и фишинга.</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Создание короткой ссылки:</strong> на вход приходит длинный URL (до 2 048 байт), опциональный кастомный алиас и срок жизни (TTL). Сервис возвращает короткую ссылку вида <code>https://sho.rt/aB9x2K7</code>.</li>
        <li><strong>Редирект:</strong> при переходе по короткому коду браузер перенаправляется на исходный URL.</li>
        <li><strong>Базовая аналитика:</strong> подсчёт переходов, география (страна), реферер и тип устройства для владельца ссылки.</li>
        <li><strong>Управление жизненным циклом:</strong> истечение ссылок по TTL и экстренная блокировка фишинговых или вредоносных URL.</li>
      </ul>

      <h3>Что осознанно выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Сложная система биллинга, командных прав и A/B-роутинга по таргетингу.</li>
        <li>Редактирование целевого URL для уже выданной бесплатной ссылки (если оно нужно для бизнес-тарифов, это меняет выбор кода редиректа и кэширования на CDN).</li>
      </ul>

      <h3>Нефункциональные цели и оценка нагрузки</h3>
      <p>Зафиксируем масштаб публичного сервиса уровня Bitly: 100 млн новых ссылок в месяц, соотношение чтений к записям 100:1, хранение ссылок минимум 5 лет, целевая задержка редиректа <code>p99 &lt; 30 мс</code> на сервере и доступность пути редиректа 99,99% (Tier-0).</p>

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
              <td><strong>Write QPS (средний / пик ×5)</strong></td>
              <td class="mono">10<sup>8</sup> / 2.6×10<sup>6</sup> с ≈ 40 RPS · пик ~200 RPS</td>
              <td>Запись крошечная: с точки зрения пропускной способности её вытянет даже один мощный узел БД, но нужна отказоустойчивость и защита от коллизий.</td>
            </tr>
            <tr>
              <td><strong>Read QPS (средний / пик ×5)</strong></td>
              <td class="mono">40 × 100 = 4 000 RPS · пик ~20 000–200 000 RPS (вирусные пики)</td>
              <td>Чтение доминирует на два порядка. Без многоуровневого кэша (CDN/Edge + Redis) база ляжет на первом же вирусном посте.</td>
            </tr>
            <tr>
              <td><strong>Число записей за 5 лет</strong></td>
              <td class="mono">10<sup>8</sup> × 12 × 5 = 6 × 10<sup>9</sup> (6 млрд ссылок)</td>
              <td>Определяет минимальную длину ключа и выбор пространства кодов (Base62).</td>
            </tr>
            <tr>
              <td><strong>Объём хранилища (5 лет, RF=3)</strong></td>
              <td class="mono">6×10<sup>9</sup> × ~500 байт ≈ 3 ТБ raw · с индексами и RF=3 ≈ 12 ТБ</td>
              <td>3 ТБ сырых данных уже тесно на одном диске PostgreSQL с индексами: закладываем партиционирование или шардированный KV/SQL.</td>
            </tr>
            <tr>
              <td><strong>Горячий кэш (правило 80/20)</strong></td>
              <td class="mono">20% суточных чтений ≈ 60–80 млн уник. ключей × 500 Б ≈ 35–40 ГБ</td>
              <td>Рабочий набор целиком помещается в 2–3 узла Redis с репликами (по 64 ГБ RAM).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Почему 7 символов в Base62, а не 6 и не 8</div>
        <p>Алфавит Base62 (<code>0-9</code>, <code>a-z</code>, <code>A-Z</code>) при длине 6 даёт <code>62^6 ≈ 56.8 млрд</code> комбинаций. На бумаге этого хватает на 6 млрд ссылок, но при заполнении даже 10% пространства случайной генерацией растёт число коллизий, а злоумышленник, перебирая случайные 6-символьные коды, находит живую ссылку каждые 10 попыток. Длина 7 даёт <code>62^7 ≈ 3.52 трлн</code> комбинаций: при 6 млрд ссылок плотность заполнения ниже 0,2%, коллизии почти исчезают, а перебор бессмыслен.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">Контракты API и схема данных</h2>
      <p>API состоит из двух асимметричных контуров: лёгкой записи с валидацией и сверхбыстрого чтения с минимальным числом заголовков. Разделение на два сервиса (или два пула воркеров) гарантирует, что спам-атака на создание ссылок не займёт потоки редиректа.</p>

      <pre><code>// 1. Создание короткой ссылки (Rate Limited, Idempotent при передаче ключа)
POST /v1/urls
Headers: Authorization: Bearer &lt;token&gt;, Idempotency-Key: &lt;uuid&gt;
Body: {
  "long_url": "https://example.com/docs/distributed-systems?utm_source=digest",
  "custom_alias": "sd-2026",   // опционально, 4–32 символа
  "expires_at": "2027-01-01T00:00:00Z"
}
Response 201 Created:
{ "short_code": "aB9x2K7", "short_url": "https://sho.rt/aB9x2K7", "expires_at": "..." }

// 2. Редирект (Tier-0, без авторизации)
GET /{short_code}
Response 302 Found (или 301 Moved Permanently):
Location: https://example.com/docs/distributed-systems?utm_source=digest
Cache-Control: private, max-age=60</code></pre>

      <h3>Схема хранения</h3>
      <p>Связей между записями нет, сложные <code>JOIN</code> не требуются. Единственный горячий запрос — точечный поиск по <code>short_code</code>. Подойдут либо шардированный PostgreSQL/MySQL (если важны транзакции при проверке квот и кастомных алиасов), либо Wide-Column / KV-хранилище (DynamoDB, Cassandra, ScyllaDB) с партиционированием по <code>short_code</code>.</p>

      <pre><code>CREATE TABLE short_urls (
  short_code   VARCHAR(32) PRIMARY KEY,   -- ключ шардирования
  long_url     TEXT NOT NULL,
  user_id      BIGINT,                    -- NULL для анонимных ссылок
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ,               -- NULL = бессрочно
  status       SMALLINT NOT NULL DEFAULT 0 -- 0=active, 1=blocked_abuse, 2=deleted
);

-- Для личного кабинета пользователя (отдельная таблица или GSI, шардированная по user_id)
CREATE TABLE user_urls (
  user_id      BIGINT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL,
  short_code   VARCHAR(32) NOT NULL,
  PRIMARY KEY (user_id, created_at DESC, short_code)
);</code></pre>

      <p>Обратите внимание на дедупликацию: стоит ли возвращать один и тот же <code>short_code</code>, если два разных пользователя сократили один URL? В продакшене обычно <strong>нет</strong>. Общая короткая ссылка смешивает аналитику разных владельцев, ломает независимый TTL и создаёт дыру приватности (можно проверить, сокращал ли кто-то секретный URL). Дедупликация уместна только внутри одного <code>user_id</code> при явном запросе.</p>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура и песочница Base62 / 301 vs 302</h2>
      <p>Разделим путь записи и путь чтения. На чтении редирект не должен ждать ни записи в базу аналитики, ни проверок антифрода: клиент получает <code>Location</code> за единицы миллисекунд, а событие клика уходит в буфер асинхронно. Нажмите на любой узел схемы, чтобы увидеть его задержку и сценарий отказа.</p>

      <div class="widget-card" id="tinyurlDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура TinyURL: разделение Write, Read и Analytics</div>
            <div class="widget-subtitle">Кликните по компоненту для разбора задержки, отказов и защиты</div>
          </div>
          <span class="badge badge-emerald">SLO Redirect: p99 &lt; 30 мс</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 310" role="img" aria-label="Схема архитектуры сервиса коротких ссылок">
              <defs>
                <marker id="arrow-25" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="108" y1="86" x2="146" y2="86" marker-end="url(#arrow-25)" />
                <line class="svg-arrow" x1="254" y1="86" x2="294" y2="86" marker-end="url(#arrow-25)" />
                <!-- Gateway to Redirect & Write -->
                <path class="svg-arrow" d="M 398 72 L 424 72 L 424 54 L 456 54" marker-end="url(#arrow-25)" />
                <path class="svg-arrow" d="M 398 102 L 424 102 L 424 164 L 456 164" marker-end="url(#arrow-25)" />
                <!-- Redirect to Redis / DB / Kafka -->
                <line class="svg-arrow" x1="576" y1="42" x2="626" y2="42" marker-end="url(#arrow-25)" />
                <path class="svg-arrow" d="M 576 68 L 604 68 L 604 134 L 626 134" marker-end="url(#arrow-25)" />
                <path class="svg-arrow" d="M 516 86 L 516 112 L 346 112 L 346 226" marker-end="url(#arrow-25)" stroke-dasharray="4 4" />
                <!-- Write to KGS / DB -->
                <line class="svg-arrow" x1="576" y1="154" x2="626" y2="154" marker-end="url(#arrow-25)" />
                <path class="svg-arrow" d="M 516 196 L 516 232" marker-end="url(#arrow-25)" />
                <!-- Kafka to ClickHouse -->
                <line class="svg-arrow" x1="406" y1="262" x2="626" y2="262" marker-end="url(#arrow-25)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="54" width="98" height="64" rx="10" />
                <text class="node-label" x="59" y="81" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="59" y="99" text-anchor="middle">Browser / App</text>
              </g>

              <g class="svg-node" data-node="edge" tabindex="0">
                <rect x="148" y="54" width="106" height="64" rx="10" />
                <text class="node-label" x="201" y="81" text-anchor="middle">CDN / Edge</text>
                <text class="node-sub" x="201" y="99" text-anchor="middle">Anycast + Cache</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="296" y="54" width="102" height="64" rx="10" />
                <text class="node-label" x="347" y="81" text-anchor="middle">API Gateway</text>
                <text class="node-sub" x="347" y="99" text-anchor="middle">Limits / WAF</text>
              </g>

              <g class="svg-node" data-node="redirect" tabindex="0">
                <rect x="458" y="22" width="118" height="64" rx="10" />
                <text class="node-label" x="517" y="49" text-anchor="middle">Redirect Svc</text>
                <text class="node-sub" x="517" y="67" text-anchor="middle">Tier-0 · Read</text>
              </g>

              <g class="svg-node" data-node="shorten" tabindex="0">
                <rect x="458" y="132" width="118" height="64" rx="10" />
                <text class="node-label" x="517" y="159" text-anchor="middle">Shorten Svc</text>
                <text class="node-sub" x="517" y="177" text-anchor="middle">Write + Safety</text>
              </g>

              <g class="svg-node" data-node="redis" tabindex="0">
                <rect x="628" y="16" width="196" height="64" rx="10" />
                <text class="node-label" x="726" y="43" text-anchor="middle">Redis + Local L1 Cache</text>
                <text class="node-sub" x="726" y="61" text-anchor="middle">95%+ hit · 0.5–2 мс</text>
              </g>

              <g class="svg-node" data-node="db" tabindex="0">
                <rect x="628" y="114" width="196" height="64" rx="10" />
                <text class="node-label" x="726" y="141" text-anchor="middle">Sharded KV / PostgreSQL</text>
                <text class="node-sub" x="726" y="159" text-anchor="middle">short_code → long_url</text>
              </g>

              <g class="svg-node" data-node="kgs" tabindex="0">
                <rect x="458" y="234" width="118" height="62" rx="10" />
                <text class="node-label" x="517" y="260" text-anchor="middle">KGS / Range</text>
                <text class="node-sub" x="517" y="278" text-anchor="middle">Пул ключей</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="286" y="228" width="120" height="66" rx="10" />
                <text class="node-label" x="346" y="256" text-anchor="middle">Kafka Clicks</text>
                <text class="node-sub" x="346" y="274" text-anchor="middle">Async fire&amp;forget</text>
              </g>

              <g class="svg-node" data-node="olap" tabindex="0">
                <rect x="628" y="228" width="196" height="66" rx="10" />
                <text class="node-label" x="726" y="256" text-anchor="middle">ClickHouse / OLAP</text>
                <text class="node-sub" x="726" y="274" text-anchor="middle">Агрегаты кликов</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="tinyurlInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="tinyurlCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Песочница: пространство Base62 и компромисс HTTP 301 vs 302</div>
            <div class="widget-subtitle">Подвигайте параметры генерации и режим редиректа — посмотрите нагрузку на origin и запас ключей</div>
          </div>
          <span class="badge badge-accent">Калькулятор TinyURL</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="tinyurlPresets">
            <button type="button" class="preset-btn" data-preset="startup">Стартап (10 Write QPS)</button>
            <button type="button" class="preset-btn" data-preset="bitly">Bitly Scale (100 Write QPS)</button>
            <button type="button" class="preset-btn" data-preset="viral">Вирусная кампания (500 Write QPS, 300:1)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tKeyLen">Длина короткого кода (символов)</label>
                <span class="calc-field-val" id="tKeyLenVal"></span>
              </div>
              <input type="range" id="tKeyLen" min="5" max="9" step="1" value="7" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tWriteQps">Скорость создания ссылок (Write QPS)</label>
                <span class="calc-field-val" id="tWriteQpsVal"></span>
              </div>
              <input type="range" id="tWriteQps" min="10" max="2000" step="10" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tReadRatio">Соотношение кликов к созданиям (Read : Write)</label>
                <span class="calc-field-val" id="tReadRatioVal"></span>
              </div>
              <input type="range" id="tReadRatio" min="10" max="500" step="10" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tRepeatPct">Доля повторных кликов тем же браузером (%)</label>
                <span class="calc-field-val" id="tRepeatPctVal"></span>
              </div>
              <input type="range" id="tRepeatPct" min="5" max="75" step="5" value="35" />
            </div>
          </div>

          <div class="tabs-bar" id="redirectModeBar" role="tablist">
            <button type="button" class="tab-btn active" data-mode="302">HTTP 302 (без кэша браузера)</button>
            <button type="button" class="tab-btn" data-mode="301">HTTP 301 (постоянный кэш браузера)</button>
            <button type="button" class="tab-btn" data-mode="302-ttl">HTTP 302 + Edge Cache (60 с)</button>
          </div>

          <div class="calc-metrics" id="tinyurlMetrics"></div>
          <div class="calc-verdict" id="tinyurlVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: генерация кодов, редиректы и аналитика</h2>

      <h3>1. Генерация короткого кода: хеширование против прегенерации и шифрования счётчика</h3>
      <p>У задачи три рабочих алгоритмических подхода, и у каждого своя цена в продакшене.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Подход</th>
              <th>Механика</th>
              <th>Плюсы</th>
              <th>Минусы и риски</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Обрезанный хеш (MD5/SHA-256 + Base62)</strong></td>
              <td>Берём первые 42 бита хеша от <code>long_url + salt</code> и кодируем в 7 символов Base62.</td>
              <td>Stateless, не нужен координатор генерации ключей.</td>
              <td>Возможны коллизии: перед каждой записью нужна проверка уникальности (или <code>INSERT ... ON CONFLICT</code> с ретраем), что даёт лишние походы в БД.</td>
            </tr>
            <tr>
              <td><strong>Key Generation Service (KGS) / Range Allocator</strong></td>
              <td>Сервис заранее генерирует батчи уникальных кодов (или диапазоны 64-битных чисел через etcd/DB) и выдаёт воркерам пачками по 10 000 штук в RAM.</td>
              <td>Нулевые коллизии, генерация ключа в памяти занимает наносекунды, база не тормозит.</td>
              <td>При падении воркера неиспользованный остаток пачки (до 10 000 кодов) теряется. При 3.5 трлн ключей эти потери несущественны.</td>
            </tr>
            <tr>
              <td><strong>Counter + Format-Preserving Permutation (Feistel / Hashids)</strong></td>
              <td>Монотонный счётчик из диапазона прогоняется через обратимую биекцию (например, 3-раундовая сеть Фейстеля на 42 битах) и кодируется в Base62.</td>
              <td>Гарантированная уникальность без хранения пула свободных ключей, плюс защита от последовательного перебора.</td>
              <td>Нужно беречь секретный ключ перестановки (ротация ломает биекцию, поэтому при смене ключа меняют префикс версии).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p>Чистый автоинкремент в Base62 (<code>0000001</code>, <code>0000002</code>, <code>0000003</code>) в публичном сервисе опасен по двум причинам. Во-первых, конкуренты в реальном времени видят объём вашего бизнеса, просто создавая по одной ссылке в час и вычитая ID. Во-вторых, боты выкачивают все приватные «неиндексируемые» ссылки подряд (IDOR/enumeration). Биективная перестановка поверх диапазонов счётчика или случайный пул KGS полностью закрывает обе проблемы без штрафа на коллизии.</p>

      <h3>2. HTTP 301 vs 302 (и почему 307/308 редко нужны)</h3>
      <ul>
        <li><strong>HTTP 301 Moved Permanently:</strong> браузер запоминает редирект бессрочно. Повторный клик того же пользователя вообще не доходит до ваших серверов. Нагрузка на origin падает на 20–40%, но вы <strong>теряете аналитику повторных кликов</strong>, не можете поменять целевой URL и не сможете быстро заблокировать ссылку, оказавшуюся фишингом, у тех, кто уже переходил по ней.</li>
        <li><strong>HTTP 302 Found (или 307):</strong> каждый переход идёт через ваш сервис. Аналитика точная, блокировка срабатывает мгновенно. Цена — выше нагрузка на Edge и origin.</li>
        <li><strong>Гибрид в продакшене:</strong> отдавать <code>302 Found</code>, но кэшировать ответ на Edge CDN (например, на 30–60 секунд) и собирать аналитику из логов CDN-edge (Cloudflare Logpush / Fastly Real-Time Logs) в Kafka. Origin получает менее 5% трафика, аналитика остаётся полной, а отзыв фишинговой ссылки распространяется по миру за минуту через CDN Purge.</li>
      </ul>

      <h3>3. Аналитика кликов без удара по критическому пути</h3>
      <p>Писать каждый переход синхронно в PostgreSQL (<code>UPDATE urls SET clicks = clicks + 1</code>) нельзя: одна ссылка из рассылки на миллион подписчиков мгновенно создаст очередь блокировок на одной строке и остановит редиректы. Правильный путь:</p>
      <ol>
        <li><code>Redirect Service</code> (или Edge Worker) формирует компактное событие <code>{short_code, ts, ip_hash, country, ua_family, referrer}</code> и кладёт его в локальный кольцевой буфер в памяти.</li>
        <li>Фоновый поток сбрасывает события батчами по 500–2 000 штук в Kafka (сжатие LZ4/Zstd). Если Kafka недоступна и буфер переполнен — новые события отбрасываются (load shedding), редирект продолжает работать.</li>
        <li>Потребитель (Flink или ClickHouse Kafka Engine) сворачивает события в минутные и дневные материализованные представления по <code>(short_code, bucket_ts, country)</code>.</li>
      </ol>

      <h3>4. Срок жизни (TTL), кастомные алиасы и антифрод</h3>
      <p><strong>TTL:</strong> удаление истёкших ссылок делают двухступенчатым. На чтении сервис проверяет <code>expires_at &lt; now()</code> и возвращает <code>410 Gone</code> (ленивая проверка, чтобы истёкшая ссылка никогда не сработала). Физическую очистку места выполняет фоновый джоб (или встроенный TTL в Cassandra/DynamoDB), удаляя записи батчами вне пиковых часов.</p>
      <p><strong>Кастомные алиасы:</strong> для них выделяют отдельный диапазон длины или префикс либо проверяют уникальность напрямую через <code>PRIMARY KEY (short_code)</code> в БД. Нельзя позволять KGS сгенерировать код, совпадающий с уже занятым алиасом: самый простой инвариант — автокоды имеют ровно 7 символов, а пользовательские алиасы либо минимум 8 символов, либо проверяются через единый уникальный ключ при вставке.</p>
      <p><strong>Защита от спама и фишинга:</strong> при создании URL проверяется по локальной копии Google Safe Browsing / PhishTank, фильтруются редиректы на сам домен сервиса (защита от бесконечных циклов редиректов) и действуют rate limits по IP, <code>user_id</code> и целевому домену. Отдельный фоновый краулер перепроверяет популярные ссылки: мошенники часто сначала подставляют чистую страницу, а через час меняют её на фишинговую.</p>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Отказы, деградация и 5 продакшен-ловушек</h2>
      <p>Сервис коротких ссылок критичен на чтение: если <code>sho.rt</code> недоступен, ломаются ссылки в SMS-уведомлениях банков, письмах и рекламных кампаниях по всему миру. Проверим, как система переживает аварии:</p>
      <ul>
        <li><strong>Падение Kafka / ClickHouse:</strong> редиректы не замечают проблемы — события кликов сбрасываются при переполнении локального буфера.</li>
        <li><strong>Падение кластера Redis:</strong> включается защита базы от шторма (singleflight на один и тот же <code>short_code</code> внутри каждого инстанса Redirect Service) + короткий in-process LRU-кэш (на 50 000 самых горячих ссылок, ~25 МБ RAM на под). Этот крошечный L1-кэш гасит 60–80% вирусного трафика даже при полном отказе Redis.</li>
        <li><strong>Отказ региона:</strong> хранилище реплицируется асинхронно в соседний регион (active-active на чтение). При падении записи можно кратковременно вернуть <code>503</code> на <code>POST /v1/urls</code> (Tier-1), сохранив 100% доступности <code>GET /{code}</code> (Tier-0).</li>
      </ul>

      <div class="accordion-list" id="tinyurlTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Горячий ключ (Hot Key) на вирусной ссылке кладёт один шард Redis</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> ссылка из трансляции Супербоула собирает 250 000 переходов в секунду. По хешу ключа все запросы летят в один-единственный шард Redis, упираются в его один поток исполнения (потолок ~100–150k RPS) и вешают соседей по шарду.</p>
            <p><strong>Защита:</strong> двухуровневое кэширование. Edge CDN поглощает основную волну, а внутри каждого инстанса <code>Redirect Service</code> работает локальный in-memory LRU/TinyLFU кэш с TTL 15–30 секунд. Один популярный ключ перестаёт вообще доходить до Redis.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Атака на несуществующие ключи (Cache Penetration)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> бот перебирает миллионы случайных 7-символьных кодов. Ни одного из них нет в Redis — каждый запрос пробивает кэш и бьёт в основную БД.</p>
            <p><strong>Защита:</strong> перед походом в БД проверять формат кода (строгая валидация длины и алфавита), использовать Bloom Filter / Cuckoo Filter существующих ключей (для 6 млрд ключей при 1% ложных срабатываний нужно ~7 ГБ RAM, шардированных по префиксу) и кэшировать отрицательный ответ <code>404</code> на короткий TTL (30–60 с) плюс rate limiting по IP.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Вечная» блокировка через HTTP 301 на фишинговой ссылке</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> сервис отдавал <code>301 Moved Permanently</code> без заголовка ограничения кэша. Через час модерация заблокировала вредоносную ссылку, но браузеры пользователей, уже открывавших её, продолжают переходить напрямую на фишинг неделями.</p>
            <p><strong>Защита:</strong> использовать <code>302 Found</code> по умолчанию. Если SEO требует <code>301</code> для корпоративных доменов, обязательно задавать <code>Cache-Control: public, max-age=300</code>, чтобы кэш браузера имел верхнюю границу жизни.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Незашифрованный счётчик и утечка приватных ссылок</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> пользователи часто сокращают ссылки на расшаренные Google Docs или внутренние отчёты. Последовательные коды позволяют за ночь выгрузить базу всех новых документов через простой скрипт.</p>
            <p><strong>Защита:</strong> непредсказуемая перестановка (Feistel/encrypted counter) или криптостойкий случайный пул KGS и длина не ниже 7 символов (плотность &lt; 0,2%).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Иллюзия дедупликации через MD5 без проверки коллизий</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> сервис берёт первые 7 символов Base62 от MD5 без транзакционной проверки и молча перезаписывает чужую ссылку при совпадении префикса (парадокс дней рождения даёт первую коллизию уже на ~1,8 млн записей для 42 бит!). В результате ссылка из старой рассылки начинает вести на чужой сайт.</p>
            <p><strong>Защита:</strong> либо отказаться от обрезанного хеша в пользу KGS/диапазонов, либо делать атомарную вставку с проверкой <code>IF NOT EXISTS</code> (LWT / UNIQUE constraint) и добавлять соль при конфликте.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="tinyurlLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как меняется ответ на задачу TinyURL по грейдам</div>
            <div class="widget-subtitle">Переключайте уровни, чтобы увидеть ожидания интервьюера</div>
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
            <p><strong>Решение:</strong> таблица в PostgreSQL с <code>SERIAL id</code>, перевод <code>id</code> в Base62, кэш Redis перед базой, возврат HTTP 301. Счётчик кликов обновляется через <code>UPDATE urls SET clicks = clicks + 1</code>.</p>
            <p><strong>Пробелы:</strong> последовательные ID легко перебирать; 301 ломает подсчёт кликов; синхронный <code>UPDATE</code> положит базу на вирусной ссылке; не рассмотрен объём за 5 лет и очистка по TTL.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> рабочий прототип, но на реальной нагрузке развалится и по производительности, и по безопасности.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> раздельные сервисы записи и редиректа; оценка 62^7 и 3 ТБ данных; выбор KGS (или диапазонов ID) для генерации без коллизий; Redis для 80/20 горячих ссылок; HTTP 302 для точной аналитики; асинхронный сброс событий кликов в Kafka и ClickHouse.</p>
            <p><strong>Сильные стороны:</strong> чёткое разделение горячего пути и аналитики, обоснованная длина ключа, понимание 301 против 302 и ленивой проверки TTL.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. До Staff не хватает защиты от hot keys, cache penetration, перебора и антифрода.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Многоуровневая защита горячего пути:</strong> CDN Edge кэширует 302 на 60 секунд и шлёт логи кликов напрямую в аналитику; внутри подов <code>Redirect Service</code> стоит локальный L1-кэш (гасит hot key до Redis) и <code>singleflight</code> (гасит cache stampede при холодном старте).</p>
            <p><strong>2. Математика безопасности:</strong> вместо открытого автоинкремента — Feistel-перестановка над 42-битным счётчиком (нулевые коллизии, нет хранения пула KGS, нет перебора). Bloom Filter и кэширование 404 закрывают cache penetration.</p>
            <p><strong>3. Безопасность и эксплуатация:</strong> защита от циклов редиректа, асинхронная перепроверка популярных URL на фишинг, мгновенный глобальный бан через purge CDN + pub/sub инвалидацию L1-кэша, разделение Tier-0 (редирект) и Tier-1 (создание) при деградации.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff+. Инженер видит скрытые атаки, хвостовые отказы и управляет стоимостью трафика на Edge.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по TinyURL</h2>
      <div class="widget-card" id="tinyurlQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: сервис коротких ссылок</div>
            <div class="widget-subtitle">6 практических развилок с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="tinyurlQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="tinyurlQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и спроектируйте расширение TinyURL для корпоративных клиентов (Custom Branded Domains, например <code>go.acme.io/promo</code>):</p>
      <ol>
        <li>Как изменится первичный ключ в БД и кэше, чтобы два клиента могли независимо создать алиас <code>/promo</code> на своих доменах?</li>
        <li>Как автоматизировать выпуск и продление TLS-сертификатов для 50 000 клиентских доменов на Edge без ручных операций?</li>
        <li>Как изолировать шумного клиента, если на его домен пошла DDoS-атака на 500 000 RPS?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Grokking Modern System Design Interview</strong> — глава «Design TinyURL» (базовая постановка и KGS).</li>
        <li><strong>RFC 9110 (HTTP Semantics), секция 15.4</strong> — точные правила кэширования для 301, 302, 307 и 308.</li>
        <li><strong>Cloudflare Engineering Blog — «SSL for SaaS»</strong> — как устроен TLS на Edge для сотен тысяч кастомных доменов.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive SVG Architecture Inspector */
    const nodes = {
      client: {
        title: 'Клиент (Браузер / Мобильное приложение)',
        latency: 'RTT сети 20–100 мс',
        role: 'Переходит по короткому URL или вызывает API создания ссылки. При HTTP 301 кэширует редирект локально.',
        failure: 'При 301 браузер не узнает об отзыве фишинговой ссылки или изменении целевого адреса.',
        mitigation: 'Использовать 302 (или 301 с ограниченным max-age) и корректно обрабатывать 410 Gone для истёкших ссылок.'
      },
      edge: {
        title: 'CDN / Edge PoP (Cloudflare / Fastly)',
        latency: 'p50: 8–20 мс до ближайшего узла',
        role: 'Терминирует TLS близко к пользователю, кэширует горячие 302-редиректы на 30–60 с и снимает 90%+ трафика с origin.',
        failure: 'Устаревшая ссылка остаётся доступной до истечения Edge TTL; при массовом промахе возможен всплеск на origin.',
        mitigation: 'Request collapsing (Origin Shield) против шторма промахов и мгновенный CDN Purge при бане фишинга.'
      },
      gateway: {
        title: 'API Gateway / WAF',
        latency: 'p50: 2–4 мс',
        role: 'Разделяет трафик записи и чтения, применяет rate limiting по IP/токену и отсекает невалидные коды по regex до похода в сервисы.',
        failure: 'Спам-бот генерирует 50 000 новых ссылок в секунду и забивает общий пул соединений шлюза.',
        mitigation: 'Отдельные квоты и пулы соединений (bulkhead) для POST /v1/urls и GET /{code}.'
      },
      redirect: {
        title: 'Redirect Service (Tier-0 Read Path)',
        latency: 'p50: 1–3 мс · p99: < 15 мс',
        role: 'Читает short_code из локального L1-кэша, затем из Redis, затем из БД; проверяет TTL/статус и шлёт событие клика в буфер.',
        failure: 'Синхронная запись аналитики или отсутствие singleflight при промахе кэша обрушивает базу.',
        mitigation: 'In-process LRU на 50k горячих ключей, singleflight на чтении из БД и неблокирующая отправка кликов с drop при переполнении.'
      },
      shorten: {
        title: 'Shorten Service (Write Path)',
        latency: 'p50: 15–35 мс · p99: < 120 мс',
        role: 'Валидирует URL, проверяет антифишинг и циклы редиректов, берёт уникальный код из локального батча KGS и пишет запись в БД.',
        failure: 'Сбой внешнего антифишингового API тормозит создание всех ссылок.',
        mitigation: 'Локальная реплика базы Safe Browsing (обновляется каждые 15 мин) + фоновая перепроверка популярных ссылок.'
      },
      redis: {
        title: 'Redis Cluster + L1 Cache',
        latency: 'p50: 0.5–1.5 мс · p99: < 5 мс',
        role: 'Держит рабочий набор (35–50 ГБ) популярных ссылок и отрицательный кэш для частых 404.',
        failure: 'Один вирусный ключ перегружает единственный шард Redis; полная перезагрузка кэша создаёт лавину в БД.',
        mitigation: 'L1-кэш на узлах Redirect Service, случайный jitter для TTL и реплики чтения для горячих шардов.'
      },
      db: {
        title: 'Sharded KV / PostgreSQL',
        latency: 'p50: 3–8 мс · p99: < 30 мс',
        role: 'Авторитетное хранилище short_code → long_url, метаданных TTL и статуса блокировки (RF=3, ~12 ТБ за 5 лет).',
        failure: 'Cache penetration от скраперов создаёт десятки тысяч бесполезных точечных чтений с диска.',
        mitigation: 'Bloom Filter перед БД, партиционирование по short_code и строгие statement_timeout.'
      },
      kgs: {
        title: 'Key Generation Service / Range Allocator',
        latency: 'Амортизировано ~0 мс (батч в RAM)',
        role: 'Выдаёт инстансам Shorten Service непересекающиеся диапазоны ID (или готовые коды) через etcd/БД пачками по 10 000.',
        failure: 'Отказ KGS останавливает выдачу новых батчей при исчерпании локального буфера.',
        mitigation: 'Двойной буфер в Shorten Service: предзагрузка следующего батча при расходе 50% текущего + репликация KGS через Raft/DB.'
      },
      kafka: {
        title: 'Kafka (шина событий кликов)',
        latency: 'Асинхронно, батчи раз в 100–500 мс',
        role: 'Буферизует поток кликов между Redirect/Edge и аналитическим хранилищем.',
        failure: 'Пик вирусного трафика переполняет одну партицию, если партиционировать строго по short_code.',
        mitigation: 'Партиционирование по (short_code + random_salt) или round-robin, так как агрегация идёт дальше в ClickHouse.'
      },
      olap: {
        title: 'ClickHouse / Аналитический контур',
        latency: 'Задержка появления в отчёте: 5–60 с',
        role: 'Сворачивает миллионы кликов в минутные и дневные агрегаты по стране, устройству и рефереру.',
        failure: 'Сырые события за 5 лет раздувают диск до сотен терабайт.',
        mitigation: 'Хранить сырые события 14–30 дней (TTL), а в долгую оставлять только предагрегированные таблицы.'
      }
    };

    const inspectorEl = rootEl.querySelector('#tinyurlInspector');
    const svgNodes = rootEl.querySelectorAll('#tinyurlDiagramWidget .svg-node');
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

    /* 2. Base62 & 301/302 Calculator */
    const keyLenEl = rootEl.querySelector('#tKeyLen');
    const writeQpsEl = rootEl.querySelector('#tWriteQps');
    const readRatioEl = rootEl.querySelector('#tReadRatio');
    const repeatPctEl = rootEl.querySelector('#tRepeatPct');
    const metricsEl = rootEl.querySelector('#tinyurlMetrics');
    const verdictEl = rootEl.querySelector('#tinyurlVerdict');
    const modeBtns = rootEl.querySelectorAll('#redirectModeBar .tab-btn');
    let redirectMode = '302';

    function fmtBig(n) {
      if (n >= 1e12) return (n / 1e12).toFixed(2) + ' трлн';
      if (n >= 1e9) return (n / 1e9).toFixed(2) + ' млрд';
      if (n >= 1e6) return (n / 1e6).toFixed(1) + ' млн';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
      return Math.round(n).toString();
    }

    function recalcTinyurl() {
      if (!keyLenEl || !metricsEl) return;
      const len = Number(keyLenEl.value);
      const writeQps = Number(writeQpsEl.value);
      const readRatio = Number(readRatioEl.value);
      const repeatPct = Number(repeatPctEl.value);

      rootEl.querySelector('#tKeyLenVal').textContent = `${len} симв. (62^${len})`;
      rootEl.querySelector('#tWriteQpsVal').textContent = `${writeQps} RPS`;
      rootEl.querySelector('#tReadRatioVal').textContent = `${readRatio} : 1`;
      rootEl.querySelector('#tRepeatPctVal').textContent = `${repeatPct}%`;

      const keyspace = Math.pow(62, len);
      const links5y = writeQps * 86400 * 365 * 5;
      const yearsToExhaust = keyspace / (writeQps * 86400 * 365);
      const fill5yPct = Math.min(100, (links5y / keyspace) * 100);
      const totalReadQps = writeQps * readRatio;

      let originQps = totalReadQps;
      let analyticsAccuracy = '100% (каждый клик)';
      let revokeTime = 'Мгновенно (~1 с)';
      if (redirectMode === '301') {
        originQps = totalReadQps * (1 - repeatPct / 100);
        analyticsAccuracy = `${100 - repeatPct}% (повторные клики потеряны)`;
        revokeTime = 'Неконтролируемо (кэш браузера)';
      } else if (redirectMode === '302-ttl') {
        originQps = totalReadQps * 0.08;
        analyticsAccuracy = '100% (из Edge-логов CDN)';
        revokeTime = 'До 60 с (или CDN Purge за ~5 с)';
      }

      const rawStorageTB = (links5y * 500) / (1024 ** 4);
      const yearsDisplay = yearsToExhaust > 10000 ? '> 10 000 лет' : yearsToExhaust >= 1 ? `${yearsToExhaust.toFixed(1)} лет` : `${(yearsToExhaust * 12).toFixed(1)} мес`;

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Ёмкость пространства 62<sup>${len}</sup></div>
          <div class="metric-value">${fmtBig(keyspace)}</div>
          <div class="metric-hint">заполнение за 5 лет: ${fill5yPct < 0.01 ? '< 0.01%' : fill5yPct.toFixed(2) + '%'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Запас до исчерпания</div>
          <div class="metric-value">${yearsDisplay}</div>
          <div class="metric-hint">при ${fmtBig(links5y)} ссылок за 5 лет</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Нагрузка на Origin (средн.)</div>
          <div class="metric-value">${fmtBig(originQps)} RPS</div>
          <div class="metric-hint">из ${fmtBig(totalReadQps)} общих кликов/с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Точность аналитики кликов</div>
          <div class="metric-value" style="font-size: 14px;">${analyticsAccuracy}</div>
          <div class="metric-hint">режим ${redirectMode.toUpperCase()}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Скорость отзыва фишинга</div>
          <div class="metric-value" style="font-size: 14px;">${revokeTime}</div>
          <div class="metric-hint">время до блокировки у всех</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Сырые данные за 5 лет</div>
          <div class="metric-value">${rawStorageTB >= 1 ? rawStorageTB.toFixed(2) + ' ТБ' : Math.round(rawStorageTB * 1024) + ' ГБ'}</div>
          <div class="metric-hint">с RF=3 и индексами ≈ ${(rawStorageTB * 3.8).toFixed(1)} ТБ</div>
        </div>
      `;

      const notes = [];
      if (len <= 5) {
        notes.push('Длина 5 символов (916 млн) слишком мала: пространство быстро заполнится, а скраперы смогут перебирать живые ссылки.');
      } else if (len === 6 && fill5yPct > 10) {
        notes.push('При длине 6 заполнение превышает 10% за 5 лет — плотность ключей становится рискованной для перебора. Переходите на 7 символов.');
      } else {
        notes.push(`Длина ${len} символов держит плотность заполнения низкой: коллизии редки, перебор неэффективен.`);
      }

      if (redirectMode === '301') {
        notes.push(`HTTP 301 снял ${repeatPct}% трафика с серверов, но вы потеряли ${repeatPct}% аналитики и возможность экстренно отозвать вредоносную ссылку.`);
      } else if (redirectMode === '302-ttl') {
        notes.push('Гибрид 302 + короткий кэш на CDN режет трафик на origin на ~92%, сохраняя полную статистику из Edge-логов и быстрый отзыв.');
      } else if (originQps > 50000) {
        notes.push('Чистый 302 без Edge-кэша гонит огромный поток в origin: добавьте кэширование на CDN и L1-кэш внутри подов.');
      }
      verdictEl.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    [keyLenEl, writeQpsEl, readRatioEl, repeatPctEl].forEach((el) => {
      if (el) el.addEventListener('input', recalcTinyurl);
    });
    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        redirectMode = btn.dataset.mode;
        modeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        recalcTinyurl();
      });
    });
    const tinyPresets = {
      startup: { len: 6, w: 10, r: 50, rep: 25 },
      bitly: { len: 7, w: 100, r: 100, rep: 35 },
      viral: { len: 7, w: 500, r: 300, rep: 45 }
    };
    rootEl.querySelectorAll('#tinyurlPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = tinyPresets[btn.dataset.preset];
        if (!p) return;
        keyLenEl.value = p.len;
        writeQpsEl.value = p.w;
        readRatioEl.value = p.r;
        repeatPctEl.value = p.rep;
        recalcTinyurl();
      });
    });
    recalcTinyurl();

    /* 3. Accordion */
    rootEl.querySelectorAll('#tinyurlTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#tinyurlLevelsWidget');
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
        q: '1. Вы используете 7-символьный Base62. Зачем прогонять монотонный ID из диапазона через сеть Фейстеля (или брать случайные ключи из KGS), а не просто кодировать автоинкремент 1, 2, 3...?',
        options: [
          'Чтобы сократить длину строки с 7 до 5 символов',
          'Потому что PostgreSQL не поддерживает BIGINT',
          'Чтобы скрыть объём трафика сервиса и не дать ботам последовательно выкачать приватные короткие ссылки',
          'Чтобы ускорить сжатие в Redis'
        ],
        answer: 2,
        explanation: 'Последовательные коды позволяют за пару запросов оценить число создаваемых ссылок в день и тривиально перебрать чужие неиндексируемые документы (Google Docs, отчёты).'
      },
      {
        q: '2. Продукт требует считать точное число кликов по каждой ссылке и уметь за минуту блокировать фишинговые URL. Какой код ответа выбрать?',
        options: [
          'HTTP 302 Found (при высокой нагрузке — с кэшированием на CDN на 30–60 с и сбором аналитики из Edge-логов)',
          'HTTP 301 без Cache-Control — быстрее для клиента',
          'HTTP 200 OK с JavaScript window.location',
          'HTTP 308 Permanent Redirect'
        ],
        answer: 0,
        explanation: '301 и 308 кэшируются браузером надолго: повторные переходы минуют сервер, статистика теряется, а заблокировать вредоносную ссылку у уже заходивших пользователей невозможно.'
      },
      {
        q: '3. Ссылка из пуш-уведомления крупного СМИ получила 200 000 RPS. Все редиректы идут через Redis Cluster, но один шард Redis вышел на 100% CPU и начал отбивать запросы по таймауту. Как погасить проблему?',
        options: [
          'Увеличить число шардов Redis с 16 до 64',
          'Переключиться с Base62 на Base64',
          'Увеличить TTL ключа в Redis до 30 дней',
          'Добавить короткий локальный in-memory L1-кэш (LRU/TinyLFU на 15–30 с) в каждом поде Redirect Service и кэшировать редирект на Edge CDN'
        ],
        answer: 3,
        explanation: 'Добавление шардов не спасёт: один горячий ключ всё равно лежит на одном шарде. L1-кэш в памяти подов приложения и Edge CDN размазывают чтение по сотням узлов.'
      },
      {
        q: '4. Злоумышленник шлёт 50 000 RPS со случайными несуществующими 7-символьными кодами. Redis отвечает MISS, и нагрузка бьёт прямо в основную базу. Что защитит БД лучше всего?',
        options: [
          'Увеличить объём RAM в Redis в 4 раза',
          'Bloom Filter существующих ключей + кэширование 404 на короткий TTL + rate limiting по IP на Edge',
          'Отключить кэш на время атаки',
          'Перевести базу на синхронную репликацию'
        ],
        answer: 1,
        explanation: 'Это классический Cache Penetration. Bloom Filter отсекает 99% несуществующих кодов в памяти без похода в БД, а короткий negative cache и rate limit на Edge гасят повторные переборы.'
      },
      {
        q: '5. Кластер Kafka для аналитики кликов встал на 15 минут из-за аварии диска. Как должен повести себя Redirect Service?',
        options: [
          'Продолжать отдавать редиректы в штатном режиме, а при заполнении ограниченного локального буфера отбрасывать новые события аналитики',
          'Возвращать HTTP 503, чтобы не потерять статистику кликов',
          'Копить события в неограниченной очереди в памяти до OOM',
          'Временно переключиться на синхронный INSERT в основную таблицу short_urls'
        ],
        answer: 0,
        explanation: 'Редирект — Tier-0, аналитика — Tier-2. Ограниченный буфер и load shedding защищают память подов и сохраняют доступность переходов.'
      },
      {
        q: '6. Инстанс Shorten Service получил из KGS диапазон на 10 000 ID, использовал 1 200 и внезапно упал по OOM. Что делать с оставшимися 8 800 ID?',
        options: [
          'Восстанавливать их через распределённую транзакцию 2PC',
          'Остановить сервис до ручной сверки базы',
          'Ничего: просто списать в потери и выдать новому поду свежий диапазон',
          'Сканировать таблицу short_urls, чтобы найти пропуски'
        ],
        answer: 2,
        explanation: 'В пространстве 62^7 = 3.52 трлн ключей потеря 8 800 кодов при редком падении пода — статистический ноль. Попытка «спасти» их добавит хрупкую координацию и снизит надёжность.'
      }
    ];

    const quizContainer = rootEl.querySelector('#tinyurlQuizContainer');
    const quizReset = rootEl.querySelector('#tinyurlQuizReset');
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
