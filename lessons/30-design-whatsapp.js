window.SD_LESSONS['30-design-whatsapp'] = {
  lead: 'Мессенджер уровня WhatsApp ломает привычный мир stateless HTTP: здесь сотни миллионов открытых TCP/WebSocket-соединений, маршрутизация между stateful-шлюзами, порядок сообщений без глобальных часов и сквозное шифрование E2EE.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements">Требования, границы задачи и оценка нагрузки</h2>
      <p>В отличие от новостной ленты, чат критичен к двусторонней доставке в реальном времени (<code>p99 &lt; 200 мс</code>), гарантии «ни одно отправленное сообщение не потеряется» (at-least-once с дедупликацией на клиенте) и корректному порядку реплик в диалоге. Добавим сюда миллионы одновременных WebSocket-подключений, индикаторы «в сети / печатает» и сквозное шифрование (E2EE), при котором сервер вообще не видит текст переписки.</p>

      <h3>Функциональные требования</h3>
      <ul>
        <li><strong>Чаты 1-на-1 и групповые чаты:</strong> мгновенная доставка текста и медиа-вложений (группы до 500–1 024 участников).</li>
        <li><strong>Статусы доставки:</strong> одна галочка (сервер принял), две серые (доставлено на устройство), две синие (прочитано).</li>
        <li><strong>Офлайн-доставка и синхронизация:</strong> сохранение и досылка сообщений при выходе получателя в сеть, поддержка нескольких устройств (телефон + десктоп/веб).</li>
        <li><strong>Присутствие (Presence):</strong> статус «онлайн / был в сети в 14:22» и индикатор «печатает...».</li>
        <li><strong>Сквозное шифрование (E2EE):</strong> сервер маршрутизирует и хранит только зашифрованные конверты (Signal Protocol).</li>
      </ul>

      <h3>Что выносим за скобки (Non-goals)</h3>
      <ul>
        <li>Голосовые и видеозвонки (WebRTC / TURN-реле — отдельный контур).</li>
        <li>Публичные каналы на 10 млн подписчиков (ближе к модели Twitter Pull / Broadcast, чем к E2EE-чатам).</li>
      </ul>

      <h3>Оценка масштаба (уровень WhatsApp / Discord)</h3>
      <p>Возьмём 500 млн DAU, 100 млн одновременных онлайн-соединений в пик, 50 млрд текстовых сообщений в сутки (средний размер 150 байт с метаданными, медиа грузится отдельно в S3 и в сообщении летит только зашифрованный URL + ключ расшифровки).</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Метрика</th>
              <th>Расчёт</th>
              <th>Архитектурный вывод</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Сообщений в секунду (средн. / пик ×3)</strong></td>
              <td class="mono">5×10<sup>10</sup> / 86 400 ≈ 580K msg/с · пик ~1.7M msg/с</td>
              <td>Экстремально write-heavy нагрузка (соотношение R:W близко к 1:1). Классический B-Tree задохнётся — нужен LSM-движок (ScyllaDB / Cassandra / HBase).</td>
            </tr>
            <tr>
              <td><strong>Stateful WebSocket-соединения</strong></td>
              <td class="mono">100M одновременных сокетов / 500K сокетов на сервер ≈ 200+ шлюзов</td>
              <td>Один настроенный сервер (Erlang/BEAM, Go, Rust) с тюнингом ядра Linux держит 500K–1M соединений (по ~10–20 КБ RAM на сокет ≈ 10–20 ГБ RAM).</td>
            </tr>
            <tr>
              <td><strong>Хранение истории (5 лет, модель Discord/Messenger)</strong></td>
              <td class="mono">5×10<sup>10</sup> × 150 Б ≈ 7.5 ТБ/день · 5 лет ≈ 13.7 ПБ raw (RF=3 ≈ 41 ПБ)</td>
              <td>В классическом WhatsApp история хранится на устройстве, а сервер держит только офлайн-очередь до 30 дней (~225 ТБ). В облачных чатах (Telegram/Discord) нужны петабайтные LSM-кластеры.</td>
            </tr>
            <tr>
              <td><strong>Реестр активных сессий</strong></td>
              <td class="mono">100M записей <code>user_id → gateway_id</code> × 64 Б ≈ 6.4 ГБ RAM</td>
              <td>Компактно помещается в небольшой кластер Redis с шардированием по <code>user_id</code>.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-schema">Протокол WebSocket, хранение по chat_id и порядок сообщений</h2>
      <p>В отличие от REST, клиент держит одно долгоживущее двунаправленное соединение (WebSocket поверх TLS или кастомный бинарный протокол поверх TCP/QUIC) с компактными Protobuf-фреймами.</p>

      <pre><code>// Клиент A отправляет сообщение (с клиентским client_msg_id для идемпотентности)
SendMessageFrame {
  chat_id: "c_98124",
  client_msg_id: "uuid-v4-from-device",
  ciphertext: &lt;Signal E2EE bytes&gt;,
  device_id: 2
}

// Сервер присваивает монотонный message_id внутри чата и подтверждает приём (1 галочка)
ServerAckFrame {
  client_msg_id: "uuid-v4-from-device",
  server_msg_id: 1894021955129004032,
  server_ts_ms: 1770001234567
}

// Получатель B при получении шлёт DeliveryReceipt (2 серые галочки), при открытии — ReadReceipt (2 синие)
ReceiptFrame { chat_id: "c_98124", up_to_msg_id: 1894021955129004032, type: DELIVERED | READ }</code></pre>

      <h3>Схема хранения истории: почему без Time Bucketing падает даже Cassandra</h3>
      <p>Если шардировать сообщения в Cassandra/ScyllaDB просто по <code>PRIMARY KEY ((chat_id), message_id)</code>, активная рабочая группа за 5 лет накопит миллионы сообщений в одной-единственной партиции размером в сотни мегабайт. Как показала команда Discord при переходе с Cassandra на ScyllaDB, такие гигантские партиции вызывают долгий GC, перекос дисков и таймауты чтения.</p>
      <p>Рабочее решение — <strong>составной ключ партиционирования с временным окном (Time Bucket)</strong>, например, по 10 дней или по месяцу:</p>

      <pre><code>-- ScyllaDB / Cassandra (облачная история, как в Discord)
CREATE TABLE messages (
  chat_id        BIGINT,
  bucket         INT,        -- floor(timestamp / 10_days), ограничивает размер партиции
  message_id     BIGINT,     -- Snowflake ID или пер-чатовый sequence (сортировка DESC)
  sender_id      BIGINT,
  client_msg_id  UUID,
  ciphertext     BLOB,
  PRIMARY KEY ((chat_id, bucket), message_id)
) WITH CLUSTERING ORDER BY (message_id DESC);

-- Офлайн-очередь недоставленных конвертов (для модели WhatsApp / Multi-device)
CREATE TABLE inbox_pending (
  recipient_user_id BIGINT,
  device_id         SMALLINT,
  message_id        BIGINT,
  chat_id           BIGINT,
  ciphertext        BLOB,
  PRIMARY KEY ((recipient_user_id, device_id), message_id)
) WITH default_time_to_live = 2592000; -- 30 дней</code></pre>

      <h3>Порядок сообщений в распределённом чате</h3>
      <p>На физические часы телефонов полагаться нельзя: у одного участника часы спешат на 3 минуты, и его ответ окажется «раньше» вопроса. Как навести порядок?</p>
      <ul>
        <li><strong>Для чатов 1-на-1 и небольших групп:</strong> порядок задаёт <strong>сервер</strong>, присваивая <code>Snowflake ID</code> (или per-chat монотонный <code>seq_id</code> на одном логическом акторе чата / партиции Kafka по <code>chat_id</code>). Так как все сообщения одного <code>chat_id</code> проходят через один сериализатор (или имеют Snowflake + <code>client_msg_id</code>), все устройства видят единый строгий порядок, а при сетевом повторе дубль отбрасывается по <code>client_msg_id</code>.</li>
        <li><strong>Защита от пропусков:</strong> если на чате ведётся монотонный <code>seq_id</code> (101, 102, 103), то клиент, получивший #103 после #101, мгновенно замечает «дырку» #102 и запрашивает синхронизацию диапазона.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура, состояния доставки и калькулятор WebSocket</h2>
      <p>На схеме ниже показан полный маршрут сообщения от клиента A до клиента B, находящегося на другом stateful-шлюзе, а также контуры офлайн-пушей, присутствия и E2EE-ключей. Интерактивный виджет ниже позволяет пошагово пройти жизненный цикл доставки и оценить нагрузку WebSocket-шлюзов.</p>

      <div class="widget-card" id="chatDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура WhatsApp / Messenger: Stateful-шлюзы, Fan-out и E2EE</div>
            <div class="widget-subtitle">Кликните по любому компоненту для разбора отказов и защиты</div>
          </div>
          <span class="badge badge-emerald">SLO Delivery: p99 &lt; 200 мс · 100M WebSockets</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 340" role="img" aria-label="Схема архитектуры мессенджера WhatsApp">
              <defs>
                <marker id="arrow-30" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <!-- Client A -> GW1 -> Router -> GW2 -> Client B -->
                <line class="svg-arrow" x1="98" y1="62" x2="140" y2="62" marker-end="url(#arrow-30)" />
                <line class="svg-arrow" x1="258" y1="62" x2="300" y2="62" marker-end="url(#arrow-30)" />
                <line class="svg-arrow" x1="422" y1="62" x2="470" y2="62" marker-end="url(#arrow-30)" />
                <line class="svg-arrow" x1="590" y1="62" x2="632" y2="62" marker-end="url(#arrow-30)" />
                <!-- Router -> Session Registry / Message Store / Group Fanout / Push -->
                <path class="svg-arrow" d="M 361 94 L 361 144" marker-end="url(#arrow-30)" />
                <path class="svg-arrow" d="M 336 94 L 336 122 L 199 122 L 199 144" marker-end="url(#arrow-30)" />
                <path class="svg-arrow" d="M 386 94 L 386 122 L 530 122 L 530 144" marker-end="url(#arrow-30)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 590 176 L 632 176" marker-end="url(#arrow-30)" stroke-dasharray="4 4" />
                <!-- Presence & Key Server -->
                <path class="svg-arrow" d="M 199 208 L 199 242" marker-end="url(#arrow-30)" />
                <path class="svg-arrow" d="M 55 94 L 55 274 L 300 274" marker-end="url(#arrow-30)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 686 94 L 686 274 L 632 274" marker-end="url(#arrow-30)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="clientA" tabindex="0">
                <rect x="10" y="30" width="88" height="64" rx="10" />
                <text class="node-label" x="54" y="57" text-anchor="middle">Клиент A</text>
                <text class="node-sub" x="54" y="75" text-anchor="middle">E2EE Encrypt</text>
              </g>

              <g class="svg-node" data-node="gw1" tabindex="0">
                <rect x="142" y="30" width="116" height="64" rx="10" />
                <text class="node-label" x="200" y="57" text-anchor="middle">Chat GW #1</text>
                <text class="node-sub" x="200" y="75" text-anchor="middle">500K WS sockets</text>
              </g>

              <g class="svg-node" data-node="router" tabindex="0">
                <rect x="302" y="30" width="120" height="64" rx="10" />
                <text class="node-label" x="362" y="57" text-anchor="middle">Msg Router</text>
                <text class="node-sub" x="362" y="75" text-anchor="middle">Seq + Fan-out</text>
              </g>

              <g class="svg-node" data-node="gw2" tabindex="0">
                <rect x="472" y="30" width="118" height="64" rx="10" />
                <text class="node-label" x="531" y="57" text-anchor="middle">Chat GW #2</text>
                <text class="node-sub" x="531" y="75" text-anchor="middle">Target Socket</text>
              </g>

              <g class="svg-node" data-node="clientB" tabindex="0">
                <rect x="634" y="30" width="106" height="64" rx="10" />
                <text class="node-label" x="687" y="57" text-anchor="middle">Клиент B</text>
                <text class="node-sub" x="687" y="75" text-anchor="middle">E2EE Decrypt</text>
              </g>

              <g class="svg-node" data-node="sessions" tabindex="0">
                <rect x="142" y="146" width="116" height="62" rx="10" />
                <text class="node-label" x="200" y="172" text-anchor="middle">Session Redis</text>
                <text class="node-sub" x="200" y="190" text-anchor="middle">user → GW_id</text>
              </g>

              <g class="svg-node" data-node="store" tabindex="0">
                <rect x="302" y="146" width="120" height="62" rx="10" />
                <text class="node-label" x="362" y="172" text-anchor="middle">ScyllaDB / Inbox</text>
                <text class="node-sub" x="362" y="190" text-anchor="middle">(chat_id, bucket)</text>
              </g>

              <g class="svg-node" data-node="offline" tabindex="0">
                <rect x="472" y="146" width="118" height="62" rx="10" />
                <text class="node-label" x="531" y="172" text-anchor="middle">Offline Queue</text>
                <text class="node-sub" x="531" y="190" text-anchor="middle">30d Pending</text>
              </g>

              <g class="svg-node" data-node="push" tabindex="0">
                <rect x="634" y="146" width="194" height="62" rx="10" />
                <text class="node-label" x="731" y="172" text-anchor="middle">Push Gateway (APNs/FCM)</text>
                <text class="node-sub" x="731" y="190" text-anchor="middle">Wake-up уведомления</text>
              </g>

              <g class="svg-node" data-node="presence" tabindex="0">
                <rect x="142" y="244" width="116" height="62" rx="10" />
                <text class="node-label" x="200" y="270" text-anchor="middle">Presence Svc</text>
                <text class="node-sub" x="200" y="288" text-anchor="middle">Lazy / Heartbeat</text>
              </g>

              <g class="svg-node" data-node="e2eeKeys" tabindex="0">
                <rect x="302" y="244" width="328" height="62" rx="10" />
                <text class="node-label" x="466" y="270" text-anchor="middle">E2EE Key Server (Signal X3DH Prekey Bundles)</text>
                <text class="node-sub" x="466" y="288" text-anchor="middle">Публичные ключи устройств, без приватных ключей</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="chatInspector"></div>
        </div>
      </div>

      <div class="widget-card" id="chatSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр доставки (галочки) и калькулятор шлюзов / группового Fan-out</div>
            <div class="widget-subtitle">Переключайте этапы доставки сообщения и оцените стоимость WebSocket + групп + Presence</div>
          </div>
          <span class="badge badge-accent">Chat State &amp; Scale Explorer</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" id="chatStateBar" role="tablist">
            <button type="button" class="tab-btn active" data-stage="0">1. Отправка (часики)</button>
            <button type="button" class="tab-btn" data-stage="1">2. Принято сервером (✓)</button>
            <button type="button" class="tab-btn" data-stage="2">3. Доставлено (✓✓ серые)</button>
            <button type="button" class="tab-btn" data-stage="3">4. Прочитано (✓✓ синие)</button>
            <button type="button" class="tab-btn" data-stage="4">5. Офлайн-получатель</button>
          </div>
          <div class="timeline-detail" id="chatStateDetail" style="margin-bottom: 20px;"></div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cOnlineM">Одновременных онлайн-пользователей (млн)</label>
                <span class="calc-field-val" id="cOnlineMVal"></span>
              </div>
              <input type="range" id="cOnlineM" min="1" max="200" step="1" value="100" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cGroupSize">Размер активной группы (участников)</label>
                <span class="calc-field-val" id="cGroupSizeVal"></span>
              </div>
              <input type="range" id="cGroupSize" min="2" max="5000" step="10" value="250" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cDevices">Среднее число устройств на пользователя (E2EE)</label>
                <span class="calc-field-val" id="cDevicesVal"></span>
              </div>
              <input type="range" id="cDevices" min="1" max="4" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="cHeartbeat">Интервал Presence Heartbeat (секунд)</label>
                <span class="calc-field-val" id="cHeartbeatVal"></span>
              </div>
              <input type="range" id="cHeartbeat" min="5" max="60" step="5" value="25" />
            </div>
          </div>

          <div class="calc-metrics" id="chatMetrics"></div>
          <div class="calc-verdict" id="chatVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="deep-dive">Глубокий разбор: группы, присутствие, мультиустройства и E2EE</h2>

      <h3>1. Групповые чаты и масштабирование Fan-out</h3>
      <p>Отправка в группу из 50 человек и в супергруппу на 5 000 человек работает по-разному:</p>
      <ul>
        <li><strong>Небольшие и средние группы (до ~500–1 024 участников, классический WhatsApp):</strong> сообщение один раз пишется в хранилище по <code>chat_id</code>, после чего <code>Group Fan-out Service</code> вычитывает список участников (кэшированный в Redis), группирует онлайн-получателей <strong>по их целевым шлюзам</strong> (например, 12 участников сидят на <code>GW #14</code> → шлём 1 батчевый RPC на <code>GW #14</code> вместо 12 отдельных!) и кладёт конверты в офлайн-очереди тем, кто не в сети.</li>
        <li><strong>Крупные сообщества (&gt; 1 000 участников, как в Discord/Telegram):</strong> рассылать статусы «доставлено/прочитано» и «печатает» от 5 000 человек каждому бессмысленно — это квадратичный взрыв <code>O(N²)</code>. На таких группах отключают индивидуальные чеки прочтения, используют Pub/Sub-подписку на комнату только для тех, у кого чат <strong>прямо сейчас открыт на экране</strong>, а остальных синхронизируют лениво при входе в чат (pull по <code>last_seen_seq</code>).</li>
      </ul>

      <h3>2. Индикаторы «онлайн» и «печатает» без шторма трафика</h3>
      <p>Наивная реализация — когда пользователь заходит в сеть, разослать событие <code>user_online</code> всем его 300 контактам. При 100 млн пользователей и нестабильном мобильном интернете (телефон постоянно теряет и возвращает 4G в лифтах и метро) это порождает десятки миллионов пустых broadcast-сообщений в секунду.</p>
      <p>Как делают в продакшене:</p>
      <ul>
        <li><strong>Гистерезис (grace period):</strong> если WebSocket оборвался, не объявляйте пользователя «офлайн» немедленно — подождите 15–30 секунд, вдруг он переподключится после выхода из тоннеля.</li>
        <li><strong>Подписка по требованию (Lazy Pull / Viewport Subscription):</strong> статус контакта запрашивается или подписывается, только когда вы реально открыли диалог с ним (или он виден в списке чатов на экране). Событие <code>typing...</code> эфемерно: оно вообще не пишется в БД, шлётся с клиентским throttle не чаще раза в 3–5 секунд и отбрасывается при любой перегрузке шлюза (Tier-2).</li>
      </ul>

      <h3>3. Сквозное шифрование (Signal Protocol) и мультиустройства</h3>
      <p>Как Алиса может написать Бобу зашифрованное сообщение, если Боб сейчас офлайн?</p>
      <ol>
        <li><strong>X3DH (Extended Triple Diffie-Hellman):</strong> когда телефон Боба регистрируется, он загружает на <code>Key Server</code> набор публичных ключей (Identity Key, Signed Prekey и пачку одноразовых One-Time Prekeys). Приватные ключи никогда не покидают телефон Боба.</li>
        <li>Алиса забирает с сервера публичный Prekey Bundle Боба, локально вычисляет общий секрет и отправляет зашифрованное сообщение. Сервер видит только <code>sender_id</code>, <code>recipient_id</code> и непрозрачный набор байтов.</li>
        <li><strong>Double Ratchet:</strong> на каждом новом сообщении ключи сессии «прокручиваются» вперёд (Forward Secrecy и Post-Compromise Security): компрометация одного ключа не позволяет расшифровать ни прошлую, ни будущую переписку.</li>
        <li><strong>Мультиустройства (до 4 связанных устройств в WhatsApp):</strong> раньше десктоп проксировал всё через телефон (если телефон разрядился — веб-чат умирал). В современной архитектуре каждое связанное устройство имеет собственную пару ключей Signal. В чате 1-на-1 клиент Алисы шифрует сообщение отдельно для каждого из N устройств Боба (client-side fan-out), а для больших групп используется протокол <strong>Sender Keys</strong>: отправитель один раз шифрует тело сообщения общим симметричным ключом группы, а сам ключ раздаёт участникам по защищённым парным каналам — это убирает шифрование тела в 500 копиях!</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="failures">Отказы, деградация и 5 продакшен-ловушек</h2>
      <p>Как система переживает сбои в stateful-инфраструктуре:</p>
      <ul>
        <li><strong>Падение одного Chat Gateway (500 000 пользователей разом):</strong> если все 500 000 телефонов попытаются переподключиться в ту же секунду, они положат балансировщики TLS и Auth-сервис. Клиенты обязаны использовать экспоненциальный backoff со случайным разбросом (full jitter: 1–30 с).</li>
        <li><strong>Потеря доставки при падении шлюза до отправки на клиент:</strong> клиент B шлёт явный ACK после записи в локальный SQLite. Пока сервер не получил ACK от устройства, сообщение не удаляется из <code>inbox_pending</code> и будет дослано при переподключении (дедупликация на клиенте по <code>server_msg_id</code>).</li>
        <li><strong>Перегрузка в новогоднюю ночь (×10 пик):</strong> автоматический load shedding отключает индикаторы <code>typing...</code>, статусы <code>online/last_seen</code> и генерацию превью ссылок, отдавая 100% CPU и сети под доставку текстовых сообщений (Tier-0).</li>
      </ul>

      <div class="accordion-list" id="chatTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Шторм переподключений (Reconnect Storm) при деплое Chat Gateway</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> вы перезапускаете 50 stateful-подов одновременно. 25 млн мобильных клиентов одновременно начинают TLS-рукопожатие, запрашивают авторизацию и синхронизацию пропущенных сообщений — база и Auth-сервис ложатся.</p>
            <p><strong>Защита:</strong> постепенный rolling-drain (закрывать по 5% соединений в секунду, посылая фрейм <code>GOAWAY</code> с рекомендованной случайной задержкой), плюс клиентский backoff с full jitter.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Устаревшие записи в Session Registry (фантомные сессии)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> Chat Gateway внезапно упал по питанию и не успел удалить 500 000 своих пользователей из Redis. Роутер продолжает слать туда сообщения, и они теряются или зависают по таймауту.</p>
            <p><strong>Защита:</strong> ставить короткий TTL на записи сессий (продлевается heartbeat-ами) + health-реестр живых шлюзов в etcd/Consul. Если целевой шлюз недоступен или отвечает «сокет не найден», роутер немедленно кладёт конверт в <code>inbox_pending</code> и шлёт Push (APNs/FCM).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Гигантская партиция в Cassandra для многолетнего группового чата</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> ключ <code>(chat_id)</code> без временного бакета собирает миллионы строк на одном узле. При чтении хвоста чата или compaction падает p99 всего кластера (известный постмортем Discord).</p>
            <p><strong>Защита:</strong> составной ключ <code>((chat_id, time_bucket), message_id)</code> с бакетом 10–30 дней, ограничивающий любую партицию десятками мегабайт.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Сортировка сообщений по часам клиента (Clock Skew)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> на телефоне пользователя время сбито на 5 минут назад. Все его ответы вставляются выше вопросов собеседника, превращая переписку в кашу.</p>
            <p><strong>Защита:</strong> авторитетный порядок всегда задаётся на сервере (Snowflake / per-chat <code>seq_id</code>). Клиентский timestamp годится лишь как временная метка до прихода <code>ServerAckFrame</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Недооценка цены E2EE при загрузке медиа в группах</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Проблема:</strong> если шифровать 10-мегабайтное видео индивидуально для каждого из 500 участников группы, отправитель вынужден загрузить 5 ГБ трафика.</p>
            <p><strong>Защита:</strong> клиент шифрует видео <strong>один раз</strong> случайным симметричным ключом AES-256, один раз загружает шифротекст в S3, а в E2EE-сообщении рассылает участникам лишь крошечный JSON (URL + ключ + SHA-256).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels">Сравнение ответов: L4 vs L5 vs L6</h2>
      <div class="widget-card" id="chatLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Грейдирование ответа на задачу WhatsApp / Messenger</div>
            <div class="widget-subtitle">Переключайте уровни для сравнения</div>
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
            <p><strong>Решение:</strong> клиент опрашивает сервер каждые 2 секунды через HTTP polling или открывает WebSocket к одному Node.js серверу; все сообщения лежат в PostgreSQL в таблице <code>messages</code>.</p>
            <p><strong>Пробелы:</strong> нет маршрутизации между сотнями stateful-шлюзов, PostgreSQL умрёт на 500K write QPS, не решены офлайн-доставка, статусы, группы и E2EE.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> учебный чат на 5 000 пользователей, но не распределённый мессенджер.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> пул stateful WebSocket-шлюзов, реестр сессий в Redis (<code>user_id → gateway_id</code>), хранение истории в Cassandra/HBase с шардированием по <code>chat_id</code>, офлайн-очередь + APNs/FCM, явные ACK для трёх статусов доставки, отдельный сервис Presence с heartbeat и грубое описание группового fan-out.</p>
            <p><strong>Сильные стороны:</strong> понимает stateful-маршрутизацию, выбор LSM-базы под write-heavy и развязку медиа через S3.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Для L6 нужны time bucketing, порядок без клиентских часов, защита от reconnect storm, lazy presence и механика Signal E2EE / Sender Keys.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Глубокая инженерия хранилища и шлюзов:</strong> <code>((chat_id, time_bucket), message_id)</code> против гигантских партиций, батчирование группового fan-out по целевым шлюзам, rolling drain + jitter против reconnect storm и серверная сериализация порядка с клиентской дедупликацией.</p>
            <p><strong>2. Контроль трафика Presence и деградация:</strong> гистерезис 15–30 с при разрывах мобильной связи, viewport-подписка вместо broadcast всем контактам, автоматическое отключение typing/presence в новогодние пики.</p>
            <p><strong>3. Реальное E2EE и мультиустройства:</strong> X3DH Prekey Bundles для офлайн-старта, Double Ratchet, Sender Keys для групп и однократное симметричное шифрование медиафайлов перед загрузкой в S3.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff+. Ответ охватывает физику сокетов, криптографические компромиссы и эксплуатацию.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по WhatsApp / Messenger</h2>
      <div class="widget-card" id="chatQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: распределённый мессенджер</div>
            <div class="widget-subtitle">6 практических развилок с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="chatQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="chatQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проработайте три инженерных вопроса по мессенджеру:</p>
      <ol>
        <li>Как реализовать поиск по истории сообщений в E2EE-мессенджере, если сервер не имеет права читать тексты? Где живёт поисковый индекс и как он синхронизируется при привязке нового ноутбука?</li>
        <li>Пользователь нажал «Удалить у всех» через 5 минут после отправки. Какие гонки возможны, если получатель в этот момент был офлайн, и как гарантировать удаление?</li>
        <li>Оцените, сколько памяти и сетевого трафика сэкономит переход на Sender Keys в группе на 500 человек при отправке 1 000 сообщений в день.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать решение</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Discord Engineering — «How Discord Stores Trillions of Messages» (2023)</strong> — переход с Cassandra на ScyllaDB, горячие партиции и time bucketing.</li>
        <li><strong>Signal Protocol Specifications (X3DH &amp; Double Ratchet)</strong> — криптографический фундамент E2EE в WhatsApp и Signal.</li>
        <li><strong>WhatsApp Engineering (Rick Reed, Erlang Factory) — «Scaling to Millions of Simultaneous Connections»</strong> — тюнинг FreeBSD/Linux и BEAM для миллионов сокетов на узел.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Diagram Inspector */
    const nodes = {
      clientA: {
        title: 'Клиент A (Отправитель)',
        latency: 'Локальное E2EE-шифрование < 2 мс',
        role: 'Генерирует client_msg_id, шифрует тело через Signal Double Ratchet (или Sender Keys), держит постоянный WebSocket и локальную БД SQLite.',
        failure: 'Потеря мобильной сети после отправки фрейма до получения ServerAck.',
        mitigation: 'Локальная очередь outbox и повторная отправка с тем же client_msg_id — сервер дедуплицирует дубль.'
      },
      gw1: {
        title: 'Chat Gateway #1 (Stateful WebSocket Server)',
        latency: 'p50: 1–3 мс · 500K–1M сокетов на хост',
        role: 'Держит открытые TCP/TLS-соединения, терминирует Protobuf-фреймы, обновляет TTL сессии в Redis и пробрасывает сообщения в Router.',
        failure: 'Внезапная перезагрузка шлюза сбрасывает 500 000 сокетов и вызывает Reconnect Storm.',
        mitigation: 'Постепенный graceful drain с фреймом GOAWAY и клиентский exponential backoff с full jitter.'
      },
      router: {
        title: 'Message Router & Fan-out',
        latency: 'p50: 3–10 мс',
        role: 'Присваивает серверный Snowflake / per-chat seq_id, сохраняет сообщение в хранилище, ищет шлюзы получателей в Session Redis и батчирует доставку по целевым шлюзам.',
        failure: 'Большая группа вызывает шторм последовательных RPC на сотни шлюзов.',
        mitigation: 'Группировка получателей по gateway_id (1 батч-RPC на шлюз) и отказ от push-рассылки для супергрупп > 1 000.'
      },
      gw2: {
        title: 'Chat Gateway #2 (Шлюз получателя)',
        latency: 'p50: 1–3 мс',
        role: 'Находит открытый сокет устройства B в локальной hash-таблице памяти и отправляет зашифрованный фрейм; ждёт DeliveryAck.',
        failure: 'Между поиском в Redis и отправкой клиент B успел отключиться.',
        mitigation: 'GW #2 возвращает ошибку NOT_CONNECTED, Router перекладывает конверт в Offline Queue и запускает Push.'
      },
      clientB: {
        title: 'Клиент B (Получатель)',
        latency: 'E2E < 200 мс (онлайн)',
        role: 'Дедуплицирует по server_msg_id, расшифровывает через Signal, сохраняет в локальный SQLite и отправляет DeliveryReceipt (2 серые галочки).',
        failure: 'Расхождение часов устройства ломает сортировку переписки.',
        mitigation: 'Сортировка строго по серверному server_msg_id / seq_id.'
      },
      sessions: {
        title: 'Session Registry (Redis Cluster)',
        latency: 'p50: 0.5–1.5 мс (~6–10 ГБ RAM)',
        role: 'Хранит отображение (user_id, device_id) → gateway_id с коротким TTL (60–90 с), продлеваемым heartbeat-ами.',
        failure: 'Упавший шлюз оставляет «призрачные» записи до истечения TTL.',
        mitigation: 'Проверка живого списка шлюзов в сервисе координации и мгновенный фолбэк в Offline Queue при ошибке доставки.'
      },
      store: {
        title: 'Message Store (ScyllaDB / Cassandra)',
        latency: 'p50: 3–8 мс · 1M+ write QPS',
        role: 'Хранит историю сообщений в LSM-таблице с составным ключом ((chat_id, time_bucket), message_id) без гигантских партиций.',
        failure: 'Перегруженный узел при чтении горячего группового чата.',
        mitigation: 'Time bucketing (10 дней) + request coalescing (как в Discord Data Services) для чтения свежих сообщений одной группы.'
      },
      offline: {
        title: 'Offline Pending Inbox (TTL 30 дней)',
        latency: 'Write 3–8 мс',
        role: 'Хранит зашифрованные конверты, пока устройство получателя не в сети; удаляет их после получения явного DeliveryAck.',
        failure: 'Зависший в офлайне на месяцы аккаунт копит миллионы непрочитанных групповых сообщений.',
        mitigation: 'Жёсткий TTL (30 дней) и лимит на число ожидающих сообщений в очереди (дальше клиент досинхронизируется по истории).'
      },
      push: {
        title: 'Push Gateway (APNs / FCM)',
        latency: '500 мс – 3 с (внешние платформы)',
        role: 'Будит свёрнутое iOS/Android приложение тихим или обычным пушом. При E2EE пуш не содержит открытый текст — приложение просыпается и расшифровывает локально.',
        failure: 'Троттлинг со стороны Apple/Google при шторме групповых сообщений.',
        mitigation: 'Коалесцирование пушей (collapse_key по chat_id): «5 новых сообщений в чате» вместо 5 отдельных пушей.'
      },
      presence: {
        title: 'Presence Service (Онлайн / Печатает)',
        latency: 'Tier-2 (сбрасывается при перегрузке)',
        role: 'Поддерживает статус last_seen с гистерезисом 15–30 с и подпиской только на открытые на экране диалоги.',
        failure: 'Broadcast при каждом моргании 4G перегружает сеть.',
        mitigation: 'Viewport-подписка, throttling typing раз в 3–5 с и load shedding в пики.'
      },
      e2eeKeys: {
        title: 'E2EE Key Distribution Server (X3DH)',
        latency: 'Вызывается только при старте новой сессии',
        role: 'Хранит публичные Identity Key, Signed Prekey и пачки One-Time Prekeys всех устройств пользователей для асинхронного старта Signal-сессии.',
        failure: 'Закончились одноразовые One-Time Prekeys у популярного пользователя.',
        mitigation: 'Клиент подливает новую пачку ключей при остатке < 20; в крайнем случае X3DH работает через Signed Prekey.'
      }
    };

    const inspectorEl = rootEl.querySelector('#chatInspector');
    const svgNodes = rootEl.querySelectorAll('#chatDiagramWidget .svg-node');
    function selectNode(key) {
      const n = nodes[key];
      if (!n || !inspectorEl) return;
      svgNodes.forEach((el) => el.classList.toggle('active', el.dataset.node === key));
      inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${n.title}</div>
          <span class="badge badge-accent">${n.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${n.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Точка отказа</div>
            <div>${n.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Защита</div>
            <div>${n.mitigation}</div>
          </div>
        </div>
      `;
    }
    svgNodes.forEach((el) => {
      el.addEventListener('click', () => selectNode(el.dataset.node));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectNode(el.dataset.node);
        }
      });
    });
    selectNode('clientA');

    /* 2. Delivery State Stepper + Gateway / Group Calculator */
    const stages = [
      {
        title: 'Этап 1: Отправка с устройства A (иконка часиков)',
        badge: 'Клиент → GW #1',
        desc: 'Клиент A генерирует UUID (client_msg_id), шифрует текст через Double Ratchet (для каждого устройства получателя или Sender Key в группе), сохраняет в локальный SQLite со статусом PENDING и отправляет Protobuf-фрейм в открытый WebSocket.'
      },
      {
        title: 'Этап 2: Принято и зафиксировано сервером (✓ одна галочка)',
        badge: 'GW #1 → Router → ScyllaDB',
        desc: 'Message Router присваивает серверный server_msg_id (Snowflake / per-chat seq_id), проверяет дедупликацию по client_msg_id, надёжно записывает конверт в хранилище (кворум W=2) и сразу шлёт клиенту A ServerAckFrame. Одна галочка означает: сообщение уже не потеряется, даже если телефон A сломается.'
      },
      {
        title: 'Этап 3: Доставлено на устройство B (✓✓ две серые галочки)',
        badge: 'Router → GW #2 → Клиент B',
        desc: 'Router находит в Session Redis активный шлюз GW #2 для устройства B и проталкивает конверт в сокет. Клиент B расшифровывает, записывает в локальный SQLite и отправляет DeliveryReceipt обратно через свой шлюз. Сервер удаляет конверт из pending-очереди и пересылает квитанцию клиенту A.'
      },
      {
        title: 'Этап 4: Прочитано получателем (✓✓ две синие галочки)',
        badge: 'Watermark ReadReceipt',
        desc: 'Когда пользователь B открывает диалог, клиент не шлёт 50 отдельных ReadReceipt на 50 сообщений — он отправляет один кумулятивный маркер (watermark) up_to_msg_id = 189402... Этот маркер обновляет состояние диалога и летит клиенту A.'
      },
      {
        title: 'Этап 5: Получатель B офлайн (Offline Inbox + Push)',
        badge: 'Pending Queue + APNs / FCM',
        desc: 'В Session Redis нет активного сокета устройства B (или GW #2 ответил NOT_CONNECTED). Конверт остаётся в inbox_pending (TTL 30 дней), а Push Service отправляет сжатый wake-up пуш через APNs/FCM. Как только B появляется в сети, он вычитывает очередь по порядку msg_id и присылает DeliveryReceipt.'
      }
    ];

    const stateDetailEl = rootEl.querySelector('#chatStateDetail');
    const stageBtns = rootEl.querySelectorAll('#chatStateBar .tab-btn');
    function renderStage(idx) {
      const s = stages[idx];
      if (!s || !stateDetailEl) return;
      stageBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.stage) === idx));
      stateDetailEl.innerHTML = `
        <div class="timeline-detail-head">
          <h4>${s.title}</h4>
          <span class="badge badge-emerald">${s.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${s.desc}</p>
      `;
    }
    stageBtns.forEach((b) => b.addEventListener('click', () => renderStage(Number(b.dataset.stage))));
    renderStage(0);

    const onlineEl = rootEl.querySelector('#cOnlineM');
    const groupEl = rootEl.querySelector('#cGroupSize');
    const devEl = rootEl.querySelector('#cDevices');
    const hbEl = rootEl.querySelector('#cHeartbeat');
    const metricsEl = rootEl.querySelector('#chatMetrics');
    const verdictEl = rootEl.querySelector('#chatVerdict');

    function recalcChat() {
      if (!onlineEl || !metricsEl) return;
      const onlineM = Number(onlineEl.value);
      const groupSize = Number(groupEl.value);
      const devices = Number(devEl.value);
      const hbSec = Number(hbEl.value);

      rootEl.querySelector('#cOnlineMVal').textContent = `${onlineM}M онлайн`;
      rootEl.querySelector('#cGroupSizeVal').textContent = `${groupSize} чел.`;
      rootEl.querySelector('#cDevicesVal').textContent = `${devices} устр.`;
      rootEl.querySelector('#cHeartbeatVal').textContent = `${hbSec} с`;

      const totalSockets = onlineM * 1e6 * devices;
      const gwCount = Math.max(2, Math.ceil(totalSockets / 500_000));
      const sessionRamGB = (totalSockets * 64) / (1024 ** 3);
      const hbQps = totalSockets / hbSec;
      // Без Sender Keys клиент шифрует сообщение (groupSize * devices) раз; с Sender Keys — 1 раз!
      const pairwiseEncrypts = (groupSize - 1) * devices;
      // При батчировании по шлюзам: максимум min(groupSize, gwCount) RPC на сообщение
      const batchedRpcs = Math.min(groupSize - 1, gwCount);

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Активных сокетов (с мультиустройствами)</div>
          <div class="metric-value">${(totalSockets / 1e6).toFixed(0)}M</div>
          <div class="metric-hint">~${gwCount} Chat Gateways по 500K WS</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Поток Presence Heartbeats</div>
          <div class="metric-value">${hbQps >= 1e6 ? (hbQps / 1e6).toFixed(2) + 'M/с' : Math.round(hbQps / 1e3) + 'K/с'}</div>
          <div class="metric-hint">каждые ${hbSec} с на каждый сокет</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">RAM под Session Registry</div>
          <div class="metric-value">${sessionRamGB.toFixed(1)} ГБ</div>
          <div class="metric-hint">карта (user, device) → GW_id</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">E2EE шифрований (Pairwise vs Sender Keys)</div>
          <div class="metric-value">${pairwiseEncrypts.toLocaleString('ru-RU')} → 1</div>
          <div class="metric-hint">на 1 сообщение в группе из ${groupSize} чел.</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Межсервисных RPC при Fan-out группы</div>
          <div class="metric-value">${batchedRpcs} батчей</div>
          <div class="metric-hint">вместо ${groupSize - 1} поштучных вызовов</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Режим доставки группы</div>
          <div class="metric-value" style="font-size: 14px;">${groupSize <= 1000 ? 'Push + Sender Keys' : 'Viewport Pull / PubSub'}</div>
          <div class="metric-hint">${groupSize <= 1000 ? 'индивидуальные чеки' : 'без O(N²) read-квитанций'}</div>
        </div>
      `;

      const notes = [];
      if (hbSec <= 10 && hbQps > 5e6) {
        notes.push(`Интервал heartbeat ${hbSec} с создаёт ${(hbQps / 1e6).toFixed(1)}M RPS только на пустые пинги! Увеличьте интервал до 25–30 с и обновляйте TTL при любом полезном фрейме.`);
      }
      if (groupSize > 1000) {
        notes.push(`Группа на ${groupSize} участников переходит границу push-модели: отключайте квитанции «прочитано» и рассылайте live-фреймы только тем, у кого открыт экран чата.`);
      } else if (groupSize >= 20) {
        notes.push(`Sender Keys сокращают число шифрований на телефоне отправителя с ${pairwiseEncrypts} до 1, а батчирование по целевым шлюзам уменьшает RPC до ${batchedRpcs}.`);
      }
      verdictEl.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ') || 'Параметры шлюзов, сессий и группового fan-out сбалансированы.'}`;
    }

    [onlineEl, groupEl, devEl, hbEl].forEach((el) => {
      if (el) el.addEventListener('input', recalcChat);
    });
    recalcChat();

    /* 3. Accordion */
    rootEl.querySelectorAll('#chatTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. L4/L5/L6 Tabs */
    const lvlWidget = rootEl.querySelector('#chatLevelsWidget');
    if (lvlWidget) {
      const btns = lvlWidget.querySelectorAll('.tab-btn');
      const panels = lvlWidget.querySelectorAll('.tab-panel');
      btns.forEach((b) => {
        b.addEventListener('click', () => {
          const id = b.dataset.tab;
          btns.forEach((x) => x.classList.toggle('active', x === b));
          panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === id));
        });
      });
    }

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Почему в облачном мессенджере уровня Discord для таблицы сообщений в Cassandra/ScyllaDB ключ партиционирования делают составным ((chat_id, time_bucket), message_id), а не просто (chat_id, message_id)?',
        options: [
          'Чтобы ограничить максимальный размер одной партиции в старых активных группах и избежать перекоса дисков, GC-пауз и таймаутов при чтении и compaction',
          'Cassandra не позволяет использовать BIGINT как ключ',
          'Чтобы шифровать сообщения по дате',
          'Чтобы отключить сортировку по времени'
        ],
        answer: 0,
        explanation: 'Без временного бакета (например, 10 дней) популярный чат за годы разрастается в одну гигантскую партицию на одном узле — это классический источник деградации LSM-кластеров.'
      },
      {
        q: '2. Телефон Алисы отправил сообщение, сеть оборвалась до получения ответа, и клиент сделал повторную отправку. Как не показать Бобу два одинаковых сообщения?',
        options: [
          'Сравнивать текст сообщения на сервере',
          'Запретить клиенту повторять отправку при ошибке сети',
          'Передавать уникальный client_msg_id (UUID) и дедуплицировать на сервере (и на клиенте получателя по server_msg_id)',
          'Ждать 60 секунд перед каждой отправкой'
        ],
        answer: 2,
        explanation: 'В E2EE сервер вообще не видит текст, а два разных шифротекста одного текста имеют разные байты. Идемпотентность строится только через client_msg_id.'
      },
      {
        q: '3. Пользователь A открыл чат с 80 новыми сообщениями от пользователя B. Как правильно отправить статус «прочитано» (две синие галочки)?',
        options: [
          'Отправить 80 отдельных HTTP-запросов на каждое сообщение',
          'Перечитать все 80 сообщений из БД заново',
          'Обновлять статус только при закрытии приложения',
          'Отправить один кумулятивный маркер (watermark): read_up_to = last_msg_id'
        ],
        answer: 3,
        explanation: 'Watermark (up_to_msg_id) сокращает трафик квитанций в десятки раз и гарантирует консистентный срез прочитанного.'
      },
      {
        q: '4. Один Chat Gateway, держащий 500 000 WebSocket-соединений, аварийно перезагрузился. Что защитит систему от каскадного падения в момент восстановления?',
        options: [
          'Немедленный синхронный реконнект всех 500 000 клиентов через 100 мс',
          'Экспоненциальный backoff со случайным разбросом (full jitter) на клиентах при переподключении, а при плановом деплое — постепенный drain с фреймом GOAWAY',
          'Отключение TLS на время восстановления',
          'Перевод всех клиентов на короткий HTTP polling раз в секунду'
        ],
        answer: 1,
        explanation: 'Синхронный реконнект полумиллиона клиентов создаёт шторм TLS-рукопожатий и запросов авторизации. Full jitter размазывает волну на 15–30 секунд.'
      },
      {
        q: '5. Как в WhatsApp реализована отправка 15-мегабайтного видео в E2EE-группу из 400 человек, чтобы не загружать 6 ГБ трафика с телефона?',
        options: [
          'Телефон один раз шифрует видео случайным ключом AES-256, один раз грузит шифротекст в S3, а в E2EE-сообщении передаёт группе только ссылку, ключ и контрольную сумму',
          'Для видео сквозное шифрование временно отключается',
          'Сервер сам сжимает и перешифровывает видео 400 раз',
          'Видео передаётся напрямую P2P без серверов'
        ],
        answer: 0,
        explanation: 'Однократное симметричное шифрование медиафайла + передача ключа внутри защищённого чат-сообщения сохраняет и E2EE, и экономию мобильного трафика.'
      },
      {
        q: '6. Почему нельзя просто рассылать событие «пользователь онлайн» всем 500 контактам при каждом подключении телефона?',
        options: [
          'WebSocket не умеет отправлять события присутствия',
          'Redis не хранит временные метки',
          'На мобильной сети телефоны постоянно переподключаются — это вызовет лавину пустых broadcast-сообщений O(N×M); вместо этого используют гистерезис 15–30 с и подписку только для открытых на экране чатов',
          'Это нарушает Signal Protocol'
        ],
        answer: 2,
        explanation: 'Гистерезис гасит кратковременные обрывы связи, а viewport-подписка гарантирует, что статус доставляется только тем, кто действительно смотрит на этот контакт.'
      }
    ];

    const quizContainer = rootEl.querySelector('#chatQuizContainer');
    const quizReset = rootEl.querySelector('#chatQuizReset');
    const quizState = {};
    function renderQuiz() {
      if (!quizContainer) return;
      const answered = Object.keys(quizState).length;
      const correct = Object.entries(quizState).filter(([i, c]) => quizData[Number(i)].answer === c).length;
      quizContainer.innerHTML =
        quizData
          .map((item, qIdx) => {
            const chosen = quizState[qIdx];
            const isAns = chosen !== undefined;
            const opts = item.options
              .map((o, oIdx) => {
                let cls = 'quiz-opt';
                if (isAns) {
                  if (oIdx === item.answer) cls += ' correct';
                  else if (oIdx === chosen) cls += ' wrong';
                }
                return `<button type="button" class="${cls}" data-q="${qIdx}" data-o="${oIdx}" ${isAns ? 'disabled' : ''}>${o}</button>`;
              })
              .join('');
            return `
              <div class="quiz-item">
                <div class="quiz-q">${item.q}</div>
                <div class="quiz-options">${opts}</div>
                <div class="quiz-feedback ${isAns ? 'visible' : ''}">
                  <strong>${isAns && chosen === item.answer ? 'Верно.' : 'Не совсем.'}</strong> ${item.explanation}
                </div>
              </div>`;
          })
          .join('') +
        `<div class="quiz-score-bar"><span>Отвечено: ${answered} / ${quizData.length}</span><span>Верных решений: ${correct} / ${quizData.length}</span></div>`;

      quizContainer.querySelectorAll('.quiz-opt:not([disabled])').forEach((btn) => {
        btn.addEventListener('click', () => {
          quizState[Number(btn.dataset.q)] = Number(btn.dataset.o);
          renderQuiz();
        });
      });
    }
    if (quizReset) {
      quizReset.addEventListener('click', () => {
        Object.keys(quizState).forEach((k) => delete quizState[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 6. Practice Notes Button */
    const notesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const toggle = document.getElementById('notesToggleBtn');
        if (toggle) toggle.click();
      });
    }
  }
};
