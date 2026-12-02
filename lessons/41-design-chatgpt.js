window.SD_LESSONS['41-design-chatgpt'] = {
  lead: 'AI-чат уровня ChatGPT держится не на одном вызове LLM: вокруг модели приходится строить потоковую доставку без буферизации, дерево веток диалога, лимитер по токенам с возвратом остатка, асинхронную модерацию и маршрутизацию по цене.',
  html: `
    <section class="lesson-section">
      <h2 id="e2e-flow">End-to-End поток запроса и почему SSE, а не WebSocket</h2>
      <p>Типичный запрос в ChatGPT живёт 5–45 секунд: сначала модель переваривает контекст (TTFT 300–1200 мс), затем по одному токену отдаёт ответ. Ждать конца генерации на сервере и отдавать один JSON-ответ нельзя: пользователь закроет вкладку через 4 секунды, а балансировщики оборвут долгое молчащее соединение по таймауту.</p>
      <p>Для доставки токенов в продакшене почти везде выбирают <strong>Server-Sent Events (SSE) поверх HTTP/2 или HTTP/3</strong> вместо WebSocket. Причины практические:</p>
      <ul>
        <li><strong>Поток асимметричный:</strong> клиент отправляет один <code>POST /v1/conversations/{id}/messages</code>, а сервер шлёт сотни коротких событий <code>data: {"delta": "..."}</code>. Кнопка «Остановить генерацию» — это либо разрыв HTTP-стрима, либо отдельный быстрый <code>POST /cancel</code> по <code>generation_id</code>.</li>
        <li><strong>Совместимость с инфраструктурой:</strong> SSE работает через стандартные L7-балансировщики, корпоративные прокси, CDN и HTTP/2 мультиплексирование без отдельного stateful WebSocket-флота и сложного маршрутизирования сессий.</li>
        <li><strong>Возобновляемость:</strong> каждое событие несёт монотонный <code>id</code> (номер чанка в генерации). Если мобильный клиент потерял сеть в метро на 2 секунды, он переподключается с <code>Last-Event-ID</code> и дочитывает хвост из буфера Redis Streams, не запуская дорогую генерацию заново.</li>
      </ul>

      <div class="widget-card" id="chatDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура ChatGPT: от запроса клиента до стриминга и биллинга</div>
            <div class="widget-subtitle">Кликните по любому узлу, чтобы увидеть его протокол, задержку и точки отказа</div>
          </div>
          <span class="badge badge-emerald">TTFT &lt; 800 мс · SSE HTTP/2</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 285" role="img" aria-label="Схема архитектуры AI-чата с SSE стримингом, TPM лимитером, модерацией и роутером моделей">
              <defs>
                <marker id="arrow-41" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="100" y1="68" x2="132" y2="68" marker-end="url(#arrow-41)" />
                <line class="svg-arrow" x1="252" y1="68" x2="284" y2="68" marker-end="url(#arrow-41)" />
                <line class="svg-arrow" x1="406" y1="68" x2="438" y2="68" marker-end="url(#arrow-41)" />
                <line class="svg-arrow" x1="560" y1="68" x2="592" y2="68" marker-end="url(#arrow-41)" />
                <line class="svg-arrow" x1="714" y1="68" x2="740" y2="68" marker-end="url(#arrow-41)" />

                <!-- Branches to row 2 -->
                <path class="svg-arrow" d="M 192 104 L 192 184" marker-end="url(#arrow-41)" />
                <path class="svg-arrow" d="M 345 104 L 345 184" marker-end="url(#arrow-41)" />
                <path class="svg-arrow" d="M 499 104 L 499 184" marker-end="url(#arrow-41)" />
                <path class="svg-arrow" d="M 653 104 L 653 184" marker-end="url(#arrow-41)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 784 104 L 784 152 L 690 152 L 690 184" marker-end="url(#arrow-41)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="edge" tabindex="0">
                <rect x="8" y="34" width="92" height="68" rx="10" />
                <text class="node-label" x="54" y="62" text-anchor="middle">Edge / L7</text>
                <text class="node-sub" x="54" y="80" text-anchor="middle">SSE no-buf</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="134" y="34" width="118" height="68" rx="10" />
                <text class="node-label" x="193" y="62" text-anchor="middle">Chat Gateway</text>
                <text class="node-sub" x="193" y="80" text-anchor="middle">Auth + RPM/TPM</text>
              </g>

              <g class="svg-node" data-node="context" tabindex="0">
                <rect x="286" y="34" width="120" height="68" rx="10" />
                <text class="node-label" x="346" y="62" text-anchor="middle">Context Builder</text>
                <text class="node-sub" x="346" y="80" text-anchor="middle">Tree + Summary</text>
              </g>

              <g class="svg-node" data-node="guard" tabindex="0">
                <rect x="440" y="34" width="120" height="68" rx="10" />
                <text class="node-label" x="500" y="62" text-anchor="middle">Safety &amp; Router</text>
                <text class="node-sub" x="500" y="80" text-anchor="middle">Mod + Tier</text>
              </g>

              <g class="svg-node" data-node="orch" tabindex="0">
                <rect x="594" y="34" width="120" height="68" rx="10" />
                <text class="node-label" x="654" y="62" text-anchor="middle">Inference Pool</text>
                <text class="node-sub" x="654" y="80" text-anchor="middle">Small / Frontier</text>
              </g>

              <g class="svg-node" data-node="outguard" tabindex="0">
                <rect x="742" y="34" width="88" height="68" rx="10" />
                <text class="node-label" x="786" y="62" text-anchor="middle">Out Mod</text>
                <text class="node-sub" x="786" y="80" text-anchor="middle">Stream 16t</text>
              </g>

              <!-- Row 2 -->
              <g class="svg-node" data-node="redis" tabindex="0">
                <rect x="118" y="186" width="148" height="64" rx="10" />
                <text class="node-label" x="192" y="213" text-anchor="middle">Redis TPM + Stream</text>
                <text class="node-sub" x="192" y="232" text-anchor="middle">Reserve / Reconcile</text>
              </g>

              <g class="svg-node" data-node="historydb" tabindex="0">
                <rect x="282" y="186" width="144" height="64" rx="10" />
                <text class="node-label" x="354" y="213" text-anchor="middle">Conversation DB</text>
                <text class="node-sub" x="354" y="232" text-anchor="middle">DAG веток + S3</text>
              </g>

              <g class="svg-node" data-node="tools" tabindex="0">
                <rect x="442" y="186" width="144" height="64" rx="10" />
                <text class="node-label" x="514" y="213" text-anchor="middle">Tool Sandbox</text>
                <text class="node-sub" x="514" y="232" text-anchor="middle">Web / Code / MCP</text>
              </g>

              <g class="svg-node" data-node="billing" tabindex="0">
                <rect x="602" y="186" width="166" height="64" rx="10" />
                <text class="node-label" x="685" y="213" text-anchor="middle">Kafka: Audit &amp; Billing</text>
                <text class="node-sub" x="685" y="232" text-anchor="middle">Токены, логи, refund</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="chatInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="history-memory">Дерево диалогов, контекстное окно и суммаризация</h2>
      <p>В ChatGPT пользователь может отредактировать старое сообщение или нажать «Перегенерировать ответ» — диалог перестаёт быть линейным списком и превращается в <strong>дерево сообщений (DAG)</strong>. Каждое сообщение хранит <code>message_id</code>, <code>conversation_id</code>, <code>parent_id</code>, <code>role</code>, <code>token_count</code> и указатель на вложения в S3, а в таблице диалога лежит <code>current_leaf_id</code>.</p>
      <pre><code>messages (
  conversation_id UUID,
  message_id      UUID,
  parent_id       UUID NULL,   -- формирует ветки при Edit / Regenerate
  role            SMALLINT,    -- system / user / assistant / tool
  content_ref     TEXT,        -- текст или ссылка на blob при &gt; 32 КБ
  token_count     INT,
  model_id        TEXT,
  created_at      TIMESTAMPTZ,
  PRIMARY KEY (conversation_id, message_id)
)</code></pre>

      <h3>Как управлять длинным диалогом без разрушения Prefix Cache</h3>
      <p>Если в каждой реплике наивно вырезать старые сообщения по скользящему окну («оставим последние 20 сообщений»), префикс промпта меняется на каждом ходе, и GPU вынужден пересчитывать Prefill всей истории с нуля (hit rate Prefix Cache падает до 0%).</p>
      <p>Более грамотная схема — <strong>ступенчатая компакция (Checkpoint Summarization)</strong>:</p>
      <ol>
        <li>Пока длина активной ветки меньше порога (например, 24K токенов), история только дописывается в конец (append-only). На каждом новом ходе 90%+ префикса совпадает с предыдущим и попадает в KV Prefix Cache.</li>
        <li>Когда ветка пересекает порог, фоновый воркер суммаризирует ранний блок (например, первые 16K токенов) в компактный <code>summary_checkpoint</code> (~1K токенов) и привязывает его к узлу дерева.</li>
        <li>Дальше промпт собирается как <code>[System Prompt] + [Long-term User Memory] + [Summary Checkpoint] + [Хвост свежих реплик]</code>. Префикс снова остаётся стабильным следующие 15–20 ходов.</li>
      </ol>
      <p>Долговременную память пользователя (предпочтения, стек, язык ответов) хранят отдельно как компактный набор фактов (до 1–2K токенов), обновляемый асинхронно после завершения диалога, а не ищут по всей истории на каждом сообщении.</p>
    </section>

    <section class="lesson-section">
      <h2 id="tpm-and-routing">Токен-ориентированный Rate Limiter (RPM + TPM) и экономика маршрутизации</h2>
      <p>Классический Rate Limiter считает запросы в секунду (RPS/RPM). Для LLM это не работает: один запрос «Привет» стоит 15 токенов, а запрос «Проанализируй этот лог на 100K токенов и напиши отчёт на 4K токенов» нагружает GPU в 5 000 раз сильнее. Поэтому API и веб-чат ограничивают одновременно по трём измерениям: <strong>RPM</strong> (requests/min), <strong>TPM</strong> (tokens/min) и <strong>Max Concurrent Streams</strong>.</p>
      <p>Главная сложность TPM: <strong>число выходных токенов неизвестно в момент прихода запроса</strong>. Решение уровня Staff — двухфазный протокол <strong>Reserve → Reconcile</strong> на атомарном Lua-скрипте в Redis:</p>
      <ol>
        <li><strong>До запуска инференса (Reserve):</strong> быстро считаем входные токены (быстрый токенизатор на Rust вроде <code>tiktoken</code> занимает ~0.5 мс) и добавляем оценку выхода <code>estimated_out = min(max_tokens, p75_output)</code>. Если <code>input + estimated_out</code> не помещается в TPM-бакет клиента, сразу возвращаем <code>HTTP 429</code> с заголовками <code>x-ratelimit-reset-tokens</code>.</li>
        <li><strong>После окончания стрима (Reconcile):</strong> когда генерация завершилась или была отменена, вычисляем разницу <code>delta = estimated_out - actual_out</code> (с учётом веса выходных токенов — обычно 1 выходной токен стоит в 3–5 раз дороже входного) и возвращаем неиспользованный остаток обратно в бакет.</li>
      </ol>

      <div class="widget-card" id="chatSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор ChatGPT: RPM/TPM-лимитер, SSE-соединения и роутинг моделей</div>
            <div class="widget-subtitle">Проверьте, как размер промпта, Prefix Cache и доля лёгкой модели меняют стоимость и отказы 429</div>
          </div>
          <span class="badge badge-accent">Симулятор нагрузки</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="chatPresets">
            <button type="button" class="preset-btn" data-preset="free">Free-тариф (короткие чаты)</button>
            <button type="button" class="preset-btn" data-preset="enterprise">Enterprise API (длинные доки)</button>
            <button type="button" class="preset-btn" data-preset="agent">Агент с инструментами</button>
            <button type="button" class="preset-btn" data-preset="spike">Вирусный всплеск (×4 RPM)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="chatRpm">Нагрузка тенанта / сегмента (RPM)</label>
                <span class="calc-field-val" id="chatRpmVal"></span>
              </div>
              <input type="range" id="chatRpm" min="10" max="2000" step="10" value="180" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="chatInTok">Средний входной промпт (токенов)</label>
                <span class="calc-field-val" id="chatInTokVal"></span>
              </div>
              <input type="range" id="chatInTok" min="200" max="32000" step="200" value="4000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="chatOutTok">Средний ответ модели (токенов)</label>
                <span class="calc-field-val" id="chatOutTokVal"></span>
              </div>
              <input type="range" id="chatOutTok" min="50" max="4000" step="50" value="600" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="chatTpmQuota">Квота TPM (тыс. токенов/мин)</label>
                <span class="calc-field-val" id="chatTpmQuotaVal"></span>
              </div>
              <input type="range" id="chatTpmQuota" min="100" max="5000" step="100" value="1000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="chatSmallShare">Доля запросов на лёгкой модели (8B / Mini)</label>
                <span class="calc-field-val" id="chatSmallShareVal"></span>
              </div>
              <input type="range" id="chatSmallShare" min="0" max="100" step="5" value="65" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="chatCacheHit">Prefix Cache Hit Rate (%)</label>
                <span class="calc-field-val" id="chatCacheHitVal"></span>
              </div>
              <input type="range" id="chatCacheHit" min="0" max="90" step="5" value="60" />
            </div>
          </div>

          <div class="calc-metrics" id="chatMetrics"></div>
          <div class="calc-verdict" id="chatVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="moderation-routing">Конвейер модерации и маршрутизация между моделями</h2>
      <p>Нельзя ждать конца всей генерации (15 секунд), чтобы проверить ответ на токсичность, утечку PII или запрещённые инструкции, но и нельзя отправлять текст совсем без проверки. В продакшене модерация работает в два контура:</p>
      <ul>
        <li><strong>Input Guardrail (синхронно, бюджет 15–40 мс):</strong> компактный классификатор (DeBERTa / Llama-Guard 1B–3B на GPU) проверяет входной запрос на jailbreak, prompt injection и запрещённый контент параллельно с загрузкой истории диалога из БД.</li>
        <li><strong>Output Streaming Guardrail (скользящее окно):</strong> токены буферизуются микроокном в 16–32 токена (задержка всего ~250–400 мс — почти незаметна глазу) и проверяются быстрым классификатором с накопленным контекстом. При срабатывании стриминг немедленно обрывается, а клиент получает событие <code>event: moderation_replace</code>, заменяющее частично показанный текст на стандартное предупреждение.</li>
      </ul>

      <h3>Маршрутизация: как не разориться на тяжёлой модели</h3>
      <p>Разница в себестоимости между флагманской reasoning-моделью и быстрой малой моделью (8B / Mini) достигает <strong>10–25×</strong>. По статистике реальных продуктов 55–70% обращений — простые задачи: перевод, исправление стиля, классификация, уточнение синтаксиса, короткие факты. Лёгкий роутер (классификатор сложности за 5–10 мс или каскад с проверкой уверенности) отправляет рутину на дешёвую модель, а сложный код, многошаговую логику и вызов инструментов — на флагман. При перегрузке флагманского пула роутер динамически понижает порог и сбрасывает часть бесплатного трафика на лёгкую модель вместо возврата HTTP 503.</p>

      <div class="widget-card" id="chatLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: многопользовательский AI-чат на 20M DAU с ветвлением диалогов, загрузкой файлов и тарифами Free/Pro</div>
          </div>
          <span class="badge badge-violet">Интервью: Design ChatGPT</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> REST API принимает сообщение, достаёт все строки диалога из PostgreSQL, вызывает LLM, ждёт полного ответа, сохраняет в базу и возвращает JSON. Лимит — 30 запросов в минуту на IP в Nginx.</p>
            <p><strong>Что сломается:</strong> без стриминга пользователи ловят таймауты прокси на длинных ответах; лимит по RPM позволяет одному клиенту слать промпты по 100K токенов и положить GPU-кластер; линейная таблица не поддерживает редактирование и ветки.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> базовый CRUD поверх API, нет понимания потоковой передачи и экономики токенов.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> SSE-стриминг поверх HTTP/2, дерево сообщений с <code>parent_id</code>, суммаризация длинных чатов, Redis Rate Limiter по RPM и TPM, асинхронное сохранение ответа после стрима и модерация входа/выхода.</p>
            <p><strong>Сильные стороны:</strong> правильный выбор SSE, учёт контекстного окна, разделение RPM и TPM.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> хороший Senior. Не разобраны гонка резервирования/возврата TPM, сохранение Prefix Cache при сжатии истории, возобновление стрима при обрыве мобильной сети и маршрутизация между моделями.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Делает стриминг устойчивым к обрывам и отмене.</strong> Воркер генерации пишет дельты в короткоживущий Redis Stream (TTL 5 мин), а шлюз читает их в SSE с <code>Last-Event-ID</code>. Реконнект мобильного клиента подхватывает поток без перезапуска GPU, а кнопка Stop шлёт сигнал отмены в воркер, немедленно освобождая KV-кэш.</p>
            <p><strong>2. Проектирует Reserve → Reconcile TPM и приоритеты.</strong> Атомарный Lua-скрипт резервирует <code>input + est_output</code> до инференса и возвращает остаток после завершения. Платный трафик (Pro/Enterprise) идёт в выделенный пул с гарантированным SLO, а Free-трафик при пике автоматически переводится роутером на малую модель.</p>
            <p><strong>3. Защищает Prefix Cache и безопасность инструментов.</strong> История сжимается ступенчатыми чекпоинтами (а не скользящим окном) ради >60% hit rate Prefix Cache. Вызов внешних инструментов (Python-интерпретатор, веб-поиск) изолирован в одноразовых Firecracker microVM с жёстким лимитом шагов (max 8 tool iterations), чтобы зациклившийся агент не сжёг бюджет.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> Staff-уровень. Балансирует UX, надёжность длинных соединений, безопасность и юнит-экономику GPU.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 производственных ловушек AI-чата</h2>
      <div class="accordion-list" id="chatTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Скрытая буферизация SSE в Nginx, Envoy или CDN</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> на локальной машине токены бегут плавно, а в продакшене пользователь 6 секунд смотрит на пустой экран, затем сразу вываливается весь абзац. Причина — буферизация ответа или сжатие gzip по умолчанию на реверс-прокси.</p>
            <p><strong>Защита:</strong> отдавайте заголовок <code>X-Accel-Buffering: no</code>, <code>Cache-Control: no-cache, no-transform</code>, отключайте response buffering для SSE-роутов и шлите SSE-комментарий <code>: keepalive\n\n</code> каждые 15 секунд, чтобы прокси не рвал соединение.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Учёт TPM только после завершения ответа (Post-factum Bypass)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> клиент с квотой 50K TPM одновременно открывает 40 параллельных запросов по 30K токенов. Поскольку счётчик обновляется только по завершении, все 40 проходят проверку и сжигают 1,2M токенов за один залп.</p>
            <p><strong>Защита:</strong> обязательно резервируйте входные токены + консервативную оценку выхода ДО отправки в инференс и ограничивайте число одновременных активных стримов (Max Concurrent Streams).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Зомби-генерации» после закрытия вкладки пользователем</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> пользователь увидел первые две строки, понял, что ошибся в промпте, и закрыл вкладку или нажал Stop. Бэкенд не прокинул отмену контекста в vLLM — GPU продолжает вхолостую генерировать ещё 2 000 токенов.</p>
            <p><strong>Защита:</strong> связывайте событие закрытия клиентского SSE-потока (или <code>POST /cancel</code>) с отменой gRPC-стрима до инференс-движка, но для мобильных сетей делайте короткую паузу (grace period 5–10 с), чтобы не рвать стрим при кратковременном переключении Wi-Fi/LTE.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Скользящее окно истории обнуляет Prefix Cache</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> на каждом сообщении из начала истории выбрасывается самая старая реплика. Поскольку KV-кэш зависит от точного совпадения всех токенов с начала промпта, каждый ход пересчитывает Prefill на 100% — расходы на входные токены растут в 3–5×.</p>
            <p><strong>Защита:</strong> держите системный промпт и раннюю историю неизменными, применяйте ступенчатую компакцию раз в N ходов, а динамические данные (текущее время до секунды!) не вставляйте в начало системного промпта.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Бесконечный цикл вызовов инструментов (Tool-Call Loop)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> внешний API поиска вернул пустой ответ или ошибку 500; модель решает попробовать ещё раз с тем же аргументом, и так 30 раз подряд, раздувая контекст до 128K токенов и сжигая $3 за один вопрос.</p>
            <p><strong>Защита:</strong> жёсткий лимит шагов оркестратора (<code>max_tool_steps</code>), детектор повторного вызова инструмента с теми же параметрами, общий бюджет токенов и времени на один пользовательский ход.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Потеря частичного ответа при падении воркера на 90% генерации</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> шлюз копит текст ответа в своей оперативной памяти и пишет в БД только в самом конце. При деплое или OOM пода пользователь уже прочитал 800 слов на экране, но после обновления страницы ответ исчез бесследно.</p>
            <p><strong>Защита:</strong> пишите промежуточный буфер генерации в Redis Stream и периодически (или при обрыве/отмене) сохраняйте в БД сообщение со статусом <code>partial / interrupted</code> с возможностью догенерировать продолжение.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по архитектуре ChatGPT</h2>
      <div class="widget-card" id="chatQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Проектирование AI-чата</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="chatQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="chatQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и распишите дизайн-решения для собственного B2B AI-чата с 500 000 пользователей:</p>
      <ol>
        <li>Спроектируйте схему таблиц диалогов и сообщений с поддержкой ветвления (Edit / Regenerate) и прикреплённых файлов (PDF/изображения).</li>
        <li>Напишите псевдокод двухфазного TPM-лимитера (Reserve + Reconcile) в Redis. Что делать, если воркер упал между резервированием и возвратом остатка?</li>
        <li>Как вы обеспечите плавный переход мобильного клиента через туннель без потери 10-секундного стрима?</li>
        <li>Оцените экономию на 1 млн запросов в месяц, если перевести 65% простых запросов с флагманской модели ($15 / 1M output) на малую модель ($0.60 / 1M output) и поднять Prefix Cache hit до 60%.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Grokking Modern System Design — Design ChatGPT</strong> — базовая декомпозиция сервиса диалогового ИИ.</li>
        <li><strong>WHATWG HTML Living Standard — Server-Sent Events (EventSource)</strong> — спецификация протокола SSE и механизма <code>Last-Event-ID</code>.</li>
        <li><strong>Anthropic &amp; OpenAI Prompt Caching Engineering Notes</strong> — структура стабильных префиксов, TTL кэша и экономика входных токенов.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Architecture Inspector */
    const chatNodes = {
      edge: {
        title: 'Edge / L7 Proxy (Cloudflare / Envoy / Nginx)',
        latency: '10–35 мс TLS + 0 мс буферизации',
        role: 'Терминирует HTTP/2 и HTTP/3 (QUIC), держит сотни тысяч долгих SSE-соединений, защищает от L7 DDoS и передаёт поток без буферизации.',
        failure: 'Стандартный <code>proxy_read_timeout 60s</code> или включённая буферизация рвут долгие рассуждения reasoning-моделей и замораживают стриминг.',
        mitigation: '<code>X-Accel-Buffering: no</code>, периодические SSE keep-alive комментарии каждые 15 с и отдельные лимиты на число открытых потоков на один IP/аккаунт.'
      },
      gateway: {
        title: 'Chat Gateway (Auth, RPM/TPM, Cancel)',
        latency: 'p50: 4 мс · p99: 15 мс',
        role: 'Авторизует пользователя, проверяет RPM, конкурентные потоки и делает предрезервацию TPM в Redis до постановки запроса в инференс.',
        failure: 'Учёт токенов постфактум позволяет обойти TPM-квоту залпом параллельных запросов.',
        mitigation: 'Атомарный Lua-скрипт Reserve → Reconcile, ограничение Max Concurrent Streams и проброс Idempotency-Key для защиты от двойного клика.'
      },
      context: {
        title: 'Context Builder (Дерево диалога и суммаризация)',
        latency: 'p50: 12 мс · p99: 35 мс',
        role: 'Восстанавливает активную ветку по <code>parent_id</code> до последнего <code>summary_checkpoint</code>, подклеивает память пользователя и вложения в рамках бюджета контекста.',
        failure: 'Вставка меняющегося до секунды timestamp в начало системного промпта или скользящее окно на каждом шаге обнуляют Prefix Cache.',
        mitigation: 'Стабильный append-only префикс + ступенчатая фоновая компакция, кэширование горячей ветки диалога в Redis.'
      },
      guard: {
        title: 'Safety & Model Router',
        latency: '15–45 мс (параллельно с Context Builder)',
        role: 'Проверяет вход на инъекции и запрещённый контент, а затем направляет запрос либо на быструю дешёвую модель (8B/Mini), либо на флагманскую модель.',
        failure: 'Слишком агрессивный классификатор даёт ложные блокировки на технический код («kill process», «SQL injection test»), а слишком медленный — бьёт по TTFT.',
        mitigation: 'Запуск Input Moderation параллельно с чтением БД, выделенный малый классификатор на GPU и настройка порогов с регулярным аудитом false positives.'
      },
      orch: {
        title: 'Inference Orchestrator (Small / Frontier Pools)',
        latency: 'TTFT 250–900 мс · TPOT 20–40 мс',
        role: 'Управляет циклом генерации и вызовов инструментов (tool calls), маршрутизирует на реплики с горячим Prefix Cache и обрабатывает отмену стрима.',
        failure: 'Зацикленный агент вызывает инструмент 50 раз подряд или перегружает флагманский пул бесплатным трафиком.',
        mitigation: 'Жёсткий лимит шагов агента (max 6–8), приоритизация платных очередей и автоматический downgrade Free-трафика при росте ожидания.'
      },
      outguard: {
        title: 'Streaming Output Moderation',
        latency: 'Окно 16–32 токена (~250–400 мс)',
        role: 'Проверяет генерируемые чанки на лету до отправки клиенту и мгновенно прерывает стрим при нарушении политики безопасности или утечке секретов.',
        failure: 'Синхронная проверка всего ответа целиком убивает UX (задержка 10+ секунд), а проверка по 1 токену пропускает смысл фразы.',
        mitigation: 'Скользящее окно с накопленным контекстом на лёгкой модели-классификаторе + событие <code>moderation_replace</code> для замены текста на клиенте.'
      },
      redis: {
        title: 'Redis: TPM-бакеты и буфер SSE-стримов',
        latency: '0.5–2 мс',
        role: 'Хранит скользящие лимиты RPM/TPM и временный Redis Stream активной генерации (TTL 5 мин) для возобновления по <code>Last-Event-ID</code>.',
        failure: 'Отказ Redis останавливает все новые запросы, если лимитер работает в режиме fail-closed без локального запаса.',
        mitigation: 'Кластер Redis с репликами + локальные микроквоты в памяти шлюза (fail-open с консервативным локальным лимитом при потере связи с Redis).'
      },
      historydb: {
        title: 'Conversation DB (DAG сообщений) + Object Storage',
        latency: 'Чтение ветки: 5–20 мс',
        role: 'Хранит структуру веток диалога (шардирование по <code>user_id</code> / <code>conversation_id</code>), а крупные вложения, изображения и длинные артефакты — в S3.',
        failure: 'Хранение 50-мегабайтных PDF и base64-картинок прямо в строках OLTP-базы раздувает WAL, бэкапы и кэш буферов.',
        mitigation: 'В БД только текст до 32 КБ и ссылки <code>content_ref</code> на S3; партиционирование и архивирование старых диалогов.'
      },
      tools: {
        title: 'Tool Execution Sandbox (Code / Web / MCP)',
        latency: '200 мс – 15 с (жёсткий таймаут)',
        role: 'Выполняет код пользователя, веб-поиск и вызовы внешних API в изолированных одноразовых контейнерах / Firecracker microVM.',
        failure: 'Побег из песочницы, SSRF во внутреннюю корпоративную сеть или DoS-скрипт внутри интерпретатора.',
        mitigation: 'MicroVM без доступа к внутренней сети (egress allowlist), жёсткие cgroups по CPU/RAM/диску, удаление среды сразу после сессии.'
      },
      billing: {
        title: 'Kafka: Аудит, Биллинг и Reconcile',
        latency: 'Асинхронно (< 1 с до учёта)',
        role: 'Принимает события завершения генерации с точным числом input / cached / output токенов, обновляет биллинг, аналитику стоимости и возвращает остаток TPM.',
        failure: 'Потеря события при падении шлюза приводит к недоучёту биллинга или «зависшей» резервации TPM.',
        mitigation: 'TTL на резервацию токенов (60 с), идемпотентный ключ <code>generation_id</code> в биллинговом леджере и асинхронный ретрай через локальный буфер.'
      }
    };

    const chatInspector = rootEl.querySelector('#chatInspector');
    const chatSvgNodes = rootEl.querySelectorAll('#chatDiagramWidget .svg-node');

    function renderChatInspector(key) {
      const info = chatNodes[key];
      if (!info || !chatInspector) return;
      chatSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      chatInspector.innerHTML = `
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

    chatSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderChatInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderChatInspector(node.dataset.node);
        }
      });
    });
    renderChatInspector('edge');

    /* 2. SSE + TPM + Routing Cost Simulator */
    const presets = {
      free: { rpm: 300, inTok: 1600, outTok: 450, tpmK: 1000, smallPct: 80, cachePct: 50 },
      enterprise: { rpm: 120, inTok: 14000, outTok: 900, tpmK: 2000, smallPct: 30, cachePct: 75 },
      agent: { rpm: 240, inTok: 10000, outTok: 1200, tpmK: 2500, smallPct: 20, cachePct: 80 },
      spike: { rpm: 1200, inTok: 4000, outTok: 600, tpmK: 3000, smallPct: 65, cachePct: 55 }
    };

    const els = {
      rpm: rootEl.querySelector('#chatRpm'),
      inTok: rootEl.querySelector('#chatInTok'),
      outTok: rootEl.querySelector('#chatOutTok'),
      tpmK: rootEl.querySelector('#chatTpmQuota'),
      smallPct: rootEl.querySelector('#chatSmallShare'),
      cachePct: rootEl.querySelector('#chatCacheHit'),
      rpmVal: rootEl.querySelector('#chatRpmVal'),
      inTokVal: rootEl.querySelector('#chatInTokVal'),
      outTokVal: rootEl.querySelector('#chatOutTokVal'),
      tpmKVal: rootEl.querySelector('#chatTpmQuotaVal'),
      smallPctVal: rootEl.querySelector('#chatSmallShareVal'),
      cachePctVal: rootEl.querySelector('#chatCacheHitVal'),
      metrics: rootEl.querySelector('#chatMetrics'),
      verdict: rootEl.querySelector('#chatVerdict')
    };

    function recalcChat() {
      if (!els.rpm) return;
      const rpm = Number(els.rpm.value);
      const inTok = Number(els.inTok.value);
      const outTok = Number(els.outTok.value);
      const tpmQuota = Number(els.tpmK.value) * 1000;
      const smallShare = Number(els.smallPct.value) / 100;
      const cacheHit = Number(els.cachePct.value) / 100;

      els.rpmVal.textContent = `${rpm} RPM (${(rpm / 60).toFixed(1)} RPS)`;
      els.inTokVal.textContent = `${inTok.toLocaleString('ru-RU')} ток.`;
      els.outTokVal.textContent = `${outTok.toLocaleString('ru-RU')} ток.`;
      els.tpmKVal.textContent = `${Number(els.tpmK.value).toLocaleString('ru-RU')}K TPM`;
      els.smallPctVal.textContent = `${Math.round(smallShare * 100)}% лёгкая`;
      els.cachePctVal.textContent = `${Math.round(cacheHit * 100)}% hit`;

      // Actual TPM (raw) and Reserve TPM (assuming conservative 1.6x output reservation before reconcile)
      const actualTpm = rpm * (inTok + outTok);
      const reservedTpm = rpm * (inTok + outTok * 1.6);
      const quotaRatio = actualTpm / tpmQuota;
      const rejectedPct = quotaRatio > 1 ? Math.min(95, Math.round(((quotaRatio - 1) / quotaRatio) * 100)) : 0;

      // Average SSE stream duration: TTFT (~0.5s + prefill) + outTok / 35 tok/s
      const effectivePrefillTok = inTok * (1 - cacheHit);
      const avgDurationSec = 0.45 + effectivePrefillTok / 12000 + outTok / 35;
      const concurrentSse = Math.ceil((rpm / 60) * avgDurationSec);

      // Pricing model per 1M tokens:
      // Frontier: $3.00 input ($0.30 cached), $15.00 output
      // Small:    $0.15 input ($0.02 cached), $0.60 output
      const frontierShare = 1 - smallShare;
      const inputCostPer1M =
        frontierShare * ((1 - cacheHit) * 3.0 + cacheHit * 0.3) +
        smallShare * ((1 - cacheHit) * 0.15 + cacheHit * 0.02);
      const outputCostPer1M = frontierShare * 15.0 + smallShare * 0.6;

      const costPer1MReqs = (inTok * inputCostPer1M + outTok * outputCostPer1M);
      // Baseline: 100% frontier, 0% cache
      const baselineCostPer1MReqs = inTok * 3.0 + outTok * 15.0;
      const savingsPct = Math.round((1 - costPer1MReqs / baselineCostPer1MReqs) * 100);

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Фактический расход TPM</div>
          <div class="metric-value" style="color: ${quotaRatio > 1 ? 'var(--rose)' : 'var(--text)'};">${(actualTpm / 1000).toFixed(0)}K / ${(tpmQuota / 1000).toFixed(0)}K</div>
          <div class="metric-hint">резерв до reconcile: ${(reservedTpm / 1000).toFixed(0)}K TPM</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Доля отказов HTTP 429</div>
          <div class="metric-value" style="color: ${rejectedPct > 0 ? 'var(--rose)' : 'var(--emerald)'};">${rejectedPct}%</div>
          <div class="metric-hint">${rejectedPct > 0 ? 'упор в квоту TPM' : 'укладывается в квоту'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Одновременных SSE-потоков</div>
          <div class="metric-value">${concurrentSse}</div>
          <div class="metric-hint">ср. длительность стрима ${avgDurationSec.toFixed(1)} с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Стоимость 1M запросов</div>
          <div class="metric-value">$${Math.round(costPer1MReqs).toLocaleString('ru-RU')}</div>
          <div class="metric-hint">без роутера и кэша: $${Math.round(baselineCostPer1MReqs).toLocaleString('ru-RU')}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Экономия от роутинга + кэша</div>
          <div class="metric-value" style="color: var(--emerald);">−${savingsPct}%</div>
          <div class="metric-hint">${Math.round(smallShare * 100)}% Mini · ${Math.round(cacheHit * 100)}% Prefix hit</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка TTFT (с кэшем)</div>
          <div class="metric-value">${Math.round((0.35 + effectivePrefillTok / 12000) * 1000)} мс</div>
          <div class="metric-hint">реальный Prefill: ${Math.round(effectivePrefillTok).toLocaleString('ru-RU')} ток.</div>
        </div>
      `;

      const notes = [];
      if (quotaRatio > 1) {
        notes.push(`Нагрузка ${(actualTpm / 1000).toFixed(0)}K TPM пробивает квоту — ~${rejectedPct}% запросов получат HTTP 429. Снизьте входной контекст компакцией или поднимите квоту/переведите часть трафика на лёгкую модель.`);
      } else if (reservedTpm > tpmQuota) {
        notes.push(`Фактический TPM влезает в квоту, но пик предварительной резервации (${(reservedTpm / 1000).toFixed(0)}K) превышает лимит: занижайте оценку выхода по реальному p75 модели и возвращайте остаток сразу после стрима.`);
      } else {
        notes.push(`Квоты TPM хватает с запасом (утилизация ${Math.round(quotaRatio * 100)}%).`);
      }

      if (smallShare < 0.3 && costPer1MReqs > 15000) {
        notes.push('Большая доля флагманской модели делает юнит-экономику тяжёлой — классификатор сложности на входе способен снять 50–70% расходов без заметной потери качества.');
      }
      if (cacheHit < 0.4 && inTok >= 6000) {
        notes.push('При длинных промптах и низком Prefix Cache hit вы переплачиваете за повторный Prefill — проверьте стабильность системного промпта и маршрутизацию сессий.');
      }

      els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['rpm', 'inTok', 'outTok', 'tpmK', 'smallPct', 'cachePct'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcChat);
    });

    rootEl.querySelectorAll('#chatPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.rpm.value = p.rpm;
        els.inTok.value = p.inTok;
        els.outTok.value = p.outTok;
        els.tpmK.value = p.tpmK;
        els.smallPct.value = p.smallPct;
        els.cachePct.value = p.cachePct;
        recalcChat();
      });
    });
    recalcChat();

    /* 3. Tabs */
    const tabsWidget = rootEl.querySelector('#chatLevelsWidget');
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
    rootEl.querySelectorAll('#chatTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Почему для стриминга ответов ChatGPT обычно выбирают SSE поверх HTTP/2 вместо WebSocket?',
        options: [
          'WebSocket не поддерживает передачу UTF-8',
          'SSE быстрее обрабатывает матрицы на GPU',
          'Браузеры ограничивают WebSocket до 10 КБ в секунду',
          'Трафик асимметричный (один POST → поток токенов), а SSE работает через стандартные L7-прокси, HTTP/2-мультиплексирование и поддерживает возобновление через Last-Event-ID без отдельного stateful-флота'
        ],
        answer: 3,
        explanation: 'SSE намного проще эксплуатировать за балансировщиками и CDN. Отмена генерации решается закрытием потока или быстрым POST /cancel.'
      },
      {
        q: '2. Как защитить TPM-лимитер от ситуации, когда клиент с квотой 50K TPM шлёт 20 параллельных запросов по 20K токенов одновременно?',
        options: [
          'Делать двухфазный учёт в Redis: атомарно резервировать input + оценку output до запуска инференса и возвращать неиспользованный остаток (reconcile) после завершения стрима',
          'Считать токены раз в час по логам Kafka',
          'Ограничивать только RPM = 100',
          'Отключать стриминг для всех клиентов'
        ],
        answer: 0,
        explanation: 'Учёт постфактум оставляет окно гонки на всю длительность генерации (5–30 секунд). Двухфазный Reserve → Reconcile плюс лимит одновременных стримов закрывает эту дыру.'
      },
      {
        q: '3. Как лучше хранить диалоги ChatGPT, если пользователь может редактировать прошлые реплики и перегенерировать ответы, переключаясь между версиями?',
        options: [
          'Как один JSON-массив внутри строки таблицы conversations',
          'Как плоский append-only лог без связей, отсортированный по created_at',
          'Как дерево сообщений, где каждая запись ссылается на parent_id, а диалог хранит указатель на текущий лист (current_leaf_id)',
          'Только в localStorage браузера'
        ],
        answer: 2,
        explanation: 'Модель дерева через parent_id позволяет мгновенно создавать новые ветки при Edit/Regenerate, не дублируя и не перезаписывая старые сообщения.'
      },
      {
        q: '4. После добавления текущей даты и времени с точностью до секунды в первую строку системного промпта расходы на входные токены выросли в 3 раза, а TTFT ухудшился. Почему?',
        options: [
          'Модель тратит много токенов на чтение даты',
          'Меняющийся каждую секунду префикс ломает точное совпадение в KV Prefix Cache — кэш промахивается на каждом запросе',
          'Сработала защита от prompt injection',
          'Redis перестал принимать Lua-скрипты'
        ],
        answer: 1,
        explanation: 'KV Prefix Caching требует побайтового/потокенного совпадения начала промпта. Динамические поля вроде точного времени нужно переносить в конец промпта или округлять до даты.'
      },
      {
        q: '5. Как совместить модерацию ответов модели с низким TTFT при стриминге?',
        options: [
          'Дождаться полной генерации ответа, проверить и только потом отдать пользователю',
          'Отключить модерацию вывода и полагаться только на системный промпт',
          'Буферизовать поток коротким скользящим окном (16–32 токена), проверять быстрым классификатором с накопленным контекстом и обрывать/заменять стрим при срабатывании',
          'Проверять только первый и последний токен ответа'
        ],
        answer: 2,
        explanation: 'Микроокно в 16–32 токена добавляет ~300 мс, сохраняет плавность стриминга и позволяет вовремя остановить генерацию при нарушении политик безопасности.'
      },
      {
        q: '6. Мобильный клиент потерял связь на 4 секунды посреди генерации длинного ответа. Как избежать повторного запуска дорогой LLM?',
        options: [
          'Писать токены генерации в короткоживущий буфер (Redis Stream с TTL), отдавать клиенту event id и при переподключении с Last-Event-ID досылать пропущенный хвост',
          'Никак — при обрыве TCP генерацию всегда приходится запускать заново',
          'Переключиться на UDP',
          'Увеличить TCP keepalive до 2 часов'
        ],
        answer: 0,
        explanation: 'Развязка жизненного цикла генерации и конкретного HTTP-соединения через короткий буфер в Redis Streams защищает мобильных пользователей от обрывов без лишних затрат GPU.'
      }
    ];

    const quizContainer = rootEl.querySelector('#chatQuizContainer');
    const quizResetBtn = rootEl.querySelector('#chatQuizResetBtn');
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

    if (quizResetBtn) {
      quizResetBtn.addEventListener('click', () => {
        Object.keys(answers).forEach((k) => delete answers[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 6. Practice Notes */
    const practiceBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceBtn) {
      practiceBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
