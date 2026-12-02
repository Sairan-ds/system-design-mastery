window.SD_LESSONS['38-design-payment-system'] = {
  lead: 'В платёжной системе главная проблема — не миллионы запросов в секунду, а нулевая терпимость к двойному списанию и потере центов. Надёжность строится на четырёх опорах: ключах идемпотентности, неизменяемом журнале двойной записи (Double-Entry Ledger), конечной машине состояний и автоматической сверке с банком.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, финансовые инварианты и масштаб</h2>
      <p>Платёжная платформа маркетплейса (вроде Airbnb, Uber или Amazon) состоит из двух контуров: <strong>Pay-in</strong> (приём оплаты от покупателя через внешний платёжный шлюз — PSP: Stripe, Adyen, Braintree) и <strong>Pay-out</strong> (выплата денег продавцам с удержанием комиссии платформы). Внутри между ними живёт бухгалтерское ядро — <strong>Ledger</strong>.</p>

      <h3>Функциональные требования и жёсткие инварианты</h3>
      <ul>
        <li><strong>Приём платежа (Pay-in) и выплаты (Pay-out):</strong> списание с карты покупателя, разделение суммы на долю продавца и комиссию площадки, частичные/полные возвраты (refunds) и диспуты (chargebacks).</li>
        <li><strong>Exactly-once эффект (через идемпотентность):</strong> повторная отправка того же запроса при обрыве Wi-Fi или таймауте никогда не списывает деньги дважды.</li>
        <li><strong>Неизменяемый аудит (Double-Entry Ledger):</strong> деньги не «создаются» и не «исчезают» — каждая операция состоит из сбалансированных проводок, где <code>Σ Debit == Σ Credit</code>.</li>
        <li><strong>Автоматическая сверка (Reconciliation):</strong> ежедневная (и near-real-time) проверка соответствия нашего Ledger банковским расчётным файлам (settlement files) от PSP.</li>
        <li><strong>Безопасность (PCI DSS):</strong> номера карт (PAN) и CVV никогда не попадают на наши прикладные серверы и в обычные логи — только через токенизацию (Vault / Hosted Fields PSP).</li>
        <li><strong>Non-goals:</strong> собственная карточная процессинговая сеть уровня Visa/Mastercard и скоринговый ML-антифрод (рассматривается как внешний синхронный чек с таймаутом).</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Масштаб крупного маркетплейса: <strong>1 000 000 платежей в сутки</strong> (средний чек $100, оборот $36B/год).</p>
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
              <td>Средний и пиковый TPS</td>
              <td class="mono">1M / 86 400 ≈ 12 TPS средн. · пик (Black Friday ×50) ≈ 600 TPS</td>
              <td>600 write TPS спокойно выдерживает один кластер PostgreSQL (с синхронной standby-репликой и строгим ACID)! Гнаться за NoSQL вроде Cassandra здесь — критическая ошибка.</td>
            </tr>
            <tr>
              <td>Строки Ledger в сутки</td>
              <td class="mono">1 платёж = 4–6 строк проводок → ~5M строк/день (~1.8B строк/год)</td>
              <td>За 7 лет хранения (требование регуляторов) наберётся ~12B строк (~2–3 ТБ). Партиционирование таблицы по месяцам (<code>created_at</code>) держит горячий индекс в RAM.</td>
            </tr>
            <tr>
              <td>Точность чисел</td>
              <td class="mono">Строго целые числа (BIGINT minor units: центы) + код валюты ISO 4217</td>
              <td>Никакого <code>FLOAT / DOUBLE</code>: двоичное округление <code>0.1 + 0.2 = 0.30000000000000004</code> гарантированно сломает сверку и аудит.</td>
            </tr>
            <tr>
              <td>Время ответа PSP</td>
              <td class="mono">Внешний банк / 3-D Secure: 300 мс – 15 секунд</td>
              <td>Нельзя держать открытые транзакции БД во время сетевого вызова PSP. Переходы статуса делаются отдельными короткими коммитами до и после вызова PSP.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Почему в платежах выбирают строгий SQL, а не Eventual Consistency NoSQL</div>
        <p>При 12–600 TPS нет ни одной причины отказываться от ACID-транзакций (PostgreSQL, CockroachDB, Spanner). В бухгалтерском ядре (Ledger) запись пары дебет/кредит, проверка ключа идемпотентности и публикация события в Transactional Outbox обязаны происходить <strong>в одной атомарной транзакции</strong>. Экономить 2 мс ценой расхождения балансов на миллионы долларов — недопустимый компромисс.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Схема Double-Entry Ledger, Idempotency и контракты API</h2>
      <p>В наивной системе баланс пользователя хранят колонкой <code>UPDATE wallets SET balance = balance - 100</code>. Когда через месяц бухгалтерия спросит «почему не сходятся $14 320?», по одной мутируемой колонке невозможно восстановить историю. В <strong>Double-Entry Bookkeeping</strong> (бухгалтерии двойной записи, изобретённой 500 лет назад и лежащей в основе Stripe, Uber и Airbnb) записи <strong>неизменяемы (append-only)</strong>: если нужно отменить платёж, вы не делаете <code>DELETE</code> или <code>UPDATE</code> — вы дописываете новую обратную проводку (reversal/refund).</p>

      <pre><code>// 1. Счета (Accounts) — у каждого участника и у клиринга свой счёт
ledger_accounts {
  account_id:    uuid PRIMARY KEY,
  owner_type:    enum('BUYER', 'MERCHANT', 'PLATFORM_FEE', 'PSP_CLEARING', 'ESCROW'),
  currency:      char(3) NOT NULL,           // 'USD', 'EUR' — смешивать валюты на одном счёте запрещено!
  cached_balance: bigint NOT NULL DEFAULT 0, // обновляется триггером/в той же транзакции для быстрых чтений
  version:       bigint NOT NULL DEFAULT 0
}

// 2. Журнал операций (Journal Entry) — группирует проводки одной бизнес-операции
journal_entries {
  entry_id:      uuid PRIMARY KEY,
  idempotency_key: varchar(128) UNIQUE NOT NULL,
  reference_id:  uuid NOT NULL,              // payment_order_id / refund_id
  description:   text,
  created_at:    timestamptz NOT NULL DEFAULT NOW()
}

// 3. Строки проводок (Ledger Lines — строго APPEND-ONLY, без UPDATE/DELETE!)
ledger_lines {
  line_id:       bigserial PRIMARY KEY,
  entry_id:      uuid NOT NULL REFERENCES journal_entries(entry_id),
  account_id:    uuid NOT NULL REFERENCES ledger_accounts(account_id),
  direction:     enum('DEBIT', 'CREDIT') NOT NULL,
  amount_minor:  bigint NOT NULL CHECK (amount_minor > 0), // центы > 0!
  created_at:    timestamptz NOT NULL DEFAULT NOW()
}
// Инвариант каждой транзакции: SUM(amount_minor WHERE DEBIT) == SUM(amount_minor WHERE CREDIT)

// 4. Заказ на оплату и машина состояний
payment_orders {
  payment_order_id: uuid PRIMARY KEY,
  checkout_id:      uuid NOT NULL,
  idempotency_key:  varchar(128) UNIQUE NOT NULL,
  request_hash:     char(64) NOT NULL,       // защита от повторного ключа с ДРУГОЙ суммой!
  amount_minor:     bigint NOT NULL,
  currency:         char(3) NOT NULL,
  status:           enum('CREATED','EXECUTING','SUCCEEDED','FAILED','REFUNDED'),
  psp_payment_id:   varchar(128),
  updated_at:       timestamptz NOT NULL
}

// 5. Платёжный API (с обязательным Idempotency-Key и токеном карты)
POST /v1/payments
Headers: { Idempotency-Key: "pay-order-7741-try1" }
Body:    { "checkout_id": "chk-99", "amount_minor": 10000, "currency": "USD", "card_token": "tok_visa_4242" }</code></pre>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура платёжной системы</h2>
      <p>Обратите внимание на жёсткую изоляцию зоны <strong>PCI Vault / Tokenization</strong> (карточные реквизиты никогда не касаются Payment Service) и разделение оперативного исполнения (Payment Executor) с бухгалтерским ядром (Ledger) и независимым контуром сверки (Reconciliation).</p>

      <div class="widget-card" id="payArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сквозная архитектура Payment System &amp; Ledger</div>
            <div class="widget-subtitle">Кликните по узлу, чтобы разобрать задержки, финансовые риски и защиту</div>
          </div>
          <span class="badge badge-accent">PCI Isolation + Double-Entry</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 315" role="img" aria-label="Архитектура платёжной системы">
              <defs>
                <marker id="arrowhead-38" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Client -> PCI Vault (card data) -->
                <path class="svg-arrow" d="M 62 100 L 62 190" marker-end="url(#arrowhead-38)" stroke-dasharray="4 4" />
                <!-- Client -> Pay Service -> Executor -> PSP -->
                <line class="svg-arrow" x1="112" y1="66" x2="162" y2="66" marker-end="url(#arrowhead-38)" />
                <line class="svg-arrow" x1="306" y1="66" x2="356" y2="66" marker-end="url(#arrowhead-38)" />
                <line class="svg-arrow" x1="494" y1="66" x2="546" y2="66" marker-end="url(#arrowhead-38)" />
                <!-- PSP -> Webhook Receiver -> Pay Service -->
                <line class="svg-arrow" x1="678" y1="66" x2="718" y2="66" marker-end="url(#arrowhead-38)" />
                <path class="svg-arrow" d="M 768 100 L 768 148 L 234 148 L 234 102" marker-end="url(#arrowhead-38)" stroke-dasharray="4 4" />
                <!-- Pay Service -> Ledger DB -->
                <path class="svg-arrow" d="M 234 100 L 234 190" marker-end="url(#arrowhead-38)" />
                <!-- Ledger -> Outbox / Wallet & Payout -->
                <line class="svg-arrow" x1="306" y1="224" x2="356" y2="224" marker-end="url(#arrowhead-38)" />
                <!-- PSP Settlement -> Reconciliation <- Ledger -->
                <path class="svg-arrow" d="M 612 100 L 612 190" marker-end="url(#arrowhead-38)" stroke-dasharray="5 4" />
                <path class="svg-arrow" d="M 494 224 L 546 224" marker-end="url(#arrowhead-38)" stroke-dasharray="5 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="10" y="32" width="102" height="68" rx="10" />
                <text class="node-label" x="61" y="60" text-anchor="middle">Checkout UI</text>
                <text class="node-sub" x="61" y="79" text-anchor="middle">Idemp-Key + Tok</text>
              </g>

              <g class="svg-node" data-node="pci" tabindex="0">
                <rect x="10" y="192" width="102" height="68" rx="10" />
                <text class="node-label" x="61" y="220" text-anchor="middle">PCI Vault</text>
                <text class="node-sub" x="61" y="239" text-anchor="middle">Hosted Fields</text>
              </g>

              <g class="svg-node" data-node="payservice" tabindex="0">
                <rect x="164" y="32" width="142" height="68" rx="10" />
                <text class="node-label" x="235" y="60" text-anchor="middle">Payment Service</text>
                <text class="node-sub" x="235" y="79" text-anchor="middle">State Machine</text>
              </g>

              <g class="svg-node" data-node="executor" tabindex="0">
                <rect x="358" y="32" width="136" height="68" rx="10" />
                <text class="node-label" x="426" y="60" text-anchor="middle">PSP Executor</text>
                <text class="node-sub" x="426" y="79" text-anchor="middle">Retries + Routing</text>
              </g>

              <g class="svg-node" data-node="psp" tabindex="0">
                <rect x="548" y="32" width="130" height="68" rx="10" />
                <text class="node-label" x="613" y="60" text-anchor="middle">External PSP</text>
                <text class="node-sub" x="613" y="79" text-anchor="middle">Stripe / Adyen</text>
              </g>

              <g class="svg-node" data-node="webhook" tabindex="0">
                <rect x="720" y="32" width="108" height="68" rx="10" />
                <text class="node-label" x="774" y="60" text-anchor="middle">Webhooks</text>
                <text class="node-sub" x="774" y="79" text-anchor="middle">HMAC Verify</text>
              </g>

              <g class="svg-node" data-node="ledger" tabindex="0">
                <rect x="164" y="192" width="142" height="68" rx="10" />
                <text class="node-label" x="235" y="220" text-anchor="middle">Double-Entry DB</text>
                <text class="node-sub" x="235" y="239" text-anchor="middle">ACID Append-Only</text>
              </g>

              <g class="svg-node" data-node="payout" tabindex="0">
                <rect x="358" y="192" width="136" height="68" rx="10" />
                <text class="node-label" x="426" y="220" text-anchor="middle">Outbox &amp; Payouts</text>
                <text class="node-sub" x="426" y="239" text-anchor="middle">Kafka + Sellers</text>
              </g>

              <g class="svg-node" data-node="recon" tabindex="0">
                <rect x="548" y="192" width="130" height="68" rx="10" />
                <text class="node-label" x="613" y="220" text-anchor="middle">Reconciliation</text>
                <text class="node-sub" x="613" y="239" text-anchor="middle">Daily T+1 Audit</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="payInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: идемпотентность, машина состояний и Ledger</h2>

      <h3>1. Сквозная идемпотентность (Client → Payment Service → PSP)</h3>
      <p>Сетевой таймаут в платежах — самый опасный исход: мы <em>не знаем</em>, успел ли банк списать деньги до обрыва соединения. Защита обязана работать на обоих плечах:</p>
      <ul>
        <li><strong>Клиент → наш Payment Service:</strong> клиент генерирует UUID <code>Idempotency-Key</code> на одну попытку оплаты корзины и шлёт его при каждом ретрае. Наш сервис проверяет <code>UNIQUE(idempotency_key)</code> + сверяет <code>request_hash</code> (если клиент по ошибке переиспользовал ключ с другой суммой — немедленный <code>422 Unprocessable Entity</code>). Если запрос ещё в статусе <code>EXECUTING</code> — возвращаем <code>409 Conflict / Retry-After</code>; если уже завершён — отдаём сохранённый ответ.</li>
        <li><strong>Наш Payment Service → внешний PSP:</strong> наш сервис передаёт <strong>детерминированный <code>payment_order_id</code></strong> как <code>Idempotency-Key</code> в API Stripe/Adyen. Если наш воркер упал и ретраит запрос в PSP, сам PSP гарантирует, что карта не будет списана повторно.</li>
        <li><strong>Внешний PSP → наш Webhook Receiver:</strong> PSP доставляет вебхуки с гарантией <em>at-least-once</em> (дубли и нарушение порядка — норма). Обработчик проверяет криптографическую подпись HMAC, дедуплицирует по <code>psp_event_id</code> и применяет только допустимые переходы машины состояний (например, нельзя перевести уже <code>SUCCEEDED</code> в <code>FAILED</code>).</li>
      </ul>

      <h3>2. Интерактивный симулятор Double-Entry Ledger и State Machine</h3>
      <p>Выберите сценарий ниже и пройдите шаги транзакции, чтобы увидеть переходы автомата состояний, неизменяемые проводки Дебет/Кредит и проверку нулевой суммы.</p>

      <div class="widget-card" id="ledgerSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор Double-Entry Ledger + Idempotency State Machine</div>
            <div class="widget-subtitle">Отследите переходы статусов и баланс счетов (Buyer / PSP Clearing / Merchant / Platform Fee)</div>
          </div>
          <span class="badge badge-emerald" id="ledgerBalanceBadge">Σ Debit == Σ Credit</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="ledgerScenarioBtns">
            <button type="button" class="preset-btn" data-sc="happy">Оплата $100 (комиссия 10%)</button>
            <button type="button" class="preset-btn" data-sc="retry">Таймаут + ретрай (Idempotency)</button>
            <button type="button" class="preset-btn" data-sc="refund">Полный возврат (Refund)</button>
            <button type="button" class="preset-btn" data-sc="stuck">Зависший PSP + Сверка</button>
          </div>

          <div id="ledgerStage" style="padding: 16px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--border);"></div>

          <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px;">
            <div style="display: flex; gap: 8px;">
              <button type="button" class="btn btn-sm btn-secondary" id="lgPrevBtn">← Шаг назад</button>
              <button type="button" class="btn btn-sm btn-primary" id="lgNextBtn">Следующий шаг →</button>
              <button type="button" class="btn btn-sm btn-secondary" id="lgResetBtn">Сброс</button>
            </div>
            <span class="mono" style="font-size: 12.5px; color: var(--text-muted);" id="lgStepCounter"></span>
          </div>
        </div>
      </div>

      <h3>3. Сверка (Reconciliation) — последняя линия защиты</h3>
      <p>Даже при идеальных ключах идемпотентности и вебхуках в реальном мире случаются баги на стороне банков, потерянные вебхуки, ручные чарджбэки и сетевые сбои. Поэтому каждую ночь (T+1) PSP выгружает расчётный файл (Settlement Report, CSV/SFTP), а <strong>Reconciliation Engine</strong> построчно сверяет три источника: <em>Payment Orders</em>, <em>Double-Entry Ledger</em> и <em>Settlement File банка</em>.</p>
      <p>Расхождения классифицируют по серьёзности:</p>
      <ul>
        <li><strong>Автоматически исправимые:</strong> временной сдвиг (платёж прошёл в 23:59:58 и попал в завтрашний файл банка) или пропущенный вебхук (статус застрял в <code>EXECUTING</code> — воркер сверяет статус через <code>GET /psp/payments/{id}</code> и допроводит Ledger).</li>
        <li><strong>Требуют расследования (Manual Escalation / Pager):</strong> деньги списаны в банке, но у нас заказ в <code>FAILED</code> (нужен автовозврат + алерт), либо сумма в settlement отличается от нашей записи.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="failures-traps">Отказы, PCI DSS и ловушки продакшена</h2>
      <div class="accordion-list" id="payTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Хранение денег в FLOAT/DOUBLE и ошибки округления комиссий</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> делим чек $10.00 на троих или считаем комиссию 2.9% + $0.30 в <code>float64</code>. На миллионе платежей накапливаются «потерянные» и «лишние» доли центов — Ledger перестаёт сходиться.</p>
            <p><strong>Защита:</strong> хранение строго в <code>BIGINT</code> минорных единиц (учитывая валюты с 0 знаками вроде JPY и с 3 знаками вроде KWD!), а при делении с остатком — явное правило распределения остатка (например, Banker's Rounding или отдельная строка <code>ROUNDING_ADJUSTMENT</code>), чтобы сумма частей всегда равнялась целому.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Горячий счёт платформы (Platform Fee Account Hot Row)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> каждый из 600 платежей в секунду начисляет комиссию на один общий счёт <code>platform_fee_usd</code> и делает <code>UPDATE ledger_accounts SET cached_balance = cached_balance + $fee WHERE account_id = 'platform_fee_usd'</code>. Все 600 транзакций встают в очередь на одну строку PostgreSQL!</p>
            <p><strong>Защита:</strong> шардирование системных горячих счетов на <code>N</code> субсчетов (<code>platform_fee_usd_0..63</code>, выбор по <code>hash(payment_id) % 64</code>) с периодической свёрткой (sweep) в мастер-счёт, либо расчёт баланса системных счетов асинхронно из append-only <code>ledger_lines</code> без блокировки одной строки.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Гонка синхронного ответа PSP и асинхронного Webhook</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> Stripe прислал webhook <code>payment.succeeded</code> на 15 мс <em>раньше</em>, чем завершился наш синхронный HTTP-ответ от <code>POST /charges</code>. Оба потока видят старый статус и пытаются создать проводку в Ledger.</p>
            <p><strong>Защита:</strong> <code>SELECT ... FOR UPDATE</code> по строке <code>payment_orders</code> перед переходом состояния + уникальное ограничение <code>UNIQUE(reference_id, entry_type)</code> в <code>journal_entries</code>. Второй поток видит, что статус уже <code>SUCCEEDED</code>, и спокойно завершается как no-op.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Зависшие транзакции в статусе EXECUTING (Нет ответа и нет вебхука)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> воркер отправил запрос в PSP, сервер упал по OOM до получения ответа, а вебхук потерялся из-за краткого сбоя сети. Платёж вечно висит в <code>EXECUTING</code>.</p>
            <p><strong>Защита:</strong> фоновый Status Poller (Recovery Worker): находит все заказы в <code>EXECUTING</code> старше 2 минут и опрашивает PSP по нашему <code>payment_order_id</code> (idempotency lookup), безопасно доводя автомат состояний до <code>SUCCEEDED</code> или <code>FAILED</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Попадание данных карты (PAN / CVV) в бэкенд и логи — провал PCI DSS</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> фронтенд шлёт номер карты и CVV на обычный API <code>/v1/payments</code>, а мидлвара логирования записывает тело запроса в Kibana/Datadog. Вся инфраструктура попадает под тяжелейший аудит PCI DSS Level 1 и штрафы платёжных систем.</p>
            <p><strong>Защита:</strong> использование Hosted Fields / Elements от PSP (браузер шлёт PAN/CVV напрямую в домен PSP и получает обратно одноразовый токен <code>tok_...</code>) либо полностью изолированный PCI-сегмент (Tokenization Vault) без доступа к общей сети и с жёстким маскированием логов.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="payLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Payment System» на разных грейдах</div>
            <div class="widget-subtitle">Сравните наивный баланс кошелька с банковским Ledger-подходом</div>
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
            <p><strong>Ответ:</strong> таблица <code>orders</code> и таблица <code>users (balance float)</code> в MySQL. При клике «Оплатить» вызываем API Stripe; если вернул 200 OK, делаем <code>UPDATE users SET balance = balance + amount</code> для продавца.</p>
            <p><strong>Проблемы:</strong> <code>float</code> теряет центы; нет ключа идемпотентности (двойное списание при ретрае); падение сервера между ответом Stripe и UPDATE в БД теряет деньги; мутируемый баланс не поддаётся аудиту; нет сверки и PCI-изоляции.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> небезопасно для реальных денег.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> вводит <code>Idempotency-Key</code> на клиентском API и при вызове PSP, хранит деньги в целых центах, проектирует неизменяемый Double-Entry Ledger (дебет/кредит), обрабатывает вебхуки от PSP асинхронно и упоминает ночную сверку (reconciliation) и токенизацию карт (PCI DSS).</p>
            <p><strong>Чего не хватает до L6:</strong> не замечает проблему горячего системного счёта (<code>platform_fee</code> hot row contention), не проверяет <code>request_hash</code> при повторе ключа идемпотентности, не прорабатывает гонку между синхронным ответом PSP и вебхуком, не описывает active recovery для зависших <code>EXECUTING</code> и multi-PSP failover.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Правильный фундамент платёжной системы.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Строгая инженерия денег и конкуренции:</strong> обосновывает ACID SQL на 600 TPS, append-only Double-Entry Ledger с инвариантом <code>Σ Debit == Σ Credit</code> и строгой изоляцией валют, шардирование горячих системных счетов (<code>platform_fee_0..63</code>) против lock contention и Transactional Outbox для уведомления смежных сервисов.</p>
            <p><strong>2. Сквозной автомат состояний и отказоустойчивость:</strong> прописывает сквозную идемпотентность с проверкой <code>request_hash</code>, защиту от гонки «синхронный ответ vs webhook» через <code>FOR UPDATE</code> + уникальность проводки, фоновый Recovery Poller для зависших <code>EXECUTING</code> и маршрутизацию по нескольким PSP (Stripe + Adyen failover при деградации конверсии).</p>
            <p><strong>3. Аудит, сверка и комплаенс:</strong> раскладывает 3-стороннюю сверку (Orders vs Ledger vs Bank Settlement) на авто-резолв и алерты, строго отделяет PCI-контур (Hosted Fields / Vault) и учитывает chargebacks/refunds как обратные неизменяемые проводки.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff/Principal уровень — архитектура готова к внешнему финансовому аудиту и реальным авариям банков.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="payQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена платёжных систем</div>
            <div class="widget-subtitle">Проверьте решения по Ledger, идемпотентности и сверке</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="payQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="payQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и пропишите три инженерных разбора:</p>
      <ol>
        <li>Покупатель оплатил заказ на $100 с промокодом маркетплейса на $20 (с карты списалось $80, продавец должен получить $90, комиссия площадки — $10, маркетинг площадки покрывает $20). Выпишите все строки Double-Entry Ledger и проверьте, что <code>Σ Debit == Σ Credit</code>.</li>
        <li>Во время Чёрной пятницы у основного PSP (Stripe) вырос процент ошибок 5xx до 30%. Как безопасно переключить <em>новые</em> платежи на резервный PSP (Adyen), не сломав ретраи и возвраты для уже начатых платежей в Stripe?</li>
        <li>Как хранить и индексировать <code>idempotency_keys</code>, если в систему приходит 2M запросов в день? Можно ли удалять старые ключи через 24–72 часа, и какие риски это несёт?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Stripe Engineering — «Designing Robust and Predictable APIs with Idempotency» (Brandur Leach)</strong> — эталонный разбор ключей идемпотентности, фаз восстановления и защиты от гонок.</li>
        <li><strong>Uber Engineering — «Gulfstream &amp; Ledger Architecture»</strong> — масштабирование двойной записи на миллиарды поездок и изоляция горячих счетов.</li>
        <li><strong>Airbnb Engineering — «Avoiding Double Payments in a Distributed Payments System» (Orpheus)</strong> — сквозная идемпотентность и работа с внешними PSP.</li>
        <li><strong>PCI Security Standards Council — Tokenization Product Security Guidelines</strong> — как вывести основные сервисы из-под скоупа PCI DSS.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive SVG Architecture */
    const nodes = {
      client: {
        title: 'Checkout UI (Web / Mobile)',
        latency: 'Генерация Idempotency-Key на сессию оплаты',
        role: 'Собирает реквизиты карты внутри iframe/SDK платёжного шлюза, получает одноразовый card_token и отправляет POST /v1/payments с Idempotency-Key.',
        failure: 'Пользователь дважды кликнул «Оплатить» или мобильная сеть оборвалась до получения ответа, и клиент перегенерировал новый Idempotency-Key.',
        mitigation: 'Привязка Idempotency-Key к checkout_id на клиенте и сервере + блокировка кнопки до финального ответа или явного создания новой попытки.'
      },
      pci: {
        title: 'PCI Vault / PSP Hosted Fields',
        latency: '100–250 мс на токенизацию',
        role: 'Изолированный контур, куда напрямую уходят PAN и CVV. Возвращает безопасный токен tok_..., полностью выводя наш бэкенд из-под тяжёлого PCI DSS Level 1.',
        failure: 'Логирование сырого номера карты или передача PAN через наш API Gateway ведёт к отзыву сертификации и штрафам.',
        mitigation: 'Строгий CSP на фронтенде, Hosted Fields (Stripe Elements / Adyen Drop-in) и автоматический DLP-сканер логов на шаблоны номеров карт (алгоритм Луна).'
      },
      payservice: {
        title: 'Payment Service (Idempotency + State Machine)',
        latency: '10–30 мс на локальные переходы в БД',
        role: 'Проверяет Idempotency-Key и request_hash, создаёт запись payment_orders в статусе CREATED → EXECUTING, запускает PSP Executor и фиксирует результат в Ledger.',
        failure: 'Удержание открытой транзакции БД на время вызова внешнего PSP.',
        mitigation: 'Две отдельные короткие транзакции: 1) фиксация EXECUTING до вызова PSP; 2) фиксация SUCCEEDED/FAILED + запись в Ledger и Outbox после ответа/вебхука.'
      },
      executor: {
        title: 'PSP Executor (Smart Routing & Retries)',
        latency: '300 мс – 10 с (внешний банк / 3DS)',
        role: 'Отправляет запрос на списание в выбранный PSP с нашим payment_order_id в качестве Idempotency-Key, обрабатывает сетевые ретраи и переключает новые платежи на резервный PSP при аварии.',
        failure: 'Переключение уже начатого платежа на второй PSP после таймаута первого — классическая причина двойного списания с карты!',
        mitigation: 'Один payment_order_id жёстко привязан к одному PSP. Фейловер на резервный PSP разрешён только при гарантированном отказе ДО отправки или для новых попыток после подтверждённого FAILED.'
      },
      psp: {
        title: 'External PSP (Stripe / Adyen / Банк-эквайер)',
        latency: '0.3–15 с + расчёт (settlement) T+1..T+2 дня',
        role: 'Проводит авторизацию и списание через карточные сети (Visa/Mastercard), 3-D Secure, присылает асинхронные вебхуки и ежедневные файлы расчётов.',
        failure: 'Возвращает 504 Gateway Timeout, хотя реально списал деньги; шлёт дубли вебхуков не по порядку.',
        mitigation: 'Передача нашего Idempotency-Key в PSP + фоновый Recovery Poller + ежедневная сверка по Settlement File.'
      },
      webhook: {
        title: 'Webhook Receiver (HMAC + Dedup)',
        latency: 'p99 < 50 мс (быстрый 200 OK)',
        role: 'Проверяет криптографическую подпись HMAC-SHA256 от PSP, сохраняет psp_event_id для дедупликации и передаёт событие в Payment Service (через очередь или транзакцию).',
        failure: 'Подделка вебхука злоумышленником для бесплатного получения товара; гонка вебхука с синхронным ответом PSP.',
        mitigation: 'Строгая проверка подписи и timestamp (защита от replay-атак), идемпотентный обработчик и блокировка строки payment_orders (FOR UPDATE).'
      },
      ledger: {
        title: 'Double-Entry Ledger DB (PostgreSQL ACID)',
        latency: '5–15 мс на запись проводок',
        role: 'Неизменяемое (append-only) хранилище всех движений денег по правилам двойной записи (Σ Debit == Σ Credit) с изоляцией валют и шардированием горячих счетов.',
        failure: 'Блокировка одной горячей строки системного счёта комиссий (platform_fee) на пике продаж.',
        mitigation: 'Шардирование горячих счетов на 64 субсчёта (platform_fee_0..63), партиционирование ledger_lines по месяцам и запрет UPDATE/DELETE на уровне прав БД.'
      },
      payout: {
        title: 'Transactional Outbox, Wallet & Payouts',
        latency: 'Асинхронно (секунды для заказов, T+N для выплат)',
        role: 'Надёжно уведомляет сервис заказов об оплате через Outbox → Kafka и агрегирует балансы продавцов для периодических выплат (ACH / SEPA / Wire).',
        failure: 'Проблема dual write: платёж прошёл, а заказ остался неоплаченным.',
        mitigation: 'Запись события в таблицу outbox в одной транзакции с обновлением payment_orders и проводкой Ledger.'
      },
      recon: {
        title: 'Reconciliation Engine (Сверка T+1)',
        latency: 'Ежедневный пакетный прогон + near-real-time контроль',
        role: 'Сверяет три источника (Orders, Double-Entry Ledger и банковский Settlement Report), автоматически чинит временные лаги и эскалирует реальные расхождения.',
        failure: 'Молчаливый баг в расчёте комиссии или потерянный вебхук остаётся незамеченным месяцами.',
        mitigation: 'Автоматический отчёт расхождений каждое утро с SLO 0 неразобранных инцидентов и жёстким алертом при сумме расхождений > $0.'
      }
    };

    const inspectorEl = rootEl.querySelector('#payInspector');
    const svgNodes = rootEl.querySelectorAll('#payArchWidget .svg-node');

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

    /* 2. Double-Entry Ledger & Idempotency State Machine Simulator */
    const scenarios = {
      happy: {
        title: 'Оплата $100.00 (продавец $90.00 + комиссия $10.00)',
        steps: [
          {
            state: 'CREATED',
            badge: 'badge-accent',
            event: 'POST /v1/payments (Idempotency-Key: k-101, amount: 10000¢)',
            note: 'Payment Service проверяет уникальность ключа k-101, сохраняет request_hash и создаёт запись payment_orders в статусе CREATED. Внешний PSP ещё не вызывался, в Ledger записей нет.',
            entries: []
          },
          {
            state: 'EXECUTING',
            badge: 'badge-amber',
            event: 'Переход CREATED → EXECUTING + вызов PSP (Idempotency-Key: po-77)',
            note: 'Короткий COMMIT переводит заказ в EXECUTING. Транзакция БД ЗАКРЫТА. Только после этого PSP Executor шлёт запрос в Stripe/Adyen с детерминированным ключом po-77.',
            entries: []
          },
          {
            state: 'SUCCEEDED (Captured)',
            badge: 'badge-emerald',
            event: 'PSP вернул 200 OK (или пришёл HMAC-вебхук payment.succeeded)',
            note: 'В одной ACID-транзакции: статус → SUCCEEDED, запись в Outbox и создание неизменяемой проводки Ledger. Деньги зафиксированы к получению от PSP (PSP_CLEARING Debit $100) и распределены продавцу ($90) и площадке ($10).',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING (Ожидаем от Stripe)', dir: 'DEBIT', amt: '+$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42 (Баланс продавца)', dir: 'CREDIT', amt: '+$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_11 (Комиссия)', dir: 'CREDIT', amt: '+$10.00' }
            ]
          },
          {
            state: 'SETTLED (T+1 день)',
            badge: 'badge-emerald',
            event: 'Банк перевёл $100.00 на расчётный счёт площадки (Settlement File)',
            note: 'На следующий день деньги физически пришли на корпоративный банковский счёт. Дописывается новая проводка, закрывающая клиринг (PSP_CLEARING обнуляется). Σ Debit = $200.00 == Σ Credit = $200.00.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_11', dir: 'CREDIT', amt: '$10.00' },
              { id: 'JE-2', acc: 'COMPANY_BANK_ACCOUNT', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-2', acc: 'PSP_CLEARING (Клиринг закрыт)', dir: 'CREDIT', amt: '$100.00' }
            ]
          }
        ]
      },
      retry: {
        title: 'Сетевой таймаут и повторный ретрай клиента (защита от двойного списания)',
        steps: [
          {
            state: 'EXECUTING',
            badge: 'badge-amber',
            event: 'Попытка #1: клиент отправил k-202, но у клиента оборвался LTE через 3 с',
            note: 'Наш Payment Service уже успел передать po-88 в Stripe, и Stripe списал $100.00, но клиент этого ответа не получил.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_04', dir: 'CREDIT', amt: '$10.00' }
            ]
          },
          {
            state: 'SUCCEEDED (Idempotent Replay)',
            badge: 'badge-emerald',
            event: 'Попытка #2: клиент повторяет POST с тем же Idempotency-Key: k-202',
            note: 'Payment Service находит k-202 в БД, проверяет совпадение request_hash (та же сумма и корзина!) и видит статус SUCCEEDED. Вызов PSP НЕ делается, новая проводка НЕ создаётся — возвращается сохранённый ответ 200 OK.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING (без дублей!)', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_04', dir: 'CREDIT', amt: '$10.00' }
            ]
          },
          {
            state: '422 REJECTED (Защита от бага клиента)',
            badge: 'badge-rose',
            event: 'Попытка #3: баг клиента шлёт старый k-202, но с суммой $150.00',
            note: 'Сервер сравнивает SHA-256 параметров с сохранённым request_hash → несовпадение! Запрос немедленно отклонён с HTTP 422, чтобы клиент случайно не получил «успех» на чужую сумму.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING (неизменно)', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_04', dir: 'CREDIT', amt: '$10.00' }
            ]
          }
        ]
      },
      refund: {
        title: 'Полный возврат $100.00 (никогда не делаем DELETE/UPDATE в Ledger!)',
        steps: [
          {
            state: 'SUCCEEDED',
            badge: 'badge-emerald',
            event: 'Исходный оплаченный заказ: $100.00 ($90 продавцу, $10 комиссия)',
            note: 'Запись JE-1 уже зафиксирована и прошла аудит. Покупатель отменяет бронирование и запрашивает полный возврат.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_11', dir: 'CREDIT', amt: '$10.00' }
            ]
          },
          {
            state: 'REFUNDING → REFUNDED',
            badge: 'badge-violet',
            event: 'PSP подтвердил возврат; дописываем обратную проводку JE-2 (Reversal)',
            note: 'Мы НЕ удаляем JE-1! Мы добавляем новую зеркальную запись JE-2: списываем $90 с продавца, $10 с комиссии и возвращаем $100 в PSP_CLEARING. Итоговые чистые балансы по всем счетам равны $0.00, а полная история сохранена для налоговой и диспутов.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_11', dir: 'CREDIT', amt: '$10.00' },
              { id: 'JE-2 (REV)', acc: 'MERCHANT_42 (Возврат)', dir: 'DEBIT', amt: '$90.00' },
              { id: 'JE-2 (REV)', acc: 'PLATFORM_FEE_SHARD_11 (Возврат)', dir: 'DEBIT', amt: '$10.00' },
              { id: 'JE-2 (REV)', acc: 'PSP_CLEARING (К выплате карте)', dir: 'CREDIT', amt: '$100.00' }
            ]
          }
        ]
      },
      stuck: {
        title: 'Зависший PSP + автоматическое восстановление и сверка',
        steps: [
          {
            state: 'EXECUTING (Stuck > 2 мин)',
            badge: 'badge-rose',
            event: 'Воркер упал по OOM сразу после отправки запроса в PSP; вебхук потерялся',
            note: 'Заказ завис в EXECUTING. Нам строго запрещено сразу отправлять его в другой PSP (иначе возможна двойная оплата) или переводить в FAILED без подтверждения банка.',
            entries: []
          },
          {
            state: 'RECOVERY POLL',
            badge: 'badge-amber',
            event: 'Recovery Worker опрашивает GET /psp/charges?idempotency_key=po-99',
            note: 'Фоновый воркер находит зависший заказ и запрашивает истинный статус у того же PSP. PSP отвечает: платёж реально успешен (captured).',
            entries: []
          },
          {
            state: 'SUCCEEDED + T+1 RECON OK',
            badge: 'badge-emerald',
            event: 'Автомат переведён в SUCCEEDED, дописан Ledger; ночная сверка сошлась',
            note: 'Проводка JE-1 создана идемпотентно, Outbox уведомил заказ, а утренняя сверка с Settlement File подтвердила 0 расхождений.',
            entries: [
              { id: 'JE-1', acc: 'PSP_CLEARING (Восстановлено)', dir: 'DEBIT', amt: '$100.00' },
              { id: 'JE-1', acc: 'MERCHANT_42', dir: 'CREDIT', amt: '$90.00' },
              { id: 'JE-1', acc: 'PLATFORM_FEE_SHARD_09', dir: 'CREDIT', amt: '$10.00' }
            ]
          }
        ]
      }
    };

    let lgScenario = 'happy';
    let lgStep = 0;

    const stageEl = rootEl.querySelector('#ledgerStage');
    const stepCounterEl = rootEl.querySelector('#lgStepCounter');
    const prevBtn = rootEl.querySelector('#lgPrevBtn');
    const nextBtn = rootEl.querySelector('#lgNextBtn');
    const resetBtn = rootEl.querySelector('#lgResetBtn');

    function renderLedgerSim() {
      if (!stageEl) return;
      const sc = scenarios[lgScenario];
      if (lgStep >= sc.steps.length) lgStep = sc.steps.length - 1;
      if (lgStep < 0) lgStep = 0;
      const cur = sc.steps[lgStep];

      stepCounterEl.textContent = `Шаг ${lgStep + 1} из ${sc.steps.length} · ${sc.title}`;

      const tableHTML =
        cur.entries.length === 0
          ? `<div style="padding: 12px; border-radius: 8px; background: var(--surface); border: 1px dashed var(--border); font-size: 13px; color: var(--text-muted);">В таблице <code>ledger_lines</code> пока 0 записей (деньги ещё не зафиксированы).</div>`
          : `<div class="table-wrap" style="margin: 10px 0 0;">
               <table>
                 <thead><tr><th>Entry</th><th>Счёт (Account)</th><th>Направление</th><th>Сумма</th></tr></thead>
                 <tbody>
                   ${cur.entries
                     .map(
                       (r) => `<tr>
                         <td class="mono">${r.id}</td>
                         <td>${r.acc}</td>
                         <td><span class="badge ${r.dir === 'DEBIT' ? 'badge-accent' : 'badge-emerald'}">${r.dir}</span></td>
                         <td class="mono">${r.amt}</td>
                       </tr>`
                     )
                     .join('')}
                 </tbody>
               </table>
             </div>`;

      stageEl.innerHTML = `
        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px;">
          <div style="font-weight: 700; font-size: 14.5px;">${cur.event}</div>
          <span class="badge ${cur.badge}">Статус: ${cur.state}</span>
        </div>
        <p style="margin: 0 0 12px; font-size: 13.5px; color: var(--text-secondary);">${cur.note}</p>
        ${tableHTML}
      `;

      prevBtn.disabled = lgStep === 0;
      nextBtn.disabled = lgStep === sc.steps.length - 1;
    }

    rootEl.querySelectorAll('#ledgerScenarioBtns .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        lgScenario = btn.dataset.sc;
        lgStep = 0;
        renderLedgerSim();
      });
    });

    if (prevBtn) prevBtn.addEventListener('click', () => { lgStep -= 1; renderLedgerSim(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { lgStep += 1; renderLedgerSim(); });
    if (resetBtn) resetBtn.addEventListener('click', () => { lgStep = 0; renderLedgerSim(); });
    renderLedgerSim();

    /* 3. Accordion */
    rootEl.querySelectorAll('#payTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Level Tabs */
    const lvlWidget = rootEl.querySelector('#payLevels');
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

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Покупатель запросил возврат $50 по вчерашней успешной транзакции. Как правильно отразить это в Double-Entry Ledger?',
        options: [
          'Удалить исходные строки транзакции через DELETE FROM ledger_lines',
          'Обновить сумму исходной строки на 0 через UPDATE',
          'Дописать новую неизменяемую запись (reversal entry) с противоположными направлениями Debit/Credit на $50, оставив исходную проводку нетронутой',
          'Сохранить возврат только в кэше Redis'
        ],
        answer: 2,
        explanation: 'Журнал двойной записи строго append-only. Неизменяемость сохраняет полную аудиторскую цепочку, позволяет сверяться с банком и разбирать чарджбэки.'
      },
      {
        q: '2. Запрос к основному PSP (Stripe) завершился сетевым таймаутом (504). Можно ли немедленно повторить этот же платёж через резервный PSP (Adyen)?',
        options: [
          'Нет! При таймауте мы не знаем, списал ли Stripe деньги. Отправка в Adyen создаст риск двойного списания — сначала нужно ретраить или проверять статус у того же PSP по Idempotency-Key',
          'Да, так конверсия будет выше',
          'Да, если уменьшить сумму на 1 цент',
          'Только если отключить 3-D Secure'
        ],
        answer: 0,
        explanation: 'Один payment_order_id жёстко закреплён за одним PSP. Переключение на резервный PSP допустимо только для новых платежей или после гарантированного отказа первого PSP.'
      },
      {
        q: '3. Зачем вместе с Idempotency-Key сохранять request_hash (хеш суммы, валюты и заказа)?',
        options: [
          'Чтобы шифровать номер банковской карты',
          'Чтобы ускорить поиск по индексу B-Tree',
          'Чтобы передавать его в Settlement File банка',
          'Чтобы поймать баг клиента, который случайно переиспользовал старый Idempotency-Key для другого заказа или другой суммы, и вернуть 422 вместо ложного успеха'
        ],
        answer: 3,
        explanation: 'Если клиент по ошибке прислал старый ключ с новой суммой $500 вместо $50, молчаливый возврат старого 200 OK сломает биллинг. Сверка request_hash отсекает такие ошибки.'
      },
      {
        q: '4. На распродаже в систему приходит 800 платежей в секунду, и каждый добавляет комиссию площадки в общую строку баланса platform_fee в PostgreSQL. Что произойдёт и как это лечить?',
        options: [
          'Ничего страшного, PostgreSQL легко делает 50 000 UPDATE/с одной и той же строки',
          'Все 800 транзакций выстроятся в очередь на блокировку одной горячей строки; решение — шардировать системный счёт на N субсчетов (platform_fee_0..63) с периодической свёрткой',
          'Перевести базу в режим без WAL',
          'Перенести Ledger в Memcached'
        ],
        answer: 1,
        explanation: 'Write contention на одном системном счёте (комиссия, эскроу, клиринг) — классическая ловушка платёжных систем. Шардирование системного счёта снимает блокировку в N раз.'
      },
      {
        q: '5. Как вывести прикладные микросервисы маркетплейса из-под строгих требований аудита PCI DSS Level 1?',
        options: [
          'Шифровать номер карты через Base64 в JSON',
          'Удалять логи раз в сутки',
          'Использовать Hosted Fields / SDK платёжного шлюза (или изолированный PCI Vault), чтобы PAN и CVV уходили напрямую в защищённый контур, а наш бэкенд видел только токен карты',
          'Хранить CVV в отдельной таблице PostgreSQL'
        ],
        answer: 2,
        explanation: 'Токенизация на стороне PSP гарантирует, что сырые реквизиты карты физически не проходят через ваши серверы и сеть (а CVV вообще запрещено хранить после авторизации).'
      },
      {
        q: '6. Зачем нужна ежедневная сверка (Reconciliation) с банковским Settlement File, если у нас уже есть ACID-БД, Idempotency-Key и вебхуки?',
        options: [
          'Вебхуки могут потеряться, банки могут сделать ручной chargeback или сбой клиринга; независимая сверка с внешним Settlement File — единственный способ доказать, что реальные деньги в банке совпадают с нашим Ledger до цента',
          'Только для формирования PDF-чеков',
          'Чтобы пересчитать цены товаров в каталоге',
          'Потому что PostgreSQL теряет коммиты раз в неделю'
        ],
        answer: 0,
        explanation: 'В распределённой системе с внешними банками невозможно гарантировать 100% отсутствие расхождений превентивно. Reconciliation закрывает петлю обратной связи и обнаруживает любую потерю денег за 24 часа.'
      }
    ];

    const quizContainer = rootEl.querySelector('#payQuizContainer');
    const quizReset = rootEl.querySelector('#payQuizReset');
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

    /* 6. Practice Notes */
    const notesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const toggle = document.getElementById('notesToggleBtn');
        if (toggle) toggle.click();
      });
    }
  }
};
