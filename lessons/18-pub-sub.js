window.SD_LESSONS['18-pub-sub'] = {
  lead: 'Pub-Sub развязывает сервисы по времени и топологии, но взамен приносит веерную нагрузку на сеть, эволюцию контрактов, рассинхрон с базой и путаницу между временем события и временем его обработки.',
  html: `
    <section class="lesson-section">
      <h2 id="pubsub-fanout">Архитектура Pub-Sub и веерная рассылка (Fan-out)</h2>
      <p>В точечной очереди каждое сообщение забирает ровно один воркер. В модели <strong>Publish–Subscribe</strong> одно и то же событие получают десятки независимых систем: заказ в интернет-магазине одновременно нужен биллингу, антифроду, поисковому индексу, рассылке пушей и аналитическому хранилищу. Издатель (publisher) знает только имя топика, но не список получателей.</p>
      <p>На практике за словом «Pub-Sub» скрываются два разных класса систем с разной физикой работы:</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Класс брокера</th>
              <th>Примеры</th>
              <th>Как устроен fan-out</th>
              <th>Реплей и хранение</th>
              <th>Где упирается в потолок</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Push-брокер с очередями на подписку</strong></td>
              <td>SNS + SQS, RabbitMQ Fanout/Topic, Google Cloud Pub/Sub</td>
              <td>Брокер копирует указатель или тело сообщения в отдельную очередь для каждого подписчика. Фильтрация идёт на стороне брокера по заголовкам или атрибутам.</td>
              <td>После <code>ACK</code> сообщение удаляется (или хранится короткий retention). Переиграть историю за неделю обычно нельзя.</td>
              <td>При 10 000 подписок на один горячий топик растёт амплификация записи метаданных и очередь медленных подписчиков забивает память/диск.</td>
            </tr>
            <tr>
              <td><strong>Лог событий с consumer groups (Pull)</strong></td>
              <td>Apache Kafka, Redpanda, Apache Pulsar</td>
              <td>Событие пишется на диск ровно один раз. Каждая группа подписчиков хранит свой курсор (<code>offset</code>) и сама тянет пачки байтов из page cache ОС через <code>sendfile</code>.</td>
              <td>Хранение задаётся по времени (7–30 дней) или объёму (либо бессрочно в S3 через Tiered Storage). Реплей — сдвиг оффсета назад.</td>
              <td>Нет дешёвой фильтрации на брокере: каждый подписчик вычитывает весь топик по сети. Исходящая полоса NIC брокера (egress) кончается при росте числа групп.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Физика fan-out на тысячи подписчиков</h3>
      <p>Предположим, в топик <code>orders.events</code> пишется 20 000 событий/с по 2 КБ — входящий трафик 40 МБ/с (~320 Мбит/с). Если к топику подключены 5 consumer groups, брокеры отдают 200 МБ/с — всё читается прямо из page cache в RAM почти без обращений к диску. Если же к тому же топику подключатся 500 микросервисов и аналитических пайплайнов, исходящий трафик вырастет до <strong>20 ГБ/с (160 Гбит/с)</strong>. На одном кластере сетевые карты и межзонный трафик (cross-AZ egress в облаке стоит ~$0.01–0.02 за ГБ) съедят бюджет быстрее дисков.</p>
      <p>Как решают массовый fan-out в продакшене:</p>
      <ul>
        <li><strong>Фильтрация на стороне брокера (Server-side filtering):</strong> в AWS SNS, NATS JetStream и Cloud Pub/Sub подписка задаёт предикат по атрибутам (<code>region = "eu" AND type = "refund"</code>). Брокер отсеивает 95% лишних событий до отправки по сети. В Kafka для этого топики дробят по доменам либо ставят промежуточный роутер (Kafka Streams / Flink), который раскладывает события в узкие топики.</li>
        <li><strong>Двухуровневая раздача (Hierarchical Fan-out):</strong> при десятках тысяч получателей (например, вебхуки клиентов или мобильные пуши) события сначала попадают в 1–2 агрегирующих сервиса доставки, а уже они держат пул HTTP/gRPC соединений и ретраи. Делать по отдельной consumer group на каждого внешнего клиента нельзя.</li>
        <li><strong>Локальное чтение реплик (Follower Fetching):</strong> в Kafka (KIP-392) потребитель читает из реплики в своей зоне доступности (AZ), обнуляя стоимость межзонного трафика на чтение.</li>
      </ul>

      <div class="widget-card" id="pubsubArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сквозной конвейер: CDC → Schema Registry → Event Bus → Потоки</div>
            <div class="widget-subtitle">Кликните по узлу схемы, чтобы разобрать задержки, сбои и меры защиты</div>
          </div>
          <span class="badge badge-accent">Интерактивная схема</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 275" role="img" aria-label="Архитектура CDC, Schema Registry, Pub-Sub брокера и потоковых обработчиков">
              <defs>
                <marker id="arrow-18" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="118" y1="74" x2="156" y2="74" marker-end="url(#arrow-18)" />
                <line class="svg-arrow" x1="274" y1="74" x2="314" y2="74" marker-end="url(#arrow-18)" />
                <line class="svg-arrow" x1="450" y1="74" x2="508" y2="74" marker-end="url(#arrow-18)" />
                <path class="svg-arrow" d="M 382 110 L 382 162" marker-end="url(#arrow-18)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 450 62 L 482 62 L 482 32 L 508 32" marker-end="url(#arrow-18)" />
                <path class="svg-arrow" d="M 450 88 L 482 88 L 482 192 L 508 192" marker-end="url(#arrow-18)" />
                <line class="svg-arrow" x1="654" y1="192" x2="700" y2="192" marker-end="url(#arrow-18)" />
              </g>

              <g class="svg-node active" data-node="oltp" tabindex="0">
                <rect x="10" y="38" width="108" height="72" rx="10" />
                <text class="node-label" x="64" y="68" text-anchor="middle">OLTP БД</text>
                <text class="node-sub" x="64" y="88" text-anchor="middle">WAL + Outbox</text>
              </g>

              <g class="svg-node" data-node="cdc" tabindex="0">
                <rect x="158" y="38" width="116" height="72" rx="10" />
                <text class="node-label" x="216" y="68" text-anchor="middle">CDC / Debezium</text>
                <text class="node-sub" x="216" y="88" text-anchor="middle">Replication Slot</text>
              </g>

              <g class="svg-node" data-node="broker" tabindex="0">
                <rect x="316" y="38" width="134" height="72" rx="10" />
                <text class="node-label" x="383" y="68" text-anchor="middle">Event Bus</text>
                <text class="node-sub" x="383" y="88" text-anchor="middle">Топики / Партиции</text>
              </g>

              <g class="svg-node" data-node="registry" tabindex="0">
                <rect x="316" y="164" width="134" height="70" rx="10" />
                <text class="node-label" x="383" y="193" text-anchor="middle">Schema Registry</text>
                <text class="node-sub" x="383" y="213" text-anchor="middle">Avro / Protobuf ID</text>
              </g>

              <g class="svg-node" data-node="fastsub" tabindex="0">
                <rect x="510" y="8" width="144" height="58" rx="10" />
                <text class="node-label" x="582" y="33" text-anchor="middle">Fast Consumer</text>
                <text class="node-sub" x="582" y="51" text-anchor="middle">Антифрод (Page Cache)</text>
              </g>

              <g class="svg-node" data-node="slowsub" tabindex="0">
                <rect x="510" y="84" width="144" height="62" rx="10" />
                <text class="node-label" x="582" y="110" text-anchor="middle">Slow Consumer</text>
                <text class="node-sub" x="582" y="129" text-anchor="middle">Lag / Disk / Tiered S3</text>
              </g>

              <g class="svg-node" data-node="stream" tabindex="0">
                <rect x="510" y="164" width="144" height="70" rx="10" />
                <text class="node-label" x="582" y="193" text-anchor="middle">Stream Engine</text>
                <text class="node-sub" x="582" y="213" text-anchor="middle">Flink / Watermarks</text>
              </g>

              <g class="svg-node" data-node="dlq" tabindex="0">
                <rect x="702" y="164" width="126" height="70" rx="10" />
                <text class="node-label" x="765" y="193" text-anchor="middle">Late / DLQ</text>
                <text class="node-sub" x="765" y="213" text-anchor="middle">Side Output + Replay</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="pubsubInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-evolution">Контракты событий и эволюция схем (Protobuf / Avro)</h2>
      <p>В синхронном REST API поломку контракта видно сразу на этапе интеграционных тестов. В Pub-Sub издатель и 40 подписчиков выкатываются в разное время, а в топике лежат события за прошлую неделю. Если команда заказов переименует поле <code>amount_cents</code> в <code>total_minor</code> или поменяет тип со строки на число в JSON, через час упадут ночные джобы аналитики и реплей биллинга.</p>
      <p>JSON в высоконагруженных шинах дорог вдвойне: повторяет имена полей в каждом сообщении (лишние 40–70% трафика и диска) и не проверяет совместимость на этапе публикации. Поэтому в зрелых системах события кодируют в бинарный формат — <strong>Apache Avro</strong> или <strong>Protocol Buffers (Protobuf)</strong> — и регистрируют контракты в <strong>Schema Registry</strong>.</p>
      <p>В бинарном фрейме сообщения передаётся не сама схема, а заголовок из 5 байт: 1 магический байт версии протокола и 4-байтовый <code>schema_id</code>. Потребитель кэширует схемы по ID в локальной памяти и ходит в Schema Registry один раз при появлении новой версии.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Режим совместимости</th>
              <th>Что разрешено</th>
              <th>Порядок выката</th>
              <th>Типичная поломка при нарушении</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>BACKWARD</strong> (по умолчанию)</td>
              <td>Удалить поле или добавить необязательное поле с <code>default</code>. Новые подписчики читают старые события.</td>
              <td>Сначала обновляются потребители, затем издатели.</td>
              <td>Если переиграть топик с начала старым кодом потребителя, он упадёт на новых событиях.</td>
            </tr>
            <tr>
              <td><strong>FORWARD</strong></td>
              <td>Добавить поле или удалить необязательное поле. Старые подписчики читают новые события.</td>
              <td>Сначала обновляются издатели, затем потребители.</td>
              <td>Новые потребители не смогут прочитать старые события из архива без дефолтов.</td>
            </tr>
            <tr>
              <td><strong>FULL</strong></td>
              <td>Только добавление и удаление полей со значениями по умолчанию. Совместимость в обе стороны.</td>
              <td>Любой порядок деплоя и безопасный откат релизов.</td>
              <td>Ограничивает рефакторинг: переименовать поле напрямую нельзя, нужен двухшаговый переезд через новое поле.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Правило контрактов уровня Staff</div>
        <p>Никогда не публикуйте «сырую» внутреннюю схему таблиц БД напрямую в публичный доменный топик для других команд. Внутренние миграции колонок мгновенно станут ломающими изменениями для 30 подписчиков. Разделяйте приватные CDC-топики (внутри границы команды) и публичные версионированные контракты (<code>orders.v2</code>), которые защищены режимом <code>FULL_TRANSITIVE</code> в CI.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cdc-debezium">CDC (Debezium) вместо двойной записи</h2>
      <p>Классический баг распределённых систем — двойная запись (<strong>dual write</strong>): сервис делает <code>COMMIT</code> в PostgreSQL и следующей строкой вызывает <code>kafka.send()</code>. Если процесс убьёт OOM-killer или моргнёт сеть между двумя вызовами, заказ в базе останется, а событие в шину никогда не уйдёт. Обратный порядок (сначала Kafka, потом БД) ещё опаснее: откат транзакции в базе оставит в шине «фантомный» заказ, по которому уже уедет доставка.</p>
      <p>Решают эту проблему через <strong>Transactional Outbox</strong> или <strong>Change Data Capture (CDC)</strong> поверх журнала предзаписи базы (WAL в PostgreSQL, binlog в MySQL):</p>
      <ol>
        <li>Приложение в <strong>одной локальной ACID-транзакции</strong> обновляет бизнес-таблицу <code>orders</code> и вставляет строку с доменным событием в таблицу <code>outbox_events</code>.</li>
        <li>Коннектор <strong>Debezium</strong> подключается к базе как реплика (через Logical Replication Slot в PostgreSQL) и потоково читает уже закоммиченные записи из WAL. Задержка захвата — 5–30 мс без единого <code>SELECT</code>-поллинга по таблице.</li>
        <li>Debezium трансформирует строку outbox в событие целевого топика (Single Message Transform — <em>Outbox Event Router</em>) и публикует в брокер с гарантией at-least-once.</li>
      </ol>

      <pre><code>-- Атомарная транзакция в сервисе заказов
BEGIN;
  INSERT INTO orders (id, user_id, total_minor, status)
  VALUES ($1, $2, $3, 'PAID');

  INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload)
  VALUES ($4, 'order', $1, 'OrderPaid.v1', $5);
COMMIT;
-- WAL содержит обе записи. Debezium читает WAL и шлёт OrderPaid.v1 в топик orders.events.</code></pre>

      <div class="callout callout-trap">
        <div class="callout-title">Опасность PostgreSQL Replication Slot</div>
        <p>Если коннектор Debezium упадёт и простоит 12 часов, PostgreSQL перестанет удалять старые WAL-сегменты, ожидая подтверждения от слота. Диск мастера заполнится на 100%, и база встанет в режим read-only. В продакшене обязательно ставят <code>max_slot_wal_keep_size</code> (например, 20–50 ГБ), алерт на размер лага слота и регламент пересоздания снапшота при потере слота.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="event-time-watermarks">Event Time, Processing Time и Watermarks</h2>
      <p>В потоковой обработке (Apache Flink, Kafka Streams, Beam) есть два разных понятия времени, и путаница между ними ломает финансовые отчёты и антифрод:</p>
      <ul>
        <li><strong>Event Time</strong> — момент, когда событие реально случилось (например, пользователь нажал «Оплатить» в мобильном приложении в 12:00:04).</li>
        <li><strong>Processing Time</strong> — момент, когда воркер потоковой обработки достал байты из сети (12:03:18, потому что телефон заехал в тоннель метро или брокер пережил ребалансировку).</li>
      </ul>
      <p>Если агрегировать выручку по 5-минутным окнам по Processing Time, любой сбой сети или реплей вчерашних событий свалит все деньги в текущее пятиминутное окно. Оконные расчёты строят по <strong>Event Time</strong>. Но возникает вопрос: когда окно <code>[12:00, 12:05)</code> можно закрыть и выдать результат, если опоздавшие события из мобильных сетей могут прийти и через минуту, и через час?</p>
      <p>Для ответа на этот вопрос в <em>Streaming Systems</em> вводят <strong>Watermark (водяной знак)</strong> — монотонно растущую отметку времени <code>W(t)</code>, которая означает эвристическую границу: «мы считаем, что события с <code>event_time &lt; W(t)</code> больше не придут». Типичная формула (Bounded-Out-Of-Orderness):</p>
      <pre><code>Watermark = max_observed_event_time - max_out_of_orderness_delay</code></pre>
      <p>Если задержка задана в 30 секунд, то как только пришло событие с меткой <code>12:05:31</code>, Watermark переходит за <code>12:05:00</code> — и окно <code>[12:00, 12:05)</code> закрывается. Что делать с событием за <code>12:04:50</code>, которое долетело в <code>12:06:10</code> (после закрытия окна)? Есть три стратегии:</p>
      <ol>
        <li><strong>Отбросить (Drop):</strong> дёшево, подходит для мониторинга и оперативных графиков, недопустимо для денег.</li>
        <li><strong>Allowed Lateness + корректирующий вывод (Retraction / Update):</strong> держать состояние окна в RocksDB ещё N часов (например, 24 часа) и при приходе опоздавшего события перевыпустить обновлённый итог окна.</li>
        <li><strong>Side Output (побочный поток):</strong> отправлять опоздавшие события в отдельный топик для ночной сверки (batch reconciliation) — стандартный выбор для биллинга.</li>
      </ol>
      <p><strong>Ловушка простаивающей партиции (Idle Partition):</strong> в Flink глобальный Watermark оператора равен <em>минимуму</em> из Watermark всех входящих партиций. Если из 32 партиций в одну (например, для маленькой страны) ночью не приходят события, её Watermark замирает, и <strong>ни одно окно во всём кластере не закроется</strong>, пока вы не настроите таймаут <code>withIdleness(Duration.ofSeconds(60))</code>.</p>
    </section>

    <section class="lesson-section">
      <h2 id="replay-isolation">Реплей событий, изоляция медленных подписчиков и симулятор</h2>
      <p>Сила лога событий — возможность переиграть историю (replay), когда в сервисе рекомендаций поправили баг или подняли новый поисковый индекс. Но реплей опасен для продакшен-кластера.</p>
      <p>Пока все подписчики читают «хвост» топика (последние секунды), данные лежат в <strong>OS Page Cache</strong> — чтение не трогает диски. Как только один медленный подписчик отстаёт на 6 часов или запускает реплей за 7 дней, брокер начинает читать старые сегменты с SSD/HDD. Массовое чтение с диска вымывает page cache (cache pollution), растут очереди I/O, и начинает расти p99 записи для <em>всех остальных</em> продьюсеров на этом брокере.</p>
      <p>Как изолируют медленных подписчиков и реплей на уровне Staff:</p>
      <ul>
        <li><strong>Квоты на пропускную способность (Client Quotas):</strong> в Kafka ограничивают МБ/с на чтение для конкретной consumer group (например, реплею дают не более 50 МБ/с на брокер), чтобы не забить диски и сеть.</li>
        <li><strong>Tiered Storage (KIP-405 / Pulsar BookKeeper Offload):</strong> сегменты старше 2–6 часов выгружаются в S3/GCS. Реплей читает историю из объектного хранилища, почти не трогая локальные NVMe и кэш живых брокеров.</li>
        <li><strong>Изоляция кластеров или зеркалирование:</strong> для тяжёлой аналитики и ML-реплеев события реплицируют в отдельный аналитический кластер (MirrorMaker 2 / Iceberg sink).</li>
      </ul>

      <div class="widget-card" id="pubsubSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор Pub-Sub Fan-out, Retention и Watermarks</div>
            <div class="widget-subtitle">Проверьте, где ломается сеть брокера, диск и полнота оконных агрегаций</div>
          </div>
          <span class="badge badge-emerald">Интерактивный расчёт</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="psPresets">
            <button type="button" class="preset-btn" data-preset="ecom">Маркетплейс (CDC заказов)</button>
            <button type="button" class="preset-btn" data-preset="mobile">Мобильная телеметрия (офлайн)</button>
            <button type="button" class="preset-btn" data-preset="fanout">Массовый Fan-out (150 групп)</button>
            <button type="button" class="preset-btn" data-preset="replay">Ночной реплей за 7 дней</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="psEps">Поток публикации (событий/с)</label>
                <span class="calc-field-val" id="psEpsVal"></span>
              </div>
              <input type="range" id="psEps" min="1000" max="200000" step="1000" value="25000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="psSize">Средний размер события (КБ)</label>
                <span class="calc-field-val" id="psSizeVal"></span>
              </div>
              <input type="range" id="psSize" min="0.5" max="16" step="0.5" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="psGroups">Число независимых Consumer Groups</label>
                <span class="calc-field-val" id="psGroupsVal"></span>
              </div>
              <input type="range" id="psGroups" min="1" max="200" step="1" value="12" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="psRetention">Глубина хранения в брокере (дней)</label>
                <span class="calc-field-val" id="psRetentionVal"></span>
              </div>
              <input type="range" id="psRetention" min="1" max="30" step="1" value="7" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="psWmDelay">Задержка Watermark (сек)</label>
                <span class="calc-field-val" id="psWmDelayVal"></span>
              </div>
              <input type="range" id="psWmDelay" min="5" max="300" step="5" value="30" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="psP99Lag">p99 опоздания событий с клиентов (сек)</label>
                <span class="calc-field-val" id="psP99LagVal"></span>
              </div>
              <input type="range" id="psP99Lag" min="5" max="600" step="5" value="45" />
            </div>
          </div>

          <div class="calc-metrics" id="psMetrics"></div>
          <div class="calc-verdict" id="psVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="levels-pubsub">Сравнение решений: L4 vs L5 vs L6+</h2>
      <p>Кейс на интервью: <strong>«Сервис заказов маркетплейса должен рассылать события о смене статуса заказа в биллинг, поиск, антифрод, рассылку уведомлений и 30 аналитических витрин. Гарантировать отсутствие потерь оплаченных заказов и возможность пересчёта витрин за прошлый месяц»</strong>.</p>

      <div class="widget-card" id="psLevelTabs">
        <div class="widget-header">
          <div>
            <div class="widget-title">Глубина ответа по грейдам: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Переключайте вкладки, чтобы увидеть архитектурные отличия</div>
          </div>
          <span class="badge badge-violet">Кейс: шина событий заказов</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> после <code>UPDATE orders</code> сервис шлёт JSON-сообщение в RabbitMQ или Kafka. Каждый сервис подписывается на очередь и обрабатывает заказы.</p>
            <p><strong>Что упущено:</strong> при сбое между БД и брокером оплаченный заказ теряется (dual write); при изменении структуры JSON падают подписчики; в RabbitMQ нельзя переиграть события за прошлый месяц; нет защиты от дублей в биллинге.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> схема работает только при идеальной сети и статичных контрактах.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> используется таблица Transactional Outbox в PostgreSQL + Debezium CDC → Kafka с партиционированием по <code>order_id</code> (сохраняет порядок статусов одного заказа). Для контрактов подключён Schema Registry (Avro/Protobuf, BACKWARD). У каждого сервиса своя consumer group, идемпотентный обработчик и DLQ.</p>
            <p><strong>Сильные стороны:</strong> решена проблема dual write, гарантирован порядок в рамках заказа, есть базовый контроль схем и защита от poison pills.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. Но не продуманы экономика fan-out на 30+ витрин, влияние реплея за месяц на page cache и опоздавшие события в оконных агрегатах.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет контуры и реплей.</strong> Оперативный Kafka-кластер хранит 3–7 дней (горячий контур: биллинг, антифрод, пуши). 30 аналитических витрин не подписываются напрямую на оперативный брокер: один sink-коннектор пишет поток в Apache Iceberg / Parquet в S3 (или используется Tiered Storage). Пересчёт за месяц идёт из объектного хранилища без нагрузки на оперативный кластер и без вымывания page cache.</p>
            <p><strong>2. Управляет контрактами и приватностью CDC.</strong> Debezium читает только таблицу <code>outbox_events</code> (не внутренние таблицы заказов), а публичный контракт защищён режимом <code>FULL_TRANSITIVE</code>. На PostgreSQL задан <code>max_slot_wal_keep_size</code> и алерт на лаг репликационного слота.</p>
            <p><strong>3. Разводит Event Time и ретраи.</strong> В потоковой аналитике окна считаются по <code>event_time</code> заказа с Watermark + Side Output для опоздавших событий и <code>withIdleness</code> на случай тихих партиций. Уведомлениям и внешним вебхукам выделена отдельная асинхронная очередь с ретраями и квотами, чтобы медленный SMTP/FCM не тормозил остальные группы.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Закрыты эксплуатационные риски БД, сетевая экономика fan-out, изоляция реплея и корректность потокового времени.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps-pubsub">5 продакшен-ловушек Pub-Sub и стриминга</h2>
      <div class="accordion-list" id="psTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Увеличение числа партиций ломает порядок событий по ключу</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> партиция выбирается как <code>hash(order_id) % N</code>. Если в живом топике увеличить <code>N</code> с 12 до 24, старое событие <code>OrderCreated</code> для заказа #42 останется в партиции 6, а новое <code>OrderCancelled</code> попадёт в партицию 18. Консьюмеры читают их параллельно, и отмена может обработаться раньше создания.</p>
            <p><strong>Защита:</strong> закладывайте запас партиций сразу (но не тысячи на маленький топик — это удорожает выборы лидера и память), либо меняйте число партиций через миграцию на новый топик <code>orders.v2</code> с полным дочитыванием старого.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Эффект «одного отравленного сообщения» (Poison Pill) в упорядоченном топике</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> если потребитель падает с ошибкой десериализации на одном битом событии и не двигает оффсет, встаёт вся партиция — а с ней тысячи других пользователей, попавших в тот же хеш-бакет.</p>
            <p><strong>Защита:</strong> отделяйте временные ошибки (таймаут БД → ретрай с паузой) от неисправимых (ошибка схемы/валидации → немедленный сброс в DLQ). Если нужен строгий порядок по ключу без остановки всей партиции, используйте паттерн <em>Non-blocking Retries</em> (цепочка retry-топиков с задержками 1м → 5м → DLQ) и блокировку только по конкретному <code>entity_id</code> в state store.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Переполненный диск мастера из-за забытого CDC-слота</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> тестовый или сломанный коннектор Debezium отвалился на выходных. PostgreSQL честно копит WAL-файлы на диске, чтобы коннектор ничего не пропустил. Через 18 часов диск заполняется и падает весь прод.</p>
            <p><strong>Защита:</strong> жёсткий лимит <code>max_slot_wal_keep_size</code>, автоматический алерт при росте лага слота выше 1–2 ГБ и периодический heartbeat-запрос в БД (<code>heartbeat.interval.ms</code> в Debezium), чтобы слот сдвигался даже в тихих таблицах.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Зависший Watermark из-за одной тихой партиции</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> оператор Flink берёт минимальный Watermark среди всех входных партиций. Ночью трафик из одного региона падает до нуля — его партиция не двигает Watermark, и оконные результаты перестают выходить для всех остальных регионов.</p>
            <p><strong>Защита:</strong> включать обнаружение простоя источников (<code>withIdleness</code>) и мониторить метрику <code>currentInputWatermark</code> отдельно от <code>consumer_lag</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Неконтролируемый рост стоимости cross-AZ трафика при fan-out</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Механика:</strong> в AWS/GCP межзонный трафик стоит ~$0.01/ГБ в каждую сторону. При 50 МБ/с входящего потока и 20 consumer groups, разбросанных по 3 зонам, две трети чтений уходят в чужую AZ — это свыше 1.5 ПБ межзонного трафика в месяц и счёт на десятки тысяч долларов сверх стоимости самих серверов.</p>
            <p><strong>Защита:</strong> включать rack-aware follower fetching, сжимать батчи (<code>zstd</code>/<code>lz4</code> на стороне продьюсера) и не плодить лишние consumer groups на широких топиках.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz-pubsub">Проверка решений: 6 сценариев по Pub-Sub и стримингу</h2>
      <div class="widget-card" id="psQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Pub-Sub, CDC и Streaming</div>
            <div class="widget-subtitle">6 производственных развилок с разбором последствий</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="psQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="psQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice-pubsub">Практика и первоисточники</h2>
      <p>Откройте панель заметок (<kbd>N</kbd>) и за 15 минут разберите один из событийных потоков в вашей системе:</p>
      <ol>
        <li>Как событие попадает из БД в брокер: есть ли риск dual write, и что произойдёт при падении сервиса сразу после <code>COMMIT</code>?</li>
        <li>Какой режим совместимости схем включён и можно ли безопасно откатить продюсера на прошлый релиз?</li>
        <li>Что случится с брокером и живыми потребителями, если завтра аналитика запустит реплей за последние 14 дней?</li>
        <li>Где в ваших агрегациях используется Processing Time вместо Event Time, и как система ведёт себя с опоздавшими событиями?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки для разбора</button>
      </div>
      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Tyler Akidau, Slava Chernyak, Reuven Lax — «Streaming Systems» (O’Reilly, 2018)</strong> — главная книга по Event Time, Watermarks, Triggers и корректности потоковых окон.</li>
        <li><strong>Debezium Documentation — Outbox Event Router &amp; PostgreSQL Logical Decoding</strong> — инженерные детали работы с WAL-слотами без деградации мастера.</li>
        <li><strong>Confluent Schema Registry — Schema Evolution and Compatibility</strong> — строгие правила BACKWARD / FORWARD / FULL совместимости для Avro и Protobuf.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. SVG Architecture Inspector */
    const nodeDetails = {
      oltp: {
        title: 'OLTP БД (PostgreSQL + таблица Outbox)',
        latency: 'p50: 3–8 мс · p99: 25–50 мс (локальная транзакция)',
        role: 'Атомарно фиксирует изменение бизнес-сущности и доменное событие в одном WAL без распределённых транзакций.',
        failure: 'Таблица outbox разрастается до десятков миллионов строк, если её не чистить (или не удалять сразу после вставки — WAL всё равно запишет INSERT).',
        mitigation: 'Удалять строку из outbox сразу внутри транзакции (либо партиционировать outbox по дням и делать DROP PARTITION вместо VACUUM).'
      },
      cdc: {
        title: 'CDC-коннектор (Debezium)',
        latency: 'Задержка захвата WAL: 5–30 мс',
        role: 'Читает поток закоммиченных изменений через Logical Replication Slot и роутит записи outbox в нужные топики.',
        failure: 'Простой коннектора держит replication slot открытым — PostgreSQL перестаёт чистить WAL, и диск мастера заполняется на 100%.',
        mitigation: 'Задать max_slot_wal_keep_size, включить heartbeat-таблицу и алерт на лаг слота в байтах.'
      },
      broker: {
        title: 'Event Bus (Kafka / Redpanda / Pulsar)',
        latency: 'Запись acks=all: 3–12 мс · чтение из page cache: < 2 мс',
        role: 'Хранит упорядоченный по партициям лог событий, обеспечивает репликацию (RF=3) и независимое чтение десятками групп.',
        failure: 'Массовый fan-out и реплей с диска забивают сетевую карту (egress) и вымывают page cache, повышая p99 записи.',
        mitigation: 'Сжатие батчей (zstd/lz4), follower fetching внутри AZ, client quotas для реплея и Tiered Storage в S3.'
      },
      registry: {
        title: 'Schema Registry (Avro / Protobuf)',
        latency: '0 мс на горячем пути (кэш в клиенте по 4-байтовому schema_id)',
        role: 'Проверяет совместимость версий контрактов до публикации и хранит компактный реестр схем.',
        failure: 'Несовместимое изменение схемы ломает десериализацию у подписчиков; недоступность Registry при холодном старте блокирует публикацию новой версии.',
        mitigation: 'Режим FULL_TRANSITIVE, проверка совместимости в CI до мержа, высокодоступный кластер Registry с кэшированием в SDK.'
      },
      fastsub: {
        title: 'Быстрый потребитель (Антифрод / Поиск)',
        latency: 'Lag < 100 мс · чтение прямо из RAM брокера',
        role: 'Обрабатывает события почти в реальном времени, держа свой оффсет в хвосте лога.',
        failure: 'Синхронные тяжёлые вызовы к внешним API внутри poll-цикла вызывают превышение max.poll.interval.ms и вечный цикл ребалансировок.',
        mitigation: 'Короткие таймауты, асинхронные воркеры с контролем backpressure, cooperative sticky assignor при ребалансировке.'
      },
      slowsub: {
        title: 'Медленный потребитель или Реплей',
        latency: 'Lag: часы / дни · чтение с локального диска или Tiered S3',
        role: 'Пересчитывает витрины, строит новый индекс или догоняет поток после ночного сбоя.',
        failure: 'Вымывает page cache брокера и конкурирует за дисковый I/O с критическими продьюсерами.',
        mitigation: 'Квоты на fetch-байты/с, вынос истории в Tiered Storage (S3) или чтение аналитикой из отдельного Iceberg/Parquet-слоя.'
      },
      stream: {
        title: 'Потоковый движок (Apache Flink / Kafka Streams)',
        latency: 'Задержка окна = длина окна + Watermark delay',
        role: 'Делает оконные агрегации, stateful joins и дедупликацию по Event Time с сохранением состояния в RocksDB + checkpoint в S3.',
        failure: 'Тихая партиция замораживает глобальный Watermark; неограниченный рост state по ключам без TTL переполняет диски воркеров.',
        mitigation: 'Настроить withIdleness на источниках, задать State TTL, использовать инкрементальные чекпоинты RocksDB.'
      },
      dlq: {
        title: 'Side Output (Late Events) и DLQ',
        latency: 'Асинхронная разборка / ночной пересчёт',
        role: 'Принимает события, опоздавшие после закрытия окна, и неисправимые poison pills, не останавливая основной конвейер.',
        failure: 'DLQ без алертов и инструмента повторной прогонки превращается в «чёрную дыру», где тихо хоронятся потерянные заказы.',
        mitigation: 'Алерт при любом росте DLQ > 0, сохранение причины ошибки и исходных заголовков, автоматизированный инструмент redrive.'
      }
    };

    const inspectorEl = rootEl.querySelector('#pubsubInspector');
    const svgNodes = rootEl.querySelectorAll('#pubsubArchWidget .svg-node');
    function renderNode(key) {
      const info = nodeDetails[key];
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
    svgNodes.forEach((node) => {
      node.addEventListener('click', () => renderNode(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderNode(node.dataset.node);
        }
      });
    });
    renderNode('oltp');

    /* 2. Fan-out & Watermark Simulator */
    const psPresets = {
      ecom: { eps: 25000, size: 2, groups: 12, retention: 7, wmDelay: 30, p99Lag: 45 },
      mobile: { eps: 80000, size: 1, groups: 8, retention: 3, wmDelay: 60, p99Lag: 300 },
      fanout: { eps: 40000, size: 2.5, groups: 150, retention: 7, wmDelay: 30, p99Lag: 35 },
      replay: { eps: 50000, size: 2, groups: 20, retention: 14, wmDelay: 20, p99Lag: 25 }
    };

    const els = {
      eps: rootEl.querySelector('#psEps'),
      size: rootEl.querySelector('#psSize'),
      groups: rootEl.querySelector('#psGroups'),
      retention: rootEl.querySelector('#psRetention'),
      wmDelay: rootEl.querySelector('#psWmDelay'),
      p99Lag: rootEl.querySelector('#psP99Lag'),
      epsVal: rootEl.querySelector('#psEpsVal'),
      sizeVal: rootEl.querySelector('#psSizeVal'),
      groupsVal: rootEl.querySelector('#psGroupsVal'),
      retentionVal: rootEl.querySelector('#psRetentionVal'),
      wmDelayVal: rootEl.querySelector('#psWmDelayVal'),
      p99LagVal: rootEl.querySelector('#psP99LagVal'),
      metrics: rootEl.querySelector('#psMetrics'),
      verdict: rootEl.querySelector('#psVerdict')
    };

    function recalcPs() {
      if (!els.eps) return;
      const eps = Number(els.eps.value);
      const sizeKB = Number(els.size.value);
      const groups = Number(els.groups.value);
      const retentionDays = Number(els.retention.value);
      const wmDelay = Number(els.wmDelay.value);
      const p99Lag = Number(els.p99Lag.value);

      els.epsVal.textContent = `${(eps / 1000).toFixed(0)}k / с`;
      els.sizeVal.textContent = `${sizeKB} КБ`;
      els.groupsVal.textContent = `${groups} групп`;
      els.retentionVal.textContent = `${retentionDays} дн.`;
      els.wmDelayVal.textContent = `${wmDelay} с`;
      els.p99LagVal.textContent = `${p99Lag} с`;

      // Assume zstd compression ~2.5x on wire/disk for structured events
      const rawIngressMBs = (eps * sizeKB) / 1024;
      const compIngressMBs = rawIngressMBs / 2.2;
      const egressMBs = compIngressMBs * groups;
      const egressGbps = (egressMBs * 8) / 1024;

      // Disk storage with RF=3
      const dailyRawGB = (compIngressMBs * 86400) / 1024;
      const totalDiskTB = (dailyRawGB * retentionDays * 3) / 1024;

      // Cross-AZ egress monthly estimate assuming 2/3 traffic crosses AZ at $0.01/GB
      const crossAzMonthlyTB = (egressMBs * 86400 * 30 * (2 / 3)) / (1024 * 1024);
      const crossAzMonthlyCost = crossAzMonthlyTB * 1024 * 0.01;

      // Estimate late event % using exponential tail fitted to p99Lag (P(X > p99Lag) = 0.01 => lambda = ln(100)/p99Lag)
      const lambda = Math.log(100) / Math.max(1, p99Lag);
      const latePct = Math.min(99, Math.exp(-lambda * wmDelay) * 100);

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Вход (сжатый / сырой)</div>
          <div class="metric-value">${compIngressMBs.toFixed(1)} МБ/с</div>
          <div class="metric-hint">сырой поток: ${rawIngressMBs.toFixed(1)} МБ/с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Исходящий Fan-out (Egress)</div>
          <div class="metric-value">${egressGbps.toFixed(2)} Гбит/с</div>
          <div class="metric-hint">${egressMBs.toFixed(0)} МБ/с на ${groups} групп</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Диск брокеров (RF=3)</div>
          <div class="metric-value">${totalDiskTB.toFixed(1)} ТБ</div>
          <div class="metric-hint">за ${retentionDays} дн. хранения</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка Cross-AZ Egress</div>
          <div class="metric-value">$${Math.round(crossAzMonthlyCost).toLocaleString('ru-RU')}/мес</div>
          <div class="metric-hint">~${crossAzMonthlyTB.toFixed(0)} ТБ/мес без Follower Fetch</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Опоздавшие события (&gt; WM)</div>
          <div class="metric-value">${latePct < 0.05 ? '< 0.05' : latePct.toFixed(2)}%</div>
          <div class="metric-hint">при задержке WM ${wmDelay} с и p99 ${p99Lag} с</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">10G NIC на выдачу</div>
          <div class="metric-value">${Math.max(1, Math.ceil(egressGbps / 7))} узл.</div>
          <div class="metric-hint">минимум брокеров только по сети</div>
        </div>
      `;

      const notes = [];
      if (egressGbps > 15) {
        notes.push(`Исходящий поток ${egressGbps.toFixed(1)} Гбит/с — узкое место уже в сети и счетах за межзонный трафик (~$${Math.round(crossAzMonthlyCost).toLocaleString('ru-RU')}/мес). Включайте Follower Fetching, фильтруйте на брокере или слейте аналитические группы в единый Iceberg/S3 sink.`);
      } else {
        notes.push('Сетевой fan-out укладывается в небольшой кластер, но при росте числа групп следите за стоимостью cross-AZ.');
      }

      if (totalDiskTB > 50) {
        notes.push(`Объём ${totalDiskTB.toFixed(0)} ТБ дорого держать на локальных NVMe — переносите хвост хранения в Tiered Storage (S3), чтобы реплей не вымывал page cache.`);
      }

      if (latePct > 1.5) {
        notes.push(`Доля опоздавших событий (~${latePct.toFixed(1)}%) слишком высока для окна без дообработки: увеличьте задержку Watermark или заведите Allowed Lateness + Side Output.`);
      } else {
        notes.push(`Полнота закрытия окна высокая: за границей Watermark остаётся менее ${Math.max(0.05, latePct).toFixed(2)}% событий.`);
      }

      els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['eps', 'size', 'groups', 'retention', 'wmDelay', 'p99Lag'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcPs);
    });
    rootEl.querySelectorAll('#psPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = psPresets[btn.dataset.preset];
        if (!p) return;
        els.eps.value = p.eps;
        els.size.value = p.size;
        els.groups.value = p.groups;
        els.retention.value = p.retention;
        els.wmDelay.value = p.wmDelay;
        els.p99Lag.value = p.p99Lag;
        recalcPs();
      });
    });
    recalcPs();

    /* 3. Level Tabs */
    const tabsWidget = rootEl.querySelector('#psLevelTabs');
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
    rootEl.querySelectorAll('#psTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Сервис сначала вызывает kafka.publish(orderPaid), а следующей строкой делает db.commit(). Почему это хуже, чем даже обычный обратный dual write?',
        options: [
          'Kafka не поддерживает публикацию до коммита в PostgreSQL',
          'При откате транзакции БД (например, из-за deadlock или нарушения constraint) событие об оплате уже ушло подписчикам, хотя заказа в базе нет',
          'Это замедлит работу Schema Registry',
          'Потребители получат событие дважды'
        ],
        answer: 1,
        explanation: 'Если транзакция в БД откатится, вы получите фантомное событие в шине, которое уже могло запустить доставку или начисление бонусов. Надёжный путь — Transactional Outbox + CDC из WAL.'
      },
      {
        q: '2. В продакшене Debezium читает PostgreSQL через Logical Replication Slot. Ночью коннектор упал и не поднимался 14 часов. Какой главный риск для основной БД?',
        options: [
          'База автоматически удалит таблицу outbox',
          'Увеличатся задержки чтения только на read-репликах',
          'PostgreSQL перестанет удалять старые WAL-сегменты, ожидая слот, и заполнит диск мастера на 100%',
          'Слот автоматически закроется через 5 минут без последствий'
        ],
        answer: 2,
        explanation: 'Активный или неактивный replication slot удерживает WAL до последнего подтверждённого LSN. Без ограничения max_slot_wal_keep_size и мониторинга лага слота падает сам мастер БД.'
      },
      {
        q: '3. К топику с 40 МБ/с событий подключили новый аналитический сервис, который начал реплей за последние 10 дней. Через 5 минут вырос p99 записи у всех продьюсеров на тех же брокерах. В чём причина?',
        options: [
          'Реплей читает старые сегменты с диска, вымывает OS Page Cache и насыщает I/O-подсистему брокеров',
          'Schema Registry не успевает отдавать схемы',
          'Увеличилось число партиций топика',
          'Потребитель заблокировал запись через распределённую блокировку'
        ],
        answer: 0,
        explanation: 'Живые подписчики читают из RAM (page cache), а реплей уходит на диск и вытесняет горячие страницы. Лечится квотами на чтение, Tiered Storage в S3 или отдельным аналитическим слоем (Iceberg/Parquet).'
      },
      {
        q: '4. Команда хочет выкатывать новых издателей и новых подписчиков в любом порядке, а также иметь возможность безопасно откатить релиз. Какой режим совместимости задать в Schema Registry?',
        options: [
          'NONE',
          'BACKWARD',
          'FORWARD',
          'FULL (или FULL_TRANSITIVE)'
        ],
        answer: 3,
        explanation: 'BACKWARD требует сначала обновлять подписчиков, FORWARD — сначала издателей. Только FULL_TRANSITIVE позволяет катить и откатывать обе стороны в произвольном порядке.'
      },
      {
        q: '5. В Flink настроено 5-минутное окно по Event Time с задержкой Watermark 30 секунд. Из 16 партиций Kafka в 15 идёт плотный поток, а в партицию #12 ночью 2 часа не приходило ни одного события. Почему перестали выходить результаты окон?',
        options: [
          'В RocksDB закончилось место на диске',
          'Глобальный Watermark равен минимуму по всем входным партициям — тихая партиция #12 заморозила продвижение времени',
          'В Kafka нельзя смешивать Event Time и партиции',
          'Flink автоматически остановил джобу из-за низкого трафика'
        ],
        answer: 1,
        explanation: 'Пока тихая партиция не помечена как idle (withIdleness), её старый Watermark удерживает общий Watermark оператора, и ни одно окно не может закрыться.'
      },
      {
        q: '6. В топике orders с 12 партициями (ключ — order_id) нагрузка выросла, и администратор увеличил число партиций до 24 прямо на лету. Какую скрытую проблему это создаст?',
        options: [
          'Брокер удалит старые 12 партиций',
          'Старые и новые события одного и того же order_id попадут в разные партиции и могут обработаться в неверном порядке',
          'Все consumer groups потеряют свои оффсеты и начнут с нуля',
          'Protobuf перестанет десериализоваться'
        ],
        answer: 1,
        explanation: 'Изменение N меняет результат hash(key) % N. Пока не дочитаны старые события из старой партиции, новое событие по тому же ключу уже обрабатывается параллельно в новой партиции.'
      }
    ];

    const quizContainer = rootEl.querySelector('#psQuizContainer');
    const quizResetBtn = rootEl.querySelector('#psQuizReset');
    const answers = {};
    function renderQuiz() {
      if (!quizContainer) return;
      const answeredCount = Object.keys(answers).length;
      const correctCount = Object.entries(answers).filter(([i, c]) => quizData[Number(i)].answer === c).length;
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
        `<div class="quiz-score-bar"><span>Отвечено: ${answeredCount} / ${quizData.length}</span><span>Верных решений: ${correctCount} / ${quizData.length}</span></div>`;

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

    /* 6. Practice Notes Button */
    const practiceBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceBtn) {
      practiceBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
