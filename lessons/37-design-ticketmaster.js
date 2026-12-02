window.SD_LESSONS['37-design-ticketmaster'] = {
  lead: 'В 10:00:00 на старт продаж 50 000 билетов приходят 5 миллионов фанатов и ботов. Архитектура обязана пропустить пик через виртуальную очередь, удержать место на 10 минут без длинных блокировок в БД и гарантировать ровно ноль двойных продаж.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, инварианты и математика Flash Sale</h2>
      <p>Большую часть года билетный сервис вроде Ticketmaster или Eventbrite живёт со спокойным трафиком. Вся сложность системы рождается в <strong>10-секундных пиках (Flash Sales)</strong> — открытии продаж на мировой тур популярного артиста или финал Лиги чемпионов, когда соотношение желающих к доступным местам превышает 100:1, а трафик подскакивает в ×500–×1000 мгновенно.</p>

      <h3>Функциональные требования и non-goals</h3>
      <ul>
        <li><strong>Каталог и карта зала:</strong> поиск концертов, просмотр секторов и свободных мест на интерактивной схеме арены.</li>
        <li><strong>Временное удержание места (Seat Hold):</strong> выбранные пользователем места резервируются на 7–10 минут, чтобы он спокойно ввёл данные карты и прошёл 3-D Secure.</li>
        <li><strong>Атомарная покупка без оверселлинга:</strong> одно место может быть продано строго одному покупателю (строгая согласованность на запись).</li>
        <li><strong>Автоматический возврат неоплаченных броней:</strong> если пользователь закрыл вкладку или оплата не прошла, места возвращаются в продажу.</li>
        <li><strong>Non-goals:</strong> вторичный рынок перепродажи билетов, расчёт налогов разных стран и внутренний эквайринг карт (оплата идёт через внешний PSP, детали в уроке 38).</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Разберём экстремальный сценарий: <strong>стадион на 50 000 мест</strong>, <strong>3 000 000 фанатов</strong> обновляют страницу ровно в 10:00:00.</p>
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
              <td>Пиковый шторм на периметре (без Waiting Room)</td>
              <td class="mono">3M пользователей × 1–2 req/5 с ≈ 600K–1M RPS</td>
              <td>Пропускать такой поток прямо в Booking DB бессмысленно и смертельно: база ляжет ещё до первой покупки. Нужен буфер на Edge — Virtual Waiting Room.</td>
            </tr>
            <tr>
              <td>Реальный объём транзакций (за всё событие!)</td>
              <td class="mono">50 000 мест / ~2 билета на заказ ≈ 25 000 успешных покупок</td>
              <td>Если впускать через Virtual Waiting Room по 5 000 пользователей в минуту, в Booking DB придёт всего <strong>~100–300 write TPS</strong> — с этим справится один мощный кластер PostgreSQL!</td>
            </tr>
            <tr>
              <td>Размер состояния зала</td>
              <td class="mono">50 000 мест × ~120 байт ≈ 6 МБ на весь стадион!</td>
              <td>Весь инвентарь одного стадиона помещается в крошечный фрагмент RAM, но вся битва идёт за конкурентный доступ (high contention) к одним и тем же строкам.</td>
            </tr>
            <tr>
              <td>Обновления карты зала</td>
              <td class="mono">20 000 человек внутри зала × опрос раз в 3 с ≈ 6 600 read QPS</td>
              <td>Карта зала — read-heavy и допускает лаг 1–2 секунды. Отдаётся из кэша/CDN-снимка, а не из мастера БД.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Главный инсайт Staff-уровня</div>
        <p>В задачах Flash Sale проблема — не «объём хранения» и не «нужно 100 шардов БД», а <strong>экстремальная конкуренция за одни и те же 50 000 строк</strong>. Вы не можете ускорить продажу 50 000 билетов, шардировав 10 миллионов покупателей: все они бьют в один <code>event_id</code>. Поэтому правильная архитектура сначала отсекает лишний поток на периметре (Virtual Waiting Room), а затем делает транзакцию захвата места максимально короткой (миллисекунды, без сетевых походов в платёжный шлюз).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Схема данных, инварианты удержания и API</h2>
      <p>Ключевое правило: <strong>никогда не держите открытую SQL-транзакцию (<code>BEGIN ... SELECT FOR UPDATE</code>) на 10 минут, пока пользователь ищет банковскую карту!</strong> Это за секунды исчерпает пул соединений и вызовет дедлоки и раздувание MVCC. Вместо длинной транзакции делают <strong>логическое состояние (Status Hold с <code>hold_expires_at</code>)</strong>, которое фиксируется за 5 миллисекунд.</p>

      <pre><code>// 1. Таблица инвентаря мест (PostgreSQL, партиционирована по event_id)
event_seats {
  event_id:        bigint      NOT NULL,
  seat_id:         int         NOT NULL,
  section_id:      int         NOT NULL,
  price_cents:     int         NOT NULL,
  status:          enum('AVAILABLE', 'HELD', 'BOOKED') NOT NULL,
  hold_id:         uuid        NULL,
  hold_expires_at: timestamptz NULL,
  booking_id:      uuid        NULL,
  version:         int         NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, seat_id)
}

// 2. Атомарный захват мест (короткая транзакция < 10 мс!)
// Важно: просроченный HELD (hold_expires_at < NOW()) считается свободным прямо в SQL!
UPDATE event_seats
SET status = 'HELD',
    hold_id = $hold_id,
    hold_expires_at = NOW() + INTERVAL '10 minutes',
    version = version + 1
WHERE event_id = $event_id
  AND seat_id = ANY($sorted_seat_ids)      -- сортировка seat_id предотвращает deadlock!
  AND (status = 'AVAILABLE' OR (status = 'HELD' AND hold_expires_at < NOW()))
RETURNING seat_id;
-- Если вернулось меньше строк, чем запрошено → ROLLBACK и ответ 409 Conflict!

// 3. Финальное подтверждение после оплаты (идемпотентно по booking_id)
UPDATE event_seats
SET status = 'BOOKED', booking_id = $booking_id, hold_expires_at = NULL
WHERE event_id = $event_id AND hold_id = $hold_id AND status = 'HELD';

// 4. API контракты
GET  /v1/events/{id}/seatmap?section=A1         // чтение из кэша (eventual, 1–2 с лаг)
POST /v1/events/{id}/holds
     Headers: { X-Waiting-Room-Token: "eyJ...", Idempotency-Key: "h-881" }
     Body:    { seat_ids: [104, 105] }          // атомарно либо оба места, либо ни одного
POST /v1/bookings/{hold_id}/checkout            // редирект/инициация оплаты в PSP</code></pre>

      <p>Обратите внимание на условие <code>(status = 'AVAILABLE' OR (status = 'HELD' AND hold_expires_at &lt; NOW()))</code>. Оно реализует <strong>ленивое освобождение</strong>: даже если фоновый cron-воркер, сбрасывающий истекшие брони, зависнет на минуту, просроченные места всё равно мгновенно доступны для честного захвата следующим покупателем.</p>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура Ticketmaster: разделение Edge, Read и Write</h2>
      <p>Система разделяет три независимых слоя: <strong>Virtual Waiting Room на Edge</strong> (гасит миллионный шторм до входа в дата-центр), <strong>Read Path карты зала</strong> (кэшированные битовые маски/JSON секторов) и <strong>Write Path бронирования</strong> (строгий ACID + асинхронная оплата через PSP).</p>

      <div class="widget-card" id="tmArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура высококонкурентного бронирования (Flash Sale)</div>
            <div class="widget-subtitle">Кликните по любому компоненту для анализа нагрузок, отказов и защиты</div>
          </div>
          <span class="badge badge-accent">Edge Queue + Strict Inventory</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 310" role="img" aria-label="Архитектура Ticketmaster">
              <defs>
                <marker id="arrowhead-37" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="112" y1="66" x2="150" y2="66" marker-end="url(#arrowhead-37)" />
                <line class="svg-arrow" x1="292" y1="66" x2="338" y2="66" marker-end="url(#arrowhead-37)" />
                <!-- Branch to Read Path (top) and Write Path (bottom) -->
                <line class="svg-arrow" x1="472" y1="66" x2="520" y2="66" marker-end="url(#arrowhead-37)" />
                <path class="svg-arrow" d="M 405 100 L 405 188" marker-end="url(#arrowhead-37)" />
                <!-- Read Cache -> Event DB (CDC) -->
                <path class="svg-arrow" d="M 594 188 L 594 102" marker-end="url(#arrowhead-37)" stroke-dasharray="4 4" />
                <!-- Booking -> Inventory DB -->
                <line class="svg-arrow" x1="472" y1="222" x2="520" y2="222" marker-end="url(#arrowhead-37)" />
                <!-- Booking -> Payment / PSP -->
                <path class="svg-arrow" d="M 405 256 L 405 286 L 766 286 L 766 258" marker-end="url(#arrowhead-37)" />
                <!-- Inventory DB -> Expiry Worker -->
                <line class="svg-arrow" x1="668" y1="222" x2="704" y2="222" marker-end="url(#arrowhead-37)" stroke-dasharray="4 4" />
                <!-- Waiting Room -> Bot Guard -->
                <path class="svg-arrow" d="M 221 100 L 221 188" marker-end="url(#arrowhead-37)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="fan" tabindex="0">
                <rect x="10" y="32" width="102" height="68" rx="10" />
                <text class="node-label" x="61" y="60" text-anchor="middle">Фанаты</text>
                <text class="node-sub" x="61" y="79" text-anchor="middle">3M в 10:00:00</text>
              </g>

              <g class="svg-node" data-node="vwr" tabindex="0">
                <rect x="152" y="32" width="140" height="68" rx="10" />
                <text class="node-label" x="222" y="60" text-anchor="middle">Waiting Room</text>
                <text class="node-sub" x="222" y="79" text-anchor="middle">Edge Queue + JWT</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="340" y="32" width="132" height="68" rx="10" />
                <text class="node-label" x="406" y="60" text-anchor="middle">API Gateway</text>
                <text class="node-sub" x="406" y="79" text-anchor="middle">Token Verify</text>
              </g>

              <g class="svg-node" data-node="seatcache" tabindex="0">
                <rect x="522" y="32" width="146" height="68" rx="10" />
                <text class="node-label" x="595" y="60" text-anchor="middle">Seatmap Cache</text>
                <text class="node-sub" x="595" y="79" text-anchor="middle">Redis / CDN (1–2с)</text>
              </g>

              <g class="svg-node" data-node="botguard" tabindex="0">
                <rect x="152" y="190" width="140" height="68" rx="10" />
                <text class="node-label" x="222" y="218" text-anchor="middle">Anti-Bot / WAF</text>
                <text class="node-sub" x="222" y="237" text-anchor="middle">Verified Fan / TLS</text>
              </g>

              <g class="svg-node" data-node="booking" tabindex="0">
                <rect x="340" y="190" width="132" height="68" rx="10" />
                <text class="node-label" x="406" y="218" text-anchor="middle">Booking Service</text>
                <text class="node-sub" x="406" y="237" text-anchor="middle">Hold + Checkout</text>
              </g>

              <g class="svg-node" data-node="invdb" tabindex="0">
                <rect x="522" y="190" width="146" height="68" rx="10" />
                <text class="node-label" x="595" y="218" text-anchor="middle">Inventory DB</text>
                <text class="node-sub" x="595" y="237" text-anchor="middle">PostgreSQL ACID</text>
              </g>

              <g class="svg-node" data-node="psp" tabindex="0">
                <rect x="706" y="190" width="120" height="68" rx="10" />
                <text class="node-label" x="766" y="218" text-anchor="middle">PSP &amp; Expiry</text>
                <text class="node-sub" x="766" y="237" text-anchor="middle">Webhooks + Sweeper</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="tmInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: Waiting Room, стратегии блокировок и оплата</h2>

      <h3>1. Как устроен Virtual Waiting Room на периметре (Edge)</h3>
      <p>Если поставить очередь внутри основного бэкенда, её саму сметёт волна в 1M RPS. Поэтому Waiting Room живёт на <strong>Edge/CDN-узлах</strong> (как Cloudflare Waiting Room или Queue-it):</p>
      <ol>
        <li><strong>Предстартовое лобби (Pre-queue, 09:30–10:00):</strong> все пришедшие заранее получают случайный номер в очереди ровно в 10:00:00 (честная лотерея, чтобы боты с миллисекундным таймером не забирали первые 50 000 мест). Пришедшие после 10:00 встают в хвост FIFO.</li>
        <li><strong>Контроль скорости пропуска (Admission Rate):</strong> координатор отслеживает число активных покупателей внутри зала и задержку БД, выдавая подписанные JWT-пропуска (<code>waiting_room_token</code>, привязанный к <code>user_id + event_id</code>, TTL 15 мин) с контролируемой скоростью — например, 4 000 человек в минуту.</li>
        <li><strong>Нулевая нагрузка от ожидающих:</strong> пока пользователь ждёт, его браузер опрашивает лёгкую статическую страницу на Edge раз в 10–15 секунд; до origin-серверов не долетает ни одного запроса.</li>
      </ol>

      <h3>2. Сравнение подходов к блокировке места на 10 минут</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Подход</th>
              <th>Как работает</th>
              <th>Плюсы и риски в продакшене</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>1. Длинная SQL-транзакция</strong></td>
              <td><code>SELECT ... FOR UPDATE</code> открыта на время оплаты</td>
              <td><strong>Категорически нельзя.</strong> Исчерпание пула соединений, дедлоки, обрыв при рестарте пода.</td>
            </tr>
            <tr>
              <td><strong>2. Только Redis TTL (SET NX EX 600)</strong></td>
              <td>Ключ <code>hold:{event}:{seat}</code> в Redis, после оплаты — запись в БД</td>
              <td>Сверхбыстро, но <strong>опасно при failover Redis</strong>: асинхронная репликация Redis может потерять ключ при переключении мастера, и два человека одновременно купят одно место!</td>
            </tr>
            <tr>
              <td><strong>3. DB Status Hold + Lease (рекомендуется)</strong></td>
              <td>Короткая ACID-транзакция ставит <code>status='HELD'</code> и <code>hold_expires_at</code> в PostgreSQL; ленивое + фоновое освобождение</td>
              <td><strong>Строго 0 оверселлинга</strong> (единый источник правды в БД), выдерживает тысячи TPS на одном event-шарде (а Waiting Room держит поток в сотни TPS).</td>
            </tr>
            <tr>
              <td><strong>4. Оптимистичная vs Пессимистичная (внутри короткой транзакции)</strong></td>
              <td><code>UPDATE ... WHERE status='AVAILABLE'</code> (или <code>SKIP LOCKED</code> для автоподбора «лучших мест»)</td>
              <td>На конкретном месте (клик на карте) короткий условный <code>UPDATE</code> мгновенно отбивает проигравших (409). При автоподборе «2 любых места в секторе» <code>SELECT ... FOR UPDATE SKIP LOCKED LIMIT 2</code> полностью убирает ожидание на блокировках!</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="tmSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор Flash Sale: Virtual Waiting Room и возврат удержаний</div>
            <div class="widget-subtitle">Подберите скорость пропуска очереди и TTL удержания — посмотрите нагрузку на БД и время распродажи</div>
          </div>
          <span class="badge badge-emerald">Contention Simulator</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="tmPresets">
            <button type="button" class="preset-btn" data-preset="club">Клуб (2 000 мест)</button>
            <button type="button" class="preset-btn" data-preset="arena">Арена (20 000 мест)</button>
            <button type="button" class="preset-btn" data-preset="stadium">Стадион (50 000 мест, 3M фанатов)</button>
            <button type="button" class="preset-btn" data-preset="disaster">Без Waiting Room (шторм)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tmFans">Фанатов на старте продаж</label>
                <span class="calc-field-val" id="tmFansVal"></span>
              </div>
              <input type="range" id="tmFans" min="10" max="5000" step="10" value="3000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tmSeats">Мест на мероприятии</label>
                <span class="calc-field-val" id="tmSeatsVal"></span>
              </div>
              <input type="range" id="tmSeats" min="2" max="100" step="2" value="50" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tmAdmit">Пропуск Waiting Room (чел / мин)</label>
                <span class="calc-field-val" id="tmAdmitVal"></span>
              </div>
              <input type="range" id="tmAdmit" min="500" max="60000" step="500" value="4000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tmHoldMin">TTL удержания места (мин)</label>
                <span class="calc-field-val" id="tmHoldMinVal"></span>
              </div>
              <input type="range" id="tmHoldMin" min="3" max="20" step="1" value="10" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tmAbandon">Доля брошенных корзин на оплате (%)</label>
                <span class="calc-field-val" id="tmAbandonVal"></span>
              </div>
              <input type="range" id="tmAbandon" min="5" max="45" step="5" value="20" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="tmAvgTickets">Среднее число билетов в заказе</label>
                <span class="calc-field-val" id="tmAvgTicketsVal"></span>
              </div>
              <input type="range" id="tmAvgTickets" min="1" max="6" step="1" value="2" />
            </div>
          </div>

          <div class="calc-metrics" id="tmMetrics"></div>
          <div class="calc-verdict" id="tmVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="failures-traps">Оплата на границе TTL, боты и ловушки продакшена</h2>
      <div class="accordion-list" id="tmTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Оплата прошла на 10:02 — когда 10-минутный Hold уже истёк!</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> пользователь нажал «Оплатить» на 9:55, банк думал 7 секунд над 3-D Secure и прислал вебхук об успешном списании в 10:02. Но в 10:00:01 срок удержания истёк, и место уже захватил другой покупатель!</p>
            <p><strong>Защита (Grace Period + Two-Step Capture):</strong> 1) на UI показываем таймер <strong>8 минут</strong>, а реальный <code>hold_expires_at</code> в БД держим <strong>10 минут</strong> (2 минуты буфера на задержку банка); 2) используем двухстадийный платёж (<strong>Authorize → Capture</strong>): сначала авторизуем сумму, затем в транзакции БД проверяем, что место ещё держится за этим <code>hold_id</code> и переводим в <code>BOOKED</code>; если hold уже потерян — делаем <code>Void/Cancel</code> авторизации (деньги не списываются) или автоматический Refund.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Deadlock при одновременном бронировании нескольких мест</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> Алиса бронирует места <code>[101, 102]</code>, Боб в ту же миллисекунду бронирует <code>[102, 101]</code>. Транзакция Алисы блокирует 101 и ждёт 102, транзакция Боба блокирует 102 и ждёт 101 — классический deadlock в БД.</p>
            <p><strong>Защита:</strong> всегда сортировать массив <code>seat_ids</code> по возрастанию перед выполнением <code>UPDATE</code> / <code>SELECT FOR UPDATE</code>. Строгий канонический порядок блокировок математически исключает циклы ожидания.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Волна фантомных свободных мест» на карте зала</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> 10 000 человек смотрят на кэшированную карту зала. Первые 50 синих точек в фан-зоне кажутся свободными всем 10 000 сразу — все кликают по ним, 9 999 получают ошибку «Место уже занято» и снова кликают (эффект «whack-a-mole»).</p>
            <p><strong>Защита:</strong> для горячих flash-sale событий часто отключают ручной клик по отдельному креслу и переводят на режим <strong>«Best Available in Section»</strong> (выбираешь сектор и количество билетов, а сервер атомарно выделяет соседние места через <code>SKIP LOCKED</code>) либо обновляют битовую маску занятости сектора через SSE/CDN раз в 1 секунду.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Атака скальперов: боты скупают 100% удержаний без оплаты</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> перекупщики запускают тысячи аккаунтов, которые ставят 10-минутные холды на все места подряд, проверяют спрос на вторичном рынке и оплачивают только самые выгодные (inventory hoarding attack).</p>
            <p><strong>Защита:</strong> предварительная регистрация и верификация аккаунтов (Verified Fan + подтверждённый телефон/карта до старта), лимит не более 1 активного холда и 4–6 билетов на аккаунт/карту/устройство, поведенческий антибот на Edge и сокращение TTL холда при высоком спросе.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Сбой кэша карты зала роняет Inventory DB</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> TTL кэша карты зала истёк, и 5 000 запросов пробили кэш одновременно прямо в мастер PostgreSQL, заблокировав транзакции бронирования.</p>
            <p><strong>Защита:</strong> чтение карты зала никогда не ходит в мастер БД напрямую: фоновый проектор (или CDC из WAL) каждую секунду собирает компактную битовую маску занятости 50 000 мест (всего ~6.25 КБ!) и пушит её в Redis + Edge CDN. Клиенты читают только из кэша.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="tmLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Ticketmaster» на разных грейдах</div>
            <div class="widget-subtitle">Сравните подход к конкуренции, блокировкам и оплате</div>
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
            <p><strong>Ответ:</strong> открываем транзакцию в PostgreSQL, делаем <code>SELECT * FROM seats WHERE id = ... FOR UPDATE</code>, вызываем API Stripe, если оплата прошла — делаем <code>UPDATE status = 'BOOKED'</code> и <code>COMMIT</code>.</p>
            <p><strong>Проблемы:</strong> открытая транзакция на время оплаты (минуты!) мгновенно убивает пул соединений БД; нет защиты от пика 1M RPS в 10:00:00; нет сортировки ID против дедлоков; карта зала бьёт в тот же мастер.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> база ляжет на первой секунде реального старта продаж.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> разделяет чтение карты зала (кэш) и запись бронирования, вводит 10-минутный статус <code>HELD</code> с <code>hold_expires_at</code> (без длинной SQL-транзакции), добавляет Virtual Waiting Room для сглаживания шторма и фонового воркера освобождения просроченных броней.</p>
            <p><strong>Чего не хватает до L6:</strong> не разобран риск оплаты на границе истечения hold (нужен Grace Period + Auth/Capture), не замечена опасность чистого Redis-холда при failover, не упомянут <code>SKIP LOCKED</code> для автоподбора мест, сортировка <code>seat_ids</code> от deadlock и битовая маска карты зала.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior, понимающий механику high-contention бронирования.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Управление пиком на периметре:</strong> проектирует Edge Virtual Waiting Room с предстартовой честной лотереей (против ботов), подписанным JWT-допуском и динамическим темпом пропуска, привязанным к здоровью БД — сводя миллионный шторм к контролируемым сотням TPS.</p>
            <p><strong>2. Безупречная консистентность брони и оплаты:</strong> доказывает, почему статус <code>HELD + hold_expires_at</code> в ACID-БД надёжнее Redis-замка (нет потери ключа при failover), комбинирует ленивое освобождение в <code>WHERE</code> и фоновый sweeper, сортирует <code>seat_ids</code> против deadlock, использует <code>SKIP LOCKED</code> для Best Available и решает гонку «позднего вебхука» через буфер UI (8 мин vs 10 мин в БД) + двухстадийный Auth/Capture.</p>
            <p><strong>3. Изоляция чтения и антифрод:</strong> отдаёт статус 50 000 мест 6-килобайтной битовой маской через CDC → Redis/CDN, отсекает inventory hoarding лимитами активных холдов и верификацией аккаунтов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff/Principal уровень — закрыта каждая финансовая и конкурентная гонка.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="tmQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена Flash Sales и бронирования</div>
            <div class="widget-subtitle">Проверьте интуицию по блокировкам, Waiting Room и платёжным гонкам</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="tmQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="tmQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и пропишите три инженерных разбора:</p>
      <ol>
        <li>Почему на Flash Sale с 50 000 билетов горизонтальное шардирование таблицы <code>event_seats</code> по <code>event_id</code> не ускорит продажу одного суперпопулярного концерта, и что реально спасает этот один горячий шард?</li>
        <li>Пользователь хочет купить 4 <strong>соседних</strong> места в секторе A. Как организовать автоподбор без перебора заблокированных строк и без гонок между двумя покупателями?</li>
        <li>Вы всё же решили хранить временные холды в Redis для скорости, а финальные билеты — в PostgreSQL. Опишите точный сценарий сбоя (failover), при котором произойдёт двойная продажа, и как ограничение <code>UNIQUE</code> в PostgreSQL перехватит её.</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Cloudflare Blog — «How Cloudflare Waiting Room Works at Edge»</strong> — устройство виртуальных очередей без нагрузки на origin.</li>
        <li><strong>Martin Kleppmann — DDIA, глава 7 (Transactions &amp; Contention)</strong> — разбор потерянных обновлений, пессимистичных и оптимистичных блокировок.</li>
        <li><strong>PostgreSQL Documentation — SELECT ... FOR UPDATE SKIP LOCKED</strong> — эффективный захват свободных слотов при высокой конкуренции.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive SVG Architecture */
    const nodes = {
      fan: {
        title: 'Покупатель (Браузер / Мобильное приложение)',
        latency: 'Вход в лобби заранее · Таймер оплаты 8 мин (в БД 10 мин)',
        role: 'Подключается к предстартовому лобби, получает место в очереди, после допуска выбирает места и оплачивает заказ.',
        failure: 'Массовое нажатие F5 в 09:59:59 создаёт лавину запросов; закрытие вкладки на этапе оплаты «замораживает» места до конца TTL.',
        mitigation: 'Обработка лобби на Edge без нагрузки на origin; явная кнопка «Отменить заказ» + автовозврат мест по истечении TTL.'
      },
      vwr: {
        title: 'Virtual Waiting Room (Edge / CDN)',
        latency: '10–30 мс на Edge PoP (0 RPS в origin от ожидающих)',
        role: 'Сглаживает пик в миллионы пользователей: проводит честную случайную жеребьёвку на старте, выпускает покупателей в зал с заданной скоростью и подписывает JWT-пропуск.',
        failure: 'Подделка или шаринг JWT-пропуска между ботами позволяет пролезть без очереди.',
        mitigation: 'Привязка подписанного токена к user_id + device fingerprint + одноразовое использование на checkout с коротким TTL (15 мин).'
      },
      gateway: {
        title: 'API Gateway (Проверка токена + Idempotency)',
        latency: '2–6 мс',
        role: 'Отбрасывает любые запросы к залу без валидного Waiting Room JWT, применяет rate limit на аккаунт и маршрутизирует чтение и запись в разные сервисы.',
        failure: 'Утечка прямого IP origin-сервера позволяет ботам обойти Edge Waiting Room.',
        mitigation: 'mTLS между CDN/Edge и Origin, сетевой allowlist IP провайдера Edge и обязательная криптографическая проверка подписи токена.'
      },
      seatcache: {
        title: 'Seatmap Read Cache (Bitmask / Redis / CDN)',
        latency: 'p99 < 15 мс (обновление раз в 1–2 с)',
        role: 'Отдаёт статус 50 000 мест компактной битовой маской (~6 КБ на весь стадион), полностью снимая read-нагрузку с Inventory DB.',
        failure: 'Рассинхронизация кэша показывает уже занятые места свободными (покупатели ловят 409 Conflict).',
        mitigation: 'Непрерывный поток обновлений из WAL/CDC (Debezium) с коалесцингом раз в 500–1000 мс и режимом Best Available для горячих секторов.'
      },
      botguard: {
        title: 'Anti-Bot / WAF / Verified Fan',
        latency: '< 5 мс на Edge',
        role: 'Фильтрует автоматические скрипты по TLS-отпечатку (JA3/JA4), поведенческим сигналам, репутации IP и предварительной верификации аккаунтов.',
        failure: 'Боты скупают 100% холдов (inventory hoarding) без реальной оплаты.',
        mitigation: 'Лимит 1 активный холд на аккаунт/устройство, предварительная регистрация и динамические челленджи на подозрительных сессиях.'
      },
      booking: {
        title: 'Booking & Hold Service',
        latency: 'p99 захвата места < 30 мс',
        role: 'Исполняет короткие ACID-транзакции захвата мест (с сортировкой seat_ids от deadlock), создаёт сессию оплаты в PSP и финализирует билеты по вебхуку.',
        failure: 'Держит открытую транзакцию во время внешнего вызова PSP — пул соединений БД кончается за секунды.',
        mitigation: 'Полное разделение: сначала короткий COMMIT статуса HELD в БД, и только после него — вызов PSP и ожидание оплаты.'
      },
      invdb: {
        title: 'Inventory DB (PostgreSQL ACID, Partition by event_id)',
        latency: '3–15 мс на условный UPDATE',
        role: 'Единственный источник правды по статусу каждого места (AVAILABLE / HELD / BOOKED). Гарантирует строго ноль двойных продаж.',
        failure: 'Высокая конкуренция за одни и те же популярные места вызывает lock contention и откат оптимистичных попыток.',
        mitigation: 'Waiting Room ограничивает входящие TPS до комфортных 200–500/с; ленивая проверка hold_expires_at в WHERE; SKIP LOCKED для автоподбора.'
      },
      psp: {
        title: 'PSP Gateway + Hold Expiry Sweeper',
        latency: 'Оплата 1–30 с (Auth → Capture) · Sweeper каждые 15 с',
        role: 'Проводит двухстадийную оплату (Authorize → проверка валидности hold в БД → Capture), шлёт вебхуки и подчищает просроченные холды для обновления карты зала.',
        failure: 'Вебхук оплаты приходит на 2 секунды позже истечения hold.',
        mitigation: 'Буфер 2 минуты между таймером на UI (8 мин) и реальным TTL в БД (10 мин) + автоматический Void/Refund, если место уже ушло.'
      }
    };

    const inspectorEl = rootEl.querySelector('#tmInspector');
    const svgNodes = rootEl.querySelectorAll('#tmArchWidget .svg-node');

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
    renderNode('fan');

    /* 2. Flash Sale & Virtual Waiting Room Simulator */
    const presets = {
      club: { fans: 50, seats: 2, admit: 1000, holdMin: 8, abandon: 15, avgTickets: 2 },
      arena: { fans: 500, seats: 20, admit: 3000, holdMin: 10, abandon: 20, avgTickets: 2 },
      stadium: { fans: 3000, seats: 50, admit: 4000, holdMin: 10, abandon: 20, avgTickets: 2 },
      disaster: { fans: 3000, seats: 50, admit: 60000, holdMin: 10, abandon: 25, avgTickets: 2 }
    };

    const tEls = {
      fans: rootEl.querySelector('#tmFans'),
      seats: rootEl.querySelector('#tmSeats'),
      admit: rootEl.querySelector('#tmAdmit'),
      holdMin: rootEl.querySelector('#tmHoldMin'),
      abandon: rootEl.querySelector('#tmAbandon'),
      avgTickets: rootEl.querySelector('#tmAvgTickets'),
      fansVal: rootEl.querySelector('#tmFansVal'),
      seatsVal: rootEl.querySelector('#tmSeatsVal'),
      admitVal: rootEl.querySelector('#tmAdmitVal'),
      holdMinVal: rootEl.querySelector('#tmHoldMinVal'),
      abandonVal: rootEl.querySelector('#tmAbandonVal'),
      avgTicketsVal: rootEl.querySelector('#tmAvgTicketsVal'),
      metrics: rootEl.querySelector('#tmMetrics'),
      verdict: rootEl.querySelector('#tmVerdict')
    };

    function recalcTm() {
      if (!tEls.fans) return;
      const fansK = Number(tEls.fans.value);
      const fans = fansK * 1000;
      const seatsK = Number(tEls.seats.value);
      const seats = seatsK * 1000;
      const admitPerMin = Number(tEls.admit.value);
      const holdMin = Number(tEls.holdMin.value);
      const abandonPct = Number(tEls.abandon.value);
      const avgTickets = Number(tEls.avgTickets.value);

      tEls.fansVal.textContent = fansK >= 1000 ? `${(fansK / 1000).toFixed(2).replace(/\.00$/, '')}M` : `${fansK}K`;
      tEls.seatsVal.textContent = `${seats.toLocaleString('ru-RU')} мест`;
      tEls.admitVal.textContent = `${admitPerMin.toLocaleString('ru-RU')} / мин`;
      tEls.holdMinVal.textContent = `${holdMin} мин`;
      tEls.abandonVal.textContent = `${abandonPct}%`;
      tEls.avgTicketsVal.textContent = `${avgTickets} бил.`;

      // Raw storm RPS without Waiting Room (each fan hits ~1 req / 4 sec)
      const rawStormRps = Math.round(fans / 4);
      // Controlled Booking DB write TPS (each admitted user attempts ~2 holds due to conflicts + 1 checkout)
      const dbWriteTps = Math.round((admitPerMin / 60) * 2.5);
      // Active concurrent users inside checkout flow
      const activeInside = Math.min(fans, Math.round(admitPerMin * (holdMin * 0.6)));
      // Total successful orders needed & recycled seats from abandoned carts
      const ordersToSellOut = Math.ceil(seats / avgTickets);
      const completionRate = 1 - abandonPct / 100;
      const admittedNeededToSellOut = Math.min(fans, Math.ceil(ordersToSellOut / completionRate));
      const sellOutMinutes = Math.max(1, Math.round(admittedNeededToSellOut / admitPerMin));
      const recycledSeats = Math.round(seats * (abandonPct / 100));
      const demandRatio = (fans * avgTickets) / seats;

      tEls.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Шторм на Edge (без очереди)</div>
          <div class="metric-value">${rawStormRps >= 1e6 ? (rawStormRps / 1e6).toFixed(2) + 'M' : Math.round(rawStormRps / 1000) + 'K'} RPS</div>
          <div class="metric-hint">спрос к предложению: ${demandRatio.toFixed(1)}×</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Пик записи в Inventory DB</div>
          <div class="metric-value" style="color: ${dbWriteTps > 1500 ? 'var(--rose)' : 'var(--emerald)'};">${dbWriteTps.toLocaleString('ru-RU')} TPS</div>
          <div class="metric-hint">с учётом ~2.5 попыток/конфликтов на чел.</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Время полной распродажи</div>
          <div class="metric-value">~${sellOutMinutes} мин</div>
          <div class="metric-hint">пока впустят ~${(admittedNeededToSellOut / 1000).toFixed(1)}K покупателей</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Покупателей внутри зала</div>
          <div class="metric-value">${activeInside.toLocaleString('ru-RU')}</div>
          <div class="metric-hint">одновременно на карте и оплате</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Возврат мест после TTL</div>
          <div class="metric-value">${recycledSeats.toLocaleString('ru-RU')} мест</div>
          <div class="metric-hint">вернутся в пул через ${holdMin} мин</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Размер битовой маски зала</div>
          <div class="metric-value">${(seats / 8 / 1024).toFixed(1)} КБ</div>
          <div class="metric-hint">1 бит/место в CDN-кэше карты</div>
        </div>
      `;

      const notes = [];
      if (dbWriteTps > 1500) {
        notes.push(`Опасно! Скорость пропуска ${admitPerMin.toLocaleString('ru-RU')}/мин создаёт <strong>${dbWriteTps} TPS</strong> на одном горячем event-шарде — начнутся lock timeouts и шторм 409 Conflict. Снизьте Admission Rate до 3 000–6 000 чел/мин.`);
      } else {
        notes.push(`Отличный баланс: Waiting Room погасил шторм ${Math.round(rawStormRps / 1000)}K RPS до спокойных <strong>${dbWriteTps} write TPS</strong> в PostgreSQL без риска падения базы.`);
      }
      if (holdMin >= 15) {
        notes.push(`TTL ${holdMin} мин слишком долгий: ${recycledSeats.toLocaleString('ru-RU')} брошенных мест будут «заморожены» четверть часа, задерживая реальных фанатов в очереди. Оптимум — 7–10 мин (+2 мин скрытый буфер).`);
      }

      tEls.verdict.innerHTML = `<strong>Архитектурный вердикт:</strong> ${notes.join(' ')}`;
    }

    ['fans', 'seats', 'admit', 'holdMin', 'abandon', 'avgTickets'].forEach((k) => {
      if (tEls[k]) tEls[k].addEventListener('input', recalcTm);
    });
    rootEl.querySelectorAll('#tmPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        tEls.fans.value = p.fans;
        tEls.seats.value = p.seats;
        tEls.admit.value = p.admit;
        tEls.holdMin.value = p.holdMin;
        tEls.abandon.value = p.abandon;
        tEls.avgTickets.value = p.avgTickets;
        recalcTm();
      });
    });
    recalcTm();

    /* 3. Accordion */
    rootEl.querySelectorAll('#tmTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Level Tabs */
    const lvlWidget = rootEl.querySelector('#tmLevels');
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
        q: '1. Почему нельзя удерживать билет на 10 минут с помощью открытой SQL-транзакции BEGIN ... SELECT FOR UPDATE до завершения оплаты?',
        options: [
          'PostgreSQL не поддерживает транзакции длиннее 5 секунд',
          'Потому что SELECT FOR UPDATE не защищает от двойной покупки',
          'Тысячи открытых транзакций мгновенно исчерпают пул соединений БД, заблокируют автовакуум (MVCC) и оборвутся при рестарте пода приложения',
          'Это запрещено стандартом PCI DSS'
        ],
        answer: 2,
        explanation: 'Длинные транзакции с ожиданием человека или внешнего API — антипаттерн. Правильно делать короткую (< 10 мс) транзакцию, ставящую статус HELD + hold_expires_at.'
      },
      {
        q: '2. Зачем в SQL-запросе захвата места добавляют условие OR (status = \'HELD\' AND hold_expires_at < NOW())?',
        options: [
          'Для ленивого освобождения: просроченная бронь мгновенно доступна для захвата, даже если фоновый cron-воркер очистки отстал или упал',
          'Чтобы ускорить чтение карты зала',
          'Чтобы продлить бронь старому пользователю',
          'Чтобы избежать использования индексов'
        ],
        answer: 0,
        explanation: 'Ленивая проверка времени в самой транзакции гарантирует корректность без жёсткой зависимости от точности фонового sweeper-воркера.'
      },
      {
        q: '3. Почему хранить 10-минутные холды ТОЛЬКО в Redis (SET NX EX 600) без проверки в транзакционной БД рискованно для билетов?',
        options: [
          'Redis слишком медленно обрабатывает SET NX',
          'Redis не поддерживает TTL больше 60 секунд',
          'Ключи Redis видны пользователям в браузере',
          'При асинхронной репликации и падении мастера Redis новый мастер может не знать о только что созданном ключе — два покупателя захватят одно место'
        ],
        answer: 3,
        explanation: 'Failover в Redis может потерять последние миллисекунды записей. На билетах с нулевой терпимостью к оверселлингу источником правды должна оставаться ACID-БД (а Waiting Room снижает поток до комфортных сотен TPS).'
      },
      {
        q: '4. Как предотвратить deadlock в БД, если пользователь A бронирует места [45, 46], а пользователь B в ту же миллисекунду — [46, 45]?',
        options: [
          'Запретить покупать больше 1 билета за заказ',
          'Всегда сортировать список seat_ids по возрастанию перед блокировкой строк в транзакции',
          'Перевести базу в уровень изоляции READ UNCOMMITTED',
          'Поставить Kafka перед PostgreSQL'
        ],
        answer: 1,
        explanation: 'Канонический порядок захвата ресурсов (от меньшего seat_id к большему) исключает циклический граф ожидания и полностью устраняет дедлоки.'
      },
      {
        q: '5. Банк прислал успешный вебхук оплаты через 10 минут 3 секунды, когда 10-минутная бронь уже истекла и место занял другой фанат. Какая связка защищает от двойной продажи?',
        options: [
          'Скрытый Grace Period (8 мин на UI vs 10 мин в БД) + двухстадийный платёж (Authorize → проверка hold в БД и перевод в BOOKED → Capture; при потере hold — Void/Refund)',
          'Выдать оба билета и надеяться, что кто-то не придёт',
          'Удалить запись о втором покупателе',
          'Увеличить таймаут HTTP на балансировщике до 20 минут'
        ],
        answer: 0,
        explanation: 'Буфер времени почти исключает такие случаи, а двухстадийный Auth/Capture (или автоматический возврат при неудачном условном UPDATE) гарантирует отсутствие оверселлинга даже при сбое банка.'
      },
      {
        q: '6. Зачем Virtual Waiting Room использует предстартовое лобби со случайным распределением очереди в 10:00:00 вместо чистого FIFO с 09:00?',
        options: [
          'Потому что Edge-серверы не умеют сортировать по времени',
          'Чтобы снизить размер JWT-токена',
          'Чтобы лишить ботов с точными атомными часами и быстрыми каналами преимущества первых 10 миллисекунд и дать честный шанс обычным фанатам',
          'Чтобы равномерно загрузить все сектора стадиона'
        ],
        answer: 2,
        explanation: 'При чистом FIFO в 10:00:00.000 первые 50 000 мест забирают автоматизированные боты за доли секунды. Случайная жеребьёвка среди пришедших заранее выравнивает шансы.'
      }
    ];

    const quizContainer = rootEl.querySelector('#tmQuizContainer');
    const quizReset = rootEl.querySelector('#tmQuizReset');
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
