window.SD_LESSONS['06-replication'] = {
  lead: 'Репликация решает три задачи: пережить потерю сервера, приблизить данные к пользователям в других регионах и масштабировать чтение. Но как только у одного байта появляется вторая копия, на сцену выходят лаг, split-brain и расхождение версий.',
  html: `
    <section class="lesson-section">
      <h2 id="topologies">Три архитектуры репликации: Single-Leader, Multi-Leader и Leaderless</h2>
      <p>Вся сложность репликации заключается не в статических данных, а в распространении изменений. Все распределённые базы данных делятся на три семейства по тому, кто имеет право принимать запись. Нажмите на любую топологию на схеме ниже, чтобы разобрать её механику, сетевую цену и главный режим отказа.</p>

      <div class="widget-card" id="replTopoWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Топологии репликации: поток записи и точки риска (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любой схеме, чтобы сравнить задержку, конфликты и поведение при сбое</div>
          </div>
          <span class="badge badge-accent">3 фундаментальные модели</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 230" role="img" aria-label="Сравнение трёх топологий репликации: Single-Leader, Multi-Leader, Leaderless">
              <defs>
                <marker id="arrow-06" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <!-- Single-Leader box -->
              <g class="svg-node active" data-node="single" tabindex="0">
                <rect x="14" y="20" width="246" height="190" rx="12" />
                <text class="node-label" x="137" y="48" text-anchor="middle">1. Single-Leader</text>
                <text class="node-sub" x="137" y="66" text-anchor="middle">PostgreSQL · MySQL · Kafka</text>
                <rect x="87" y="82" width="100" height="32" rx="6" style="fill: var(--accent-soft); stroke: var(--accent);" />
                <text class="node-sub" x="137" y="102" text-anchor="middle" style="fill: var(--accent); font-weight:700;">Leader (R/W)</text>
                <rect x="30" y="152" width="94" height="30" rx="6" />
                <text class="node-sub" x="77" y="171" text-anchor="middle">Follower 1 (R)</text>
                <rect x="150" y="152" width="94" height="30" rx="6" />
                <text class="node-sub" x="197" y="171" text-anchor="middle">Follower 2 (R)</text>
                <line class="svg-arrow" x1="115" y1="114" x2="82" y2="150" marker-end="url(#arrow-06)" />
                <line class="svg-arrow" x1="159" y1="114" x2="192" y2="150" marker-end="url(#arrow-06)" />
              </g>

              <!-- Multi-Leader box -->
              <g class="svg-node" data-node="multi" tabindex="0">
                <rect x="287" y="20" width="246" height="190" rx="12" />
                <text class="node-label" x="410" y="48" text-anchor="middle">2. Multi-Leader</text>
                <text class="node-sub" x="410" y="66" text-anchor="middle">Cross-DC · Offline Apps · CouchDB</text>
                <rect x="304" y="96" width="92" height="34" rx="6" style="fill: var(--violet-soft); stroke: var(--violet);" />
                <text class="node-sub" x="350" y="117" text-anchor="middle" style="fill: var(--violet); font-weight:700;">Leader EU</text>
                <rect x="424" y="96" width="92" height="34" rx="6" style="fill: var(--violet-soft); stroke: var(--violet);" />
                <text class="node-sub" x="470" y="117" text-anchor="middle" style="fill: var(--violet); font-weight:700;">Leader US</text>
                <line class="svg-arrow" x1="396" y1="108" x2="422" y2="108" marker-end="url(#arrow-06)" />
                <line class="svg-arrow" x1="424" y1="120" x2="398" y2="120" marker-end="url(#arrow-06)" />
                <text class="node-sub" x="410" y="168" text-anchor="middle">Асинхронный обмен</text>
                <text class="node-sub" x="410" y="185" text-anchor="middle" style="fill: var(--rose);">Конфликты записи!</text>
              </g>

              <!-- Leaderless box -->
              <g class="svg-node" data-node="leaderless" tabindex="0">
                <rect x="560" y="20" width="246" height="190" rx="12" />
                <text class="node-label" x="683" y="48" text-anchor="middle">3. Leaderless (Dynamo)</text>
                <text class="node-sub" x="683" y="66" text-anchor="middle">Cassandra · ScyllaDB · Riak</text>
                <rect x="633" y="80" width="100" height="28" rx="6" />
                <text class="node-sub" x="683" y="98" text-anchor="middle">Coordinator</text>
                <rect x="574" y="152" width="64" height="30" rx="6" style="fill: var(--emerald-soft); stroke: var(--emerald);" />
                <text class="node-sub" x="606" y="171" text-anchor="middle">Node A</text>
                <rect x="651" y="152" width="64" height="30" rx="6" style="fill: var(--emerald-soft); stroke: var(--emerald);" />
                <text class="node-sub" x="683" y="171" text-anchor="middle">Node B</text>
                <rect x="728" y="152" width="64" height="30" rx="6" />
                <text class="node-sub" x="760" y="171" text-anchor="middle">Node C</text>
                <line class="svg-arrow" x1="658" y1="108" x2="612" y2="150" marker-end="url(#arrow-06)" />
                <line class="svg-arrow" x1="683" y1="108" x2="683" y2="150" marker-end="url(#arrow-06)" />
                <line class="svg-arrow" x1="708" y1="108" x2="754" y2="150" marker-end="url(#arrow-06)" stroke-dasharray="4 3" />
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="replTopoInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="failover-split-brain">Синхронность, Failover и риск Split-Brain</h2>
      <p>В Single-Leader схеме ключевой выбор — синхронная или асинхронная репликация WAL на фолловеров:</p>
      <ul>
        <li><strong>Полностью синхронная</strong> (все фолловеры обязаны подтвердить запись до ответа клиенту): на практике не применяется — падение одной реплики мгновенно останавливает запись в кластер.</li>
        <li><strong>Полусинхронная (semi-synchronous):</strong> одна реплика синхронная (<code>synchronous_standby_names</code> в PostgreSQL), остальные асинхронные. При потере синхронной реплики синхронной назначают следующую. RPO = 0, цена: +1–3 мс на запись между AZ.</li>
        <li><strong>Асинхронная:</strong> лидер отвечает клиенту сразу после локального <code>fsync(WAL)</code>. Минимальная задержка записи, но при сгорании лидера последние миллисекунды или секунды коммитов (RPO &gt; 0) теряются.</li>
      </ul>

      <h3>Что может пойти не так при автоматическом Failover</h3>
      <ol>
        <li><strong>Потеря коммитов и конфликт первичных ключей:</strong> старый лидер упал с отставанием асинхронной реплики на 200 мс. Фолловер стал новым лидером и выдал автоинкрементные <code>order_id = 10501</code> новым заказам. Когда старый лидер вернулся в сеть, его отброшенные транзакции с теми же <code>order_id = 10501</code> уже успели улететь в кэш Redis и платёжный шлюз — происходит знаменитый баг GitHub 2012 года (чужие приватные данные попали не тем пользователям).</li>
        <li><strong>Split-Brain (раздвоение мозга):</strong> из-за сетевого разделения старый лидер считает себя живым, а система мониторинга уже повысила фолловера. Оба узла одновременно принимают записи. Без жёсткого механизма изоляции (<strong>STONITH</strong> — «Shoot The Other Node In The Head» или аренда лидера через etcd/Patroni с fencing) данные необратимо расходятся.</li>
        <li><strong>Ложный failover из-за перегрузки:</strong> если таймаут обнаружения смерти лидера слишком короткий (например, 5 секунд), краткий пик CPU вызывает ненужный failover, который лишь усиливает нагрузку на оставшиеся узлы.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="replication-lag">Три аномалии лага репликации и как их лечить</h2>
      <p>Асинхронные read-реплики отлично масштабируют чтение, но создают три конкретных пользовательских бага, если не встроить защиту на уровне приложения:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Аномалия</th>
              <th>Как видит пользователь</th>
              <th>Инженерное решение</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Нарушение Read-Your-Writes</strong> (Read-After-Write)</td>
              <td>Отредактировал профиль или оставил комментарий, нажал F5 — изменение «пропало», потому что GET ушёл на отстающую реплику.</td>
              <td>Читать собственные редактируемые сущности с лидера; держать флаг <code>last_write_ts</code> в сессии и 10–30 с роутить на лидера; либо передавать <code>LSN / GTID</code> и ждать, пока реплика его догонит.</td>
            </tr>
            <tr>
              <td><strong>Нарушение Monotonic Reads</strong> («путешествие назад во времени»)</td>
              <td>Обновил страницу — увидел свежий комментарий (реплика A, лаг 50 мс). Обновил ещё раз — комментарий исчез (реплика B, лаг 2 с).</td>
              <td>Привязка пользователя к одной конкретной реплике (sticky routing по <code>hash(user_id)</code>), с переключением только при её отказе.</td>
            </tr>
            <tr>
              <td><strong>Нарушение Consistent Prefix Reads</strong></td>
              <td>В шардированной БД вопрос Алисы и ответ Боба лежат на разных шардах с разным лагом: наблюдатель видит ответ Боба раньше вопроса Алисы.</td>
              <td>Класть причинно связанные записи в один шард (по <code>chat_id / post_id</code>) или отслеживать каузальные зависимости (векторные часы / causal tokens).</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="multi-leader-conflicts">Multi-Leader и разрешение конфликтов: LWW против CRDT</h2>
      <p>Когда пользователи в Европе и США должны писать с локальной задержкой 15 мс (либо мобильное приложение работает офлайн, как календарь или заметки), используют <strong>Multi-Leader</strong>. Главная боль этой модели — два лидера одновременно приняли <code>UPDATE</code> одной и той же записи, и оба уже ответили клиентам <code>200 OK</code>.</p>
      <ul>
        <li><strong>Уйти от конфликтов маршрутизацией:</strong> привязать пользователя к его «домашнему» дата-центру (home region). Конфликты возникают только при переключении региона в аварии.</li>
        <li><strong>Last-Write-Wins (LWW):</strong> побеждает запись с большей временной меткой. Просто реализовать, но гарантированно приводит к <strong>тихой потере данных</strong> (особенно с учётом дрейфа NTP-часов из урока 02). Подходит только если запись целиком заменяется и потеря одного из двух конкурентных апдейтов допустима (например, кэш или последняя GPS-точка).</li>
        <li><strong>Сохранение ветвей (Siblings / Dotted Version Vectors):</strong> БД сохраняет обе конфликтующие версии и отдаёт их приложению для слияния при чтении (классический пример — корзина покупок в Amazon Dynamo, где объединяют множества товаров, хотя удалённый товар мог «воскреснуть» без tombstones).</li>
        <li><strong>CRDT (Conflict-Free Replicated Data Types):</strong> математические структуры данных (G-Counter, PN-Counter, OR-Set, LWW-Element-Set, RGA для текста), операция слияния которых коммутативна, ассоциативна и идемпотентна. Реплики автоматически сходятся к единому состоянию без координатора.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="leaderless-quorums">Leaderless (Dynamo): кворумы, Read Repair, Anti-Entropy и скрытые дыры R + W &gt; N</h2>
      <p>В архитектуре без лидера (Amazon Dynamo, Cassandra, ScyllaDB, Riak) координатор рассылает запись параллельно на все <code>N</code> реплик ключа и считает её успешной, как только ответили <code>W</code> узлов. Чтение опрашивает <code>R</code> реплик и выбирает самую свежую версию. Если <code>W + R &gt; N</code>, множества записи и чтения обязаны пересечься минимум в одном узле — это <strong>строгий кворум</strong>.</p>
      <p>Чтобы отстающие узлы догоняли кластер, работают три фоновых и синхронных механизма:</p>
      <ul>
        <li><strong>Read Repair:</strong> клиент читает с <code>R</code> узлов, видит, что узел 3 вернул старую версию, и отправляет ему актуальную версию в фоне. Хорошо лечит горячие ключи, но не трогает редко читаемые данные.</li>
        <li><strong>Anti-Entropy (Merkle Trees):</strong> фоновый процесс регулярно сверяет хеш-деревья диапазонов ключей между репликами, передавая по сети только различающиеся поддеревья (в Cassandra это операция <code>nodetool repair</code>).</li>
        <li><strong>Hinted Handoff и Sloppy Quorum:</strong> если нужная реплика временно недоступна, запись принимается соседним узлом вне «родного» списка <code>N</code> с пометкой-подсказкой (hint) и пересылается обратно, когда родной узел оживёт.</li>
      </ul>

      <div class="widget-card" id="quorumSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор кворумов R + W &gt; N и анализ устаревших чтений</div>
            <div class="widget-subtitle">Подберите N, W, R и включите боевые аномалии — посмотрите, где ломается строгая согласованность</div>
          </div>
          <span class="badge badge-violet">Dynamo / Cassandra</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="quorumPresets">
            <button type="button" class="preset-btn" data-preset="balanced">Баланс: N=3, W=2, R=2</button>
            <button type="button" class="preset-btn" data-preset="fast_read">Быстрое чтение: N=3, W=3, R=1</button>
            <button type="button" class="preset-btn" data-preset="fast_write">Быстрая запись: N=3, W=1, R=3</button>
            <button type="button" class="preset-btn" data-preset="eventual">Eventual (AP): N=3, W=1, R=1</button>
            <button type="button" class="preset-btn" data-preset="geo5">5 реплик: N=5, W=3, R=3</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qN">Фактор репликации (N)</label>
                <span class="calc-field-val" id="qNVal"></span>
              </div>
              <input type="range" id="qN" min="3" max="7" step="2" value="3" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qW">Кворум записи (W)</label>
                <span class="calc-field-val" id="qWVal"></span>
              </div>
              <input type="range" id="qW" min="1" max="7" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qR">Кворум чтения (R)</label>
                <span class="calc-field-val" id="qRVal"></span>
              </div>
              <input type="range" id="qR" min="1" max="7" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qSloppy">Режим Sloppy Quorum (Hinted Handoff)</label>
                <span class="calc-field-val" id="qSloppyVal"></span>
              </div>
              <input type="range" id="qSloppy" min="0" max="1" step="1" value="0" />
            </div>
          </div>

          <div class="calc-metrics" id="quorumMetrics"></div>
          <div class="calc-verdict" id="quorumVerdict"></div>
        </div>
      </div>

      <h3>5 причин, почему даже при R + W &gt; N вы всё равно прочитаете старые данные</h3>
      <p>На интервью уровня Staff недостаточно сказать «поставим W=2, R=2 при N=3 и получим строгую согласованность». Даже при выполнении неравенства <code>R + W &gt; N</code> возможны устаревшие чтения (и это НЕ даёт линейризуемости без синхронного read repair):</p>
      <ol>
        <li><strong>Sloppy Quorum:</strong> запись ушла на временный «чужой» узел вне <code>N</code>, а чтение пришло к родным <code>R</code> узлам — пересечения нет.</li>
        <li><strong>Частично провалившаяся запись:</strong> запись успела сохраниться на 1 из 3 узлов, а потом упала и вернула клиенту ошибку (не набрав <code>W=2</code>). Но на этом 1 узле отката нет! Последующие чтения будут то видеть её, то не видеть.</li>
        <li><strong>Две конкурентные записи:</strong> при разрешении по LWW (wall-clock) более поздняя запись может проиграть из-за рассинхрона часов.</li>
        <li><strong>Запись одновременно с чтением:</strong> пока запись долетела только до 1 реплики, клиент A прочитал новое значение (попал на неё), а через миллисекунду клиент B прочитал старое значение с двух других реплик — нарушение линейризуемости (нужен синхронный read-repair до возврата ответа клиенту A).</li>
        <li><strong>Восстановление упавшей реплики из старого снапшота:</strong> узел с новой записью сгорел, его восстановили из резервной копии часовой давности — число узлов со свежим значением упало ниже <code>W</code>.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: репликация глобального маркетплейса</h2>
      <p>Задача: <strong>«Маркетплейс работает в Европе и США. Пользователи в обоих регионах редактируют профили, складывают товары в корзину и покупают последний экземпляр редкого товара на складе».</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Выбор стратегии репликации: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как развести репликацию для разных классов сущностей</div>
          </div>
          <span class="badge badge-violet">Кейс: US + EU маркетплейс</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> включить Multi-Leader репликацию между США и Европой для всей базы PostgreSQL, чтобы оба региона писали быстро и локально.</p>
            <p><strong>Что сломается:</strong> двое покупателей в Берлине и Нью-Йорке одновременно купят последний экземпляр товара; оба лидера ответят <code>200 OK</code>, а через 90 мс репликация обнаружит отрицательный остаток на складе и неразрешимый конфликт.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Multi-Leader не подходит для строгих инвариантов (уникальность, остатки, балансы).</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> разделить домены. Остатки склада привязаны к физическому региону склада (Single-Leader в регионе склада с синхронной репликой в другой AZ). Каталог товаров реплицируется асинхронно read-репликами в оба региона. Корзина хранится в DynamoDB/Cassandra с локальной записью и слиянием (или в home-region пользователя).</p>
            <p><strong>Сильные стороны:</strong> нет оверселлинга последнего товара, каталог читается за 5 мс в обоих регионах.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior — понимает, где нужен Single-Leader, а где асинхронность.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Защищает Read-Your-Writes при чтении с реплик.</strong> После обновления профиля или адреса доставки сохраняет <code>commit_lsn</code> (или маркер свежести на 15 секунд в cookie/Redis), чтобы следующий GET пользователя не прочитал старый адрес с отстающей реплики.</p>
            <p><strong>2. Управляет ценой failover и RPO/RTO.</strong> Для заказов и склада: Single-Leader + синхронный standby в соседней AZ (RPO=0, failover через Patroni/etcd за 15–30 с с защитой от split-brain) + асинхронная DR-реплика в другом регионе (RPO ~1–5 с, RTO ~5–15 мин). Чётко разделяет автоматический AZ-failover и контролируемый межрегиональный failover.</p>
            <p><strong>3. Использует CRDT (OR-Set) для корзины и предупреждает про tombstones.</strong> Объясняет, почему наивное объединение множеств воскрешает удалённые товары, и выбирает Observed-Remove Set (OR-Set) с очисткой старых метаданных после чекаута.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень — явное разделение инвариантов, LSN-свежесть и продуманный план AZ vs Region failover.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 производственных сбоя репликации</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Statement-based репликация с недетерминированными функциями</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при передаче SQL-текста на реплики вызовы <code>NOW()</code>, <code>RAND()</code> или <code>UPDATE ... LIMIT 10</code> без <code>ORDER BY</code> дают разные результаты на лидере и фолловере — реплики тихо расходятся в данных.</p>
            <p><strong>Защита:</strong> используйте Row-based репликацию (MySQL <code>binlog_format=ROW</code>) или логическую/физическую репликацию WAL (PostgreSQL).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Каскадная смерть от переключения всего трафика на «холодную» реплику</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> мастер упал, фолловер стал мастером. Но фолловер не обслуживал боевые чтения — его buffer pool холодный, и все 30 000 QPS бьют напрямую в диск, роняя нового мастера за 20 секунд.</p>
            <p><strong>Защита:</strong> держите standby-реплику с прогретым кэшем (например, отдавая на неё часть трафика чтения или используя <code>pg_prewarm</code>) и ограничивайте нагрузку (rate limiting / graceful shed) в первые минуты после failover.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Забытый» nodetool repair и воскрешение удалённых данных в Cassandra</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> узел 3 лежал 12 дней (дольше <code>gc_grace_seconds = 10 дней</code>). Узлы 1 и 2 успели удалить запись и вычистить tombstone во время compaction. Когда узел 3 вернулся, его старая живая копия записи через Read Repair распространилась обратно на весь кластер — удалённые данные «воскресли» (zombie data).</p>
            <p><strong>Защита:</strong> запускайте anti-entropy repair чаще, чем <code>gc_grace_seconds</code>, а узел, пролежавший дольше <code>gc_grace_seconds</code>, никогда не возвращайте в кластер со старым диском — только полный bootstrap с нуля.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Остановка записи на мастере из-за отвалившейся синхронной реплики</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> в PostgreSQL включили <code>synchronous_commit = on</code> с одной-единственной репликой в кластере из двух узлов. Когда реплика ушла в ребут, все <code>COMMIT</code> на мастере зависли навечно.</p>
            <p><strong>Защита:</strong> для синхронной репликации всегда держите минимум <strong>3 узла</strong> (1 мастер + 2 фолловера с кворумом <code>ANY 1 (r1, r2)</code>), чтобы отказ одной реплики не останавливал запись.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по репликации</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: репликация, лаг, конфликты и кворумы</div>
            <div class="widget-subtitle">6 практических задач с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и ответьте для основной БД вашего проекта:</p>
      <ol>
        <li>Какая топология и режим репликации (sync / semi-sync / async) сейчас используются? Каковы реальные RPO и RTO при потере мастера?</li>
        <li>Где в продукте пользователь может столкнуться с нарушением Read-Your-Writes из-за read-реплик, и как вы закроете эту дыру?</li>
        <li>Если бы ваш кластер работал в leaderless-режиме с <code>N=3</code>, какие значения <code>W</code> и <code>R</code> вы бы выбрали для чтения ленты и для обновления настроек аккаунта?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Giuseppe DeCandia et al. — «Dynamo: Amazon’s Highly Available Key-value Store» (SOSP, 2007)</strong> — первоисточник по leaderless-репликации, кворумам, sloppy quorum, hinted handoff, vector clocks и Merkle-деревьям.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications» (глава 5: Replication)</strong> — лучший системный разбор аномалий лага, failover, конфликтов и границ формулы R + W &gt; N.</li>
        <li><strong>Marc Shapiro et al. — «A Comprehensive Study of Convergent and Commutative Replicated Data Types» (2011)</strong> — фундамент по CRDT.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Replication Topologies Interactive Inspector */
    const topoDetails = {
      single: {
        title: 'Single-Leader (Master-Slave / Primary-Standby)',
        badge: 'Без конфликтов записи · Потолок write = 1 узел',
        role: 'Все записи идут на одного лидера, который сериализует их в WAL/binlog и рассылает фолловерам. Фолловеры обслуживают чтения (с возможным лагом) и служат горячим резервом.',
        failure: 'Падение лидера требует failover (риск потери несинхронизированных транзакций и split-brain); при большой географии удалённые клиенты платят полный WAN RTT на каждую запись.',
        mitigation: 'Полусинхронная репликация в 2+ фолловера (кластер из 3 узлов), оркестрация failover через консенсус (Patroni/etcd) и маршрутизация собственных записей на лидера (RYW).'
      },
      multi: {
        title: 'Multi-Leader (Active-Active по дата-центрам)',
        badge: 'Локальная запись в каждом ДЦ · Конфликты записи',
        role: 'В каждом дата-центре (или на каждом офлайн-клиенте) есть свой лидер, принимающий локальные записи с минимальной задержкой и асинхронно обменивающийся логами с другими лидерами.',
        failure: 'Конкурентное изменение одной записи в двух ДЦ создаёт конфликты; ломаются автоинкрементные ключи, уникальные индексы и строгие балансы (оверселлинг).',
        mitigation: 'Используйте только там, где конфликты редки или математически сливаемы (CRDT), либо закрепляйте сущности за домашним ДЦ (home-region pinning).'
      },
      leaderless: {
        title: 'Leaderless (Dynamo-style: Cassandra, ScyllaDB, Riak)',
        badge: 'Нет единой точки записи · Настраиваемый R/W кворум',
        role: 'Любой узел (координатор) принимает запрос и параллельно пишет в W из N реплик (или читает из R из N). Отсутствие этапа failover даёт высокую доступность на запись.',
        failure: 'Сложное разрешение версий (LWW теряет данные при дрейфе часов), риск устаревших чтений при sloppy quorum и необходимость регулярного anti-entropy repair (Merkle trees).',
        mitigation: 'Выбирайте строгий кворум (LOCAL_QUORUM) для важных данных, синхронный Read Repair и обязательный фоновый repair чаще gc_grace_seconds.'
      }
    };

    const topoInspector = rootEl.querySelector('#replTopoInspector');
    const topoNodes = rootEl.querySelectorAll('#replTopoWidget .svg-node');

    function renderTopo(key) {
      const info = topoDetails[key];
      if (!info || !topoInspector) return;
      topoNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      topoInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Главный риск</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Как защитить продакшен</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    topoNodes.forEach((node) => {
      node.addEventListener('click', () => renderTopo(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderTopo(node.dataset.node);
        }
      });
    });
    renderTopo('single');

    /* 2. Quorum R + W > N Calculator */
    const qPresets = {
      balanced: { n: 3, w: 2, r: 2, sloppy: 0 },
      fast_read: { n: 3, w: 3, r: 1, sloppy: 0 },
      fast_write: { n: 3, w: 1, r: 3, sloppy: 0 },
      eventual: { n: 3, w: 1, r: 1, sloppy: 1 },
      geo5: { n: 5, w: 3, r: 3, sloppy: 0 }
    };

    const qEls = {
      n: rootEl.querySelector('#qN'),
      w: rootEl.querySelector('#qW'),
      r: rootEl.querySelector('#qR'),
      sloppy: rootEl.querySelector('#qSloppy'),
      nVal: rootEl.querySelector('#qNVal'),
      wVal: rootEl.querySelector('#qWVal'),
      rVal: rootEl.querySelector('#qRVal'),
      sloppyVal: rootEl.querySelector('#qSloppyVal'),
      metrics: rootEl.querySelector('#quorumMetrics'),
      verdict: rootEl.querySelector('#quorumVerdict')
    };

    function recalcQuorum() {
      if (!qEls.n) return;
      const N = Number(qEls.n.value);
      qEls.w.max = String(N);
      qEls.r.max = String(N);
      let W = Math.min(N, Number(qEls.w.value));
      let R = Math.min(N, Number(qEls.r.value));
      qEls.w.value = String(W);
      qEls.r.value = String(R);
      const isSloppy = Number(qEls.sloppy.value) === 1;

      qEls.nVal.textContent = `N = ${N}`;
      qEls.wVal.textContent = `W = ${W}`;
      qEls.rVal.textContent = `R = ${R}`;
      qEls.sloppyVal.textContent = isSloppy ? 'Включён (AP приоритет)' : 'Выключен (Strict)';

      const overlap = R + W - N;
      const strictOverlap = overlap > 0 && !isSloppy;
      const writeTol = N - W;
      const readTol = N - R;

      qEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Пересечение (R + W − N)</div>
          <div class="metric-value" style="color: ${strictOverlap ? 'var(--emerald)' : 'var(--rose)'};">${isSloppy ? '0 (Sloppy!)' : overlap > 0 ? `+${overlap} узл.` : `${overlap} (нет)`}</div>
          <div class="metric-hint">${strictOverlap ? 'Строгий кворум выполняется' : 'Возможны устаревшие чтения'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Допустимый отказ узлов (Запись)</div>
          <div class="metric-value">${writeTol} из ${N}</div>
          <div class="metric-hint">${writeTol === 0 ? 'Падение 1 узла остановит запись!' : `Запись переживёт потерю ${writeTol} узл.`}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Допустимый отказ узлов (Чтение)</div>
          <div class="metric-value">${readTol} из ${N}</div>
          <div class="metric-hint">${readTol === 0 ? 'Падение 1 узла остановит чтение!' : `Чтение переживёт потерю ${readTol} узл.`}</div>
        </div>
      `;

      let v = '';
      if (isSloppy) {
        v = `<strong>Sloppy Quorum ломает гарантию R + W &gt; N:</strong> при недоступности родных узлов запись уйдёт на временного соседа (Hinted Handoff). Пока подсказка не доставлена обратно, чтение с R=${R} родных реплик вернёт старое значение, даже если R+W=${R + W} &gt; ${N}. Используйте только там, где доступность записи важнее свежести.`;
      } else if (overlap > 0 && writeTol > 0 && readTol > 0) {
        v = `<strong>Сбалансированный строгий кворум (W=${W}, R=${R}, N=${N}):</strong> чтение и запись гарантированно пересекаются минимум в ${overlap} узл., а кластер переживает отказ ${Math.min(writeTol, readTol)} узл. без простоя. Помните про крайние случаи: для защиты от аномалий при конкурентных записях и частичных сбоях нужен синхронный Read Repair.`;
      } else if (overlap > 0 && (writeTol === 0 || readTol === 0)) {
        v = `<strong>Хрупкая конфигурация:</strong> кворум формально соблюдён (${R} + ${W} &gt; ${N}), но ${writeTol === 0 ? 'отказ ОДНОЙ реплики полностью заблокирует запись (W=N)' : 'отказ ОДНОЙ реплики полностью заблокирует чтение (R=N)'}. В продакшене почти всегда предпочитают кворум большинства (например, 2/2 при N=3 или 3/3 при N=5).`;
      } else {
        v = `<strong>Слабая (Eventual) конфигурация (R + W = ${R + W} ≤ ${N}):</strong> минимальная задержка и высокая отказоустойчивость, но нет пересечения между записью и чтением — клиент может сразу после записи получить старую версию до срабатывания Read Repair / Anti-Entropy.`;
      }
      qEls.verdict.innerHTML = v;
    }

    ['n', 'w', 'r', 'sloppy'].forEach((k) => {
      if (qEls[k]) qEls[k].addEventListener('input', recalcQuorum);
    });
    rootEl.querySelectorAll('#quorumPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = qPresets[btn.dataset.preset];
        if (!p) return;
        qEls.n.value = p.n;
        qEls.w.max = String(p.n);
        qEls.r.max = String(p.n);
        qEls.w.value = p.w;
        qEls.r.value = p.r;
        qEls.sloppy.value = p.sloppy;
        recalcQuorum();
      });
    });
    recalcQuorum();

    /* 3. Level Comparison Tabs */
    const tabsWidget = rootEl.querySelector('#levelTabsWidget');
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
    rootEl.querySelectorAll('#trapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Пользователь изменил номер телефона в профиле (запись прошла на мастер PostgreSQL), страница перезагрузилась, и на экране снова показался старый номер. Как называется эта аномалия и как её починить?',
        options: [
          'Split-brain; нужно включить Multi-Leader',
          'Потерянное обновление (Lost Update); нужен Redis',
          'Нарушение Read-Your-Writes из-за лага read-реплики; нужно роутить чтения собственного профиля на мастера (или ждать нужный LSN на реплике)',
          'Нарушение Monotonic Reads; нужно отключить индексы'
        ],
        answer: 2,
        explanation: 'GET после POST попал на асинхронную реплику, которая ещё не применила WAL. Маршрутизация собственных записей пользователя на мастера в течение окна (или проверка LSN) полностью решает проблему.'
      },
      {
        q: '2. В системе с Single-Leader и 3 read-репликами пользователь дважды обновляет страницу комментариев: сначала видит 5 комментариев, через секунду — только 4. Какая гарантия нарушена?',
        options: [
          'Monotonic Reads (монотонные чтения)',
          'Durability (сохранность)',
          'Linearizability записи',
          'Causal Write'
        ],
        answer: 0,
        explanation: 'Первый запрос попал на свежую реплику (лаг 50 мс), второй — на более отстающую (лаг 3 с). Привязка сессии пользователя к одной и той же реплике (sticky replica) гарантирует Monotonic Reads.'
      },
      {
        q: '3. В кластере Cassandra с N=3, W=2, R=2 включён Sloppy Quorum (Hinted Handoff). Почему чтение может вернуть устаревшее значение сразу после успешной записи?',
        options: [
          'Потому что 2 + 2 меньше 3',
          'Потому что Cassandra не использует временные метки',
          'Это невозможно, при R+W>N устаревшие чтения исключены математически',
          'Потому что при сбое родного узла запись попала на временный узел вне тройки реплик, и чтение с R=2 родных узлов не пересекается с местом записи'
        ],
        answer: 3,
        explanation: 'Sloppy Quorum жертвует пересечением кворумов ради доступности записи при сетевом разделении: данные временно лежат на узле-посреднике до доставки hint.'
      },
      {
        q: '4. Зачем в leaderless-базах уровня Dynamo используют деревья Меркла (Merkle Trees) в фоновом процессе Anti-Entropy?',
        options: [
          'Для ускорения шифрования TLS между клиентом и сервером',
          'Чтобы быстро находить расхождения в миллионах ключей между репликами, передавая по сети минимум метаданных вместо копирования всей базы',
          'Чтобы заменить B+Tree индексы',
          'Чтобы выбирать лидера в кластере'
        ],
        answer: 1,
        explanation: 'Если корневые хеши двух реплик совпадают — данные идентичны и передавать ничего не нужно. Если различаются — сравниваются только несовпадающие ветви дерева.'
      },
      {
        q: '5. Почему в полусинхронной репликации PostgreSQL нельзя ставить всего 2 узла (1 мастер + 1 синхронная реплика) с жёстким synchronous_commit = on?',
        options: [
          'При перезагрузке или потере единственной синхронной реплики все транзакции записи на мастере заблокируются до её возвращения',
          'PostgreSQL технически требует минимум 5 узлов',
          'Синхронная репликация работает только в MongoDB',
          'В двух узлах не работает WAL'
        ],
        answer: 0,
        explanation: 'Чтобы пережить отказ одного узла без остановки записи и без потери данных (RPO=0), нужно минимум 3 узла (1 мастер + 2 реплики с кворумом подтверждения от любой одной).'
      },
      {
        q: '6. В чём главная опасность стратегии Last-Write-Wins (LWW) по системным часам в Multi-Leader и Leaderless системах?',
        options: [
          'Она требует слишком много памяти для хранения истории',
          'LWW запрещает использовать вторичные индексы',
          'Из-за дрейфа часов NTP более поздняя запись может получить меньшую метку времени и быть тихо удалена без уведомления пользователя',
          'LWW снижает пропускную способность чтения в 10 раз'
        ],
        answer: 2,
        explanation: 'Даже при идеальных часах две конкурентные записи в одну миллисекунду теряют одно из изменений; с дрейфом NTP теряются даже причинно более поздние записи.'
      }
    ];

    const quizContainer = rootEl.querySelector('#quizContainer');
    const quizResetBtn = rootEl.querySelector('#quizResetBtn');
    const answersState = {};

    function renderQuiz() {
      if (!quizContainer) return;
      const answeredCount = Object.keys(answersState).length;
      const correctCount = Object.entries(answersState).filter(
        ([idx, chosen]) => quizData[Number(idx)].answer === chosen
      ).length;

      const itemsHTML = quizData
        .map((item, qIdx) => {
          const chosen = answersState[qIdx];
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
        .join('');

      quizContainer.innerHTML = `
        ${itemsHTML}
        <div class="quiz-score-bar">
          <span>Отвечено: ${answeredCount} / ${quizData.length}</span>
          <span>Верных решений: ${correctCount} / ${quizData.length}</span>
        </div>
      `;

      quizContainer.querySelectorAll('.quiz-opt:not([disabled])').forEach((btn) => {
        btn.addEventListener('click', () => {
          answersState[Number(btn.dataset.q)] = Number(btn.dataset.o);
          renderQuiz();
        });
      });
    }

    if (quizResetBtn) {
      quizResetBtn.addEventListener('click', () => {
        Object.keys(answersState).forEach((k) => delete answersState[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 6. Practice Notes Button */
    const practiceNotesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceNotesBtn) {
      practiceNotesBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
