window.SD_LESSONS['28-design-instagram'] = {
  lead: 'В Instagram к задачам ленты новостей добавляются сотни петабайт фото, медиа-конвейер с WebP/AVIF, графовый кэш TAO, логическое шардирование через 64-битный ID и эфемерные Stories со счётчиками просмотров.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы и расчёт медиа-нагрузки</h2>
      <p>Если в X основное узкое место — скорость рассылки коротких текстовых ID по лентам, то в Instagram на передний план выходят три вещи: <strong>загрузка и трансформация изображений</strong> (нельзя прогонять мегабайты фото через обычные API-серверы), <strong>шардирование метаданных постов на миллиарды строк</strong> и <strong>высоконагруженный социальный граф</strong> (подписки, лайки, комментарии, просмотры Stories).</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Загрузка фото и каруселей:</strong> публикация изображений до 20 МБ с подписью, геотегами и автоматической генерацией адаптивных версий (миниатюра, лента, экран Retina) в WebP/AVIF/JPEG.</li>
        <li><strong>Домашняя лента и профиль:</strong> быстрая прокрутка фотоленты с предзагрузкой медиа через CDN.</li>
        <li><strong>Социальный граф и взаимодействия:</strong> подписки, лайки, комментарии.</li>
        <li><strong>Stories:</strong> публикация эфемерных фото/видео на 24 часа, кольцо непросмотренных историй сверху экрана и список «кто посмотрел» для автора.</li>
      </ul>

      <h3>Что выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Длинный видеостриминг Reels с адаптивным битрейтом (разберём отдельно в уроке 29 про YouTube/Netflix).</li>
        <li>Личные сообщения Direct (урок 30 про WhatsApp/Messenger).</li>
      </ul>

      <h3>Оценка масштаба</h3>
      <p>Возьмём 500 млн DAU, 100 млн новых фотопостов в сутки и 400 млн Stories в сутки. Средний размер загружаемого оригинала — 2 МБ; после ресайза и сжатия в WebP/AVIF набор из 4–5 рендиций весит суммарно ~1,2 МБ. Соотношение просмотров фото к загрузкам — 200:1.</p>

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
              <td><strong>Загрузки фото (Write QPS)</strong></td>
              <td class="mono">10<sup>8</sup> / 86 400 ≈ 1 160 фото/с · пик ×4 ≈ 4 600 фото/с</td>
              <td>Входящий медиатрафик ~9 ГБ/с (~72 Гбит/с). Проксировать это через API-серверы — сжечь сотни машин впустую: нужны Pre-signed URLs.</td>
            </tr>
            <tr>
              <td><strong>Прирост Object Storage (посты, 5 лет)</strong></td>
              <td class="mono">10<sup>8</sup> × 3.2 МБ (raw + рендиции) ≈ 320 ТБ/день ≈ 117 ПБ/год</td>
              <td>За 5 лет — ~585 ПБ. Хранение оригиналов переводим в холодный класс (Glacier/EC) через 30 дней, горячие рендиции держим на S3 + CDN.</td>
            </tr>
            <tr>
              <td><strong>Хранилище Stories (TTL 24 ч)</strong></td>
              <td class="mono">4×10<sup>8</sup> × 1.5 МБ ≈ 600 ТБ/день (плато 24 ч + архив)</td>
              <td>Короткий цикл жизни: разделяем хранилище Stories и постоянных постов, чтобы не смешивать массовые удаления с долгоживущими данными.</td>
            </tr>
            <tr>
              <td><strong>Исходящий медиатрафик (Egress)</strong></td>
              <td class="mono">230K просмотров/с × 200 КБ (WebP) ≈ 46 ГБ/с ≈ 370 Гбит/с</td>
              <td>95%+ отдаёт CDN (Edge PoP). Каждый сэкономленный байт за счёт WebP/AVIF вместо JPEG экономит миллионы долларов в год на egress.</td>
            </tr>
            <tr>
              <td><strong>Метаданные постов (5 лет)</strong></td>
              <td class="mono">1.8×10<sup>11</sup> постов × 300 Б ≈ 54 ТБ raw (+ индексы и RF=3 ≈ 200 ТБ)</td>
              <td>Один сервер PostgreSQL не вместит 200 ТБ: необходимо логическое шардирование с первого дня роста.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">Pre-signed Upload, шардирование Instagram и схема данных</h2>
      <p>Классическая ошибка на интервью — рисовать загрузку фото через <code>POST /v1/posts</code> (multipart/form-data) прямо в бэкенд-приложение. На 3G-связи мобильный клиент льёт 5 МБ по 8–15 секунд: всё это время он держит занятым поток/соединение API-сервера и прогоняет трафик дважды (клиент → API → S3).</p>
      <p>В продакшене загрузку разделяют на <strong>два шага через Pre-signed URL</strong> (либо выделенный Upload Edge):</p>
      <ol>
        <li><code>POST /v1/media/init</code> — клиент присылает размер, MIME-тип и SHA-256. API проверяет квоты, создаёт запись <code>status = 'uploading'</code> и возвращает короткоживущий (5 мин) <code>upload_url</code> напрямую в Object Storage (с жёстким условием <code>content-length-range</code> и <code>content-type</code>).</li>
        <li>Клиент загружает байты напрямую в S3 (с поддержкой возобновления при обрыве). После завершения S3 шлёт событие в Kafka (или клиент вызывает <code>POST /v1/posts</code> с <code>media_id</code>), запуская асинхронный медиа-конвейер.</li>
      </ol>

      <h3>Легендарная схема 64-битного ID в Instagram</h3>
      <p>Исторически Instagram перенёс шардирование PostgreSQL с минимальной болью благодаря изящному приёму: <strong>логическим шардам</strong>, зашитым прямо внутрь 64-битного первичного ключа (аналог Snowflake):</p>
      <pre><code>[ 41 бит: миллисекунды с эпохи (69 лет) ] [ 13 бит: logical_shard_id (0..8191) ] [ 10 бит: auto-increment % 1024 ]</code></pre>
      <p>Зачем заводить <strong>4 096–8 192 логических шардов</strong> (схем PostgreSQL), если физических серверов поначалу всего 4 или 12? Потому что при росте нагрузки вы не пересчитываете хеш для миллиардов строк: вы просто переливаете половину готовых логических схем с одного физического сервера на новый (логическая репликация + короткое переключение маршрутизации). А поскольку <code>logical_shard_id</code> лежит прямо внутри <code>photo_id</code>, сервис мгновенно знает, на каком физическом хосте искать фото, <strong>без похода в таблицу маршрутизации</strong> и без вторичного индекса!</p>

      <pre><code>-- Внутри логического шарда (например, shard_0412.photos)
-- Шардируем по user_id: все посты одного автора лежат на одном шарде → профиль грузится за 1 запрос!
CREATE TABLE photos (
  photo_id       BIGINT PRIMARY KEY,     -- 41b ts | 13b shard(user_id) | 10b seq
  user_id        BIGINT NOT NULL,
  caption        TEXT,
  media_manifest JSONB NOT NULL,         -- URLs для 320w/640w/1080w в avif/webp/jpeg + blurhash
  location_id    BIGINT,
  status         SMALLINT NOT NULL,      -- 0=processing, 1=published, 2=deleted
  created_at     TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_photos_user_time ON photos (user_id, photo_id DESC);</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура, медиа-конвейер и декодер 64-битного ID</h2>
      <p>На схеме ниже показаны три независимых контура Instagram: асинхронная обработка фото, графовый кэш TAO и контур Stories. Кликните по любому компоненту для разбора.</p>

      <div class="widget-card" id="instaDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура Instagram: Pre-signed Upload, Media DAG, TAO и Stories</div>
            <div class="widget-subtitle">Кликните по узлу для разбора задержки, отказов и защиты</div>
          </div>
          <span class="badge badge-emerald">CDN Hit &gt; 95% · 8 192 логич. шардов</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 340" role="img" aria-label="Схема архитектуры Instagram">
              <defs>
                <marker id="arrow-28" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Client -> API / S3 Raw / CDN -->
                <line class="svg-arrow" x1="100" y1="62" x2="144" y2="62" marker-end="url(#arrow-28)" />
                <path class="svg-arrow" d="M 55 94 L 55 174 L 144 174" marker-end="url(#arrow-28)" />
                <path class="svg-arrow" d="M 55 174 L 55 272 L 144 272" marker-end="url(#arrow-28)" />
                <!-- S3 Raw -> Kafka -> Media Workers -> S3 Processed -> CDN -->
                <line class="svg-arrow" x1="274" y1="174" x2="314" y2="174" marker-end="url(#arrow-28)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="426" y1="174" x2="466" y2="174" marker-end="url(#arrow-28)" />
                <line class="svg-arrow" x1="598" y1="174" x2="646" y2="174" marker-end="url(#arrow-28)" />
                <path class="svg-arrow" d="M 736 206 L 736 272 L 274 272" marker-end="url(#arrow-28)" />
                <!-- API -> Sharded PG, TAO, Stories -->
                <line class="svg-arrow" x1="274" y1="62" x2="314" y2="62" marker-end="url(#arrow-28)" />
                <line class="svg-arrow" x1="448" y1="62" x2="492" y2="62" marker-end="url(#arrow-28)" />
                <line class="svg-arrow" x1="636" y1="62" x2="668" y2="62" marker-end="url(#arrow-28)" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="30" width="90" height="64" rx="10" />
                <text class="node-label" x="55" y="57" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="55" y="75" text-anchor="middle">iOS / Android</text>
              </g>

              <g class="svg-node" data-node="api" tabindex="0">
                <rect x="146" y="30" width="128" height="64" rx="10" />
                <text class="node-label" x="210" y="57" text-anchor="middle">Post &amp; Feed API</text>
                <text class="node-sub" x="210" y="75" text-anchor="middle">Pre-sign + Feed</text>
              </g>

              <g class="svg-node" data-node="shards" tabindex="0">
                <rect x="316" y="30" width="132" height="64" rx="10" />
                <text class="node-label" x="382" y="57" text-anchor="middle">Sharded PG</text>
                <text class="node-sub" x="382" y="75" text-anchor="middle">8192 лог. шардов</text>
              </g>

              <g class="svg-node" data-node="tao" tabindex="0">
                <rect x="494" y="30" width="142" height="64" rx="10" />
                <text class="node-label" x="565" y="57" text-anchor="middle">TAO Graph Cache</text>
                <text class="node-sub" x="565" y="75" text-anchor="middle">Objects &amp; Assocs</text>
              </g>

              <g class="svg-node" data-node="stories" tabindex="0">
                <rect x="670" y="30" width="158" height="64" rx="10" />
                <text class="node-label" x="749" y="57" text-anchor="middle">Stories Service</text>
                <text class="node-sub" x="749" y="75" text-anchor="middle">24h TTL + Viewers</text>
              </g>

              <g class="svg-node" data-node="s3Raw" tabindex="0">
                <rect x="146" y="142" width="128" height="64" rx="10" />
                <text class="node-label" x="210" y="169" text-anchor="middle">S3 Raw Bucket</text>
                <text class="node-sub" x="210" y="187" text-anchor="middle">Direct PUT</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="316" y="142" width="110" height="64" rx="10" />
                <text class="node-label" x="371" y="169" text-anchor="middle">Kafka Jobs</text>
                <text class="node-sub" x="371" y="187" text-anchor="middle">Media Queue</text>
              </g>

              <g class="svg-node" data-node="workers" tabindex="0">
                <rect x="468" y="142" width="130" height="64" rx="10" />
                <text class="node-label" x="533" y="169" text-anchor="middle">Image Workers</text>
                <text class="node-sub" x="533" y="187" text-anchor="middle">EXIF / AVIF / WebP</text>
              </g>

              <g class="svg-node" data-node="s3Prod" tabindex="0">
                <rect x="648" y="142" width="180" height="64" rx="10" />
                <text class="node-label" x="738" y="169" text-anchor="middle">S3 Renditions</text>
                <text class="node-sub" x="738" y="187" text-anchor="middle">320/640/1080w</text>
              </g>

              <g class="svg-node" data-node="cdn" tabindex="0">
                <rect x="146" y="240" width="128" height="64" rx="10" />
                <text class="node-label" x="210" y="267" text-anchor="middle">Global CDN</text>
                <text class="node-sub" x="210" y="285" text-anchor="middle">Edge + AVIF neg.</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="instaInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="instaCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор медиа-конвейера и декодер 64-битного Shard ID</div>
            <div class="widget-subtitle">Оцените нагрузку на S3/CDN и посмотрите, как в 64-битный ID зашивается логический шард</div>
          </div>
          <span class="badge badge-accent">Media &amp; Sharding Explorer</span>
        </div>
        <div class="widget-body">
          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="iDailyM">Новых фотопостов в сутки (млн)</label>
                <span class="calc-field-val" id="iDailyMVal"></span>
              </div>
              <input type="range" id="iDailyM" min="10" max="300" step="10" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="iRawMb">Средний размер оригинала (МБ)</label>
                <span class="calc-field-val" id="iRawMbVal"></span>
              </div>
              <input type="range" id="iRawMb" min="0.5" max="8" step="0.5" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="iCdnHit">Доля попаданий в CDN (%)</label>
                <span class="calc-field-val" id="iCdnHitVal"></span>
              </div>
              <input type="range" id="iCdnHit" min="70" max="99" step="1" value="95" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="iUserId">Пример user_id (для расчёта логич. шарда)</label>
                <span class="calc-field-val" id="iUserIdVal"></span>
              </div>
              <input type="range" id="iUserId" min="1000" max="999999" step="137" value="482917" />
            </div>
          </div>

          <div class="tabs-bar" id="instaCodecBar" role="tablist">
            <button type="button" class="tab-btn" data-codec="jpeg">Только JPEG (~320 КБ/просмотр)</button>
            <button type="button" class="tab-btn active" data-codec="webp">WebP (~200 КБ/просмотр)</button>
            <button type="button" class="tab-btn" data-codec="avif">AVIF + WebP fallback (~135 КБ/просмотр)</button>
          </div>

          <div class="calc-metrics" id="instaMetrics"></div>
          <div class="calc-verdict" id="instaVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: медиа-конвейер, TAO и Stories</h2>

      <h3>1. Конвейер обработки изображений: скорость и безопасность</h3>
      <p>Воркеры (на базе <code>libvips</code>, который в 4–8 раз быстрее и экономнее по RAM, чем ImageMagick) выполняют пять операций после загрузки оригинала в S3 Raw:</p>
      <ol>
        <li><strong>Удаление EXIF и GPS-координат:</strong> защита приватности пользователя (иначе по фото можно узнать домашний адрес).</li>
        <li><strong>Проверка на decompression bomb:</strong> лимит на максимальное разрешение в пикселях (например, 16 000 × 16 000) до полной распаковки в память.</li>
        <li><strong>Генерация превью-плейсхолдера (BlurHash / ThumbHash):</strong> строка в 30 байт, которая летит прямо в JSON ленты — экран мгновенно показывает размытый цветовой фон ещё до скачивания картинки с CDN.</li>
        <li><strong>Адаптивные рендиции:</strong> 320px (сетка профиля), 640px (обычная лента), 1080px (Retina/зум) в форматах JPEG/WebP/AVIF. Чтобы не транскодировать 100% редко открываемых фото в дорогой по CPU AVIF, популярный приём — <strong>ленивая генерация AVIF</strong> (либо на CDN Edge при первом запросе, либо только для постов, набравших &gt; N просмотров).</li>
        <li><strong>Контент-модерация (NSFW / PhotoDNA):</strong> асинхронная проверка по хешам запрещённого контента до или сразу после публикации.</li>
      </ol>

      <h3>2. Социальный граф: TAO vs графовая БД vs шардированный SQL</h3>
      <p>Почему в Meta/Instagram не используют Neo4j для миллиардного графа подписок, лайков и комментариев?</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Вариант</th>
              <th>Как устроен</th>
              <th>Плюсы</th>
              <th>Ограничения на масштабе</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>TAO (The Associations and Objects, Meta)</strong></td>
              <td>Двухуровневый write-through графовый кэш (Leader + Follower тиры) поверх шардированного MySQL. Операции: <code>assoc_add</code>, <code>assoc_range</code>, <code>assoc_count</code>.</td>
              <td>&gt; 99% чтений из RAM за ~1 мс, единая модель для подписок, лайков, комментариев и чекинов, автоматическая локальная инвалидация.</td>
              <td>Не подходит для глубоких аналитических обходов на 5+ хопов (для этого есть отдельный офлайн-кластер).</td>
            </tr>
            <tr>
              <td><strong>Графовая БД (Neo4j / JanusGraph)</strong></td>
              <td>Нативное хранение вершин и указателей рёбер (index-free adjacency).</td>
              <td>Удобный язык Cypher и быстрые многошаговые обходы на одном сервере.</td>
              <td>Тяжело шардируется: ребро между двумя серверами ломает локальность памяти; дорого на сотнях миллионов узлов.</td>
            </tr>
            <tr>
              <td><strong>Шардированный SQL + Redis</strong></td>
              <td>Две таблицы проекций (<code>following</code>, <code>followers</code>) + Redis для горячих списков и счётчиков.</td>
              <td>Понятная команде эксплуатация, ACID на мутациях, хорошо работает до сотен миллионов пользователей.</td>
              <td>Приходится вручную поддерживать консистентность кэша и БД при лайках, отписках и пагинации.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>3. Архитектура Stories: 24-часовой TTL, кольцо и список зрителей</h3>
      <p>Stories отличаются от постов тремя свойствами: коротким сроком жизни (24 часа), мгновенным кольцом «есть непросмотренная история» в шапке экрана и приватным списком «кто посмотрел».</p>
      <ul>
        <li><strong>Хранение Stories:</strong> отдельная таблица/KV (Cassandra / DynamoDB / ScyllaDB) с ключом партиционирования <code>author_id</code> и встроенным TTL 24 часа. При загрузке приложения клиент берёт список 50–100 наиболее близких подписок (из модели affinity) и проверяет в Redis битовую маску / timestamp последней истории каждого автора, чтобы подсветить градиентное кольцо.</li>
        <li><strong>Список просмотров (Story Viewers):</strong> просмотр истории от обычного пользователя с 300 друзьями — простая запись <code>(story_id, viewer_id, viewed_at)</code> в Redis Set / Cassandra. Но у звезды с 20 млн зрителей одна Story соберёт 20 млн уникальных записей за пару часов! Для аккаунтов выше порога (например, &gt; 10 000 просмотров) продукт отключает хранение полного списка имён и оставляет только приближённый счётчик (HyperLogLog / шардированный счётчик) + топ-N просмотревших друзей/подписчиков.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Отказы, деградация и 5 продакшен-ловушек</h2>
      <p>Что делать при частичных отказах:</p>
      <ul>
        <li><strong>Очередь Image Workers отстаёт на 10 минут:</strong> не блокируем публикацию — временно отдаём оптимизированную клиентскую версию (мобильное приложение сжимает превью до 1080px перед загрузкой), а когда воркеры закончат, переключаем манифест на серверные AVIF/WebP рендиции.</li>
        <li><strong>Проблема в TAO Follower-кэше одного региона:</strong> фолловер перенаправляет промахи в Leader-кэш, а при его перегрузке применяет адаптивный rate limit на второстепенные счётчики (например, не показывает точное число лайков в комментариях).</li>
        <li><strong>Сбой CDN-провайдера в регионе:</strong> мульти-CDN балансировка через DNS (GeoDNS / RUM-метрики клиентов) переключает раздачу картинок на резервного CDN-провайдера за 30–60 секунд.</li>
      </ul>

      <div class="accordion-list" id="instaTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Загрузка фото через API-серверы вместо Pre-signed URL</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> медленные мобильные клиенты держат открытыми тысячи соединений с API-серверами по 10–20 секунд, прогоняя 70 Гбит/с байтов через бизнес-бэкенд. Пул воркеров исчерпывается, и падают даже лёгкие запросы лайков и ленты.</p>
            <p><strong>Защита:</strong> Pre-signed URLs напрямую в Object Storage (или выделенный Upload Edge), строгий <code>content-length-range</code> в подписи и асинхронный финализатор.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Осиротевшие файлы (Orphaned Blobs) от прерванных загрузок</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> 15–20% пользователей выбирают фото, клиент начинает заливать его в S3, а потом пользователь закрывает приложение. Записи в БД нет, а петабайты незавершённых файлов остаются в S3 навсегда.</p>
            <p><strong>Защита:</strong> заливать черновики в отдельный префикс <code>uploads-staging/</code> с жёстким правилом S3 Lifecycle: автоматически удалять всё, что не перенесено за 24 часа, плюс правило <code>AbortIncompleteMultipartUpload</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Утечка EXIF GPS и «пиксельные бомбы» в медиа-воркерах</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> JPEG весом 120 КБ с размером 65 000 × 65 000 пикселей при распаковке требует 12 ГБ RAM и роняет воркер по OOM. А невырезанный EXIF сливает координаты дома пользователя.</p>
            <p><strong>Защита:</strong> песочница (seccomp/gVisor) для декодеров, чтение заголовков с проверкой лимита мегапикселей до аллокации буфера, принудительная очистка EXIF/IPTC (сохраняя только цветовой профиль ICC и ориентацию).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Сверхдлинная таблица просмотров Story у знаменитости</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> хранение всех 30 млн зрителей одной Story в одной партиции Cassandra по ключу <code>story_id</code> создаёт гигантскую партицию (&gt; 1 ГБ) и кладёт ноду при compaction и чтении.</p>
            <p><strong>Защита:</strong> ограничить полный список зрителей (например, первые 10 000 или только взаимные друзья/подписки), а общее число просмотров считать через шардированный счётчик или HyperLogLog.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Ловушка шардирования по photo_id вместо user_id</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> если шардировать таблицу <code>photos</code> по хешу случайного <code>photo_id</code>, то открытие сетки профиля автора потребует scatter-gather запроса ко всем шардам БД.</p>
            <p><strong>Защита:</strong> вычислять <code>logical_shard_id = hash(user_id) % 8192</code> и вшивать этот номер прямо внутрь <code>photo_id</code>. Тогда и профиль автора (по <code>user_id</code>), и открытие конкретного фото по прямой ссылке (по <code>photo_id</code>) идут ровно в один шард!</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="instaLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Грейдирование ответа на задачу Instagram</div>
            <div class="widget-subtitle">Переключайте вкладки для сравнения глубины</div>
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
            <p><strong>Решение:</strong> клиент шлёт картинку в бэкенд через multipart, бэкенд синхронно делает ресайз, кладёт в S3 и пишет URL в один сервер PostgreSQL. Для подписок и лайков — обычные SQL-таблицы.</p>
            <p><strong>Пробелы:</strong> синхронная обработка и проксирование мегабайт забьют API; нет плана шардирования сотен терабайт метаданных; не продумана экономика CDN и Stories.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> архитектурно не выдержит ни медиа-трафик, ни рост базы.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> Pre-signed URLs для загрузки напрямую в S3, асинхронный конвейер генерации рендиций (WebP/JPEG) через Kafka, CDN на раздачу, гибридный fan-out для ленты, шардирование таблицы постов и отдельное TTL-хранилище для Stories.</p>
            <p><strong>Сильные стороны:</strong> снята нагрузка медиа с API, закрыты основные узкие места чтения и хранения.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. До Staff не хватает схемы логических шардов в 64-битном ID, сравнения TAO vs Graph DB и проработки граничных случаев.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Логическое шардирование в ID:</strong> 13-битный <code>logical_shard_id</code> от <code>user_id</code> вшит в 64-битный <code>photo_id</code> — одношардовый доступ и по профилю, и по прямой ссылке, плюс онлайн-переезд схем между физическими хостами без решардинга ключей.</p>
            <p><strong>2. Медиа-экономика и безопасность:</strong> staging-бакет с Lifecycle против сирот, BlurHash в JSON, ленивый AVIF для горячих фото, вырезание EXIF и изоляция декодера от pixel bombs, Multi-CDN failover.</p>
            <p><strong>3. Граф и Stories:</strong> аргументированный выбор TAO (write-through кэш над шардированным SQL) вместо Neo4j, защита от гигантских партиций просмотров Story знаменитостей через отсечку списка и HyperLogLog.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff+. Решения опираются на реальную практику Instagram и Meta.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по Instagram</h2>
      <div class="widget-card" id="instaQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: медиа-конвейер и шардирование</div>
            <div class="widget-subtitle">6 практических вопросов с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="instaQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="instaQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проработайте задачу миграции и эволюции Instagram:</p>
      <ol>
        <li>Один из 16 физических серверов PostgreSQL, на котором лежат 512 логических шардов, вышел на 80% CPU. Опишите по шагам план переноса 256 логических шардов на новый физический хост без простоя (zero-downtime migration).</li>
        <li>Как реализовать сохранение «Актуального» (Stories Highlights), если обычные Stories удаляются через 24 часа?</li>
        <li>Как организовать предзагрузку (prefetching) следующих 3 фото в мобильном клиенте, чтобы не сжигать лишний мобильный трафик, если пользователь закроет приложение?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Instagram Engineering — «Sharding &amp; IDs at Instagram»</strong> — оригинальная статья про 64-битные ID с 13 битами логического шарда в PostgreSQL.</li>
        <li><strong>Bronson et al. (Facebook, USENIX ATC 2013) — «TAO: Facebook’s Distributed Data Store for the Social Graph»</strong> — архитектура двухуровневого графового кэша.</li>
        <li><strong>Instagram Engineering — «Making Instagram.com faster»</strong> — оптимизация доставки изображений, прогрессивный JPEG/WebP и предзагрузка.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Diagram Inspector */
    const nodes = {
      client: {
        title: 'Мобильный клиент (iOS / Android)',
        latency: 'Upload 1–8 с (в S3) · Feed < 300 мс',
        role: 'Делает первичное сжатие фото (до 1080px), загружает напрямую по Pre-signed URL, рендерит BlurHash до прихода картинки с CDN.',
        failure: 'Обрыв мобильной сети на середине загрузки 10 МБ карусели.',
        mitigation: 'Возобновляемая загрузка (Multipart / TUS) и клиентский ретрай только недогруженных частей.'
      },
      api: {
        title: 'Post & Feed API',
        latency: 'p50: 15–35 мс · p99: < 120 мс',
        role: 'Выдаёт Pre-signed URLs, фиксирует метаданные постов, собирает ленту (гибридный fan-out) и возвращает манифест рендиций.',
        failure: 'Проксирование сырых байтов изображений через API исчерпывает пулы соединений.',
        mitigation: 'Полный обход API на этапе передачи бинарных файлов — только лёгкий JSON control plane.'
      },
      shards: {
        title: 'Sharded PostgreSQL (8 192 логич. шардов)',
        latency: 'p50: 3–8 мс (всегда 1 шард)',
        role: 'Хранит метаданные фото. Логический шард вычисляется от user_id и вшивается в 64-битный photo_id.',
        failure: 'Рост данных переполняет один физический хост.',
        mitigation: 'Перенос части логических схем на новый физический сервер через логическую репликацию без изменения ID.'
      },
      tao: {
        title: 'TAO Graph Cache (Leader / Follower)',
        latency: 'p50: 0.8–2 мс (99%+ hit)',
        role: 'Кэширует объекты и ассоциации (подписки, лайки, комментарии) поверх шардированного SQL, обеспечивая чтение графа в миллисекунды.',
        failure: 'Лавинообразный промах кэша на вирусном посте (thundering herd).',
        mitigation: 'Коалесцирование запросов (request coalescing) на уровне Follower и репликация горячих объектов.'
      },
      stories: {
        title: 'Stories Service (TTL 24ч)',
        latency: 'p50: 10–25 мс',
        role: 'Управляет эфемерным контентом в Cassandra/ScyllaDB с TTL 24 ч, кольцом непросмотренных и списком зрителей.',
        failure: 'Гигантская партиция просмотров у знаменитости (30M зрителей в одной Story).',
        mitigation: 'Отсечка подробного списка после порога + шардированный счётчик / HyperLogLog для общей цифры.'
      },
      s3Raw: {
        title: 'S3 Raw Staging Bucket',
        latency: 'PUT 30–120 мс',
        role: 'Принимает оригиналы напрямую от клиентов по Pre-signed URL; генерирует событие ObjectCreated в Kafka.',
        failure: 'Накопление петабайт незавершённых/отменённых загрузок.',
        mitigation: 'S3 Lifecycle удаляет неопубликованные объекты в staging через 24 часа и прерывает брошенные multipart.'
      },
      kafka: {
        title: 'Kafka Media Pipeline Queue',
        latency: 'Асинхронно, обработка 0.5–3 с',
        role: 'Развязывает факт загрузки файла и CPU-интенсивное транскодирование, сглаживает вечерние пики публикаций.',
        failure: 'Битый файл вешает воркер и бесконечно перезапускается.',
        mitigation: 'Ограничение 3 попыток + Dead Letter Queue и перевод поста в статус upload_failed.'
      },
      workers: {
        title: 'Image Workers (libvips, sandbox)',
        latency: '200–800 мс на фото',
        role: 'Вырезают EXIF/GPS, защищают от pixel bombs, генерируют BlurHash и набор размеров (320/640/1080w) в JPEG/WebP/AVIF.',
        failure: 'Дорогой по CPU AVIF создаёт очередь в пик нагрузки.',
        mitigation: 'Сразу генерировать быстрый WebP/JPEG, а тяжёлый AVIF — только для популярных постов или на Edge.'
      },
      s3Prod: {
        title: 'S3 Processed Renditions',
        latency: 'Origin для CDN (11 девяток durability)',
        role: 'Хранит готовые неизменяемые (content-addressed) рендиции изображений и переносит старые оригиналы в холодный класс.',
        failure: 'Рост счёта за хранение сотен петабайт.',
        mitigation: 'Жизненный цикл (Intelligent-Tiering / Glacier) для оригиналов старше 30 дней и удаление промежуточных артефактов.'
      },
      cdn: {
        title: 'Multi-CDN (Edge PoP)',
        latency: 'p50: 15–40 мс',
        role: 'Отдаёт 95%+ всех картинок максимально близко к пользователю с заголовком Cache-Control: immutable, max-age=31536000.',
        failure: 'Региональный сбой одного CDN-провайдера.',
        mitigation: 'Активный Multi-CDN роутинг по клиентским RUM-метрикам и Origin Shield для защиты S3.'
      }
    };

    const inspectorEl = rootEl.querySelector('#instaInspector');
    const svgNodes = rootEl.querySelectorAll('#instaDiagramWidget .svg-node');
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

    /* 2. Media & Shard ID Calculator */
    const dailyEl = rootEl.querySelector('#iDailyM');
    const rawMbEl = rootEl.querySelector('#iRawMb');
    const cdnHitEl = rootEl.querySelector('#iCdnHit');
    const userIdEl = rootEl.querySelector('#iUserId');
    const metricsEl = rootEl.querySelector('#instaMetrics');
    const verdictEl = rootEl.querySelector('#instaVerdict');
    const codecBtns = rootEl.querySelectorAll('#instaCodecBar .tab-btn');
    let codec = 'webp';

    const codecSizesKb = { jpeg: 320, webp: 200, avif: 135 };
    const codecRenditionMb = { jpeg: 1.5, webp: 1.0, avif: 0.75 };

    function recalcInsta() {
      if (!dailyEl || !metricsEl) return;
      const dailyM = Number(dailyEl.value);
      const rawMb = Number(rawMbEl.value);
      const cdnHit = Number(cdnHitEl.value);
      const userId = Number(userIdEl.value);

      rootEl.querySelector('#iDailyMVal').textContent = `${dailyM}M фото/день`;
      rootEl.querySelector('#iRawMbVal').textContent = `${rawMb.toFixed(1)} МБ`;
      rootEl.querySelector('#iCdnHitVal').textContent = `${cdnHit}%`;
      rootEl.querySelector('#iUserIdVal').textContent = `user_id = ${userId}`;

      const uploadQps = (dailyM * 1e6) / 86400;
      const ingressGbps = (uploadQps * rawMb * 8) / 1024;
      const yearlyPB = (dailyM * 1e6 * (rawMb + codecRenditionMb[codec]) * 365) / (1024 ** 3);

      // Просмотры = 200 × загрузки
      const viewQps = uploadQps * 200;
      const totalEgressGbps = (viewQps * codecSizesKb[codec] * 8) / (1024 * 1024);
      const originEgressGbps = totalEgressGbps * (1 - cdnHit / 100);

      // 64-битный Instagram ID (BigInt)
      const logicalShard = userId % 8192;
      const physicalHost = Math.floor(logicalShard / 512) + 1; // 16 физических хостов по 512 логических шардов
      const epochMs = BigInt(1770000000000 - 1314220021721); // относительно эпохи Instagram
      const seq = BigInt(userId % 1024);
      const photoId = (epochMs << 23n) | (BigInt(logicalShard) << 10n) | seq;

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Входящий медиатрафик (Ingress)</div>
          <div class="metric-value">${ingressGbps.toFixed(1)} Гбит/с</div>
          <div class="metric-hint">сэкономлено на API за счёт Pre-signed URL</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Прирост S3 за год</div>
          <div class="metric-value">${yearlyPB.toFixed(1)} ПБ/год</div>
          <div class="metric-hint">оригиналы + рендиции (${codec.toUpperCase()})</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Общий CDN Egress</div>
          <div class="metric-value">${totalEgressGbps >= 1000 ? (totalEgressGbps / 1000).toFixed(2) + ' Тбит/с' : Math.round(totalEgressGbps) + ' Гбит/с'}</div>
          <div class="metric-hint">до origin доходит ${originEgressGbps.toFixed(1)} Гбит/с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Логический шард (13 бит)</div>
          <div class="metric-value">#${logicalShard}</div>
          <div class="metric-hint">из 8 192 (физич. хост pg-${String(physicalHost).padStart(2, '0')})</div>
        </div>
        <div class="metric-tile" style="grid-column: span 2;">
          <div class="metric-label">Сгенерированный 64-битный photo_id (41b ts | 13b shard | 10b seq)</div>
          <div class="metric-value" style="font-size: 15px;">${photoId.toString()}</div>
          <div class="metric-hint">Извлечение шарда без БД: <code>(photo_id &gt;&gt; 10) &amp; 8191 === ${logicalShard}</code></div>
        </div>
      `;

      const jpegEgress = (viewQps * codecSizesKb.jpeg * 8) / (1024 * 1024);
      const savedPct = Math.round((1 - codecSizesKb[codec] / codecSizesKb.jpeg) * 100);
      verdictEl.innerHTML = `<strong>Инженерный вывод:</strong> Переход с JPEG на ${codec.toUpperCase()} сокращает глобальный CDN egress на <strong>${savedPct}%</strong> (с ${Math.round(jpegEgress)} до ${Math.round(totalEgressGbps)} Гбит/с). Из одного числа <code>photo_id</code> роутер битовым сдвигом получает логический шард <code>#${logicalShard}</code> (хост <code>pg-${String(physicalHost).padStart(2, '0')}</code>) за 0 сетевых хопов.`;
    }

    [dailyEl, rawMbEl, cdnHitEl, userIdEl].forEach((el) => {
      if (el) el.addEventListener('input', recalcInsta);
    });
    codecBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        codec = btn.dataset.codec;
        codecBtns.forEach((b) => b.classList.toggle('active', b === btn));
        recalcInsta();
      });
    });
    recalcInsta();

    /* 3. Accordion */
    rootEl.querySelectorAll('#instaTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#instaLevelsWidget');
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
        q: '1. Зачем клиент Instagram сначала запрашивает Pre-signed URL, а затем грузит фото напрямую в Object Storage в обход Post API?',
        options: [
          'Потому что HTTP не поддерживает загрузку бинарных файлов на бэкенд',
          'Чтобы отключить аутентификацию пользователей',
          'Чтобы не занимать соединения и сетевой канал API-серверов медленными мобильными загрузками и не перегонять гигабайты трафика дважды',
          'Чтобы хранить фото в оперативной памяти браузера'
        ],
        answer: 2,
        explanation: 'Прямая загрузка в S3 развязывает лёгкий control plane (JSON API) и тяжёлый data plane (десятки Гбит/с бинарных файлов).'
      },
      {
        q: '2. В схеме Instagram в 64-битный photo_id зашиты 13 бит логического шарда, вычисленного от user_id. Какое главное преимущество это даёт?',
        options: [
          'Все фото одного пользователя лежат на одном шарде (профиль за 1 запрос), при этом по прямой ссылке photo_id можно найти шард битовым сдвигом без таблицы маршрутизации, а логические схемы легко переносить на новые серверы',
          'Обеспечивает сквозное шифрование фотографий',
          'Позволяет обходиться без индексов в PostgreSQL',
          'Гарантирует, что все фото сожмутся в два раза сильнее'
        ],
        answer: 0,
        explanation: 'Встраивание logical_shard_id(user_id) в photo_id решает одновременно задачу локальности профиля, прямого роутинга по ID и безболезненного горизонтального масштабирования.'
      },
      {
        q: '3. Почему для 100 млн новых фото в день часто используют ленивую генерацию AVIF (только для популярных фото или на Edge), а базовые WebP/JPEG делают сразу?',
        options: [
          'AVIF весит больше, чем JPEG',
          'S3 не умеет хранить файлы .avif',
          'AVIF не поддерживает цветные фотографии',
          'Кодирование AVIF в разы дороже по CPU, чем WebP/JPEG, а значительная доля загруженных фото получает всего пару просмотров — тратить на них дорогой CPU невыгодно'
        ],
        answer: 3,
        explanation: 'Инженерный баланс CPU против сетевого egress: на горячих постах экономия трафика AVIF многократно окупает CPU, а на «холодных» фото дешевле отдать быстрый WebP.'
      },
      {
        q: '4. Пользователь открывает Story звезды с 25 млн просмотров. Почему нельзя хранить всех 25 млн viewer_id в одной строке/партиции базы данных?',
        options: [
          'Потому что 25 млн чисел не поместятся в 64-битный int',
          'Это создаёт гигантскую горячую партицию (> 500 МБ) с жёсткой конкуренцией на запись и таймаутами на чтение и compaction',
          'Потому что Stories живут 7 дней',
          'Потому что Cassandra не поддерживает TTL'
        ],
        answer: 1,
        explanation: 'На масштабе знаменитостей список зрителей ограничивают (например, первые N тысяч или взаимные контакты), а общее число просмотров ведут через шардированный счётчик или HyperLogLog.'
      },
      {
        q: '5. Почему Meta построила TAO (кэш поверх шардированного MySQL) вместо переноса социального графа в классическую графовую БД вроде Neo4j?',
        options: [
          'Neo4j не поддерживает хранение рёбер',
          'MySQL работает быстрее в оперативной памяти, чем любые кэши',
          'Основные запросы соцсети — точечные чтения ассоциаций на 1 хоп с огромным QPS и жёстким p99, где распределённый write-through кэш над шардированным SQL масштабируется и эксплуатируется гораздо предсказуемее, чем распределённый графовый движок',
          'В Instagram нет связей между пользователями'
        ],
        answer: 2,
        explanation: 'Графовые БД сильны в глубоких обходах на одном узле, но тяжело шардируются на миллиардах вершин. TAO оптимизирован под 99,8% чтений на 1 хоп.'
      },
      {
        q: '6. После запуска Pre-signed URLs в S3 счёт за хранение начал необъяснимо расти на 20% быстрее, чем число опубликованных постов. В чём наиболее вероятная причина?',
        options: [
          'Осиротевшие файлы от прерванных или отменённых мобильных загрузок, которые остались в S3 без привязки к посту',
          'Утечка памяти в PostgreSQL',
          'CDN дублирует счета за S3',
          'BlurHash занимает по 5 МБ на фото'
        ],
        answer: 0,
        explanation: 'Без staging-префикса с S3 Lifecycle (удаление неподтверждённых файлов через 24 ч + AbortIncompleteMultipartUpload) брошенные загрузки копятся бесконечно.'
      }
    ];

    const quizContainer = rootEl.querySelector('#instaQuizContainer');
    const quizReset = rootEl.querySelector('#instaQuizReset');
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
