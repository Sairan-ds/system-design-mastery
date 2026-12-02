window.SD_LESSONS['29-design-youtube-netflix'] = {
  lead: 'Видеосервис масштаба YouTube или Netflix упирается не в базу данных, а в физику каналов связи и CPU транскодирования: разбиение роликов на GOP-чанки, параллельный DAG, адаптивный битрейт и кэши прямо внутри провайдеров.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы и экономика видеопотока</h2>
      <p>У YouTube (UGC: миллионы создателей загружают сырые файлы каждый час) и Netflix (VOD: каталог из ~20 000 тайтлов, но до 30% мирового вечернего трафика) разные акценты на загрузке, но общая физика доставки. Один час 4K-видео весит 10–30 ГБ. Если отдавать его целиком из облачного дата-центра, исходящий трафик (egress) в десятки терабит в секунду разорит любую компанию и перегрузит магистральных операторов связи.</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Загрузка видео (Upload, сценарий YouTube):</strong> возобновляемая загрузка (resumable upload) файлов до 50–128 ГБ, отслеживание статуса обработки.</li>
        <li><strong>Транскодирование и подготовка:</strong> автоматическая нарезка на сегменты и кодирование в лестницу разрешений (240p → 4K) и кодеков (H.264, VP9, AV1), генерация превью-кадров (thumbnails) и субтитров.</li>
        <li><strong>Адаптивный стриминг (Playback):</strong> быстрый старт воспроизведения (&lt; 1–2 с до первого кадра), переключение качества на лету без буферизации при просадке сети (ABR: HLS / MPEG-DASH).</li>
        <li><strong>Позиция просмотра и защита прав:</strong> «продолжить с места остановки» между устройствами и DRM для лицензионного каталога.</li>
      </ul>

      <h3>Что выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Сверхнизколатентный интерактивный стриминг (WebRTC &lt; 500 мс для видеозвонков) и рекламные аукционы.</li>
        <li>Подробная архитектура рекомендательной ленты (разбиралась в уроке 27).</li>
      </ul>

      <h3>Оценка масштаба</h3>
      <p>Возьмём ориентир крупной платформы: 500 часов нового видео загружается каждую минуту (~720 000 часов/сутки, YouTube-подобный поток) и 20 млн одновременных зрителей на пике (вечерний прайм-тайм) со средним битрейтом 5 Мбит/с.</p>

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
              <td><strong>Входящий поток (UGC Upload)</strong></td>
              <td class="mono">500 ч/мин × ~3 ГБ/ч ≈ 25 ГБ/с (~200 Гбит/с)</td>
              <td>Никаких монолитных POST-запросов: только чанкованный resumable upload напрямую на ближайший Upload Edge / S3.</td>
            </tr>
            <tr>
              <td><strong>Пиковый исходящий трафик (Egress)</strong></td>
              <td class="mono">20M зрителей × 5 Мбит/с = 100 Тбит/с</td>
              <td>100 Тбит/с физически невозможно и экономически бессмысленно гонять через публичный транзит из центрального дата-центра — серверы раздачи обязаны стоять внутри сетей ISP (Open Connect / Google Global Cache).</td>
            </tr>
            <tr>
              <td><strong>Прирост хранилища (1 год)</strong></td>
              <td class="mono">720K ч/день × ~10 ГБ (все рендиции + оригинал) ≈ 7.2 ПБ/день ≈ 2.6 ЭБ/год</td>
              <td>На масштабе эксабайтов 3-кратная репликация разорительна: используют Erasure Coding (1.3–1.5×) и ленивое кодирование тяжёлых кодеков только для популярных видео.</td>
            </tr>
            <tr>
              <td><strong>Вычислительный объём транскодирования</strong></td>
              <td class="mono">500 ч/мин × ~10 профилей × ~2× real-time CPU ≈ 600K+ vCPU ядер</td>
              <td>Параллелизм на уровне всего файла слишком медленный: видео режут на независимые GOP-чанки по 4–6 секунд и кодируют на сотнях машин одновременно (или на кастомных ASIC вроде Google Argos VCU).</td>
            </tr>
            <tr>
              <td><strong>Сердцебиения «продолжить просмотр»</strong></td>
              <td class="mono">20M зрителей / 30 с интервал ≈ 667 000 write QPS</td>
              <td>Обычный SQL захлебнётся. Нужна шардированная LSM-БД (Cassandra/ScyllaDB) + батчинг и сглаживание записи.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">Resumable Upload, протоколы ABR и схема данных</h2>
      <p>При загрузке 15-гигабайтного файла с домашнего Wi-Fi соединение неизбежно рвётся. Используют возобновляемый протокол (<strong>TUS</strong> или S3 Multipart Upload с чанками по 8–16 МБ):</p>
      <pre><code>// 1. Инициализация загрузки → создаём upload_session и получаем подписанный URL
POST /v1/videos/uploads
Body: { "filename": "talk_4k.mov", "size_bytes": 16106127360, "sha256_head": "..." }
Response 201: { "video_id": "v_91827", "upload_url": "https://upload-edge.../u/8841", "chunk_size": 16777216 }

// 2. Передача чанков (клиент шлёт Content-Range; при обрыве спрашивает HEAD offset)
PUT https://upload-edge.../u/8841
Headers: Content-Range: bytes 16777216-33554431/16106127360

// 3. Запрос манифеста воспроизведения (возвращает URL мастер-плейлиста ближайшего CDN/ISP)
GET /v1/videos/v_91827/playback?codecs=av01,vp9,avc1&amp;drm=widevine
Response 200:
{
  "manifest_url": "https://oca-isp42.cdn.net/v_91827/master.m3u8?exp=...&amp;sig=...",
  "drm_license_url": "https://drm.service.net/v1/license",
  "resume_position_sec": 1425
}</code></pre>

      <h3>Схема хранения метаданных и прогресса</h3>
      <pre><code>-- Метаданные видео (шардированный SQL / Vitess / Spanner)
CREATE TABLE videos (
  video_id         BIGINT PRIMARY KEY,
  channel_id       BIGINT NOT NULL,
  title            TEXT NOT NULL,
  duration_sec     INT NOT NULL,
  status           SMALLINT NOT NULL, -- 0=uploading, 1=transcoding, 2=ready_sd, 3=ready_hd
  manifest_path    TEXT,              -- путь к master.m3u8 / .mpd в Object Storage
  content_hash     BYTEA,             -- перцептивный / байтовый хеш для дедупликации
  created_at       TIMESTAMPTZ NOT NULL
);

-- Прогресс просмотра (Cassandra / ScyllaDB, оптимизировано под 600K+ write QPS)
-- Partition Key: user_id; Clustering Key: last_watched_at DESC
CREATE TABLE watch_progress (
  user_id          BIGINT,
  video_id         BIGINT,
  position_sec     INT,
  updated_at       TIMESTAMP,
  PRIMARY KEY ((user_id), video_id)
) WITH default_time_to_live = 15552000; -- 180 дней</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура, DAG транскодирования и калькулятор CDN / битрейта</h2>
      <p>Главная особенность архитектуры — полное разделение <strong>Control Plane</strong> (метаданные, права, выдача подписанных ссылок на ближайший кэш) и <strong>Data Plane</strong> (тысячи кэш-серверов внутри сетей операторов связи, которые напрямую отдают мегабиты видеопотока). Кликните по узлу схемы для детального разбора.</p>

      <div class="widget-card" id="videoDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура YouTube / Netflix: DAG-транскодирование и Open Connect</div>
            <div class="widget-subtitle">Кликните по компоненту для разбора ролей, отказов и защиты</div>
          </div>
          <span class="badge badge-emerald">Start Time &lt; 1.5 с · ISP Offload &gt; 90%</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 340" role="img" aria-label="Архитектура видеохостинга YouTube и Netflix">
              <defs>
                <marker id="arrow-29" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Upload / Transcode DAG top -->
                <line class="svg-arrow" x1="100" y1="62" x2="142" y2="62" marker-end="url(#arrow-29)" />
                <line class="svg-arrow" x1="258" y1="62" x2="296" y2="62" marker-end="url(#arrow-29)" />
                <line class="svg-arrow" x1="412" y1="62" x2="452" y2="62" marker-end="url(#arrow-29)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="582" y1="62" x2="624" y2="62" marker-end="url(#arrow-29)" />
                <!-- S3 Segments to ISP OCA -->
                <path class="svg-arrow" d="M 724 94 L 724 146" marker-end="url(#arrow-29)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 624 178 L 258 178" marker-end="url(#arrow-29)" />
                <!-- Playback path bottom -->
                <path class="svg-arrow" d="M 55 94 L 55 270 L 142 270" marker-end="url(#arrow-29)" />
                <path class="svg-arrow" d="M 85 94 L 85 178 L 142 178" marker-end="url(#arrow-29)" />
                <line class="svg-arrow" x1="258" y1="270" x2="296" y2="270" marker-end="url(#arrow-29)" />
                <line class="svg-arrow" x1="428" y1="270" x2="472" y2="270" marker-end="url(#arrow-29)" />
                <line class="svg-arrow" x1="604" y1="270" x2="644" y2="270" marker-end="url(#arrow-29)" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="30" width="90" height="64" rx="10" />
                <text class="node-label" x="55" y="57" text-anchor="middle">Плеер</text>
                <text class="node-sub" x="55" y="75" text-anchor="middle">HLS / DASH</text>
              </g>

              <g class="svg-node" data-node="uploadEdge" tabindex="0">
                <rect x="144" y="30" width="114" height="64" rx="10" />
                <text class="node-label" x="201" y="57" text-anchor="middle">Upload Edge</text>
                <text class="node-sub" x="201" y="75" text-anchor="middle">Resumable TUS</text>
              </g>

              <g class="svg-node" data-node="rawStore" tabindex="0">
                <rect x="298" y="30" width="114" height="64" rx="10" />
                <text class="node-label" x="355" y="57" text-anchor="middle">Raw Blob S3</text>
                <text class="node-sub" x="355" y="75" text-anchor="middle">Исходник</text>
              </g>

              <g class="svg-node" data-node="dag" tabindex="0">
                <rect x="454" y="30" width="128" height="64" rx="10" />
                <text class="node-label" x="518" y="57" text-anchor="middle">DAG Transcoder</text>
                <text class="node-sub" x="518" y="75" text-anchor="middle">GOP Split → ASIC</text>
              </g>

              <g class="svg-node" data-node="segStore" tabindex="0">
                <rect x="626" y="30" width="202" height="64" rx="10" />
                <text class="node-label" x="727" y="57" text-anchor="middle">Encoded Segments S3</text>
                <text class="node-sub" x="727" y="75" text-anchor="middle">CMAF + Erasure Coding</text>
              </g>

              <g class="svg-node" data-node="ispCache" tabindex="0">
                <rect x="144" y="146" width="114" height="64" rx="10" />
                <text class="node-label" x="201" y="173" text-anchor="middle">ISP Edge / OCA</text>
                <text class="node-sub" x="201" y="191" text-anchor="middle">NVMe у провайдера</text>
              </g>

              <g class="svg-node" data-node="steering" tabindex="0">
                <rect x="626" y="146" width="202" height="64" rx="10" />
                <text class="node-label" x="727" y="173" text-anchor="middle">Pre-positioning / Fill</text>
                <text class="node-sub" x="727" y="191" text-anchor="middle">Ночная заливка хитов</text>
              </g>

              <g class="svg-node" data-node="playApi" tabindex="0">
                <rect x="144" y="238" width="114" height="64" rx="10" />
                <text class="node-label" x="201" y="265" text-anchor="middle">Playback API</text>
                <text class="node-sub" x="201" y="283" text-anchor="middle">Control Plane</text>
              </g>

              <g class="svg-node" data-node="drm" tabindex="0">
                <rect x="298" y="238" width="130" height="64" rx="10" />
                <text class="node-label" x="363" y="265" text-anchor="middle">DRM License Svc</text>
                <text class="node-sub" x="363" y="283" text-anchor="middle">Widevine / FairPlay</text>
              </g>

              <g class="svg-node" data-node="resume" tabindex="0">
                <rect x="474" y="238" width="130" height="64" rx="10" />
                <text class="node-label" x="539" y="265" text-anchor="middle">Watch History</text>
                <text class="node-sub" x="539" y="283" text-anchor="middle">ScyllaDB / Heartbeat</text>
              </g>

              <g class="svg-node" data-node="dedup" tabindex="0">
                <rect x="646" y="238" width="182" height="64" rx="10" />
                <text class="node-label" x="737" y="265" text-anchor="middle">Content ID / Dedup</text>
                <text class="node-sub" x="737" y="283" text-anchor="middle">Fingerprint + Rights</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="videoInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="videoCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор видеопотока: битрейт, кодеки, DAG и ISP-кэш</div>
            <div class="widget-subtitle">Оцените полосу доставки в Тбит/с, экономию AV1 и цену транскодирования</div>
          </div>
          <span class="badge badge-accent">Симулятор Video Pipeline</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="videoPresets">
            <button type="button" class="preset-btn" data-preset="edtech">EdTech платформа (50K зрителей)</button>
            <button type="button" class="preset-btn" data-preset="netflix">Netflix Prime-Time (20M зрителей)</button>
            <button type="button" class="preset-btn" data-preset="youtube">YouTube UGC (40M зрителей, 500 ч/мин)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="vConcurrentM">Одновременных зрителей на пике (млн)</label>
                <span class="calc-field-val" id="vConcurrentMVal"></span>
              </div>
              <input type="range" id="vConcurrentM" min="0.1" max="50" step="0.5" value="20" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="vUploadH">Нового видео загружается (часов в минуту)</label>
                <span class="calc-field-val" id="vUploadHVal"></span>
              </div>
              <input type="range" id="vUploadH" min="1" max="600" step="5" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="vIspOffload">Доля трафика с кэшей внутри ISP (%)</label>
                <span class="calc-field-val" id="vIspOffloadVal"></span>
              </div>
              <input type="range" id="vIspOffload" min="0" max="98" step="2" value="92" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="vChunkSec">Длина GOP-сегмента ABR (секунд)</label>
                <span class="calc-field-val" id="vChunkSecVal"></span>
              </div>
              <input type="range" id="vChunkSec" min="2" max="10" step="1" value="4" />
            </div>
          </div>

          <div class="tabs-bar" id="videoCodecBar" role="tablist">
            <button type="button" class="tab-btn" data-codec="h264">H.264 / AVC (базовый, ~6.0 Мбит/с)</button>
            <button type="button" class="tab-btn active" data-codec="vp9">VP9 / HEVC (~4.2 Мбит/с, CPU ×3)</button>
            <button type="button" class="tab-btn" data-codec="av1">AV1 (~3.0 Мбит/с, CPU ×10)</button>
          </div>

          <div class="calc-metrics" id="videoMetrics"></div>
          <div class="calc-verdict" id="videoVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: GOP-чанки, ABR, Open Connect и DRM</h2>

      <h3>1. Параллельный DAG-конвейер транскодирования (Per-Title &amp; Per-Shot)</h3>
      <p>Если транскодировать двухчасовой 4K-фильм на одном сервере целиком, обработка займёт 6–12 часов. Вместо этого файл нарезают на <strong>GOP-сегменты</strong> (Group of Pictures — независимые отрезки по 4–6 секунд, начинающиеся с ключевого I-кадра) и запускают направленный ациклический граф задач (DAG):</p>
      <ol>
        <li><strong>Inspection &amp; Demux:</strong> валидация контейнера, разделение видео- и аудиодорожек, детектор сцен (shot detection).</li>
        <li><strong>GOP Split:</strong> нарезка на сотни независимых чанков. Каждый чанк уходит в очередь на свой воркер (можно пускать на дешёвых Spot/Preemptible инстансах — при вытеснении пересчитается лишь 4-секундный кусок, а не весь фильм).</li>
        <li><strong>Приоритетная лестница кодеков (Progressive Availability):</strong> сначала за секунды кодируются быстрые <code>360p/720p H.264</code> — ролик уже можно смотреть! Дорогие <code>VP9 / AV1 / 4K HDR</code> строятся в фоне только после того, как видео набрало порог просмотров (в YouTube 90% роликов не набирают и 1 000 просмотров — тратить на них AV1 экономически невыгодно).</li>
        <li><strong>Per-Title / Per-Shot Encoding (Netflix):</strong> мультфильму достаточно 1,5 Мбит/с для идеального 1080p, а сцене с взрывами и дождём нужно 6 Мбит/с. Конвейер оценивает сложность каждой сцены метрикой <strong>VMAF</strong> и подбирает минимальный битрейт для нужного визуального качества.</li>
        <li><strong>Muxing &amp; CMAF Packaging:</strong> сборка сегментов в общий контейнер CMAF (работает и для Apple HLS, и для MPEG-DASH, позволяя не хранить две копии видеофайлов на диске и не дробить кэш CDN пополам!).</li>
      </ol>

      <h3>2. Адаптивный битрейт (HLS / MPEG-DASH)</h3>
      <p>Плеер не качает единый файл <code>movie.mp4</code>. Он скачивает текстовый мастер-манифест (<code>master.m3u8</code> или <code>manifest.mpd</code>) со списком дорожек разного битрейта и затем каждые 4 секунды тянет очередной HTTP-сегмент. Алгоритм <strong>ABR</strong> (например, BOLA или MPC) внутри плеера измеряет заполненность буфера (обычно 15–30 с) и реальную скорость скачивания последнего чанка: упал сигнал в метро — следующий 4-секундный сегмент запрашивается уже в 480p вместо 1080p, и воспроизведение не прерывается.</p>
      <p>Компромисс длины чанка: <strong>2 секунды</strong> дают быстрое переключение качества и низкую задержку, но ухудшают сжатие (чаще I-кадры) и плодят в 3 раза больше HTTP-запросов; <strong>6–10 секунд</strong> экономят битрейт, но плеер медленнее реагирует на обрыв связи. Для VOD золотая середина — 4–6 секунд.</p>

      <h3>3. Open Connect (Netflix) и Google Global Cache: экономика доставки</h3>
      <p>Зачем Netflix раздаёт интернет-провайдерам (ISP) собственные серверы <strong>Open Connect Appliances (OCA)</strong> бесплатно?</p>
      <ul>
        <li>Оператор связи экономит огромные деньги на покупке внешнего транзитного трафика: популярный сериал не едет через полконтинента, а отдаётся прямо с NVMe-стойки внутри локальной сети провайдера (задержка 1–5 мс, пик 100–400 Гбит/с с одного 2U-сервера!).</li>
        <li>Netflix экономит на облачном egress и коммерческих CDN.</li>
        <li><strong>Proactive Caching (ночная предзагрузка):</strong> днём провайдерские каналы свободны не всегда, а ночью с 02:00 до 06:00 трафик почти бесплатен. Система прогнозирования заранее, ещё до мировой премьеры, заливает новые эпизоды хитов на локальные OCA. В вечерний прайм-тайм более 95% трафика Netflix не покидает сеть локального провайдера.</li>
      </ul>

      <h3>4. «Продолжить просмотр», дедупликация и DRM</h3>
      <ul>
        <li><strong>Resume Watching:</strong> плеер шлёт heartbeat с позицией раз в 30–60 секунд и при событиях паузы/закрытия. Чтобы не давить базу 600K write QPS, фронтенд-шлюз принимает события, буферизует их в памяти/Redis (последняя позиция по паре <code>user_id:video_id</code>) и сбрасывает в ScyllaDB/Cassandra раз в 2 минуты либо при завершении сессии.</li>
        <li><strong>Дедупликация и Content ID:</strong> байтовый SHA-256 ловит только точные копии, но достаточно перекодировать ролик или обрезать 1 секунду, чтобы хеш изменился. В продакшене строят перцептивные аудио/видео-отпечатки (fingerprints) по ключевым кадрам и сверяют их с базой правообладателей и дубликатов.</li>
        <li><strong>DRM (Widevine / FairPlay / PlayReady):</strong> сегменты видео зашифрованы симметричным ключом AES-128 прямо на этапе упаковки (и поэтому спокойно кэшируются на любом публичном CDN!). Плеер отдельно ходит в защищённый <code>DRM License Server</code>, предъявляет подписку и аппаратный сертификат устройства (TEE/CDM) и получает ключ расшифровки в защищённую память GPU/дисплея.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Сценарии отказов и 5 продакшен-ловушек</h2>
      <p>Как платформа удерживает просмотр при сбоях:</p>
      <ul>
        <li><strong>Отказ локального ISP-узла (OCA):</strong> плеер получает 5xx или таймаут на очередном сегменте, но в буфере ещё есть 15–20 секунд видео. За это время плеер переключается на запасной URL (fallback CDN / соседний PoP), выданный в ответе Playback API, — зритель не видит даже спиннера.</li>
        <li><strong>Отказ сервиса Watch History:</strong> видео начинает играть с 0:00 (или с локально кэшированной позиции на устройстве), просмотр не блокируется.</li>
        <li><strong>Отказ DRM License Server:</strong> самый опасный узел для платного VOD (Tier-0). Его реплицируют active-active по всем регионам, а лицензии кэшируют на клиенте на время сессии воспроизведения (не запрашивая ключ на каждый 4-секундный чанк).</li>
      </ul>

      <div class="accordion-list" id="videoTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Хранение отдельных сегментов для HLS (.ts) и DASH (.m4s) убивает кэш CDN</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> iOS просит HLS, Android и Web просят DASH. Если паковать видео в два разных бинарных формата, вы удваиваете объём в S3 и вдвое снижаете cache hit ratio на серверах CDN.</p>
            <p><strong>Защита:</strong> использовать единый контейнер <strong>CMAF (fMP4)</strong> с общим шифрованием (cbcs) и генерировать только два лёгких текстовых манифеста (<code>.m3u8</code> и <code>.mpd</code>), указывающих на одни и те же медиа-сегменты.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Кодирование 100% UGC-видео в AV1 разоряет бюджет на CPU</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> AV1 экономит 30–40% трафика по сравнению с H.264, но кодирование в него в 5–15 раз дороже по CPU. Если кодировать им домашний ролик с 12 просмотрами, затраты на CPU никогда не окупятся экономией трафика.</p>
            <p><strong>Защита:</strong> многоступенчатый порог. При загрузке сразу делаем быстрый H.264. По достижении порога просмотров (например, 500 просмотров за час) ставим задачу на VP9, а для хитов (&gt; 10 000 просмотров) запускаем AV1 и Per-Shot оптимизацию.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Премьерный шторм на Origin при холодном кэше CDN</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> в 00:00 выходит финальный эпизод популярного сериала, 5 млн зрителей нажимают Play одновременно. Без предзагрузки миллионы промахов летят на S3 Origin и валят шлюзы.</p>
            <p><strong>Защита:</strong> ночной Pre-positioning на ISP-кэши (Open Connect) + Request Collapsing (Origin Shield) на промежуточных слоях CDN.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Неверный keyframe alignment ломает переключение качества ABR</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> если чанк #12 в 720p начинается с 48.0 с, а чанк #12 в 1080p — с 47.4 с (несинхронизированные IDR/keyframe), при смене качества картинка замирает или дёргается.</p>
            <p><strong>Защита:</strong> принудительно расставлять ключевые кадры (closed GOP) по единой временной сетке во всех профилях лестницы битрейтов до параллельного кодирования.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Прямая запись heartbeats каждые 10 секунд кладёт основную БД</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> 20 млн плееров шлют позицию каждые 10 секунд — это 2 млн write QPS в таблицу пользователей, что обрушивает транзакционную БД.</p>
            <p><strong>Защита:</strong> увеличить интервал до 30–60 с + коалесцировать обновления в Redis/in-memory буфере на шлюзе и сбрасывать в ScyllaDB батчами (write-behind), допуская потерю последних 30 с позиции при сбое.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="videoLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Грейдирование ответа на задачу YouTube / Netflix</div>
            <div class="widget-subtitle">Переключайте уровни для сравнения глубины</div>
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
            <p><strong>Решение:</strong> пользователь загружает MP4-файл на сервер, воркер перекодирует его с помощью <code>ffmpeg</code> в 480p/720p/1080p, кладёт в S3 и отдаёт клиенту через CloudFront по HTTP Range-запросам.</p>
            <p><strong>Пробелы:</strong> один воркер кодирует длинное видео часами; нет возобновляемой загрузки; нет ABR (HLS/DASH); не посчитан трафик в Тбит/с и экономика кодеков.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> подойдёт для корпоративного портала на 1 000 человек, но не для видеоплатформы.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> чанкованный resumable upload в S3, DAG-пайплайн с нарезкой на GOP-чанки и параллельным транскодированием в лестницу разрешений, доставка по HLS/MPEG-DASH через CDN, отдельное NoSQL-хранилище для истории просмотров и базовая схема DRM.</p>
            <p><strong>Сильные стороны:</strong> понимает параллелизм на уровне GOP, адаптивный стриминг и развязку Control/Data Plane.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. До Staff не хватает экономики Open Connect, CMAF, порогов дорогих кодеков (AV1) и защиты от сбоев при премьерах.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Экономика кодеков и кэша:</strong> CMAF-контейнер ради единого кэша HLS+DASH, прогрессивная доступность (быстрый H.264 сразу, дорогой AV1/Per-Shot по VMAF — только после порога просмотров), Erasure Coding на эксабайтах.</p>
            <p><strong>2. Инфраструктура доставки (Open Connect):</strong> кэши внутри сетей провайдеров (ISP offload &gt; 90%), ночной pre-positioning премьер, клиентский failover между CDN-узлами за счёт 20-секундного буфера ABR.</p>
            <p><strong>3. Устойчивость критических узлов:</strong> вынесение DRM-лицензий в multi-region active-active с кэшем на сессию, write-behind буферизация 600K+ write QPS прогресса просмотра, перцептивные отпечатки (Content ID) вместо наивного SHA-256.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff/Principal. Баланс CPU, хранилища, сетевой экономики и качества картинки (QoE).</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по YouTube / Netflix</h2>
      <div class="widget-card" id="videoQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: видеоконвейер и стриминг</div>
            <div class="widget-subtitle">6 практических вопросов с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="videoQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="videoQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и спроектируйте добавление прямых трансляций (YouTube Live с 2 млн зрителей на одном стриме) поверх этой архитектуры:</p>
      <ol>
        <li>Почему обычный VOD-пайплайн с 6-секундными сегментами даёт задержку 25–40 секунд в прямом эфире и как Low-Latency HLS/DASH (LL-HLS, partial segments по 200–500 мс) сокращает её до 2–4 секунд?</li>
        <li>Что происходит, если 2 млн зрителей одновременно подключатся к одному свежему фрагменту, которого ещё нет на Edge? Как спасёт Request Collapsing?</li>
        <li>Как реализовать перемотку назад в прямом эфире (DVR-окно на 4 часа) и мгновенное превращение стрима в обычный VOD сразу после окончания?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Netflix TechBlog — «Open Connect Overview» &amp; «Per-Title Encode Optimization»</strong> — почему ISP-кэши и VMAF экономят десятки процентов мирового трафика.</li>
        <li><strong>Netflix TechBlog — «High Quality Video Encoding at Scale» (Cosmos / Archer DAG)</strong> — микросервисный DAG нарезки на сцены и параллельного кодирования.</li>
        <li><strong>Google Research — «Warehouse-scale Video Acceleration» (Argos VCU, ASPLOS 2021)</strong> — зачем YouTube создал собственные аппаратные чипы для транскодирования.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Inspector */
    const nodes = {
      client: {
        title: 'Видеоплеер (Web / Smart TV / Mobile)',
        latency: 'Time-to-First-Frame < 1.5 с',
        role: 'Запрашивает манифест, тянет 4–6-секундные сегменты с ближайшего ISP-кэша, управляет буфером и алгоритмом ABR (BOLA/MPC).',
        failure: 'Частые скачки качества (oscillation) или ребуферизация в нестабильной 4G-сети.',
        mitigation: 'Гистерезис переключения ABR, старт с быстрого среднего битрейта и запасной список CDN URL в манифесте.'
      },
      uploadEdge: {
        title: 'Upload Edge (Resumable TUS / Multipart)',
        latency: 'Поддержка файлов до 128 ГБ',
        role: 'Принимает чанки по 8–16 МБ близко к автору, проверяет контрольные суммы и позволяет продолжить загрузку после обрыва сети.',
        failure: 'Незавершённые загрузки висят сутками и занимают диски.',
        mitigation: 'Таймаут сессии загрузки (48 ч) и автоматическая чистка брошенных multipart-частей.'
      },
      rawStore: {
        title: 'Raw Blob Storage (S3 Staging)',
        latency: 'Потоковая запись, 11 девяток durability',
        role: 'Хранит исходник на время прогона DAG-конвейера; позже переводится в архив или удаляется по политике хранения.',
        failure: 'Битый контейнер или неподдерживаемый кодек валит парсер.',
        mitigation: 'Изолированный этап Inspection/Demux в песочнице до запуска распараллеливания.'
      },
      dag: {
        title: 'DAG Transcoder (GOP Split + Workers / ASIC)',
        latency: 'Первые SD-профили за 15–60 с; 4K/AV1 фоном',
        role: 'Режет видео по ключевым кадрам (closed GOP), параллельно кодирует чанки на сотнях Spot-узлов или VCU-чипах, считает VMAF и пакует в CMAF.',
        failure: 'Вытеснение Spot-инстанса или падение одного воркера.',
        mitigation: 'Идемпотентный перезапуск ровно одного 4-секундного чанка; DAG-оркестратор (Temporal/Cosmos) отслеживает граф.'
      },
      segStore: {
        title: 'Encoded Segments S3 (Erasure Coding)',
        latency: 'Origin для CDN (1.3–1.5× overhead вместо 3×)',
        role: 'Хранит неизменяемые сегменты CMAF и манифесты HLS/DASH. Общий контейнер удваивает эффективность кэширования.',
        failure: 'Эксабайтный рост счетов при хранении всех кодеков для непопулярных видео.',
        mitigation: 'Пороговая генерация VP9/AV1 только при достижении просмотров + удаление неиспользуемых редких профилей.'
      },
      ispCache: {
        title: 'ISP Edge / Open Connect Appliance (OCA)',
        latency: 'p50: 1–8 мс · до 400 Гбит/с на сервер',
        role: 'Специализированные NVMe-серверы внутри дата-центров интернет-провайдеров, отдающие > 90% трафика без выхода в магистральный интернет.',
        failure: 'Локальный сервер перегружен или вышел из строя.',
        mitigation: 'Плеер незаметно переключается на резервный URL из буфера (15–20 с запаса), а Steering-сервис уводит новых зрителей на соседний узел.'
      },
      steering: {
        title: 'Pre-positioning & Steering Control',
        latency: 'Ночное окно 02:00–06:00',
        role: 'Прогнозирует региональную популярность каталога, заранее заливает премьеры на OCA ночью и балансирует клиентов по загрузке сетевых карт.',
        failure: 'Внезапный вирусный хит отсутствует на локальных OCA.',
        mitigation: 'Pull-through кэширование через Origin Shield с request collapsing, затем автоматическая промоция в локальные кэши.'
      },
      playApi: {
        title: 'Playback API (Control Plane)',
        latency: 'p99 < 80 мс',
        role: 'Проверяет подписку, геоблокировку и возможности устройства, подписывает временные URL на 3 ближайших здоровых OCA и возвращает позицию resume.',
        failure: 'Медленная БД подписок блокирует старт воспроизведения.',
        mitigation: 'Кэширование прав доступа в Redis и короткоживущие подписанные токены.'
      },
      drm: {
        title: 'DRM License Server (Widevine / FairPlay)',
        latency: 'p99 < 60 мс (Tier-0 для VOD)',
        role: 'Проверяет сертификат устройства (CDM) и выдаёт ключ AES-128 для расшифровки зашифрованных сегментов с CDN.',
        failure: 'Отказ DRM останавливает воспроизведение платного контента по всему региону.',
        mitigation: 'Multi-region active-active развёртывание, HSM-кэширование ключей и выдача лицензии на всю сессию воспроизведения.'
      },
      resume: {
        title: 'Watch History & Resume Service',
        latency: '600K+ write QPS (write-behind)',
        role: 'Принимает heartbeats каждые 30–60 с, коалесцирует в памяти/Redis и батчами сохраняет в ScyllaDB/Cassandra.',
        failure: 'Падение сервиса не должно срывать воспроизведение.',
        mitigation: 'Локальное сохранение позиции на устройстве и полная изоляция от Playback API (Tier-2).'
      },
      dedup: {
        title: 'Content ID & Perceptual Dedup',
        latency: 'Асинхронно, секунды–минуты',
        role: 'Строит аудио/видео-отпечатки, ловит перезаливы и нарушения авторских прав даже при обрезке, зеркалировании или смене кодека.',
        failure: 'Ложные срабатывания блокируют легальный контент.',
        mitigation: 'Пороги уверенности, апелляционный пайплайн и отложенная монетизация вместо мгновенного удаления.'
      }
    };

    const inspectorEl = rootEl.querySelector('#videoInspector');
    const svgNodes = rootEl.querySelectorAll('#videoDiagramWidget .svg-node');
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

    /* 2. Video Pipeline & CDN Egress Calculator */
    const concEl = rootEl.querySelector('#vConcurrentM');
    const upEl = rootEl.querySelector('#vUploadH');
    const ispEl = rootEl.querySelector('#vIspOffload');
    const chunkEl = rootEl.querySelector('#vChunkSec');
    const metricsEl = rootEl.querySelector('#videoMetrics');
    const verdictEl = rootEl.querySelector('#videoVerdict');
    const codecBtns = rootEl.querySelectorAll('#videoCodecBar .tab-btn');
    let codec = 'vp9';

    const codecSpecs = {
      h264: { mbps: 6.0, cpuMult: 1.0, gbPerHourLadder: 5.5 },
      vp9: { mbps: 4.2, cpuMult: 3.0, gbPerHourLadder: 4.0 },
      av1: { mbps: 3.0, cpuMult: 10.0, gbPerHourLadder: 2.9 }
    };

    function recalcVideo() {
      if (!concEl || !metricsEl) return;
      const concM = Number(concEl.value);
      const upHoursPerMin = Number(upEl.value);
      const ispPct = Number(ispEl.value);
      const chunkSec = Number(chunkEl.value);
      const spec = codecSpecs[codec];

      rootEl.querySelector('#vConcurrentMVal').textContent = concM < 1 ? `${Math.round(concM * 1000)}K` : `${concM.toFixed(1)}M зрителей`;
      rootEl.querySelector('#vUploadHVal').textContent = `${upHoursPerMin} ч/мин`;
      rootEl.querySelector('#vIspOffloadVal').textContent = `${ispPct}%`;
      rootEl.querySelector('#vChunkSecVal').textContent = `${chunkSec} с`;

      // Суммарный исходящий трафик (Тбит/с)
      const totalTbps = (concM * 1e6 * spec.mbps) / 1e6;
      const transitTbps = totalTbps * (1 - ispPct / 100);
      // Сегментных запросов в секунду
      const segReqPerSec = (concM * 1e6) / chunkSec;
      // Ежедневное хранение (ТБ/день) — с учётом Erasure Coding 1.4x
      const dailyHours = upHoursPerMin * 60 * 24;
      const dailyStorageTB = (dailyHours * spec.gbPerHourLadder * 1.4) / 1024;
      // Оценка ядер vCPU для real-time транскодирования (условно 2 vCPU на 1 час/ч в H.264 для полной лестницы)
      const neededVcpu = Math.round(upHoursPerMin * 60 * 2.5 * spec.cpuMult);
      // Примерное число ISP-серверов OCA по 150 Гбит/с полезной нагрузки
      const ocaCount = Math.max(1, Math.ceil((totalTbps * (ispPct / 100) * 1000) / 150));

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Общий пиковый Egress</div>
          <div class="metric-value">${totalTbps >= 1 ? totalTbps.toFixed(1) + ' Тбит/с' : Math.round(totalTbps * 1000) + ' Гбит/с'}</div>
          <div class="metric-hint">кодек ${codec.toUpperCase()} (${spec.mbps} Мбит/с)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Магистральный трафик (вне ISP)</div>
          <div class="metric-value">${transitTbps >= 1 ? transitTbps.toFixed(2) + ' Тбит/с' : Math.round(transitTbps * 1000) + ' Гбит/с'}</div>
          <div class="metric-hint">OCA-серверов (~150 Гбит/с): ~${ocaCount.toLocaleString('ru-RU')}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">HTTP-запросов сегментов/с</div>
          <div class="metric-value">${segReqPerSec >= 1e6 ? (segReqPerSec / 1e6).toFixed(2) + 'M/с' : Math.round(segReqPerSec / 1e3) + 'K/с'}</div>
          <div class="metric-hint">при чанках по ${chunkSec} с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Прирост хранилища (EC 1.4×)</div>
          <div class="metric-value">${dailyStorageTB >= 1024 ? (dailyStorageTB / 1024).toFixed(2) + ' ПБ/д' : Math.round(dailyStorageTB) + ' ТБ/д'}</div>
          <div class="metric-hint">${Math.round(dailyHours).toLocaleString('ru-RU')} ч нового видео/сут</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Пул транскодирования (vCPU)</div>
          <div class="metric-value">${neededVcpu >= 1e6 ? (neededVcpu / 1e6).toFixed(2) + 'M' : neededVcpu >= 1e3 ? Math.round(neededVcpu / 1e3) + 'K' : neededVcpu}</div>
          <div class="metric-hint">множитель CPU: ${spec.cpuMult}× к H.264</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Экономия полосы vs H.264</div>
          <div class="metric-value">${Math.round((1 - spec.mbps / 6.0) * 100)}%</div>
          <div class="metric-hint">меньше ребуферизации на мобильных</div>
        </div>
      `;

      const notes = [];
      if (codec === 'av1' && upHoursPerMin > 50) {
        notes.push(`Кодировать все ${upHoursPerMin} ч/мин сразу в AV1 потребует ~${Math.round(neededVcpu / 1000)}K vCPU — применяйте AV1 только по порогу просмотров или на ASIC-ускорителях.`);
      } else if (codec === 'h264' && totalTbps > 10) {
        notes.push(`На ${totalTbps.toFixed(1)} Тбит/с чистый H.264 сжигает на 30–50% больше трафика, чем VP9/AV1 — переход на современные кодеки для топ-20% видео окупит CPU многократно.`);
      }
      if (totalTbps > 5 && ispPct < 70) {
        notes.push(`Через внешний транзит идёт ${transitTbps.toFixed(1)} Тбит/с — экономически необходимо размещать серверы кэша внутри ISP (Open Connect).`);
      } else if (ispPct >= 85) {
        notes.push(`ISP-кэши поглощают ${ispPct}% потока, снижая магистральный трафик до ${transitTbps >= 1 ? transitTbps.toFixed(2) + ' Тбит/с' : Math.round(transitTbps * 1000) + ' Гбит/с'}.`);
      }
      if (chunkSec <= 2) {
        notes.push('Короткие чанки (2 с) ускоряют реакцию ABR, но создают высокую нагрузку по числу HTTP-запросов и теряют эффективность сжатия.');
      }
      verdictEl.innerHTML = `<strong>Архитектурный вывод:</strong> ${notes.join(' ') || 'Сбалансированная конфигурация доставки и транскодирования.'}`;
    }

    [concEl, upEl, ispEl, chunkEl].forEach((el) => {
      if (el) el.addEventListener('input', recalcVideo);
    });
    codecBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        codec = btn.dataset.codec;
        codecBtns.forEach((b) => b.classList.toggle('active', b === btn));
        recalcVideo();
      });
    });
    const vPresets = {
      edtech: { conc: 0.1, up: 5, isp: 50, chunk: 4 },
      netflix: { conc: 20, up: 10, isp: 94, chunk: 4 },
      youtube: { conc: 40, up: 500, isp: 90, chunk: 5 }
    };
    rootEl.querySelectorAll('#videoPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = vPresets[btn.dataset.preset];
        if (!p) return;
        concEl.value = p.conc;
        upEl.value = p.up;
        ispEl.value = p.isp;
        chunkEl.value = p.chunk;
        recalcVideo();
      });
    });
    recalcVideo();

    /* 3. Accordion */
    rootEl.querySelectorAll('#videoTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#videoLevelsWidget');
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
        q: '1. Зачем перед транскодированием двухчасового 4K-видео его разрезают на независимые GOP-сегменты по 4–6 секунд?',
        options: [
          'Потому что S3 не хранит файлы крупнее 10 МБ',
          'Чтобы убрать звук из видео',
          'Чтобы обойти DRM-шифрование',
          'Чтобы распараллелить кодирование на сотни воркеров (включая Spot-инстансы) и получить готовые фрагменты для адаптивного стриминга HLS/DASH'
        ],
        answer: 3,
        explanation: 'Параллельное кодирование по GOP-чанкам сокращает время публикации с часов до минут, а при падении Spot-машины перезапускается только один 4-секундный отрезок.'
      },
      {
        q: '2. Почему видеоплатформы перешли на единый контейнер CMAF (fMP4) вместо раздельных .ts для HLS и .m4s для MPEG-DASH?',
        options: [
          'Позволяет хранить и кэшировать на CDN одни и те же медиа-сегменты для всех платформ (iOS, Android, Web), отличаясь только лёгкими текстовыми манифестами',
          'CMAF вдвое уменьшает битрейт видео',
          'CMAF не требует кодеков',
          'Браузеры больше не поддерживают HTTP'
        ],
        answer: 0,
        explanation: 'Общие сегменты экономят до 50% хранилища и радикально поднимают cache hit ratio на Edge-узлах, потому что зрители на iOS и Android делят один кэш.'
      },
      {
        q: '3. Почему YouTube не кодирует каждый загруженный ролик сразу в AV1, хотя AV1 экономит 30–40% трафика?',
        options: [
          'AV1 защищён патентами и запрещён в браузерах',
          'AV1 не поддерживает 1080p',
          'Кодирование AV1 в 5–15 раз дороже по CPU, а большинство роликов набирают мало просмотров — тратить CPU на них дороже, чем отдать чуть больше трафика в H.264',
          'AV1 нельзя отдавать через CDN'
        ],
        answer: 2,
        explanation: 'На масштабе UGC экономика считается как (цена CPU кодирования) vs (ожидаемые просмотры × экономия egress). AV1 включают по порогу популярности.'
      },
      {
        q: '4. Как Netflix справляется с ситуацией, когда 5 млн зрителей одновременно запускают премьеру сериала в 20:00?',
        options: [
          'Арендует в 10 раз больше серверов S3 в одном дата-центре',
          'Заранее ночью (в часы дешёвого трафика) заливает новый эпизод на локальные кэш-серверы Open Connect (OCA), установленные прямо внутри сетей интернет-провайдеров',
          'Снижает качество всем пользователям до 360p',
          'Отключает DRM на первые сутки'
        ],
        answer: 1,
        explanation: 'Proactive pre-positioning убирает 95% премьерной нагрузки с магистральных каналов и origin-хранилища.'
      },
      {
        q: '5. Если видеосегменты зашифрованы для DRM, почему их всё равно можно кэшировать на публичных CDN без потери безопасности?',
        options: [
          'Сегменты шифруются одним симметричным ключом контента (AES-128) для всех зрителей и бесполезны без ключа; сам ключ выдаётся индивидуально отдельным DRM License Server после проверки прав и сертификата устройства',
          'Потому что CDN сам расшифровывает видео на лету',
          'Потому что шифруются только субтитры',
          'CDN не кэширует зашифрованные файлы'
        ],
        answer: 0,
        explanation: 'Разделение зашифрованных медиа-байтов (кэшируемый Data Plane) и индивидуальной выдачи ключей (Control Plane DRM) сохраняет 95%+ попаданий в кэш.'
      },
      {
        q: '6. 20 млн зрителей смотрят видео и шлют heartbeat позиции «продолжить просмотр» каждые 15 секунд. Как защитить хранилище от 1.3 млн write QPS?',
        options: [
          'Увеличить число индексов в PostgreSQL',
          'Сохранять позицию только при нажатии кнопки «Сохранить» вручную',
          'Синхронно записывать каждый кадр в S3',
          'Увеличить интервал до 30–60 с, агрегировать последнюю позицию в буфере/Redis (write-behind) и сбрасывать в шардированную LSM-БД (ScyllaDB/Cassandra) батчами'
        ],
        answer: 3,
        explanation: 'Позиция просмотра допускает потерю последних 20–30 секунд при сбое, поэтому write-behind буферизация и LSM-хранилище на порядок снижают IOPS и цену.'
      }
    ];

    const quizContainer = rootEl.querySelector('#videoQuizContainer');
    const quizReset = rootEl.querySelector('#videoQuizReset');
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
