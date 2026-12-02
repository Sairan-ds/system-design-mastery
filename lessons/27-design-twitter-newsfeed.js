window.SD_LESSONS['27-design-twitter-newsfeed'] = {
  lead: 'В X (Twitter) обычный пользователь пишет пост для 200 подписчиков, а знаменитость — для 150 миллионов. Именно эта асимметрия графа определяет архитектуру ленты: гибридный fan-out, кэш лент в RAM и курсорную пагинацию.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы задачи и оценка нагрузки</h2>
      <p>Главная инженерная задача ленты новостей — за <code>p99 &lt; 200 мс</code> собрать свежие посты от сотен авторов, на которых подписан пользователь, в системе, где чтений на два порядка больше записей, а распределение подписчиков подчиняется степенному закону. Если делать простой SQL <code>JOIN</code> таблицы постов с таблицей подписок при каждом открытии ленты, база данных встанет на нескольких тысячах пользователей.</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Публикация поста (твита):</strong> текст до 280 символов (или длинные посты), ссылки на медиа (загружаются отдельно в Blob Store), ответы, репосты и цитаты.</li>
        <li><strong>Социальный граф:</strong> подписка (follow), отписка (unfollow), мьют и блокировка.</li>
        <li><strong>Домашняя лента (Home Timeline):</strong> посты подписок в хронологическом или ранжированном порядке с плавной прокруткой без дублей.</li>
        <li><strong>Лента профиля (User Timeline):</strong> посты конкретного автора.</li>
        <li><strong>Поиск и тренды:</strong> поиск свежих постов по ключевым словам/хештегам и витрина актуальных тем в реальном времени.</li>
      </ul>

      <h3>Что выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Обучение самих ML-моделей ранжирования (разберём только инфраструктуру подачи кандидатов и инференса в бюджет задержки).</li>
        <li>Личные сообщения (DM) и рекламный аукцион.</li>
      </ul>

      <h3>Оценка масштаба (уровень X / Twitter)</h3>
      <p>Возьмём 300 млн DAU, 500 млн новых постов в день, в среднем пользователь открывает ленту 10 раз в сутки (3 млрд чтений ленты в день), среднее число подписок ~200, но у крупных аккаунтов — от 1 млн до 150 млн подписчиков. Цель: <code>p99 &lt; 200 мс</code> на чтение ленты, eventual consistency доставки поста подписчикам до 5 секунд.</p>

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
              <td><strong>Публикация постов (Write QPS)</strong></td>
              <td class="mono">5×10<sup>8</sup> / 86 400 ≈ 5 800 RPS · пик ×5 ≈ 30 000 RPS</td>
              <td>Один узел SQL не выдержит запись: нужно шардирование хранилища постов (по <code>tweet_id</code> или <code>author_id</code>).</td>
            </tr>
            <tr>
              <td><strong>Чтение ленты (Read QPS)</strong></td>
              <td class="mono">3×10<sup>9</sup> / 86 400 ≈ 35 000 RPS · пик ×5 ≈ 175 000 RPS</td>
              <td>Каждый запрос должен отдавать 20–50 постов за &lt; 200 мс: без предвычисленного кэша лент (Redis) не обойтись.</td>
            </tr>
            <tr>
              <td><strong>Fan-out при чистом Push</strong></td>
              <td class="mono">5 800 постов/с × 200 подписчиков ≈ 1.16M записей в ленты/с</td>
              <td>В среднем приемлемо для кластера Redis, но один пост аккаунта с 50M подписчиков породит 50M записей разом!</td>
            </tr>
            <tr>
              <td><strong>Память под кэш лент (Home Timelines)</strong></td>
              <td class="mono">300M активных × 800 tweet_id × 16 байт ≈ 3.8 ТБ (с оверхедом Redis ~6–8 ТБ)</td>
              <td>Храним в кэше ленты только <strong>ID постов</strong> (Snowflake 8 байт + флаги), а тексты гидратируем отдельно. Иначе вместо 6 ТБ потребовалось бы 250+ ТБ RAM.</td>
            </tr>
            <tr>
              <td><strong>Хранилище текстов за 5 лет</strong></td>
              <td class="mono">5×10<sup>8</sup> × 365 × 5 × 500 Б ≈ 450 ТБ raw (с RF=3 ~1.4 ПБ)</td>
              <td>Распределённое шардированное хранилище (Manhattan / Cassandra / шардированный MySQL + RocksDB).</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">Модель данных, курсорная пагинация и API</h2>
      <p>В живой ленте, куда каждую секунду добавляются новые посты, классическая пагинация <code>OFFSET 20 LIMIT 20</code> сломана по определению. Пока пользователь читал первую страницу (посты #100..#81), сверху пришли 5 новых постов (#105..#101). При запросе второй страницы <code>OFFSET 20</code> база сдвинет окно и вернёт #85..#66 — пользователь увидит пять дубликатов. При удалении постов, наоборот, часть записей бесследно пропустится.</p>
      <p>Стандарт для лент — <strong>курсорная пагинация (keyset pagination)</strong> по k-сортируемому 64-битному <code>Snowflake ID</code> (<code>max_id</code> / <code>since_id</code> или непрозрачный <code>next_cursor</code> для ранжированной ленты).</p>

      <pre><code>// Публикация твита
POST /v1/tweets
Headers: Idempotency-Key: &lt;uuid&gt;
Body: { "text": "...", "media_ids": ["m_8291"], "reply_to_id": null }
Response 201: { "tweet_id": "1894021948102948864", "created_at": "..." }

// Чтение домашней ленты (курсорная пагинация)
GET /v1/timelines/home?limit=30&amp;cursor=eyJtYXhfaWQiOiIxODk0MDIx...&amp;mode=ranked
Response 200:
{
  "items": [ { "tweet_id": "...", "author": {...}, "text": "...", "metrics": {...} } ],
  "next_cursor": "eyJtYXhfaWQiOiIxODk0MDEy..."
}</code></pre>

      <h3>Схема хранения: посты, граф и кэш</h3>
      <pre><code>-- 1. Таблица постов (шардирована по tweet_id для точечной гидратации и/или по author_id для User Timeline)
CREATE TABLE tweets (
  tweet_id     BIGINT PRIMARY KEY,       -- Snowflake ID (содержит timestamp!)
  author_id    BIGINT NOT NULL,
  text         VARCHAR(4000) NOT NULL,
  media_ids    JSONB,
  reply_to_id  BIGINT,
  retweet_of   BIGINT,
  created_at   TIMESTAMPTZ NOT NULL
);

-- 2. Социальный граф (хранится в двух направленных проекциях, аналог FlockDB / TAO)
-- Шардировано по follower_id (вопрос: на кого подписан я?)
CREATE TABLE following (
  follower_id  BIGINT NOT NULL,
  followee_id  BIGINT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (follower_id, followee_id)
);
-- Шардировано по followee_id (вопрос: кому рассылать мой пост при fan-out?)
CREATE TABLE followers (
  followee_id  BIGINT NOT NULL,
  follower_id  BIGINT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (followee_id, follower_id)
);</code></pre>

      <p>В кэше Redis для каждого активного пользователя лежит упорядоченный список из последних ~800 записей (<code>ZSET</code> или компактный бинарный список <code>tweet_id</code> + <code>author_id</code>). Для неактивных пользователей (не заходили &gt; 14–30 дней) лента в RAM не поддерживается: при возвращении она пересобирается лениво через fan-out on read. Это срезает затраты на Redis в 3–5 раз.</p>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура и симулятор гибридного Fan-out</h2>
      <p>Ключевой выбор в Twitter — где делать тяжёлую работу: при публикации поста (Fan-out on Write / Push) или при открытии ленты (Fan-out on Read / Pull). Посмотрите на сквозную схему и проверьте экономику обеих стратегий в симуляторе ниже.</p>

      <div class="widget-card" id="twitterDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура X (Twitter): гибридный Fan-out, ранжирование и тренды</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы увидеть его нагрузку, риски и защиту</div>
          </div>
          <span class="badge badge-emerald">SLO Home Timeline: p99 &lt; 200 мс</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 340" role="img" aria-label="Архитектура ленты новостей X Twitter">
              <defs>
                <marker id="arrow-27" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Write path top -->
                <line class="svg-arrow" x1="100" y1="62" x2="140" y2="62" marker-end="url(#arrow-27)" />
                <line class="svg-arrow" x1="258" y1="62" x2="298" y2="62" marker-end="url(#arrow-27)" />
                <line class="svg-arrow" x1="414" y1="62" x2="454" y2="62" marker-end="url(#arrow-27)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="572" y1="62" x2="622" y2="62" marker-end="url(#arrow-27)" />
                <!-- Tweet Svc to Tweet Store -->
                <path class="svg-arrow" d="M 199 94 L 199 144" marker-end="url(#arrow-27)" />
                <!-- Fanout to Graph -->
                <path class="svg-arrow" d="M 513 94 L 513 144" marker-end="url(#arrow-27)" />
                <!-- Kafka to Search/Trends -->
                <path class="svg-arrow" d="M 356 94 L 356 268 L 454 268" marker-end="url(#arrow-27)" stroke-dasharray="4 4" />
                <!-- Read path bottom -->
                <path class="svg-arrow" d="M 55 94 L 55 268 L 140 268" marker-end="url(#arrow-27)" />
                <line class="svg-arrow" x1="258" y1="268" x2="298" y2="268" marker-end="url(#arrow-27)" />
                <!-- Timeline Svc reads Redis + Tweet Store + Celebrity -->
                <path class="svg-arrow" d="M 235 236 L 235 208" marker-end="url(#arrow-27)" />
                <path class="svg-arrow" d="M 258 250 L 680 250 L 680 96" marker-end="url(#arrow-27)" />
                <path class="svg-arrow" d="M 680 176 L 622 176" marker-end="url(#arrow-27)" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="30" width="90" height="64" rx="10" />
                <text class="node-label" x="55" y="57" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="55" y="75" text-anchor="middle">iOS / Web</text>
              </g>

              <g class="svg-node" data-node="tweetSvc" tabindex="0">
                <rect x="142" y="30" width="116" height="64" rx="10" />
                <text class="node-label" x="200" y="57" text-anchor="middle">Tweet Svc</text>
                <text class="node-sub" x="200" y="75" text-anchor="middle">Snowflake + Write</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="300" y="30" width="114" height="64" rx="10" />
                <text class="node-label" x="357" y="57" text-anchor="middle">Kafka Bus</text>
                <text class="node-sub" x="357" y="75" text-anchor="middle">Post Events</text>
              </g>

              <g class="svg-node" data-node="fanout" tabindex="0">
                <rect x="456" y="30" width="116" height="64" rx="10" />
                <text class="node-label" x="514" y="57" text-anchor="middle">Fan-out Workers</text>
                <text class="node-sub" x="514" y="75" text-anchor="middle">Push &lt; 100K</text>
              </g>

              <g class="svg-node" data-node="timelineCache" tabindex="0">
                <rect x="624" y="30" width="204" height="64" rx="10" />
                <text class="node-label" x="726" y="57" text-anchor="middle">Home Timeline Redis</text>
                <text class="node-sub" x="726" y="75" text-anchor="middle">~800 tweet_id на юзера</text>
              </g>

              <g class="svg-node" data-node="tweetStore" tabindex="0">
                <rect x="142" y="146" width="140" height="62" rx="10" />
                <text class="node-label" x="212" y="172" text-anchor="middle">Tweet Store + Cache</text>
                <text class="node-sub" x="212" y="190" text-anchor="middle">Manhattan / Shards</text>
              </g>

              <g class="svg-node" data-node="graph" tabindex="0">
                <rect x="456" y="146" width="164" height="62" rx="10" />
                <text class="node-label" x="538" y="172" text-anchor="middle">Social Graph Service</text>
                <text class="node-sub" x="538" y="190" text-anchor="middle">FlockDB / TAO</text>
              </g>

              <g class="svg-node" data-node="timelineSvc" tabindex="0">
                <rect x="142" y="236" width="116" height="64" rx="10" />
                <text class="node-label" x="200" y="263" text-anchor="middle">Timeline Mixer</text>
                <text class="node-sub" x="200" y="281" text-anchor="middle">Push + Celeb Pull</text>
              </g>

              <g class="svg-node" data-node="ranker" tabindex="0">
                <rect x="300" y="236" width="114" height="64" rx="10" />
                <text class="node-label" x="357" y="263" text-anchor="middle">ML Ranker</text>
                <text class="node-sub" x="357" y="281" text-anchor="middle">Scoring + Dedup</text>
              </g>

              <g class="svg-node" data-node="searchTrends" tabindex="0">
                <rect x="456" y="236" width="196" height="64" rx="10" />
                <text class="node-label" x="554" y="263" text-anchor="middle">Earlybird Search &amp; Trends</text>
                <text class="node-sub" x="554" y="281" text-anchor="middle">In-mem index + Streaming</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="twitterInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="fanoutSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор: Fan-out on Write vs Read vs Гибрид для селебрити</div>
            <div class="widget-subtitle">Сравните цену записи, лаг доставки и задержку чтения при разном пороге «звёздности»</div>
          </div>
          <span class="badge badge-accent">Симулятор Fan-out</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="fanoutPresets">
            <button type="button" class="preset-btn" data-preset="normal">Обычный день X</button>
            <button type="button" class="preset-btn" data-preset="worldcup">Финал ЧМ (пик селебрити)</button>
            <button type="button" class="preset-btn" data-preset="niche">Нишевая соцсеть (10M DAU)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="fPostQps">Новых постов в секунду (всего)</label>
                <span class="calc-field-val" id="fPostQpsVal"></span>
              </div>
              <input type="range" id="fPostQps" min="500" max="30000" step="500" value="6000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="fReadQps">Запросов домашней ленты в секунду</label>
                <span class="calc-field-val" id="fReadQpsVal"></span>
              </div>
              <input type="range" id="fReadQps" min="5000" max="200000" step="5000" value="35000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="fAvgFollowers">Среднее число подписчиков обычного автора</label>
                <span class="calc-field-val" id="fAvgFollowersVal"></span>
              </div>
              <input type="range" id="fAvgFollowers" min="50" max="2000" step="50" value="200" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="fCelebM">Подписчиков у топ-селебрити (млн)</label>
                <span class="calc-field-val" id="fCelebMVal"></span>
              </div>
              <input type="range" id="fCelebM" min="1" max="150" step="1" value="50" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="fThresholdK">Порог гибрида: от скольки подписчиков Pull (тыс.)</label>
                <span class="calc-field-val" id="fThresholdKVal"></span>
              </div>
              <input type="range" id="fThresholdK" min="10" max="1000" step="10" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="fFollowCelebs">Селебрити в подписках одного читателя</label>
                <span class="calc-field-val" id="fFollowCelebsVal"></span>
              </div>
              <input type="range" id="fFollowCelebs" min="1" max="40" step="1" value="8" />
            </div>
          </div>

          <div class="tabs-bar" id="fanoutStrategyBar" role="tablist">
            <button type="button" class="tab-btn" data-strat="push">Чистый Fan-out on Write (Push)</button>
            <button type="button" class="tab-btn" data-strat="pull">Чистый Fan-out on Read (Pull)</button>
            <button type="button" class="tab-btn active" data-strat="hybrid">Гибрид (Push + Pull для селебрити)</button>
          </div>

          <div class="calc-metrics" id="fanoutMetrics"></div>
          <div class="calc-verdict" id="fanoutVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: гибридный Fan-out, ранжирование и тренды</h2>

      <h3>1. Почему побеждает гибридная модель</h3>
      <ul>
        <li><strong>Fan-out on Write (Push):</strong> при публикации поста воркер берет список активных подписчиков и вставляет <code>tweet_id</code> в их списки в Redis. Чтение ленты происходит за один запрос <code>O(1)</code> к кэшу (10–20 мс). Но как только пост пишет звезда с 80 млн подписчиков, воркеры обязаны сделать 80 млн записей в Redis. Даже при скорости 1 млн записей/с доставка растянется на 80 секунд, а очередь забьёт доставку постов обычных людей (эффект «селебрити-пробки»).</li>
        <li><strong>Fan-out on Read (Pull):</strong> при публикации пост пишется только в таблицу/кэш самого автора. Но когда читатель открывает ленту, сервер должен вычитать последние посты от всех его 300 подписок и слить их в k-way merge. При 175 000 read QPS это десятки миллионов чтений в секунду и ужасный p99 из-за fan-out амплификации задержки.</li>
        <li><strong>Гибрид (Twitter / X):</strong> для авторов с числом подписчиков ниже порога (например, &lt; 100 000, это 99,9% пользователей) работает Push в кэш лент активных подписчиков. Для селебрити (&gt; 100 000 подписчиков) Push отключён: их свежие посты лежат в отдельном User Timeline кэше. При открытии ленты <code>Timeline Mixer</code> берет готовую Push-ленту читателя и за 1 параллельный MGET подмешивает посты тех 5–15 селебрити, на которых он подписан.</li>
      </ul>

      <h3>2. Сборка, дедупликация и ML-ранжирование за &lt; 200 мс</h3>
      <p>Современная лента X («Для вас») — не чистая хронология, а трёхступенчатая воронка, уложенная в строгий бюджет времени:</p>
      <ol>
        <li><strong>Candidate Generation (~30 мс):</strong> параллельно собираем ~1 500 кандидатов: ~50% из домашней ленты подписок (in-network: Push-кэш + Pull селебрити) и ~50% из рекомендаций (out-of-network: граф лайков, векторный поиск SimClusters / ANN).</li>
        <li><strong>Heavy Ranking (~70 мс):</strong> фичи пользователей и постов подтягиваются из Feature Store (Redis/Memcached), нейросеть предсказывает вероятности лайка, ответа, репоста и жалобы (<code>p_like</code>, <code>p_reply</code>, <code>p_report</code>) и вычисляет итоговый скор.</li>
        <li><strong>Filtering, Deduplication &amp; Hydration (~40 мс):</strong> убираем уже просмотренные посты (через Bloom Filter или короткий лог показов пользователя), дубликаты ретвитов одного и того же оригинала, мьюты/блокировки и посты одного автора подряд (author diversity), затем гидратируем тексты и счётчики батчем из Tweet Cache.</li>
      </ol>

      <h3>3. Поиск по твитам и тренды в реальном времени</h3>
      <p><strong>Поиск (Twitter Earlybird):</strong> классический Elasticsearch на диске не всегда успевает индексировать тысячи постов в секунду с поиском за секунду после публикации. В X используется инвертированный индекс в оперативной памяти (модифицированный Lucene): новые посты попадают в активный in-memory сегмент почти мгновенно (латентность индексации 1–5 секунд). Запрос идёт scatter-gather по временным шардам (сначала свежий кластер за последние 7 дней; архив дергают, только если пользователь долистал глубже).</p>
      <p><strong>Тренды (Trending Topics):</strong> наивный «топ хештегов за час» бесполезен — там вечно будут <code>#news</code> и <code>#music</code>. Тренд — это <strong>аномальный всплеск скорости упоминаний</strong> относительно базовой линии (например, z-score или отношение числа уникальных авторов за последние 5 минут к скользящему среднему за прошлую неделю). Поток постов из Kafka обрабатывается в Apache Flink/Storm с окнами скольжения (sliding windows), подсчётом уникальных авторов через HyperLogLog (чтобы один бот не накрутил 100 000 постов) и группировкой по региону/языку.</p>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Отказы, деградация и 5 продакшен-ловушек</h2>
      <p>В соцсети нельзя показывать пустой экран, даже если упал ML-ранжировщик или Redis:</p>
      <ul>
        <li><strong>Таймаут ML-ранжировщика (&gt; 80 мс):</strong> <code>Timeline Mixer</code> обрывает вызов и отдаёт ленту, отсортированную по простому хронологическому порядку (<code>tweet_id DESC</code>) или лёгкой эвристике. Пользователь почти не замечает сбоя.</li>
        <li><strong>Потеря шарда Home Timeline Redis:</strong> для пользователей этого шарда сервис автоматически переключается на Pull (читает последние посты 50 самых активных подписок из User Timeline кэша), ограничивая глубину слияния, чтобы не положить базу.</li>
        <li><strong>Перегрузка Kafka Fan-out во время громкого события:</strong> приоритетные очереди разделяют обычных пользователей и «полузвёзд» (10K–100K подписчиков), чтобы один всплеск не задерживал доставку всем.</li>
      </ul>

      <div class="accordion-list" id="twitterTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Эффект «селебрити-пробки» в очередях Fan-out</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> звезда с 60M подписчиков публикует пост и попадает в общий конвейер Push. Воркеры заняты 60 миллионами записей несколько минут; посты всех остальных пользователей стоят в очереди.</p>
            <p><strong>Защита:</strong> динамический порог гибрида (например, &gt; 50–100K подписчиков автоматически переводятся в Pull), а также раздельные топики Kafka для мелких (&lt; 5K) и средних (5K–100K) авторов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Дубликаты и «перепрыгивание» постов из-за OFFSET пагинации</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> клиент запрашивает <code>page=2</code> через <code>OFFSET 30</code>. Пока пользователь читал первую страницу, в ленту досыпалось 12 новых постов — на второй странице те же 12 постов появляются повторно.</p>
            <p><strong>Защита:</strong> курсорная пагинация по <code>max_id</code> (для хронологической ленты) или непрозрачный серверный курсор + короткий набор уже показанных ID (seen set) для ранжированной ленты.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Хранение лент «мёртвых душ» в дорогом Redis</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> из 1 млрд зарегистрированных аккаунтов реально заходят 250–300 млн. Рассылать каждый пост в кэш неактивных аккаунтов — значит жечь 75% IOPS и терабайты RAM впустую.</p>
            <p><strong>Защита:</strong> ставить TTL (например, 14–30 дней без активности) на ленту в Redis и проверять флаг активности перед Push. Если человек вернулся через полгода, его первую ленту соберёт Pull-ветка.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Удаление твита или отписка после того, как ID уже разосланы по миллионам лент</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> автор удалил пост или вы отписались от него, но <code>tweet_id</code> уже лежит в тысячах списков Redis. Чистить все ленты синхронно дорого и медленно.</p>
            <p><strong>Защита:</strong> фильтровать на этапе гидратации (read-time filtering). Если пост удалён, Tweet Store вернёт tombstone/404, и <code>Timeline Mixer</code> молча выкинет его из выдачи. Аналогично для мьютов и свежих отписок — проверка по списку <code>muted/unfollowed</code> при сборке ответа.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Горячий шард в Tweet Store и счётчиках лайков на вирусном посте</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> один резонансный пост гидратируется в 100 000 лент в секунду и одновременно получает 30 000 лайков в секунду. Его шард в БД и Redis уходит в 100% CPU.</p>
            <p><strong>Защита:</strong> для чтения тела поста — локальный L1-кэш на узлах гидратации (твиты почти неизменяемы). Для счётчиков лайков и ретвитов — шардированные счётчики и асинхронная агрегация через Kafka (урок 24).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="twitterLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на задачу Twitter / X на разных уровнях</div>
            <div class="widget-subtitle">Переключайте грейды, чтобы увидеть критерии оценки</div>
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
            <p><strong>Решение:</strong> таблицы <code>users</code>, <code>follows</code>, <code>tweets</code> в PostgreSQL. При открытии ленты выполняется <code>SELECT * FROM tweets WHERE author_id IN (SELECT followee_id FROM follows WHERE follower_id = $1) ORDER BY created_at DESC LIMIT 20 OFFSET 20</code>.</p>
            <p><strong>Пробелы:</strong> запрос рухнет уже на десятках тысяч пользователей, OFFSET даёт дубли, нет понимания fan-out и кэширования лент.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> база для учебного проекта, но не масштабируемая архитектура.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> разделяет Push и Pull, предлагает гибрид для селебрити (&gt; 100K подписчиков), хранит в Redis списки <code>tweet_id</code> (Snowflake) и отдельно гидратирует тексты, заменяет OFFSET на курсорную пагинацию, выносит поиск и тренды через Kafka.</p>
            <p><strong>Сильные стороны:</strong> решена главная проблема графа, грамотно сэкономлена RAM в Redis, нет дублей при пагинации.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Для L6 нужно докрутить неактивных пользователей, деградацию ранжирования, консистентность удалений и экономику памяти.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Управление перекосом и RAM:</strong> отключение Push для неактивных читателей (&gt; 14–30 дней), раздельные очереди Kafka для мелких и средних авторов (изоляция задержки доставки), L1-кэш гидратации для вирусных постов.</p>
            <p><strong>2. Консистентность на чтении:</strong> не пытается синхронно вычищать миллионы Redis-лент при удалении твита, мьюте или отписке — решает фильтрацией при гидратации + асинхронной зачисткой.</p>
            <p><strong>3. Ранжирование и отказоустойчивость:</strong> чёткий бюджет 200 мс (кандидаты 30 мс → фичи + ML 70 мс → фильтры и гидратация 40 мс), фолбэк с ML на хронологию по таймауту, подсчёт трендов через аномалию уникальных авторов (HyperLogLog) против бот-накруток.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff+. Продуманы экономика железа, деградация без пустого экрана и реальные граничные случаи продакшена.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по X / Twitter</h2>
      <div class="widget-card" id="twitterQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: лента новостей на масштабе</div>
            <div class="widget-subtitle">6 вопросов с продакшен-разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="twitterQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="twitterQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и разберите три усложнения для архитектуры X:</p>
      <ol>
        <li>Что происходит, когда автор пересекает порог в 100 000 подписчиков (становится селебрити) или падает ниже него? Как перевести его из Push в Pull без потери постов в лентах подписчиков?</li>
        <li>Пользователь только что подписался на нового обычного автора (не селебрити). Как показать последние 10 постов этого автора в домашней ленте сразу, не дожидаясь следующего поста?</li>
        <li>Как спроектировать кнопку «Показать 14 новых постов» сверху ленты без постоянного опроса сервера каждые 2 секунды от 300M клиентов?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Raffi Krikorian (Twitter Engineering) — «Timelines at Scale» (QCon)</strong> — классический доклад о Home Timeline Redis, гибридном fan-out и неактивных пользователях.</li>
        <li><strong>Twitter Engineering — «Earlybird: Real-Time Search at Twitter» (VLDB 2012)</strong> — устройство in-memory инвертированного индекса.</li>
        <li><strong>X Open-Source Recommendation Algorithm (GitHub, 2023)</strong> — конвейер Home Mixer: Candidate Sourcing, Heavy Ranker и Filtering.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Diagram Inspector */
    const nodes = {
      client: {
        title: 'Клиент (iOS / Android / Web)',
        latency: 'Бюджет E2E: < 400 мс (сервер < 200 мс)',
        role: 'Отправляет новые посты с Idempotency-Key и запрашивает ленту по курсору; кэширует последнюю загруженную ленту локально.',
        failure: 'Повторная отправка твита при обрыве мобильной сети создаёт дубликаты поста.',
        mitigation: 'Клиентский UUID в Idempotency-Key с дедупликацией в Tweet Service на 10 минут.'
      },
      tweetSvc: {
        title: 'Tweet Service (Write Path)',
        latency: 'p50: 15–30 мс · p99: < 80 мс',
        role: 'Генерирует 64-битный Snowflake ID, сохраняет пост в Tweet Store и публикует событие в Kafka (через Outbox).',
        failure: 'Узкое место при записи медиафайлов вместе с текстом.',
        mitigation: 'Медиа загружается заранее напрямую в Blob Store, а Tweet Service принимает только media_ids.'
      },
      kafka: {
        title: 'Kafka Event Bus',
        latency: 'Асинхронно, p99 доставки < 2 с',
        role: 'Развязывает публикацию поста от fan-out по лентам, индексации поиска, расчёта трендов и пуш-уведомлений.',
        failure: 'Всплеск постов на мировом событии забивает общий топик и задерживает доставку.',
        mitigation: 'Раздельные топики по тирам авторов (обычные / средние) и приоритетная обработка свежих событий.'
      },
      fanout: {
        title: 'Fan-out Workers',
        latency: 'p99 доставки для < 100K подписчиков: 1–5 с',
        role: 'Запрашивают список активных подписчиков из Social Graph и пайплайнят вставку tweet_id в Home Timeline Redis.',
        failure: 'Селебрити-аккаунт попадает в Push-очередь и блокирует воркеров на минуты.',
        mitigation: 'Проверка флага is_celebrity (порог ~100K): для звёзд Push пропускается, обновляется только их User Timeline кэш.'
      },
      timelineCache: {
        title: 'Home Timeline Redis Cluster',
        latency: 'p50: 1–3 мс · p99: < 12 мс',
        role: 'Хранит до ~800 последних tweet_id для каждого активного пользователя (6–8 ТБ RAM на кластер).',
        failure: 'Отказ шарда или вытеснение памяти при росте базы неактивных аккаунтов.',
        mitigation: 'TTL 14–30 дней на неактивные ленты; при промахе или отказе шарда — фолбэк на ограниченный Pull.'
      },
      tweetStore: {
        title: 'Tweet Store + Hydration Cache',
        latency: 'p50: 2–6 мс (из кэша) · 15–30 мс (БД)',
        role: 'Хранит тексты, метаданные и индекс User Timeline. Отдаёт батчи по 50–200 tweet_id для гидратации ленты.',
        failure: 'Вирусный твит создаёт горячий ключ на одном шарде при массовой гидратации.',
        mitigation: 'L1-кэш неизменяемых тел твитов прямо на узлах Timeline Mixer + многоуровневый Memcached/Redis.'
      },
      graph: {
        title: 'Social Graph Service (FlockDB / TAO)',
        latency: 'p50: 2–5 мс',
        role: 'Хранит две проекции рёбер (following и followers), а также списки mute/block и флаг celebrity.',
        failure: 'Чтение 500 000 подписчиков одним запросом вызывает таймаут и OOM.',
        mitigation: 'Курсорная выборка подписчиков страницами по 5 000 и кэширование списка подписок на селебрити для читателя.'
      },
      timelineSvc: {
        title: 'Timeline Mixer (Read Orchestrator)',
        latency: 'Бюджет: < 200 мс p99',
        role: 'Читает Push-ленту из Redis, параллельно подтягивает свежие посты селебрити-подписок (Pull), отправляет кандидатов в Ranker, фильтрует удалённые/мьюты и гидратирует.',
        failure: 'Долгий ответ одного из подсервисов (Ranker или Pull селебрити) ломает p99 всей ленты.',
        mitigation: 'Жёсткие дедлайны на каждый шаг: при таймауте Ranker — отдача хронологической ленты.'
      },
      ranker: {
        title: 'ML Ranker + Feature Store',
        latency: 'Бюджет: 50–80 мс',
        role: 'Оценивает ~1 000–1 500 кандидатов (in-network + рекомендации) на GPU/CPU-пулах и применяет правила разнообразия авторов.',
        failure: 'Перегрузка инференса при пике трафика.',
        mitigation: 'Динамическое сокращение числа кандидатов (с 1 500 до 300) и деградация к лёгкой модели или хронологии.'
      },
      searchTrends: {
        title: 'Earlybird Search & Real-Time Trends',
        latency: 'Индексация: 1–5 с · Поиск: < 100 мс',
        role: 'In-memory инвертированный индекс для мгновенного поиска и потоковый расчёт аномалий (z-score + HLL уникальных авторов) для трендов.',
        failure: 'Бот-ферма массово постит один хештег и выводит спам в тренды.',
        mitigation: 'Подсчёт уникальных верифицированных/взвешенных авторов (HyperLogLog + антиспам-скор), а не сырого числа упоминаний.'
      }
    };

    const inspectorEl = rootEl.querySelector('#twitterInspector');
    const svgNodes = rootEl.querySelectorAll('#twitterDiagramWidget .svg-node');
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

    /* 2. Fan-out Hybrid Cost Simulator */
    const postQpsEl = rootEl.querySelector('#fPostQps');
    const readQpsEl = rootEl.querySelector('#fReadQps');
    const avgFolEl = rootEl.querySelector('#fAvgFollowers');
    const celebMEl = rootEl.querySelector('#fCelebM');
    const threshKEl = rootEl.querySelector('#fThresholdK');
    const followCelebsEl = rootEl.querySelector('#fFollowCelebs');
    const metricsEl = rootEl.querySelector('#fanoutMetrics');
    const verdictEl = rootEl.querySelector('#fanoutVerdict');
    const stratBtns = rootEl.querySelectorAll('#fanoutStrategyBar .tab-btn');
    let strat = 'hybrid';

    function fmtRate(n) {
      if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M/с';
      if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K/с';
      return Math.round(n) + '/с';
    }

    function recalcFanout() {
      if (!postQpsEl || !metricsEl) return;
      const postQps = Number(postQpsEl.value);
      const readQps = Number(readQpsEl.value);
      const avgFol = Number(avgFolEl.value);
      const celebFol = Number(celebMEl.value) * 1e6;
      const thresh = Number(threshKEl.value) * 1e3;
      const followCelebs = Number(followCelebsEl.value);

      rootEl.querySelector('#fPostQpsVal').textContent = `${postQps.toLocaleString('ru-RU')} постов/с`;
      rootEl.querySelector('#fReadQpsVal').textContent = `${(readQps / 1000).toFixed(0)}K чтений/с`;
      rootEl.querySelector('#fAvgFollowersVal').textContent = `${avgFol}`;
      rootEl.querySelector('#fCelebMVal').textContent = `${celebMEl.value}M`;
      rootEl.querySelector('#fThresholdKVal').textContent = `${threshKEl.value}K`;
      rootEl.querySelector('#fFollowCelebsVal').textContent = `${followCelebs} акк.`;

      // Условный активный коэффициент подписчиков = 40%
      const activeRatio = 0.4;
      let redisWritesPerSec = 0;
      let celebDeliverySec = 0;
      let readSubqueriesPerReq = 1;
      let readP99Ms = 25;
      let redisOpsRead = 0;

      if (strat === 'push') {
        // 1 пост селебрити каждые ~20 секунд + обычные посты
        const avgCelebWriteLoad = (celebFol * activeRatio) / 20;
        redisWritesPerSec = postQps * avgFol * activeRatio + avgCelebWriteLoad;
        // Доставка одного поста селебрити при пуле воркеров 500K ops/s
        celebDeliverySec = (celebFol * activeRatio) / 500_000;
        readSubqueriesPerReq = 1;
        readP99Ms = 35;
        redisOpsRead = readQps * 2;
      } else if (strat === 'pull') {
        redisWritesPerSec = postQps; // только в User Timeline автора
        celebDeliverySec = 0.2;
        readSubqueriesPerReq = Math.max(20, Math.round(avgFol));
        // Tail latency amplification на fan-out
        readP99Ms = Math.min(2500, Math.round(40 + readSubqueriesPerReq * 2.2));
        redisOpsRead = readQps * readSubqueriesPerReq;
      } else {
        // Hybrid: чем выше порог thresh, тем больше средних/крупных авторов уходит в Push (растёт нагрузка записи и лаг пограничного автора),
        // и тем меньше аккаунтов приходится добирать через Pull на чтении (падает readP99Ms)
        const threshK = Number(threshKEl.value);
        const semiCelebExtraFol = Math.round(Math.pow(threshK, 0.72) * 3.2);
        const effectivePushFol = avgFol + semiCelebExtraFol;
        redisWritesPerSec = postQps * effectivePushFol * activeRatio;
        // Лаг доставки пограничного автора на уровне самого порога thresh
        celebDeliverySec = Math.max(0.3, (thresh * activeRatio) / 500_000);
        // Эффективное число Pull-подписок падает при росте порога
        const effectivePullCelebs = Math.max(1, Math.round(followCelebs * Math.pow(100 / threshK, 0.35)));
        readSubqueriesPerReq = 1 + effectivePullCelebs;
        readP99Ms = Math.round(35 + effectivePullCelebs * 4.8);
        redisOpsRead = readQps * readSubqueriesPerReq;
      }

      const estRedisNodes = Math.max(4, Math.ceil((redisWritesPerSec + redisOpsRead) / 100_000));

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Записей в кэш лент (Fan-out)</div>
          <div class="metric-value">${fmtRate(redisWritesPerSec)}</div>
          <div class="metric-hint">учитывая 40% активных читателей</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">${strat === 'hybrid' ? 'Макс. лаг Push-автора у порога' : 'Лаг поста топ-селебрити (' + celebMEl.value + 'M)'}</div>
          <div class="metric-value">${celebDeliverySec >= 1 ? celebDeliverySec.toFixed(1) + ' с' : '< 1 с'}</div>
          <div class="metric-hint">${strat === 'hybrid' ? 'селебрити > ' + threshKEl.value + 'K идут через Pull (< 1 с)' : 'до появления в лентах'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Подзапросов на 1 открытие ленты</div>
          <div class="metric-value">${readSubqueriesPerReq}</div>
          <div class="metric-hint">${strat === 'push' ? '1 чтение из Redis' : strat === 'pull' ? 'все подписки (k-way merge)' : '1 Push-лента + ' + (readSubqueriesPerReq - 1) + ' Pull-селебрити'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка p99 сборки ленты</div>
          <div class="metric-value">${readP99Ms} мс</div>
          <div class="metric-hint">цель SLO: &lt; 200 мс</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Суммарная нагрузка на кэш (R+W)</div>
          <div class="metric-value">${fmtRate(redisWritesPerSec + redisOpsRead)}</div>
          <div class="metric-hint">операций чтения и записи</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка узлов кэша (по IOPS)</div>
          <div class="metric-value">~${estRedisNodes} шардов</div>
          <div class="metric-hint">при ~100K ops/s на узел</div>
        </div>
      `;

      let verdict = '';
      if (strat === 'push') {
        verdict = `Чистый Push даёт быстрое чтение (${readP99Ms} мс), но один пост звезды с ${celebMEl.value}M подписчиков создаёт шторм из ${(celebFol * activeRatio / 1e6).toFixed(1)}M записей и лаг ${celebDeliverySec.toFixed(1)} с, тормозя остальных авторов.`;
      } else if (strat === 'pull') {
        verdict = `Чистый Pull снимает шторм записи, но ${readSubqueriesPerReq} подзапросов на каждое из ${(readQps / 1000).toFixed(0)}K чтений/с взрывают нагрузку до ${fmtRate(redisOpsRead)} и ломают SLO (p99 ~${readP99Ms} мс).`;
      } else {
        verdict = `Гибрид с порогом ${threshKEl.value}K удерживает p99 на уровне ~${readP99Ms} мс (${readP99Ms <= 200 ? 'в пределах SLO' : 'выше SLO — поднимите порог или кэшируйте агрегат'}) и ограничивает запись на уровне ${fmtRate(redisWritesPerSec)} без пробок от топ-селебрити.`;
      }
      verdictEl.innerHTML = `<strong>Вывод симулятора:</strong> ${verdict}`;
    }

    [postQpsEl, readQpsEl, avgFolEl, celebMEl, threshKEl, followCelebsEl].forEach((el) => {
      if (el) el.addEventListener('input', recalcFanout);
    });
    stratBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        strat = btn.dataset.strat;
        stratBtns.forEach((b) => b.classList.toggle('active', b === btn));
        recalcFanout();
      });
    });
    const fPresets = {
      normal: { p: 6000, r: 35000, a: 200, c: 50, t: 100, fc: 8 },
      worldcup: { p: 25000, r: 160000, a: 300, c: 120, t: 50, fc: 15 },
      niche: { p: 1000, r: 15000, a: 120, c: 3, t: 50, fc: 4 }
    };
    rootEl.querySelectorAll('#fanoutPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = fPresets[btn.dataset.preset];
        if (!p) return;
        postQpsEl.value = p.p;
        readQpsEl.value = p.r;
        avgFolEl.value = p.a;
        celebMEl.value = p.c;
        threshKEl.value = p.t;
        followCelebsEl.value = p.fc;
        recalcFanout();
      });
    });
    recalcFanout();

    /* 3. Accordion */
    rootEl.querySelectorAll('#twitterTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#twitterLevelsWidget');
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
        q: '1. Почему в кэше домашних лент (Home Timeline Redis) хранят только 64-битные tweet_id (и мета-флаги), а не полные JSON-объекты постов?',
        options: [
          'Один твит дублируется в сотнях и тысячах лент: хранение полных тел увеличило бы расход RAM в десятки раз и сломало бы обновление счётчиков лайков и правок',
          'Redis не поддерживает строки длиннее 64 байт',
          'Потому что JSON нельзя сжимать',
          'Чтобы усложнить гидратацию на клиенте'
        ],
        answer: 0,
        explanation: 'Хранение ссылок (ID) экономит десятки и сотни терабайт RAM, а гидратация из общего Tweet Cache сразу подставляет актуальные счётчики и скрывает удалённые посты.'
      },
      {
        q: '2. Аккаунт с 90 млн подписчиков публикует пост. Какая стратегия доставки сработает в гибридной архитектуре X?',
        options: [
          'Синхронный INSERT в 90 млн списков Redis до возврата HTTP 201 автору',
          'Пост рассылается только 1 000 случайных подписчиков',
          'Пост рассылается через WebSocket всем 300 млн пользователей',
          'Пост пишется в Tweet Store и User Timeline кэш автора; в домашние ленты подписчиков он подмешивается на чтении (Fan-out on Read)'
        ],
        answer: 3,
        explanation: 'Push для аккаунта-миллионника забивает воркеров и Redis на минуты. Pull на чтении доставляет его посты мгновенно и без шторма записи.'
      },
      {
        q: '3. Пользователь прокручивает живую ленту вниз. Почему SQL-запрос с LIMIT 20 OFFSET 40 выдаёт дубликаты уже прочитанных постов?',
        options: [
          'Из-за бага в планировщике PostgreSQL',
          'Пока пользователь читал предыдущие страницы, в начало ленты пришли новые посты, сдвинув все индексы строк вперёд',
          'Потому что Snowflake ID не уникальны',
          'Из-за асинхронной репликации'
        ],
        answer: 1,
        explanation: 'OFFSET отсчитывает от текущей вершины списка. Курсорная пагинация (WHERE tweet_id < max_id) привязывается к конкретному элементу и не плывёт при вставке новых записей.'
      },
      {
        q: '4. Автор удалил свой пост, который 10 минут назад уже успел разойтись через Push в кэш 50 000 лент. Как лучше убрать его из выдачи?',
        options: [
          'Синхронно обойти все 50 000 списков в Redis до возврата ответа на DELETE',
          'Сбросить весь кластер Home Timeline Redis целиком',
          'Пометить пост удалённым в Tweet Store / Tweet Cache: при гидратации Timeline Mixer увидит статус deleted и отфильтрует его, а фоновый джоб позже почистит кэши',
          'Запретить удаление постов после публикации'
        ],
        answer: 2,
        explanation: 'Фильтрация при гидратации даёт мгновенный эффект для всех читателей ценой одной записи в Tweet Store/Cache, без шторма удалений по Redis.'
      },
      {
        q: '5. Сервис ML-ранжирования ленты начал отвечать 600 мс вместо 60 мс из-за деградации GPU-кластера. Как должен отреагировать Timeline Mixer?',
        options: [
          'Ждать 600 мс, чтобы не ухудшать качество рекомендаций',
          'Вернуть пользователю HTTP 500',
          'Сделать 3 синхронных ретрая к GPU-кластеру',
          'Прервать вызов по жёсткому таймауту (например, 80–100 мс) и отдать собранных кандидатов в хронологическом порядке (graceful degradation)'
        ],
        answer: 3,
        explanation: 'Хронологическая лента подписок — отличный рабочий фолбэк. Повторы только добьют перегруженный GPU-кластер.'
      },
      {
        q: '6. Как защитить блок «Тренды» от спам-бота, который публикует один и тот же хештег 50 000 раз за 5 минут с пары десятков аккаунтов?',
        options: [
          'Считать аномальный прирост числа уникальных (и прошедших антиспам-фильтр) авторов через HyperLogLog относительно базовой линии этого времени суток',
          'Считать просто абсолютное количество упоминаний хештега',
          'Обновлять тренды только раз в сутки вручную',
          'Запретить любые хештеги длиннее 10 символов'
        ],
        answer: 0,
        explanation: 'Взвешенный подсчёт уникальных авторов (HLL) плюс сравнение с исторической нормой (z-score) отсекает как ботов, так и вечно популярные слова.'
      }
    ];

    const quizContainer = rootEl.querySelector('#twitterQuizContainer');
    const quizReset = rootEl.querySelector('#twitterQuizReset');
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
