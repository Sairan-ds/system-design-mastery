window.SD_LESSONS['47-api-contracts-and-idempotency'] = {
  lead: 'Плохой код внутри сервиса можно переписать за выходные. Плохой публичный контракт API, отсутствие идемпотентности или ненадёжная схема вебхуков остаются с компанией на годы и ломают интеграции при каждом обновлении клиентов.',
  html: `
    <section class="lesson-section">
      <h2 id="contracts-at-scale">Контракт как граница: почему схемы ломаются при росте команд и ИИ-генерации</h2>
      <p>Пока продукт состоит из одного бэкенда и одного веб-приложения в руках двух инженеров, несогласованное переименование поля в JSON чинится за пять минут в соседней вкладке. Как только появляются мобильные приложения (старые сборки живут в App Store и Google Play по 6–18 месяцев), внешние партнёры и несколько внутренних сервисов, контракт API превращается в самую жёсткую точку соприкосновения всей архитектуры.</p>
      <p>Массовое внедрение ИИ-ассистентов усилило проблему дрейфа контрактов. Когда разработчик просит модель «добавь поле статуса доставки и поправь клиент», генератор легко меняет <code>null</code> на пустую строку, добавляет новое значение в <code>enum</code> без дефолтной ветки на фронтенде или переименовывает вложенный ключ ради более аккуратного стиля. Внутри локальной ветки тесты проходят, а в продакшене старый iOS-клиент падает на парсинге ответа.</p>
      <p>На уровне Staff контракт перестаёт быть «документацией, которую обновляют после релиза». Он становится исполняемым артефактом с четырьмя правилами:</p>
      <ul>
        <li><strong>Единый машиночитаемый источник правды (Contract-First):</strong> спецификация OpenAPI 3.1, <code>.proto</code>-файлы или GraphQL SDL правятся первыми; серверные заглушки, клиентские SDK и TypeScript-типы генерируются из схемы, а не пишутся вручную рядом.</li>
        <li><strong>Автоматический контроль обратной совместимости в CI:</strong> утилиты вроде <code>buf breaking</code> (для Protobuf) и <code>oasdiff</code> (для OpenAPI) блокируют PR при удалении поля, сужении типа, смене обязательности или изменении семантики статус-кода.</li>
        <li><strong>Контрактные тесты потребителей (Consumer-Driven Contracts):</strong> если сервис обслуживает десять внутренних команд, тесты вроде Pact проверяют, какие именно поля реально читает каждый потребитель, до выката новой версии.</li>
        <li><strong>Защитный парсинг на клиенте:</strong> мобильные и партнёрские клиенты обязаны игнорировать неизвестные JSON-поля и иметь ветку <code>UNKNOWN</code> для любого перечисления, чтобы расширение контракта на сервере не ломало старые приложения.</li>
      </ul>

      <div class="callout callout-staff">
        <div class="callout-title">Правило контрактов при AI-разработке</div>
        <p>Если код бэкенда и фронтенда генерируют ИИ-агенты, нельзя полагаться на текстовое описание API в тикете. Передавайте агенту саму схему (<code>openapi.yaml</code> или <code>.proto</code>) как неизменяемый вход и гоняйте валидатор диффа схемы в CI. Машина отлично соблюдает строгие формальные контракты и плохо удерживает негласные договорённости.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="protocol-choice">REST vs gRPC/Protobuf vs GraphQL: честное сравнение и симулятор выбора</h2>
      <p>Выбор протокола редко бывает вопросом вкуса. У каждого подхода своя физика сериализации, своя модель кэширования и своя цена эксплуатации. Ошибка начинается там, где один инструмент пытаются натянуть на все слои: протащить GraphQL для межсервисных вызовов на 30 000 RPS или выставить чистый gRPC наружу партнёрам с корпоративными прокси.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Критерий</th>
              <th>REST / JSON (OpenAPI)</th>
              <th>gRPC / Protobuf (HTTP/2)</th>
              <th>GraphQL (SDL)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Типизация и схема</strong></td>
              <td>Опциональна; держится на дисциплине OpenAPI + валидаторов.</td>
              <td>Жёсткая по умолчанию: бинарный формат и строгий <code>.proto</code>.</td>
              <td>Строгая типизация графа, но без бинарного сжатия на уровне протокола.</td>
            </tr>
            <tr>
              <td><strong>Производительность и трафик</strong></td>
              <td>Средняя: текстовый JSON тратит CPU на парсинг и больше байт в сети.</td>
              <td>Высокая: компактная бинарная сериализация, мультиплексирование HTTP/2, стриминг.</td>
              <td>Убирает over-fetching на мобильных сетях, но создаёт риск тяжёлых вложенных запросов (N+1).</td>
            </tr>
            <tr>
              <td><strong>Кэширование HTTP / CDN</strong></td>
              <td>Из коробки: <code>ETag</code>, <code>Cache-Control</code>, <code>304 Not Modified</code>, CDN.</td>
              <td>Не работает через стандартный HTTP-кэш; кэш строят вручную в приложении.</td>
              <td>Сложно: почти всё идёт через <code>POST /graphql</code>; нужны Persisted Queries.</td>
            </tr>
            <tr>
              <td><strong>Порог входа для внешних клиентов</strong></td>
              <td>Минимальный: достаточно <code>curl</code> и браузера.</td>
              <td>Высокий: нужны генераторы кода, HTTP/2 без ломки на старых прокси или gRPC-Web.</td>
              <td>Средний: удобен фронтендам, но сложен для простых серверных B2B-интеграций.</td>
            </tr>
            <tr>
              <td><strong>Где ломается чаще всего</strong></td>
              <td>Раздутые «универсальные» ответы, нестрогие типы, версионный зоопарк <code>/v1</code>…<code>/v5</code>.</td>
              <td>Попытка отдать наружу браузерам напрямую; переиспользование номеров тегов в <code>.proto</code>.</td>
              <td>Отсутствие лимитов глубины и стоимости запроса (query complexity) → DoS базы одним запросом.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p>На практике зрелые платформы почти всегда комбинируют протоколы по слоям: <strong>gRPC</strong> внутри дата-центра между микросервисами, <strong>REST + OpenAPI</strong> на публичном периметре для партнёров и вебхуков, <strong>GraphQL или BFF</strong> перед сложными веб- и мобильными интерфейсами с десятками разных экранов.</p>

      <div class="widget-card" id="apiProtocolWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор выбора протокола и стратегии контракта</div>
            <div class="widget-subtitle">Задайте профиль нагрузки и клиентов — оцените пригодность REST, gRPC и GraphQL</div>
          </div>
          <span class="badge badge-accent" id="apiBestBadge">Расчёт...</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="apiPresets">
            <button type="button" class="preset-btn" data-preset="payments">Публичный платёжный API</button>
            <button type="button" class="preset-btn" data-preset="mesh">Внутренний mesh (высокий RPS)</button>
            <button type="button" class="preset-btn" data-preset="mobile">Мобильный BFF (много экранов)</button>
            <button type="button" class="preset-btn" data-preset="b2b">Партнёрский B2B-интегратор</button>
          </div>

          <div class="tabs-bar" role="tablist" id="apiAudienceTabs">
            <button type="button" class="tab-btn active" data-aud="public">Публичный API (внешние клиенты)</button>
            <button type="button" class="tab-btn" data-aud="internal">Внутренний (межсервисный)</button>
            <button type="button" class="tab-btn" data-aud="bff">Клиентский BFF (Web / iOS / Android)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="apiRps">Пиковая нагрузка (RPS)</label>
                <span class="calc-field-val" id="apiRpsVal"></span>
              </div>
              <input type="range" id="apiRps" min="100" max="50000" step="100" value="3500" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="apiPayload">Средний размер ответа (КБ)</label>
                <span class="calc-field-val" id="apiPayloadVal"></span>
              </div>
              <input type="range" id="apiPayload" min="1" max="500" step="1" value="24" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="apiClients">Независимых клиентских платформ / команд</label>
                <span class="calc-field-val" id="apiClientsVal"></span>
              </div>
              <input type="range" id="apiClients" min="1" max="30" step="1" value="8" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="apiStrict">Требование к жёсткой типизации (1–10)</label>
                <span class="calc-field-val" id="apiStrictVal"></span>
              </div>
              <input type="range" id="apiStrict" min="1" max="10" step="1" value="8" />
            </div>
          </div>

          <div class="calc-metrics" id="apiMetrics"></div>
          <div class="calc-verdict" id="apiVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="compatibility-versioning">Эволюция схем: совместимость, версионирование и курсорная пагинация</h2>
      <p>При выкатке новой версии сервиса в продакшене всегда существует окно, когда старые и новые экземпляры работают одновременно, а клиенты обновляются месяцами. Поэтому любые правки контракта проверяют по двум направлениям:</p>
      <ul>
        <li><strong>Обратная совместимость (Backward Compatibility):</strong> новый сервер корректно обрабатывает запросы от старых клиентов и читает старые события из очереди.</li>
        <li><strong>Прямая совместимость (Forward Compatibility):</strong> старый клиент не падает, получая ответ от нового сервера с дополнительными полями или новыми состояниями.</li>
      </ul>

      <h3>Механика Protobuf и OpenAPI на уровне байтов</h3>
      <p>В Protobuf имена полей вообще не передаются по сети — вместо них идут числовые номера тегов (wire tags). Из этого вытекают жёсткие правила:</p>
      <ol>
        <li><strong>Никогда не переиспользуйте удалённые номера тегов.</strong> Если поле <code>string phone = 4</code> удалили, а через год другой разработчик завёл <code>int64 amount_cents = 4</code>, старые клиенты и события из Kafka прочитают мусор или упадут при декодировании. Всегда фиксируйте <code>reserved 4; reserved "phone";</code>.</li>
        <li><strong>Смена типа — почти всегда поломка.</strong> Перевод <code>int32</code> в <code>string</code> или поля в <code>repeated</code> ломает бинарный парсер. Вместо правки на месте добавляют новое поле с новым номером, заполняют оба в переходный период (Expand-Contract) и только потом выводят старое.</li>
        <li><strong>Нулевое значение enum — всегда <code>UNSPECIFIED = 0</code>.</strong> Если поле не пришло, Protobuf подставит <code>0</code>; если на нуле стоит реальный бизнес-статус вроде <code>PAID</code>, незаполненное поле превратится в оплаченный заказ.</li>
      </ol>

      <h3>Стратегии версионирования публичного API</h3>
      <p>Большинство изменений должно быть аддитивным (добавление необязательных полей без смены версии). Когда ломающего изменения не избежать, применяют один из двух подходов:</p>
      <ul>
        <li><strong>Мажорная версия в пути (<code>/v1/</code> → <code>/v2/</code>):</strong> прозрачно для кэшей, логов и клиентов, но при частых поломках быстро плодит поддержку 3–4 параллельных веток кода.</li>
        <li><strong>Датированные версии с адаптерами (модель Stripe):</strong> каждый клиент закреплён за датой (например, <code>API-Version: 2025-03-01</code>). Внутри система всегда работает на самой свежей модели данных, а тонкий слой трансформаций на выходе откатывает формат ответа к версии клиента. Это дорого писать в начале, но экономит годы поддержки при тысячах интеграторов.</li>
      </ul>

      <h3>Пагинация: почему OFFSET ломается на больших таблицах</h3>
      <p>Классический запрос <code>SELECT * FROM payments ORDER BY created_at DESC LIMIT 50 OFFSET 100000</code> таит две проблемы. Первая — производительность: базе приходится прочитать и отбросить 100 000 строк, поэтому запрос на 2000-ю страницу деградирует линейно. Вторая — нарушение целостности ленты: пока клиент листает с 1-й страницы на 2-ю, в начало таблицы вставилось 3 новых платежа, и те же 3 записи с конца 1-й страницы снова попадут на 2-ю (или пропадут при удалении).</p>
      <p>Надёжный стандарт для живых списков — <strong>курсорная пагинация (Keyset Pagination)</strong> по уникальному детерминированному ключу сортировки, например паре <code>(created_at, id)</code>:</p>
      <pre><code>SELECT id, created_at, amount, status
FROM payments
WHERE merchant_id = $1
  AND (created_at, id) &lt; ($2, $3)
ORDER BY created_at DESC, id DESC
LIMIT 51;</code></pre>
      <p>Берём <code>limit + 1</code> записей: если пришла 51 строка, значит <code>has_more = true</code>, а непрозрачный курсор <code>next_cursor</code> (base64 от <code>created_at</code> и <code>id</code> 50-й строки) отдаём клиенту. Индекс по <code>(merchant_id, created_at DESC, id DESC)</code> даёт стабильную скорость <code>O(log N)</code> на любой глубине и исключает дубли при вставке новых строк сверху.</p>
    </section>

    <section class="lesson-section">
      <h2 id="idempotency-webhooks">Идемпотентность и надёжные Webhooks: интерактивный контур</h2>
      <p>Сеть гарантирует только одно: клиент может отправить запрос на списание $500 и не получить ответа из-за обрыва соединения уже <em>после</em> того, как сервер зафиксировал транзакцию. Если клиент сделает автоматический ретрай без идемпотентности, пользователь заплатит дважды.</p>
      <p>Полноценная реализация <code>Idempotency-Key</code> (UUIDv4 или UUIDv7, генерируемый клиентом на каждую бизнес-операцию) включает четыре элемента, о которых часто забывают:</p>
      <ol>
        <li><strong>Конкурентная блокировка на время выполнения (In-Flight Lock):</strong> если мобильный клиент дёрнул кнопку дважды за 40 мс и два запроса с одним ключом пришли одновременно, второй не должен запускать бизнес-логику параллельно. Запись ключа вставляется с уникальным ограничением в статусе <code>IN_FLIGHT</code> до старта операции; второй запрос получает <code>409 Conflict</code> (или <code>425 Too Early</code>) с заголовком <code>Retry-After</code>.</li>
        <li><strong>Проверка отпечатка тела (Payload Fingerprint):</strong> вместе с ключом сохраняют <code>SHA-256</code> канонического тела и пути запроса. Если клиент по ошибке прислал тот же <code>Idempotency-Key</code>, но уже на сумму $900 вместо $500, сервер обязан вернуть ошибку <code>422 Unprocessable Entity</code>, а не молча отдать старый ответ на $500.</li>
        <li><strong>Атомарная фиксация результата и Outbox:</strong> сохранение бизнес-результата, переход ключа идемпотентности в <code>COMPLETED</code> с кешированным HTTP-ответом и запись события для вебхука выполняются в одной локальной транзакции БД.</li>
        <li><strong>Осмысленный TTL:</strong> ключи хранят 24–72 часа (или дольше для асинхронных платёжных ретраев) и очищают партиционированием таблицы по времени, а не тяжёлым <code>DELETE</code>.</li>
      </ol>

      <h3>Надёжная доставка Webhooks и защита от SSRF</h3>
      <p>Вебхуки — это обратные HTTP-вызовы в чужую непредсказуемую инфраструктуру. Партнёрский сервер может отвечать 25 секунд, возвращать 503 часами или оказаться злонамеренным URL, указывающим на внутренний сервис метаданных облака (<code>169.254.169.254</code>). Поэтому диспетчер вебхуков всегда отделяют от основного API через очередь и строят со следующими защитами: экспоненциальные ретраи с jitter (например, до 24 часов с переводом в Dead Letter Queue и автоотключением мёртвой подписки), подпись <code>HMAC-SHA256</code> по строке <code>timestamp + "." + raw_body</code> с проверкой окна свежести 5 минут (anti-replay), поддержка двух активных секретов на время плановой ротации и строгая проверка резолвленного IP непосредственно перед TCP-подключением (защита от SSRF и DNS rebinding).</p>

      <div class="widget-card" id="apiFlowWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Архитектура идемпотентного API и безопасного контура Webhooks</div>
            <div class="widget-subtitle">Кликните по любому узлу схемы, чтобы разобрать инварианты, точки отказа и защиту</div>
          </div>
          <span class="badge badge-emerald">Idempotency + Webhooks</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 285" role="img" aria-label="Схема контура идемпотентного API и защищённой доставки вебхуков">
              <defs>
                <marker id="sd47Arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="168" y1="68" x2="224" y2="68" marker-end="url(#sd47Arrow)" />
                <line class="svg-arrow" x1="398" y1="68" x2="454" y2="68" marker-end="url(#sd47Arrow)" />
                <line class="svg-arrow" x1="636" y1="68" x2="686" y2="68" marker-end="url(#sd47Arrow)" />
                <path class="svg-arrow" d="M 756 104 L 756 172 L 642 172" marker-end="url(#sd47Arrow)" />
                <line class="svg-arrow" x1="454" y1="208" x2="380" y2="208" marker-end="url(#sd47Arrow)" />
                <line class="svg-arrow" x1="544" y1="104" x2="544" y2="164" marker-end="url(#sd47Arrow)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="client" tabindex="0">
                <rect x="12" y="32" width="154" height="72" rx="10" />
                <text class="node-label" x="89" y="61" text-anchor="middle">Клиент / SDK</text>
                <text class="node-sub" x="89" y="81" text-anchor="middle">Idempotency-Key + Retry</text>
              </g>

              <g class="svg-node" data-node="gateway" tabindex="0">
                <rect x="228" y="32" width="168" height="72" rx="10" />
                <text class="node-label" x="312" y="61" text-anchor="middle">API Gateway</text>
                <text class="node-sub" x="312" y="81" text-anchor="middle">Schema + Auth + Limits</text>
              </g>

              <g class="svg-node" data-node="idemstore" tabindex="0">
                <rect x="458" y="32" width="176" height="72" rx="10" />
                <text class="node-label" x="546" y="61" text-anchor="middle">Idempotency Store</text>
                <text class="node-sub" x="546" y="81" text-anchor="middle">In-Flight Lock + Hash + TTL</text>
              </g>

              <g class="svg-node" data-node="ledger" tabindex="0">
                <rect x="690" y="32" width="138" height="72" rx="10" />
                <text class="node-label" x="759" y="61" text-anchor="middle">Core + Outbox</text>
                <text class="node-sub" x="759" y="81" text-anchor="middle">ACID-транзакция</text>
              </g>

              <g class="svg-node" data-node="dispatcher" tabindex="0">
                <rect x="458" y="168" width="180" height="78" rx="10" />
                <text class="node-label" x="548" y="198" text-anchor="middle">Webhook Dispatcher</text>
                <text class="node-sub" x="548" y="218" text-anchor="middle">HMAC + Backoff + SSRF Guard</text>
              </g>

              <g class="svg-node" data-node="receiver" tabindex="0">
                <rect x="184" y="168" width="192" height="78" rx="10" />
                <text class="node-label" x="280" y="198" text-anchor="middle">Endpoint партнёра</text>
                <text class="node-sub" x="280" y="218" text-anchor="middle">Verify HMAC + Anti-Replay</text>
              </g>

              <text x="548" y="142" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">Событие в Outbox</text>
              <text x="418" y="198" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">POST + X-Signature</text>
            </svg>
          </div>
          <div class="diagram-inspector" id="apiFlowInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="api-traps">Уровни решений (L4 / L5 / L6+) и 4 ловушки эволюции API</h2>

      <div class="widget-card" id="apiLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение подходов к проектированию API: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: публичный API создания выплат (5 000 RPS) + доставка статусов 1 200 партнёрам + генерация SDK</div>
          </div>
          <span class="badge badge-violet">Кейс: Публичный API выплат</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> делает <code>POST /payouts</code> на REST/JSON, уникальность проверяет по <code>order_id</code> на клиенте, пагинацию делает через <code>page/limit</code>, а вебхук шлёт синхронным <code>HTTP POST</code> прямо из обработчика выплаты.</p>
            <p><strong>Где сломается:</strong> медленный партнёр с ответом 15 секунд займёт все воркеры выплат и уронит API для остальных клиентов; при одновременном двойном ретрае без блокировки уйдут две выплаты; <code>OFFSET</code> на 500 000 записей положит базу.</p>
            <div class="level-verdict"><strong>Вердикт ревью:</strong> небезопасно для финансовых операций и внешних интеграций.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> фиксирует OpenAPI 3.1, добавляет заголовок <code>Idempotency-Key</code> с хранением ответа в БД на 24 часа, переводит списки на keyset-пагинацию и выносит доставку вебхуков в асинхронную очередь с ретраями и подписью HMAC.</p>
            <p><strong>Сильные стороны:</strong> закрыты двойные списания, нет блокировки API на чужих серверах, стабильная скорость списков.</p>
            <div class="level-verdict"><strong>Вердикт ревью:</strong> крепкий Senior-уровень. Не хватает проверки хеша тела при повторном ключе, явного <code>IN_FLIGHT</code>-статуса при конкурентных запросах, защиты диспетчера вебхуков от SSRF и автоматического <code>oasdiff</code> в CI.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Строгий жизненный цикл контракта.</strong> OpenAPI 3.1 лежит в отдельном репозитории контрактов, CI гоняет <code>oasdiff</code> на каждый PR (блокирует ломающие правки), SDK для клиентов и ИИ-агентов генерируются автоматически, а критические изменения выходят через датированный заголовок версии с трансформатором.</p>
            <p><strong>2. Идемпотентность без дыр.</strong> Таблица ключей с составным ключом <code>(merchant_id, idempotency_key)</code>, статусами <code>IN_FLIGHT / COMPLETED</code>, проверкой SHA-256 тела запроса (422 при подмене параметров), атомарной записью в Outbox и партиционированием по дням для мгновенного сброса истёкших ключей.</p>
            <p><strong>3. Изолированный контур вебхуков.</strong> Отдельный пул воркеров с per-merchant rate limit и circuit breaker (один мёртвый партнёр не забивает общую очередь), egress-прокси с запретом приватных IP после DNS-резолва и отключением редиректов, двойной секрет для бесперебойной ротации ключей HMAC и анти-реплей по <code>X-Webhook-Timestamp</code>.</p>
            <div class="level-verdict"><strong>Вердикт ревью:</strong> уровень Staff/Principal. Система выдерживает кривые клиенты, медленных партнёров, попытки SSRF и эволюцию контракта на горизонте лет.</div>
          </div>
        </div>
      </div>

      <h3>4 частые ловушки контрактов API</h3>
      <div class="accordion-list" id="apiTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Тихое ломание клиентов при правке enum и nullability</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> бэкенд (или ИИ-рефакторинг) добавляет в статус заказа новое значение <code>PARTIALLY_REFUNDED</code> или делает поле <code>discount</code> равным <code>null</code> вместо <code>0</code>. Мобильное приложение полугодовой давности падает при открытии истории заказов.</p>
            <p><strong>Защита:</strong> автоматический <code>oasdiff</code> / <code>buf breaking</code> в CI, документированное правило «enum может расширяться» с обязательной веткой <code>default / UNKNOWN</code> на клиенте и контрактные тесты на реальных версиях старых сборок.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Гонка двух параллельных запросов с одним Idempotency-Key</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> сервис проверяет <code>SELECT</code> в таблице ключей, ничего не находит, идёт во внешний банк на 2 секунды и только потом сохраняет ключ. Два параллельных запроса успевают пройти проверку одновременно и проводят двойное списание.</p>
            <p><strong>Защита:</strong> сначала атомарный <code>INSERT ... ON CONFLICT DO NOTHING</code> со статусом <code>IN_FLIGHT</code>; если строка уже существует в <code>IN_FLIGHT</code> — немедленный ответ <code>409 Conflict</code> с <code>Retry-After</code>, если в <code>COMPLETED</code> — возврат сохранённого ответа после сверки хеша тела.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Грязный» GraphQL без лимита глубины и DataLoader</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> один вложенный запрос <code>user → orders → items → merchant → orders</code> порождает 4 000 SQL-запросов (N+1) и укладывает реплику БД за секунду.</p>
            <p><strong>Защита:</strong> обязательный батчинг через DataLoader, подсчёт стоимости запроса (query cost / depth limit) до исполнения и белые списки Persisted Queries на публичном периметре.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Вебхуки как вектор SSRF и источник каскадного падения</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> клиент регистрирует URL вебхука, который через 302-редирект или DNS rebinding указывает на <code>169.254.169.254</code> или внутренний Redis. Либо десятки тысяч событий одного упавшего партнёра забивают общую очередь доставки и тормозят вебхуки остальных клиентов.</p>
            <p><strong>Защита:</strong> запрет HTTP-редиректов, проверка IP после DNS-резолва в кастомном dialer (блок loopback, link-local, RFC 1918), отдельный egress-прокси без доступа к внутренней сети и per-tenant очереди/лимиты в диспетчере.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по контрактам API и Webhooks</h2>
      <div class="widget-card" id="apiQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: API Contracts, Idempotency &amp; Webhooks</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="apiQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="apiQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и спроектируйте спецификацию для одного критичного write-метода и одного вебхука вашего текущего сервиса:</p>
      <ol>
        <li><strong>Контракт и эволюция:</strong> какой протокол вы выбираете на входе и внутри, как проверяете ломающие правки в CI (<code>oasdiff</code> / <code>buf breaking</code>) и как защищаете старых клиентов от новых значений <code>enum</code>?</li>
        <li><strong>Таблица идемпотентности:</strong> запишите первичный ключ, столбцы (<code>status</code>, <code>request_hash</code>, <code>response_code</code>, <code>response_body</code>, <code>expires_at</code>), поведение при параллельном дубле (<code>409</code>) и при подмене тела (<code>422</code>).</li>
        <li><strong>Контур вебхука:</strong> формат заголовка подписи (timestamp + HMAC-SHA256), стратегия ротации секрета, расписание ретраев и защита от SSRF.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и описать контракт</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Stripe Engineering — «Designing Robust and Predictable APIs with Idempotency»</strong> — практический стандарт ключей идемпотентности, восстановления после сбоев и версионирования по датам.</li>
        <li><strong>Brandur Leach — «Implementing Stripe-like Idempotency Keys in Postgres»</strong> — детали атомарных переходов состояний, блокировок и очистки ключей.</li>
        <li><strong>Google API Design Guide (AIP — API Improvement Proposals)</strong> — системные правила эволюции REST/gRPC контрактов, пагинации и кодов ошибок.</li>
        <li><strong>Standard Webhooks Specification (standardwebhooks.com)</strong> — открытый стандарт подписи HMAC, anti-replay временных меток и ротации ключей для вебхуков.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    function pluralRu(n, one, few, many) {
      const abs = Math.abs(Math.round(n));
      const mod100 = abs % 100;
      const mod10 = abs % 10;
      if (mod100 >= 11 && mod100 <= 19) return many;
      if (mod10 === 1) return one;
      if (mod10 >= 2 && mod10 <= 4) return few;
      return many;
    }

    function fmtNum(val) {
      return Number(val).toLocaleString('ru-RU');
    }

    /* 1. Protocol & Contract Strategy Simulator */
    const presets = {
      payments: { aud: 'public', rps: 3500, payload: 12, clients: 18, strict: 9 },
      mesh: { aud: 'internal', rps: 28000, payload: 40, clients: 6, strict: 10 },
      mobile: { aud: 'bff', rps: 6500, payload: 120, clients: 14, strict: 7 },
      b2b: { aud: 'public', rps: 800, payload: 60, clients: 25, strict: 8 }
    };

    let currentAud = 'public';
    const rpsEl = rootEl.querySelector('#apiRps');
    const payloadEl = rootEl.querySelector('#apiPayload');
    const clientsEl = rootEl.querySelector('#apiClients');
    const strictEl = rootEl.querySelector('#apiStrict');

    const rpsValEl = rootEl.querySelector('#apiRpsVal');
    const payloadValEl = rootEl.querySelector('#apiPayloadVal');
    const clientsValEl = rootEl.querySelector('#apiClientsVal');
    const strictValEl = rootEl.querySelector('#apiStrictVal');
    const badgeEl = rootEl.querySelector('#apiBestBadge');
    const metricsEl = rootEl.querySelector('#apiMetrics');
    const verdictEl = rootEl.querySelector('#apiVerdict');

    function clampScore(v) {
      return Math.max(10, Math.min(99, Math.round(v)));
    }

    function updateProtocolSim() {
      if (!rpsEl || !payloadEl || !clientsEl || !strictEl) return;
      const rps = Number(rpsEl.value);
      const payload = Number(payloadEl.value);
      const clients = Number(clientsEl.value);
      const strict = Number(strictEl.value);

      rpsValEl.textContent = `${fmtNum(rps)} RPS`;
      payloadValEl.textContent = `${payload} КБ`;
      clientsValEl.textContent = `${clients} ${pluralRu(clients, 'клиент', 'клиента', 'клиентов')}`;
      strictValEl.textContent = `${strict} / 10`;

      // Base scores
      let rest = 68;
      let grpc = 58;
      let gql = 52;

      if (currentAud === 'public') {
        rest += 22;
        grpc -= 24;
        gql -= 6;
      } else if (currentAud === 'internal') {
        rest -= 6;
        grpc += 28;
        gql -= 18;
      } else {
        rest += 4;
        grpc -= 10;
        gql += 26;
      }

      // RPS impact
      if (rps >= 15000) {
        grpc += 14;
        rest -= 10;
        gql -= 14;
      } else if (rps >= 5000) {
        grpc += 7;
        gql -= 5;
      } else {
        rest += 4;
      }

      // Payload impact
      if (payload >= 100) {
        grpc += 8;
        if (currentAud === 'bff') gql += 10;
        else rest -= 6;
      } else if (payload <= 15) {
        rest += 4;
      }

      // Many diverse clients impact
      if (clients >= 12) {
        if (currentAud === 'bff') gql += 10;
        if (currentAud === 'public') rest += 6;
      }

      // Strict typing requirement
      if (strict >= 8) {
        grpc += 8;
        gql += 5;
        rest -= 3;
      }

      rest = clampScore(rest);
      grpc = clampScore(grpc);
      gql = clampScore(gql);

      const ranking = [
        { key: 'rest', name: 'REST + OpenAPI 3.1', score: rest },
        { key: 'grpc', name: 'gRPC + Protobuf', score: grpc },
        { key: 'gql', name: 'GraphQL (Persisted)', score: gql }
      ].sort((a, b) => b.score - a.score);

      const winner = ranking[0];
      const bandwidthMbps = Math.max(1, Math.round((rps * payload * 8) / 1000));
      const protoSavingsPct = payload >= 50 ? 48 : 35;

      badgeEl.textContent = `Лидер: ${winner.name}`;
      badgeEl.className = 'badge badge-emerald';

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">REST / OpenAPI</div>
          <div class="metric-value" style="color:${winner.key === 'rest' ? 'var(--emerald)' : 'var(--text)'};">${rest} / 100</div>
          <div class="metric-hint">${rest} ${pluralRu(rest, 'балл', 'балла', 'баллов')} пригодности</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">gRPC / Protobuf</div>
          <div class="metric-value" style="color:${winner.key === 'grpc' ? 'var(--emerald)' : 'var(--text)'};">${grpc} / 100</div>
          <div class="metric-hint">экономия трафика ~${protoSavingsPct}%</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">GraphQL SDL</div>
          <div class="metric-value" style="color:${winner.key === 'gql' ? 'var(--emerald)' : 'var(--text)'};">${gql} / 100</div>
          <div class="metric-hint">оценка полосы ~${fmtNum(bandwidthMbps)} Мбит/с</div>
        </div>
      `;

      let evolutionRec = 'Аддитивная эволюция + <code>oasdiff</code> в CI';
      if (winner.key === 'grpc') {
        evolutionRec = '<code>buf breaking</code> в CI + строгий <code>reserved</code> тегов и пагинация по <code>page_token</code>';
      } else if (winner.key === 'gql') {
        evolutionRec = '<code>@deprecated</code> без версий в URL + Persisted Queries + Relay cursor pagination';
      } else if (clients >= 15) {
        evolutionRec = 'OpenAPI 3.1 + датированные версии (модель Stripe) + курсорная пагинация';
      }

      const idemRec =
        rps >= 10000
          ? 'быстрый in-flight lock в Redis/шардированной БД + TTL 24 ч + партиционирование ключей по часам'
          : 'таблица <code>idempotency_keys</code> в PostgreSQL с <code>IN_FLIGHT</code>, SHA-256 тела и TTL 48 ч';

      verdictEl.innerHTML = `<strong>Рекомендация Staff:</strong> для контура с нагрузкой ${fmtNum(rps)} RPS, ответом ${payload} КБ и ${clients} ${pluralRu(clients, 'клиентом', 'клиентами', 'клиентами')} лучше всего ложится <strong>${winner.name}</strong>. Эволюция схемы: ${evolutionRec}. Идемпотентность мутаций: ${idemRec}.`;
    }

    rootEl.querySelectorAll('#apiAudienceTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentAud = btn.dataset.aud;
        rootEl.querySelectorAll('#apiAudienceTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        updateProtocolSim();
      });
    });

    rootEl.querySelectorAll('#apiPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        currentAud = p.aud;
        rpsEl.value = String(p.rps);
        payloadEl.value = String(p.payload);
        clientsEl.value = String(p.clients);
        strictEl.value = String(p.strict);
        rootEl.querySelectorAll('#apiAudienceTabs .tab-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.aud === currentAud);
        });
        updateProtocolSim();
      });
    });

    [rpsEl, payloadEl, clientsEl, strictEl].forEach((el) => {
      if (el) el.addEventListener('input', updateProtocolSim);
    });
    updateProtocolSim();

    /* 2. Interactive SVG Diagram Inspector */
    const nodeInfo = {
      client: {
        title: 'Клиент / SDK (генерация Idempotency-Key)',
        badge: 'Сторона отправителя',
        role: 'Создаёт уникальный ключ операции (UUIDv7) один раз на бизнес-действие до первой отправки и переиспользует его при сетевых повторах.',
        invariant: 'Новый ключ создаётся только для новой бизнес-попытки пользователя, никогда внутри цикла сетевых ретраев.',
        risk: 'Генерация нового ключа на каждый ретрай или повтор старого ключа с изменённой суммой заказа.',
        defense: 'Экспоненциальный backoff с full jitter на <code>409 / 429 / 5xx</code> и чтение <code>Retry-After</code>.'
      },
      gateway: {
        title: 'API Gateway (валидация контракта и периметр)',
        badge: 'Периметр API',
        role: 'Проверяет аутентификацию, квоты Rate Limiter, версию API и базовую валидность схемы до передачи запроса в ядро.',
        invariant: 'Отбрасывает невалидные по схеме и превышающие размер тела запросы до обращения к БД.',
        risk: 'Устаревшие клиенты передают старый формат даты или отсутствующее поле, а новый код молча принимает неполную сущность.',
        defense: 'Слой версионных адаптеров на шлюзе и строгая проверка заголовка <code>Idempotency-Key</code> на всех мутациях.'
      },
      idemstore: {
        title: 'Idempotency Store (In-Flight Lock + Payload Hash)',
        badge: 'Защита от дублей',
        role: 'Атомарно резервирует ключ в статусе <code>IN_FLIGHT</code>, хранит SHA-256 тела запроса и кешированный итоговый ответ.',
        invariant: 'Пара <code>(tenant_id, idempotency_key)</code> уникальна; одновременно выполняется не более одного обработчика на ключ.',
        risk: 'Сбой процесса в статусе <code>IN_FLIGHT</code> «подвешивает» ключ навсегда или повтор ключа с другой суммой возвращает старый 200 OK.',
        defense: 'Короткий lease-таймаут для <code>IN_FLIGHT</code>, сверка SHA-256 (ответ <code>422</code> при несовпадении) и сброс истёкших ключей через дроп дневных партиций.'
      },
      ledger: {
        title: 'Бизнес-ядро + Transactional Outbox',
        badge: 'Источник правды',
        role: 'Выполняет доменную транзакцию, переводит ключ идемпотентности в <code>COMPLETED</code> и записывает событие вебхука в таблицу Outbox.',
        invariant: 'Либо фиксируются и бизнес-состояние, и кэш ответа, и событие вебхука, либо всё откатывается целиком.',
        risk: 'Запись прошла, а публикация события в брокер упала — партнёр никогда не получит вебхук о завершении платежа.',
        defense: 'Transactional Outbox + фоновый релей (или Debezium CDC) с гарантией доставки at-least-once.'
      },
      dispatcher: {
        title: 'Webhook Dispatcher (HMAC + SSRF Guard + Backoff)',
        badge: 'Исходящая доставка',
        role: 'Читает события из очереди, подписывает тело секретом партнёра и доставляет POST-запросы с изоляцией очередей по мерчантам.',
        invariant: 'Доставка никогда не блокирует основной синхронный API и не может обратиться к внутренней сети облака.',
        risk: 'SSRF-атака через DNS rebinding или 302-редирект, а также исчерпание воркеров из-за одного зависшего партнёра.',
        defense: 'Запрет редиректов, проверка IP в кастомном dialer (блок RFC 1918 и <code>169.254.169.254</code>), таймаут 5 с, per-tenant circuit breaker и DLQ.'
      },
      receiver: {
        title: 'Endpoint партнёра (Verify HMAC + Anti-Replay)',
        badge: 'Приёмник событий',
        role: 'Проверяет криптографическую подпись, отбрасывает просроченные события, дедуплицирует по <code>event_id</code> и быстро отвечает 200 OK.',
        invariant: 'Сравнение подписи выполняется функцией с постоянным временем (<code>crypto.timingSafeEqual</code>), а тяжёлая обработка идёт асинхронно.',
        risk: 'Приёмник держит соединение 20 секунд, диспетчер ловит таймаут и шлёт дубли; либо злоумышленник повторяет перехваченный запрос (replay).',
        defense: 'Сверка <code>HMAC-SHA256(ts + "." + raw_body)</code> с окном 5 минут, поддержка двух секретов при ротации и идемпотентная таблица <code>processed_events</code>.'
      }
    };

    const inspectorEl = rootEl.querySelector('#apiFlowInspector');
    const svgNodes = rootEl.querySelectorAll('#apiFlowWidget .svg-node');

    function selectApiNode(nodeKey) {
      const info = nodeInfo[nodeKey];
      if (!info || !inspectorEl) return;
      svgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === nodeKey));
      inspectorEl.innerHTML = `
        <div class="inspector-head">
          <span class="inspector-title">${info.title}</span>
          <span class="badge badge-accent">${info.badge}</span>
        </div>
        <p style="margin:0;">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label">Главный инвариант</div>
            <div>${info.invariant}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label">Типовая точка отказа</div>
            <div>${info.risk}</div>
          </div>
          <div class="inspector-cell" style="grid-column: 1 / -1;">
            <div class="inspector-cell-label">Защита уровня Staff</div>
            <div>${info.defense}</div>
          </div>
        </div>
      `;
    }

    svgNodes.forEach((node) => {
      node.addEventListener('click', () => selectApiNode(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectApiNode(node.dataset.node);
        }
      });
    });
    selectApiNode('client');

    /* 3. Tabs L4/L5/L6 */
    const tabsWidget = rootEl.querySelector('#apiLevelsWidget');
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
    rootEl.querySelectorAll('#apiTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz (answers spread across 0, 1, 2, 3) */
    const quizData = [
      {
        q: '1. Клиент прислал повторный запрос с тем же Idempotency-Key, но изменил поле amount с 1000 на 5000. Как должен ответить сервер?',
        options: [
          'Молча вернуть сохранённый ответ на 1000, потому что ключ совпал',
          'Пересписать разницу 4000 и обновить запись в таблице ключей',
          'Сравнить SHA-256 отпечаток запроса с сохранённым и вернуть ошибку 422 (или 409) о несовпадении параметров для этого ключа',
          'Удалить старый ключ и выполнить новый платёж на 5000'
        ],
        answer: 2,
        explanation: 'Повторное использование Idempotency-Key с другим телом — баг на клиенте. Если молча вернуть старый 200 OK, клиент решит, что списал 5000, хотя реально списалось 1000.'
      },
      {
        q: '2. Почему в Protobuf опасно удалять поле с номером тега 7 и через полгода назначать тег 7 новому полю другого типа?',
        options: [
          'В бинарном формате передаются только номера тегов, а не имена полей: старые клиенты и архивные события в Kafka прочитают новые байты как старый тип и сломаются или исказят данные',
          'Компилятор protoc запрещает любые номера больше 5',
          'Это увеличивает размер пакета HTTP/2 в три раза',
          'Это ломает только REST-шлюз, но безопасно для gRPC'
        ],
        answer: 0,
        explanation: 'Номер тега — постоянный идентификатор поля на проводе. Удалённые теги всегда фиксируют директивой <code>reserved</code>.'
      },
      {
        q: '3. Что происходит, если два параллельных POST-запроса с одинаковым Idempotency-Key приходят на сервер с разницей в 15 мс, пока первый ещё выполняется?',
        options: [
          'Оба запроса должны выполниться параллельно, а победит последний',
          'Сервер обязан вернуть 500 Internal Server Error обоим клиентам',
          'Второй запрос нужно поставить в вечное ожидание без таймаута',
          'Первый запрос атомарно фиксирует ключ в статусе IN_FLIGHT; второй видит активный lock и получает 409 Conflict с Retry-After (либо ждёт ответа до истечения короткого таймаута)'
        ],
        answer: 3,
        explanation: 'Без атомарного IN_FLIGHT-резервирования проверка SELECT → бизнес-логика → INSERT создаёт классическое окно гонки и двойное списание.'
      },
      {
        q: '4. Почему для быстро обновляемой ленты транзакций на 50 млн строк выбирают курсорную (keyset) пагинацию вместо OFFSET?',
        options: [
          'OFFSET не поддерживается в PostgreSQL после 14-й версии',
          'Keyset-пагинация по индексу (created_at, id) работает за O(log N) на любой глубине и не дублирует/не пропускает строки при вставке новых записей в начало ленты',
          'Курсорная пагинация автоматически шифрует персональные данные',
          'Курсорная пагинация позволяет прыгнуть сразу на страницу 742 без чтения предыдущих'
        ],
        answer: 1,
        explanation: 'OFFSET заставляет БД отбрасывать тысячи строк на глубоких страницах и сдвигает окно при каждой новой вставке. Цена keyset — отказ от произвольных прыжков по номерам страниц.'
      },
      {
        q: '5. Какая защита в диспетчере вебхуков закрывает атаку SSRF через DNS rebinding?',
        options: [
          'Проверка резолвленного IP непосредственно в кастомном сетевом dialer перед установкой TCP-соединения (блокировка приватных и link-local подсетей) плюс запрет HTTP-редиректов',
          'Проверка регулярным выражением, что URL начинается с https:// и не содержит слово localhost',
          'Увеличение таймаута HTTP-клиента до 60 секунд',
          'Подпись тела запроса с помощью HMAC-SHA256'
        ],
        answer: 0,
        explanation: 'Регулярка по домену и ранняя проверка DNS до запроса не спасают от DNS rebinding (когда первый ответ возвращает публичный IP, а второй через 1 с — 169.254.169.254). Проверять нужно именно конечный IP на уровне dialer.'
      },
      {
        q: '6. Зачем в подпись вебхука HMAC-SHA256 включают временную метку X-Webhook-Timestamp вместе с сырым телом запроса?',
        options: [
          'Чтобы сжать JSON-тело перед отправкой',
          'Чтобы заменить TLS-шифрование на уровне сети',
          'Чтобы защититься от replay-атак (повторной отправки перехваченного валидного запроса позже окна в 5 минут) и не дать подменить метку времени без поломки подписи',
          'Чтобы партнёр мог не хранить event_id для дедупликации'
        ],
        answer: 2,
        explanation: 'Включение timestamp в подписываемую строку не позволяет злоумышленнику переслать старый запрос с новым временем, а отклонение запросов старше 5 минут закрывает replay-окно.'
      }
    ];

    const quizContainer = rootEl.querySelector('#apiQuizContainer');
    const quizResetBtn = rootEl.querySelector('#apiQuizResetBtn');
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
          <span>Отвечено: ${answeredCount} из ${quizData.length} ${pluralRu(quizData.length, 'вопроса', 'вопросов', 'вопросов')}</span>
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
