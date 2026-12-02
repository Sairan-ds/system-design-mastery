window.SD_LESSONS['09-consensus-coordination'] = {
  lead: 'Консенсус нужен ровно там, где ошибка стоит дороже задержки: выбрать единственного лидера, выдать уникальный номер или договориться о составе кластера. Понять Raft и fencing tokens — значит перестать писать хрупкие «распределённые блокировки» поверх кэша.',
  html: `
    <section class="lesson-section">
      <h2 id="impossibility">Проблема двух генералов и теорема FLP</h2>
      <p>Прежде чем разбирать алгоритмы консенсуса, важно понять физическую границу возможного в асинхронной сети. На эту границу указывают две классические задачи:</p>
      <ul>
        <li><strong>Проблема двух генералов (1975):</strong> две армии на разных холмах должны атаковать одновременно, обмениваясь гонцами через вражескую долину. Генерал A отправляет приказ, но не уверен, дошёл ли гонец, пока не получит подтверждение от B. Генерал B отправляет подтверждение, но не уверен, дошло ли подтверждение до A. Сколько бы ACK вы ни слали поверх ненадёжного канала, <strong>100% общего знания (common knowledge) достичь невозможно</strong>. На практике это доказывает, почему в сети всегда остаются таймауты и серая зона неизвестности.</li>
        <li><strong>Теорема FLP (Фишер, Линч, Патерсон, 1985):</strong> в <em>полностью асинхронной</em> сети (где нет верхней границы задержки доставки пакетов) не существует детерминированного алгоритма консенсуса, который гарантированно завершается (liveness), если может упасть хотя бы <strong>один</strong> узел.</li>
      </ul>
      <p>Как же тогда работают Raft, Paxos, etcd и ZooKeeper? Они ослабляют условия FLP: используют <strong>случайность</strong> (рандомизированные таймауты выборов) и модель <strong>частичной синхронности</strong> (предполагают, что большую часть времени сеть доставляет пакеты за конечное время). При этом безопасность (<strong>Safety</strong> — два узла никогда не примут противоречащие решения) сохраняется <em>всегда</em>, даже при произвольных задержках сети, а прогресс (<strong>Liveness</strong>) гарантируется, как только сеть стабилизируется.</p>
    </section>

    <section class="lesson-section">
      <h2 id="raft-internals">Raft изнутри: термы, выборы, Log Matching и Split Vote</h2>
      <p>До 2014 года индустрия мучилась с Paxos — алгоритм Лесли Лэмпорта был строг математически, но тяжел в реализации (Multi-Paxos оставлял детали лога и переконфигурации на усмотрение инженеров). Диего Онгаро и Джон Остерхаут создали <strong>Raft</strong> с главной целью — декомпозировать консенсус на три понятных механизма:</p>
      <ol>
        <li><strong>Термы (Terms — логические часы):</strong> время разбито на монотонно растущие эпохи (Term 1, Term 2, ...). В каждом терме может быть <strong>не более одного лидера</strong>. Если лидер получает сообщение с более высоким термом, он мгновенно слагает полномочия и становится Follower.</li>
        <li><strong>Выборы лидера и защита от Split Vote:</strong> каждый Follower ждёт heartbeat от лидера (обычно каждые 50–100 мс). Если за случайный <code>election timeout</code> (например, 150–300 мс) сигнал не пришёл, узел увеличивает терм, переходит в <code>Candidate</code>, голосует за себя и рассылает <code>RequestVote</code>. За один терм узел отдаёт голос максимум одному кандидату, и только если журнал кандидата <strong>не менее свежий</strong> (up-to-date), чем свой собственный. Если два узла стартовали одновременно и поделили голоса поровну (<strong>Split Vote</strong>), случайные таймауты гарантируют, что в следующем терме один проснётся раньше и соберёт кворум большинства <code>⌊N/2⌋ + 1</code>.</li>
        <li><strong>Репликация лога (Log Replication &amp; Log Matching):</strong> клиент пишет только в лидера. Лидер добавляет запись в локальный WAL и шлёт <code>AppendEntries</code> фолловерам, указывая <code>prevLogIndex</code> и <code>prevLogTerm</code>. Если у фолловера в этой позиции другая запись, он отказывает, и лидер откатывает индекс назад до совпадения. Как только <strong>большинство узлов</strong> (например, 3 из 5) сохранило запись на диск, лидер помечает её <strong>committed</strong>, применяет к локальному state machine и отвечает клиенту.</li>
      </ol>

      <div class="widget-card" id="raftSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный степпер кластера Raft (5 узлов, кворум = 3)</div>
            <div class="widget-subtitle">Проверьте выборы лидера, запись в лог, Split Vote и сетевой разрыв 2 против 3</div>
          </div>
          <span class="badge badge-accent" id="raftTermBadge">Term 1 · Quorum 3/5</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" style="align-items: center;">
            <button type="button" class="btn btn-sm btn-primary" id="raftWriteBtn">+ Запись клиента</button>
            <button type="button" class="btn btn-sm btn-secondary" id="raftKillLeaderBtn">Убить лидера</button>
            <button type="button" class="btn btn-sm btn-secondary" id="raftSplitVoteBtn">Симулировать Split Vote</button>
            <button type="button" class="btn btn-sm btn-secondary" id="raftPartitionBtn">Разрыв сети (2 vs 3)</button>
            <button type="button" class="btn btn-sm btn-secondary" id="raftHealBtn">Восстановить / Сброс</button>
          </div>

          <div class="diagram-canvas">
            <svg class="arch-svg" id="raftSvg" viewBox="0 0 780 270" role="img" aria-label="Интерактивная схема кластера Raft из 5 узлов"></svg>
          </div>

          <div class="calc-verdict" id="raftLogBox" style="font-family: var(--font-mono); font-size: 12.5px;"></div>
        </div>
      </div>

      <div class="callout callout-note">
        <div class="callout-title">Почему в кластере консенсуса всегда нечётное число узлов (3 или 5)</div>
        <p>Кластер из <strong>3 узлов</strong> переживает падение 1 узла (кворум = 2). Кластер из <strong>4 узлов</strong> требует кворум 3 — он по-прежнему переживает падение только <strong>1 узла</strong>, но увеличивает число сетевых сообщений и вероятность split vote (2 против 2)! Переход с 3 на 4 узла <em>ухудшает</em> отказоустойчивость. Поэтому в продакшене используют 3 (переживает 1 отказ), 5 (переживает 2 отказа, позволяет обновить 1 узел планово и пережить 1 аварию) или редко 7 узлов (дальше сильно растёт сетевой оверхед кворума).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="etcd-zk">ZooKeeper (ZAB) и etcd в продакшене</h2>
      <p>Инженеры почти никогда не пишут собственный Raft с нуля — они опираются на проверенные службы координации: <strong>etcd</strong> (ядро Kubernetes, алгоритм Raft) и <strong>Apache ZooKeeper</strong> (протокол ZAB — ZooKeeper Atomic Broadcast, исторически используется в Kafka до KRaft, HBase, ClickHouse Keeper).</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Свойство</th>
              <th>etcd (Raft)</th>
              <th>ZooKeeper (ZAB)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Модель данных</strong></td>
              <td>Плоское MVCC Key-Value пространство с ревизиями (<code>mod_revision</code>), префиксные диапазоны.</td>
              <td>Иерархическое дерево узлов (<code>znodes</code>), как файловая система в RAM.</td>
            </tr>
            <tr>
              <td><strong>Эфемерные сессии / Leases</strong></td>
              <td>Объекты <code>Lease</code> с TTL (продлеваются keep-alive); при истечении ключи удаляются автоматически.</td>
              <td><code>Ephemeral znodes</code> (живут, пока активна TCP-сессия клиента) + <code>Sequential znodes</code> для очередей и выборов лидера.</td>
            </tr>
            <tr>
              <td><strong>Чтения по умолчанию</strong></td>
              <td><strong>Linearizable</strong> (лидер проверяет кворум через ReadIndex перед ответом, чтобы отрезанный старый лидер не отдал старьё).</td>
              <td><strong>Sequential</strong> с любого фолловера (быстро, но может отставать; для линейризуемого чтения нужен явный <code>sync()</code>).</td>
            </tr>
            <tr>
              <td><strong>Типичный потолок данных</strong></td>
              <td>По умолчанию квота <strong>2 ГБ</strong> (рекомендованный максимум до 8 ГБ).</td>
              <td>Весь снимок дерева обязан помещаться в RAM (обычно сотни МБ — пара ГБ).</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p><strong>Главное правило эксплуатации etcd и ZooKeeper:</strong> это <em>control plane</em> (метаданные, конфигурация, выбор лидера, список живых шардов, service discovery), а не хранилище бизнес-данных. Попытка складывать в etcd пользовательские сессии или события с частотой 20 000 записей/с приведёт к исчерпанию квоты, деградации compaction и падению всего кластера Kubernetes.</p>
    </section>

    <section class="lesson-section">
      <h2 id="fencing-tokens">Распределённые блокировки: Redlock против Fencing Tokens</h2>
      <p>Одна из самых известных дискуссий в истории распределённых систем — спор Мартина Клеппмана и Сальваторе Санфилиппо (автора Redis) вокруг алгоритма <strong>Redlock</strong>. Из него вытекает фундаментальное разделение целей любой распределённой блокировки:</p>
      <ul>
        <li><strong>Эффективность (Efficiency):</strong> избежать двойной дорогой работы (например, не запускать один и тот же отчёт дважды). Если раз в месяц из-за сбоя работа запустится дважды — неприятно, но данные не испорчены. Здесь достаточно простой блокировки в одном экземпляре Redis (<code>SET key val NX PX 30000</code>).</li>
        <li><strong>Корректность (Correctness):</strong> предотвратить порчу файла, двойное списание денег или запись устаревшего состояния поверх нового. Здесь <strong>недостаточно никакой блокировки, основанной на времени (lease)</strong> — даже если саму блокировку выдаёт идеально линейризуемый etcd или ZooKeeper!</li>
      </ul>
      <p>Почему? Представьте, что Клиент 1 честно получил аренду, а затем его процесс замер на 15 секунд из-за GC-паузы, вытеснения CPU гипервизором или задержки пакетов. Аренда истекла, Клиент 2 получил новую аренду и записал данные в хранилище. Затем Клиент 1 просыпается и отправляет свой старый запрос на запись — хранилище ничего не знает об истекшей аренде и молча затирает работу Клиента 2!</p>
      <p>Единственная надёжная защита — <strong>Fencing Tokens</strong>: сервис координации (etcd/ZK/Raft) при каждой выдаче блокировки выдаёт строго монотонно растущий номер (<code>token = 33</code>, затем <code>token = 34</code>). Клиент обязан передавать этот токен при каждой записи, а <strong>само хранилище</strong> запоминает максимальный увиденный токен и отвергает любую запись с меньшим номером. Нажмите на шаги схемы ниже, чтобы проследить этот сценарий.</p>

      <div class="widget-card" id="fencingWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как Fencing Token спасает данные при GC-паузе клиента (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому этапу, чтобы увидеть разницу между «голой» блокировкой и fencing token</div>
          </div>
          <span class="badge badge-emerald">Безопасность на стороне Storage</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 225" role="img" aria-label="Таймлайн работы Fencing Tokens при GC-паузе клиента">
              <defs>
                <marker id="arrow-09" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="146" y1="68" x2="178" y2="68" marker-end="url(#arrow-09)" />
                <line class="svg-arrow" x1="316" y1="68" x2="348" y2="68" marker-end="url(#arrow-09)" />
                <line class="svg-arrow" x1="486" y1="68" x2="518" y2="68" marker-end="url(#arrow-09)" />
                <line class="svg-arrow" x1="656" y1="68" x2="686" y2="68" marker-end="url(#arrow-09)" />
              </g>

              <g class="svg-node active" data-node="f1" tabindex="0">
                <rect x="14" y="34" width="132" height="72" rx="10" />
                <text class="node-label" x="80" y="63" text-anchor="middle">1. Клиент 1</text>
                <text class="node-sub" x="80" y="83" text-anchor="middle">Lease token = 33</text>
              </g>

              <g class="svg-node" data-node="f2" tabindex="0">
                <rect x="180" y="34" width="136" height="72" rx="10" style="stroke: var(--amber);" />
                <text class="node-label" x="248" y="63" text-anchor="middle">2. GC-пауза 15с</text>
                <text class="node-sub" x="248" y="83" text-anchor="middle">Lease 33 истёк!</text>
              </g>

              <g class="svg-node" data-node="f3" tabindex="0">
                <rect x="350" y="34" width="136" height="72" rx="10" />
                <text class="node-label" x="418" y="63" text-anchor="middle">3. Клиент 2</text>
                <text class="node-sub" x="418" y="83" text-anchor="middle">Lease token = 34</text>
              </g>

              <g class="svg-node" data-node="f4" tabindex="0">
                <rect x="520" y="34" width="136" height="72" rx="10" style="stroke: var(--emerald);" />
                <text class="node-label" x="588" y="63" text-anchor="middle">4. Storage ← 34</text>
                <text class="node-sub" x="588" y="83" text-anchor="middle">Принято (max=34)</text>
              </g>

              <g class="svg-node" data-node="f5" tabindex="0">
                <rect x="688" y="34" width="118" height="72" rx="10" style="stroke: var(--rose);" />
                <text class="node-label" x="747" y="63" text-anchor="middle">5. Зомби ← 33</text>
                <text class="node-sub" x="747" y="83" text-anchor="middle">ОТКЛОНЕНО!</text>
              </g>

              <text x="410" y="156" text-anchor="middle" fill="var(--text-secondary)" font-size="12.5" font-family="var(--font-mono)">
                UPDATE resource SET data = $1, fence_token = 33 WHERE id = $2 AND fence_token &lt; 33  →  0 rows updated!
              </text>
              <text x="410" y="182" text-anchor="middle" fill="var(--text-muted)" font-size="11.5" font-family="var(--font-sans)">
                Redlock не способен выдать монотонный fencing token — он опирается на предположение о синхронных физических часах
              </text>
            </svg>
          </div>
          <div class="diagram-inspector" id="fencingInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="when-no-consensus">Когда консенсус НЕ нужен</h2>
      <p>Консенсус (Raft/Paxos) дорог по задержке (минимум 1 RTT к кворуму на каждую запись) и ограничивает пропускную способность пропускной способностью одного лидера. Сильный Staff-инженер всегда проверяет, нельзя ли обойтись <em>без</em> глобального консенсуса:</p>
      <ul>
        <li><strong>Счётчики, лайки, корзины, совместные документы:</strong> вместо координации записи используйте <strong>CRDT</strong> или коммутативные операции (добавление дельты) — реплики сойдутся без лидера и останутся доступными при разрыве сети.</li>
        <li><strong>Независимые партиции (Multi-Raft):</strong> если консенсус всё же нужен, не гоните весь трафик через один Raft-кластер. CockroachDB, TiKV и Spanner запускают <strong>тысячи независимых Raft-групп</strong> (по одной на каждый 64 МБ диапазон ключей) — каждая группа имеет своего лидера и масштабируется горизонтально.</li>
        <li><strong>Идемпотентные задачи и уникальность на одном шарде:</strong> если данные уже шардированы по <code>user_id</code>, локальный <code>UNIQUE</code> или <code>UPDATE ... WHERE version = $v</code> на одном шарде дешевле распределённого координатора.</li>
        <li><strong>Мягкий кэш и дедупликация «на всякий случай»:</strong> для предотвращения лишнего пересчёта кэша (efficiency) обычный <code>SET NX EX</code> в Redis или локальный <code>singleflight</code> работает в 10 раз проще и быстрее, чем etcd.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: координация биллингового крона</h2>
      <p>Задача: <strong>«У вас 10 подов сервиса биллинга. Раз в час ровно один под должен вычитывать истёкшие подписки и списывать продление через внешний платёжный шлюз. Как избежать двойного списания при сбое пода или паузе сети?»</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Выбор механизма координации: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Эволюция от Redis-блокировки к fencing tokens и идемпотентному шардированию</div>
          </div>
          <span class="badge badge-violet">Кейс: распределённый биллинг-крон</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> каждый под в начале часа пытается взять блокировку в Redis <code>SET billing_lock pod_id NX EX 60</code>. Кто взял — тот бежит по базе и списывает деньги.</p>
            <p><strong>Что сломается:</strong> если обработка заняла 65 секунд (или под встал на GC-паузе / Redis переключился на асинхронную реплику без ключа), второй под возьмёт ту же блокировку и параллельно спишет деньги второй раз по тем же подпискам.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> небезопасно для денег — аренда по TTL без защиты на уровне хранилища и без идемпотентности.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> отказаться от «одного глобального лидера» в пользу очереди задач в PostgreSQL: каждый под выбирает пачку подписок через <code>SELECT ... FOR UPDATE SKIP LOCKED</code>, переводит строку в <code>PROCESSING</code> с <code>lease_until</code> и отправляет платёж с детерминированным <code>Idempotency-Key = "sub:{id}:{billing_period}"</code>.</p>
            <p><strong>Сильные стороны:</strong> нагрузка параллелится на все 10 подов, а детерминированный ключ идемпотентности гарантирует защиту от двойного списания даже при сбое воркера и повторной выдаче задачи.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> отличный Senior — понимает, что здесь вообще не нужен отдельный Raft-лидер, а деньги защищает идемпотентность.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Комбинирует три уровня защиты (Defense in Depth).</strong> Если нужен именно выделенный координатор/лидер (например, для управления внешним ресурсом без встроенной идемпотентности), использует lease в etcd/Kubernetes Lease с передачей <strong>fencing token (<code>mod_revision</code>)</strong> в таблицу состояния БД (<code>WHERE fence_token &lt; $token</code>). Для самого списания денег всё равно требует детерминированный <code>Idempotency-Key</code> на стороне платёжного шлюза, потому что даже идеальный лидер может упасть между ответом шлюза и коммитом в своей БД.</p>
            <p><strong>2. Убирает узкое горло «одного пода».</strong> Замечает, что на миллионах подписок один лидер не успеет за час. Вместо одного лидера шардирует расписание по бакетам времени и <code>subscription_id</code>, используя Temporal или двухуровневый планировщик с heartbeat-арендой и экспоненциальным backoff при сбоях карт.</p>
            <p><strong>3. Продумывает «тихий» отказ планировщика.</strong> Добавляет метрику «возраст самой старой необработанной подписки» и сверку (reconciliation), чтобы гарантировать liveness, если все воркеры залипли.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень — знает границы применимости консенсуса, использует fencing tokens там, где нужен лидер, и опирается на идемпотентность на границе с внешним миром.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 производственных сбоя систем консенсуса</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Чтение устаревших данных со старого лидера Raft (Stale Leader Read)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> старого лидера отрезало сетью от остальных 4 узлов. Те уже выбрали нового лидера и обновили данные. Если старый лидер отвечает на <code>GET</code> сразу из локальной памяти без проверки, он отдаст клиенту устаревшее значение (нарушение линейризуемости).</p>
            <p><strong>Защита:</strong> перед линейризуемым чтением лидер обязан либо провести раунд heartbeat к кворуму (<strong>ReadIndex</strong> в etcd — подтвердить, что он всё ещё лидер), либо использовать строгий <strong>Leader Lease</strong> с ограниченным дрейфом часов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Медленный диск (fsync) убивает кластер etcd</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> etcd поселили на общий сетевой диск (EBS gp2 с кончившимися IOPS-кредитами) вместе с логами приложений. <code>fsync</code> WAL начал занимать 400 мс (больше heartbeat/election timeout) — узлы постоянно теряют лидера и входят в бесконечный цикл перевыборов.</p>
            <p><strong>Защита:</strong> для etcd выделяйте локальные или выделенные низколатентные NVMe SSD (p99 <code>wal_fsync_duration &lt; 10 мс</code>) и изолируйте I/O от посторонних контейнеров.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Использование кластера из 2 или 4 узлов консенсуса</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> в кластере из 2 узлов кворум равен 2 — падение ЛЮБОГО одного узла полностью останавливает кластер (доступность в 2 раза <em>хуже</em>, чем у одного сервера!). В кластере из 4 узлов отказоустойчивость такая же, как у 3 узлов (1 отказ), но выше задержка и риск split vote 2:2.</p>
            <p><strong>Защита:</strong> всегда разворачивайте нечётное число голосующих узлов (3 или 5), разнесённых по разным зонам доступности (3 AZ).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Неверный выбор Redlock при асинхронной репликации Redis</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> взяли блокировку в Redis Master с асинхронной репликацией (Sentinel). Мастер упал за 2 мс до репликации ключа на Standby. Standby стал новым мастером и немедленно выдал ту же блокировку второму клиенту.</p>
            <p><strong>Защита:</strong> даже 5 независимых Redis в Redlock не дают fencing token и уязвимы к скачкам NTP и паузам процесса. Для критичной корректности используйте службу на базе консенсуса (etcd/ZooKeeper) + fencing token на стороне хранилища.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 задач по консенсусу и блокировкам</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: FLP, Raft, etcd/ZK и Fencing Tokens</div>
            <div class="widget-subtitle">6 вопросов уровня Staff+ с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и разберите две архитектурные задачи:</p>
      <ol>
        <li>В вашем текущем проекте есть распределённая блокировка в Redis? Классифицируйте её: она для <em>эффективности</em> или для <em>корректности</em>? Если для корректности — что случится при 20-секундной паузе GC на воркере и как добавить fencing token в целевую БД?</li>
        <li>У вас 2 дата-центра (DC1 и DC2) с RTT 4 мс. Почему невозможно построить автоматически переключаемый Raft-кластер на 2 ДЦ так, чтобы он переживал потерю любого из двух ДЦ? Какую минимальную роль должен играть третий узел-арбитр (witness)?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Diego Ongaro, John Ousterhout — «In Search of an Understandable Consensus Algorithm» (USENIX ATC, 2014)</strong> — оригинальная, удивительно читаемая статья о Raft (всего 18 страниц).</li>
        <li><strong>Martin Kleppmann — «How to do distributed locking» (2016)</strong> — знаменитый разбор уязвимостей Redlock, GC-пауз и механики fencing tokens.</li>
        <li><strong>Fischer, Lynch, Paterson — «Impossibility of Distributed Consensus with One Faulty Process» (JACM, 1985)</strong> — теорема FLP.</li>
        <li><strong>etcd Architecture &amp; Operations Guide</strong> — разбор ReadIndex, квот хранения, fsync latency и причин деградации Raft-кластеров.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive 5-Node Raft Cluster Stepper */
    const raftSvg = rootEl.querySelector('#raftSvg');
    const raftTermBadge = rootEl.querySelector('#raftTermBadge');
    const raftLogBox = rootEl.querySelector('#raftLogBox');

    function createInitialRaft() {
      return {
        term: 1,
        commitIndex: 1,
        partitioned: false, // Group A: [0, 1] (minority), Group B: [2, 3, 4] (majority)
        nodes: [
          { id: 'N1', role: 'Leader', term: 1, alive: true, log: ['T1:x=1'], committed: 1 },
          { id: 'N2', role: 'Follower', term: 1, alive: true, log: ['T1:x=1'], committed: 1 },
          { id: 'N3', role: 'Follower', term: 1, alive: true, log: ['T1:x=1'], committed: 1 },
          { id: 'N4', role: 'Follower', term: 1, alive: true, log: ['T1:x=1'], committed: 1 },
          { id: 'N5', role: 'Follower', term: 1, alive: true, log: ['T1:x=1'], committed: 1 }
        ],
        writeCounter: 2,
        lastEvent: 'Кластер стабилен (Term 1). Лидер N1 рассылает heartbeats; кворум = 3 из 5 узлов.'
      };
    }

    let raft = createInitialRaft();

    function getLeaderIdx(subset) {
      return raft.nodes.findIndex((n, i) => n.alive && n.role === 'Leader' && (!subset || subset.includes(i)));
    }

    function renderRaft() {
      if (!raftSvg || !raftTermBadge || !raftLogBox) return;
      raftTermBadge.textContent = `Term ${raft.term} · Quorum 3/5${raft.partitioned ? ' · РАЗРЫВ 2 vs 3' : ''}`;

      // Node coordinates (left minority N1,N2; right majority N3,N4,N5)
      const coords = [
        { x: 115, y: 72 },
        { x: 115, y: 196 },
        { x: 430, y: 58 },
        { x: 645, y: 128 },
        { x: 430, y: 204 }
      ];

      let linksSvg = '';
      if (raft.partitioned) {
        linksSvg += `<line x1="270" y1="14" x2="270" y2="256" stroke="var(--rose)" stroke-width="2.5" stroke-dasharray="6 5" />`;
        linksSvg += `<text x="270" y="266" text-anchor="middle" fill="var(--rose)" font-size="11" font-family="var(--font-mono)" font-weight="700">СЕТЕВОЙ РАЗРЫВ (2 vs 3)</text>`;
      }

      // Draw active replication lines from each leader to reachable alive peers
      raft.nodes.forEach((n, idx) => {
        if (!n.alive || n.role !== 'Leader') return;
        const srcGroup = idx <= 1 ? 'A' : 'B';
        raft.nodes.forEach((peer, pIdx) => {
          if (pIdx === idx || !peer.alive) return;
          const dstGroup = pIdx <= 1 ? 'A' : 'B';
          if (raft.partitioned && srcGroup !== dstGroup) return;
          linksSvg += `<line x1="${coords[idx].x}" y1="${coords[idx].y}" x2="${coords[pIdx].x}" y2="${coords[pIdx].y}" stroke="${srcGroup === 'A' && raft.partitioned ? 'var(--amber)' : 'var(--accent)'}" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.7" />`;
        });
      });

      const nodesSvg = raft.nodes
        .map((n, idx) => {
          const { x, y } = coords[idx];
          const w = 148;
          const h = 72;
          let stroke = 'var(--border-strong)';
          let fill = 'var(--surface)';
          let roleColor = 'var(--text-muted)';
          if (!n.alive) {
            stroke = 'var(--rose)';
            fill = 'var(--rose-soft)';
            roleColor = 'var(--rose)';
          } else if (n.role === 'Leader') {
            stroke = 'var(--accent)';
            fill = 'var(--accent-soft)';
            roleColor = 'var(--accent)';
          } else if (n.role === 'Candidate') {
            stroke = 'var(--amber)';
            fill = 'var(--amber-soft)';
            roleColor = 'var(--amber)';
          }

          const lastEntries = n.log.slice(-2).join(', ');
          const statusTxt = n.alive ? `${n.role} · T${n.term}` : 'CRASHED (DOWN)';
          return `
            <g>
              <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="${n.role === 'Leader' && n.alive ? 2.5 : 1.5}" />
              <text x="${x}" y="${y - 12}" text-anchor="middle" fill="var(--text)" font-size="13" font-weight="700" font-family="var(--font-sans)">${n.id} — <tspan fill="${roleColor}">${statusTxt}</tspan></text>
              <text x="${x}" y="${y + 8}" text-anchor="middle" fill="var(--text-secondary)" font-size="10.5" font-family="var(--font-mono)">Log[${n.log.length}]: ${lastEntries}</text>
              <text x="${x}" y="${y + 24}" text-anchor="middle" fill="${n.committed < n.log.length ? 'var(--amber)' : 'var(--emerald)'}" font-size="10.5" font-family="var(--font-mono)">committed: ${n.committed}/${n.log.length}</text>
            </g>
          `;
        })
        .join('');

      raftSvg.innerHTML = linksSvg + nodesSvg;
      raftLogBox.innerHTML = `<strong>Событие кластера:</strong> ${raft.lastEvent}`;
    }

    const writeBtn = rootEl.querySelector('#raftWriteBtn');
    const killBtn = rootEl.querySelector('#raftKillLeaderBtn');
    const splitBtn = rootEl.querySelector('#raftSplitVoteBtn');
    const partBtn = rootEl.querySelector('#raftPartitionBtn');
    const healBtn = rootEl.querySelector('#raftHealBtn');

    if (writeBtn) {
      writeBtn.addEventListener('click', () => {
        const entryVal = `x=${raft.writeCounter++}`;
        if (raft.partitioned) {
          // Minority leader N1 tries to write -> cannot commit (only 2/5)
          const minLeader = getLeaderIdx([0, 1]);
          const majLeader = getLeaderIdx([2, 3, 4]);
          let msgs = [];
          if (minLeader !== -1) {
            const minEntry = `T${raft.nodes[minLeader].term}:${entryVal}_min`;
            [0, 1].forEach((i) => {
              if (raft.nodes[i].alive) raft.nodes[i].log.push(minEntry);
            });
            msgs.push(`Старый лидер ${raft.nodes[minLeader].id} в меньшинстве (2/5) НЕ может набрать кворум 3 — запись «${minEntry}» остаётся uncommitted!`);
          }
          if (majLeader !== -1) {
            const majEntry = `T${raft.nodes[majLeader].term}:${entryVal}`;
            const aliveMaj = [2, 3, 4].filter((i) => raft.nodes[i].alive);
            aliveMaj.forEach((i) => raft.nodes[i].log.push(majEntry));
            if (aliveMaj.length >= 3) {
              aliveMaj.forEach((i) => (raft.nodes[i].committed = raft.nodes[i].log.length));
              msgs.push(`Новый лидер ${raft.nodes[majLeader].id} в большинстве (3/5) набрал кворум и ЗАКОММИТИЛ «${majEntry}».`);
            } else {
              msgs.push(`В правой группе осталось <3 живых узлов — кворум невозможен.`);
            }
          }
          raft.lastEvent = msgs.join(' ');
        } else {
          const lIdx = getLeaderIdx();
          if (lIdx === -1) {
            raft.lastEvent = 'Нет активного лидера — запись отклонена до завершения выборов.';
          } else {
            const aliveIdxs = raft.nodes.map((n, i) => (n.alive ? i : -1)).filter((i) => i !== -1);
            const entry = `T${raft.term}:${entryVal}`;
            aliveIdxs.forEach((i) => raft.nodes[i].log.push(entry));
            if (aliveIdxs.length >= 3) {
              aliveIdxs.forEach((i) => (raft.nodes[i].committed = raft.nodes[i].log.length));
              raft.commitIndex = raft.nodes[lIdx].committed;
              raft.lastEvent = `Лидер ${raft.nodes[lIdx].id} реплицировал «${entry}» на ${aliveIdxs.length}/5 узлов (≥ 3) и зафиксировал COMMIT.`;
            } else {
              raft.lastEvent = `Живых узлов всего ${aliveIdxs.length}/5 (< кворума 3) — запись «${entry}» НЕ может быть закоммичена (CP-защита).`;
            }
          }
        }
        renderRaft();
      });
    }

    if (killBtn) {
      killBtn.addEventListener('click', () => {
        const lIdx = raft.partitioned ? getLeaderIdx([2, 3, 4]) : getLeaderIdx();
        if (lIdx === -1) {
          raft.lastEvent = 'Активный лидер уже отсутствует. Нажмите «Восстановить / Сброс».';
          renderRaft();
          return;
        }
        const deadName = raft.nodes[lIdx].id;
        raft.nodes[lIdx].alive = false;
        raft.nodes[lIdx].role = 'Follower';

        const pool = raft.partitioned ? [2, 3, 4] : [0, 1, 2, 3, 4];
        const alivePool = pool.filter((i) => raft.nodes[i].alive);

        if (alivePool.length >= 3) {
          raft.term++;
          const newL = alivePool[0];
          alivePool.forEach((i) => {
            raft.nodes[i].term = raft.term;
            raft.nodes[i].role = i === newL ? 'Leader' : 'Follower';
          });
          raft.lastEvent = `Лидер ${deadName} упал! После election timeout узел ${raft.nodes[newL].id} поднял Term → ${raft.term}, собрал ${alivePool.length}/5 голосов (≥ 3) и стал новым лидером.`;
        } else {
          raft.lastEvent = `Лидер ${deadName} упал! В кластере осталось лишь ${alivePool.length}/5 живых узлов (< кворума 3) — выборы невозможны, кластер остановил запись ради Safety.`;
        }
        renderRaft();
      });
    }

    if (splitBtn) {
      splitBtn.addEventListener('click', () => {
        const alive = raft.nodes.map((n, i) => (n.alive ? i : -1)).filter((i) => i !== -1);
        if (alive.length < 4 || raft.partitioned) {
          raft.lastEvent = 'Для наглядного Split Vote восстановите кластер (5 узлов) и нажмите кнопку снова.';
          renderRaft();
          return;
        }
        raft.term++;
        const c1 = alive[0];
        const c2 = alive[1];
        raft.nodes.forEach((n, i) => {
          if (!n.alive) return;
          n.term = raft.term;
          n.role = i === c1 || i === c2 ? 'Candidate' : 'Follower';
        });
        const tSplit = raft.term;
        // Next term resolves via randomized timeout
        raft.term++;
        const winner = c2;
        raft.nodes.forEach((n, i) => {
          if (!n.alive) return;
          n.term = raft.term;
          n.role = i === winner ? 'Leader' : 'Follower';
        });
        raft.lastEvent = `В Term ${tSplit} узлы ${raft.nodes[c1].id} и ${raft.nodes[c2].id} одновременно стали Candidate и разделили голоса (2 против 2 — Split Vote!). Благодаря случайному election timeout узел ${raft.nodes[winner].id} проснулся первым в Term ${raft.term} и выиграл выборы.`;
        renderRaft();
      });
    }

    if (partBtn) {
      partBtn.addEventListener('click', () => {
        if (raft.partitioned) {
          // Heal partition and let higher term overwrite minority uncommitted log
          raft.partitioned = false;
          const majL = getLeaderIdx([2, 3, 4]);
          if (majL !== -1) {
            const truthLog = [...raft.nodes[majL].log];
            const truthCommit = raft.nodes[majL].committed;
            const truthTerm = raft.nodes[majL].term;
            raft.nodes.forEach((n, i) => {
              if (!n.alive) return;
              n.term = truthTerm;
              n.role = i === majL ? 'Leader' : 'Follower';
              n.log = [...truthLog];
              n.committed = truthCommit;
            });
            raft.lastEvent = `Связь восстановлена! Старый лидер N1 увидел Term ${truthTerm} > своего, мгновенно стал Follower и перезаписал свой uncommitted лог журналом от ${raft.nodes[majL].id} (Log Matching). Ни одной закоммиченной записи не потеряно.`;
          }
          renderRaft();
          return;
        }
        raft = createInitialRaft();
        raft.partitioned = true;
        // Right side [N3, N4, N5] loses heartbeat from N1 and elects N3 in Term 2
        raft.term = 2;
        [2, 3, 4].forEach((i) => {
          raft.nodes[i].term = 2;
          raft.nodes[i].role = i === 2 ? 'Leader' : 'Follower';
        });
        raft.lastEvent = 'Сетевой разрыв: слева [N1, N2] (старый лидер N1 в Term 1), справа [N3, N4, N5] выбрали нового лидера N3 в Term 2. Нажмите «+ Запись клиента», чтобы увидеть разницу кворумов, а затем снова «Разрыв сети», чтобы склеить сеть!';
        renderRaft();
      });
    }

    if (healBtn) {
      healBtn.addEventListener('click', () => {
        raft = createInitialRaft();
        renderRaft();
      });
    }
    renderRaft();

    /* 2. Fencing Tokens SVG Inspector */
    const fenceDetails = {
      f1: {
        title: '1. Клиент 1 получает аренду (Lease) и Fencing Token = 33',
        badge: 'Lock Service (etcd / ZooKeeper)',
        role: 'Служба координации на базе консенсуса выдаёт клиенту аренду на 10 секунд и строго монотонный номер <code>token = 33</code>.',
        failure: 'Если клиент НЕ передаёт токен дальше в хранилище, само по себе обладание арендой на момент старта не защитит от будущей паузы.',
        mitigation: 'Пробрасывайте fencing token во все запросы записи к целевому хранилищу (БД, объектному хранилищу, файлу).'
      },
      f2: {
        title: '2. Клиент 1 замирает на 15 секунд (GC / CPU stall / сеть)',
        badge: 'Неуправляемая пауза процесса',
        role: 'В JVM/Go срабатывает длинный Stop-The-World GC, либо нода попадает в своп, либо сеть задерживает пакет. Клиент не успевает продлить lease.',
        failure: 'Даже если клиент проверял <code>if (now &lt; lease_expiry)</code> прямо перед отправкой пакета, пауза может случиться на миллисекунду позже — в буфере сетевой карты.',
        mitigation: 'Нельзя полагаться на клиентские проверки времени; точка проверки обязана находиться внутри самого хранилища.'
      },
      f3: {
        title: '3. Служба координации выдаёт аренду Клиенту 2 (Token = 34)',
        badge: 'Строгий рост токена: 34 > 33',
        role: 'Аренда Клиента 1 истекла. etcd/ZooKeeper гарантирует через Raft/ZAB, что новый токен <code>34</code> строго больше любого ранее выданного.',
        failure: 'Алгоритмы без консенсуса (например, Redlock поверх независимых Redis) не имеют единого монотонного счётчика и не могут выдать безопасный fencing token.',
        mitigation: 'Используйте ревизию ключа в etcd (<code>mod_revision</code>), <code>zxid</code> в ZooKeeper или последовательность в реляционной БД.'
      },
      f4: {
        title: '4. Клиент 2 записывает в хранилище с Token = 34',
        badge: 'Storage: max_token = 34',
        role: 'Хранилище проверяет условие <code>fence_token &lt; 34</code>, принимает запись Клиента 2 и атомарно обновляет сохранённый <code>fence_token = 34</code>.',
        failure: 'Если целевое хранилище (например, старый S3 без conditional writes) не умеет сравнивать токен атомарно, прослойку проверки нужно поставить перед ним.',
        mitigation: 'В SQL это делается одной строкой <code>WHERE fence_token &lt; $new_token</code> (а в S3 — через <code>If-Match</code> / ETag conditional put).'
      },
      f5: {
        title: '5. Проснувшийся Клиент 1 («зомби») пытается записать с Token = 33',
        badge: '33 < 34 → ЗАПИСЬ ОТВЕРГНУТА',
        role: 'Клиент 1 выходит из паузы и отправляет свой старый запрос записи с <code>token = 33</code>.',
        failure: 'Без fencing token эта запись молча затёрла бы данные Клиента 2, разрушив целостность системы.',
        mitigation: 'Хранилище видит <code>33 &lt; 34</code> и отклоняет запись (0 rows updated / HTTP 412). Данные спасены с математической гарантией.'
      }
    };

    const fenceInspector = rootEl.querySelector('#fencingInspector');
    const fenceNodes = rootEl.querySelectorAll('#fencingWidget .svg-node');

    function renderFence(key) {
      const info = fenceDetails[key];
      if (!info || !fenceInspector) return;
      fenceNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      fenceInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-emerald">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Что пойдёт не так без токена</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерная гарантия</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    fenceNodes.forEach((node) => {
      node.addEventListener('click', () => renderFence(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderFence(node.dataset.node);
        }
      });
    });
    renderFence('f1');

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

    /* 5. Quiz (answers distributed across 0, 1, 2, 3) */
    const quizData = [
      {
        q: '1. Вы разворачиваете кластер etcd в облаке. Коллега предлагает поднять 4 узла вместо 3, «чтобы был дополнительный запас надёжности». Почему это ухудшит систему?',
        options: [
          'etcd технически не запускается на чётном числе серверов',
          'В кластере из 4 узлов кворум равен 2, что создаёт риск split-brain',
          'Кворум для 4 узлов равен 3, поэтому он по-прежнему переживает отказ только 1 узла (как и 3-узловой), но увеличивает сетевую задержку и риск разделения 2:2',
          'Четыре узла требуют в четыре раза больше RAM на хранение каждого ключа'
        ],
        answer: 2,
        explanation: 'Отказоустойчивость Raft равна ⌊(N - 1) / 2⌋: и для N=3, и для N=4 она равна 1 отказу. Чтобы пережить 2 отказа, нужно 5 узлов (кворум 3).'
      },
      {
        q: '2. Как Raft предотвращает ситуацию, когда при одновременной потере лидера несколько узлов вечно делят голоса поровну (Split Vote)?',
        options: [
          'Каждый узел выбирает случайный election timeout (например, 150–300 мс), поэтому в следующем терме один кандидат стартует раньше и успевает собрать кворум',
          'Лидером всегда назначается узел с наименьшим IP-адресом без голосования',
          'Все узлы сверяют системные часы NTP до микросекунды',
          'Клиент сам выбирает нового лидера через DNS'
        ],
        answer: 0,
        explanation: 'Рандомизированный таймаут выборов — простой и эффективный способ разорвать симметрию без внешнего арбитра (обойдя детерминированное ограничение теоремы FLP на практике).'
      },
      {
        q: '3. Почему даже идеально линейризуемая распределённая блокировка в etcd (без fencing tokens) не гарантирует защиту от перезаписи данных в целевой БД?',
        options: [
          'Потому что etcd работает поверх UDP и теряет ключи',
          'Потому что Raft допускает двух лидеров в одном терме',
          'Потому что etcd не поддерживает TTL на аренду',
          'Потому что клиент, взявший блокировку, может зависнуть на GC-паузе дольше TTL аренды, а после пробуждения отправить запоздалую запись в БД, которая не знает об истечении блокировки'
        ],
        answer: 3,
        explanation: 'Пауза процесса или задержка сети может произойти после любых локальных проверок клиента. Только проверка монотонного fencing token на стороне самого хранилища закрывает окно гонки.'
      },
      {
        q: '4. В 5-узловом кластере Raft произошёл сетевой разрыв: старый лидер N1 остался вдвоём с N2, а тройка N3–N5 выбрала нового лидера N3 в Term 2. Что произойдёт с записью клиента, пришедшей на старого лидера N1?',
        options: [
          'N1 успешно закоммитит запись локально, а после склейки сети записи N1 и N3 сольются через LWW',
          'N1 не сможет собрать кворум (2 < 3), запись останется незакоммиченной (клиент получит таймаут), а после восстановления связи N1 снизит роль до Follower и откатит незакоммиченный хвост лога',
          'Весь кластер из 5 узлов остановится до ручного вмешательства',
          'N1 принудительно отключит N3, так как у N1 меньше номер терма'
        ],
        answer: 1,
        explanation: 'Без большинства голосов (3 из 5) запись не может быть закоммичена. При восстановлении сети побеждает более высокий терм, сохраняя строгую безопасность (Safety).'
      },
      {
        q: '5. Что на практике означает теорема FLP для инженера распределённых систем?',
        options: [
          'В асинхронной сети с риском отказов нельзя одновременно гарантировать абсолютную безопасность (Safety) и детерминированное завершение за конечное время (Liveness) — реальные алгоритмы (Raft/Paxos) всегда сохраняют Safety, а Liveness опирается на таймауты и случайность',
          'Алгоритмы консенсуса в принципе не могут работать в продакшене',
          'Достаточно перейти на TCP, чтобы обойти теорему FLP',
          'Теорема FLP запрещает использовать более 3 реплик'
        ],
        answer: 0,
        explanation: 'FLP не говорит, что консенсус невозможен на практике — она объясняет, почему любой алгоритм консенсуса обязан использовать таймауты/рандомизацию и может временно «замирать» во время нестабильности сети, но никогда не нарушать Safety.'
      },
      {
        q: '6. В какой из перечисленных задач внедрение Raft/etcd-координации на каждую запись будет архитектурной ошибкой (оверинжинирингом)?',
        options: [
          'Выбор единственного лидера для контроллера кластера Kubernetes',
          'Хранение таблицы маршрутизации шардов и выдача fencing tokens',
          'Подсчёт просмотров и лайков на ленте соцсети со скоростью 300 000 событий в секунду',
          'Конфигурация членства (membership) распределённой БД'
        ],
        answer: 2,
        explanation: 'Для высокочастотных счётчиков и лайков консенсус на каждую запись упрётся в потолок одного лидера и сетевой RTT. Там нужны шардированные счётчики, батчинг или CRDT.'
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
