window.SD_LESSONS['26-design-pastebin'] = {
  lead: 'Pastebin похож на TinyURL только внешне: как только вместо 200-байтного URL в систему начинают загружать 10-мегабайтные дампы логов, хранение, сжатие, кэш и защита от утечки секретов меняют архитектуру.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы и оценка нагрузки</h2>
      <p>На первый взгляд Pastebin — тот же генератор коротких ключей, что и TinyURL. Разница прячется в размере полезной нагрузки. В TinyURL вся запись весит полкилобайта и спокойно лежит в строке реляционной базы. В Pastebin средний сниппет — 10 КБ, а тяжёлый стектрейс или дамп конфигурации — до 10 МБ. Попытка положить такие тексты в PostgreSQL быстро раздует WAL, выбьет горячие индексы из буферного пула RAM и парализует репликацию.</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Создание пасты:</strong> пользователь загружает текст (от пары байт до 10 МБ), опционально задаёт язык подсветки, видимость (public / unlisted / private), флаг «удалить после первого чтения» (burn-after-read) и TTL (10 минут, сутки, месяц, бессрочно).</li>
        <li><strong>Чтение пасты:</strong> получение сырого текста (<code>/raw/{key}</code>) или отрендеренной страницы по короткому ключу.</li>
        <li><strong>Удаление и истечение:</strong> автоматическое исчезновение после TTL и ручное удаление автором или модерацией (DMCA / утечка паролей).</li>
      </ul>

      <h3>Что выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Совместное редактирование в реальном времени (это отдельный класс систем уровня Google Docs).</li>
        <li>Полнотекстовый поиск по всем пастам в реальном времени (достаточно поиска по заголовкам публичных паст либо вынесенного асинхронного индекса).</li>
      </ul>

      <h3>Оценка масштаба</h3>
      <p>Возьмём масштаб крупного публичного сервиса: 1 млн новых паст в сутки, соотношение чтений к записям 10:1 (меньше, чем у TinyURL, потому что логи часто кидают в один тикет паре коллег), средний размер текста 10 КБ, максимум 10 МБ, срок хранения по умолчанию 1 год.</p>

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
              <td class="mono">10<sup>6</sup> / 86 400 ≈ 12 RPS · пик ~60 RPS</td>
              <td>Скромная частота записей, но важен объём входящего трафика при тяжёлых пастах.</td>
            </tr>
            <tr>
              <td><strong>Read QPS (средний / пик ×5)</strong></td>
              <td class="mono">12 × 10 = 120 RPS · пик ~600–5 000 RPS (вирусный дамп)</td>
              <td>Основной риск на чтении — не число запросов, а исходящий трафик (egress) при популярной пасте на 5 МБ.</td>
            </tr>
            <tr>
              <td><strong>Входящий / исходящий трафик</strong></td>
              <td class="mono">Write: 12 × 10 КБ ≈ 120 КБ/с · Read пик: 5 000 × 10 КБ ≈ 400 Мбит/с</td>
              <td>Если 5 000 человек одновременно откроют 5-мегабайтный дамп, это 200 Гбит/с — без CDN origin-серверы лягут мгновенно.</td>
            </tr>
            <tr>
              <td><strong>Хранилище текстов (1 год, сырое vs Zstd)</strong></td>
              <td class="mono">10<sup>6</sup> × 10 КБ × 365 ≈ 3.65 ТБ/год · после Zstd (~3.5×) ≈ 1 ТБ/год</td>
              <td>Исходный код и логи отлично жмутся (в 3–5 раз). Храним сжатые блобы в Object Storage (S3).</td>
            </tr>
            <tr>
              <td><strong>Метаданные (5 лет)</strong></td>
              <td class="mono">1.8×10<sup>9</sup> записей × 200 байт ≈ 360 ГБ (+ индексы ≈ 600 ГБ)</td>
              <td>Метаданные компактны: один кластер PostgreSQL с партиционированием по <code>created_at</code>/<code>expires_at</code> держит их годами.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">API, разделение метаданных и хранение текста</h2>
      <p>Главное решение в Pastebin — <strong>разделить метаданные и тело пасты</strong>. Метаданные (ключ, владелец, TTL, права доступа, ссылка на объект) живут в быстрой транзакционной БД, а сам текст — в объектном хранилище (S3 / GCS / MinIO), сжатый алгоритмом Zstd.</p>

      <pre><code>// Создание пасты (потоковая загрузка с лимитом 10 МБ на уровне API Gateway)
POST /v1/pastes
Headers: Content-Type: text/plain; charset=utf-8, Content-Encoding: zstd (опц.)
Query: ?ttl_sec=86400&amp;visibility=unlisted&amp;burn_after_read=false&amp;syntax=json
Response 201 Created:
{ "paste_key": "k9M2xP7", "url": "https://paste.io/k9M2xP7", "expires_at": "..." }

// Чтение метаданных + тела (или редирект на подписанный CDN URL для крупных файлов)
GET /v1/pastes/{paste_key}
GET /raw/{paste_key}
Headers: Accept-Encoding: zstd, br, gzip</code></pre>

      <h3>Схема БД и трюк с inline-порогом</h3>
      <p>Хранить 1,8 млрд файлов по 500 байт в S3 невыгодно: плата за операции <code>PUT</code>/<code>GET</code> и минимальный тарифицируемый размер объекта (например, в S3 Glacier/IA) съедает бюджет. На практике применяют <strong>гибридный порог (inline threshold)</strong>:</p>
      <ul>
        <li>Пасты меньше <strong>4 КБ</strong> (после сжатия Zstd — меньше ~1,5 КБ) можно писать прямо в отдельную таблицу/колонку KV-хранилища (или в бандлы/чанки вроде Haystack), экономя лишний сетевой поход в S3.</li>
        <li>Пасты от <strong>4 КБ до 10 МБ</strong> сжимаются Zstd и сохраняются в Object Storage по ключу <code>s3://pastes/yyyy/mm/dd/{hash_or_key}.zst</code>.</li>
      </ul>

      <pre><code>CREATE TABLE pastes_meta (
  paste_key        VARCHAR(16) PRIMARY KEY,
  content_hash     BYTEA NOT NULL,         -- SHA-256 несжатого текста
  storage_type     SMALLINT NOT NULL,      -- 0=inline, 1=object_store
  blob_uri         TEXT,                   -- путь в S3, если storage_type=1
  inline_body_zst  BYTEA,                  -- сжатое тело, если &lt;= 4 КБ
  raw_size_bytes   INT NOT NULL,
  stored_bytes     INT NOT NULL,
  visibility       SMALLINT NOT NULL,      -- 0=public, 1=unlisted, 2=private
  burn_after_read  BOOLEAN NOT NULL DEFAULT false,
  status           SMALLINT NOT NULL DEFAULT 0, -- 0=active, 1=burned, 2=takedown
  expires_at       TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Частичный индекс только по записям с конечным сроком жизни для фоновой чистки
CREATE INDEX idx_pastes_expires ON pastes_meta (expires_at)
  WHERE expires_at IS NOT NULL AND status = 0;</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура и калькулятор хранения / TTL</h2>
      <p>Поток чтения зависит от типа пасты. Обычные публичные и unlisted-пасты агрессивно кэшируются на CDN и в Redis (сразу в сжатом виде, чтобы не тратить CPU на повторное сжатие). Пасты с флагом <code>burn_after_read</code> и <code>private</code> <strong>никогда</strong> не попадают в публичный кэш: их отдаёт только origin после атомарной проверки в базе.</p>

      <div class="widget-card" id="pastebinDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура Pastebin: Blob Store, кэш, сканер секретов и TTL</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы увидеть его роль и сценарий отказа</div>
          </div>
          <span class="badge badge-emerald">Max Paste: 10 МБ · Zstd</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 310" role="img" aria-label="Схема архитектуры Pastebin">
              <defs>
                <marker id="arrow-26" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="106" y1="84" x2="146" y2="84" marker-end="url(#arrow-26)" />
                <line class="svg-arrow" x1="256" y1="84" x2="296" y2="84" marker-end="url(#arrow-26)" />
                <line class="svg-arrow" x1="406" y1="84" x2="446" y2="84" marker-end="url(#arrow-26)" />
                <!-- Paste Service to Redis / Meta DB / Object Storage / Scanner -->
                <path class="svg-arrow" d="M 566 64 L 600 64 L 600 44 L 628 44" marker-end="url(#arrow-26)" />
                <path class="svg-arrow" d="M 566 84 L 628 134" marker-end="url(#arrow-26)" />
                <path class="svg-arrow" d="M 566 104 L 600 104 L 600 226 L 628 226" marker-end="url(#arrow-26)" />
                <!-- Async paths -->
                <path class="svg-arrow" d="M 506 118 L 506 218" marker-end="url(#arrow-26)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 351 218 L 351 168 L 628 168" marker-end="url(#arrow-26)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="448" y1="250" x2="406" y2="250" marker-end="url(#arrow-26)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="52" width="96" height="64" rx="10" />
                <text class="node-label" x="58" y="79" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="58" y="97" text-anchor="middle">Web / CLI</text>
              </g>

              <g class="svg-node" data-node="cdn" tabindex="0">
                <rect x="148" y="52" width="108" height="64" rx="10" />
                <text class="node-label" x="202" y="79" text-anchor="middle">CDN / Edge</text>
                <text class="node-sub" x="202" y="97" text-anchor="middle">Public / Raw</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="298" y="52" width="108" height="64" rx="10" />
                <text class="node-label" x="352" y="79" text-anchor="middle">Gateway</text>
                <text class="node-sub" x="352" y="97" text-anchor="middle">10 МБ / Limits</text>
              </g>

              <g class="svg-node" data-node="pasteSvc" tabindex="0">
                <rect x="448" y="52" width="118" height="64" rx="10" />
                <text class="node-label" x="507" y="79" text-anchor="middle">Paste Service</text>
                <text class="node-sub" x="507" y="97" text-anchor="middle">Zstd + KGS</text>
              </g>

              <g class="svg-node" data-node="redis" tabindex="0">
                <rect x="630" y="14" width="196" height="62" rx="10" />
                <text class="node-label" x="728" y="40" text-anchor="middle">Redis Hot Cache</text>
                <text class="node-sub" x="728" y="58" text-anchor="middle">Meta + мелкие пасты</text>
              </g>

              <g class="svg-node" data-node="metadb" tabindex="0">
                <rect x="630" y="106" width="196" height="68" rx="10" />
                <text class="node-label" x="728" y="134" text-anchor="middle">Metadata DB (SQL)</text>
                <text class="node-sub" x="728" y="152" text-anchor="middle">TTL, права, burn-флаг</text>
              </g>

              <g class="svg-node" data-node="s3" tabindex="0">
                <rect x="630" y="202" width="196" height="68" rx="10" />
                <text class="node-label" x="728" y="230" text-anchor="middle">Object Storage (S3)</text>
                <text class="node-sub" x="728" y="248" text-anchor="middle">Сжатые блобы .zst</text>
              </g>

              <g class="svg-node" data-node="scanner" tabindex="0">
                <rect x="448" y="220" width="118" height="64" rx="10" />
                <text class="node-label" x="507" y="247" text-anchor="middle">Secret Scanner</text>
                <text class="node-sub" x="507" y="265" text-anchor="middle">DLP / Abuse</text>
              </g>

              <g class="svg-node" data-node="reaper" tabindex="0">
                <rect x="286" y="220" width="120" height="64" rx="10" />
                <text class="node-label" x="346" y="247" text-anchor="middle">TTL Reaper</text>
                <text class="node-sub" x="346" y="265" text-anchor="middle">Фоновая чистка</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="pastebinInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="pastebinCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор хранилища, сжатия Zstd и TTL для Pastebin</div>
            <div class="widget-subtitle">Оцените объём S3, число объектов, исходящий трафик и экономию от сжатия</div>
          </div>
          <span class="badge badge-accent">Симулятор Pastebin</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="pastebinPresets">
            <button type="button" class="preset-btn" data-preset="dev">Dev Team (50K/день)</button>
            <button type="button" class="preset-btn" data-preset="public">Public Pastebin (1M/день)</button>
            <button type="button" class="preset-btn" data-preset="logs">CI/CD Логи (5M/день, 60 КБ)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="pDaily">Новых паст в сутки</label>
                <span class="calc-field-val" id="pDailyVal"></span>
              </div>
              <input type="range" id="pDaily" min="50" max="5000" step="50" value="1000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="pSizeKb">Средний размер пасты (КБ)</label>
                <span class="calc-field-val" id="pSizeKbVal"></span>
              </div>
              <input type="range" id="pSizeKb" min="1" max="200" step="1" value="10" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="pTtlDays">Средний TTL жизни пасты (дней)</label>
                <span class="calc-field-val" id="pTtlDaysVal"></span>
              </div>
              <input type="range" id="pTtlDays" min="7" max="1095" step="7" value="365" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="pZstd">Степень сжатия Zstd (во сколько раз)</label>
                <span class="calc-field-val" id="pZstdVal"></span>
              </div>
              <input type="range" id="pZstd" min="1.5" max="6" step="0.5" value="3.5" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="pReadRatio">Соотношение Чтение : Запись</label>
                <span class="calc-field-val" id="pReadRatioVal"></span>
              </div>
              <input type="range" id="pReadRatio" min="2" max="50" step="2" value="10" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="pCdnHit">Доля попаданий в CDN кэш (%)</label>
                <span class="calc-field-val" id="pCdnHitVal"></span>
              </div>
              <input type="range" id="pCdnHit" min="0" max="95" step="5" value="75" />
            </div>
          </div>

          <div class="calc-metrics" id="pastebinMetrics"></div>
          <div class="calc-verdict" id="pastebinVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: TTL, дедупликация и защита от утечек</h2>

      <h3>1. Автоудаление по TTL: почему одного фонового джоба недостаточно</h3>
      <p>Удаление по сроку жизни состоит из трёх слоёв:</p>
      <ol>
        <li><strong>Ленивая проверка на чтении (Read-time enforcement):</strong> сервис сравнивает <code>expires_at &lt;= now()</code> и сразу возвращает <code>404/410</code>, даже если фоновый сборщик ещё не дошёл до этой записи.</li>
        <li><strong>Ограничение кэша по TTL:</strong> при записи пасты в Redis и в заголовке <code>Cache-Control: max-age</code> ставится <code>min(default_cache_ttl, expires_at - now())</code>. Иначе CDN продолжит отдавать просроченный сниппет.</li>
        <li><strong>Фоновая очистка (Reaper + S3 Lifecycle):</strong> воркер раз в несколько минут забирает пачками по 1 000 просроченных ключей из частичного индекса <code>idx_pastes_expires</code>, удаляет объекты в S3 через <code>DeleteObjects</code> (до 1 000 ключей за один HTTP-запрос, что в 1 000 раз дешевле поштучного удаления) и помечает строки удалёнными. Для стандартных пресетов TTL (1 день, 7 дней, 30 дней) можно раскладывать блобы по префиксам <code>ttl-7d/</code> и доверить физическую чистку встроенным правилам S3 Lifecycle.</li>
      </ol>

      <h3>2. Атомарный Burn-After-Read</h3>
      <p>Паста с флагом «удалить после первого чтения» ломается на конкурентных запросах, если сначала делать <code>SELECT</code>, а потом <code>UPDATE</code>: два клиента (или предпросмотр ссылки в Slack/Telegram плюс сам получатель) прочитают секрет одновременно. Рабочая схема:</p>
      <ul>
        <li>Операция чтения переводит статус атомарно: <code>UPDATE pastes_meta SET status = 1 WHERE paste_key = $1 AND status = 0 AND (expires_at IS NULL OR expires_at &gt; now()) RETURNING blob_uri, inline_body_zst;</code>. Только один запрос получит строку, все остальные получат <code>410 Gone</code>.</li>
        <li>Защита от ботов-превью: для <code>burn_after_read</code> страница <code>GET /{key}</code> не отдаёт текст сразу, а показывает кнопку «Показать один раз», которая делает <code>POST /v1/pastes/{key}/consume</code>. Так краулер превью мессенджера не «сожжёт» пасту раньше адресата.</li>
        <li>Заголовки ответа: <code>Cache-Control: no-store</code>, полное исключение из CDN и Redis.</li>
      </ul>

      <h3>3. Стоит ли дедуплицировать одинаковые пасты?</h3>
      <p>Идея content-addressed хранения (ключ в S3 = <code>SHA-256(content)</code>) заманчива: если 500 человек загрузили одинаковый конфиг или дамп ошибки, в S3 лежит одна копия. Но у неё два серьёзных побочных эффекта:</p>
      <ul>
        <li><strong>Гонка при удалении (Reference Counting):</strong> нельзя удалять объект в S3 при истечении одной пасты, пока на него ссылаются другие. Нужен счётчик ссылок или двухфазная сборка мусора (mark-and-sweep), что усложняет систему.</li>
        <li><strong>Приватность и side-channel:</strong> если клиентский дедуп проверяет хеш до загрузки, злоумышленник может угадать наличие чужого файла. Если делать дедуп только на сервере, при DMCA-блокировке или бане утечки нужно решать, удалять ли общий блоб у всех.</li>
      </ul>
      <p>Вывод уровня Staff: для обычного текста с Zstd хранение стоит копейки (~$20–25 за ТБ в месяц в S3). Дедупликация окупается только для крупных повторяющихся артефактов (например, дампов CI от 100 КБ), и то с отложенной сборкой мусора, а не синхронным подсчётом ссылок на горячем пути.</p>

      <h3>4. Защита от утечек секретов, XSS и злоупотреблений</h3>
      <ul>
        <li><strong>Секреты (API-ключи, приватные ключи, пароли):</strong> для публичных паст прогоняем регулярные выражения и детектор энтропии (аналог TruffleHog / GitHub Secret Scanning) на префиксе текста либо синхронно (если текст &lt; 64 КБ, занимает &lt; 2 мс), либо асинхронно через очередь. При обнаружении AWS-ключа или токена паста автоматически переводится в <code>private</code>, а провайдеру уходит уведомление об отзыве.</li>
        <li><strong>Безопасность рендеринга (XSS):</strong> никогда не отдавать сырую пасту с типом <code>text/html</code> на основном домене. Всегда выставлять <code>Content-Type: text/plain; charset=utf-8</code>, <code>X-Content-Type-Options: nosniff</code>, строгий CSP и разносить <code>/raw/</code> на отдельный изолированный домен (как <code>raw.githubusercontent.com</code>), чтобы исключить кражу cookies.</li>
        <li><strong>Антиспам и лимиты:</strong> потоковый приём тела запроса с немедленным обрывом соединения (HTTP 413), как только счётчик байтов превысил 10 МБ; квоты по объёму мегабайт в час на IP/аккаунт (не только по числу запросов).</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Сценарии отказов и 5 продакшен-ловушек</h2>
      <p>Как система ведёт себя при деградации зависимостей:</p>
      <ul>
        <li><strong>Недоступен Redis:</strong> чтение метаданных идёт в read-реплики PostgreSQL (включается singleflight на горячие ключи), а тяжёлые публичные пасты продолжает отдавать CDN.</li>
        <li><strong>Замедление S3:</strong> мелкие пасты (до 4 КБ inline) продолжают читаться и писаться без участия S3. Для крупных паст срабатывают таймауты и circuit breaker.</li>
        <li><strong>Остановка Secret Scanner:</strong> публичные пасты попадают в карантин (доступны только по прямой ссылке автору) либо помечаются флагом <code>scan_pending</code> для досканирования, чтобы не пропускать утечки в публичную ленту.</li>
      </ul>

      <div class="accordion-list" id="pastebinTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Хранение многомегабайтных текстов в PostgreSQL (TOAST и WAL bloat)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> текст складывают в колонку <code>TEXT</code>. PostgreSQL выносит длинные значения в TOAST, но каждый <code>INSERT</code> и <code>DELETE</code> прогоняет мегабайты через WAL, тормозит репликацию, раздувает резервные копии и забивает <code>shared_buffers</code>.</p>
            <p><strong>Защита:</strong> выносить всё крупнее 4 КБ в Object Storage (S3), оставляя в SQL только метаданные (200 байт на строку).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Утечка удалённой пасты из кэша CDN после DMCA или Burn-After-Read</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> автор удалил пасту со случайно вставленным паролем, запись исчезла из базы, но CDN продолжил отдавать её из кэша ещё 24 часа.</p>
            <p><strong>Защита:</strong> при любом удалении или takedown синхронно отправлять CDN Purge + <code>DEL</code> в Redis; для <code>private</code> и <code>burn_after_read</code> строго задавать <code>Cache-Control: no-store</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Сжигание» одноразовой пасты ботом предпросмотра мессенджера</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> вы кидаете коллеге в Slack ссылку на одноразовую пасту с паролем. SlackBot за полсекунды делает <code>GET</code> для генерации превью и сжигает пасту. Коллега открывает ссылку и видит 404.</p>
            <p><strong>Защита:</strong> никогда не менять состояние на <code>GET</code>-запросе. Для <code>burn_after_read</code> чтение и сжигание запускаются только через явный <code>POST</code> по нажатию кнопки пользователем.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Сырые пасты на основном домене и Stored XSS</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> пользователь заливает HTML/SVG-файл со скриптом, браузер выполняет его на домене <code>paste.io</code> и угоняет сессионные cookies залогиненных пользователей.</p>
            <p><strong>Защита:</strong> отдельный домен-песочница для сырого контента (<code>raw.paste-usercontent.net</code>), заголовок <code>X-Content-Type-Options: nosniff</code>, принудительный <code>text/plain</code> и <code>Content-Security-Policy: sandbox</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Зип-бомбы и OOM при чтении тела запроса в память целиком</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> клиент присылает сжатый <code>Content-Encoding: gzip</code> на 100 КБ, который на сервере распаковывается в 5 ГБ нулей и валит под по OOM.</p>
            <p><strong>Защита:</strong> ограничивать размер потока <strong>после</strong> декомпрессии (bounded reader на 10 МБ), стримить сжатые чанки напрямую в S3 без буферизации всего объекта в heap.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="pastebinLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина разбора Pastebin по инженерным грейдам</div>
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
            <p><strong>Решение:</strong> копирует архитектуру TinyURL и просто кладёт текст пасты в колонку <code>TEXT</code> в PostgreSQL. Для удаления запускает cron раз в час <code>DELETE FROM pastes WHERE expires_at &lt; now()</code>.</p>
            <p><strong>Пробелы:</strong> база захлебнётся на 10-мегабайтных пастах; нет CDN на исходящий трафик; истёкшие пасты видны до прогона cron; нет защиты от XSS и секретов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не учтена разница между 200 байтами URL и 10 МБ текста.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> разделяет метаданные (PostgreSQL/KV) и тела паст (S3), добавляет сжатие gzip/Zstd, CDN перед S3 для популярных публичных паст, KGS для генерации ключей, ленивую проверку TTL на чтении и фоновый reaper.</p>
            <p><strong>Сильные стороны:</strong> правильное разделение хранения, адекватные расчёты полосы и диска, рабочая схема TTL.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Для L6 стоит добавить тонкости S3-экономики, атомарного burn-after-read и безопасности.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Экономика и хранение:</strong> inline-порог (мелкие пасты &lt; 4 КБ в БД/KV, крупные в S3 со сжатием Zstd и хранением сжатого представления в кэше), пакетное удаление через <code>DeleteObjects</code> и префиксы S3 Lifecycle под популярные TTL.</p>
            <p><strong>2. Инварианты и гонки:</strong> атомарный <code>UPDATE ... RETURNING</code> + явный <code>POST</code> для <code>burn_after_read</code> (защита от ботов превью), обоснованный отказ от глобальной дедупликации из-за сложности ref-counting и рисков приватности.</p>
            <p><strong>3. Безопасность продакшена:</strong> отдельный sandbox-домен для <code>/raw</code> против XSS, bounded decompression против zip-бомб, DLP-сканер секретов для публичных паст и гарантированный CDN Purge при удалении.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Архитектура защищена от реальных атак, экономична по egress и предсказуема в эксплуатации.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по Pastebin</h2>
      <div class="widget-card" id="pastebinQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: сервис сниппетов</div>
            <div class="widget-subtitle">6 вопросов с продакшен-разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="pastebinQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="pastebinQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проработайте добавление версионирования (как GitHub Gist) поверх архитектуры Pastebin:</p>
      <ol>
        <li>Как хранить историю 20 правок одного 2-мегабайтного файла: полные снимки, обратные диффы (reverse deltas) или гибрид?</li>
        <li>Как обеспечить неизменяемый URL на конкретную ревизию (<code>/k9M2xP7/rev/3</code>) и максимальное кэширование на CDN?</li>
        <li>Как рассчитать, когда дешевле удалить всю историю, чем пересчитывать цепочку диффов?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Grokking Modern System Design Interview</strong> — глава «Design Pastebin».</li>
        <li><strong>Facebook Haystack Paper (OSDI 2010)</strong> — почему миллиарды мелких файлов убивают файловую систему и как их упаковывать.</li>
        <li><strong>Facebook Zstandard (Zstd) Benchmarks</strong> — сжатие текстовых логов и словарное сжатие для коротких сниппетов.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Diagram Inspector */
    const nodes = {
      client: {
        title: 'Клиент (Браузер / CLI)',
        latency: 'Зависит от размера пасты (10 КБ–10 МБ)',
        role: 'Загружает текст (возможно уже сжатый), запрашивает просмотр или сырой вывод, инициирует POST-сжигание для burn-after-read.',
        failure: 'Превью-боты в мессенджерах делают GET по ссылке сразу после отправки.',
        mitigation: 'Не менять состояние пасты на GET; использовать кнопку подтверждения с POST-запросом.'
      },
      cdn: {
        title: 'CDN / Edge Cache',
        latency: 'p50: 10–25 мс',
        role: 'Отдаёт популярные публичные и unlisted пасты с ближайшего PoP, снимая пиковый egress (десятки Гбит/с).',
        failure: 'Отдача просроченной или удалённой по DMCA пасты из-за длинного max-age.',
        mitigation: 'Ограничивать max-age остатком TTL, вызывать Purge API при удалении, ставить no-store для private и burn-after-read.'
      },
      gateway: {
        title: 'API Gateway / WAF',
        latency: 'p50: 2–5 мс',
        role: 'Жёстко ограничивает размер тела запроса (10 МБ), квотирует мегабайты в час на IP и маршрутизирует /raw на изолированный домен.',
        failure: 'Slowloris или загрузка zip-бомб исчерпывают воркеры и память.',
        mitigation: 'Таймауты на чтение тела, bounded decompression и rate limit по объёму данных.'
      },
      pasteSvc: {
        title: 'Paste Service (Stateless)',
        latency: 'p50: 10–30 мс (запись мелкой) · 50–150 мс (крупной)',
        role: 'Сжимает текст Zstd, решает inline vs Object Storage по порогу 4 КБ, проверяет TTL/права доступа, выдаёт ключи из пула KGS.',
        failure: 'Буферизация 10-мегабайтных тел в RAM при 500 одновременных загрузках (5 ГБ heap → OOM).',
        mitigation: 'Потоковая запись (streaming) из HTTP-запроса через Zstd-компрессор в S3 и ограничение конкурентности.'
      },
      redis: {
        title: 'Redis Hot Cache',
        latency: 'p50: 0.5–2 мс',
        role: 'Кэширует метаданные и сжатые тела популярных мелких паст (до 64 КБ) для быстрого ответа на origin.',
        failure: 'Один 10-мегабайтный популярный файл вытесняет тысячи мелких записей и забивает сетевой канал Redis.',
        mitigation: 'Ограничить максимальный размер кэшируемого в Redis значения (например, 64 КБ); крупные файлы кэширует только CDN.'
      },
      metadb: {
        title: 'Metadata DB (PostgreSQL + партиции)',
        latency: 'p50: 3–8 мс',
        role: 'Хранит paste_key, blob_uri, inline-тела ≤ 4 КБ, expires_at, visibility и атомарный статус burn_after_read.',
        failure: 'Раздутие таблицы мёртвыми кортежами из-за массовых DELETE просроченных паст.',
        mitigation: 'Партиционирование по времени создания/истечения и аккуратные батчи удаления с настройкой autovacuum.'
      },
      s3: {
        title: 'Object Storage (S3 / MinIO)',
        latency: 'p50: 20–60 мс (PUT/GET)',
        role: 'Надёжно хранит сжатые .zst блобы от 4 КБ до 10 МБ с 11 девятками сохранности и правилами Lifecycle.',
        failure: 'Осиротевшие блобы, если PUT в S3 прошёл, а запись метаданных в БД упала.',
        mitigation: 'Асинхронная сверка или префикс со статусом, плюс S3 Lifecycle cleanup для незавершённых загрузок.'
      },
      scanner: {
        title: 'Secret Scanner / DLP Pipeline',
        latency: 'Асинхронно 1–5 с (или < 2 мс синхронно для мелких)',
        role: 'Ищет API-ключи, приватные ключи и токены в публичных пастах, переводит утечки в карантин и уведомляет провайдеров.',
        failure: 'Сложные регулярки на 10-мегабайтном входе вызывают ReDoS (catastrophic backtracking).',
        mitigation: 'Использовать движок с линейным временем (RE2 / Rust regex) и жёсткие лимиты CPU на скан.'
      },
      reaper: {
        title: 'TTL Reaper (Фоновый сборщик)',
        latency: 'Фон, интервал 1–5 мин',
        role: 'Выбирает просроченные записи из частичного индекса, пакетно удаляет объекты в S3 (DeleteObjects по 1 000) и чистит БД.',
        failure: 'При массовом истечении миллионного батча джоб перегружает primary БД долгими транзакциями.',
        mitigation: 'Удаление маленькими батчами (по 500–1 000 строк) с паузами и лимитом IOPS.'
      }
    };

    const inspectorEl = rootEl.querySelector('#pastebinInspector');
    const svgNodes = rootEl.querySelectorAll('#pastebinDiagramWidget .svg-node');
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

    /* 2. Pastebin Storage / TTL Calculator */
    const dailyEl = rootEl.querySelector('#pDaily');
    const sizeEl = rootEl.querySelector('#pSizeKb');
    const ttlEl = rootEl.querySelector('#pTtlDays');
    const zstdEl = rootEl.querySelector('#pZstd');
    const readRatioEl = rootEl.querySelector('#pReadRatio');
    const cdnHitEl = rootEl.querySelector('#pCdnHit');
    const metricsEl = rootEl.querySelector('#pastebinMetrics');
    const verdictEl = rootEl.querySelector('#pastebinVerdict');

    function fmtStorage(gb) {
      if (gb >= 1024) return (gb / 1024).toFixed(2) + ' ТБ';
      if (gb >= 1) return gb.toFixed(1) + ' ГБ';
      return Math.round(gb * 1024) + ' МБ';
    }

    function recalcPastebin() {
      if (!dailyEl || !metricsEl) return;
      const dailyK = Number(dailyEl.value); // в тысячах
      const dailyCount = dailyK * 1000;
      const sizeKb = Number(sizeEl.value);
      const ttlDays = Number(ttlEl.value);
      const zstd = Number(zstdEl.value);
      const readRatio = Number(readRatioEl.value);
      const cdnHit = Number(cdnHitEl.value);

      rootEl.querySelector('#pDailyVal').textContent = dailyK >= 1000 ? `${(dailyK / 1000).toFixed(2)}M / день` : `${dailyK}K / день`;
      rootEl.querySelector('#pSizeKbVal').textContent = `${sizeKb} КБ`;
      rootEl.querySelector('#pTtlDaysVal').textContent = `${ttlDays} дн.`;
      rootEl.querySelector('#pZstdVal').textContent = `${zstd.toFixed(1)}×`;
      rootEl.querySelector('#pReadRatioVal').textContent = `${readRatio} : 1`;
      rootEl.querySelector('#pCdnHitVal').textContent = `${cdnHit}%`;

      // В установившемся режиме активных паст = dailyCount * ttlDays
      const activePastes = dailyCount * ttlDays;
      const rawGB = (activePastes * sizeKb) / (1024 * 1024);
      const compressedGB = rawGB / zstd;
      const metaGB = (activePastes * 250) / (1024 ** 3); // 250 байт на строку с индексами

      const writeQps = dailyCount / 86400;
      const readQps = writeQps * readRatio;
      const originReadQps = readQps * (1 - cdnHit / 100);
      const totalEgressMbps = (readQps * (sizeKb / zstd) * 8) / 1024;
      const originEgressMbps = totalEgressMbps * (1 - cdnHit / 100);

      // Примерная оценка стоимости S3 Standard (~$23/ТБ/мес) + экономия
      const monthlyS3Cost = (compressedGB / 1024) * 23;
      const savedPct = Math.round((1 - 1 / zstd) * 100);

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Активных паст в системе</div>
          <div class="metric-value">${activePastes >= 1e9 ? (activePastes / 1e9).toFixed(2) + ' млрд' : (activePastes / 1e6).toFixed(1) + ' млн'}</div>
          <div class="metric-hint">плато при TTL = ${ttlDays} дн.</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Тела в S3 (после Zstd ${zstd.toFixed(1)}×)</div>
          <div class="metric-value">${fmtStorage(compressedGB)}</div>
          <div class="metric-hint">сырой объём: ${fmtStorage(rawGB)} (экономия ${savedPct}%)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Метаданные в SQL</div>
          <div class="metric-value">${fmtStorage(metaGB)}</div>
          <div class="metric-hint">~250 байт/строка с индексами</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Write / Read QPS (средн.)</div>
          <div class="metric-value">${writeQps.toFixed(1)} / ${Math.round(readQps)}</div>
          <div class="metric-hint">до origin доходит ${Math.round(originReadQps)} read RPS</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Трафик с Origin (egress)</div>
          <div class="metric-value">${originEgressMbps >= 1000 ? (originEgressMbps / 1000).toFixed(2) + ' Гбит/с' : Math.round(originEgressMbps) + ' Мбит/с'}</div>
          <div class="metric-hint">общий сжатый egress: ${totalEgressMbps >= 1000 ? (totalEgressMbps / 1000).toFixed(2) + ' Гбит/с' : Math.round(totalEgressMbps) + ' Мбит/с'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка хранения в S3</div>
          <div class="metric-value">~$${Math.max(1, Math.round(monthlyS3Cost))}/мес</div>
          <div class="metric-hint">без учёта PUT/GET и egress</div>
        </div>
      `;

      const notes = [];
      if (sizeKb <= 4) {
        notes.push('Средняя паста ≤ 4 КБ: выгодно хранить её inline в сжатом виде в БД/KV (или бандлами), чтобы не переплачивать за миллиарды мелких PUT-операций в S3.');
      } else {
        notes.push(`При среднем размере ${sizeKb} КБ хранение в S3 со сжатием Zstd экономит ${savedPct}% диска и сетевого трафика.`);
      }
      if (metaGB > 500) {
        notes.push(`Метаданные (${fmtStorage(metaGB)}) превышают 500 ГБ: нужно партиционирование таблицы по времени (чтобы старые партиции сбрасывать целиком через DROP PARTITION) или шардирование по paste_key.`);
      } else {
        notes.push('Метаданные комфортно помещаются на одном кластере PostgreSQL (Primary + Read Replica).');
      }
      if (cdnHit < 50 && totalEgressMbps > 500) {
        notes.push('Низкий CDN hit при высоком egress резко увеличивает счёт за исходящий трафик из облака — кэшируйте публичные /raw ответы на Edge.');
      }
      verdictEl.innerHTML = `<strong>Архитектурный вывод:</strong> ${notes.join(' ')}`;
    }

    [dailyEl, sizeEl, ttlEl, zstdEl, readRatioEl, cdnHitEl].forEach((el) => {
      if (el) el.addEventListener('input', recalcPastebin);
    });
    const pastePresets = {
      dev: { daily: 50, size: 8, ttl: 180, zstd: 3.5, ratio: 8, cdn: 60 },
      public: { daily: 1000, size: 10, ttl: 365, zstd: 3.5, ratio: 10, cdn: 75 },
      logs: { daily: 5000, size: 60, ttl: 30, zstd: 5.0, ratio: 4, cdn: 40 }
    };
    rootEl.querySelectorAll('#pastebinPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = pastePresets[btn.dataset.preset];
        if (!p) return;
        dailyEl.value = p.daily;
        sizeEl.value = p.size;
        ttlEl.value = p.ttl;
        zstdEl.value = p.zstd;
        readRatioEl.value = p.ratio;
        cdnHitEl.value = p.cdn;
        recalcPastebin();
      });
    });
    recalcPastebin();

    /* 3. Accordion */
    rootEl.querySelectorAll('#pastebinTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#pastebinLevelsWidget');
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
        q: '1. Почему в Pastebin не стоит хранить тексты размером до 10 МБ прямо в основной таблице PostgreSQL?',
        options: [
          'PostgreSQL не умеет хранить строки длиннее 64 КБ',
          'В PostgreSQL нельзя включить сжатие',
          'Object Storage всегда имеет меньшую задержку p50, чем локальный NVMe в PostgreSQL',
          'Крупные блобы раздувают WAL, замедляют репликацию и бэкапы, а при чтении вымывают горячие индексы из буферного кэша RAM'
        ],
        answer: 3,
        explanation: 'PostgreSQL физически умеет хранить до 1 ГБ в поле (через TOAST), но на масштабе это дорого: WAL, репликация, vacuum и дорогие SSD вместо дешёвого Object Storage.'
      },
      {
        q: '2. Пользователь создал пасту с опцией «удалить после первого чтения» (burn-after-read) и отправил ссылку коллеге в Telegram. Коллега открывает её через 10 секунд и видит 410 Gone. Что произошло?',
        options: [
          'Бот предпросмотра Telegram сделал GET-запрос, чтобы показать сниппет, и сжёг пасту',
          'TTL в Redis истёк раньше времени',
          'Произошла коллизия Base62',
          'Сработала асинхронная чистка S3 Lifecycle'
        ],
        answer: 0,
        explanation: 'GET должен быть безопасным и идемпотентным. Для одноразовых паст GET отдаёт страницу с кнопкой, а фактическое чтение и атомарное сжигание происходят по явному POST.'
      },
      {
        q: '3. Как гарантировать, что истёкшая по TTL паста перестанет открываться ровно в указанную секунду, не перегружая базу постоянными DELETE?',
        options: [
          'Запускать DELETE по всей таблице каждую секунду',
          'Хранить все пасты только в Redis',
          'Комбинировать ленивую проверку expires_at <= now() на чтении (и ограничение TTL в кэше/CDN) с фоновой пакетной очисткой',
          'Запретить пользователям задавать TTL короче 7 дней'
        ],
        answer: 2,
        explanation: 'Ленивая проверка даёт мгновенную точность видимости, ограничение max-age защищает от выдачи из кэша, а фоновый reaper спокойно чистит диск пачками.'
      },
      {
        q: '4. В Pastebin приходит 500 000 паст в день по 300 байт и 500 000 паст по 50 КБ. Как оптимизировать хранение и число запросов к S3?',
        options: [
          'Все пасты класть в S3 — там хранение всегда дешевле',
          'Ввести inline-порог (например, ≤ 4 КБ после Zstd хранить прямо в БД/KV, а крупнее — в S3)',
          'Объединять все пасты всех пользователей в один общий файл в S3 и перезаписывать его при каждой вставке',
          'Отключить сжатие Zstd для экономии CPU'
        ],
        answer: 1,
        explanation: 'Для крошечных записей накладные расходы S3 PUT/GET и лишний сетевой хоп дороже хранения 150 сжатых байт inline рядом с метаданными.'
      },
      {
        q: '5. Почему сырой вывод пасты (/raw/{key}) стоит выносить на отдельный домен (например, raw.paste-usercontent.net)?',
        options: [
          'Чтобы обойти лимит DNS-записей',
          'Чтобы сэкономить на TLS-сертификатах',
          'Потому что CDN не умеет кэшировать пути с /raw/',
          'Чтобы изолировать origin браузера (Same-Origin Policy): даже если злоумышленник обойдёт заголовки и запустит скрипт, он не получит доступ к cookies основного домена'
        ],
        answer: 3,
        explanation: 'Изоляция пользовательского контента на отдельном домене вместе с nosniff и text/plain — стандартная защита (так же делает GitHub с raw.githubusercontent.com).'
      },
      {
        q: '6. Команда предлагает внедрить глобальную дедупликацию паст по SHA-256 в S3. Какая скрытая проблема усложнит систему сильнее всего?',
        options: [
          'Необходимость надёжного учёта ссылок (reference counting / GC), чтобы истечение TTL одной пасты не удалило общий объект у другой, плюс конфликты при DMCA/удалении',
          'SHA-256 слишком медленный для 10 КБ текста',
          'S3 не поддерживает имена объектов длиной 64 символа',
          'Zstd перестанет сжимать данные'
        ],
        answer: 0,
        explanation: 'Гонки между удалением и новым инкрементом счётчика ссылок — частый источник потери данных. Для дешёвого сжатого текста в S3 глобальная дедупликация редко окупает свою сложность.'
      }
    ];

    const quizContainer = rootEl.querySelector('#pastebinQuizContainer');
    const quizReset = rootEl.querySelector('#pastebinQuizReset');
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
