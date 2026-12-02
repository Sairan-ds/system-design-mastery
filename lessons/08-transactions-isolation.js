window.SD_LESSONS['08-transactions-isolation'] = {
  lead: 'Уровень изоляции Read Committed, включённый по умолчанию в PostgreSQL, Oracle и SQL Server, защищает далеко не от всего. Lost Update, Write Skew и зависший координатор 2PC регулярно порождают двойные списания и сломанные инварианты в продакшене.',
  html: `
    <section class="lesson-section">
      <h2 id="acid-reality">ACID без маркетинга: что реально гарантирует каждая буква</h2>
      <p>В 1983 году Тео Хардер и Андреас Ройтер ввели аббревиатуру ACID. За сорок лет она превратилась в рекламный штамп, хотя на практике базы данных трактуют её по-разному:</p>
      <ul>
        <li><strong>Atomicity (атомарность) — это про откат при сбое, а не про конкурентность.</strong> Если транзакция успела списать деньги с одного счёта и упала до зачисления на второй, БД обязана откатить первое действие целиком (abortability). Конкурентные потоки — это буква I, а не A.</li>
        <li><strong>Consistency (согласованность в ACID) — ответственность приложения.</strong> БД может проверять <code>FOREIGN KEY</code>, <code>UNIQUE</code> и <code>CHECK</code>, но бизнес-инвариант («дежурных врачей в смене не меньше одного» или «сумма дебета равна кредиту») гарантирует код приложения, опираясь на A, I и D. Это совсем другая буква C, чем линейризуемость в теореме CAP.</li>
        <li><strong>Isolation (изоляция) — самая коварная буква.</strong> В учебниках её описывают как «транзакции не мешают друг другу» (serializability), но в реальных БД по умолчанию стоят <em>ослабленные</em> уровни (Read Committed в PostgreSQL, Repeatable Read в MySQL), которые пропускают тонкие гонки ради высокой пропускной способности.</li>
        <li><strong>Durability (сохранность) — компромисс с диском и репликацией.</strong> После <code>COMMIT</code> запись попала в WAL и прошла <code>fsync()</code> (а в реплицируемой БД — подтверждена синхронным кворумом). Если у диска включён энергозависимый кэш без батарейки, даже <code>fsync</code> может соврать при внезапном выключении питания.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="anomalies-explorer">Аномалии конкурентного доступа на живых примерах</h2>
      <p>Стандарт ANSI SQL-92 оказался неполным: в 1995 году Беренсон и соавторы (<em>A Critique of ANSI SQL Isolation Levels</em>) показали, что он вообще упускает <strong>Lost Update</strong> и <strong>Write Skew</strong>, а популярный уровень <strong>Snapshot Isolation (MVCC)</strong> не вписывается в старую таблицу. В PostgreSQL уровень, названный <code>REPEATABLE READ</code>, на самом деле реализует Snapshot Isolation — он закрывает Read Skew, но пропускает Write Skew.</p>
      <p>Выберите любую аномалию в интерактивном обозревателе ниже, чтобы увидеть пошаговое расписание двух транзакций <code>T1</code> и <code>T2</code>, матрицу защиты по уровням изоляции и точный способ исправления в SQL.</p>

      <div class="widget-card" id="anomalyWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Обозреватель аномалий изоляции (T1 vs T2)</div>
            <div class="widget-subtitle">Кликните по аномалии — разберите расписание, матрицу защиты и фикс</div>
          </div>
          <span class="badge badge-rose">6 боевых гонок БД</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" id="anomalyTabs" role="tablist">
            <button type="button" class="tab-btn active" data-anom="dirty_read">Dirty Read</button>
            <button type="button" class="tab-btn" data-anom="dirty_write">Dirty Write</button>
            <button type="button" class="tab-btn" data-anom="read_skew">Read Skew</button>
            <button type="button" class="tab-btn" data-anom="lost_update">Lost Update</button>
            <button type="button" class="tab-btn" data-anom="write_skew">Write Skew</button>
            <button type="button" class="tab-btn" data-anom="phantom">Phantom</button>
          </div>
          <div id="anomalyDetail"></div>
        </div>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Как безопасно лечить Lost Update без SERIALIZABLE</div>
        <p>Для типовых счётчиков и балансов не обязательно переводить всю базу в <code>SERIALIZABLE</code>. Есть три быстрых приёма на уровне <code>READ COMMITTED</code>: <strong>1) атомарная операция</strong> (<code>UPDATE accounts SET balance = balance - 100 WHERE id = $1 AND balance &gt;= 100</code>); <strong>2) пессимистичная блокировка</strong> (<code>SELECT ... FOR UPDATE</code>); <strong>3) оптимистичная блокировка (CAS)</strong> через колонку версии (<code>UPDATE items SET qty = $new, version = version + 1 WHERE id = $1 AND version = $old</code>) с ретраем при <code>0 rows affected</code>.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="2pl-vs-ssi">Истинная сериализуемость: 2PL против SSI</h2>
      <p>Если в системе есть многострочные инварианты (бронирование переговорных без пересечений, снятие последнего дежурного врача, запрет уводить суммарный баланс двух счетов в минус), нужен уровень <code>SERIALIZABLE</code>. В современных БД его реализуют тремя способами:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Алгоритм</th>
              <th>Принцип работы</th>
              <th>Плюсы</th>
              <th>Минусы и цена</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Actual Serial Execution</strong> (Redis, VoltDB)</td>
              <td>Один поток выполняет транзакции строго по очереди из памяти (хранимые процедуры / Lua).</td>
              <td>Нулевые расходы на блокировки и дедлоки, предсказуемый субмиллисекундный p99.</td>
              <td>Упирается в 1 ядро CPU на партицию; данные должны жить в RAM, транзакции — без сетевых походов внутри.</td>
            </tr>
            <tr>
              <td><strong>Two-Phase Locking (2PL)</strong> (MySQL InnoDB Serializable, SQL Server)</td>
              <td>Читатели берут shared lock (блокируют писателей), писатели берут exclusive lock (блокируют всех) + predicate/gap locks до конца транзакции.</td>
              <td>Меньше откатов транзакций при высокой конкуренции за одни строки.</td>
              <td><strong>Писатели блокируют читателей и наоборот</strong>; частые дедлоки; нестабильная хвостовая задержка p99 (одна медленная транзакция замораживает десятки соседей).</td>
            </tr>
            <tr>
              <td><strong>Serializable Snapshot Isolation (SSI)</strong> (PostgreSQL 9.1+, CockroachDB)</td>
              <td>Оптимистичный алгоритм поверх MVCC: транзакции работают без взаимных блокировок чтение↔запись, а движок отслеживает конфликты (rw-antidependencies, SIREAD locks) и при обнаружении цикла откатывает одну транзакцию с кодом <code>40001</code>.</td>
              <td>Читатели не блокируют писателей; при низкой и средней конкуренции скорость почти как у Snapshot Isolation.</td>
              <td><strong>Обязательный цикл ретраев в коде приложения</strong> на ошибку сериализации <code>40001</code>; при экстремальной конкуренции за горячий ключ растёт доля откатов (abort storm).</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="distributed-tx">Распределённые транзакции: почему 2PC тормозит и как работают Outbox + Saga</h2>
      <p>Когда одна операция должна атомарно обновить два разных шарда или два независимых микросервиса (например, «Заказы» и «Склад»), локальной транзакции БД уже не хватает. В индустрии конкурируют два подхода: синхронный <strong>Two-Phase Commit (2PC)</strong> и асинхронные <strong>Transactional Outbox + Saga</strong>. Кликните по узлам схемы ниже, чтобы сравнить их внутреннюю механику и точки отказа.</p>

      <div class="widget-card" id="distTxWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">2PC (Blocking Coordinator) vs Outbox + Saga (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по компоненту, чтобы увидеть блокировки, отказы и гарантии</div>
          </div>
          <span class="badge badge-violet">Кросс-сервисная атомарность</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 250" role="img" aria-label="Сравнение Two-Phase Commit и связки Transactional Outbox + Saga">
              <defs>
                <marker id="arrow-08" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <!-- Left: 2PC -->
              <text x="190" y="24" text-anchor="middle" fill="var(--rose)" font-size="11.5" font-family="var(--font-mono)" font-weight="700">TWO-PHASE COMMIT (2PC · БЛОКИРУЮЩИЙ)</text>
              <g class="svg-node active" data-node="tpc_coord" tabindex="0">
                <rect x="120" y="38" width="140" height="58" rx="10" />
                <text class="node-label" x="190" y="64" text-anchor="middle">2PC Coordinator</text>
                <text class="node-sub" x="190" y="82" text-anchor="middle">SPOF · Commit Log</text>
              </g>
              <g class="svg-node" data-node="tpc_part" tabindex="0">
                <rect x="24" y="156" width="148" height="66" rx="10" />
                <text class="node-label" x="98" y="185" text-anchor="middle">Participant DB 1</text>
                <text class="node-sub" x="98" y="204" text-anchor="middle">In-doubt Locks!</text>
              </g>
              <g class="svg-node" data-node="tpc_part2" tabindex="0">
                <rect x="208" y="156" width="148" height="66" rx="10" />
                <text class="node-label" x="282" y="185" text-anchor="middle">Participant DB 2</text>
                <text class="node-sub" x="282" y="204" text-anchor="middle">Prepare → Commit</text>
              </g>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="158" y1="96" x2="108" y2="154" marker-end="url(#arrow-08)" />
                <line class="svg-arrow" x1="222" y1="96" x2="272" y2="154" marker-end="url(#arrow-08)" />
              </g>

              <!-- Divider -->
              <line x1="395" y1="16" x2="395" y2="236" stroke="var(--border)" stroke-dasharray="5 5" stroke-width="1.5" />

              <!-- Right: Outbox + Saga -->
              <text x="608" y="24" text-anchor="middle" fill="var(--emerald)" font-size="11.5" font-family="var(--font-mono)" font-weight="700">OUTBOX + CDC + SAGA (НЕБЛОКИРУЮЩИЙ)</text>
              <g class="svg-node" data-node="outbox_db" tabindex="0">
                <rect x="422" y="38" width="144" height="64" rx="10" />
                <text class="node-label" x="494" y="66" text-anchor="middle">Service A + Outbox</text>
                <text class="node-sub" x="494" y="85" text-anchor="middle">1 локальный ACID</text>
              </g>
              <g class="svg-node" data-node="cdc_relay" tabindex="0">
                <rect x="616" y="38" width="176" height="64" rx="10" />
                <text class="node-label" x="704" y="66" text-anchor="middle">CDC (Debezium) → Kafka</text>
                <text class="node-sub" x="704" y="85" text-anchor="middle">At-least-once relay</text>
              </g>
              <g class="svg-node" data-node="saga_orch" tabindex="0">
                <rect x="422" y="156" width="176" height="66" rx="10" />
                <text class="node-label" x="510" y="185" text-anchor="middle">Saga Orchestrator</text>
                <text class="node-sub" x="510" y="204" text-anchor="middle">Temporal / State Machine</text>
              </g>
              <g class="svg-node" data-node="saga_comp" tabindex="0">
                <rect x="642" y="156" width="150" height="66" rx="10" />
                <text class="node-label" x="717" y="185" text-anchor="middle">Compensations</text>
                <text class="node-sub" x="717" y="204" text-anchor="middle">Semantic Rollback</text>
              </g>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="566" y1="70" x2="614" y2="70" marker-end="url(#arrow-08)" />
                <path class="svg-arrow" d="M 704 102 L 704 128 L 510 128 L 510 154" marker-end="url(#arrow-08)" />
                <line class="svg-arrow" x1="598" y1="189" x2="640" y2="189" marker-end="url(#arrow-08)" stroke-dasharray="4 3" />
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="distTxInspector"></div>
        </div>
      </div>

      <h3>Saga: Оркестрация против Хореографии и потеря изоляции (ACD без I)</h3>
      <p><strong>Saga</strong> разбивает длинную бизнес-операцию (создать заказ → зарезервировать товар → списать деньги → оформить доставку) на цепочку независимых <strong>локальных транзакций</strong>. Если шаг 3 упал, запускаются обратные <strong>компенсирующие транзакции</strong> (отменить резерв, перевести заказ в <code>CANCELLED</code>).</p>
      <ul>
        <li><strong>Choreography (хореография через события):</strong> каждый сервис слушает события из Kafka и публикует своё. Проста для 2–3 шагов, но на 6+ шагах превращается в нечитаемый клубок циклических зависимостей, где невозможно понять текущий статус заказа.</li>
        <li><strong>Orchestration (оркестрация — Temporal, Camunda, собственный State Machine):</strong> один оркестратор хранит состояние саги, управляет таймаутами, ретраями и компенсациями. Легче отлаживать и развивать на сложных бизнес-процессах.</li>
        <li><strong>Главная слабость Saga — отсутствие изоляции (I):</strong> промежуточное состояние (товар зарезервирован, заказ в статусе <code>PENDING</code>) уже зафиксировано в БД и видно другим транзакциям! Чтобы защититься от аномалий, в сагах применяют <strong>семантические блокировки</strong> (статус <code>APPROVAL_PENDING</code> запрещает сторонние мутации) и выделяют <strong>Pivot Transaction</strong> (точку невозврата — например, успешное списание денег: всё до неё должно иметь компенсацию, всё после неё обязано быть ретраируемым до успеха).</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: покупка авиабилета + отеля</h2>
      <p>Задача: <strong>«Сервис путешествий продаёт пакет: перелёт + отель + оплата картой через внешний шлюз. Три разных микросервиса со своими БД. Как гарантировать, что клиент не останется с оплаченным отелем без билета на самолёт?»</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Проектирование распределённой операции: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">От наивного 2PC к устойчивой оркестрации Saga с Pivot-шагом</div>
          </div>
          <span class="badge badge-violet">Кейс: Travel Booking (3 сервиса)</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> открыть распределённую транзакцию XA / 2PC между сервисом авиабилетов, отелей и биллинга, а если оплата упадёт — сделать <code>ROLLBACK</code>.</p>
            <p><strong>Почему не сработает:</strong> внешние провайдеры (авиакомпании, Stripe/банки) не поддерживают XA/2PC. А держать блокировки строк в БД открытыми на 5–15 секунд, пока пользователь вводит 3D-Secure, положит всю базу по таймауту блокировок.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> 2PC неприменим поверх сторонних HTTP API и длительных шагов с участием человека.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> оркестрируемая Saga. Шаги: 1) создать заказ <code>PENDING</code>; 2) временная бронь авиабилета (hold на 15 мин); 3) временная бронь отеля (hold на 15 мин); 4) холд/списание денег; 5) подтверждение обеих броней. Если шаг 3 или 4 падает — оркестратор вызывает компенсирующие API отмены броней.</p>
            <p><strong>Сильные стороны:</strong> нет долгих блокировок БД, шаги разделены на локальные транзакции, продуманы компенсации.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Осталось закрыть крайние случаи: падение между локальной БД и очередью, идемпотентность компенсаций и сбой шага 5 после списания.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Правильный порядок шагов и точка невозврата (Pivot Transaction).</strong> Списание денег (или двухстадийный <code>auth → capture</code>) ставит <em>после</em> подтверждённых холдов авиабилета и отеля: отменить бесплатный hold дешевле и надёжнее, чем возвращать уже списанные деньги на карту (refund идёт 3–5 дней и стоит комиссию). Capture денег становится Pivot-шагом.</p>
            <p><strong>2. Идемпотентность и «компенсация раньше прямого шага».</strong> В распределённой сети отмена может прилететь раньше задержавшегося запроса брони (out-of-order). Каждый сервис хранит <code>saga_id</code> и реализует защитное состояние <code>CANCELLED</code>, чтобы опоздавший запрос брони был отклонён, а не создал «бронь-призрак».</p>
            <p><strong>3. Outbox + Temporal + автоматическая сверка.</strong> Переходы состояний пишутся через Transactional Outbox (без dual write). Если после <code>capture</code> упало финальное подтверждение авиакомпании (ретраи исчерпаны), сага не молчит — переводит кейс в очередь автоматического возврата (refund) + алерт в ops-консоль (dead-letter / manual intervention) с ночной сверкой с партнёрами.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень — учитывает бизнес-стоимость компенсаций, порядок сетевых пакетов (backward recovery race) и операционную сверку.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 частые ошибки с транзакциями и изоляцией</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Верить, что REPEATABLE READ в PostgreSQL защищает от Write Skew</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> два врача одновременно проверяют <code>SELECT count(*) FROM doctors WHERE on_call = true</code> (видят 2) и каждый обновляет <em>свою</em> строку на <code>false</code>. В PostgreSQL <code>REPEATABLE READ</code> (Snapshot Isolation) обе транзакции успешно коммитятся, потому что изменяют разные строки — в больнице остаётся 0 дежурных врачей.</p>
            <p><strong>Защита:</strong> используйте <code>SERIALIZABLE</code> (с ретраем на код <code>40001</code>) либо явную блокировку всех строк, участвующих в инварианте (<code>SELECT ... FOR UPDATE</code>), либо материализованную строку-блокировку смены.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Включить SERIALIZABLE (SSI) и забыть про ретраи ошибки 40001</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> переключили уровень изоляции в <code>SERIALIZABLE</code>, а в коде приложения не обрабатывают <code>SQLSTATE 40001 (serialization_failure)</code> — пользователи массово получают HTTP 500 при малейшей конкуренции.</p>
            <p><strong>Защита:</strong> SSI по определению требует клиентского ретрая транзакции (с коротким backoff + jitter) и строгой чистоты внутри транзакции (никаких внешних HTTP-вызовов до <code>COMMIT</code>).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Держать транзакцию БД открытой во время внешнего HTTP-запроса</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> <code>BEGIN; SELECT ... FOR UPDATE; http.Post("https://bank.api/pay"); UPDATE ...; COMMIT;</code>.</p>
            <p><strong>Сбой:</strong> внешний банк тормозит 10 секунд — всё это время занято соединение из пула БД, висит row lock, не работает autovacuum, и за пару секунд ложится весь сервис. Всегда закрывайте короткую транзакцию БД <em>до</em> похода по сети (статус <code>PROCESSING</code>) и открывайте вторую после ответа.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Неучтённый рост таблицы Outbox без очистки</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> добавили таблицу <code>outbox_events</code>, Debezium читает её из WAL, но строки никто не удаляет (или удаляют по одной <code>DELETE</code>, создавая тяжёлый MVCC bloat).</p>
            <p><strong>Защита:</strong> партиционируйте таблицу Outbox по часам/дням и сбрасывайте старые партиции мгновенным <code>DROP TABLE</code> (или, если используется CDC по WAL, удаляйте строку в той же транзакции после INSERT — WAL всё равно запишет событие вставки для Debezium, а таблица останется пустой).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по транзакциям</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: уровни изоляции, SSI, 2PC, Outbox и Saga</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и разберите две практические задачи:</p>
      <ol>
        <li>В вашем проекте найдите место с паттерном read-modify-write (прочитали баланс/лимит → проверили в коде → записали новое значение). Может ли там случиться Lost Update или Write Skew под текущим уровнем изоляции? Какой минимальный SQL-фикс это закроет?</li>
        <li>Опишите таблицу <code>outbox_events</code> и последовательность шагов Saga для вывода средств пользователя на внешнюю карту (с выделением Pivot Transaction и компенсирующих шагов).</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Hal Berenson et al. — «A Critique of ANSI SQL Isolation Levels» (SIGMOD, 1995)</strong> — классическая статья, показавшая дыры стандарта SQL-92 и описавшая Snapshot Isolation и Write Skew.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications» (главы 7 и 9)</strong> — подробный разбор всех аномалий, 2PL, SSI, 2PC и распределённых транзакций.</li>
        <li><strong>Hector Garcia-Molina &amp; Kenneth Salem — «Sagas» (SIGMOD, 1987)</strong> — оригинальная статья про длинные транзакции и компенсирующие действия.</li>
        <li><strong>Chris Richardson — «Microservices Patterns» (Transactional Outbox &amp; Saga)</strong> — практические схемы оркестрации и борьбы с отсутствием изоляции в сагах.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Isolation Anomaly Explorer */
    const anomalies = {
      dirty_read: {
        title: 'Dirty Read (Грязное чтение)',
        summary: 'Транзакция T2 читает незафиксированные данные транзакции T1, которая затем делает ROLLBACK.',
        steps: [
          'T1: BEGIN; UPDATE accounts SET balance = 500 WHERE id = 1; (было 1000)',
          'T2: SELECT balance FROM accounts WHERE id = 1; → видит 500 (незакоммиченное!)',
          'T1: ROLLBACK; (баланс остался 1000, но T2 уже приняла решение на основе 500)'
        ],
        matrix: { rc: true, si: true, pl2: true, ssi: true },
        fix: 'Закрывается уже на уровне READ COMMITTED (стандарт в PostgreSQL, MySQL, Oracle): читатели видят только зафиксированные версии.'
      },
      dirty_write: {
        title: 'Dirty Write (Грязная запись)',
        summary: 'Две транзакции перезаписывают незакоммиченные изменения друг друга в нескольких объектах, оставляя базу в смешанном сломанном состоянии.',
        steps: [
          'T1: UPDATE listings SET buyer = "Алиса" WHERE id = 1;',
          'T2: UPDATE listings SET buyer = "Боб" WHERE id = 1; (перезаписала незакоммиченное T1)',
          'T2: UPDATE invoices SET recipient = "Боб" WHERE id = 1; COMMIT;',
          'T1: UPDATE invoices SET recipient = "Алиса" WHERE id = 1; COMMIT; → машина у Боба, счёт у Алисы!'
        ],
        matrix: { rc: true, si: true, pl2: true, ssi: true },
        fix: 'Все реальные уровни (начиная с READ COMMITTED) держат строчную блокировку записи (row-level write lock) до COMMIT/ROLLBACK.'
      },
      read_skew: {
        title: 'Read Skew (Неповторяемое / несогласованное чтение)',
        summary: 'Алиса смотрит сумму на двух счетах (по $500 на каждом) ровно в момент перевода $100 со счёта 1 на счёт 2 и видит $900 в сумме вместо $1000.',
        steps: [
          'T1 (Алиса): SELECT balance FROM acc WHERE id = 1; → 500',
          'T2 (Перевод): UPDATE acc SET balance = 400 WHERE id = 1; UPDATE acc SET balance = 600 WHERE id = 2; COMMIT;',
          'T1 (Алиса): SELECT balance FROM acc WHERE id = 2; → 600 (или наоборот: 500 + 400 = 900!)'
        ],
        matrix: { rc: false, si: true, pl2: true, ssi: true },
        fix: 'Закрывается Snapshot Isolation (REPEATABLE READ в PostgreSQL / MySQL): вся транзакция читает из единого согласованного снимка MVCC.'
      },
      lost_update: {
        title: 'Lost Update (Потерянное обновление)',
        summary: 'Две транзакции одновременно читают счётчик (10), прибавляют по 1 в коде приложения и пишут 11 — одно из двух обновлений тихо пропадает.',
        steps: [
          'T1: SELECT qty FROM stock WHERE id = 7; → 10',
          'T2: SELECT qty FROM stock WHERE id = 7; → 10',
          'T1: UPDATE stock SET qty = 9 WHERE id = 7; COMMIT;',
          'T2: UPDATE stock SET qty = 9 WHERE id = 7; COMMIT; → продали 2 товара, списали 1!'
        ],
        matrix: { rc: false, si: true, pl2: true, ssi: true },
        noteSI: 'Внимание: PostgreSQL REPEATABLE READ (SI) ловит Lost Update и кидает ошибку, а MySQL InnoDB REPEATABLE READ при обычном SELECT + UPDATE ПРОПУСКАЕТ Lost Update!',
        fix: 'Атомарный UPDATE (qty = qty - 1), SELECT ... FOR UPDATE или оптимистичная блокировка (WHERE version = $old).'
      },
      write_skew: {
        title: 'Write Skew (Перекос записи)',
        summary: 'Обобщение Lost Update на РАЗНЫЕ строки: две транзакции читают одно условие (2 дежурных врача), и каждая меняет СВОЮ строку — инвариант «минимум 1 врач» нарушен.',
        steps: [
          'Инвариант: минимум 1 врач должен оставаться on_call = true (сейчас Алиса и Боб)',
          'T1 (Алиса): SELECT count(*) FROM doctors WHERE on_call = true; → 2',
          'T2 (Боб):   SELECT count(*) FROM doctors WHERE on_call = true; → 2',
          'T1: UPDATE doctors SET on_call = false WHERE name = "Алиса"; COMMIT;',
          'T2: UPDATE doctors SET on_call = false WHERE name = "Боб"; COMMIT; → 0 врачей на смене!'
        ],
        matrix: { rc: false, si: false, pl2: true, ssi: true },
        fix: 'Snapshot Isolation НЕ защищает (изменяются разные строки!). Нужен SERIALIZABLE (SSI с ретраем 40001) или SELECT ... FOR UPDATE на все проверяемые строки.'
      },
      phantom: {
        title: 'Phantom (Фантомное чтение / запись при вставке)',
        summary: 'T1 проверяет отсутствие брони переговорной на 14:00 (0 строк — блокировать нечего!), а T2 одновременно вставляет новую строку брони на то же время.',
        steps: [
          'T1: SELECT * FROM bookings WHERE room = 5 AND slot = "14:00"; → 0 строк',
          'T2: SELECT * FROM bookings WHERE room = 5 AND slot = "14:00"; → 0 строк',
          'T1: INSERT INTO bookings (room, slot, user) VALUES (5, "14:00", "Алиса"); COMMIT;',
          'T2: INSERT INTO bookings (room, slot, user) VALUES (5, "14:00", "Боб"); COMMIT; → двойная бронь!'
        ],
        matrix: { rc: false, si: false, pl2: true, ssi: true },
        fix: 'Обычный SELECT FOR UPDATE не может заблокировать несуществующие строки. Лечится UNIQUE / EXCLUDE USING gist ограничением, материализацией слотов заранее или SERIALIZABLE.'
      }
    };

    const anomDetail = rootEl.querySelector('#anomalyDetail');
    const anomBtns = rootEl.querySelectorAll('#anomalyTabs .tab-btn');

    function badgeStatus(blocked) {
      return blocked
        ? '<span class="badge badge-emerald">Защищает</span>'
        : '<span class="badge badge-rose">Пропускает!</span>';
    }

    function renderAnomaly(key) {
      const a = anomalies[key];
      if (!a || !anomDetail) return;
      anomBtns.forEach((b) => b.classList.toggle('active', b.dataset.anom === key));
      anomDetail.innerHTML = `
        <h4 style="margin: 4px 0 8px; font-size: 17px;">${a.title}</h4>
        <p style="margin: 0 0 12px; color: var(--text-secondary); font-size: 14.5px;">${a.summary}</p>
        <pre style="margin: 12px 0;"><code>${a.steps.join('\n')}</code></pre>
        <div class="table-wrap" style="margin: 14px 0;">
          <table>
            <thead>
              <tr>
                <th>Read Committed</th>
                <th>Snapshot Isolation (PG Rep. Read)</th>
                <th>2PL (Serializable)</th>
                <th>SSI (PG Serializable)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${badgeStatus(a.matrix.rc)}</td>
                <td>${badgeStatus(a.matrix.si)}</td>
                <td>${badgeStatus(a.matrix.pl2)}</td>
                <td>${badgeStatus(a.matrix.ssi)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        ${a.noteSI ? `<p style="font-size: 13.5px; color: var(--amber); margin: 0 0 10px;"><strong>Нюанс движков:</strong> ${a.noteSI}</p>` : ''}
        <div class="level-verdict" style="margin-top: 8px;"><strong>Как чинить в продакшене:</strong> ${a.fix}</div>
      `;
    }

    anomBtns.forEach((btn) => {
      btn.addEventListener('click', () => renderAnomaly(btn.dataset.anom));
    });
    renderAnomaly('dirty_read');

    /* 2. 2PC vs Outbox + Saga Interactive SVG Inspector */
    const distDetails = {
      tpc_coord: {
        title: 'Координатор 2PC (Two-Phase Commit)',
        badge: 'Фаза 1: Prepare · Фаза 2: Commit/Abort',
        role: 'Спрашивает всех участников: «готовы ли вы закоммитить?». Если все ответили YES, координатор пишет решение в свой диск-лог (точка невозврата) и рассылает COMMIT.',
        failure: '<strong>Проблема блокировки:</strong> если координатор упадёт ПОСЛЕ того, как участники ответили YES на Prepare, но ДО рассылки COMMIT, участники попадают в состояние <em>in-doubt</em>: они не имеют права ни откатить, ни закоммитить и держат блокировки строк бесконечно, пока координатор не поднимется.',
        mitigation: 'В распределённых SQL БД (Spanner, CockroachDB) координатор реплицирован через Raft/Paxos (нет SPOF). Между микросервисами 2PC почти никогда не используют.'
      },
      tpc_part: {
        title: 'Участник 2PC — состояние In-Doubt и блокировки',
        badge: 'Долгие row-locks по сети',
        role: 'На фазе Prepare участник обязан записать данные в WAL, пройти fsync и пообещать, что сможет закоммитить без ошибок даже после перезагрузки.',
        failure: 'Любая сетевая задержка или падение одного участника умножает latency на всю транзакцию (availability падает как произведение доступностей всех участников).',
        mitigation: 'Для микросервисов с независимыми командами и внешними API заменяйте 2PC на асинхронную модель Outbox + Saga.'
      },
      tpc_part2: {
        title: 'Участник 2PC — гетерогенные системы',
        badge: 'XA-протокол и ограничения',
        role: 'Все участники 2PC обязаны поддерживать протокол Prepare/Commit (например, XA).',
        failure: 'Внешние REST API (Stripe, банки, авиакомпании), Redis, Elasticsearch и брокеры сообщений не поддерживают полноценный XA — 2PC физически невозможен.',
        mitigation: 'Используйте локальные транзакции + Outbox + идемпотентные ретраи и компенсации.'
      },
      outbox_db: {
        title: 'Transactional Outbox (Атомарная запись в БД)',
        badge: 'Устраняет проблему Dual Write',
        role: 'Сервис A в ОДНОЙ локальной ACID-транзакции обновляет свою бизнес-таблицу (<code>orders</code>) и вставляет запись события в таблицу <code>outbox_events</code>.',
        failure: 'Без Outbox связка <code>db.Commit(); kafka.Send();</code> неизбежно теряет события при падении процесса между двумя вызовами.',
        mitigation: 'Таблица Outbox даёт 100% атомарность публикации события без распределённых транзакций.'
      },
      cdc_relay: {
        title: 'CDC Relay (Debezium / Polling) → Kafka',
        badge: 'At-least-once доставка в шину',
        role: 'Коннектор Debezium читает логический WAL (PostgreSQL) или binlog (MySQL) и публикует строки из <code>outbox_events</code> в Kafka с минимальной задержкой (десятки миллисекунд).',
        failure: 'При рестарте релея одно и то же событие может уйти в Kafka дважды (at-least-once).',
        mitigation: 'Потребители обязаны быть идемпотентными (дедупликация по <code>event_id</code> в целевой БД).'
      },
      saga_orch: {
        title: 'Saga Orchestrator (Temporal / State Machine)',
        badge: 'Централизованный контроль шагов',
        role: 'Хранит персистентное состояние процесса, последовательно вызывает локальные транзакции сервисов, управляет таймаутами и при сбое запускает цепочку компенсаций в обратном порядке.',
        failure: 'Отсутствие изоляции между шагами: сторонний запрос может увидеть заказ в промежуточном состоянии до завершения всей саги.',
        mitigation: 'Семантические блокировки (промежуточные статусы <code>PENDING</code>), идемпотентность каждого шага и явный Pivot-шаг.'
      },
      saga_comp: {
        title: 'Компенсирующие транзакции (Semantic Rollback)',
        badge: 'Компенсация ≠ SQL ROLLBACK',
        role: 'Отменяют эффект уже закоммиченных локальных шагов (снимают резерв на складе, делают refund платежа, отменяют бронь).',
        failure: 'Компенсирующий шаг тоже может упасть по сети — его нельзя просто «отменить», его нужно ретраить до успеха (или отправлять в очередь ручного разбора).',
        mitigation: 'Делайте все компенсации идемпотентными, ставьте дорогие необратимые шаги (capture денег) после дешёвых обратимых (hold) и включайте сверку (reconciliation).'
      }
    };

    const distInspector = rootEl.querySelector('#distTxInspector');
    const distNodes = rootEl.querySelectorAll('#distTxWidget .svg-node');

    function renderDist(key) {
      const info = distDetails[key];
      if (!info || !distInspector) return;
      distNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      distInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-violet">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Точка риска</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Решение уровня Staff</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    distNodes.forEach((node) => {
      node.addEventListener('click', () => renderDist(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderDist(node.dataset.node);
        }
      });
    });
    renderDist('tpc_coord');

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
        q: '1. Два пользователя одновременно пытаются списать по $80 с общего счёта, где лежит $100 (уровень Read Committed). Код делает SELECT balance, проверяет >= 80 в приложении, затем UPDATE balance = balance - 80. Что произойдёт?',
        options: [
          'Read Committed заблокирует второе чтение до завершения первого',
          'БД автоматически откатит вторую транзакцию с кодом 40001',
          'Оба потока прочитают 100, пройдут проверку и спишут по 80 — баланс уйдёт в -60 (Lost Update / Write Skew на read-modify-write)',
          'Проблема невозможна, если в таблице есть Primary Key'
        ],
        answer: 2,
        explanation: 'Read Committed не блокирует SELECT и не мешает двум потокам прочитать одно и то же значение. Лечится условием в самом UPDATE (WHERE balance >= 80), CHECK (balance >= 0) или SELECT ... FOR UPDATE.'
      },
      {
        q: '2. Чем аномалия Write Skew принципиально отличается от Lost Update?',
        options: [
          'В Lost Update две транзакции обновляют одну и ту же строку, а в Write Skew — читают общее множество/условие и обновляют РАЗНЫЕ строки, поэтому Snapshot Isolation его пропускает',
          'Write Skew возникает только в NoSQL',
          'Write Skew происходит только при ROLLBACK',
          'Ничем, это синонимы'
        ],
        answer: 0,
        explanation: 'В Snapshot Isolation правило First-Committer-Wins ловит конфликт только при записи в одну и ту же строку. При записи в разные строки обе транзакции коммитятся и ломают многострочный инвариант.'
      },
      {
        q: '3. В чём главное преимущество SSI (Serializable Snapshot Isolation в PostgreSQL) перед классическим 2PL?',
        options: [
          'SSI никогда не откатывает транзакции',
          'SSI работает без MVCC',
          'SSI автоматически синхронизирует транзакции между независимыми микросервисами',
          'В SSI читатели не блокируют писателей и писатели не блокируют читателей; конфликты обнаруживаются оптимистично с откатом (40001) только при реальном цикле зависимостей'
        ],
        answer: 3,
        explanation: '2PL держит shared/exclusive блокировки на чтение и запись, резко снижая конкурентность и создавая дедлоки. SSI сохраняет неблокирующую скорость MVCC ценой необходимости ретраить код 40001.'
      },
      {
        q: '4. Почему классический Two-Phase Commit (2PC) называют блокирующим протоколом?',
        options: [
          'Потому что он работает только поверх TCP',
          'Если координатор падает после того, как участники ответили YES на фазе Prepare, участники не могут ни откатить, ни закоммитить транзакцию и держат блокировки до восстановления координатора',
          'Потому что он запрещает больше двух участников',
          'Потому что 2PC отключает WAL на дисках'
        ],
        answer: 1,
        explanation: 'Участник, ответивший YES на Prepare, дал твёрдое обещание выполнить любое решение координатора. Без ответа координатора узел застревает в состоянии in-doubt.'
      },
      {
        q: '5. Какую конкретную проблему решает паттерн Transactional Outbox + CDC (Debezium)?',
        options: [
          'Ускоряет аналитические GROUP BY запросы',
          'Обеспечивает строгую изоляцию SERIALIZABLE между микросервисами',
          'Обеспечивает атомарность записи в БД и отправки события в брокер сообщений (устраняет проблему dual write) без 2PC',
          'Убирает необходимость в идемпотентности консьюмера'
        ],
        answer: 2,
        explanation: 'Outbox гарантирует, что событие попадёт в Kafka тогда и только тогда, когда закоммитилась локальная транзакция БД. Консьюмер всё равно должен быть идемпотентным из-за at-least-once доставки.'
      },
      {
        q: '6. В чём главное отличие Saga от классической ACID-транзакции?',
        options: [
          'В Saga нет изоляции (I): промежуточные локальные коммиты видны другим транзакциям до окончания всей саги, а откат делается компенсирующими действиями',
          'В Saga нет атомарности откатов',
          'Saga работает только внутри одного экземпляра PostgreSQL',
          'Saga не допускает асинхронного обмена сообщениями'
        ],
        answer: 0,
        explanation: 'Saga даёт ACD (атомарность через компенсации), но теряет I (изоляцию). Поэтому в дизайне саги обязательно продумывают промежуточные статусы (semantic locks) и порядок шагов вокруг Pivot Transaction.'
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
