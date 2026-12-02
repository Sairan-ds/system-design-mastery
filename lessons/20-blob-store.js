window.SD_LESSONS['20-blob-store'] = {
  lead: 'Объектное хранилище уровня S3 держится на четырёх идеях: плоские ключи вместо папок, разделение метаданных и байтов, Erasure Coding вместо тройной репликации на петабайтах и непрерывный контроль целостности дисков.',
  html: `
    <section class="lesson-section">
      <h2 id="blob-namespace">Плоское пространство имён и шардирование метаданных</h2>
      <p>В отличие от POSIX-файловых систем (ext4, NFS), объектное хранилище не хранит иерархию директорий, inode-блокировок и прав на промежуточные папки. Слэши в ключе <code>2026/12/02/user_42/photo.jpg</code> — обычная строка-префикс, а не вложенные каталоги. Это убирает дорогие рекурсивные блокировки при переименовании и позволяет горизонтально шардировать таблицу метаданных на сотни миллиардов объектов.</p>
      <p>Каждая операция <code>PUT</code> или <code>GET</code> проходит два разных пути: <strong>Control/Metadata Path</strong> (найти, на каких дисках лежат куски объекта, проверить права, ETag, версию и ACL) и <strong>Data Path</strong> (потоково передать мегабайты или гигабайты байтов напрямую на узлы хранения без промежуточного копирования в RAM).</p>
      <p><strong>Почему метаданные шардируют по диапазонам ключей (Range Partitioning), а не чистым хешем:</strong> операция <code>LIST /bucket?prefix=logs/2026-12/</code> должна быстро отдать отсортированный диапазон ключей. Чистое хеширование разбросало бы ключи одного префикса по тысяче шардов и превратило <code>LIST</code> в полный scatter-gather. При range-шардировании префикс лежит компактно, а при перегреве одного диапазона (например, более 3 500 PUT/с или 5 500 GET/с на префикс в S3) система автоматически делит (auto-split) горячий диапазон на два шарда.</p>

      <div class="widget-card" id="blobArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Внутренняя архитектура Blob Store уровня S3 (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому компоненту, чтобы разобрать его роль, отказы и защиту</div>
          </div>
          <span class="badge badge-accent">Data Path vs Metadata Path</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Архитектура объектного хранилища уровня S3">
              <defs>
                <marker id="arrow-20" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="108" y1="74" x2="148" y2="74" marker-end="url(#arrow-20)" />
                <line class="svg-arrow" x1="286" y1="62" x2="338" y2="44" marker-end="url(#arrow-20)" />
                <line class="svg-arrow" x1="286" y1="88" x2="338" y2="124" marker-end="url(#arrow-20)" />
                <line class="svg-arrow" x1="484" y1="44" x2="540" y2="44" marker-end="url(#arrow-20)" />
                <line class="svg-arrow" x1="484" y1="124" x2="540" y2="124" marker-end="url(#arrow-20)" />
                <path class="svg-arrow" d="M 624 162 L 624 196" marker-end="url(#arrow-20)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 411 162 L 411 196" marker-end="url(#arrow-20)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="8" y="38" width="100" height="72" rx="10" />
                <text class="node-label" x="58" y="68" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="58" y="88" text-anchor="middle">Pre-signed URL</text>
              </g>

              <g class="svg-node" data-node="frontend" tabindex="0">
                <rect x="150" y="38" width="136" height="72" rx="10" />
                <text class="node-label" x="218" y="68" text-anchor="middle">Front-end Proxy</text>
                <text class="node-sub" x="218" y="88" text-anchor="middle">Auth / EC Codec</text>
              </g>

              <g class="svg-node" data-node="metadata" tabindex="0">
                <rect x="340" y="10" width="144" height="68" rx="10" />
                <text class="node-label" x="412" y="39" text-anchor="middle">Metadata Index</text>
                <text class="node-sub" x="412" y="58" text-anchor="middle">Range Shards / Raft</text>
              </g>

              <g class="svg-node" data-node="placement" tabindex="0">
                <rect x="340" y="92" width="144" height="68" rx="10" />
                <text class="node-label" x="412" y="121" text-anchor="middle">Placement Engine</text>
                <text class="node-sub" x="412" y="140" text-anchor="middle">AZ / Rack Topology</text>
              </g>

              <g class="svg-node" data-node="lifecycle" tabindex="0">
                <rect x="542" y="10" width="164" height="68" rx="10" />
                <text class="node-label" x="624" y="39" text-anchor="middle">GC &amp; Lifecycle</text>
                <text class="node-sub" x="624" y="58" text-anchor="middle">Compaction / Cold Tier</text>
              </g>

              <g class="svg-node" data-node="storage" tabindex="0">
                <rect x="542" y="92" width="164" height="68" rx="10" />
                <text class="node-label" x="624" y="121" text-anchor="middle">Data Storage Nodes</text>
                <text class="node-sub" x="624" y="140" text-anchor="middle">Append-only Volumes</text>
              </g>

              <g class="svg-node" data-node="scrubber" tabindex="0">
                <rect x="542" y="198" width="164" height="64" rx="10" />
                <text class="node-label" x="624" y="225" text-anchor="middle">Bit-Rot Scrubber</text>
                <text class="node-sub" x="624" y="244" text-anchor="middle">CRC32C + Auto-Heal</text>
              </g>

              <g class="svg-node" data-node="witness" tabindex="0">
                <rect x="340" y="198" width="144" height="64" rx="10" />
                <text class="node-label" x="412" y="225" text-anchor="middle">Multipart Store</text>
                <text class="node-sub" x="412" y="244" text-anchor="middle">Uncommitted Parts</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="blobInspector"></div>
        </div>
      </div>

      <h3>Почему мелкие файлы нельзя хранить как отдельные файлы на ext4 (урок Haystack)</h3>
      <p>В 2010 году Facebook опубликовал статью <em>Finding a needle in Haystack</em>: хранение миллиардов фотографий как обычных файлов в POSIX-ФС упёрлось в IOPS. Чтобы прочитать один файл 40 КБ, ядро делало 3+ дисковых чтения (каталог → inode → блоки данных), потому что таблица inode не влезала в RAM.</p>
      <p>Решение, ставшее стандартом для всех современных Blob Stores: объекты дописываются последовательно (append-only) внутрь крупных файлов-контейнеров (<strong>volumes / extents</strong> размером 64 МБ – 100 ГБ). В метаданных хранится компактная тройка <code>(volume_id, offset, size)</code>. Чтение объекта превращается ровно в <strong>один</strong> <code>pread()</code> по смещению, а удаление помечает запись флагом tombstone — реальное освобождение диска делает фоновый процесс <strong>Compaction / Garbage Collection</strong>.</p>
    </section>

    <section class="lesson-section">
      <h2 id="multipart-upload">Потоковая загрузка (Multipart) и возобновляемость</h2>
      <p>Отправка файла 5 ГБ одним HTTP <code>PUT</code> в продакшене почти обречена: обрыв сети на 94% заставит перекачивать всё сначала, а один поток не утилизирует канал. Для файлов крупнее 5–100 МБ используют <strong>Multipart Upload</strong>:</p>
      <ol>
        <li><strong>Initiate:</strong> клиент вызывает <code>CreateMultipartUpload</code>, получает уникальный <code>upload_id</code>.</li>
        <li><strong>Parallel Parts:</strong> файл режется на части (например, по 16–64 МБ, до 10 000 частей). Части загружаются параллельно в 4–8 потоков, каждая со своим <code>part_number</code> и контрольной суммой <code>SHA-256 / CRC32C</code>. Обрыв одной части требует повторить только её.</li>
        <li><strong>Complete (атомарный коммит):</strong> клиент передаёт список <code>(part_number, ETag)</code>. Хранилище <strong>не переписывает гигабайты на диске</strong> — оно лишь записывает в индекс метаданных финальный манифест (список ссылок на уже сохранённые чанки). Поэтому сборка 50 ГБ объекта завершается за десятки миллисекунд, и объект становится видим атомарно (strong read-after-write consistency, как в S3 с декабря 2020 года).</li>
      </ol>
      <p><strong>Pre-signed URLs:</strong> чтобы не прогонять гигабайты медиа через сервера приложений (это мгновенно забивает их NIC и память), бэкенд проверяет права и выписывает клиенту криптографически подписанный URL с коротким TTL (5–15 минут). Браузер или мобилка льют байты напрямую в Object Storage.</p>
    </section>

    <section class="lesson-section">
      <h2 id="ec-vs-replication">Репликация против Erasure Coding и математика 11 девяток</h2>
      <p>Классическая 3-кратная репликация (3 copies в разных стойках или AZ) проста и быстра на чтение, но имеет <strong>накладные расходы 200% (коэффициент 3.0×)</strong>: чтобы хранить 10 ПБ полезных данных, приходится покупать 30 ПБ дисков. На эксабайтном масштабе облаков это десятки миллионов долларов лишнего железа.</p>
      <p>Поэтому для объектов крупнее нескольких сотен килобайт применяют <strong>Erasure Coding (коды Рида–Соломона, RS(k, m))</strong>: объект режется на <code>k</code> блоков данных и математически вычисляются <code>m</code> блоков чётности (parity). Все <code>k + m</code> блоков раскладываются по <code>k + m</code> разным дискам, серверам и стойкам/AZ. Потеря любых <code>m</code> блоков переживается без потери данных.</p>
      <ul>
        <li><strong>RS(6, 3):</strong> коэффициент хранения <code>(6+3)/6 = 1.5×</code> (вдвое дешевле 3× репликации), переживает отказ <strong>3 дисков одновременно</strong> (лучше 3× репликации, которая переживает только 2!).</li>
        <li><strong>RS(10, 4) / RS(16, 4):</strong> коэффициент всего <code>1.4×</code> и <code>1.25×</code>, переживает <strong>4 одновременных отказа</strong>.</li>
      </ul>
      <p><strong>Цена Erasure Coding (о чём молчат на уровне L5):</strong></p>
      <ol>
        <li><strong>Амплификация восстановления (Rebuild I/O):</strong> чтобы восстановить 1 умерший диск в RS(16, 4), нужно вычитать по сети <strong>16 живых блоков</strong> с 16 других серверов и прогнать математику на CPU. При массовой аварии стойки сеть кластера забивается трафиком восстановления (repair traffic). Поэтому в Facebook (f4) и Azure (LRC — Local Reconstruction Codes) добавляют локальные блоки чётности, снижая чтение при починке с 16 до 6–8 блоков.</li>
        <li><strong>Не подходит для мелких файлов (&lt; 64–128 КБ):</strong> дробить 10 КБ картинку на 16 чанков по 640 байт бессмысленно — метаданные и 16 сетевых обращений убьют p99. Мелкие объекты сначала пакуют в крупные append-only бандлы (extents по 64–256 МБ) и только потом кодируют RS.</li>
      </ol>

      <div class="widget-card" id="ecCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор: Репликация vs Erasure Coding (стоимость и durability)</div>
            <div class="widget-subtitle">Сравните 3× репликацию и схемы Reed-Solomon по объёму дисков, цене и «девяткам» сохранности</div>
          </div>
          <span class="badge badge-emerald">Математика надёжности</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="ecPresets">
            <button type="button" class="preset-btn" data-preset="rep3">3× Репликация (k=1, m=2)</button>
            <button type="button" class="preset-btn" data-preset="rs63">RS(6, 3) · 1.50×</button>
            <button type="button" class="preset-btn" data-preset="rs104">RS(10, 4) · 1.40×</button>
            <button type="button" class="preset-btn" data-preset="rs164">RS(16, 4) · 1.25×</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ecData">Полезные блоки данных (k)</label>
                <span class="calc-field-val" id="ecDataVal"></span>
              </div>
              <input type="range" id="ecData" min="1" max="16" step="1" value="10" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ecParity">Блоки чётности / реплики (m)</label>
                <span class="calc-field-val" id="ecParityVal"></span>
              </div>
              <input type="range" id="ecParity" min="1" max="6" step="1" value="4" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ecUsablePB">Полезный объём данных (ПБ)</label>
                <span class="calc-field-val" id="ecUsablePBVal"></span>
              </div>
              <input type="range" id="ecUsablePB" min="1" max="100" step="1" value="20" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ecAfr">Годовой процент отказов диска (AFR %)</label>
                <span class="calc-field-val" id="ecAfrVal"></span>
              </div>
              <input type="range" id="ecAfr" min="0.5" max="8" step="0.5" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ecRebuild">Время восстановления диска (часов)</label>
                <span class="calc-field-val" id="ecRebuildVal"></span>
              </div>
              <input type="range" id="ecRebuild" min="1" max="72" step="1" value="8" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="ecCostTB">Стоимость сырого хранения ($/ТБ/мес)</label>
                <span class="calc-field-val" id="ecCostTBVal"></span>
              </div>
              <input type="range" id="ecCostTB" min="5" max="30" step="1" value="12" />
            </div>
          </div>

          <div class="calc-metrics" id="ecMetrics"></div>
          <div class="calc-verdict" id="ecVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="bitrot-lifecycle">Bit Rot, контрольные суммы и холодные классы хранения</h2>
      <p>Железо врёт незаметно. Современные HDD и SSD имеют показатель невосстановимых ошибок чтения (URE) порядка 10<sup>−14</sup>–10<sup>−15</sup>: на каждые 12–120 ТБ прочитанных данных один бит может «перевернуться» из-за деградации магнитного слоя, бага контроллера или сбоя памяти — без единой ошибки от ОС. Это явление называют <strong>bit rot (silent data corruption)</strong>.</p>
      <p>Если просто ждать, пока пользователь прочитает архивный файл через 3 года, к этому моменту могут деградировать сразу несколько копий, и данные погибнут. Защита строится в два контура:</p>
      <ul>
        <li><strong>End-to-End Checksums:</strong> контрольная сумма (CRC32C / SHA-256) считается на клиенте, проверяется на прокси, хранится рядом с каждым чанком и сверяется при каждом чтении.</li>
        <li><strong>Фоновый Scrubber (Data Scrubbing):</strong> фоновый демон непрерывно (например, раз в 2–4 недели) прочитывает все тома на дисках, сверяет CRC каждого чанка и при первом же несовпадении молча пересобирает битый блок из оставшихся <code>k</code> блоков чётности.</li>
      </ul>

      <h3>Холодные классы хранения и Lifecycle-политики</h3>
      <p>В большинстве продуктов 80% обращений приходится на объекты младше 30 дней, а остальные 90% объёма лежат мёртвым грузом ради комплаенса или бэкапов. Хранить всё в горячем классе по $23/ТБ/мес — пустая трата денег.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Класс хранения</th>
              <th>Ориентир цены (AWS S3)</th>
              <th>Время первого байта</th>
              <th>Скрытая экономика</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Standard (Hot)</strong></td>
              <td class="mono">~$23 / ТБ / мес</td>
              <td class="mono">10–50 мс</td>
              <td>Нет штрафа за раннее удаление, дешёвые частые чтения.</td>
            </tr>
            <tr>
              <td><strong>Infrequent Access (Warm)</strong></td>
              <td class="mono">~$12.5 / ТБ / мес</td>
              <td class="mono">10–50 мс</td>
              <td>Минимальный биллинг 30 дней и 128 КБ на объект + плата за каждый ГБ чтения ($0.01/ГБ).</td>
            </tr>
            <tr>
              <td><strong>Glacier Instant / Flexible</strong></td>
              <td class="mono">~$3.6–4 / ТБ / мес</td>
              <td class="mono">мс или минуты–часы</td>
              <td>Минимальный срок 90 дней. Перевод миллиона мелких файлов (&lt; 128 КБ) дороже, чем оставить в Standard (плата за переходы и накладные метаданные!).</td>
            </tr>
            <tr>
              <td><strong>Deep Archive (Cold / Tape)</strong></td>
              <td class="mono">~$1 / ТБ / мес</td>
              <td class="mono">12–48 часов</td>
              <td>Минимальный срок 180 дней; идеально для логов аудита и бэкапов, склеенных в крупные tar/parquet-архивы.</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p>Lifecycle-движок ежедневно сканирует метаданные бакета и по правилам (<code>age &gt; 30d → Warm</code>, <code>age &gt; 180d → Deep Archive</code>, <code>abort incomplete multipart &gt; 7d</code>) переносит объекты между пулами дисков и удаляет просроченные версии.</p>
    </section>

    <section class="lesson-section">
      <h2 id="levels-blob">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Спроектируйте внутреннее объектное хранилище на 50 ПБ для медиафайлов (от 20 КБ превью до 4 ГБ видео) и ночных бэкапов с гарантией сохранности 11 девяток и строгой согласованностью чтение-после-записи»</strong>.</p>

      <div class="widget-card" id="blobLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как меняется проработка Blob Store от Middle к Staff</div>
          </div>
          <span class="badge badge-violet">Кейс: 50 ПБ Blob Store</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> сохранять файлы на Linux-серверах с большими дисками по путям <code>/data/bucket/key</code>, а пути сложить в PostgreSQL. Для надёжности включить 3× репликацию.</p>
            <p><strong>Что упущено:</strong> один PostgreSQL умрёт на миллиардах объектов; 3× репликация на 50 ПБ потребует 150 ПБ дисков; POSIX-файловая система захлебнётся в inode IOPS на превью по 20 КБ; загрузка 4 ГБ одним HTTP-запросом будет рваться.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не масштабируется ни по деньгам, ни по IOPS, ни по метаданным.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> разделены Metadata Service (шардированная БД) и Data Storage Nodes с append-only томами. Для больших файлов сделан Multipart Upload и Pre-signed URL. Вместо 3× репликации используется Erasure Coding RS(10, 4), что экономит ~80 ПБ сырых дисков. Включены контрольные суммы и фоновый GC.</p>
            <p><strong>Сильные стороны:</strong> правильное разделение data/metadata, экономия на EC, понимание append-only хранения.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Но не разобраны гибрид мелких и крупных объектов, строгая консистентность перезаписи, защита от bit rot и стоимость rebuild-трафика.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Двухуровневая схема записи (горячий буфер → EC).</strong> Мелкие превью (20 КБ) сначала пишутся быстро с 3× репликацией в открытый append-only экстент (64–256 МБ) для минимального p99. Когда экстент запечатывается (sealed), фоновый воркер перекодирует весь 256 МБ блок целиком в RS(12, 4) или LRC, раскладывая чанки по разным стойкам и AZ.</p>
            <p><strong>2. Строгая согласованность (Read-after-Write) без гонок GC.</strong> При перезаписи <code>PUT /key</code> новые байты пишутся в новый неизменяемый экстент с новым <code>version_id</code>, после чего range-шард метаданных (на Raft/Paxos) атомарно переключает указатель. Старый экстент получает tombstone и удаляется компактором только после прохождения grace period, когда все активные <code>GET</code>-потоки гарантированно завершились.</p>
            <p><strong>3. Защита от тихой коррупции и коррелированных сбоев.</strong> End-to-end CRC32C на каждый чанк + фоновый scrubber (полный проход за 14 дней) + квотирование скорости rebuild, чтобы починка умершей стойки не положила сеть клиентских чтений. Автоматическая очистка незавершённых Multipart-загрузок старше 7 дней.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Решены физика мелких файлов, экономика петабайт, атомарность версий и долговременная сохранность.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-blob">5 продакшен-ловушек объектных хранилищ</h2>
      <div class="accordion-list" id="blobTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Забытые незавершённые Multipart Uploads тихо сжигают бюджет</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> мобильное приложение начало грузить видео по частям, пользователь закрыл экран. Части уже лежат на дисках и биллингуются как обычное хранилище, но при обычном <code>LIST</code> бакета они невидимы.</p>
            <p><strong>Защита:</strong> на каждый бакет сразу при создании вешают Lifecycle-правило <code>AbortIncompleteMultipartUpload</code> через 3–7 дней.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Гонка Garbage Collector с параллельным чтением</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> клиент начал скачивать файл 2 ГБ, а в этот момент другой клиент перезаписал ключ. Если GC мгновенно удалит старый экстент, первое чтение оборвётся с 500 или прочитает чужие байты.</p>
            <p><strong>Защита:</strong> двухфазное удаление (mark-and-sweep с grace period больше максимального таймаута чтения, например 24 часа) и неизменяемые ID экстентов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Перевод миллионов мелких объектов в Glacier увеличивает счёт</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> при переходе в Glacier взимается плата за каждый объект (transition fee) + к каждому объекту добавляется 40 КБ метаданных в тарифе Standard/Glacier. Если перенести 500 млн JSON-файлов по 2 КБ, вы заплатите в разы больше, чем за хранение в Standard.</p>
            <p><strong>Защита:</strong> перед отправкой в холодный слой упаковывать мелкие файлы в крупные Parquet / tar.zst архивы по 64–256 МБ.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Монотонные префиксы ключей создают горячий шард метаданных</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> все записи идут в ключи <code>2026-12-02/12-00/...</code>. Пока range-шард метаданных не успел разделиться, 100% write QPS бьют в один правый узел индекса и ловят <code>503 Slow Down</code>.</p>
            <p><strong>Защита:</strong> если не нужен строго хронологический <code>LIST</code>, добавлять короткий хеш-префикс (<code>a3f9/2026-12-02/...</code>) либо заранее прогревать партиционирование префиксов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Недооценка коррелированных отказов в расчёте Durability</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> формула 11 девяток предполагает независимость отказов дисков. В жизни партия SSD одной модели с одной прошивкой может массово отказать ровно на 32 768-м часу работы, либо выключится вся стойка питания.</p>
            <p><strong>Защита:</strong> раскладывать чанки одной полосы EC по разным стойкам, зонам доступности и разным партиям/вендорам дисков.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-blob">Проверка решений: 6 сценариев по Blob Store</h2>
      <div class="widget-card" id="blobQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Объектное хранилище</div>
            <div class="widget-subtitle">6 производственных задач по S3, EC и метаданным</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="blobQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="blobQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-blob">Практика и первоисточники</h2>
      <p>Откройте заметки (<kbd>N</kbd>) и спроектируйте хранилище для пользовательских вложений чата (100M DAU, 5 вложений в день, средний размер 400 КБ, хранение 5 лет):</p>
      <ol>
        <li>Посчитайте полезный объём за 5 лет и разницу в сырых петабайтах между 3× репликацией и RS(10, 4).</li>
        <li>Опишите путь загрузки фото с телефона через Pre-signed URL без прохождения трафика через API-серверы.</li>
        <li>Задайте Lifecycle-правило для файлов старше 90 дней и объясните, как защититься от «сиротских» Multipart-частей.</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Doug Beaver et al. — «Finding a needle in Haystack: Facebook’s photo storage» (OSDI, 2010)</strong> — почему POSIX-файлы ломаются на миллиардах фото и как работают append-only тома.</li>
        <li><strong>Subramanian Muralidhar et al. — «f4: Facebook’s Warm BLOB Storage System» (OSDI, 2014)</strong> — переход от 3× репликации к Reed-Solomon Erasure Coding для тёплых данных.</li>
        <li><strong>AWS Architecture — «Amazon S3 Strong Consistency» (2020)</strong> — как S3 перешёл от eventual к строгой read-after-write консистентности без потери производительности.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Inspector */
    const nodes = {
      client: {
        title: 'Клиент (Pre-signed URL / Multipart SDK)',
        latency: 'Поток напрямую в Data Path, минуя App-серверы',
        role: 'Режет крупные файлы на чанки 16–64 МБ, считает CRC32C/SHA-256 и льёт части параллельно с возобновлением при обрыве.',
        failure: 'Прерванные Multipart-загрузки оставляют невидимые чанки на диске навсегда.',
        mitigation: 'Lifecycle-политика автоочистки незавершённых загрузок через 3–7 дней.'
      },
      frontend: {
        title: 'Front-end Proxy / API Layer (Stateless)',
        latency: 'p50: 5–15 мс до первого байта (TTFB)',
        role: 'Проверяет IAM/подпись URL, маршрутизирует метаданные, выполняет потоковое кодирование/декодирование Erasure Coding.',
        failure: 'Буферизация целого 2 ГБ файла в RAM прокси перед записью мгновенно вызывает OOM при сотне параллельных загрузок.',
        mitigation: 'Строго потоковая передача (streaming chunks) с фиксированным буфером 4–16 МБ на соединение и backpressure.'
      },
      metadata: {
        title: 'Metadata Index (Range-Sharded KV / Raft)',
        latency: 'p50: 2–6 мс · строгая read-after-write согласованность',
        role: 'Хранит отображение (bucket, key, version) → список (extent_id, offset, length, checksum, storage_class).',
        failure: 'Горячий префикс (например, последовательные timestamp-ключи) перегружает один range-шард.',
        mitigation: 'Автоматический split горячих диапазонов по QPS + случайные хеш-префиксы на стороне клиента для экстремальных нагрузок.'
      },
      placement: {
        title: 'Placement Engine (Топология дисков и стоек)',
        latency: 'Кэш карты кластера в памяти: < 1 мс',
        role: 'Выбирает k + m дисков в разных стойках/AZ с учётом свободного места, загрузки I/O и домена отказа.',
        failure: 'Размещение двух чанков одной EC-полосы в одной стойке превращает отказ блока питания в потерю данных.',
        mitigation: 'Жёсткие правила failure-domain separation (разные стойки и AZ) и регулярная ребалансировка при добавлении серверов.'
      },
      storage: {
        title: 'Data Storage Nodes (Append-only Volumes)',
        latency: '1 последовательный pread()/pwrite() на объект',
        role: 'Хранит неизменяемые тома (extents по 64–256 МБ) напрямую на дисках, исключая накладные расходы POSIX inode.',
        failure: 'Фрагментация удалённых объектов внутри томов съедает полезную ёмкость.',
        mitigation: 'Фоновая компакция томов с долей «мёртвых» байтов выше порога (например, > 30%).'
      },
      scrubber: {
        title: 'Bit-Rot Scrubber & Auto-Rebuilder',
        latency: 'Фоновый цикл 14–30 дней на полный обход диска',
        role: 'Сверяет хранимые CRC32C с реальными байтами на диске и пересобирает битые или потерянные чанки через блоки чётности.',
        failure: 'Агрессивный rebuild после отказа стойки забивает всю сеть и роняет клиентские чтения.',
        mitigation: 'Жёсткое квотирование I/O и сети под фоновый repair с приоритетом клиентского трафика.'
      },
      lifecycle: {
        title: 'GC & Lifecycle Engine',
        latency: 'Асинхронные фоновые проходы',
        role: 'Переводит остывшие объекты в Warm/Glacier, удаляет просроченные версии и освобождает удалённые экстенты.',
        failure: 'Удаление экстента до завершения активного GET-запроса обрывает скачивание.',
        mitigation: 'Отложенное удаление с grace period (например, 24 часа) после пометки tombstone.'
      },
      witness: {
        title: 'Multipart Staging Store',
        latency: 'Атомарный коммит манифеста за < 30 мс',
        role: 'Учитывает загруженные части до вызова CompleteMultipartUpload; финальный объект собирается ссылкой в метаданных без копирования байтов.',
        failure: 'Гонка двух одновременных CompleteMultipartUpload для одного upload_id.',
        mitigation: 'Идемпотентный коммит через условную транзакцию в Metadata Index.'
      }
    };

    const insp = rootEl.querySelector('#blobInspector');
    const svgNodes = rootEl.querySelectorAll('#blobArchWidget .svg-node');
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
    renderNode('client');

    /* 2. Replication vs Erasure Coding Calculator */
    const ecPresets = {
      rep3: { k: 1, m: 2, pb: 20, afr: 2, rebuild: 8, cost: 12 },
      rs63: { k: 6, m: 3, pb: 20, afr: 2, rebuild: 12, cost: 12 },
      rs104: { k: 10, m: 4, pb: 20, afr: 2, rebuild: 14, cost: 12 },
      rs164: { k: 16, m: 4, pb: 50, afr: 2, rebuild: 18, cost: 12 }
    };

    const ecEls = {
      k: rootEl.querySelector('#ecData'),
      m: rootEl.querySelector('#ecParity'),
      pb: rootEl.querySelector('#ecUsablePB'),
      afr: rootEl.querySelector('#ecAfr'),
      rebuild: rootEl.querySelector('#ecRebuild'),
      cost: rootEl.querySelector('#ecCostTB'),
      kVal: rootEl.querySelector('#ecDataVal'),
      mVal: rootEl.querySelector('#ecParityVal'),
      pbVal: rootEl.querySelector('#ecUsablePBVal'),
      afrVal: rootEl.querySelector('#ecAfrVal'),
      rebuildVal: rootEl.querySelector('#ecRebuildVal'),
      costVal: rootEl.querySelector('#ecCostTBVal'),
      metrics: rootEl.querySelector('#ecMetrics'),
      verdict: rootEl.querySelector('#ecVerdict')
    };

    function recalcEc() {
      if (!ecEls.k) return;
      const k = Number(ecEls.k.value);
      const m = Number(ecEls.m.value);
      const usablePB = Number(ecEls.pb.value);
      const afrPct = Number(ecEls.afr.value);
      const rebuildH = Number(ecEls.rebuild.value);
      const costPerTB = Number(ecEls.cost.value);

      const n = k + m;
      const schemeName = k === 1 ? `${n}× Репликация` : `RS(${k}, ${m})`;
      ecEls.kVal.textContent = `${k} (${schemeName})`;
      ecEls.mVal.textContent = `${m} отказов`;
      ecEls.pbVal.textContent = `${usablePB} ПБ`;
      ecEls.afrVal.textContent = `${afrPct}% / год`;
      ecEls.rebuildVal.textContent = `${rebuildH} ч`;
      ecEls.costVal.textContent = `$${costPerTB} / ТБ`;

      const overhead = n / k;
      const rawPB = usablePB * overhead;
      const rep3RawPB = usablePB * 3;
      const monthlyCost = rawPB * 1024 * costPerTB;
      const rep3MonthlyCost = rep3RawPB * 1024 * costPerTB;
      const savingsPerYear = (rep3MonthlyCost - monthlyCost) * 12;

      // Markov birth-death approximation for annual stripe loss probability (independent failures):
      // lambda = AFR / 8760 (per hour), mu = 1 / rebuildH
      // Annual loss rate for a stripe losing m+1 out of n disks:
      // Rate ≈ (n * lambda) * ((n-1)*lambda / mu) * ... * ((n-m)*lambda / mu) * 8760
      // More accurately, with parallel recovery rate r_i ≈ mu:
      const lambdaH = (afrPct / 100) / 8760;
      const muH = 1 / Math.max(0.5, rebuildH);
      let hourlyLossRate = n * lambdaH;
      for (let lost = 1; lost <= m; lost++) {
        hourlyLossRate *= ((n - lost) * lambdaH) / (lost * muH);
      }
      const annualLossProb = Math.min(1, hourlyLossRate * 8760);
      const nines = annualLossProb <= 1e-18 ? 18 : Math.max(0, -Math.log10(annualLossProb));
      const ninesDisplay = nines >= 15 ? '> 15 девяток' : `${nines.toFixed(1)} девяток`;

      ecEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Коэффициент хранения</div>
          <div class="metric-value">${overhead.toFixed(2)}×</div>
          <div class="metric-hint">сырой объём: ${rawPB.toFixed(1)} ПБ (вместо ${rep3RawPB} ПБ)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Отказоустойчивость полосы</div>
          <div class="metric-value">до ${m} дисков</div>
          <div class="metric-hint">из ${n} дисков в полосе (${schemeName})</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Теоретическая Durability</div>
          <div class="metric-value">${ninesDisplay}</div>
          <div class="metric-hint">P(потери/год) ≈ ${annualLossProb.toExponential(1)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Экономия против 3× / год</div>
          <div class="metric-value" style="color: ${savingsPerYear >= 0 ? 'var(--emerald)' : 'var(--rose)'};">${savingsPerYear >= 0 ? '+' : ''}$${Math.round(savingsPerYear / 1000).toLocaleString('ru-RU')}K</div>
          <div class="metric-hint">месячный чек дисков: $${Math.round(monthlyCost / 1000).toLocaleString('ru-RU')}K</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Rebuild Read Amplification</div>
          <div class="metric-value">${k}×</div>
          <div class="metric-hint">нужно прочитать ${k} живых чанков ради 1</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Минимум доменов отказа</div>
          <div class="metric-value">${n} узлов</div>
          <div class="metric-hint">желательно ≥ ${m + 2} стоек / AZ</div>
        </div>
      `;

      const notes = [];
      if (k === 1) {
        notes.push(`При ${n}× репликации восстановление быстрое (читается 1 живая копия), но переплата за диски составляет ${((overhead - 1) * 100).toFixed(0)}%. Это хорошо для горячего буфера и мелких объектов, но дорого на ${usablePB} ПБ.`);
      } else {
        notes.push(`Схема RS(${k}, ${m}) экономит ${(rep3RawPB - rawPB).toFixed(1)} ПБ дисков (~$${Math.round(savingsPerYear / 1000).toLocaleString('ru-RU')}K/год) по сравнению с 3× репликацией.`);
      }
      if (k >= 12) {
        notes.push(`Учтите цену: при k=${k} починка одного диска тянет по сети ${k} блоков — при отказе стойки сеть захлебнётся. На таком k в продакшене переходят на Local Reconstruction Codes (LRC).`);
      }
      if (nines < 11) {
        notes.push(`Расчётная сохранность (${nines.toFixed(1)} девяток) ниже цели 11 девяток: добавьте блок чётности (m+1) или сократите время восстановления диска (${rebuildH} ч).`);
      } else {
        notes.push(`Независимая модель даёт ${ninesDisplay}, но в реальности потолок надёжности задают коррелированные отказы (стойки, прошивки, ошибки человека) и скорость bit-rot scrubbing.`);
      }

      ecEls.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['k', 'm', 'pb', 'afr', 'rebuild', 'cost'].forEach((id) => {
      if (ecEls[id]) ecEls[id].addEventListener('input', recalcEc);
    });
    rootEl.querySelectorAll('#ecPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = ecPresets[btn.dataset.preset];
        if (!p) return;
        ecEls.k.value = p.k;
        ecEls.m.value = p.m;
        ecEls.pb.value = p.pb;
        ecEls.afr.value = p.afr;
        ecEls.rebuild.value = p.rebuild;
        ecEls.cost.value = p.cost;
        recalcEc();
      });
    });
    recalcEc();

    /* 3. Level Tabs & Accordion */
    const tabsWidget = rootEl.querySelector('#blobLevelTabs');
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

    rootEl.querySelectorAll('#blobTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. Почему в Facebook Haystack и современных Blob Stores отказались от хранения миллиардов мелких картинок как отдельных файлов в ext4/XFS?',
        options: [
          'Linux не поддерживает имена файлов длиннее 32 байт',
          'Таблица inode и метаданных каталогов не влезает в RAM, поэтому чтение одного фото требует 3+ случайных обращений к диску вместо одного',
          'Файловые системы не умеют хранить JPEG',
          'ext4 не поддерживает контрольные суммы по HTTP'
        ],
        answer: 1,
        explanation: 'Упаковка мелких объектов в крупные append-only тома (volumes) с компактным индексом (volume_id, offset, size) сводит чтение к ровно одному pread() и экономит десятки гигабайт памяти метаданных.'
      },
      {
        q: '2. Компания хранит 40 ПБ бэкапов в 3× репликации (120 ПБ сырых дисков). Переход на Erasure Coding RS(10, 4) даст какой эффект?',
        options: [
          'Сырой объём упадёт со 120 ПБ до 56 ПБ, а отказоустойчивость вырастет с 2 до 4 одновременных отказов дисков, но вырастет сетевой трафик при восстановлении (10×)',
          'Сырой объём вырастет до 140 ПБ',
          'Отказоустойчивость снизится до 1 диска',
          'Перестанет работать Multipart Upload'
        ],
        answer: 0,
        explanation: 'RS(10, 4) имеет оверхед 14/10 = 1.4× (56 ПБ вместо 120 ПБ) и переживает 4 отказа (m=4) вместо 2 у 3× репликации. Главная плата — для починки 1 диска нужно прочитать 10 блоков.'
      },
      {
        q: '3. Зачем в объектном хранилище нужен фоновый процесс Data Scrubbing, если контрольная сумма уже проверяется при каждом GET-запросе клиента?',
        options: [
          'Чтобы сжимать видео на лету',
          'Холодные архивные объекты могут не читаться годами: за это время silent corruption (bit rot) успеет испортить больше m копий, и восстановить данные будет невозможно',
          'Чтобы ускорить LIST по префиксу',
          'Чтобы удалять незавершённые Multipart-загрузки'
        ],
        answer: 1,
        explanation: 'Scrubber выявляет и лечит деградировавшие биты до того, как число повреждённых блоков в полосе превысит m.'
      },
      {
        q: '4. Клиент загружает видео 10 ГБ через Multipart Upload (200 частей по 50 МБ) и вызывает CompleteMultipartUpload. Почему эта операция завершается за 40 мс, а не за 2 минуты?',
        options: [
          'Хранилище откладывает загрузку на ночь',
          'При Complete байты не склеиваются физически на диске — в индекс метаданных атомарно записывается манифест из ссылок на уже сохранённые части',
          'Видео сжимается до 10 МБ',
          'Complete лишь возвращает HTTP 202 без гарантии сохранения'
        ],
        answer: 1,
        explanation: 'Манифестный подход убирает 10 ГБ лишнего дискового I/O на финализации и обеспечивает атомарное появление объекта.'
      },
      {
        q: '5. Почему в S3-подобных хранилищах индекс метаданных шардируют по диапазонам ключей (range partitioning), а не чистым hash(key)?',
        options: [
          'Хеш-функции слишком медленные на CPU',
          'Range-шардирование позволяет выполнять LIST по префиксу (например, logs/2026-12/) чтением с 1–2 шардов вместо опроса всего кластера',
          'Хеширование несовместимо с Erasure Coding',
          'Range-шардирование гарантирует отсутствие горячих ключей'
        ],
        answer: 1,
        explanation: 'Операция LIST по префиксу требует лексикографического порядка ключей. Ценой этого является риск горячего диапазона при монотонных ключах, который решают авто-сплитом шардов.'
      },
      {
        q: '6. Команда настроила Lifecycle-правило: переносить все объекты старше 30 дней в S3 Glacier. В бакете 200 млн мелких JSON-логов по 3 КБ. Что произошло со счётом?',
        options: [
          'Счёт упал в 10 раз',
          'Счёт резко вырос из-за платы за переходы (per-object transition fee) и минимального накладного размера метаданных (40 КБ на каждый объект в Glacier)',
          'Glacier автоматически объединил файлы в один архив',
          'Ничего не изменилось'
        ],
        answer: 1,
        explanation: 'Холодные классы хранения рассчитаны на крупные объекты. Миллионы мелких файлов нужно предварительно компактировать в крупные Parquet/tar-архивы.'
      }
    ];

    const quizContainer = rootEl.querySelector('#blobQuizContainer');
    const quizResetBtn = rootEl.querySelector('#blobQuizReset');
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
