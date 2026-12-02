window.SD_LESSONS['17-distributed-messaging-queue'] = {
  lead: 'Точечная очередь (SQS, RabbitMQ) и распределённый append-only лог (Kafka, Pulsar) решают разные классы задач. Путаница между ними приводит либо к простоям консьюмеров и блокировке партиций, либо к потере порядка и невозможности переиграть события.',
  html: `
    <section class="lesson-section">
      <h2 id="queue-vs-log">Point-to-Point очередь против партиционированного лога</h2>
      <p>На собеседованиях кандидаты часто говорят «поставим очередь — Kafka или RabbitMQ» как синонимы. Внутреннее устройство у них противоположное, и выбор напрямую задаёт масштабирование, порядок сообщений и работу со сбоями.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Свойство</th>
              <th>Очередь задач (RabbitMQ, AWS SQS)</th>
              <th>Распределённый лог (Apache Kafka, Redpanda)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Модель хранения</strong></td>
              <td>Сообщение удаляется из очереди сразу после подтверждения (<code>ACK</code>) консьюмером</td>
              <td>Неизменяемый append-only лог на диске; сообщения хранятся по retention (например, 7 дней)</td>
            </tr>
            <tr>
              <td><strong>Отслеживание прогресса</strong></td>
              <td>Брокер хранит состояние каждого сообщения (in-flight, visibility timeout, retries)</td>
              <td>Консьюмер-группа хранит только один указатель — <code>offset</code> на партицию</td>
            </tr>
            <tr>
              <td><strong>Параллелизм консьюмеров</strong></td>
              <td>Любое число воркеров разбирает одну очередь (competing consumers)</td>
              <td>Ограничен числом партиций (<code>active ≤ partitions</code>); 1 партиция = максимум 1 консьюмер в группе</td>
            </tr>
            <tr>
              <td><strong>Независимые подписчики и Replay</strong></td>
              <td>Нужны отдельные копии очередей (fanout exchange); прочитать прошлое после ACK нельзя</td>
              <td>Десятки независимых consumer groups читают один топик со своей скоростью и могут откатить offset назад</td>
            </tr>
            <tr>
              <td><strong>Обработка долгой / битой задачи</strong></td>
              <td>Естественно: <code>NACK</code> одного сообщения не тормозит соседние задачи в очереди</td>
              <td>Зависшее сообщение на offset 42 блокирует всю партицию (Head-of-Line Blocking), пока не уйдёт в retry/DLQ</td>
            </tr>
            <tr>
              <td><strong>Пропускная способность</strong></td>
              <td>Десятки тысяч msg/s на очередь (упирается в метаданные каждого сообщения)</td>
              <td>Сотни тысяч — миллионы msg/s на кластер за счёт последовательного I/O и zero-copy</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="disk-zerocopy">Физика высокой скорости: Sequential I/O, Page Cache и Zero-Copy</h2>
      <p>Как Kafka на обычных дисках и JVM перекачивает гигабайты в секунду быстрее систем, которые держат очереди в памяти? Секрет в трёх низкоуровневых приёмах работы с ядром Linux. Кликните по узлам схемы ниже, чтобы разобрать путь байтов от продюсера до консьюмера.</p>

      <div class="widget-card" id="mqArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Путь сообщения в партиционированном логе (Zero-Copy &amp; ISR)</div>
            <div class="widget-subtitle">Кликните по любому компоненту, чтобы увидеть системные вызовы и точки отказа</div>
          </div>
          <span class="badge badge-emerald">Sequential I/O + sendfile()</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 230" role="img" aria-label="Архитектура записи, репликации ISR и zero-copy чтения в Kafka">
              <defs>
                <marker id="arrowhead-17" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="126" y1="82" x2="170" y2="82" marker-end="url(#arrowhead-17)" />
                <line class="svg-arrow" x1="336" y1="82" x2="386" y2="82" marker-end="url(#arrowhead-17)" />
                <line class="svg-arrow" x1="538" y1="82" x2="586" y2="82" marker-end="url(#arrowhead-17)" />
                <path class="svg-arrow" d="M 253 120 L 253 162" marker-end="url(#arrowhead-17)" />
                <path class="svg-arrow" d="M 660 120 L 660 162" marker-end="url(#arrowhead-17)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-mq-node="producer" tabindex="0">
                <rect x="10" y="44" width="116" height="76" rx="10" />
                <text class="node-label" x="68" y="75" text-anchor="middle">Producer</text>
                <text class="node-sub" x="68" y="94" text-anchor="middle">Batch · acks=all</text>
              </g>

              <g class="svg-node" data-mq-node="leader" tabindex="0">
                <rect x="174" y="44" width="162" height="76" rx="10" />
                <text class="node-label" x="255" y="75" text-anchor="middle">Leader Partition</text>
                <text class="node-sub" x="255" y="94" text-anchor="middle">OS Page Cache · Log</text>
              </g>

              <g class="svg-node" data-mq-node="isr" tabindex="0">
                <rect x="174" y="164" width="162" height="54" rx="9" />
                <text class="node-label" x="255" y="188" text-anchor="middle">Follower ISR (×2)</text>
                <text class="node-sub" x="255" y="205" text-anchor="middle">min.insync.replicas=2</text>
              </g>

              <g class="svg-node" data-mq-node="zerocopy" tabindex="0">
                <rect x="390" y="44" width="148" height="76" rx="10" />
                <text class="node-label" x="464" y="75" text-anchor="middle">sendfile() DMA</text>
                <text class="node-sub" x="464" y="94" text-anchor="middle">Zero-Copy → NIC</text>
              </g>

              <g class="svg-node" data-mq-node="consumer" tabindex="0">
                <rect x="590" y="44" width="144" height="76" rx="10" />
                <text class="node-label" x="662" y="75" text-anchor="middle">Consumer Group</text>
                <text class="node-sub" x="662" y="94" text-anchor="middle">Offset + Idempotent</text>
              </g>

              <g class="svg-node" data-mq-node="dlq" tabindex="0">
                <rect x="590" y="164" width="144" height="54" rx="9" />
                <text class="node-label" x="662" y="188" text-anchor="middle">Retry / DLQ Topic</text>
                <text class="node-sub" x="662" y="205" text-anchor="middle">Poison Pill Isolation</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="mqArchInspector"></div>
        </div>
      </div>

      <ul>
        <li><strong>Последовательная запись на диск (Sequential Append):</strong> даже на вращающемся HDD последовательная запись даёт сотни МБ/с (на NVMe — гигабайты в секунду), сопоставимо со случайным доступом в RAM.</li>
        <li><strong>Linux Page Cache вместо огромной JVM Heap:</strong> Kafka выделяет под JVM всего 4–6 ГБ памяти, а остальные 58 ГБ оставляет операционной системе. Продюсер пишет батч в Page Cache, и консьюмеры (догоняющие в реальном времени) читают данные прямо из горячего Page Cache без обращения к диску и без GC-пауз JVM.</li>
        <li><strong>Zero-Copy (<code>sendfile</code>):</strong> при обычной отправке файла данные копируются 4 раза (диск → kernel buffer → user space JVM → socket buffer → NIC) с 4 переключениями контекста. Системный вызов <code>sendfile()</code> передаёт данные напрямую из Page Cache в буфер сетевой карты через DMA, полностью минуя user space (2 копирования, без нагрузки на CPU/GC).</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="mq-simulator">Симулятор пропускной способности: партиции, консьюмеры и Hot Partition</h2>
      <p>Частая авария в продакшене: очередь растёт, команда масштабирует Deployment с 8 до 32 подов консьюмеров, а лаг вообще не падает. Поиграйте с числом партиций, подов, временем обработки и перекосом ключей ниже, чтобы увидеть математику параллелизма в Kafka и сравнить её с SQS/RabbitMQ.</p>

      <div class="widget-card" id="mqSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор партиций, лага и перекоса нагрузки</div>
            <div class="widget-subtitle">Проверьте баланс входящего потока и мощности консьюмеров</div>
          </div>
          <span class="badge badge-emerald" id="mqHealthBadge">Лаг стабилен</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="mqPresets">
            <button type="button" class="preset-btn active" data-mqp="healthy">Сбалансированный топик (12 пар.)</button>
            <button type="button" class="preset-btn" data-mqp="overpods">Лишние поды (32 пода &gt; 8 пар.)</button>
            <button type="button" class="preset-btn" data-mqp="hot">Hot Partition (35% на 1 ключе)</button>
            <button type="button" class="preset-btn" data-mqp="heavy">Тяжёлая обработка 40 мс (SQS vs Kafka)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="mqInRate">Входящий поток (сообщений/с)</label>
                <span class="calc-field-val" id="mqInRateVal">10 000/с</span>
              </div>
              <input type="range" id="mqInRate" min="500" max="100000" step="500" value="10000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="mqPartitions">Число партиций топика (Kafka)</label>
                <span class="calc-field-val" id="mqPartitionsVal">12</span>
              </div>
              <input type="range" id="mqPartitions" min="1" max="64" step="1" value="12" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="mqConsumers">Число подов-консьюмеров</label>
                <span class="calc-field-val" id="mqConsumersVal">12</span>
              </div>
              <input type="range" id="mqConsumers" min="1" max="64" step="1" value="12" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="mqProcMs">Время обработки 1 сообщения (мс / поток)</label>
                <span class="calc-field-val" id="mqProcMsVal">1.0 мс</span>
              </div>
              <input type="range" id="mqProcMs" min="0.2" max="50" step="0.2" value="1.0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="mqMsgKb">Средний размер сообщения (КБ)</label>
                <span class="calc-field-val" id="mqMsgKbVal">2 КБ</span>
              </div>
              <input type="range" id="mqMsgKb" min="0.5" max="32" step="0.5" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label>Распределение ключей партиционирования</label>
                <span class="calc-field-val" id="mqSkewVal">Равномерное</span>
              </div>
              <div style="display: flex; gap: 8px; margin-top: 2px;">
                <button type="button" class="preset-btn active" data-skew="even">Равномерное</button>
                <button type="button" class="preset-btn" data-skew="hot">Hot Key (35% трафика)</button>
              </div>
            </div>
          </div>

          <div class="calc-metrics" id="mqSimMetrics"></div>
          <div class="calc-verdict" id="mqSimVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="delivery-poison">Гарантии доставки, Visibility Timeout и Poison Pills</h2>

      <h3>Три семантики доставки — и почему в реальности строят Effectively-Once</h3>
      <ul>
        <li><strong>At-Most-Once:</strong> консьюмер коммитит offset (или шлёт ACK) <em>до</em> обработки, либо продюсер шлёт <code>acks=0</code>. Быстро, но при падении пода сообщение теряется навсегда. Годится только для телеметрии и некритичных метрик.</li>
        <li><strong>At-Least-Once:</strong> продюсер ретраит до <code>acks=all</code>, консьюмер коммитит offset <em>после</em> записи результата. Сообщения не теряются, но при обрыве связи перед коммитом offset сообщение придёт повторно — <strong>дубликаты гарантированно случаются</strong>.</li>
        <li><strong>Effectively-Once (в продакшене):</strong> в распределённой сети с внешними побочными эффектами (вызов банка, отправка письма, запись в PostgreSQL) чистой «магической» exactly-once доставки по сети не существует. Её собирают из двух половин: <strong>At-Least-Once доставка + идемпотентный потребитель</strong> (таблица <code>processed_events(event_id PRIMARY KEY)</code> в той же транзакции БД, что и бизнес-изменение). Транзакционный API Kafka (<code>enable.idempotence=true</code> + <code>isolation.level=read_committed</code>) работает end-to-end только для конвейеров <em>Kafka → Kafka</em>.</li>
      </ul>

      <h3>Visibility Timeout, Heartbeats и Poison Pills (DLQ)</h3>
      <p><strong>В SQS / RabbitMQ:</strong> когда воркер берёт задачу, она не удаляется, а становится невидимой другим воркерам на <strong>Visibility Timeout</strong> (например, 30 с). Если задача выполняется 45 секунд, а воркер не продлевает аренду (heartbeat), на 31-й секунде очередь выдаст эту же задачу <em>второму воркеру параллельно</em>. Если же задача стабильно роняет воркер (битый JSON, баг парсера — <strong>Poison Pill</strong>), после <code>maxReceiveCount</code> (обычно 3–5 попыток) брокер автоматически перекладывает её в <strong>Dead Letter Queue (DLQ)</strong>, не останавливая очередь.</p>
      <p><strong>В Kafka:</strong> бесконечный синхронный ретрай битого сообщения внутри консьюмера останавливает всю партицию. Правильный паттерн (Uber / Confluent <strong>Non-Blocking Retries</strong>): при временной ошибке событие публикуется в топик <code>orders.retry.1m</code> → <code>orders.retry.10m</code>, а после исчерпания попыток уходит в <code>orders.dlq</code> с заголовками стектрейса и исходным offset, чтобы основная партиция продолжала движение.</p>

      <h3>Ребалансировка консьюмеров: Eager против Cooperative</h3>
      <p>Когда в consumer group добавляется или падает под, Kafka перераспределяет партиции (rebalance). Старый протокол (<em>Eager Rebalance</em>) останавливал <strong>всех</strong> консьюмеров группы (stop-the-world), отбирал все партиции и раздавал их заново — на 500 партициях это замораживало обработку на 10–30 секунд. Современные <code>CooperativeStickyAssignor</code> и новый протокол <strong>KIP-848</strong> (Kafka 3.7+/4.0) переносят только затронутые партиции инкрементально, не останавливая остальных воркеров.</p>

      <div class="widget-card" id="mqLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Обработка 60k заказов/с: строгий порядок статусов одного заказа, отсутствие потерь и отправка вебхуков внешним партнёрам»</div>
          </div>
          <span class="badge badge-violet">Kafka + Очереди + DLQ</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> сервис заказов пишет в PostgreSQL и сразу шлёт событие в Kafka с <code>enable.auto.commit=true</code>. Консьюмер читает событие и синхронно шлёт HTTP-вебхук партнёру с 5 ретраями.</p>
            <p><strong>Что сломается:</strong> проблема dual write (потеря событий при падении после коммита в БД); <code>auto.commit</code> подтверждает offset до реальной доставки (потеря данных); тормозящий вебхук одного партнёра (таймаут 10 с × 5 ретраев = 50 с) остановит всю партицию Kafka и вызовет бесконечную ребалансировку.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> смешение быстрого событийного лога с медленными внешними вызовами и потеря гарантий доставки.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> Transactional Outbox / Debezium для надёжной публикации из БД в Kafka (<code>acks=all</code>, <code>min.insync.replicas=2</code>), ключ партиционирования <code>order_id</code> (гарантия порядка статусов заказа), ручной коммит offset после идемпотентной обработки и вынос битых сообщений в DLQ.</p>
            <p><strong>Что ещё уязвимо:</strong> медленный партнёрский вебхук всё ещё сидит на той же партиции, где едут события быстрых партнёров (noisy neighbor), не продумана стратегия переотправки с backoff и нет плана разбора DLQ.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Надёжная запись, порядок по order_id и идемпотентность на месте.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет шину доменных событий и контур доставки вебхуков.</strong> Доменные события заказов идут по Kafka (партиционирование по <code>order_id</code>, быстрая идемпотентная обработка внутри контура за 2 мс). Отправка внешних вебхуков вынесена в отдельный сервис доставки с <strong>очередями по тирам/партнёрам</strong> (SQS / non-blocking retry topics с экспоненциальным backoff и circuit breaker на упавшего партнёра), чтобы один медленный партнёр не блокировал чужие заказы.</p>
            <p><strong>2. Настраивает точные параметры отказоустойчивости и ребалансировки.</strong> <code>RF=3</code> по трём AZ, <code>acks=all</code> + <code>min.insync.replicas=2</code> + <code>unclean.leader.election.enable=false</code>, <code>enable.idempotence=true</code>; на консьюмерах — <code>CooperativeStickyAssignor</code> / KIP-848, <code>max.poll.records</code> согласован с <code>max.poll.interval.ms</code>, алерты на <em>consumer lag в секундах</em> (не только в штуках) и на размер DLQ.</p>
            <p><strong>3. Продумывает эксплуатацию DLQ и эволюцию схем.</strong> Схемы событий валидируются через Schema Registry (Protobuf/Avro, backward-совместимость), а для DLQ сразу написан инструмент безопасного переигрывания (replay tool с rate limit), чтобы после фикса бага не залить 500 000 старых сообщений в прод одной пачкой.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Изоляция шумных соседей, точная конфигурация ISR, эволюция контрактов и эксплуатация DLQ.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mq-traps">5 производственных ловушек очередей и Kafka</h2>
      <div class="accordion-list" id="mqTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Шторм ребалансировок из-за превышения max.poll.interval.ms</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> консьюмер забрал пачку из 500 сообщений (<code>max.poll.records=500</code>). Обработка каждого замедлилась до 1 секунды (500 с суммарно &gt; <code>max.poll.interval.ms=300s</code>). Координатор решает, что под завис, выкидывает его из группы, запускает rebalance и отдаёт ту же пачку другому поду — тот тоже не успевает. Группа входит в вечный цикл переобработки одних и тех же сообщений.</p>
            <p><strong>Защита:</strong> снижайте <code>max.poll.records</code> (например, до 50–100) под худшее время обработки батча, следите за таймаутами внешних вызовов и выносите долгие задачи в отдельные пулы/очереди.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Потеря подтверждённых сообщений при acks=1 или unclean leader election</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при <code>acks=1</code> лидер подтвердил запись продюсеру сразу из своего Page Cache и тут же упал до репликации на фолловеров. Новый лидер не имеет этих сообщений — данные потеряны, хотя продюсер получил 200 OK.</p>
            <p><strong>Защита:</strong> для критичных топиков всегда ставьте <code>replication.factor=3</code>, <code>min.insync.replicas=2</code>, <code>acks=all</code> и <code>unclean.leader.election.enable=false</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Кладбище DLQ»: очередь ошибок есть, но её никто не читает</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> после выката баговой схемы все события заказов тихо улетали в DLQ в течение трёх дней. Алертов на DLQ не было, а retention стоял 72 часа — к моменту обнаружения сообщения удалились.</p>
            <p><strong>Защита:</strong> на DLQ нужен более длинный retention (14–30 дней), мгновенный алерт на рост числа сообщений в DLQ и готовый скрипт контролируемого реплея.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Слишком много партиций на одном брокере Kafka</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> команда создаёт по 200 партиций «на вырост» на каждый мелкий топик. На брокере скапливается 15 000 партиций: растут дескрипторы открытых файлов, диск фрагментируется множеством параллельных записей, а при падении одного брокера выбор новых лидеров занимает десятки секунд.</p>
            <p><strong>Защита:</strong> держите до 2 000–4 000 партиций на брокер (в KRaft-кластерах потолок выше, чем в старом ZooKeeper, но I/O диска и память буферов продюсера всё равно растут с числом партиций); рассчитывайте число партиций от пикового трафика и скорости консьюмера с запасом ×2–3.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Разбухание очереди в RabbitMQ и падение пропускной способности (Paging)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> консьюмеры упали на 3 часа, в классической очереди RabbitMQ накопилось 10 млн сообщений. Когда RAM подходит к водяному знаку, брокер начинает сбрасывать сообщения на диск (paging) и блокирует продюсеров; пропускная способность падает в 10 раз.</p>
            <p><strong>Защита:</strong> в RabbitMQ используйте Quorum Queues (или Lazy Queues) и ставьте верхний лимит длины (<code>x-max-length</code> / backpressure); если система регулярно держит многочасовые бэклоги на миллионы сообщений, берите Kafka.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mq-quiz">Проверка решений: 6 сценариев по очередям и Kafka</h2>
      <div class="widget-card" id="mqQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по RabbitMQ, SQS и Kafka</div>
            <div class="widget-subtitle">6 производственных задач с разбором</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="mqQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="mqQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="mq-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проверьте самую нагруженную очередь или Kafka-топик в вашем проекте:</p>
      <ol>
        <li>Нужен ли вам здесь именно распределённый лог (replay, несколько consumer groups, порядок по ключу) или достаточно точечной очереди задач (SQS/RabbitMQ)?</li>
        <li>Сколько партиций у топика и сколько подов-консьюмеров его читают? Нет ли простаивающих подов или горячего ключа, который вешает одну партицию?</li>
        <li>Что произойдёт, если одно сообщение окажется битым (Poison Pill) и если консьюмер обработает одно и то же сообщение дважды (идемпотентность)?</li>
        <li>Какие настройки <code>acks</code>, <code>min.insync.replicas</code> и <code>max.poll.records</code> стоят сейчас в продакшене?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="mqPracticeNotesBtn">Открыть заметки для аудита брокера</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Jay Kreps — «The Log: What every software engineer should know about real-time data's unifying abstraction» (2013)</strong> — фундаментальное эссе о том, почему append-only лог стал основой современной обработки данных.</li>
        <li><strong>Apache Kafka Documentation &amp; KIP-848</strong> — устройство репликации ISR, zero-copy (<code>sendfile</code>), Page Cache и протокол нового поколения ребалансировки.</li>
        <li><strong>Uber Engineering — «Reliable Reprocessing and Dead Letter Queues with Apache Kafka»</strong> — паттерн неблокирующих retry-топиков и DLQ.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Zero-Copy & Partitioned Log SVG Inspector */
    const mqNodes = {
      producer: {
        title: 'Producer (Батчинг, сжатие и идемпотентность)',
        latency: '2–8 мс (acks=all, linger.ms=5, compression=zstd/lz4)',
        role: 'Склеивает сообщения в сжатые батчи по партициям, выбирает партицию по хешу ключа (например, order_id) и присваивает порядковые номера (PID + seq) для исключения дублей при ретраях.',
        failure: 'Отправка по одному сообщению без батчинга убивает пропускную способность; acks=1 теряет подтверждённые записи при падении лидера.',
        mitigation: 'acks=all, enable.idempotence=true, linger.ms=5–10 мс, compression.type=lz4/zstd.'
      },
      leader: {
        title: 'Leader Partition (Append-Only Log + Linux Page Cache)',
        latency: 'Последовательная запись ~0.1–0.5 мс в Page Cache ОС',
        role: 'Дописывает батч в конец активного сегментного файла партиции и выдаёт монотонный offset. Почти вся RAM брокера отдана Linux Page Cache (JVM heap всего 4–6 ГБ).',
        failure: 'Один горячий ключ партиционирования забивает конкретную партицию и её брокера; избыток партиций (> 4000 на брокер) фрагментирует I/O.',
        mitigation: 'Контроль скоса ключей (соль/композитный ключ там, где строгий порядок не нужен), мониторинг размера партиций и пропускной способности диска.'
      },
      isr: {
        title: 'Follower ISR (In-Sync Replicas)',
        latency: '+1–3 мс на кросс-AZ репликацию внутри региона',
        role: 'Фолловеры непрерывно вычитывают батчи у лидера. Сообщение считается закоммиченным (High Watermark), когда его записали все узлы из ISR (минимум min.insync.replicas=2).',
        failure: 'Если RF=3, min.insync.replicas=2, и упали сразу 2 брокера (или 2 AZ), продюсеры с acks=all получат NotEnoughReplicasException (защита от потери данных ценой доступности).',
        mitigation: 'Разносить 3 реплики по 3 независимым AZ, держать unclean.leader.election=false для критичных данных.'
      },
      zerocopy: {
        title: 'Zero-Copy (системный вызов sendfile + DMA)',
        latency: '0 копирований в user space JVM · сотни МБ/с на ядро',
        role: 'Пересылает байты напрямую из Page Cache ядра в буфер сетевой карты (NIC), полностью минуя копирование в кучу JVM и избегая нагрузки на Garbage Collector.',
        failure: 'Включение TLS на брокере частично ограничивает классический sendfile (требуется kTLS в новых ядрах Linux), а чтение старого хвоста лога (не в Page Cache) вызывает дисковый I/O.',
        mitigation: 'Использовать kTLS на современных ядрах, изолировать тяжёлых исторических читателей (бэкфилл) квотами пропускной способности брокера.'
      },
      consumer: {
        title: 'Consumer Group (Параллелизм и Offset Commit)',
        latency: 'Зависит от бизнес-логики (1–50 мс/сообщение)',
        role: 'Делит партиции топика между подами группы (1 партиция → 1 под). Подтверждает offset только после идемпотентного сохранения результата.',
        failure: 'Число подов больше числа партиций (лишние поды простаивают); долгий батч превышает max.poll.interval.ms и вызывает шторм ребалансировок.',
        mitigation: 'Идемпотентный потребитель, CooperativeStickyAssignor / KIP-848, настройка max.poll.records и алерт на лаг в секундах.'
      },
      dlq: {
        title: 'Retry Topics & Dead Letter Queue (DLQ)',
        latency: 'Неблокирующая изоляция битых сообщений',
        role: 'Убирает Poison Pill с основной партиции в отложенные retry-топики (1м, 10м) и далее в DLQ с метаданными ошибки, не тормозя обработку остальных пользователей.',
        failure: 'Отсутствие алертов и инструмента переигрывания превращает DLQ в тихую потерю заказов.',
        mitigation: 'Длинный retention (14–30 дн.), мгновенный алерт на любое сообщение в DLQ и безопасный replay с rate limit.'
      }
    };

    const mqInspector = rootEl.querySelector('#mqArchInspector');
    const mqSvgNodes = rootEl.querySelectorAll('[data-mq-node]');

    function renderMqNode(key) {
      const info = mqNodes[key];
      if (!info || !mqInspector) return;
      mqSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.mqNode === key));
      mqInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Риск в продакшене</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерная защита</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    mqSvgNodes.forEach((n) => {
      n.addEventListener('click', () => renderMqNode(n.dataset.mqNode));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderMqNode(n.dataset.mqNode);
        }
      });
    });
    renderMqNode('producer');

    /* 2. Queue vs Kafka Partition & Throughput Simulator */
    const mEls = {
      inRate: rootEl.querySelector('#mqInRate'),
      parts: rootEl.querySelector('#mqPartitions'),
      cons: rootEl.querySelector('#mqConsumers'),
      procMs: rootEl.querySelector('#mqProcMs'),
      msgKb: rootEl.querySelector('#mqMsgKb'),
      inRateVal: rootEl.querySelector('#mqInRateVal'),
      partsVal: rootEl.querySelector('#mqPartitionsVal'),
      consVal: rootEl.querySelector('#mqConsumersVal'),
      procMsVal: rootEl.querySelector('#mqProcMsVal'),
      msgKbVal: rootEl.querySelector('#mqMsgKbVal'),
      skewVal: rootEl.querySelector('#mqSkewVal'),
      badge: rootEl.querySelector('#mqHealthBadge'),
      metrics: rootEl.querySelector('#mqSimMetrics'),
      verdict: rootEl.querySelector('#mqSimVerdict')
    };

    const skewBtns = rootEl.querySelectorAll('[data-skew]');
    const mqPresets = rootEl.querySelectorAll('#mqPresets .preset-btn');
    let skewMode = 'even';

    const mqPresetMap = {
      healthy: { inRate: 10000, parts: 12, cons: 12, procMs: 1.0, msgKb: 2, skew: 'even' },
      overpods: { inRate: 14000, parts: 8, cons: 32, procMs: 1.0, msgKb: 2, skew: 'even' },
      hot: { inRate: 10000, parts: 16, cons: 16, procMs: 0.5, msgKb: 2, skew: 'hot' },
      heavy: { inRate: 2000, parts: 8, cons: 40, procMs: 25.0, msgKb: 4, skew: 'even' }
    };

    function recalcMq() {
      if (!mEls.inRate) return;
      const inRate = Number(mEls.inRate.value);
      const parts = Number(mEls.parts.value);
      const cons = Number(mEls.cons.value);
      const procMs = Number(mEls.procMs.value);
      const msgKb = Number(mEls.msgKb.value);

      mEls.inRateVal.textContent = `${inRate.toLocaleString('ru-RU')}/с`;
      mEls.partsVal.textContent = `${parts}`;
      mEls.consVal.textContent = `${cons}`;
      mEls.procMsVal.textContent = `${procMs.toFixed(1)} мс`;
      mEls.msgKbVal.textContent = `${msgKb} КБ`;
      mEls.skewVal.textContent = skewMode === 'even' ? 'Равномерное' : 'Hot Key (35% на 1 пар.)';
      skewBtns.forEach((b) => b.classList.toggle('active', b.dataset.skew === skewMode));

      const activeKafkaConsumers = Math.min(parts, cons);
      const idleKafkaConsumers = Math.max(0, cons - parts);

      // Single sequential consumer throughput per partition (msg/s)
      const capPerConsumer = 1000 / procMs;
      const totalKafkaCap = activeKafkaConsumers * capPerConsumer;
      const sqsCap = cons * capPerConsumer; // Competing consumers use all pods!

      // Hottest partition incoming rate
      const hotPartRate = skewMode === 'hot'
        ? inRate * 0.35 + (parts > 1 ? (inRate * 0.65) / parts : 0)
        : inRate / parts;

      // Effective capacity of hottest partition's consumer
      const partsPerActiveConsumer = Math.ceil(parts / activeKafkaConsumers);
      const hotConsumerLoad = skewMode === 'hot'
        ? hotPartRate + (partsPerActiveConsumer - 1) * ((inRate * 0.65) / parts)
        : (inRate / parts) * partsPerActiveConsumer;

      const hotOverload = hotConsumerLoad > capPerConsumer;
      const globalOverload = inRate > totalKafkaCap;
      const lagGrowth = hotOverload
        ? Math.round(Math.max(inRate - totalKafkaCap, hotConsumerLoad - capPerConsumer))
        : 0;

      // Broker ingress/replication bandwidth (RF=3: 1 write + 2 replica writes = 3x disk/net)
      const rawMBs = (inRate * msgKb) / 1024;
      const replMBs = rawMBs * 3;

      if (mEls.badge) {
        if (hotOverload || globalOverload) {
          mEls.badge.className = 'badge badge-rose';
          mEls.badge.textContent = `ЛАГ РАСТЁТ (+${lagGrowth.toLocaleString('ru-RU')} msg/с)`;
        } else if (idleKafkaConsumers > 0) {
          mEls.badge.className = 'badge badge-amber';
          mEls.badge.textContent = `${idleKafkaConsumers} подов простаивают!`;
        } else {
          mEls.badge.className = 'badge badge-emerald';
          mEls.badge.textContent = 'Баланс в норме';
        }
      }

      if (mEls.metrics) {
        mEls.metrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Активных / idle подов (Kafka)</div>
            <div class="metric-value">${activeKafkaConsumers} / <span style="color: ${idleKafkaConsumers > 0 ? 'var(--amber)' : 'inherit'};">${idleKafkaConsumers}</span></div>
            <div class="metric-hint">потолок = ${parts} партиций</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Макс. скорость Kafka vs SQS</div>
            <div class="metric-value">${Math.round(totalKafkaCap).toLocaleString('ru-RU')} / с</div>
            <div class="metric-hint">SQS (все ${cons} подов): ${Math.round(sqsCap).toLocaleString('ru-RU')}/с</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Трафик кластера (RF=3)</div>
            <div class="metric-value">${replMBs.toFixed(1)} МБ/с</div>
            <div class="metric-hint">сырой вход: ${rawMBs.toFixed(1)} МБ/с</div>
          </div>
        `;
      }

      if (mEls.verdict) {
        const notes = [];
        if (idleKafkaConsumers > 0) {
          notes.push(`Ловушка масштабирования Kafka: запущено ${cons} подов, но в топике только ${parts} партиций — ровно ${idleKafkaConsumers} подов сидят с нулевой нагрузкой! Увеличьте число партиций или используйте пул воркеров (или SQS/RabbitMQ, если строгий порядок по ключу не нужен).`);
        }
        if (skewMode === 'hot' && hotOverload) {
          notes.push(`Перекос Hot Partition: на одну горячую партицию летит ${Math.round(hotPartRate).toLocaleString('ru-RU')} msg/с при потолке одного консьюмера ${Math.round(capPerConsumer).toLocaleString('ru-RU')} msg/с. Лаг на этой партиции растёт на +${Math.round(hotConsumerLoad - capPerConsumer).toLocaleString('ru-RU')} msg/с, хотя остальные ${parts - 1} партиций полупустые!`);
        } else if (globalOverload) {
          const neededParts = Math.ceil(inRate / capPerConsumer);
          notes.push(`Входящий поток (${inRate.toLocaleString('ru-RU')}/с) превышает суммарную мощность ${activeKafkaConsumers} активных консьюмеров (${Math.round(totalKafkaCap).toLocaleString('ru-RU')}/с). Понадобится минимум ${neededParts} партиций и столько же подов (или оптимизация времени обработки с ${procMs.toFixed(1)} мс).`);
        } else if (idleKafkaConsumers === 0) {
          notes.push(`Топик справляется с нагрузкой (${Math.round((inRate / totalKafkaCap) * 100)}% утилизации консьюмеров).`);
        }
        if (procMs >= 15) {
          notes.push(`При долгой обработке (${procMs.toFixed(1)} мс на сообщение) очередь задач вроде SQS/RabbitMQ часто удобнее Kafka: она позволяет масштабировать воркеры независимо от партиций и не блокирует соседние задачи.`);
        }
        mEls.verdict.innerHTML = `<strong>Анализ архитектуры брокера:</strong> ${notes.join(' ')}`;
      }
    }

    ['inRate', 'parts', 'cons', 'procMs', 'msgKb'].forEach((k) => {
      if (mEls[k]) mEls[k].addEventListener('input', () => {
        mqPresets.forEach((b) => b.classList.remove('active'));
        recalcMq();
      });
    });

    skewBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        skewMode = btn.dataset.skew;
        recalcMq();
      });
    });

    mqPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = mqPresetMap[btn.dataset.mqp];
        if (!p) return;
        mqPresets.forEach((b) => b.classList.toggle('active', b === btn));
        mEls.inRate.value = String(p.inRate);
        mEls.parts.value = String(p.parts);
        mEls.cons.value = String(p.cons);
        mEls.procMs.value = String(p.procMs);
        mEls.msgKb.value = String(p.msgKb);
        skewMode = p.skew;
        recalcMq();
      });
    });
    recalcMq();

    /* 3. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#mqLevelsWidget');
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
    rootEl.querySelectorAll('#mqTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. У Kafka-топика 8 партиций. Нагрузка выросла, и HPA увеличил число подов консьюмер-группы с 8 до 24, но скорость обработки вообще не изменилась. Почему?',
        options: [
          'Kafka не поддерживает больше 8 подов на один кластер',
          'Сработал zero-copy sendfile и заблокировал новые поды',
          'Нужно включить acks=0 на продюсерах',
          'Внутри одной consumer group каждую партицию читает максимум один консьюмер: 16 новых подов просто простаивают без партиций'
        ],
        answer: 3,
        explanation: 'Число партиций — жёсткий потолок параллелизма внутри одной consumer group. Чтобы задействовать 24 пода, в топике должно быть не менее 24 партиций (либо требуется пересмотр модели обработки).'
      },
      {
        q: '2. Почему в брокерах Kafka рекомендуется выделять под JVM Heap всего 4–6 ГБ на сервере с 64 ГБ RAM?',
        options: [
          'Чтобы оставить основную часть RAM операционной системе под Linux Page Cache, из которого данные отдаются консьюмерам через zero-copy (sendfile) без GC-пауз',
          'Потому что Java не умеет выделять больше 6 ГБ',
          'Потому что сообщения хранятся в ZooKeeper',
          'Чтобы ускорить Visibility Timeout'
        ],
        answer: 0,
        explanation: 'Kafka использует Page Cache ядра как главный кэш чтения и записи. Огромная JVM-куча лишь тратит память на дублирование объектов и вызывает длинные паузы Garbage Collector.'
      },
      {
        q: '3. Воркер берет тяжёлую задачу рендеринга PDF (длится 50 секунд) из AWS SQS с Visibility Timeout = 30 секунд. Что произойдёт, если воркер не продлевает visibility timeout?',
        options: [
          'SQS автоматически подождёт завершения процесса',
          'Сообщение навсегда удалится из очереди',
          'На 31-й секунде сообщение снова станет видимым, и второй воркер начнёт параллельно обрабатывать ту же задачу (дубликат)',
          'Очередь остановится из-за ребалансировки'
        ],
        answer: 2,
        explanation: 'По истечении Visibility Timeout брокер считает первого воркера упавшим и отдаёт задачу другому. Для долгих задач необходимо продлевать аренду (ChangeMessageVisibility heartbeat) и делать обработку идемпотентной.'
      },
      {
        q: '4. Какая комбинация параметров Kafka защищает от потери уже подтверждённых продюсеру сообщений при внезапном отказе брокера-лидера?',
        options: [
          'acks=1, RF=2, unclean.leader.election=true',
          'acks=all, RF=3, min.insync.replicas=2, unclean.leader.election=false',
          'acks=0, enable.auto.commit=true',
          'max.poll.records=1000, linger.ms=0'
        ],
        answer: 1,
        explanation: 'acks=all вместе с min.insync.replicas=2 гарантирует, что запись попала минимум на 2 синхронных брокера до ответа продюсеру, а запрет unclean election не даст выбрать отстающий узел новым лидером.'
      },
      {
        q: '5. Один и тот же консьюмер Kafka падает на одном битом сообщении (Poison Pill) и бесконечно ретраит его в цикле. Что случится с остальными сообщениями в этой партиции?',
        options: [
          'Вся партиция полностью встанет (Head-of-Line Blocking), лаг будет расти до исчерпания retention',
          'Брокер сам пропустит битое сообщение и отдаст следующее',
          'Битое сообщение автоматически переедет в другую партицию',
          'Ничего страшного, затронут только один пользователь'
        ],
        answer: 0,
        explanation: 'В Kafka прогресс партиции задаётся одним линейным offset. Чтобы Poison Pill не вешала всю партицию, её отправляют в неблокирующий retry-топик или Dead Letter Queue (DLQ) и коммитят offset.'
      },
      {
        q: '6. Как на практике обеспечивают обработку без дублирования списаний (effectively-once) при записи из Kafka в платёжную таблицу PostgreSQL?',
        options: [
          'Включают enable.auto.commit=true и надеются, что сеть не порвётся',
          'Ставят acks=0, чтобы исключить ретраи продюсера',
          'Комбинируют at-least-once доставку с идемпотентным консьюмером: в одной SQL-транзакции вставляют уникальный event_id в таблицу обработанных событий и меняют баланс',
          'Используют только одну партицию на весь кластер'
        ],
        answer: 2,
        explanation: 'Поскольку PostgreSQL — внешняя по отношению к Kafka система, транзакции Kafka её не покрывают. Атомарная проверка и фиксация event_id (UNIQUE constraint) внутри одной транзакции БД гарантирует, что повторная доставка того же события безопасно проигнорируется.'
      }
    ];

    const quizContainer = rootEl.querySelector('#mqQuizContainer');
    const quizResetBtn = rootEl.querySelector('#mqQuizResetBtn');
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
    const notesBtn = rootEl.querySelector('#mqPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
