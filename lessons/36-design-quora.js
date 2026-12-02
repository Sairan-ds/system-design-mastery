window.SD_LESSONS['36-design-quora'] = {
  lead: 'Кейс Quora учит инженерной дисциплине: вместо преждевременного распила на десятки микросервисов команда масштабировала систему за счёт изоляции пулов воркеров, вертикального партиционирования MySQL, перехода на MyRocks и разгрузки горячих счётчиков.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, границы и специфика нагрузки Quora</h2>
      <p>На интервью «Спроектируйте Quora» часто пытаются скопировать схему Twitter/X. Это промах: в X посты короткие (280 символов) и уходят миллионам подписчиков за секунду, а в Quora главная страница вопроса содержит десятки длинных ответов с картинками, комментариями, голосами (upvotes), ML-ранжированием и счётчиками просмотров.</p>

      <h3>Функциональные требования и non-goals</h3>
      <ul>
        <li><strong>Публикация и чтение Q&amp;A:</strong> создание вопросов с тегами (topics), публикация ответов с текстом и изображениями, голосование (upvote/downvote) и комментарии.</li>
        <li><strong>Персональная лента и ранжирование ответов:</strong> подбор интересных вопросов/ответов по подпискам на темы и авторов, ранжирование лучших ответов на странице вопроса.</li>
        <li><strong>Счётчики просмотров и живые обновления:</strong> отображение числа просмотров и свежих голосов без блокировок основной БД.</li>
        <li><strong>Нефункциональные цели:</strong> экстремальный перекос в чтение (~100:1), p99 отдачи страницы вопроса < 250 мс, высокая доступность чтения даже при деградации ML-ранжирования или аналитики.</li>
        <li><strong>Non-goals:</strong> полноценный мессенджер, видеостриминг и рекламный аукцион (выносятся в отдельные подсистемы).</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Масштаб платформы уровня Quora: <strong>300M MAU</strong>, <strong>30M DAU</strong>, 15 просмотров страниц на активного пользователя в день, 1 ответ/вопрос на 100 просмотров.</p>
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
              <td>Чтение страниц (Read QPS)</td>
              <td class="mono">30M × 15 / 86 400 ≈ 5 200 avg · пик (×4) ≈ 21 000 QPS</td>
              <td>Каждый просмотр вопроса подтягивает 10–30 ответов, профили авторов и голоса — без агрессивного кэширования в Memcached/Redis это превратится в > 200K SQL-запросов/с.</td>
            </tr>
            <tr>
              <td>Запись контента (Write QPS)</td>
              <td class="mono">~50–100 QPS на вопросы/ответы · ~1 500 QPS на голоса</td>
              <td>Запись текста скромная — её выдержит вертикально разделённый MySQL без сложного распределённого SQL.</td>
            </tr>
            <tr>
              <td>События просмотров (View Events)</td>
              <td class="mono">~20 000–50 000 view events/с в пике</td>
              <td>Прямой <code>UPDATE answers SET views = views + 1</code> мгновенно положит MySQL на вирусном вопросе. Нужна буферизация и батчевая запись.</td>
            </tr>
            <tr>
              <td>Хранение текста и медиа за 5 лет</td>
              <td class="mono">Текст: ~3–5 ТБ · Картинки (10% ответов × 300 КБ): ~150 ТБ</td>
              <td>Медиафайлы всегда уходят в S3 + CDN; текст и метаданные компактны, но растут по индексам и требуют вертикального разделения таблиц.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Почему в Quora отказались от преждевременных микросервисов</div>
        <p>Вместо 50 разрозненных микросервисов с сетевыми хопами и сложной отладкой Quora долго держала единую кодовую базу с <strong>Service Hosts</strong> (веб-сервер и менеджер задач работают в паре на одном хосте через локальный Unix-сокет / Thrift) и <strong>жёсткой изоляцией пулов воркеров</strong>. На интервью уровня L6 умение объяснить, когда монолит с грамотным разделением ресурсов и данных выигрывает у микросервисной паутины, даёт сильный сигнал инженерной зрелости.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Вертикальное партиционирование, MyRocks и API</h2>
      <p>Главный приём хранения в Quora — <strong>вертикальное партиционирование MySQL</strong> (разнесение таблиц по функциональным группам на разные кластеры с сохранением локальных транзакций и джойнов внутри группы) плюс <strong>MyRocks</strong> (движок MySQL поверх RocksDB/LSM-Tree) для write-heavy лент, признаков ML и счётчиков.</p>

      <pre><code>// Партиция P1 (Users &amp; Auth — MySQL InnoDB, шардирована по user_id)
users (user_id PK, handle, bio, reputation, created_at)

// Партиция P2 (Questions &amp; Answers — MySQL InnoDB, шардирована по question_id)
questions (question_id PK, author_id, title, body_ref, answer_count, created_at)
answers   (answer_id PK, question_id, author_id, body, upvote_count, ml_score, created_at)
// Важно: все ответы одного вопроса лежат на одном шарде (colocated by question_id),
// чтобы чтение треда не превращалось в scatter-gather по всем шардам!

// Партиция P3 (Topics &amp; Social Graph + Feeds — MyRocks / LSM-Tree)
// Почему MyRocks вместо HBase/InnoDB:
// 1) Сжатие LSM уменьшает объём на SSD в 2 раза по сравнению с B-Tree InnoDB
// 2) В 5–10 раз меньше write amplification на случайных обновлениях лент и счётчиков
// 3) Команда сохраняет привычный SQL, репликацию и операционный инструментарий MySQL
user_feed_items (user_id, score_bucket, item_id, created_at)
answer_views    (answer_id PK, views_count bigint)

// Контракты API
GET  /v1/questions/{id}?sort=ranked&amp;cursor=...&amp;limit=10
POST /v1/questions/{id}/answers   { Idempotency-Key, body, media_keys[] }
POST /v1/answers/{id}/vote        { direction: +1 | -1 | 0 }
GET  /v1/feed?cursor=...          // курсорная пагинация вместо OFFSET</code></pre>

      <p>Разделение таблиц по вертикальным партициям снимает конкуренцию за buffer pool и IOPS (всплеск просмотров и обновление лент в MyRocks не вытесняют горячие страницы таблицы <code>questions</code> из памяти InnoDB), но приносит жёсткое правило: <strong>никаких SQL JOIN между разными партициями</strong> — склейка профилей авторов с ответами делается в коде приложения через батчевые <code>MGET</code> из Memcached/Redis.</p>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура Quora: разделение путей и пулов</h2>
      <p>В ранней версии Quora веб-серверы и воркеры приложений жили раздельно, а затем объединились в <em>Service Hosts</em> с приоритетными очередями (Manager + изолированные пулы Worker). Критические быстрые чтения, записи и тяжёлые фоновые расчёты никогда не конкурируют за один и тот же пул потоков.</p>

      <div class="widget-card" id="quoraArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура Quora (Service Hosts + Гибридное хранение)</div>
            <div class="widget-subtitle">Кликните по любому узлу схемы для разбора роли, сбоев и мер защиты</div>
          </div>
          <span class="badge badge-accent">Bulkhead &amp; Hybrid Storage</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 310" role="img" aria-label="Архитектура Quora">
              <defs>
                <marker id="arrowhead-36" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="68" x2="152" y2="68" marker-end="url(#arrowhead-36)" />
                <line class="svg-arrow" x1="278" y1="68" x2="322" y2="68" marker-end="url(#arrowhead-36)" />
                <!-- Router to 3 isolated pools -->
                <path class="svg-arrow" d="M 464 52 L 516 52" marker-end="url(#arrowhead-36)" />
                <path class="svg-arrow" d="M 464 68 L 490 68 L 490 144 L 516 144" marker-end="url(#arrowhead-36)" />
                <path class="svg-arrow" d="M 464 84 L 480 84 L 480 236 L 516 236" marker-end="url(#arrowhead-36)" />
                <!-- Pools to Stores -->
                <line class="svg-arrow" x1="654" y1="52" x2="696" y2="52" marker-end="url(#arrowhead-36)" />
                <line class="svg-arrow" x1="654" y1="144" x2="696" y2="144" marker-end="url(#arrowhead-36)" />
                <line class="svg-arrow" x1="654" y1="236" x2="696" y2="236" marker-end="url(#arrowhead-36)" />
                <!-- CDN branch -->
                <path class="svg-arrow" d="M 215 104 L 215 190" marker-end="url(#arrowhead-36)" stroke-dasharray="4 4" />
                <!-- Long Poll / Realtime -->
                <path class="svg-arrow" d="M 392 104 L 392 190" marker-end="url(#arrowhead-36)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="34" width="102" height="68" rx="10" />
                <text class="node-label" x="61" y="62" text-anchor="middle">Клиент</text>
                <text class="node-sub" x="61" y="81" text-anchor="middle">Web / Mobile</text>
              </g>

              <g class="svg-node" data-node="lb" tabindex="0">
                <rect x="154" y="34" width="124" height="68" rx="10" />
                <text class="node-label" x="216" y="62" text-anchor="middle">L7 LB / Edge</text>
                <text class="node-sub" x="216" y="81" text-anchor="middle">HAProxy / Nginx</text>
              </g>

              <g class="svg-node" data-node="router" tabindex="0">
                <rect x="324" y="34" width="140" height="68" rx="10" />
                <text class="node-label" x="394" y="62" text-anchor="middle">Service Host Mgr</text>
                <text class="node-sub" x="394" y="81" text-anchor="middle">Priority Dispatch</text>
              </g>

              <g class="svg-node" data-node="poolfast" tabindex="0">
                <rect x="518" y="18" width="136" height="68" rx="10" />
                <text class="node-label" x="586" y="46" text-anchor="middle">Fast Read Pool</text>
                <text class="node-sub" x="586" y="65" text-anchor="middle">Вопросы / Ответы</text>
              </g>

              <g class="svg-node" data-node="poolwrite" tabindex="0">
                <rect x="518" y="110" width="136" height="68" rx="10" />
                <text class="node-label" x="586" y="138" text-anchor="middle">Write &amp; ML Pool</text>
                <text class="node-sub" x="586" y="157" text-anchor="middle">Лента / Постинг</text>
              </g>

              <g class="svg-node" data-node="poolasync" tabindex="0">
                <rect x="518" y="202" width="136" height="68" rx="10" />
                <text class="node-label" x="586" y="230" text-anchor="middle">Async Queue Pool</text>
                <text class="node-sub" x="586" y="249" text-anchor="middle">Views / Cron / Notif</text>
              </g>

              <g class="svg-node" data-node="cache" tabindex="0">
                <rect x="698" y="18" width="130" height="68" rx="10" />
                <text class="node-label" x="763" y="46" text-anchor="middle">Memcached/Redis</text>
                <text class="node-sub" x="763" y="65" text-anchor="middle">Hot Threads Cache</text>
              </g>

              <g class="svg-node" data-node="mysql" tabindex="0">
                <rect x="698" y="110" width="130" height="68" rx="10" />
                <text class="node-label" x="763" y="138" text-anchor="middle">MySQL + MyRocks</text>
                <text class="node-sub" x="763" y="157" text-anchor="middle">Vertical Shards</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="698" y="202" width="130" height="68" rx="10" />
                <text class="node-label" x="763" y="230" text-anchor="middle">Kafka + Analytics</text>
                <text class="node-sub" x="763" y="249" text-anchor="middle">Batch Views / ML</text>
              </g>

              <g class="svg-node" data-node="cdn" tabindex="0">
                <rect x="154" y="192" width="124" height="68" rx="10" />
                <text class="node-label" x="216" y="220" text-anchor="middle">CDN + S3</text>
                <text class="node-sub" x="216" y="239" text-anchor="middle">Медиа и статика</text>
              </g>

              <g class="svg-node" data-node="longpoll" tabindex="0">
                <rect x="324" y="192" width="140" height="68" rx="10" />
                <text class="node-label" x="394" y="220" text-anchor="middle">Long-Poll / Live</text>
                <text class="node-sub" x="394" y="239" text-anchor="middle">Уведомления / Голоса</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="quoraInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="evolution-bulkhead">Эволюция архитектуры и изоляция пулов воркеров</h2>
      <p>Этот кейс попал в программу Educative (<em>Grokking Modern System Design</em>) именно как учебник по <strong>итеративной эволюции архитектуры</strong>. Посмотрите, какие проблемы вынуждали команду делать каждый следующий шаг, и проверьте математику паттерна Bulkhead ниже.</p>

      <div class="widget-card" id="quoraEvoWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Поэтапная эволюция Quora (V1 → V2 → V3) и симулятор Bulkhead</div>
            <div class="widget-subtitle">Переключайте поколения архитектуры и проверьте, как медленные задачи кладут общий пул потоков</div>
          </div>
          <span class="badge badge-emerald">Evolution &amp; Bulkhead</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" id="quoraEvoTabs">
            <button type="button" class="tab-btn active" data-evo="v1">V1 · Старт (Монолит + 1 MySQL)</button>
            <button type="button" class="tab-btn" data-evo="v2">V2 · Разделение пулов и шарды</button>
            <button type="button" class="tab-btn" data-evo="v3">V3 · Service Hosts + MyRocks + Async</button>
          </div>
          <div id="quoraEvoPanel" class="timeline-detail" style="margin-bottom: 20px;"></div>

          <div style="font-weight: 700; font-size: 14px; margin-bottom: 10px;">Симулятор изоляции пулов воркеров (Bulkhead vs Shared Pool, 100 слотов на хост)</div>
          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qrRps">Общая нагрузка на хост (RPS)</label>
                <span class="calc-field-val" id="qrRpsVal"></span>
              </div>
              <input type="range" id="qrRps" min="100" max="1500" step="50" value="600" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qrSlowPct">Доля тяжёлых запросов (ML-лента / поиск)</label>
                <span class="calc-field-val" id="qrSlowPctVal"></span>
              </div>
              <input type="range" id="qrSlowPct" min="1" max="30" step="1" value="10" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qrSlowMs">Время ответа тяжёлого запроса (мс)</label>
                <span class="calc-field-val" id="qrSlowMsVal"></span>
              </div>
              <input type="range" id="qrSlowMs" min="100" max="3000" step="100" value="1500" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qrFastMs">Время ответа быстрого чтения вопроса (мс)</label>
                <span class="calc-field-val" id="qrFastMsVal"></span>
              </div>
              <input type="range" id="qrFastMs" min="10" max="100" step="5" value="25" />
            </div>
          </div>

          <div class="calc-metrics" id="quoraBulkMetrics"></div>
          <div class="calc-verdict" id="quoraBulkVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">Отказы, счётчики просмотров и ловушки продакшена</h2>
      <div class="accordion-list" id="quoraTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Каскадный отказ: один медленный ML-сервис вешает весь сайт</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> сервис ранжирования ленты начал отвечать 2 секунды вместо 80 мс. При общем пуле воркеров все 100 потоков веб-сервера за секунду забиваются ожиданием ленты, и даже лёгкие статические страницы вопросов перестают открываться (HTTP 504).</p>
            <p><strong>Защита:</strong> паттерн Bulkhead (раздельные пулы воркеров и очередей для fast reads, writes и slow ML/cron задач) плюс жёсткий таймаут на ML-ранжирование с фоллбэком на кэшированную сортировку по <code>upvote_count</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Счётчики просмотров душат основную таблицу ответов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> популярный вопрос попал в рассылку, и его одновременно читают 5 000 человек в секунду. Синхронный инкремент <code>views_count</code> в таблице <code>answers</code> блокирует строку, ломает кэш-строки InnoDB и сбрасывает кэш всего треда.</p>
            <p><strong>Защита:</strong> события просмотров отправляются асинхронно в Kafka (после клиентской проверки видимости в viewport > 1 с и фильтрации ботов), агрегируются в памяти/Flink в 30–60 секундные дельты и пачкой сбрасываются в отдельную таблицу MyRocks. На странице счётчик кэшируется независимо от текста ответа.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Кэширование длинного треда и эффект «взрывной инвалидации»</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> если закэшировать целиком отрендеренный HTML вопроса со 150 ответами, то каждый одиночный лайк или комментарий сбрасывает весь огромный ключ, вызывая Cache Stampede на 150 строк БД.</p>
            <p><strong>Защита:</strong> композитное кэширование по уровням: 1) список отсортированных <code>answer_id</code> вопроса (короткий TTL 1–5 мин); 2) индивидуальные карточки ответов по <code>answer:{id}</code> (долгий TTL, инвалидация только при редактировании текста); 3) счётчики голосов в отдельных лёгких ключах. Собирается за 2 батчевых <code>MGET</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Long-polling вместо WebSocket (и где его потолок)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> пользователь открыл страницу вопроса и хочет видеть новые комментарии/уведомления. Наивный polling каждые 2 секунды генерирует сотни тысяч пустых запросов. Long-polling на блокирующем веб-сервере (WSGI/синхронный Python) съедает все рабочие процессы ожиданием.</p>
            <p><strong>Защита:</strong> для живых обновлений выделяют отдельный event-driven пул (Tornado/asyncio/Go/Node) с SSE или WebSocket, полностью отделённый от синхронных воркеров рендеринга страниц.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Неравномерный рост вертикальных партиций MySQL</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> вертикальное разделение (таблица <code>users</code> на одном сервере, <code>answers</code> на другом) отлично работает на первом этапе, но через 2 года таблица <code>answers</code> вырастает до 4 ТБ и упирается в потолок одного мастера.</p>
            <p><strong>Защита:</strong> заранее проектировать ключи для горизонтального шардирования самых растущих партиций (<code>answers</code> шардируются по <code>question_id</code>, <code>feeds</code> — по <code>user_id</code> в MyRocks), сохраняя метаданные маппинга партиций в ZooKeeper/etcd.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="quoraLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Quora» на разных грейдах</div>
            <div class="widget-subtitle">Сравните эволюционный подход с шаблонной микросервисной схемой</div>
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
            <p><strong>Ответ:</strong> стандартный REST API поверх одного PostgreSQL с таблицами <code>questions</code>, <code>answers</code>, <code>votes</code> и Redis перед базой. На просмотр делаем <code>UPDATE views = views + 1</code>, для ленты делаем большой <code>JOIN</code> по подпискам с <code>ORDER BY created_at DESC LIMIT 20 OFFSET 40</code>.</p>
            <p><strong>Проблемы:</strong> блокировка горячих строк на счётчиках просмотров, медленные кросс-табличные JOIN при росте данных, отсутствие изоляции медленных ML/ленточных запросов от быстрых чтений.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> типовой CRUD-ответ без учёта перекоса чтений, изоляции отказов и эволюции хранилища.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> выносит медиа в S3+CDN, разделяет таблицы по вертикальным партициям, кэширует ответы в Memcached/Redis, отправляет события просмотров в Kafka для батчевой агрегации, а поиск и ML-ранжирование выносит в отдельные сервисы.</p>
            <p><strong>Чего не хватает до L6:</strong> не объясняет изоляцию пулов воркеров (Bulkhead) на уровне приложения/Service Host, не знает компромиссов InnoDB vs MyRocks для write-heavy лент/счётчиков, кэширует страницу целиком вместо композитных ключей и не описывает путь эволюции без лишней сложности.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> добротный Senior, закрывающий основные узкие места масштаба.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Эволюция вместо «микросервисов с первого дня»:</strong> показывает три конкретных шага роста — от простого MySQL к Service Hosts (Manager + изолированные пулы воркеров Fast/Write/Async), вертикальному партиционированию и последующему горизонтальному шардированию <code>answers</code> по <code>question_id</code>.</p>
            <p><strong>2. Осознанный выбор движков хранения:</strong> обосновывает гибрид InnoDB (транзакционный Q&amp;A контент) + MyRocks/LSM (вдвое лучше сжатие и меньше write amplification для лент, фичей ML и счётчиков без смены операционного стека MySQL).</p>
            <p><strong>3. Защита критического пути:</strong> применяет закон Литтла для расчёта изоляции пулов (Bulkhead), композитное кэширование длинных тредов (ID-список отдельно от тел ответов и голосов), асинхронные счётчики просмотров с защитой от ботов и фоллбэк ранжирования при деградации ML.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> явный Staff/Principal уровень — прагматичная архитектура, привязанная к реальной физике очередей и дисков.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="quoraQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена Q&amp;A платформы</div>
            <div class="widget-subtitle">Проверьте решения по Bulkhead, MyRocks и кэшированию</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quoraQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="quoraQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и проработайте три инженерные задачи:</p>
      <ol>
        <li>В вашем сервисе один общий пул из 64 воркеров. Новый ML-эндпоинт рекомендаций потребляет 5% трафика, но при деградации отвечает 4 секунды вместо 50 мс. При каком общем RPS он полностью парализует все 64 воркера (по закону Литтла)?</li>
        <li>Почему таблицу <code>answers</code> выгоднее шардировать по <code>question_id</code>, а не по <code>answer_id</code>, и какой один сценарий от этого станет сложнее (как его починить)?</li>
        <li>Когда переход с HBase на MyRocks оправдан для инженерной команды, а когда HBase/Cassandra всё же лучше?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Quora Engineering Blog — «Optimizing Quora’s Architecture &amp; Moving from HBase to MyRocks»</strong> — реальная история миграции лент и хранилища на MyRocks и сокращения стоимости инфраструктуры.</li>
        <li><strong>Grokking Modern System Design — Design Quora</strong> — классический разбор Service Hosts, вертикального партиционирования и разделения очередей.</li>
        <li><strong>Meta / Facebook Engineering — MyRocks: LSM-Tree Storage Engine for MySQL</strong> — сравнение сжатия и write amplification между InnoDB (B-Tree) и RocksDB (LSM).</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Architecture Inspector */
    const nodes = {
      client: {
        title: 'Клиент (Web / Mobile App)',
        latency: 'p99 загрузки вопроса < 250 мс',
        role: 'Загружает страницу вопроса с первыми N ответами, подгружает хвост по курсору, шлёт события видимости ответа (view beacon) асинхронно и держит канал живых уведомлений.',
        failure: 'Неконтролируемый polling каждые 2 секунды умножает пустой read QPS на порядок.',
        mitigation: 'Асинхронный batching view-событий, курсорная пагинация и отдельный event-driven канал для уведомлений.'
      },
      lb: {
        title: 'L7 Load Balancer (HAProxy / Nginx)',
        latency: '2–5 мс',
        role: 'Терминирует TLS, маршрутизирует статику на CDN, классифицирует запросы по приоритету URL (/question vs /feed vs /search) и отсекает ботов/скраперов.',
        failure: 'Скраперы (особенно LLM-боты) создают всплески чтений старых «холодных» вопросов с промахами кэша.',
        mitigation: 'Дифференцированный rate limiting для анонимных ботов и отдельное кэширование анонимных страниц на Edge/CDN.'
      },
      router: {
        title: 'Service Host Manager (Router + Task Dispatcher)',
        latency: '< 1 мс (локальный сокет внутри хоста)',
        role: 'В архитектуре Quora объединяет приём запросов и локальную маршрутизацию в изолированные пулы воркеров с приоритетными очередями, убирая лишние сетевые хопы.',
        failure: 'Без жёстких квот на очереди один класс запросов занимает все процессы хоста.',
        mitigation: 'Паттерн Bulkhead: фиксированные лимиты слотов под Fast Reads, Writes/ML и фоновые задачи + ранний load shedding.'
      },
      poolfast: {
        title: 'Fast Read Worker Pool (Tier-0)',
        latency: 'p50: 15–30 мс · p99 < 120 мс',
        role: 'Обслуживает чтение страниц вопросов и ответов с приоритетом, опираясь на композитный кэш Memcached/Redis и read-реплики.',
        failure: 'Холодный старт кэша на вирусном вопросе (Cache Stampede).',
        mitigation: 'Singleflight/lease-механизм в Memcached, короткий jitter на TTL и деградация вторичных виджетов (похожие вопросы).'
      },
      poolwrite: {
        title: 'Write & ML Ranking Pool',
        latency: 'p50: 60–180 мс · таймаут ML 150 мс',
        role: 'Принимает публикацию ответов, голоса и собирает персонализированную ленту с вызовом ML-сервиса ранжирования.',
        failure: 'Деградация ML-ранжировщика увеличивает задержку ленты в 10 раз.',
        mitigation: 'Изолированный пул воркеров + circuit breaker на ML с фоллбэком на предвычисленный топ по подпискам и лайкам.'
      },
      poolasync: {
        title: 'Async Background Pool (Kafka / Cron)',
        latency: 'Секунды — минуты (вне критического пути)',
        role: 'Обрабатывает подсчёт просмотров, пересчёт ранга ответов, рассылку email/push, модерацию спама и переиндексацию поиска.',
        failure: 'Застревание очереди уведомлений не должно влиять на запись ответов.',
        mitigation: 'Раздельные топики Kafka по приоритетам (уведомления отдельно от аналитики и cron) с независимыми группами консьюмеров.'
      },
      cache: {
        title: 'Memcached / Redis (Композитный кэш)',
        latency: '0.5–2 мс (батчевый MGET)',
        role: 'Хранит отдельно отсортированный список answer_id вопроса, карточки ответов, профили авторов и горячие счётчики голосов.',
        failure: 'Сброс целого HTML-треда при каждом лайке убивает hit rate.',
        mitigation: 'Декомпозиция ключей по частоте изменений и версионирование списков ID.'
      },
      mysql: {
        title: 'MySQL InnoDB (Vertical Shards) + MyRocks',
        latency: '3–15 мс',
        role: 'InnoDB хранит транзакционные сущности (users, questions, answers, colocated by question_id). MyRocks (LSM) хранит плотные ленты, признаки ML и счётчики просмотров с 2× сжатием.',
        failure: 'Кросс-партиционные JOIN невозможны; перекос одного вертикального шарда требует дальнейшего горизонтального шардинга.',
        mitigation: 'Склейка сущностей в коде приложения батчами + готовность к шардированию answers по question_id.'
      },
      kafka: {
        title: 'Kafka + Stream Aggregation',
        latency: 'Окна свёртки 30–60 с',
        role: 'Сглаживает 20–50K view events/с в компактные батчевые инкременты, питает офлайн-обучение ML-моделей ранжирования и антиспам.',
        failure: 'Дубликаты при сбое консьюмера могут завысить счётчики.',
        mitigation: 'Приближённая точность просмотров допустима (±1%), для голосов используется уникальная таблица (user_id, answer_id) в БД.'
      },
      cdn: {
        title: 'CDN + Object Storage (S3)',
        latency: '10–35 мс',
        role: 'Отдаёт изображения внутри ответов, аватары, JS/CSS и кэшированные страницы вопросов для неавторизованного поискового трафика (SEO — огромный источник трафика Quora!).',
        failure: 'Показ приватных элементов в публичном кэше CDN.',
        mitigation: 'Строгое разделение анонимного edge-кэша (без Set-Cookie) и персонализированного ответа авторизованного пользователя.'
      },
      longpoll: {
        title: 'Long-Polling / SSE Service',
        latency: 'Доставка уведомления < 1 с',
        role: 'Отдельный асинхронный event-loop слой для доставки живых уведомлений о новых комментариях и голосах на открытой вкладке.',
        failure: 'Запуск long-polling в тех же синхронных воркерах, что и рендер страниц, исчерпывает пул потоков.',
        mitigation: 'Полное вынесение долгих соединений на отдельный неблокирующий сервис с Redis Pub/Sub.'
      }
    };

    const inspectorEl = rootEl.querySelector('#quoraInspector');
    const svgNodes = rootEl.querySelectorAll('#quoraArchWidget .svg-node');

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

    /* 2. Architecture Evolution Tabs */
    const evoData = {
      v1: {
        title: 'V1 · Базовая архитектура (до ~1–2K RPS)',
        badge: 'Простота и скорость фич',
        summary: 'Отдельный слой Web-серверов, App-серверов, один мастер MySQL (с read-репликами) и Memcached.',
        bottleneck: 'Общий пул воркеров ложится целиком при тормозах одного тяжёлого эндпоинта; одиночный MySQL упирается в IOPS и buffer pool; лишние сетевые хопы между Web и App.',
        upgrade: 'Разделить пулы задач по приоритетам и разнести таблицы MySQL по вертикальным партициям.'
      },
      v2: {
        title: 'V2 · Вертикальное партиционирование и разделение очередей',
        badge: 'Изоляция БД и трафика',
        summary: 'Таблицы разнесены на независимые кластеры MySQL (Users, Q&A, Votes/Topics) с маршрутизатором метаданных в ZooKeeper. Тяжёлые задачи вынесены в отдельные очереди воркеров.',
        bottleneck: 'Сетевые задержки между Web и App слоями; HBase для лент и ML-признаков дорог в эксплуатации и жрёт много дисков; горячие счётчики просмотров перегружают запись.',
        upgrade: 'Объединить Web/App в Service Hosts, мигрировать плотные KV/ленты на MyRocks и перевести просмотры в батчевый Kafka-пайплайн.'
      },
      v3: {
        title: 'V3 · Service Hosts, MyRocks и асинхронный конвейер',
        badge: 'Промышленный масштаб (300M+ MAU)',
        summary: 'Service Hosts (Manager + изолированные пулы Fast/Write/Async локально), MySQL InnoDB для Q&A + MyRocks (LSM) для лент/фичей (экономия ~50% SSD), композитный кэш, Kafka для просмотров и выделенный event-loop для long-polling.',
        bottleneck: 'При росте самой крупной партиции answers > нескольких ТБ включается горизонтальное шардирование по question_id и edge-кэширование SEO-трафика на CDN.',
        upgrade: 'Полная изоляция радиуса поражения без «зоопарка» из 50 микросервисов.'
      }
    };

    const evoPanel = rootEl.querySelector('#quoraEvoPanel');
    function renderEvo(key) {
      const e = evoData[key];
      if (!e || !evoPanel) return;
      rootEl.querySelectorAll('#quoraEvoTabs .tab-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.evo === key);
      });
      evoPanel.innerHTML = `
        <div class="timeline-detail-head">
          <h4>${e.title}</h4>
          <span class="badge badge-accent">${e.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px;">${e.summary}</p>
        <div class="timeline-grid">
          <div class="signal-box signal-box-bad">
            <div class="signal-box-title">Что сломается следующим</div>
            <div>${e.bottleneck}</div>
          </div>
          <div class="signal-box signal-box-good">
            <div class="signal-box-title">Следующий шаг эволюции</div>
            <div>${e.upgrade}</div>
          </div>
        </div>
      `;
    }
    rootEl.querySelectorAll('#quoraEvoTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => renderEvo(btn.dataset.evo));
    });
    renderEvo('v1');

    /* 3. Bulkhead vs Shared Worker Pool Simulator (Little's Law) */
    const bEls = {
      rps: rootEl.querySelector('#qrRps'),
      slowPct: rootEl.querySelector('#qrSlowPct'),
      slowMs: rootEl.querySelector('#qrSlowMs'),
      fastMs: rootEl.querySelector('#qrFastMs'),
      rpsVal: rootEl.querySelector('#qrRpsVal'),
      slowPctVal: rootEl.querySelector('#qrSlowPctVal'),
      slowMsVal: rootEl.querySelector('#qrSlowMsVal'),
      fastMsVal: rootEl.querySelector('#qrFastMsVal'),
      metrics: rootEl.querySelector('#quoraBulkMetrics'),
      verdict: rootEl.querySelector('#quoraBulkVerdict')
    };

    function recalcBulkhead() {
      if (!bEls.rps) return;
      const totalRps = Number(bEls.rps.value);
      const slowPct = Number(bEls.slowPct.value);
      const slowMs = Number(bEls.slowMs.value);
      const fastMs = Number(bEls.fastMs.value);
      const totalWorkers = 100;
      const fastPoolLimit = 75;
      const slowPoolLimit = 25;

      bEls.rpsVal.textContent = `${totalRps} RPS`;
      bEls.slowPctVal.textContent = `${slowPct}%`;
      bEls.slowMsVal.textContent = `${slowMs} мс`;
      bEls.fastMsVal.textContent = `${fastMs} мс`;

      const slowRps = totalRps * (slowPct / 100);
      const fastRps = totalRps - slowRps;

      // Little's Law: L = lambda * W
      const workersNeededFast = fastRps * (fastMs / 1000);
      const workersNeededSlow = slowRps * (slowMs / 1000);
      const sharedTotalNeeded = workersNeededFast + workersNeededSlow;
      const sharedOverloaded = sharedTotalNeeded >= totalWorkers;

      const fastPoolLoadPct = Math.round((workersNeededFast / fastPoolLimit) * 100);
      const slowPoolLoadPct = Math.round((workersNeededSlow / slowPoolLimit) * 100);

      bEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Занято быстрыми чтениями</div>
          <div class="metric-value">${workersNeededFast.toFixed(1)} слотов</div>
          <div class="metric-hint">${Math.round(fastRps)} RPS × ${fastMs} мс</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Занято тяжёлым ML / лентой</div>
          <div class="metric-value">${workersNeededSlow.toFixed(1)} слотов</div>
          <div class="metric-hint">${Math.round(slowRps)} RPS × ${slowMs} мс</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Общий пул (100 слотов)</div>
          <div class="metric-value" style="color: ${sharedOverloaded ? 'var(--rose)' : 'var(--emerald)'};">${sharedOverloaded ? 'ОТКАЗ (504)' : Math.round(sharedTotalNeeded) + '%'}</div>
          <div class="metric-hint">требуется ${sharedTotalNeeded.toFixed(1)} из 100</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Bulkhead: Fast Pool (75)</div>
          <div class="metric-value" style="color: ${fastPoolLoadPct >= 100 ? 'var(--rose)' : 'var(--emerald)'};">${fastPoolLoadPct >= 100 ? 'Перегружен' : fastPoolLoadPct + '%'}</div>
          <div class="metric-hint">страницы вопросов работают штатно</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Bulkhead: Slow Pool (25)</div>
          <div class="metric-value" style="color: ${slowPoolLoadPct >= 100 ? 'var(--amber)' : 'var(--emerald)'};">${slowPoolLoadPct >= 100 ? 'Троттлинг / Fallback' : slowPoolLoadPct + '%'}</div>
          <div class="metric-hint">требуется ${workersNeededSlow.toFixed(1)} из 25</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Запас Fast Pool до отказа</div>
          <div class="metric-value">${Math.max(0, Math.round(fastPoolLimit / (fastMs / 1000) - fastRps))} RPS</div>
          <div class="metric-hint">при изолированном пуле 75 слотов</div>
        </div>
      `;

      if (sharedOverloaded && fastPoolLoadPct < 100) {
        bEls.verdict.innerHTML = `<strong>Каскадный отказ пойман!</strong> В общем пуле всего <strong>${slowPct}%</strong> медленного трафика съели ${workersNeededSlow.toFixed(1)} слотов и положили 100% сайта (требуется ${sharedTotalNeeded.toFixed(1)} > 100 воркеров). С изоляцией Bulkhead (75/25) тяжёлый пул уходит в деградацию/фоллбэк, а <strong>${100 - slowPct}% быстрых чтений вопросов продолжают работать при загрузке ${fastPoolLoadPct}%</strong>.`;
      } else if (sharedOverloaded && fastPoolLoadPct >= 100) {
        bEls.verdict.innerHTML = `<strong>Перегружен даже быстрый пул:</strong> требуется горизонтальное масштабирование хостов и повышение cache hit rate (снижение времени чтения).`;
      } else {
        bEls.verdict.innerHTML = `<strong>Система в зелёной зоне:</strong> сейчас хватает и общего пула (${sharedTotalNeeded.toFixed(1)} / 100), но попробуйте поднять задержку ML до 1 500–2 500 мс (имитация деградации), чтобы увидеть мгновенный отказ общего пула.`;
      }
    }

    ['rps', 'slowPct', 'slowMs', 'fastMs'].forEach((k) => {
      if (bEls[k]) bEls[k].addEventListener('input', recalcBulkhead);
    });
    recalcBulkhead();

    /* 4. Accordion */
    rootEl.querySelectorAll('#quoraTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Level Tabs */
    const lvlWidget = rootEl.querySelector('#quoraLevels');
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

    /* 6. Quiz */
    const quizData = [
      {
        q: '1. На одном хосте Quora работает 100 воркеров. Почему 10% запросов к ML-ленте с задержкой 1.8 с полностью роняют 90% быстрых запросов к вопросам (20 мс)?',
        options: [
          'По закону Литтла (L = λ × W) даже небольшой поток медленных запросов удерживает все 100 воркеров общего пула, лишая быстрые запросы слотов исполнения',
          'Потому что MySQL не разрешает одновременные SELECT',
          'Потому что Memcached отключается при медленном ML',
          'Из-за переполнения портов TCP'
        ],
        answer: 0,
        explanation: '56 RPS × 1.8 с = 100.8 занятых воркеров! Общий пул полностью исчерпан, и быстрые запросы встают в бесконечную очередь. Решение — Bulkhead (раздельные пулы и очереди).'
      },
      {
        q: '2. Зачем Quora перенесла часть данных (ленты, признаки ML, счётчики) с HBase и InnoDB на MyRocks?',
        options: [
          'MyRocks работает только в оперативной памяти без дисков',
          'MyRocks автоматически выполняет распределённые транзакции между 100 шардами',
          'Потому что InnoDB не поддерживает первичный ключ',
          'LSM-движок RocksDB под SQL-интерфейсом MySQL даёт ~2× лучшее сжатие SSD и кратно меньшую write amplification, сохраняя единый операционный стек MySQL'
        ],
        answer: 3,
        explanation: 'MyRocks объединяет эффективность LSM-Tree (для write-heavy и плотных данных) со зрелыми инструментами репликации, бэкапов и мониторинга MySQL.'
      },
      {
        q: '3. Как лучше кэшировать страницу вопроса со 100 ответами в Memcached/Redis?',
        options: [
          'Одним большим HTML-ключом page:{question_id} с полным сбросом при каждом лайке',
          'Композитно: отдельно список отсортированных answer_id, отдельно карточки ответов по answer:{id} и отдельно лёгкие счётчики голосов',
          'Не кэшировать вообще, а полагаться на buffer pool MySQL',
          'Хранить всю базу ответов в localStorage браузера'
        ],
        answer: 1,
        explanation: 'Композитное кэширование предотвращает сброс 100 ответов из-за одного нового голоса и собирается за 1–2 быстрых батчевых MGET.'
      },
      {
        q: '4. Какое ограничение возникает сразу после вертикального партиционирования MySQL (вынесения users, questions/answers и votes на разные серверы)?',
        options: [
          'Нельзя использовать индексы B-Tree',
          'Нельзя делать репликацию на read-реплики',
          'Нельзя делать SQL JOIN и локальные ACID-транзакции между таблицами разных партиций — связывание переносится в слой приложения',
          'Падает скорость одиночных SELECT по первичному ключу'
        ],
        answer: 2,
        explanation: 'Вертикальное разделение изолирует IOPS и память групп таблиц, но требует проектировать границы так, чтобы локальные транзакции оставались внутри одной партиции.'
      },
      {
        q: '5. Почему в Quora счётчики просмотров ответов не обновляют синхронным UPDATE в MySQL при открытии страницы?',
        options: [
          'Потому что MySQL не умеет прибавлять 1 к BIGINT',
          'Потому что пользователям не нужны просмотры',
          'Чтобы сэкономить трафик CDN',
          'Вирусный вопрос создаст тысячи конкурирующих блокировок на одной строке и забьёт WAL/IOPS; правильный путь — асинхронный поток в Kafka и батчевая свёртка дельт'
        ],
        answer: 3,
        explanation: 'Счётчики просмотров допускают задержку 30–60 секунд и минимальную погрешность, поэтому их всегда убирают с критического пути чтения.'
      },
      {
        q: '6. При горизонтальном шардировании таблицы answers какой ключ шардирования лучше для главного сценария «открыть страницу вопроса»?',
        options: [
          'question_id — чтобы все ответы одного вопроса лежали на одном шарде и читались одним запросом без scatter-gather',
          'Случайный UUID answer_id',
          'created_at (дата создания)',
          'author_id (ID автора ответа)'
        ],
        answer: 0,
        explanation: 'Колокация ответов по question_id делает главный сценарий чтения локальным для одного шарда. Для профиля автора (все ответы юзера) поддерживают асинхронный вторичный индекс или таблицу в MyRocks, шардированную по author_id.'
      }
    ];

    const quizContainer = rootEl.querySelector('#quoraQuizContainer');
    const quizReset = rootEl.querySelector('#quoraQuizReset');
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

    /* 7. Practice Notes */
    const notesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const toggle = document.getElementById('notesToggleBtn');
        if (toggle) toggle.click();
      });
    }
  }
};
