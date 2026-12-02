window.SD_LESSONS['43-spectacular-failures'] = {
  lead: 'Крупнейшие сбои в AWS, Meta, Cloudflare и Stripe почти никогда не случаются из-за одного сломанного сервера: их запускает короткий триггер, а удерживает в мёртвом состоянии положительная обратная связь — метастабильный отказ.',
  html: `
    <section class="lesson-section">
      <h2 id="metastable">Метастабильные отказы: почему система не встаёт, когда причина исчезла</h2>
      <p>В учебниках отказ выглядит просто: упал узел → трафик ушёл на соседей → узел подняли → всё вернулось в норму. В реальном продакшене часты аварии другого класса: сеть дёрнулась на 10 секунд, пакеты перестали теряться, но сервис лежит ещё три часа, пока дежурные не перекроют трафик вручную.</p>
      <p>В 2021 году инженеры Meta и учёные из MIT формализовали это явление в статье <em>Metastable Failures in Distributed Systems</em>. У любого метастабильного отказа три обязательных элемента:</p>
      <ol>
        <li><strong>Уязвимое состояние (Vulnerable state):</strong> система внешне зелёная, но запас прочности скрыто съеден (например, загрузка БД 70% при кэше с 95% hit rate, или высокий коэффициент ретраев по умолчанию).</li>
        <li><strong>Триггер (Trigger):</strong> короткое возмущение — GC-пауза, деплой, скачок трафика ×1.5, потеря одного кэш-узла на 15 секунд.</li>
        <li><strong>Петля усиления (Sustaining effect):</strong> защитный механизм самой системы начинает производить дополнительную нагрузку в ответ на замедление. Даже когда триггер полностью исчез, эта внутренняя нагрузка удерживает систему в состоянии коллапса.</li>
      </ol>

      <div class="widget-card" id="failDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Жизненный цикл метастабильного отказа и скрытые точки отказа</div>
            <div class="widget-subtitle">Кликните по любому этапу цикла, чтобы разобрать механику аварии и способ разорвать петлю</div>
          </div>
          <span class="badge badge-rose">Postmortem Anatomy</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Диаграмма жизненного цикла метастабильного отказа: триггер, петля усиления, коллапс и выход">
              <defs>
                <marker id="arrow-43" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="138" y1="68" x2="178" y2="68" marker-end="url(#arrow-43)" />
                <line class="svg-arrow" x1="316" y1="68" x2="356" y2="68" marker-end="url(#arrow-43)" />
                <line class="svg-arrow" x1="504" y1="68" x2="544" y2="68" marker-end="url(#arrow-43)" />
                <!-- Feedback loop back to Amplification -->
                <path class="svg-arrow" d="M 618 104 L 618 148 L 430 148 L 430 106" marker-end="url(#arrow-43)" style="stroke: var(--rose);" />
                <!-- Recovery exit -->
                <line class="svg-arrow" x1="690" y1="68" x2="722" y2="68" marker-end="url(#arrow-43)" stroke-dasharray="4 4" />
                <!-- Hidden SPOFs row -->
                <path class="svg-arrow" d="M 248 184 L 248 106" marker-end="url(#arrow-43)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="normal" tabindex="0">
                <rect x="10" y="34" width="126" height="68" rx="10" />
                <text class="node-label" x="73" y="62" text-anchor="middle">Уязвимая норма</text>
                <text class="node-sub" x="73" y="80" text-anchor="middle">Load 70% + Cache</text>
              </g>

              <g class="svg-node" data-node="trigger" tabindex="0">
                <rect x="180" y="34" width="134" height="68" rx="10" />
                <text class="node-label" x="247" y="62" text-anchor="middle">Триггер (10–30с)</text>
                <text class="node-sub" x="247" y="80" text-anchor="middle">GC / Блик сети</text>
              </g>

              <g class="svg-node" data-node="amplify" tabindex="0">
                <rect x="358" y="34" width="144" height="68" rx="10" />
                <text class="node-label" x="430" y="62" text-anchor="middle">Петля усиления</text>
                <text class="node-sub" x="430" y="80" text-anchor="middle">Retries / Misses</text>
              </g>

              <g class="svg-node" data-node="collapse" tabindex="0">
                <rect x="546" y="34" width="142" height="68" rx="10" />
                <text class="node-label" x="617" y="62" text-anchor="middle">Метастабильный</text>
                <text class="node-sub" x="617" y="80" text-anchor="middle">Goodput ≈ 0%</text>
              </g>

              <g class="svg-node" data-node="recovery" tabindex="0">
                <rect x="724" y="34" width="106" height="68" rx="10" />
                <text class="node-label" x="777" y="62" text-anchor="middle">Выход</text>
                <text class="node-sub" x="777" y="80" text-anchor="middle">Shed / Break</text>
              </g>

              <!-- Row 2: Common Real-World Failure Vectors -->
              <text x="14" y="176" style="fill: var(--amber); font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;">ЧАСТЫЕ КЛАССЫ СКРЫТЫХ ОБЩИХ ТОЧЕК ОТКАЗА</text>

              <g class="svg-node" data-node="config" tabindex="0">
                <rect x="10" y="188" width="190" height="64" rx="10" />
                <text class="node-label" x="105" y="214" text-anchor="middle">Отравленный конфиг</text>
                <text class="node-sub" x="105" y="233" text-anchor="middle">Global push без канарейки</text>
              </g>

              <g class="svg-node" data-node="bgp" tabindex="0">
                <rect x="218" y="188" width="190" height="64" rx="10" />
                <text class="node-label" x="313" y="214" text-anchor="middle">BGP / DNS / Auth</text>
                <text class="node-sub" x="313" y="233" text-anchor="middle">Самоизоляция Control Plane</text>
              </g>

              <g class="svg-node" data-node="pools" tabindex="0">
                <rect x="426" y="188" width="190" height="64" rx="10" />
                <text class="node-label" x="521" y="214" text-anchor="middle">Connection / Thread Pool</text>
                <text class="node-sub" x="521" y="233" text-anchor="middle">Starvation от 1 медленного</text>
              </g>

              <g class="svg-node" data-node="domino" tabindex="0">
                <rect x="634" y="188" width="196" height="64" rx="10" />
                <text class="node-label" x="732" y="214" text-anchor="middle">Эффект домино кэша</text>
                <text class="node-sub" x="732" y="233" text-anchor="middle">OOM → ребаланс → OOM</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="failInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="retry-storms">Retry Storms, мультипликация по слоям и Full Jitter</h2>
      <p>Ретрай — полезный приём против единичной потери пакета, но без жёстких ограничений он превращается в собственный DDoS. Главная опасность — <strong>мультипликация ретраев по цепочке микросервисов</strong>:</p>
      <pre><code>Client (3 попытки) → API Gateway (3 попытки) → Order Service (3 попытки) → DB
Итого при таймауте БД: 3 × 3 × 3 = 27 запросов на ОДИН клик пользователя!</code></pre>
      <p>Если к этому добавить синхронный фиксированный backoff («повторить ровно через 1 секунду»), тысячи клиентов выстраиваются в ударные волны, которые приходят одновременно и добивают восстанавливающийся сервис.</p>

      <h3>Три правила безопасных ретраев (AWS Builders’ Library)</h3>
      <ol>
        <li><strong>Ретрайте только на одном уровне</strong> (обычно ближе к клиенту или на самом верхнем оркестраторе), а промежуточные сервисы возвращают ошибку сразу, не плодя экспоненциальный веер.</li>
        <li><strong>Exponential Backoff + Full Jitter:</strong> случайная задержка равномерно распределяется от нуля до текущей границы, размазывая пики во времени:
          <pre><code>sleep = random(0, min(cap_ms, base_ms * 2^attempt))</code></pre>
        </li>
        <li><strong>Client-side Retry Budget (токен-бакет ретраев):</strong> клиент не имеет права тратить на повторные попытки больше <strong>10–20%</strong> от своего общего потока запросов (паттерн из Google SRE и Envoy <code>retry_budget</code>). Если сервер отвечает ошибками всем подряд, бюджет ретраев мгновенно исчерпывается, и усиление нагрузки ограничено коэффициентом ×1.1 вместо ×4 или ×27.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="retry-sim">Интерактивный симулятор: Retry Storm и метастабильный коллапс</h2>
      <p>Посмотрите, как короткий 8-секундный сбой при базовой загрузке 65% либо проходит незаметно, либо переводит сервис в вечный метастабильный отказ. Сравните «Без джиттера» и «Full Jitter + Retry Budget».</p>

      <div class="widget-card" id="stormSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор нагрузки (t = 0…60 с): когда система встаёт сама, а когда залипает</div>
            <div class="widget-subtitle">Краткий триггер на t = 10–18 с снижает ёмкость узлов до 45%, затем железо полностью восстанавливается</div>
          </div>
          <span class="badge badge-accent" id="stormStatusBadge">Расчёт...</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="stormPresets">
            <button type="button" class="preset-btn" data-preset="healthy">Запас + Retry Budget (выживает)</button>
            <button type="button" class="preset-btn" data-preset="storm">3 ретрая без бюджета (коллапс)</button>
            <button type="button" class="preset-btn" data-preset="multihop">2 слоя ретраев (×9 лавина)</button>
            <button type="button" class="preset-btn" data-preset="cache">Кэш-триггер (холодный промах)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stBase">Базовая нагрузка (% от ёмкости)</label>
                <span class="calc-field-val" id="stBaseVal"></span>
              </div>
              <input type="range" id="stBase" min="30" max="90" step="5" value="65" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stRetries">Число ретраев на одном слое</label>
                <span class="calc-field-val" id="stRetriesVal"></span>
              </div>
              <input type="range" id="stRetries" min="0" max="4" step="1" value="3" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stHops">Слоёв с независимыми ретраями</label>
                <span class="calc-field-val" id="stHopsVal"></span>
              </div>
              <input type="range" id="stHops" min="1" max="2" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stBudget">Retry Budget (лимит доп. трафика)</label>
                <span class="calc-field-val" id="stBudgetVal"></span>
              </div>
              <input type="range" id="stBudget" min="0" max="1" step="1" value="0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stJitter">Exponential Backoff + Full Jitter</label>
                <span class="calc-field-val" id="stJitterVal"></span>
              </div>
              <input type="range" id="stJitter" min="0" max="1" step="1" value="0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stCacheDrop">Падение hit rate кэша при сбое (%)</label>
                <span class="calc-field-val" id="stCacheDropVal"></span>
              </div>
              <input type="range" id="stCacheDrop" min="0" max="60" step="10" value="0" />
            </div>
          </div>

          <div id="stormChart" style="margin: 8px 0 18px;"></div>
          <div class="calc-metrics" id="stormMetrics"></div>
          <div class="calc-verdict" id="stormVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="pools-configs">Отравленные конфиги, Connection Pools и чек-лист скрытых SPOF</h2>
      <p>Не все громкие аварии связаны с перегрузкой трафиком. Три других частых механизма, о которых спрашивают на Staff-интервью:</p>
      <ul>
        <li><strong>Глобальный выкат конфигурации без стадий (Poison Config):</strong> код деплоят канарейкой 1% → 10% → 100%, но фича-флаги, правила WAF/regex и маршруты BGP часто раскатывают мгновенно на 100% флота за секунду. Одно регулярное выражение с катастрофическим бэктрекингом (ReDoS, как в инциденте Cloudflare 2019) или ошибка в правиле балансировки одновременно кладёт все регионы. Правило Staff: <strong>конфигурация и данные схемы — такой же релиз, как код</strong>: версионирование, валидация схемой, поэтапный выкат по ячейкам и автооткат.</li>
        <li><strong>Исчерпание пула соединений и Thread Starvation:</strong> сервис приложения держит пул из 100 потоков (или 50 соединений к БД) и вызывает платёжный API без таймаута (или с таймаутом 60 с). Когда внешний API начинает отвечать 15 секунд вместо 50 мс, по закону Литтла <code>L = λ × W</code> уже при 7 RPS все 100 потоков оказываются заняты ожиданием. Остальные ручки того же сервиса (даже <code>/health</code> и <code>/login</code>) умирают, хотя CPU свободен на 95%.</li>
        <li><strong>Эффект домино кэша (Cache Domino):</strong> 10 узлов Memcached/Redis работают на 88% памяти/CPU. Один узел падает по OOM; его ключи перераспределяются по оставшимся 9 узлам (нагрузка на каждый растёт на +11%, плюс волна cache miss в БД). Следующий узел пробивает 100% и тоже падает. За 90 секунд падает весь кластер.</li>
      </ul>

      <h3>Чек-лист поиска скрытых общих точек отказа (Shared Fate)</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Что проверяем</th>
              <th>Как прячется в архитектуре</th>
              <th>Проверка на прочность</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Control Plane внутри Data Plane</strong></td>
              <td>Инструмент отката и VPN-доступ дежурных зависят от того же DNS/BGP/Auth, что и продакшен (урок Meta, октябрь 2021).</td>
              <td>Сможем ли мы зайти на серверы и откатить конфиг, если наш главный DNS и SSO полностью мертвы?</td>
            </tr>
            <tr>
              <td><strong>Общий секрет / сертификат</strong></td>
              <td>Один TLS-сертификат или OAuth-ключ на все регионы истекает одновременно в 00:00 UTC.</td>
              <td>Разведены ли сроки ротации по зонам и есть ли алерты за 30/14/7 дней?</td>
            </tr>
            <tr>
              <td><strong>Скрытая синхронная зависимость</strong></td>
              <td>Критичный checkout синхронно читает фича-флаг или пишет аудит в аналитическую БД без таймаута.</td>
              <td>Перечислите все исходящие TCP-порты сервиса Tier-0: что будет при blackhole каждого из них?</td>
            </tr>
            <tr>
              <td><strong>Агрессивный Health Check</strong></td>
              <td>Readiness-проба пода делает <code>SELECT 1</code> в БД. При кратком лаге БД Kubernetes одновременно снимает с трафика 100% подов.</td>
              <td>Проверяет ли health check только локальное здоровье процесса, не превращая локальный сбой соседа в полное удаление флота?</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="failLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: после 15-секундного сбоя сети платёжный сервис не восстанавливается уже 40 минут (CPU 100%, p99 &gt; 15 с, все поды перезапускаются)</div>
          </div>
          <span class="badge badge-violet">Инцидент: Метастабильный отказ</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> предлагает перезапустить все поды сервиса и удвоить число реплик в Kubernetes, а также увеличить таймауты клиентов с 5 с до 30 с, «чтобы запросы успевали дождаться ответа».</p>
            <p><strong>Что произойдёт:</strong> увеличение таймаутов только усилит очереди и забьёт пулы соединений; новые поды поднимутся с холодным кэшем, получат весь шторм ретраев и сразу упадут следом (death spiral).</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> интуитивные действия ухудшают аварию. Нет понимания очередей и петель обратной связи.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> диагностирует Retry Storm и накопление очередей. В моменте предлагает включить агрессивный load shedding на API Gateway (отбросить 50% трафика на 2–3 минуты), чтобы осушить очереди и дать БД остыть, затем плавно возвращать трафик. После инцидента добавляет Exponential Backoff с Jitter и Circuit Breaker.</p>
            <p><strong>Сильные стороны:</strong> понимает, как разорвать метастабильную петлю в моменте, и знает базовые инструменты защиты.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> крепкий Senior. Не хватает анализа мультипликации ретраев по слоям, Retry Budget, проверки health-check петли и системной профилактики в архитектуре.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Немедленно разрывает петлю обратной связи по приоритетам.</strong> На Edge/Gateway включает приоритетный Load Shedding (отсекает ретраи и некритичные ручки, пропуская только свежие Tier-0 платежи в рамках 40% номинальной ёмкости) и отключает автоматический рестарт по liveness-пробам, чтобы остановить thundering herd холодных подов.</p>
            <p><strong>2. Ищет все усилители на постмортеме.</strong> Проверяет цепочку ретраев по всем слоям (убирает ретраи на промежуточных сервисах, вводит клиентский Retry Budget ≤ 10% + Full Jitter), проверяет пулы соединений и проброс дедлайнов (чтобы БД не считала запросы, от которых клиент уже отказался 10 секунд назад).</p>
            <p><strong>3. Зашивает защиту в эксплуатацию.</strong> Внедряет прогрев кэшей при старте (или fail-static дефолты), ограничивает max-ejection балансировщика (не более 30% подов) и добавляет регулярный нагрузочный тест «перегрузка ×2 на 30 секунд → возврат к 1×»: сервис считается прошедшим тест, только если сам восстанавливается без ручного вмешательства.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> Principal-мышление. Различает спасение в моменте, поиск системной петли и проверку восстанавливаемости тестами.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 классических ловушек из реальных постмортемов</h2>
      <div class="accordion-list" id="failTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Самоизоляция Control Plane при отказе DNS/BGP</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> автоматика отзывает BGP-маршруты при потере связности с магистралью; вместе с публичным трафиком отваливаются внутренний DNS, SSH-бастионы и система пропусков в дата-центр. Починить удалённо невозможно.</p>
            <p><strong>Защита:</strong> независимый out-of-band канал управления (отдельная автономная система / мобильный канал), локальные кэши критичных учётных данных и запрет автоматике отзывать маршруты, если потеряно > N% дата-центров (circuit breaker на автоматику).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Readiness-проба, убивающая весь флот разом</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> под проверяет доступность Redis/PostgreSQL в <code>/readyz</code>. Короткий 2-секундный сбой БД проваливает пробы на всех 100 подах одновременно — балансировщик выкидывает весь сервис, а Kubernetes запускает массовые рестарты.</p>
            <p><strong>Защита:</strong> <code>/livez</code> проверяет только отсутствие deadlock внутри процесса; <code>/readyz</code> не ходит во внешние разделяемые БД; на L7-балансировщике настроен panic threshold (если здоровых подов < 50%, балансировщик игнорирует health checks и шлёт трафик всем).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Работа над «мёртвыми» запросами (Zombie Work)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> клиент ждёт 2 секунды, отменяет запрос и шлёт ретрай. Но в очереди бэкенда старый запрос пролежал 3 секунды, затем ещё 2 секунды считался в базе, и результат ушёл в закрытый сокет. 100% CPU уходит на ответы, которых никто уже не ждёт.</p>
            <p><strong>Защита:</strong> проброс абсолютного дедлайна (Deadline Propagation) в заголовке gRPC/HTTP, проверка оставшегося времени <em>до</em> старта тяжёлой операции и обработка очереди по принципу <strong>LIFO + CoDel</strong> при перегрузке (сначала обслуживать свежие запросы, старые просроченные отбрасывать).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Огромный connection pool к БД на каждом поде</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> в конфиге приложения задан пул 30 соединений к PostgreSQL. При автоскейлинге со 100 до 300 подов в базу ломится 9 000 соединений — память на процессы backend в PostgreSQL заканчивается, начинаются context-switch шторм и OOM базы.</p>
            <p><strong>Защита:</strong> транзакционный пулер (PgBouncer / Odyssey / RDS Proxy) перед БД, маленькие пулы на стороне приложения и жёсткий лимит <code>max_connections</code> с быстрым отказом при переполнении очереди ожидания.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Непроверенная ветка Fallback, которая падает при первом вызове</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> команда написала запасной путь «если кэш упал, читаем из БД напрямую» или «резервный регион». Полгода этим кодом никто не пользовался; в момент реальной аварии запасной путь либо содержит баг, либо не держит боевую нагрузку и валит оставшуюся часть системы.</p>
            <p><strong>Защита:</strong> держите fallback максимально простым (статический кэш / частичный ответ) и регулярно прогоняйте на него 1–2% боевого трафика или проверяйте на геймдеях.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Повторный запуск батчей после сбоя (Thundering Herd of Cron)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> ровно в 00:00:00 миллионы мобильных устройств или сотни крон-задач одновременно просыпаются обновить токен/ленту. Пик превышает средний RPS в 25 раз и обрушивает авторизацию.</p>
            <p><strong>Защита:</strong> добавляйте случайный сдвиг (jitter) к расписаниям, TTL токенов и обновлению кэшей, чтобы размазать пробуждение на минуты.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по каскадным отказам</h2>
      <div class="widget-card" id="failQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Spectacular Failures</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="failQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="failQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и проведите мини-аудит вашей текущей системы (или сервиса заказа такси) на устойчивость к метастабильным отказам:</p>
      <ol>
        <li>Назовите 2 конкретных места, где короткий 15-секундный сбой может запустить петлю усиления (ретраи, промахи кэша, пул соединений, ребалансировка консьюмеров).</li>
        <li>Проверьте цепочку синхронных вызовов от клиента до БД: на скольких слоях включены ретраи и каков максимальный коэффициент усиления при таймауте БД?</li>
        <li>Что произойдёт, если завтра в 12:00 по ошибке выкатят невалидный конфиг фича-флагов на 100% сервисов одновременно? Как устроены ваш откат и валидация?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>N. Bronson, A. Aghayev, A. Charapko, T. Zhu — «Metastable Failures in Distributed Systems» (HotOS, 2021)</strong> — фундаментальная классификация триггеров и петель усиления в продакшене.</li>
        <li><strong>Marc Brooker (AWS Builders’ Library) — «Timeouts, retries, and backoff with jitter»</strong> — математика Full Jitter и Retry Budget.</li>
        <li><strong>AWS Builders’ Library — «Avoiding fallback in distributed systems»</strong> — почему сложные непроверенные fallback-ветки часто становятся причиной аварий.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Metastable Diagram Inspector */
    const failNodes = {
      normal: {
        title: 'Уязвимое состояние (Vulnerable State)',
        latency: 'Внешне: p99 в норме, дашборд зелёный',
        role: 'Система держится только благодаря высокому hit rate кэша (95%) или отсутствию ретраев. Её реальная ёмкость без кэша ниже входящего трафика.',
        failure: 'Команда не знает порога хрупкости, потому что нагрузочный тест проводился на прогретом кэше без впрыска сбоев.',
        mitigation: 'Регулярный «стресс-тест на отходняк» (recovery test): краткосрочный всплеск ×2 или выключение кэша, проверка способности системы вернуться в норму самой.'
      },
      trigger: {
        title: 'Краткий триггер (10–30 секунд)',
        latency: 'p99 прыгает с 40 мс до 2–5 с',
        role: 'Небольшое событие: GC-пауза на одном шарде, деплой, потеря одного узла Redis, микроразрыв сети в AZ.',
        failure: 'Сам триггер безопасен и скоро исчезнет, но его достаточно, чтобы первые 5–10% запросов превысили таймаут.',
        mitigation: 'Исключить все триггеры невозможно — архитектура должна гасить усиление, а не надеяться на идеальное железо.'
      },
      amplify: {
        title: 'Петля усиления (Amplification / Sustaining Effect)',
        latency: 'Нагрузка растёт в 2–10× без новых пользователей',
        role: 'Таймауты запускают ретраи (особенно на нескольких слоях), медленные ответы забивают пулы потоков, просроченные ключи кэша обрушивают БД.',
        failure: 'Каждая дополнительная миллисекунда задержки рождает ещё больше ретраев и просроченных запросов, раскручивая положительную обратную связь.',
        mitigation: 'Client-side Retry Budget (≤ 10%), Full Jitter, отмена ретраев на промежуточных слоях, singleflight на кэш и проброс дедлайнов.'
      },
      collapse: {
        title: 'Метастабильный коллапс (Goodput ≈ 0%)',
        latency: 'CPU 100% · p99 > таймаута · ошибки 80–100%',
        role: 'Исходный триггер давно ушёл (сеть и БД починились), но накопленные очереди и шторм ретраев продолжают тратить 100% ресурсов на «мёртвые» запросы.',
        failure: 'Перезапуск подов или увеличение таймаутов лишь подливает масла в огонь — новые поды падают холодными за секунды.',
        mitigation: 'Адаптивный Load Shedding (LIFO + CoDel), отсечение просроченных запросов на входе и жёсткий лимит конкурентности.'
      },
      recovery: {
        title: 'Разрыв петли и выход из аварии',
        latency: '2–5 минут при наличии рубильника Shedding',
        role: 'Чтобы вывести систему из метастабильного состояния, нужно искусственно опустить входящую нагрузку ниже порога восстановления и осушить очереди.',
        failure: 'Без заранее заложенных рубильников деградации инженерам приходится «ронять весь сайт» на 5 минут, чтобы остудить базу.',
        mitigation: 'Заранее протестированные рубильники приоритизации (отключить Tier-2/Tier-3 трафик), авто-сброс перегруженных очередей и плавный ramp-up трафика.'
      },
      config: {
        title: 'Отравленная конфигурация (Poison Config)',
        latency: 'Радиус поражения: 100% флота за секунды',
        role: 'Фича-флаги, правила маршрутизации, WAF-regex, схемы БД или политики IAM.',
        failure: 'Один баг в конфиге, раскаченный глобально без стадий, синхронно убивает все регионы, обходя весь резерв по железу.',
        mitigation: 'Валидация схемой и канареечный выкат конфигов по ячейкам (1% → 1 регион → мир) с автоматическим откатом по метрике ошибок.'
      },
      bgp: {
        title: 'BGP / DNS / Auth: самоизоляция Control Plane',
        latency: 'Восстановление часами (физический доступ)',
        role: 'Инфраструктура маршрутизации, резолвинга имён и аутентификации инженеров.',
        failure: 'Если инструменты починки и VPN завязаны на тот же DNS/BGP/SSO, что и прод, дежурные не могут даже зайти и откатить ошибку.',
        mitigation: 'Независимый out-of-band доступ, статическая конфигурация аварийного доступа и ограничения на массовый отзыв маршрутов.'
      },
      pools: {
        title: 'Исчерпание Connection Pool и Thread Starvation',
        latency: 'Зависит от закона Литтла: L = λ × W',
        role: 'Фиксированный пул потоков, воркеров или TCP-соединений к БД/внешним сервисам.',
        failure: 'Один медленный внешний API без жёсткого таймаута занимает все потоки сервиса и парализует все остальные несвязанные эндпоинты.',
        mitigation: 'Отдельные Bulkhead-пулы для внешних зависимостей, строгие таймауты, транзакционный пулер (PgBouncer) перед БД.'
      },
      domino: {
        title: 'Эффект домино кэша (Cache Domino)',
        latency: 'Каскадное падение всего кластера за 1–3 мин',
        role: 'Распределённый кэш-кластер, работающий без запаса по памяти/CPU.',
        failure: 'Падение 1 из 10 узлов перекидывает его трафик на оставшиеся 9, доводит следующий узел до 100% и последовательно выбивает весь кластер.',
        mitigation: 'Запас ёмкости не ниже N+2 (утилизация < 65%), консистентное хэширование с виртуальными нодами, singleflight и graceful degradation при промахе кэша.'
      }
    };

    const failInspector = rootEl.querySelector('#failInspector');
    const failSvgNodes = rootEl.querySelectorAll('#failDiagramWidget .svg-node');

    function renderFailInspector(key) {
      const info = failNodes[key];
      if (!info || !failInspector) return;
      failSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      failInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Как развивается авария</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Защита уровня Staff</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    failSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderFailInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderFailInspector(node.dataset.node);
        }
      });
    });
    renderFailInspector('normal');

    /* 2. Interactive Retry Storm & Metastable Simulator */
    const presets = {
      healthy: { base: 65, retries: 2, hops: 1, budget: 1, jitter: 1, cacheDrop: 0 },
      storm: { base: 65, retries: 3, hops: 1, budget: 0, jitter: 0, cacheDrop: 0 },
      multihop: { base: 55, retries: 2, hops: 2, budget: 0, jitter: 0, cacheDrop: 0 },
      cache: { base: 70, retries: 2, hops: 1, budget: 0, jitter: 1, cacheDrop: 40 }
    };

    const els = {
      base: rootEl.querySelector('#stBase'),
      retries: rootEl.querySelector('#stRetries'),
      hops: rootEl.querySelector('#stHops'),
      budget: rootEl.querySelector('#stBudget'),
      jitter: rootEl.querySelector('#stJitter'),
      cacheDrop: rootEl.querySelector('#stCacheDrop'),
      baseVal: rootEl.querySelector('#stBaseVal'),
      retriesVal: rootEl.querySelector('#stRetriesVal'),
      hopsVal: rootEl.querySelector('#stHopsVal'),
      budgetVal: rootEl.querySelector('#stBudgetVal'),
      jitterVal: rootEl.querySelector('#stJitterVal'),
      cacheDropVal: rootEl.querySelector('#stCacheDropVal'),
      badge: rootEl.querySelector('#stormStatusBadge'),
      chart: rootEl.querySelector('#stormChart'),
      metrics: rootEl.querySelector('#stormMetrics'),
      verdict: rootEl.querySelector('#stormVerdict')
    };

    function runStormSim() {
      if (!els.base) return;
      const baseLoad = Number(els.base.value); // % of nominal 100 capacity
      const retries = Number(els.retries.value);
      const hops = Number(els.hops.value);
      const hasBudget = Number(els.budget.value) === 1;
      const hasJitter = Number(els.jitter.value) === 1;
      const cacheDrop = Number(els.cacheDrop.value);

      els.baseVal.textContent = `${baseLoad}%`;
      els.retriesVal.textContent = `${retries} попыток`;
      els.hopsVal.textContent = hops === 1 ? '1 слой' : '2 слоя (каскад)';
      els.budgetVal.textContent = hasBudget ? 'Вкл (≤ 10%)' : 'Выкл (∞)';
      els.jitterVal.textContent = hasJitter ? 'Вкл (Full Jitter)' : 'Выкл (синхронно)';
      els.cacheDropVal.textContent = cacheDrop === 0 ? 'Нет (0%)' : `−${cacheDrop}% hit`;

      // Discrete-time simulation over 60 seconds
      const steps = 60;
      const loadSeries = [];
      const capSeries = [];
      const goodputSeries = [];

      let retryBacklog = 0;
      let cachePenalty = 0;
      const effectiveAmp = Math.pow(1 + retries, hops) - 1; // extra load multiplier per failed req

      for (let t = 0; t <= steps; t++) {
        // Trigger from t=10 to t=18: capacity dips to 45%
        const inTrigger = t >= 10 && t <= 18;
        const cap = inTrigger ? 45 : 100;

        if (inTrigger && cacheDrop > 0) {
          cachePenalty = Math.min(cacheDrop * 1.15, cachePenalty + cacheDrop * 0.25);
        } else if (cachePenalty > 0) {
          // Cache heals only when system isn't overloaded
          const prevLoad = loadSeries.length ? loadSeries[loadSeries.length - 1] : baseLoad;
          if (prevLoad < cap * 0.92) {
            cachePenalty = Math.max(0, cachePenalty - 6);
          } else {
            // While overloaded, cache eviction/miss pressure persists
            cachePenalty = Math.min(cacheDrop * 1.15, cachePenalty + 2);
          }
        }

        // Jitter spreads backlog smoothly; without jitter it hits in synchronized spikes
        const spikeFactor = !hasJitter && retryBacklog > 10 && t % 2 === 0 ? 1.28 : 1.0;
        const cappedRetryTraffic = hasBudget ? Math.min(retryBacklog, baseLoad * 0.12) : retryBacklog * spikeFactor;

        const incomingLoad = baseLoad + cachePenalty + cappedRetryTraffic;
        // Overload degrades effective throughput (thrashing above 100% capacity)
        let goodput;
        let failRate;
        if (incomingLoad <= cap) {
          goodput = baseLoad;
          failRate = 0;
        } else {
          const overloadRatio = incomingLoad / cap;
          // Thrashing penalty: above 1.2x capacity effective work drops sharply
          const effCap = cap / (1 + Math.max(0, overloadRatio - 1) * 0.85);
          failRate = Math.min(0.96, Math.max(0, 1 - effCap / incomingLoad));
          goodput = Math.max(2, baseLoad * (1 - failRate));
        }

        // Generate next-step retries from failed requests
        const failedBaseAndRetry = incomingLoad * failRate;
        const nextRetries = Math.min(350, failedBaseAndRetry * Math.min(effectiveAmp, 6) * (hasJitter ? 0.55 : 0.82));
        retryBacklog = hasJitter ? retryBacklog * 0.35 + nextRetries * 0.65 : nextRetries;

        loadSeries.push(Math.round(incomingLoad));
        capSeries.push(cap);
        goodputSeries.push(Math.round(goodput));
      }

      const peakLoad = Math.max(...loadSeries);
      const finalLoad = loadSeries[steps];
      const finalGoodput = goodputSeries[steps];
      const isMetastable = finalLoad > 105 || finalGoodput < baseLoad * 0.8;

      let recoverySec = null;
      for (let t = 19; t <= steps; t++) {
        if (loadSeries[t] <= 98 && goodputSeries[t] >= baseLoad * 0.95) {
          recoverySec = t - 18;
          break;
        }
      }

      els.badge.textContent = isMetastable ? 'Метастабильный коллапс!' : `Восстановилась за +${recoverySec ?? 1} с`;
      els.badge.className = `badge ${isMetastable ? 'badge-rose' : 'badge-emerald'}`;

      // Render SVG time-series chart
      const w = 720;
      const h = 190;
      const padL = 40;
      const padR = 16;
      const padT = 16;
      const padB = 26;
      const maxY = Math.max(150, Math.ceil(peakLoad / 50) * 50);

      const xFor = (t) => padL + (t / steps) * (w - padL - padR);
      const yFor = (val) => padT + (1 - Math.min(val, maxY) / maxY) * (h - padT - padB);

      const loadPath = loadSeries.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(v).toFixed(1)}`).join(' ');
      const capPath = capSeries.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(v).toFixed(1)}`).join(' ');
      const goodPath = goodputSeries.map((v, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(v).toFixed(1)}`).join(' ');

      const trigX1 = xFor(10).toFixed(1);
      const trigW = (xFor(18) - xFor(10)).toFixed(1);

      els.chart.innerHTML = `
        <div class="diagram-canvas" style="padding:4px 0;">
          <svg viewBox="0 0 ${w} ${h}" style="width:100%; min-width:520px; height:auto; display:block;" role="img" aria-label="График нагрузки, ёмкости и полезной пропускной способности во время сбоя">
            <rect x="${trigX1}" y="${padT}" width="${trigW}" height="${h - padT - padB}" fill="var(--rose-soft)" opacity="0.9"></rect>
            <text x="${Number(trigX1) + Number(trigW) / 2}" y="${padT + 12}" text-anchor="middle" style="fill:var(--rose); font-family:var(--font-mono); font-size:9.5px; font-weight:700;">Триггер 8с</text>

            <!-- Grid lines -->
            ${[0, 50, 100, maxY]
              .map(
                (v) => `
              <line x1="${padL}" y1="${yFor(v).toFixed(1)}" x2="${w - padR}" y2="${yFor(v).toFixed(1)}" stroke="var(--border)" stroke-width="1" />
              <text x="${padL - 6}" y="${(yFor(v) + 3).toFixed(1)}" text-anchor="end" style="fill:var(--text-muted); font-family:var(--font-mono); font-size:10px;">${v}%</text>
            `
              )
              .join('')}

            <!-- Capacity line -->
            <path d="${capPath}" fill="none" stroke="var(--text-muted)" stroke-width="1.8" stroke-dasharray="5 4" />
            <!-- Goodput line -->
            <path d="${goodPath}" fill="none" stroke="var(--emerald)" stroke-width="2.2" />
            <!-- Effective Load line -->
            <path d="${loadPath}" fill="none" stroke="var(--rose)" stroke-width="2.5" />

            <!-- X labels -->
            ${[0, 10, 20, 30, 40, 50, 60]
              .map(
                (t) =>
                  `<text x="${xFor(t).toFixed(1)}" y="${h - 6}" text-anchor="middle" style="fill:var(--text-muted); font-family:var(--font-mono); font-size:10px;">${t}с</text>`
              )
              .join('')}
          </svg>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:14px; font-size:12px; color:var(--text-secondary); margin-top:4px;">
          <span><strong style="color:var(--rose);">—</strong> Суммарная нагрузка (с ретраями)</span>
          <span><strong style="color:var(--text-muted);">--</strong> Доступная ёмкость кластера</span>
          <span><strong style="color:var(--emerald);">—</strong> Полезный Goodput</span>
        </div>
      `;

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Пиковая нагрузка</div>
          <div class="metric-value" style="color:${peakLoad > 120 ? 'var(--rose)' : 'var(--text)'};">${peakLoad}%</div>
          <div class="metric-hint">усиление ×${(peakLoad / baseLoad).toFixed(1)} к базовой</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Goodput на 60-й секунде</div>
          <div class="metric-value" style="color:${isMetastable ? 'var(--rose)' : 'var(--emerald)'};">${finalGoodput}%</div>
          <div class="metric-hint">цель: ${baseLoad}% (исходный трафик)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Восстановление после триггера</div>
          <div class="metric-value" style="font-size:16px; color:${isMetastable ? 'var(--rose)' : 'var(--emerald)'};">${isMetastable ? 'Не восстановилась' : `+${recoverySec ?? 1} с`}</div>
          <div class="metric-hint">${isMetastable ? 'нужен ручной Load Shedding' : 'вышла из сбоя сама'}</div>
        </div>
      `;

      if (isMetastable) {
        els.verdict.innerHTML = `<strong>Диагноз аварии:</strong> Триггер закончился на 18-й секунде, но к 60-й секунде нагрузка держится на ${finalLoad}% — система застряла в метастабильном отказе. Включите <strong>Retry Budget (≤ 10%)</strong> и <strong>Full Jitter</strong> (и уберите ретраи со второго слоя), чтобы увидеть, как петля разрывается сама.`;
      } else {
        els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> Ограничение ретраев и джиттер удержали усиление под контролем — после окончания триггера нагрузка вернулась к ${finalLoad}% за ${recoverySec ?? 1} с без вмешательства дежурных.`;
      }
    }

    ['base', 'retries', 'hops', 'budget', 'jitter', 'cacheDrop'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', runStormSim);
    });

    rootEl.querySelectorAll('#stormPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.base.value = p.base;
        els.retries.value = p.retries;
        els.hops.value = p.hops;
        els.budget.value = p.budget;
        els.jitter.value = p.jitter;
        els.cacheDrop.value = p.cacheDrop;
        runStormSim();
      });
    });
    runStormSim();

    /* 3. Tabs */
    const tabsWidget = rootEl.querySelector('#failLevelsWidget');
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
    rootEl.querySelectorAll('#failTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Что отличает метастабильный отказ от обычного сбоя оборудования?',
        options: [
          'После полного исчезновения исходного триггера система остаётся в деградированном состоянии из-за внутренней петли усиления (ретраи, промахи кэша, переполнение очередей)',
          'Метастабильный отказ бывает только в базах данных NoSQL',
          'Метастабильный отказ всегда вызван DDoS-атакой снаружи',
          'Он лечится простым ожиданием 60 секунд'
        ],
        answer: 0,
        explanation: 'Ключевое свойство метастабильности — самоподдерживающаяся обратная связь: даже когда железо и сеть снова здоровы, система не возвращается в норму без снижения нагрузки.'
      },
      {
        q: '2. В цепочке из 3 последовательных микросервисов (Gateway → Checkout → Billing) на каждом слое настроено по 3 ретрая. Сколько максимум попыток придёт в Billing на один сбойный клик?',
        options: [
          '3 попытки',
          '9 попыток',
          'До 64 попыток (4 × 4 × 4, считая первичный вызов + 3 ретрая на каждом слое)',
          '12 попыток'
        ],
        answer: 2,
        explanation: '1 первичный + 3 ретрая = 4 попытки на каждом слое: 4³ = 64. Поэтому ретраи нужно держать только на одном уровне и ограничивать Retry Budget.'
      },
      {
        q: '3. Почему в алгоритме backoff недостаточно одного экспоненциального роста паузы (100 мс, 200 мс, 400 мс) без Full Jitter?',
        options: [
          'Экспоненциальный рост слишком быстро достигает 24 часов',
          'Без jitter TCP-соединения не закрываются',
          'Jitter нужен только для шифрования',
          'Клиенты, столкнувшиеся с общим сбоем одновременно, синхронно проснутся через 100 мс, 200 мс и 400 мс и накроют сервер ударными волнами (thundering herd)'
        ],
        answer: 3,
        explanation: 'Full Jitter случайно распределяет задержку в интервале [0, min(cap, base * 2^attempt)], превращая синхронные ударные волны в ровный поток.'
      },
      {
        q: '4. При падении внешнего сервиса рекомендаций (ответ 20 с вместо 30 мс) внезапно перестал открываться эндпоинт /login в том же сервисе, хотя CPU равен 12%. Что произошло?',
        options: [
          'Сработал BGP-фильтр',
          'Исчерпание общего пула потоков/воркеров (Thread Starvation) из-за отсутствия жёсткого таймаута и изоляции пулов (Bulkhead)',
          'Перегрев NVMe SSD',
          'Закончились IPv4-адреса'
        ],
        answer: 1,
        explanation: 'По закону Литтла L = λ × W: рост времени ответа в 600 раз мгновенно забивает общий пул потоков, блокируя совершенно несвязанные ручки.'
      },
      {
        q: '5. Почему проверка доступности основной PostgreSQL внутри Kubernetes readinessProbe часто приводит к тотальному падению сервиса?',
        options: [
          'Kubernetes запрещает SQL-запросы в пробах',
          'Это ломает репликацию WAL',
          'ReadinessProbe запускается только один раз при старте',
          'При кратком лаге БД пробы провалятся сразу на всех подах — балансировщик выведет из работы 100% инстансов, даже для ручек, которым БД не нужна, и устроит шторм переподключений'
        ],
        answer: 3,
        explanation: 'Readiness-проба должна отражать способность конкретного пода принимать трафик, а не состояние общей внешней зависимости.'
      },
      {
        q: '6. Сервис застрял в метастабильном коллапсе: очереди забиты, 95% запросов отменяются клиентами раньше, чем до них доходит очередь. Какое действие быстрее всего вернёт сервис к жизни?',
        options: [
          'Включить агрессивный приоритетный Load Shedding на периметре (осушить очереди, сбрасывать просроченные и низкоприоритетные запросы) и плавно возвращать трафик',
          'Увеличить таймаут на клиентах до 60 секунд',
          'Увеличить число ретраев с 2 до 5',
          'Перезапустить все поды одновременно одной командой'
        ],
        answer: 0,
        explanation: 'Чтобы выйти из метастабильной ямы, нужно сбросить входящую нагрузку ниже порога восстановления и перестать тратить CPU на уже просроченные запросы.'
      }
    ];

    const quizContainer = rootEl.querySelector('#failQuizContainer');
    const quizResetBtn = rootEl.querySelector('#failQuizResetBtn');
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
