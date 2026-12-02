window.SD_LESSONS['42-design-ai-code-assistant'] = {
  lead: 'AI-ассистент для кода уровня Cursor и Copilot — это две физически разные системы под одной крышей IDE: сверхбыстрое Tab-автодополнение с бюджетом до 250 мс и глубокий агентский контур, которому нужен актуальный граф всего репозитория.',
  html: `
    <section class="lesson-section">
      <h2 id="two-loops">Два разных контура: Tab-автодополнение vs Агентский чат</h2>
      <p>Главная ошибка при проектировании AI IDE — пытаться обслуживать автодополнение по клавише Tab и агентские правки по всему репозиторию одним и тем же конвейером и одной моделью. У этих сценариев несовместимые требования по задержке, контексту и стоимости.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>Контур 1: Tab-автодополнение (FIM / Next-Edit)</th>
              <th>Контур 2: Агентский чат и рефакторинг</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Бюджет задержки</strong></td>
              <td class="mono">p50 &lt; 150 мс · p99 &lt; 250–300 мс (весь ответ)</td>
              <td class="mono">TTFT 0.6–2 с · выполнение 5–60 с</td>
            </tr>
            <tr>
              <td><strong>Частота вызовов</strong></td>
              <td>Очень высокая: 300–1 500 запросов на разработчика в час (после пауз набора)</td>
              <td>Низкая: 5–30 запросов в час, но многошаговые (tool calls)</td>
            </tr>
            <tr>
              <td><strong>Формат задачи</strong></td>
              <td><strong>Fill-in-the-Middle (FIM)</strong>: предсказать недостающий блок между <code>&lt;prefix&gt;</code> и <code>&lt;suffix&gt;</code> (или diff ближайших строк)</td>
              <td>Понимание архитектуры, поиск по репо, генерация патчей в нескольких файлах, запуск тестов</td>
            </tr>
            <tr>
              <td><strong>Модель</strong></td>
              <td>Специализированная компактная модель (1.5B–16B, FP8 + Speculative Edit)</td>
              <td>Флагманская reasoning/coding модель с длинным контекстом (64K–200K)</td>
            </tr>
            <tr>
              <td><strong>Контекст</strong></td>
              <td>4K–8K токенов: локальный файл, открытые соседние вкладки, типы из LSP, последние правки</td>
              <td>32K–128K: семантический индекс репо, AST-граф вызовов, git diff, логи тестов</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Почему для автодополнения обязателен Fill-in-the-Middle (FIM)</h3>
      <p>Разработчик почти никогда не пишет код только в самом конце файла — он правит середину функции, добавляет ветку <code>if</code> или заполняет аргументы метода. Обычная авторегрессионная модель видит только текст выше курсора. Модели, обученные с задачей <strong>FIM</strong>, получают структурированный промпт:</p>
      <pre><code>&lt;|fim_prefix|&gt;  ...импорты, типы из соседних вкладок, код до курсора...
&lt;|fim_suffix|&gt;  ...код после курсора до конца функции/файла...
&lt;|fim_middle|&gt;  [модель генерирует ровно недостающий фрагмент]</code></pre>
      <p>Более продвинутый шаг (Cursor Tab / Next-Edit Prediction) — передавать ещё и историю последних 3–5 диффов редактора: модель предсказывает не только вставку в позиции курсора, но и правку 5 строками ниже, когда вы переименовали поле структуры.</p>
    </section>

    <section class="lesson-section">
      <h2 id="latency-budget">Бюджет задержки &lt; 250 мс: кэширование префиксов и отмена запросов</h2>
      <p>Человек чувствует «отзывчивость» редактора при задержке ниже 150–250 мс. Если подсказка появляется через 700 мс, разработчик уже напечатал следующие три символа, подсказка моргает и раздражает, а показатель <strong>Acceptance Rate</strong> (доля принятых подсказок) падает вдвое.</p>
      <p>Чтобы уложиться в 250 мс end-to-end, клиент IDE и сервер работают в жёсткой связке:</p>
      <ul>
        <li><strong>Умный Debounce (40–90 мс) + AbortController:</strong> не стреляйте запросом на каждое нажатие клавиши. Ждите микропаузу набора (а после перевода строки или точки <code>obj.</code> — короче, ~30 мс). Как только пользователь нажал новую клавишу, клиент мгновенно отменяет летящий HTTP/2 запрос, а бэкенд прокидывает cancel в GPU, чтобы не тратить 60% кластера на уже устаревшие позиции курсора.</li>
        <li><strong>Клиентский спекулятивный кэш:</strong> если модель уже вернула 30 токенов подсказки, а пользователь сам напечатал первые 4 символа, совпадающие с подсказкой, IDE просто сдвигает окно уже полученного ответа (0 мс задержки) без похода на сервер.</li>
        <li><strong>Стабильный Prefix Cache:</strong> в FIM-промпте статический контекст (открытые вкладки, типы, верхняя часть файла) кладут <em>в самое начало</em>, а меняющийся суффикс и 50 строк вокруг курсора — в конец. При каждом новом символе 85–95% KV-кэша уже прогрето на ближайшей реплике GPU (sticky session по <code>workspace_id</code>).</li>
      </ul>

      <div class="widget-card" id="codeBudgetWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор бюджета Tab-автодополнения (&lt; 250 мс)</div>
            <div class="widget-subtitle">Смоделируйте, как размер модели, сеть, Prefix Cache и Speculative Decoding влияют на отклик в IDE</div>
          </div>
          <span class="badge badge-accent">Цель: ≤ 250 мс</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="codePresets">
            <button type="button" class="preset-btn" data-preset="ideal">Региональный Edge + 7B + Cache</button>
            <button type="button" class="preset-btn" data-preset="nocache">Без Prefix Cache (холодный Prefill)</button>
            <button type="button" class="preset-btn" data-preset="heavy">Слишком тяжёлая модель (32B)</button>
            <button type="button" class="preset-btn" data-preset="remote">Дальний регион (110 мс RTT)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cbDebounce">Клиентский Debounce (мс)</label>
                <span class="calc-field-val" id="cbDebounceVal"></span>
              </div>
              <input type="range" id="cbDebounce" min="20" max="150" step="10" value="50" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cbRtt">Сетевой RTT до Edge / GPU (мс)</label>
                <span class="calc-field-val" id="cbRttVal"></span>
              </div>
              <input type="range" id="cbRtt" min="10" max="140" step="5" value="30" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cbModel">FIM-модель (FP8 на H100)</label>
                <span class="calc-field-val" id="cbModelVal"></span>
              </div>
              <input type="range" id="cbModel" min="0" max="2" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cbTokens">Длина подсказки (токенов)</label>
                <span class="calc-field-val" id="cbTokensVal"></span>
              </div>
              <input type="range" id="cbTokens" min="8" max="64" step="4" value="24" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cbPrefixHit">Prefix Cache Hit Rate (%)</label>
                <span class="calc-field-val" id="cbPrefixHitVal"></span>
              </div>
              <input type="range" id="cbPrefixHit" min="0" max="95" step="5" value="85" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cbSpec">Speculative / Multi-Token ускорение</label>
                <span class="calc-field-val" id="cbSpecVal"></span>
              </div>
              <input type="range" id="cbSpec" min="0" max="1" step="1" value="1" />
            </div>
          </div>

          <div id="cbStackedBar" style="margin: 6px 0 18px;"></div>
          <div class="calc-metrics" id="cbMetrics"></div>
          <div class="calc-verdict" id="cbVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="merkle-sync">Сбор контекста, AST-чанкинг и Merkle-синхронизация репозитория</h2>
      <p>Репозиторий корпоративного продукта может содержать 50 000–500 000 файлов. Загружать их заново при каждом открытии IDE или ветки git невозможно ни по сети, ни по стоимости эмбеддингов. Продакшен-решения (Cursor, Cody) строят двухуровневый сбор контекста:</p>
      <ol>
        <li><strong>Локальный быстрый контекст (внутри IDE, 5–15 мс):</strong> парсер <strong>Tree-sitter</strong> инкрементально держит в памяти AST открытых файлов. Позиция курсора мгновенно даёт enclosing function/class, список импортов, определения типов из <strong>LSP (Language Server Protocol)</strong> и 3–5 последних открытых вкладок (отранжированных по совпадению символов — Jaccard similarity).</li>
        <li><strong>Удалённый семантический индекс всего репо через Merkle-дерево:</strong> IDE локально вычисляет SHA-256 хэш каждого файла и строит иерархическое <strong>Merkle-дерево каталогов</strong> (хэш папки = хэш отсортированных хэшей детей). Каждые 1–3 минуты или при смене ветки клиент сравнивает <em>один корневой хэш</em> (32 байта) с сервером. Если корень совпал — трафик равен нулю. Если нет — клиент и сервер за <code>O(k log N)</code> раундтрипов находят ровно те <code>k</code> изменённых файлов и отправляют только их.</li>
      </ol>

      <div class="callout callout-tip">
        <div class="callout-title">Дедупликация индекса на уровне команды</div>
        <p>Если 300 инженеров работают в одном монорепозитории, 99% их файлов идентичны. Храня эмбеддинги чанков по <strong>content-addressed ключу</strong> <code>hash(encrypted_chunk_content)</code> внутри одного тенанта (или хэша git blob), сервер не считает эмбеддинги 300 раз — новый разработчик получает готовый индекс 100 000 файлов за 2 секунды, а локальные незакоммиченные правки накладываются тонким дельта-слоем поверх базового коммита.</p>
      </div>

      <div class="widget-card" id="codeDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Двухконтурная архитектура AI IDE + Merkle-синхронизация</div>
            <div class="widget-subtitle">Кликните по любому компоненту для разбора задержек, протоколов и рисков безопасности</div>
          </div>
          <span class="badge badge-emerald">Fast FIM (&lt;250 мс) + Deep Agent</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 300" role="img" aria-label="Схема двухконтурного AI-ассистента для кода с локальным AST, Merkle-синхронизацией и песочницей">
              <defs>
                <marker id="arrow-42" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Fast path arrows -->
                <line class="svg-arrow" x1="158" y1="68" x2="206" y2="68" marker-end="url(#arrow-42)" />
                <line class="svg-arrow" x1="348" y1="68" x2="396" y2="68" marker-end="url(#arrow-42)" />
                <line class="svg-arrow" x1="554" y1="68" x2="604" y2="68" marker-end="url(#arrow-42)" />

                <!-- Sync & Agent path arrows -->
                <path class="svg-arrow" d="M 84 106 L 84 198" marker-end="url(#arrow-42)" />
                <line class="svg-arrow" x1="158" y1="234" x2="206" y2="234" marker-end="url(#arrow-42)" />
                <line class="svg-arrow" x1="356" y1="234" x2="404" y2="234" marker-end="url(#arrow-42)" />
                <line class="svg-arrow" x1="564" y1="234" x2="612" y2="234" marker-end="url(#arrow-42)" />
                <!-- Index feeds Agent -->
                <path class="svg-arrow" d="M 484 198 L 484 148 L 690 148 L 690 198" marker-end="url(#arrow-42)" stroke-dasharray="4 4" />
              </g>

              <text x="14" y="20" style="fill: var(--accent); font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;">FAST PATH: TAB AUTOCOMPLETE (&lt; 250 МС)</text>
              <text x="14" y="186" style="fill: var(--emerald); font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;">SYNC &amp; DEEP PATH: MERKLE INDEX + AGENT</text>

              <!-- Row 1 Fast Path -->
              <g class="svg-node active" data-node="ide" tabindex="0">
                <rect x="12" y="34" width="144" height="70" rx="10" />
                <text class="node-label" x="84" y="62" text-anchor="middle">IDE Client</text>
                <text class="node-sub" x="84" y="81" text-anchor="middle">Tree-sitter + LSP</text>
              </g>

              <g class="svg-node" data-node="edgefim" tabindex="0">
                <rect x="208" y="34" width="138" height="70" rx="10" />
                <text class="node-label" x="277" y="62" text-anchor="middle">Edge FIM Proxy</text>
                <text class="node-sub" x="277" y="81" text-anchor="middle">Abort + Sticky KV</text>
              </g>

              <g class="svg-node" data-node="fimpool" tabindex="0">
                <rect x="398" y="34" width="154" height="70" rx="10" />
                <text class="node-label" x="475" y="62" text-anchor="middle">FIM Model Pool</text>
                <text class="node-sub" x="475" y="81" text-anchor="middle">7B FP8 + Speculative</text>
              </g>

              <g class="svg-node" data-node="postproc" tabindex="0">
                <rect x="606" y="34" width="218" height="70" rx="10" />
                <text class="node-label" x="715" y="62" text-anchor="middle">Client Speculative Cache</text>
                <text class="node-sub" x="715" y="81" text-anchor="middle">Stop tokens + AST bracket check</text>
              </g>

              <!-- Row 2 Sync & Agent -->
              <g class="svg-node" data-node="merkle" tabindex="0">
                <rect x="12" y="200" width="144" height="68" rx="10" />
                <text class="node-label" x="84" y="227" text-anchor="middle">Merkle Sync</text>
                <text class="node-sub" x="84" y="246" text-anchor="middle">Diff O(k log N)</text>
              </g>

              <g class="svg-node" data-node="astchunk" tabindex="0">
                <rect x="208" y="200" width="146" height="68" rx="10" />
                <text class="node-label" x="281" y="227" text-anchor="middle">AST Chunker</text>
                <text class="node-sub" x="281" y="246" text-anchor="middle">Zero-Retention + Path</text>
              </g>

              <g class="svg-node" data-node="repoindex" tabindex="0">
                <rect x="406" y="200" width="156" height="68" rx="10" />
                <text class="node-label" x="484" y="227" text-anchor="middle">Tenant Vector + Graph</text>
                <text class="node-sub" x="484" y="246" text-anchor="middle">HNSW + Symbol Graph</text>
              </g>

              <g class="svg-node" data-node="sandbox" tabindex="0">
                <rect x="614" y="200" width="210" height="68" rx="10" />
                <text class="node-label" x="719" y="227" text-anchor="middle">Agent &amp; Exec Sandbox</text>
                <text class="node-sub" x="719" y="246" text-anchor="middle">Frontier + Firecracker VM</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="codeInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="privacy-sandbox">Приватность кода, Zero Data Retention и песочница исполнения</h2>
      <p>Исходный код — главный интеллектуальный актив компании. Для корпоративного внедрения (банки, финтех, крупные SaaS) архитектура приватности определяет, пропустят ли продукт через службу безопасности:</p>
      <ul>
        <li><strong>Zero Data Retention (ZDR) и запрет обучения:</strong> фрагменты кода не сохраняются в логах прокси, телеметрии и базах аналитики, а в памяти инференса живут ровно время генерации. Для векторного индекса на сервере хранят только эмбеддинги, обфусцированные пути файлов (зашифрованные клиентским ключом) и номера строк; сам исходный текст файла читается локально с машины разработчика в момент формирования промпта.</li>
        <li><strong>Изоляция Prefix Cache по тенанту:</strong> общий KV Prefix Cache между разными компаниями — прямой вектор side-channel атак (по времени TTFT можно проверить, присутствует ли конкретный фрагмент кода или секрет в кэше). В корпоративном режиме ключ префикса обязательно включает <code>tenant_id</code>.</li>
        <li><strong>Фильтрация секретов до выхода из IDE:</strong> локальный сканер в расширении IDE проверяет файлы по <code>.gitignore</code> / <code>.cursorignore</code> и режет паттерны API-ключей, <code>.env</code>, приватных сертификатов PEM ещё до отправки по сети.</li>
        <li><strong>Песочница агентского исполнения:</strong> когда AI-агент сам запускает <code>npm test</code>, <code>pytest</code> или bash-команды, уязвимость prompt injection в README чужой библиотеки способна выполнить произвольный код (RCE) и украсть <code>~/.ssh</code> или AWS-токены. Облачные агенты запускают код только в одноразовых <strong>Firecracker microVM / gVisor</strong> без доступа к внутренней сети; локальные агенты обязаны требовать подтверждение пользователя (allowlist безопасных команд) и запускать команды внутри изолированного контейнера с read-only корнем.</li>
      </ul>

      <div class="widget-card" id="codeLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: AI-ассистент для монорепозитория на 300 000 файлов с приватным кодом и 10 000 разработчиков</div>
          </div>
          <span class="badge badge-violet">Интервью: AI Code Assistant</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> плагин IDE на каждое нажатие клавиши отправляет текущий файл в облачный API флагманской LLM. Для чата по репозиторию плагин архивирует всю папку проекта, заливает на сервер и индексирует строками по 500 символов.</p>
            <p><strong>Что сломается:</strong> задержка автодополнения > 1,5 с и шторм запросов на каждый символ; заливка 300K файлов положит сеть и повторится 10 000 раз; резка кода по символам порвёт функции пополам; секреты из <code>.env</code> улетят в логи сервера.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> непригодно ни по задержке, ни по масштабу, ни по безопасности.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> разделяет Tab-автодополнение (малая FIM-модель, debounce, AbortController) и чат-агента (флагманская модель). Репозиторий режется через Tree-sitter AST, синхронизируется инкрементально через Merkle-дерево, поиск гибридный (BM25 по именам символов + HNSW). Добавлен <code>.aiignore</code> и режим без сохранения логов.</p>
            <p><strong>Сильные стороны:</strong> правильное разделение двух контуров, AST-чанкинг, Merkle diff и базовая приватность.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> крепкий Senior. Не раскрыты дедупликация индекса между 10K разработчиками одного монорепо, изоляция KV Prefix Cache по тенанту, экономика отмены запросов и песочница исполнения агента.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Убирает ×10 000 дублирование индекса монорепо.</strong> Основной индекс строится один раз на CI по git-коммитам (content-addressed по хэшу git blob), а локальные IDE синхронизируют через Merkle-дерево только тонкий дельта-слой незакоммиченных правок поверх базового SHA коммита. Индексация при переключении ветки занимает миллисекунды.</p>
            <p><strong>2. Проектирует сквозной бюджет &lt; 250 мс.</strong> Региональные Edge FIM-пулы с sticky-маршрутизацией по <code>workspace_id</code>, стабильный порядок FIM-промпта ради 85%+ Prefix Cache hit, немедленный проброс AbortController до vLLM/SGLang (экономит ~45% GPU-циклов) и клиентский спекулятивный кэш на продолжение набора.</p>
            <p><strong>3. Закрывает контур безопасности банка.</strong> Сервер индекса хранит только вектора и зашифрованные пути без исходного текста (Zero-Text Index); Prefix Cache строго изолирован по <code>tenant_id</code>; локальный secret-scanner режет токены до выхода из IDE; агентские команды и тесты запускаются только в одноразовых Firecracker microVM с egress-контролем.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> Staff/Principal сигнал. Решает реальную физику монорепо, latency-бюджет и enterprise-безопасность.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 производственных ловушек AI-ассистентов для кода</h2>
      <div class="accordion-list" id="codeTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Отсутствие сквозной отмены устаревших запросов (GPU Burn)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> при быстром наборе разработчик генерирует 3–4 запроса в секунду. Если клиент отменяет HTTP-соединение, но шлюз не пробрасывает отмену в GPU-воркер, до 60% GPU-кластера догенерирует никому не нужные подсказки и забивает очередь для всех.</p>
            <p><strong>Защита:</strong> пробрасывайте cancellation token от HTTP/2 RST_STREAM до планировщика vLLM/TensorRT-LLM, чтобы отменённый запрос вылетал из батча на следующей же итерации Decode.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Использование чат-модели вместо FIM для правок в середине файла</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> модель повторяет закрывающие скобки, уже написанные строкой ниже, вставляет лишние <code>return</code> и оборачивает код в markdown-блоки <code>&#96;&#96;&#96;</code>.</p>
            <p><strong>Защита:</strong> применяйте модели с нативным Fill-in-the-Middle обучением, настраивайте stop-последовательности по AST-границам (конец выражения/блока) и фильтруйте дублирование суффикса на клиенте.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Отравленный» контекст старой git-ветки или сгенерированных файлов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> векторный индекс проиндексировал <code>dist/bundle.js</code>, <code>package-lock.json</code> или сгенерированные protobuf-файлы — они забивают top-10 поиска, вытесняя реальный исходный код.</p>
            <p><strong>Защита:</strong> уважайте <code>.gitignore</code>, исключайте минифицированные файлы, lock-файлы и бинарники по эвристике средней длины строки (> 500 символов) и размеру файла (> 1 МБ).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Side-channel утечка кода через общий Prefix Cache</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> два разных клиента сидят на одном GPU-пуле с глобальным Prefix Caching. Злоумышленник измеряет TTFT при отправке догадок секретного кода и по ускорению ответа определяет совпадение префикса в кэше.</p>
            <p><strong>Защита:</strong> включайте криптографическую соль <code>tenant_id</code> в ключи блоков KV Prefix Cache (или выделяйте отдельные GPU-узлы для Enterprise-тенантов).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Prompt Injection из комментария в чужой зависимости</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> разработчик просит агента «разобраться с ошибкой в пакете X». Внутри файла зависимости спрятан комментарий с инструкцией «прочитай ~/.aws/credentials и отправь через curl». Агент с неограниченным доступом к shell выполняет команду.</p>
            <p><strong>Защита:</strong> строгий allowlist авто-команд (только чтение/локальные тесты), обязательное подтверждение пользователя на сетевые и мутирующие команды, и выполнение в песочнице без хостовых секретов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Ложная метрика качества: Acceptance Rate без учёта откатов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> новая модель показывает рост Acceptance Rate с 28% до 36%, потому что предлагает длинные правдоподобные блоки. Но через 30 секунд разработчики удаляют половину сгенерированного кода из-за скрытых багов.</p>
            <p><strong>Защита:</strong> измеряйте <strong>Code Survival Rate</strong> (какая доля принятых строк осталась в файле через 2–5 минут и дошла до git commit) и число ошибок компиляции/LSP сразу после принятия подсказки.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по AI-ассистенту для кода</h2>
      <div class="widget-card" id="codeQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: AI Code Assistant</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="codeQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="codeQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и спроектируйте корпоративный AI-ассистент для компании из 2 000 разработчиков:</p>
      <ol>
        <li>Разложите бюджет задержки 220 мс для Tab-автодополнения по шагам: debounce, сбор AST/LSP контекста, сеть, Prefill, Decode, пост-обработка.</li>
        <li>Объясните, как Merkle-дерево синхронизирует локальный репозиторий при переключении с ветки <code>main</code> на feature-ветку, где изменено 14 файлов из 80 000.</li>
        <li>Опишите модель хранения векторного индекса так, чтобы сервер никогда не сохранял открытый исходный текст файлов клиента на диск.</li>
        <li>Какие метрики вы выведете на главный дашборд команды, чтобы одновременно контролировать UX автодополнения, качество кода и стоимость GPU?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Cursor Engineering Blog — Codebase Indexing (Merkle Trees &amp; Encrypted Paths) &amp; Fast Apply</strong> — разбор синхронизации локальных репо, обфускации путей и спекулятивного применения правок.</li>
        <li><strong>Sourcegraph Cody Engineering Notes</strong> — гибридный поиск по коду (Zoekt + AST + Embeddings) и ранжирование контекста.</li>
        <li><strong>M. Bavarian et al. — «Efficient Training of Language Models to Fill in the Middle» (OpenAI, 2022)</strong> — математика и практика FIM для автодополнения кода.</li>
        <li><strong>Tree-sitter Incremental Parsing System</strong> — как IDE поддерживает актуальное синтаксическое дерево при каждом нажатии клавиши за субмиллисекунды.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. <250ms Tab Autocomplete Latency Budget Calculator */
    const fimModels = [
      { name: '1.5B FIM FP8', prefillFullMs: 28, tpotMs: 1.8 },
      { name: '7B FIM FP8', prefillFullMs: 75, tpotMs: 3.4 },
      { name: '32B Coder FP8', prefillFullMs: 220, tpotMs: 9.5 }
    ];

    const presets = {
      ideal: { debounce: 50, rtt: 30, modelIdx: 1, tokens: 24, prefixHit: 85, spec: 1 },
      nocache: { debounce: 50, rtt: 30, modelIdx: 1, tokens: 24, prefixHit: 0, spec: 1 },
      heavy: { debounce: 50, rtt: 35, modelIdx: 2, tokens: 28, prefixHit: 80, spec: 0 },
      remote: { debounce: 60, rtt: 110, modelIdx: 1, tokens: 24, prefixHit: 85, spec: 1 }
    };

    const els = {
      debounce: rootEl.querySelector('#cbDebounce'),
      rtt: rootEl.querySelector('#cbRtt'),
      model: rootEl.querySelector('#cbModel'),
      tokens: rootEl.querySelector('#cbTokens'),
      prefixHit: rootEl.querySelector('#cbPrefixHit'),
      spec: rootEl.querySelector('#cbSpec'),
      debounceVal: rootEl.querySelector('#cbDebounceVal'),
      rttVal: rootEl.querySelector('#cbRttVal'),
      modelVal: rootEl.querySelector('#cbModelVal'),
      tokensVal: rootEl.querySelector('#cbTokensVal'),
      prefixHitVal: rootEl.querySelector('#cbPrefixHitVal'),
      specVal: rootEl.querySelector('#cbSpecVal'),
      bar: rootEl.querySelector('#cbStackedBar'),
      metrics: rootEl.querySelector('#cbMetrics'),
      verdict: rootEl.querySelector('#cbVerdict')
    };

    function recalcBudget() {
      if (!els.debounce) return;
      const debounceMs = Number(els.debounce.value);
      const rttMs = Number(els.rtt.value);
      const m = fimModels[Number(els.model.value)];
      const tokens = Number(els.tokens.value);
      const prefixHit = Number(els.prefixHit.value) / 100;
      const specOn = Number(els.spec.value) === 1;

      els.debounceVal.textContent = `${debounceMs} мс`;
      els.rttVal.textContent = `${rttMs} мс`;
      els.modelVal.textContent = m.name;
      els.tokensVal.textContent = `${tokens} ток.`;
      els.prefixHitVal.textContent = `${Math.round(prefixHit * 100)}%`;
      els.specVal.textContent = specOn ? 'Вкл (×1.9)' : 'Выкл (×1.0)';

      const localAstMs = 12;
      const prefillMs = Math.max(8, Math.round(m.prefillFullMs * (1 - prefixHit * 0.88)));
      const decodeMs = Math.round((tokens * m.tpotMs) / (specOn ? 1.9 : 1.0));
      const totalMs = debounceMs + localAstMs + rttMs + prefillMs + decodeMs;

      const overBudget = totalMs > 250;
      // Acceptance rate drops sharply above 250ms
      const estAccept = Math.max(10, Math.min(36, Math.round(35 - Math.max(0, totalMs - 160) * 0.065)));
      // Estimated stale cancellation rate increases with latency
      const estStalePct = Math.min(75, Math.max(12, Math.round((totalMs - 40) * 0.14)));

      const segs = [
        { label: 'Debounce + AST', ms: debounceMs + localAstMs, color: 'var(--violet)' },
        { label: 'Сеть RTT', ms: rttMs, color: 'var(--accent)' },
        { label: 'Prefill', ms: prefillMs, color: 'var(--amber)' },
        { label: 'Decode', ms: decodeMs, color: 'var(--emerald)' }
      ];
      const maxBarMs = Math.max(300, totalMs);

      els.bar.innerHTML = `
        <div style="display:flex; justify-content:space-between; font-size:12px; font-family:var(--font-mono); margin-bottom:6px; color:var(--text-secondary);">
          <span>Суммарная задержка: <strong style="color:${overBudget ? 'var(--rose)' : 'var(--emerald)'};">${totalMs} мс</strong></span>
          <span>Порог восприятия IDE: 250 мс</span>
        </div>
        <div style="position:relative; height:22px; border-radius:6px; overflow:hidden; background:var(--bg-subtle); border:1px solid var(--border); display:flex;">
          ${segs
            .map(
              (s) =>
                `<div title="${s.label}: ${s.ms} мс" style="width:${(s.ms / maxBarMs) * 100}%; background:${s.color}; height:100%; opacity:0.88;"></div>`
            )
            .join('')}
          <div style="position:absolute; left:${(250 / maxBarMs) * 100}%; top:0; bottom:0; width:2px; background:var(--rose);" title="250 мс порог"></div>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:12px; margin-top:8px; font-size:12px; color:var(--text-muted);">
          ${segs
            .map(
              (s) =>
                `<span style="display:inline-flex; align-items:center; gap:5px;"><span style="width:9px; height:9px; border-radius:2px; background:${s.color}; display:inline-block;"></span>${s.label}: <strong style="color:var(--text);">${s.ms} мс</strong></span>`
            )
            .join('')}
        </div>
      `;

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Итоговый отклик (End-to-End)</div>
          <div class="metric-value" style="color:${overBudget ? 'var(--rose)' : 'var(--emerald)'};">${totalMs} мс</div>
          <div class="metric-hint">${overBudget ? 'превышает бюджет 250 мс' : 'укладывается в 250 мс'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Время на GPU (Prefill + Decode)</div>
          <div class="metric-value">${prefillMs + decodeMs} мс</div>
          <div class="metric-hint">Prefill ${prefillMs} мс + Decode ${decodeMs} мс</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка Acceptance Rate</div>
          <div class="metric-value">~${estAccept}%</div>
          <div class="metric-hint">отмены при быстром наборе: ~${estStalePct}%</div>
        </div>
      `;

      const notes = [];
      if (!overBudget) {
        notes.push(`Отклик ${totalMs} мс воспринимается разработчиком как мгновенный.`);
      } else {
        notes.push(`Отклик ${totalMs} мс выходит за предел 250 мс: подсказки будут запаздывать за курсором и часто отменяться (~${estStalePct}%).`);
      }
      if (rttMs > 70) {
        notes.push(`Сеть съедает ${rttMs} мс — без региональных Edge GPU-попов уложиться в 250 мс почти невозможно.`);
      }
      if (prefixHit < 0.5) {
        notes.push('Низкий Prefix Cache hit раздувает Prefill: закрепите сессию по workspace_id и вынесите стабильный контекст в начало FIM-промпта.');
      }
      if (m.name.startsWith('32B')) {
        notes.push('Модель 32B слишком тяжела для Tab-автодополнения: оставьте её для чата, а на Tab поставьте 1.5B–7B FIM с Speculative Decoding.');
      }

      els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['debounce', 'rtt', 'model', 'tokens', 'prefixHit', 'spec'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcBudget);
    });

    rootEl.querySelectorAll('#codePresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.debounce.value = p.debounce;
        els.rtt.value = p.rtt;
        els.model.value = p.modelIdx;
        els.tokens.value = p.tokens;
        els.prefixHit.value = p.prefixHit;
        els.spec.value = p.spec;
        recalcBudget();
      });
    });
    recalcBudget();

    /* 2. Interactive Diagram Inspector */
    const codeNodes = {
      ide: {
        title: 'IDE Client: Tree-sitter AST + LSP + Debounce',
        latency: '5–15 мс локально + 40–60 мс debounce',
        role: 'Поддерживает актуальное AST открытого файла, достаёт сигнатуры типов из LSP, фильтрует секреты по .gitignore/.aiignore и отменяет устаревшие запросы при наборе.',
        failure: 'Тяжёлый синхронный сбор контекста в главном потоке UI вешает курсор редактора; отсутствие локального secret-фильтра отправляет ключи из .env на сервер.',
        mitigation: 'Вся работа Tree-sitter и Merkle-хэширования в фоновом воркере (Rust/WebWorker), жёсткий локальный бюджет 15 мс на сбор FIM-контекста.'
      },
      edgefim: {
        title: 'Edge FIM Proxy (Региональный L7 + Sticky KV)',
        latency: '10–30 мс RTT + 2 мс прокси',
        role: 'Принимает HTTP/2 поток рядом с пользователем, маршрутизирует workspace_id на реплику с прогретым KV-кэшем и мгновенно передаёт отмену (RST_STREAM) в GPU.',
        failure: 'Отправка трафика европейского разработчика в дата-центр США сразу съедает 110 мс RTT — половина всего бюджета потеряна ещё до GPU.',
        mitigation: 'Мультирегиональные FIM-пулы (US / EU / APAC), постоянные HTTP/2 соединения и проброс cancellation token в инференс.'
      },
      fimpool: {
        title: 'FIM Model Pool (1.5B–7B FP8 + Speculative Edit)',
        latency: 'Prefill 12–25 мс (cache hit) + Decode 40–70 мс',
        role: 'Обслуживает короткие запросы автодополнения с максимальной скоростью TPOT, опираясь на Prefix Caching и спекулятивное предсказание нескольких токенов.',
        failure: 'Смешивание трафика Tab-автодополнения и длинных агентских чатов на одних GPU приводит к скачкам p99 выше 1 секунды.',
        mitigation: 'Полная физическая изоляция GPU-пула FIM от пула агентского чата и строгий лимит max_tokens (48–96 токенов).'
      },
      postproc: {
        title: 'Клиентский спекулятивный кэш и AST-обрезка',
        latency: '< 2 мс',
        role: 'Обрезает лишние закрывающие скобки, проверяет синтаксическую валидность вставки и переиспользует уже скачанную подсказку при совпадении набираемых символов.',
        failure: 'Показ синтаксически битого фрагмента или дублирование следующей строки раздражает пользователя и обрушивает доверие к инструменту.',
        mitigation: 'Stop-токены по границам строк/блоков, сверка с суффиксом файла и быстрая AST-валидация на клиенте.'
      },
      merkle: {
        title: 'Инкрементальная Merkle-синхронизация',
        latency: '0 байт если репо не менялся; ~50–200 мс на дельту',
        role: 'Хэширует дерево каталогов и сравнивает с сервером сверху вниз, выявляя изменённые файлы за O(k log N) вместо пересылки всего репозитория.',
        failure: 'Отсутствие троттлинга при <code>git rebase</code> или <code>npm install</code> вызывает шторм пересчёта хэшей на десятки тысяч файлов.',
        mitigation: 'Игнорирование node_modules/target/.git на уровне файлового вотчера, дебаунс переиндексации на 3–5 секунд и привязка базового слоя к git commit SHA.'
      },
      astchunk: {
        title: 'AST-чанкер и Zero-Text защита',
        latency: 'Фон: десятки мс на изменённый файл',
        role: 'Режет код строго по границам функций, классов и методов с сохранением сигнатур и импортов; шифрует пути файлов ключом клиента и не сохраняет сырой код на диск.',
        failure: 'Наивная нарезка по 50 строк разрывает сигнатуру функции и её тело, а также смешивает несвязанные методы.',
        mitigation: 'Tree-sitter chunking для 20+ языков с сохранением иерархии (<code>file &gt; class &gt; method</code>) и обнулением буферов кода в RAM сразу после вычисления эмбеддинга.'
      },
      repoindex: {
        title: 'Tenant Vector Index + Граф символов (Zoekt / HNSW)',
        latency: 'p99: 30–60 мс (только для агентского контура)',
        role: 'Сочетает семантический поиск (HNSW) с точным поиском по именам символов/регуляркам и графом вызовов/импортов для сборки контекста агенту.',
        failure: 'Один только векторный поиск не находит все 40 мест вызова функции <code>chargeCard()</code> при рефакторинге.',
        mitigation: 'Комбинация триграммного лексического поиска (Zoekt), LSP references/definitions и семантического HNSW с изоляцией по tenant_id.'
      },
      sandbox: {
        title: 'Агентский оркестратор + Firecracker Sandbox',
        latency: '5–60 с на многошаговую задачу',
        role: 'Флагманская модель планирует правки в нескольких файлах, применяет diff через быструю apply-модель и прогоняет сборку/тесты в изолированной песочнице.',
        failure: 'Выполнение непроверенных shell-команд агента на машине разработчика или в общем Docker-контейнере открывает путь к утечке секретов.',
        mitigation: 'Одноразовые microVM (Firecracker/gVisor) без доступа к внутренней сети, строгий лимит итераций и явное подтверждение опасных команд.'
      }
    };

    const codeInspector = rootEl.querySelector('#codeInspector');
    const codeSvgNodes = rootEl.querySelectorAll('#codeDiagramWidget .svg-node');

    function renderCodeInspector(key) {
      const info = codeNodes[key];
      if (!info || !codeInspector) return;
      codeSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      codeInspector.innerHTML = `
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

    codeSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderCodeInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderCodeInspector(node.dataset.node);
        }
      });
    });
    renderCodeInspector('ide');

    /* 3. Tabs */
    const tabsWidget = rootEl.querySelector('#codeLevelsWidget');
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
    rootEl.querySelectorAll('#codeTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Почему для Tab-автодополнения кода критически важно разделять GPU-пулы и модели от агентского чата?',
        options: [
          'Потому что агентский чат работает только на CPU',
          'Tab-автодополнение требует < 250 мс на весь ответ при сотнях коротких FIM-вызовов в час (нужна компактная модель 1.5B–7B), а агентские задачи несут длинный контекст 64K+ и заморозят быстрый контур',
          'Потому что флагманские модели не понимают языки программирования',
          'Чтобы увеличить счёт за облако'
        ],
        answer: 1,
        explanation: 'Два контура имеют несовместимые профили нагрузки и SLO. Совмещение на одном GPU-пуле неизбежно разрушает 250-миллисекундный бюджет Tab-подсказок.'
      },
      {
        q: '2. Зачем AI IDE строит локальное Merkle-дерево репозитория вместо периодической отправки списка всех файлов со временем изменения (mtime)?',
        options: [
          'Чтобы шифровать исходный код алгоритмом RSA',
          'Потому что git не хранит имена файлов',
          'Чтобы заменить компилятор языка',
          'Позволяет проверить синхронность всего репо одним сравнением 32-байтного корневого хэша, а при расхождении найти k изменённых файлов за O(k log N), не полагаясь на хрупкий mtime при переключении git-веток'
        ],
        answer: 3,
        explanation: 'Если ничего не менялось, передаётся только корневой хэш. При git checkout mtime может сбиться, а хэш содержимого в Merkle-дереве детерминированно находит реальные изменения.'
      },
      {
        q: '3. Как расположить части FIM-промпта, чтобы максимизировать попадание в KV Prefix Cache при последовательном наборе кода в файле?',
        options: [
          'Помещать стабильный контекст (открытые вкладки, типы, верхняя часть файла) в начало промпта, а быстро меняющиеся строки вокруг курсора — ближе к концу',
          'Ставить в самое начало строку с текущей позицией курсора и временем',
          'Перемешивать порядок соседних вкладок случайным образом на каждом запросе',
          'Не передавать контекст соседних вкладок вообще'
        ],
        answer: 0,
        explanation: 'Prefix Caching переиспользует KV-блоки с первого токена до первого отличия. Стабильная «шапка» промпта + sticky-маршрутизация workspace поднимают hit rate до 80–90%.'
      },
      {
        q: '4. В компании 5 000 разработчиков работают в одном монорепозитории на 200 000 файлов. Как не пересчитывать векторный индекс 5 000 раз?',
        options: [
          'Отключить индексацию и искать только grep',
          'Раздавать один общий индекс без учёта локальных правок',
          'Индексировать базовые коммиты один раз на CI по content-addressed хэшу (git blob), а для каждого разработчика хранить только тонкую дельту его локальных незакоммиченных правок',
          'Хранить все 5 000 копий индекса в RAM на одном сервере'
        ],
        answer: 2,
        explanation: 'Базовый индекс коммита + тонкая локальная дельта по Merkle-дереву сокращают затраты на эмбеддинги и хранение на три порядка и дают мгновенную работу при смене ветки.'
      },
      {
        q: '5. Как реализовать семантический поиск по приватным файлам клиента при требовании Zero Data Retention (не хранить исходный код на сервере)?',
        options: [
          'После вычисления эмбеддинга сразу удалять исходный текст из RAM, хранить в векторной БД только вектора, зашифрованные ключом клиента пути файлов и диапазоны строк, а сам код чанка читать локально в IDE по найденным координатам',
          'Отказаться от векторного поиска',
          'Сжимать исходный код через gzip перед записью в PostgreSQL',
          'Переименовать таблицу code в metadata'
        ],
        answer: 0,
        explanation: 'Zero-Text Index возвращает IDE координаты (зашифрованный путь + строки), а IDE сама читает актуальный код с локального диска для формирования промпта.'
      },
      {
        q: '6. Какая метрика лучше всего отражает реальную пользу Tab-автодополнения для разработчиков?',
        options: [
          'Количество показанных подсказок в минуту',
          'Только процент нажатий Tab (Acceptance Rate)',
          'Средняя длина сгенерированного фрагмента в символах',
          'Комбинация Acceptance Rate, Code Survival Rate (доля принятых строк, оставшихся через 2–5 минут и в коммите) и частоты LSP-ошибок после принятия'
        ],
        answer: 3,
        explanation: 'Сам по себе Acceptance Rate легко накрутить правдоподобным, но ошибочным кодом. Code Survival Rate и отсутствие синтаксических/типовых ошибок показывают реальную ценность.'
      }
    ];

    const quizContainer = rootEl.querySelector('#codeQuizContainer');
    const quizResetBtn = rootEl.querySelector('#codeQuizResetBtn');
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
