window.SD_LESSONS['12-databases-and-kv-store'] = {
  lead: 'Распределённое Key-Value хранилище уровня Amazon Dynamo, Apache Cassandra и ScyllaDB отказывается от выделенного мастера ради непрерывной записи, но платит за это конфликтами версий, фоновым ремонтом реплик и тонкой математикой кворумов.',
  html: `
    <section class="lesson-section">
      <h2 id="dynamo-architecture">Архитектура без единой точки отказа (Leaderless KV)</h2>
      <p>Классическая схема с одним лидером (Primary + Replicas) упирается в два предела: при отказе мастера запись встаёт на секунды или минуты, пока идёт failover, а пропускная способность записи ограничена одним сервером на шард. В 2007 году Amazon опубликовал статью о <strong>Dynamo</strong> — хранилище, которое изначально спроектировали так, чтобы корзина покупателя принимала запись даже при разрыве связи между дата-центрами.</p>
      <p>В leaderless-архитектуре все узлы равноправны (shared-nothing). Клиент отправляет <code>PUT(k, v, ctx)</code> или <code>GET(k)</code> на любой узел кластера. Принявший узел временно становится <strong>координатором</strong> этого запроса: по кольцу партиций он находит <code>N</code> узлов-реплик для ключа <code>k</code> (preference list), параллельно рассылает им запрос и возвращает ответ клиенту, как только дождётся <code>W</code> (для записи) или <code>R</code> (для чтения) подтверждений.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Механизм Dynamo</th>
              <th>Какую проблему решает</th>
              <th>Цена компромисса</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Консистентное хеширование + vnodes</strong></td>
              <td>Равномерное шардирование и минимальное перемещение данных при добавлении/удалении узла</td>
              <td>Слишком много vnodes на узел увеличивает радиус поражения при потере пары машин и усложняет стриминг</td>
            </tr>
            <tr>
              <td><strong>Настраиваемые кворумы (N, W, R)</strong></td>
              <td>Выбор баланса между задержкой, доступностью и свежестью чтения на уровне отдельного запроса</td>
              <td>Условие <code>R + W &gt; N</code> не гарантирует линейризуемость при гонках записи или sloppy quorum</td>
            </tr>
            <tr>
              <td><strong>Векторные часы / DVV</strong></td>
              <td>Точное обнаружение параллельных конфликтующих записей вместо молчаливой перезаписи</td>
              <td>Клиент обязан уметь сливать ветки (siblings), иначе вектор и число версий бесконечно растут</td>
            </tr>
            <tr>
              <td><strong>Gossip (SWIM / Scuttlebutt)</strong></td>
              <td>Децентрализованное обнаружение отказов и распространение топологии кольца без ZooKeeper</td>
              <td>Топология сходится с задержкой в секунды; во время рассинхронизации узлы могут разойтись во взгляде на кольцо</td>
            </tr>
            <tr>
              <td><strong>Merkle-деревья + Read Repair</strong></td>
              <td>Фоновая сверка и восстановление расходящихся реплик после длительного простоя узла</td>
              <td>Пересчёт деревьев на терабайтных шардах грузит диск и CPU</td>
            </tr>
            <tr>
              <td><strong>Sloppy Quorum + Hinted Handoff</strong></td>
              <td>Приём записей даже при недоступности штатных реплик ключа</td>
              <td>Ломает пересечение кворумов: читатель на штатных узлах не увидит запись, лежащую в хинте на запасном узле</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="ring-and-placement">Консистентное хеширование, vnodes и размещение по стойкам</h2>
      <p>Пространство хеш-функции (например, Murmur3 — 64 бита или MD5 — 128 бит) замыкают в кольцо. Каждый физический сервер получает не одну точку на кольце, а набор <strong>виртуальных узлов (vnodes)</strong> — обычно от 16 до 256 токенов, разбросанных по кольцу.</p>
      <p>Зачем нужны vnodes:</p>
      <ul>
        <li><strong>Выравнивание нагрузки:</strong> без vnodes при малом числе серверов (6–12 машин) разброс размеров диапазонов достигает 3–4 раз. С 64 vnodes стандартное отклонение падает ниже 5–10%.</li>
        <li><strong>Гетерогенное железо:</strong> мощный сервер на 64 ядра получает 128 vnodes, старый на 32 ядра — 64 vnodes.</li>
        <li><strong>Параллельное восстановление:</strong> когда один узел выходит из строя, его диапазоны равномерно рассыпаны по всему кластеру, и новый сервер копирует данные сразу со всех соседей, а не с одной перегруженной машины.</li>
      </ul>

      <div class="callout callout-staff">
        <div class="callout-title">Размещение реплик с учётом стоек и AZ (Rack-Aware Preference List)</div>
        <p>Если просто брать <code>N = 3</code> следующих по часовой стрелке vnodes, две или все три реплики одного ключа легко попадут на один и тот же физический сервер или в одну стойку питания. Координатор при обходе кольца обязан <strong>пропускать</strong> vnodes, принадлежащие уже выбранным физическим хостам, стойкам или зонам доступности (AZ). Так при <code>N = 3</code> в трёх AZ потеря целой зоны оставляет 2 живые реплики, и кворум <code>W = 2, R = 2</code> продолжает работать без простоя.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quorum-merkle-widget">Интерактивный инспектор: Кворумы Dynamo и Merkle-деревья</h2>
      <p>Проверьте, как настройки <code>N</code>, <code>W</code>, <code>R</code> и режим Sloppy Quorum влияют на отказоустойчивость и риск чтения старых данных, а ниже кликайте по узлам Merkle-дерева, чтобы увидеть, как две реплики находят единственный разошедшийся ключ за минимальный сетевой трафик.</p>

      <div class="widget-card" id="dynamoQuorumWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор кворумов (N, W, R) и Sloppy Quorum</div>
            <div class="widget-subtitle">Подберите профиль согласованности и посмотрите реальные границы отказов</div>
          </div>
          <span class="badge badge-emerald" id="quorumOverlapBadge">R + W &gt; N (пересечение)</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="quorumPresets">
            <button type="button" class="preset-btn active" data-qpreset="balanced">Сбалансированный (N=3, W=2, R=2)</button>
            <button type="button" class="preset-btn" data-qpreset="fastwrite">Быстрая запись (N=3, W=1, R=3)</button>
            <button type="button" class="preset-btn" data-qpreset="fastread">Быстрое чтение (N=3, W=3, R=1)</button>
            <button type="button" class="preset-btn" data-qpreset="ap">Макс. доступность AP (N=3, W=1, R=1)</button>
            <button type="button" class="preset-btn" data-qpreset="five">5 реплик (N=5, W=3, R=3)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qN">Фактор репликации (N)</label>
                <span class="calc-field-val" id="qNVal">3</span>
              </div>
              <input type="range" id="qN" min="2" max="5" step="1" value="3" />
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qW">Кворум записи (W)</label>
                <span class="calc-field-val" id="qWVal">2</span>
              </div>
              <input type="range" id="qW" min="1" max="5" step="1" value="2" />
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qR">Кворум чтения (R)</label>
                <span class="calc-field-val" id="qRVal">2</span>
              </div>
              <input type="range" id="qR" min="1" max="5" step="1" value="2" />
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <span>Режим при отказе реплик</span>
                <span class="calc-field-val" id="qSloppyVal">Strict Quorum</span>
              </div>
              <div style="display: flex; gap: 8px; margin-top: 2px;">
                <button type="button" class="preset-btn active" data-sloppy="strict">Strict Quorum</button>
                <button type="button" class="preset-btn" data-sloppy="sloppy">Sloppy + Hinted Handoff</button>
              </div>
            </div>
          </div>

          <div class="calc-metrics" id="quorumMetrics"></div>
          <div class="calc-verdict" id="quorumVerdict"></div>
        </div>
      </div>

      <div class="widget-card" id="merkleWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Инспектор Anti-Entropy: сверка реплик через Merkle-дерево</div>
            <div class="widget-subtitle">Реплика A и Реплика B разошлись в одном ключе K6. Кликайте по узлам дерева сверху вниз</div>
          </div>
          <span class="badge badge-violet">O(log K) хешей по сети</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 250" role="img" aria-label="Сравнение Merkle-дерева между двумя репликами">
              <defs>
                <marker id="arrowhead-12" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="410" y1="64" x2="215" y2="104" />
                <line class="svg-arrow" x1="410" y1="64" x2="605" y2="104" />
                <line class="svg-arrow" x1="215" y1="154" x2="115" y2="192" />
                <line class="svg-arrow" x1="215" y1="154" x2="315" y2="192" />
                <line class="svg-arrow" x1="605" y1="154" x2="505" y2="192" />
                <line class="svg-arrow" x1="605" y1="154" x2="705" y2="192" />
              </g>

              <g class="svg-node active" data-merkle-node="root" tabindex="0">
                <rect x="315" y="14" width="190" height="50" rx="9" />
                <text class="node-label" x="410" y="36" text-anchor="middle">Root Hash [K1..K8]</text>
                <text class="node-sub" x="410" y="53" text-anchor="middle">A: 9f3a ≠ B: c41b (Расхождение)</text>
              </g>

              <g class="svg-node" data-merkle-node="left" tabindex="0">
                <rect x="120" y="104" width="190" height="50" rx="9" />
                <text class="node-label" x="215" y="126" text-anchor="middle">Поддерево [K1..K4]</text>
                <text class="node-sub" x="215" y="143" text-anchor="middle">A: 7e02 == B: 7e02 (Совпало)</text>
              </g>

              <g class="svg-node" data-merkle-node="right" tabindex="0">
                <rect x="510" y="104" width="190" height="50" rx="9" />
                <text class="node-label" x="605" y="126" text-anchor="middle">Поддерево [K5..K8]</text>
                <text class="node-sub" x="605" y="143" text-anchor="middle">A: 2b8c ≠ B: e091 (Спускаемся)</text>
              </g>

              <g class="svg-node" data-merkle-node="b1" tabindex="0">
                <rect x="30" y="192" width="170" height="46" rx="8" />
                <text class="node-label" x="115" y="213" text-anchor="middle">Бакет [K1..K2]</text>
                <text class="node-sub" x="115" y="229" text-anchor="middle">Не проверяется (пропуск)</text>
              </g>

              <g class="svg-node" data-merkle-node="b2" tabindex="0">
                <rect x="230" y="192" width="170" height="46" rx="8" />
                <text class="node-label" x="315" y="213" text-anchor="middle">Бакет [K3..K4]</text>
                <text class="node-sub" x="315" y="229" text-anchor="middle">Не проверяется (пропуск)</text>
              </g>

              <g class="svg-node" data-merkle-node="b3" tabindex="0">
                <rect x="420" y="192" width="170" height="46" rx="8" />
                <text class="node-label" x="505" y="213" text-anchor="middle">Бакет [K5..K6]</text>
                <text class="node-sub" x="505" y="229" text-anchor="middle">A ≠ B → Синхр. K6!</text>
              </g>

              <g class="svg-node" data-merkle-node="b4" tabindex="0">
                <rect x="620" y="192" width="170" height="46" rx="8" />
                <text class="node-label" x="705" y="213" text-anchor="middle">Бакет [K7..K8]</text>
                <text class="node-sub" x="705" y="229" text-anchor="middle">A: 41aa == B: 41aa (OK)</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="merkleInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="vector-clocks-gossip">Векторные часы, Gossip и путь записи на диске</h2>

      <h3>Векторные часы против Last-Write-Wins (LWW)</h3>
      <p>Когда две реплики принимают записи к одному ключу во время сетевого разделения, возникает конфликт. В распределённом KV-хранилище есть два принципиально разных ответа:</p>
      <ul>
        <li><strong>LWW (как в Cassandra/ScyllaDB по умолчанию):</strong> каждой записи приклеивается физическая метка времени (timestamp). Побеждает большее число, вторая запись молча отбрасывается. Это просто для разработчиков, но из-за рассинхронизации часов NTP (даже на 5–50 мс) можно безвозвратно потерять более позднюю операцию.</li>
        <li><strong>Векторные часы / Dotted Version Vectors (как в Dynamo и Riak):</strong> значение хранит список пар <code>[NodeId: Counter]</code>. Если вектор <code>V1</code> покомпонентно меньше или равен <code>V2</code>, то <code>V2</code> причинно новее и безопасно затирает <code>V1</code>. Если же ни один вектор не доминирует (например, <code>[A:2, B:1]</code> и <code>[A:1, B:2]</code>), хранилище фиксирует <strong>конфликт (siblings)</strong> и отдаёт клиенту обе версии для слияния (например, объединение множеств товаров в корзине или CRDT).</li>
      </ul>
      <pre><code>Пример слияния корзины по векторным часам:
1. PUT(cart, [книга], ctx={})          → Реплика S1: [S1:1]
2. Сеть порвалась. Два параллельных обновления от клиента:
   - Ветка 1 (S1): добавлена кружка    → [S1:2]        ([книга, кружка])
   - Ветка 2 (S2): добавлена лампа     → [S1:1, S2:1]  ([книга, лампа])
3. GET(cart) возвращает обе ветки (ни одна не доминирует над другой).
4. Клиент сливает множества → [книга, кружка, лампа] и пишет с контекстом [S1:2, S2:1].</code></pre>

      <h3>Обнаружение отказов через Gossip и Phi Accrual</h3>
      <p>В кластере на 500 узлов нельзя проверять все узлы друг другом каждый тик — это дало бы <code>O(N²)</code> сетевого трафика. Вместо этого каждый узел раз в секунду выбирает 1–3 случайных соседа и обменивается с ними таблицей состояний (Gossip / протокол <strong>SWIM</strong>). Информация о новом узле или аварии распространяется по всему кластеру за <code>O(log N)</code> раундов (для 1 000 узлов — 3–5 секунд).</p>
      <p>Чтобы не объявлять живой узел мёртвым из-за краткой паузы GC, Cassandra и Akka применяют <strong>Phi Accrual Failure Detector</strong>. Вместо бинарного «жив/мёртв» по жёсткому таймауту он строит статистическое распределение интервалов heartbeat и вычисляет непрерывный индекс подозрения <code>φ</code>. Порог <code>φ = 8</code> означает вероятность ошибочного срабатывания менее <code>10⁻⁸</code>.</p>

      <h3>Локальный движок хранения и почему удаление сложнее записи</h3>
      <p>Внутри каждого узла KV-хранилища обычно работает <strong>LSM-дерево</strong> (CommitLog + MemTable + неизменяемые SSTables на диске + Bloom Filter), чтобы превращать случайные записи в последовательный append-only ввод-вывод. Из-за неизменяемости SSTable операция <code>DELETE(k)</code> не стирает байты с диска, а записывает специальный маркер — <strong>tombstone</strong>. Физически ключ исчезнет только при compaction после истечения <code>gc_grace_seconds</code> (по умолчанию 10 дней). Если удалённый узел был офлайн дольше <code>gc_grace_seconds</code> и вернулся в кластер без полного пересоздания, он может «воскресить» удалённые данные (zombie data), потому что на остальных узлах tombstone уже вычищен.</p>

      <div class="widget-card" id="dynamoLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Спроектируйте распределённое KV-хранилище для пользовательских сессий и корзин на 150k RPS в двух дата-центрах»</div>
          </div>
          <span class="badge badge-violet">KV-хранилище уровня Dynamo</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> возьмём 10 серверов, распределим ключи через <code>hash(key) % 10</code>, данные сложим в хеш-таблицу на диске и добавим по одной реплике.</p>
            <p><strong>Что сломается:</strong> добавление 11-го сервера переместит ~91% всех ключей; нет обработки сетевых разделений между ДЦ, нет обнаружения отказов и разрешения конфликтов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не учтены базовые свойства распределённого шардирования и отказов.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> кольцо консистентного хеширования с виртуальными нодами, репликация <code>N=3</code> по разным стойкам, кворум <code>W=2, R=2</code>, Gossip для обнаружения отказов, Read Repair и Merkle-деревья для синхронизации, LSM-Tree на узле.</p>
            <p><strong>Что упущено:</strong> кросс-ДЦ задержки при глобальном кворуме, поведение при sloppy quorum, рост tombstones при массовых удалениях и проблема горячих ключей.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior — знает каноническую архитектуру Dynamo и её компоненты.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет локальный и глобальный кворум.</strong> В двух ДЦ с RTT 40 мс обычный <code>QUORUM</code> ходит через океан на каждый запрос. Вместо этого используется <code>LOCAL_QUORUM</code> внутри ближайшего ДЦ (p99 &lt; 8 мс) и асинхронная репликация между ДЦ, плюс чёткий разбор сценария, когда пользователь переключится между ДЦ (векторные часы / CRDT OR-Set для корзины, чтобы удалённый товар не «воскрес» при слиянии).</p>
            <p><strong>2. Контролирует скрытые режимы отказа LSM и кворумов.</strong> Понимает, почему <code>R + W &gt; N</code> ломается при Sloppy Quorum и при частичной записи (failed write на 1 из 3 узлов без отката), ограничивает размер hinted handoff по времени (например, 3 часа), чтобы не забить диск координатора, и планирует регулярный anti-entropy repair быстрее <code>gc_grace_seconds</code>.</p>
            <p><strong>3. Выбирает размер vnodes осознанно.</strong> Ставит 16–32 vnodes вместо 256 (современная практика Cassandra 4+ / ScyllaDB с tablets), чтобы снизить вероятность потери кворума при одновременном падении двух случайных машин и ускорить перестройку Merkle-деревьев.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Видит граничные эффекты в мульти-ДЦ, математике кворумов, tombstones и эксплуатации кластера.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dynamo-traps">5 производственных ловушек KV-хранилищ</h2>
      <div class="accordion-list" id="dynamoTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Иллюзия «сильной консистентности» при R + W &gt; N</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> даже при строгом <code>N=3, W=2, R=2</code> возможны старые чтения. Пример: запись дошла только до 1 реплики и вернула клиенту ошибку (<code>W=2</code> не достигнут), но на этой реплике новое значение <em>не откатывается</em>. Затем первый читатель попадает на эту реплику и видит новое значение, а второй читатель попадает на две другие и видит старое (нарушение линейризуемости).</p>
            <p><strong>Защита:</strong> для операций, где нужна строгая линейризуемость (баланс счёта, уникальность логина), используйте консенсус (Raft/Paxos — etcd, Spanner, CockroachDB) или Lightweight Transactions (Paxos поверх Cassandra), но с учётом цены в 3–4 сетевых раундтрипа.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Лавина Tombstones при очереди или частых DELETE поверх LSM</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> команда строит очередь задач или TTL-кэш с частыми удалениями в одной партиции Cassandra. На диске скапливаются сотни тысяч tombstones; при чтении одного живого ключа движку приходится сканировать 100 000 маркеров удаления, p99 взлетает до таймаута, а узел падает с OOM.</p>
            <p><strong>Защита:</strong> не используйте LSM KV-хранилище как очередь с частым удалением; разбивайте временные данные по бакетам времени (time-window compaction strategy, TWCS), чтобы старые SSTables удалялись целиком файлами без tombstones.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Воскрешение удалённых данных (Zombie Data)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> узел лежал 12 дней (дольше <code>gc_grace_seconds = 10 дней</code>). За это время на двух живых репликах ключ удалили, а потом compaction стёр сам tombstone. Узел включают обратно — и при anti-entropy его старая копия ключа распространяется как «новая» на весь кластер.</p>
            <p><strong>Защита:</strong> запускайте полный repair чаще <code>gc_grace_seconds</code>, а узел, пролежавший дольше этого окна, никогда не возвращайте со старыми данными — только чистый bootstrap.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Тихая потеря данных из-за LWW и рассинхронизации NTP</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> на одном из серверов приложений сломался NTP-демон, и его часы убежали вперёд на 5 секунд. Все записи от него получают timestamp «из будущего» и в режиме LWW молча затирают реальные более поздние обновления с других серверов.</p>
            <p><strong>Защита:</strong> мониторьте дрейф часов (chrony), используйте монотонные/гибридные метки (HLC) или векторные часы там, где нельзя терять конкурентные обновления.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Неконтролируемый рост векторных часов (Sibling Explosion)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> клиенты пишут новый <code>PUT</code>, забыв передать контекст предыдущего <code>GET</code> (или на горячий ключ летят сотни параллельных записей). Значение обрастает тысячами параллельных веток (siblings) и раздувается до десятков мегабайт, роняя парсеры и сеть.</p>
            <p><strong>Защита:</strong> используйте Dotted Version Vectors (DVV) на стороне сервера, вводите жёсткий лимит на число siblings с алертом и ограничивайте длину вектора через прунинг старых записей (с осознанием риска редкого ложного конфликта).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dynamo-quiz">Проверка решений: 6 сценариев по Dynamo KV</h2>
      <div class="widget-card" id="dynamoQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по архитектуре распределённого KV</div>
            <div class="widget-subtitle">6 практических вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="dynamoQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="dynamoQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dynamo-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и спроектируйте за 15 минут KV-слой для глобального хранилища пользовательских настроек (50M пользователей, 200k read RPS, 20k write RPS, два региона US и EU):</p>
      <ol>
        <li>Какие значения <code>N</code>, <code>W</code>, <code>R</code> вы выберете для каждого региона и почему?</li>
        <li>Как разместите реплики по стойкам и зонам доступности, чтобы пережить падение целой AZ?</li>
        <li>Что выберете для разрешения конфликтов при одновременной смене настроек с телефона и браузера — LWW, векторные часы или CRDT? Какая у этого выбора цена?</li>
        <li>Включите ли вы Sloppy Quorum + Hinted Handoff, и как это повлияет на гарантию чтения собственных записей (read-your-writes)?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="dynamoPracticeNotesBtn">Открыть заметки и записать дизайн</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Giuseppe DeCandia et al. — «Dynamo: Amazon’s Highly Available Key-value Store» (SOSP 2007)</strong> — оригинальная статья, задавшая архитектуру консистентного хеширования, кворумов, векторных часов, Merkle-деревьев и hinted handoff.</li>
        <li><strong>Abhinandan Das et al. — «SWIM: Scalable Weakly-consistent Infection-style Process Group Membership Protocol» (2002)</strong> — классический Gossip-протокол обнаружения отказов.</li>
        <li><strong>Naohiro Hayashibara et al. — «The φ Accrual Failure Detector» (SRDS 2004)</strong> — адаптивное обнаружение сбоев без жёстких таймаутов.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications», гл. 5 и 6</strong> — детальный разбор ловушек кворумов, sloppy quorum и tombstones.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Quorum Calculator */
    const qN = rootEl.querySelector('#qN');
    const qW = rootEl.querySelector('#qW');
    const qR = rootEl.querySelector('#qR');
    const qNVal = rootEl.querySelector('#qNVal');
    const qWVal = rootEl.querySelector('#qWVal');
    const qRVal = rootEl.querySelector('#qRVal');
    const qSloppyVal = rootEl.querySelector('#qSloppyVal');
    const qBadge = rootEl.querySelector('#quorumOverlapBadge');
    const qMetrics = rootEl.querySelector('#quorumMetrics');
    const qVerdict = rootEl.querySelector('#quorumVerdict');
    const sloppyBtns = rootEl.querySelectorAll('[data-sloppy]');
    const presetBtns = rootEl.querySelectorAll('#quorumPresets .preset-btn');

    let sloppyMode = 'strict';

    const qPresets = {
      balanced: { n: 3, w: 2, r: 2, sloppy: 'strict' },
      fastwrite: { n: 3, w: 1, r: 3, sloppy: 'strict' },
      fastread: { n: 3, w: 3, r: 1, sloppy: 'strict' },
      ap: { n: 3, w: 1, r: 1, sloppy: 'sloppy' },
      five: { n: 5, w: 3, r: 3, sloppy: 'strict' }
    };

    function updateQuorum() {
      if (!qN || !qW || !qR) return;
      const n = Number(qN.value);
      qW.max = String(n);
      qR.max = String(n);
      if (Number(qW.value) > n) qW.value = String(n);
      if (Number(qR.value) > n) qR.value = String(n);

      const w = Number(qW.value);
      const r = Number(qR.value);

      qNVal.textContent = String(n);
      qWVal.textContent = String(w);
      qRVal.textContent = String(r);
      qSloppyVal.textContent = sloppyMode === 'strict' ? 'Strict Quorum' : 'Sloppy + Hinted Handoff';
      sloppyBtns.forEach((b) => b.classList.toggle('active', b.dataset.sloppy === sloppyMode));

      const overlaps = r + w > n;
      const strictGuarantee = overlaps && sloppyMode === 'strict';
      const writeTol = n - w;
      const readTol = n - r;

      if (qBadge) {
        if (strictGuarantee) {
          qBadge.className = 'badge badge-emerald';
          qBadge.textContent = `R + W = ${r + w} > ${n} (пересечение)`;
        } else if (overlaps && sloppyMode === 'sloppy') {
          qBadge.className = 'badge badge-amber';
          qBadge.textContent = 'Sloppy нарушает R + W > N при сбое!';
        } else {
          qBadge.className = 'badge badge-rose';
          qBadge.textContent = `R + W = ${r + w} ≤ ${n} (Eventual)`;
        }
      }

      const writeLatency = w === 1 ? '1-я быстрая реплика (~2 мс)' : w === n ? `Самая медленная из ${n} (хвост p99!)` : `${w}-я по скорости из ${n} (~5 мс)`;
      const readLatency = r === 1 ? '1-я быстрая реплика (~1.5 мс)' : r === n ? `Все ${n} реплик (медленно)` : `${r}-я по скорости из ${n} (~4 мс)`;

      if (qMetrics) {
        qMetrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Отказоустойчивость записи</div>
            <div class="metric-value">${sloppyMode === 'sloppy' ? 'До ' + n + ' (хинтами)' : writeTol + ' узл.'}</div>
            <div class="metric-hint">${sloppyMode === 'sloppy' ? 'пишет на запасные узлы кольца' : 'макс. упавших реплик для PUT'}</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Отказоустойчивость чтения</div>
            <div class="metric-value">${readTol} узл.</div>
            <div class="metric-hint">макс. упавших реплик для GET</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Задержка записи / чтения</div>
            <div class="metric-value" style="font-size: 14px;">W: ${writeLatency}</div>
            <div class="metric-hint">R: ${readLatency}</div>
          </div>
        `;
      }

      if (qVerdict) {
        let verdict = '';
        if (sloppyMode === 'sloppy') {
          verdict = `Включён Sloppy Quorum: если штатные реплики недоступны, координатор временно запишет данные на соседние узлы кольца (hinted handoff). Запись остаётся доступной почти всегда, но кворум чтения R=${r} на штатных узлах не увидит эту запись до восстановления сети и пересылки хинтов.`;
        } else if (overlaps) {
          verdict = `Строгий кворум: множества записи (W=${w}) и чтения (R=${r}) гарантированно пересекаются минимум в ${r + w - n} узле(-ах). При штатной работе чтение видит последнюю подтверждённую запись. Помните: при незавершённой частичной записи или гонке двух писателей линейризуемость всё равно не гарантируется без Read Repair перед ответом и консенсуса.`;
        } else {
          verdict = `Нет пересечения кворумов (R + W = ${r + w} ≤ ${n}). Чтение и запись быстрые и максимально доступные, но клиент может регулярно читать устаревшие значения, пока не сработают фоновая репликация, Read Repair или Merkle anti-entropy.`;
        }
        qVerdict.innerHTML = `<strong>Анализ конфигурации:</strong> ${verdict}`;
      }
    }

    [qN, qW, qR].forEach((el) => {
      if (el) el.addEventListener('input', () => {
        presetBtns.forEach((b) => b.classList.remove('active'));
        updateQuorum();
      });
    });

    sloppyBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        sloppyMode = btn.dataset.sloppy;
        updateQuorum();
      });
    });

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = qPresets[btn.dataset.qpreset];
        if (!p) return;
        presetBtns.forEach((b) => b.classList.toggle('active', b === btn));
        qN.value = String(p.n);
        qW.value = String(p.w);
        qR.value = String(p.r);
        sloppyMode = p.sloppy;
        updateQuorum();
      });
    });
    updateQuorum();

    /* 2. Merkle Tree Inspector */
    const merkleDetails = {
      root: {
        title: 'Корень дерева: Root Hash [K1..K8]',
        badge: 'Шаг 1 · 1 хеш (32 байта)',
        desc: 'Реплики A и B обмениваются только корневыми хешами своего диапазона партиции (32 байта). Хеши не совпали (9f3a ≠ c41b) — значит, внутри диапазона есть хотя бы одно расхождение. Переходим на уровень ниже.'
      },
      left: {
        title: 'Левое поддерево [K1..K4]',
        badge: 'Шаг 2 · Совпадение → ветка отброшена',
        desc: 'Хеш левой половины ключа полностью совпал (7e02 == 7e02). Это математически означает, что все ключи K1..K4 (даже если там миллионы записей и 500 ГБ данных) идентичны. Всю эту половину больше не проверяем!'
      },
      right: {
        title: 'Правое поддерево [K5..K8]',
        badge: 'Шаг 2 · Расхождение → спуск в бакеты',
        desc: 'Хеши различаются (2b8c ≠ e091). Запрашиваем хеши дочерних узлов — бакетов [K5..K6] и [K7..K8].'
      },
      b1: {
        title: 'Бакет [K1..K2] — пропущен',
        badge: 'Сэкономлен трафик',
        desc: 'До этого листа сверка даже не дошла: совпадение родительского узла [K1..K4] гарантирует идентичность данных.'
      },
      b2: {
        title: 'Бакет [K3..K4] — пропущен',
        badge: 'Сэкономлен трафик',
        desc: 'До этого листа сверка также не доходит. На 10 миллионах ключей Merkle-дерево отсекает 99.99% совпадающих диапазонов.'
      },
      b3: {
        title: 'Бакет [K5..K6] — найдена причина расхождения!',
        badge: 'Шаг 3 · Передача дельты (K6)',
        desc: 'Хеши листа [K5..K6] не совпали. Только для этого крошечного диапазона реплики обмениваются ключами и версиями (vector clocks / timestamps) и досылают пропущенную запись K6.'
      },
      b4: {
        title: 'Бакет [K7..K8] — совпал',
        badge: 'Шаг 3 · Совпадение',
        desc: 'Хеши 41aa == 41aa совпали, ключи K7 и K8 не пересылаются по сети.'
      }
    };

    const merkleInspector = rootEl.querySelector('#merkleInspector');
    const merkleNodes = rootEl.querySelectorAll('[data-merkle-node]');

    function renderMerkle(key) {
      const info = merkleDetails[key];
      if (!info || !merkleInspector) return;
      merkleNodes.forEach((n) => n.classList.toggle('active', n.dataset.merkleNode === key));
      merkleInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.desc}</p>
      `;
    }

    merkleNodes.forEach((n) => {
      n.addEventListener('click', () => renderMerkle(n.dataset.merkleNode));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderMerkle(n.dataset.merkleNode);
        }
      });
    });
    renderMerkle('root');

    /* 3. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#dynamoLevelsWidget');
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
    rootEl.querySelectorAll('#dynamoTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. В кластере Dynamo с N=3, W=2, R=2 включён Sloppy Quorum + Hinted Handoff. Две из трёх штатных реплик ключа временно недоступны, запись ушла с хинтами на запасные узлы. Что увидит чтение R=2, когда штатные реплики поднимутся, но хинты ещё не доставлены?',
        options: [
          'Всегда новое значение, так как R + W > N',
          'Кластер откажется принимать чтение, пока не перестроятся Merkle-деревья',
          'Обе версии сразу через Gossip',
          'Устаревшее значение: при Sloppy Quorum запись легла на запасные узлы, которые не входят в штатный кворум чтения'
        ],
        answer: 3,
        explanation: 'Sloppy Quorum сохраняет доступность записи ценой нарушения инварианта R + W > N: пока хинты не пересланы обратно на штатные реплики, множества записи и чтения не пересекаются.'
      },
      {
        q: '2. Зачем в preference list при выборе N=3 реплик по кольцу консистентного хеширования пропускают часть соседних виртуальных узлов?',
        options: [
          'Чтобы N реплик одного ключа гарантированно легли на разные физические серверы, стойки или зоны доступности (AZ)',
          'Чтобы ускорить вычисление хеша Murmur3',
          'Чтобы уменьшить число записей в Gossip-таблице',
          'Чтобы обойтись без Merkle-деревьев'
        ],
        answer: 0,
        explanation: 'Соседние vnodes на кольце случайно могут принадлежать одной физической машине или одной стойке. Пропуск уже использованных хостов/стоек защищает данные от потери одного сервера или AZ.'
      },
      {
        q: '3. Чем векторные часы принципиально отличаются от Last-Write-Wins (LWW) при разрешении конфликтов?',
        options: [
          'Векторные часы синхронизируют физическое время серверов через GPS',
          'Векторные часы полностью исключают необходимость в репликации',
          'Векторные часы отслеживают причинную связь записей и явно выявляют параллельные конфликты (siblings) вместо молчаливого отбрасывания данных по timestamp',
          'LWW работает только в реляционных БД'
        ],
        answer: 2,
        explanation: 'LWW полагается на физические часы и при рассинхронизации NTP молча теряет одну из конкурентных записей. Векторные часы фиксируют конфликт и передают его на слияние клиенту (или CRDT).'
      },
      {
        q: '4. Узел Cassandra пролежал выключенным 15 дней при gc_grace_seconds = 10 дней. Администратор просто включил его обратно в кластер. Какая опасная аномалия может возникнуть?',
        options: [
          'Слом консистентного хеширования на всех узлах',
          'Воскрешение удалённых данных (zombie data): на живых узлах tombstones уже вычищены, и старая копия с поднятого узла воспримется как живая',
          'Мгновенная остановка Gossip-протокола',
          'Переход кластера в режим Single-Leader'
        ],
        answer: 1,
        explanation: 'Если tombstone удалён compaction-процессом до возвращения отставшей реплики, anti-entropy и read repair увидят запись на старом узле без маркера удаления и размножат её обратно по кластеру.'
      },
      {
        q: '5. Какую задачу в архитектуре Dynamo решает Merkle-дерево?',
        options: [
          'Выбор лидера в кворуме по алгоритму Raft',
          'Сжатие значений ключей на диске',
          'Маршрутизацию клиентских HTTP-запросов до ближайшего координатора',
          'Быстрый поиск расхождений между репликами с обменом O(log K) хешей вместо пересылки всех данных по сети'
        ],
        answer: 3,
        explanation: 'Сравнение деревьев хешей сверху вниз мгновенно отсекает совпадающие диапазоны ключей и позволяет переслать по сети только реально разошедшиеся записи.'
      },
      {
        q: '6. В чём преимущество Phi Accrual Failure Detector перед жёстким фиксированным таймаутом обнаружения отказов?',
        options: [
          'Он адаптируется к реальным колебаниям сетевой задержки и выдаёт непрерывную оценку вероятности отказа φ, снижая ложные срабатывания',
          'Он проверяет все узлы за O(1) сетевых пакетов без Gossip',
          'Он автоматически чинит сетевые разделения',
          'Он полностью исключает задержку обнаружения падения узла'
        ],
        answer: 0,
        explanation: 'Вместо жёсткого «не ответил за 2 с = мёртв» детектор оценивает распределение интервалов heartbeat и позволяет сервисам выбирать порог чувствительности φ под свои требования.'
      }
    ];

    const quizContainer = rootEl.querySelector('#dynamoQuizContainer');
    const quizResetBtn = rootEl.querySelector('#dynamoQuizResetBtn');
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
    const notesBtn = rootEl.querySelector('#dynamoPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
