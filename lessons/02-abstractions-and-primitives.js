window.SD_LESSONS['02-abstractions-and-primitives'] = {
  lead: 'Локальный вызов функции либо возвращает результат, либо роняет процесс. В распределённой системе запрос может уйти в сеть, выполниться на удалённом сервере, а ответ потеряется по дороге. Из этой единственной неопределённости вырастают таймауты, логические часы и идемпотентность.',
  html: `
    <section class="lesson-section">
      <h2 id="fallacies">8 заблуждений о распределённых вычислениях</h2>
      <p>В 1994 году Питер Дойч и инженеры Sun Microsystems сформулировали восемь ложных предпосылок, с которыми разработчики переносят привычки монолита в сеть. За тридцать лет каналы ускорились с 10 Мбит/с до 400 Гбит/с, но физика отказов не изменилась. Каждый инцидент в микросервисной архитектуре почти всегда сводится к нарушению одного из этих пунктов.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Заблуждение</th>
              <th>Реальность продакшена</th>
              <th>Архитектурная защита</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>1. Сеть надёжна</strong></td>
              <td>Свичи перезагружаются, сетевые карты сбрасывают пакеты, BGP-маршруты перестраиваются, а при 0,1% потерь TCP резко режет окно перегрузки.</td>
              <td>Таймауты на каждом уровне, ограниченные ретраи с jitter, circuit breaker и проверка контрольных сумм.</td>
            </tr>
            <tr>
              <td><strong>2. Задержка равна нулю</strong></td>
              <td>Чтение из L1-кэша CPU занимает ~1 нс, из RAM ~100 нс, а RPC в соседнюю стойку ~300–500 мкс (в 3 000–5 000 раз медленнее). Запрос из Франкфурта в Вирджинию упирается в 75–90 мс RTT.</td>
              <td>Батчинг вместо чатти-вызовов (N+1 по сети убивает p99), локальные кэши, перенос вычислений ближе к данным.</td>
            </tr>
            <tr>
              <td><strong>3. Полоса бесконечна</strong></td>
              <td>Даже 25 Gbps канал легко забить некомпрессированным JSON, сериализацией полных графов сущностей или одновременной репликацией 400 ГБ снапшота БД.</td>
              <td>Бинарные протоколы (Protobuf), сжатие (zstd/lz4), пагинация, троттлинг фоновой репликации и компакшена.</td>
            </tr>
            <tr>
              <td><strong>4. Сеть безопасна</strong></td>
              <td>Периметровая защита рушится при компрометации любого одного контейнера или сторонней библиотеки.</td>
              <td>Zero Trust внутри кластера: mTLS между сервисами, короткоживущие сертификаты (SPIFFE/SPIRE), авторизация на каждый RPC.</td>
            </tr>
            <tr>
              <td><strong>5. Топология не меняется</strong></td>
              <td>В Kubernetes поды переезжают каждые минуты, IP-адреса переиспользуются, а зоны доступности изолируются при учениях.</td>
              <td>Service discovery, клиентская или прокси-балансировка (Envoy), отказ от захардкоженных IP и вечных TCP-пулов без ротации.</td>
            </tr>
            <tr>
              <td><strong>6. Администратор один</strong></td>
              <td>Продукт зависит от чужих платёжных шлюзов, облачных БД, CDN и команд со своим графиком релизов и деградаций.</td>
              <td>Жёсткие контракты (версионирование схем), изоляция пулов (bulkhead) и готовность работать при отказе внешней зависимости.</td>
            </tr>
            <tr>
              <td><strong>7. Передача данных бесплатна</strong></td>
              <td>В AWS и GCP межзональный трафик (cross-AZ) стоит ~$0.01–0.02 за ГБ в обе стороны. Чатти-кластер Kafka или Cassandra между 3 AZ легко сжигает десятки тысяч долларов в месяц только на трафике.</td>
              <td>Топологически осведомлённая маршрутизация (locality-aware routing), чтение с локальной реплики в той же AZ, учёт egress в расчётах.</td>
            </tr>
            <tr>
              <td><strong>8. Сеть однородна</strong></td>
              <td>Клиенты сидят на старых Android в метро с 3G, 20% потерь пакетов и MTU 1280 байт, а часть бэкендов крутится на ARM и x86 с разным размером кэша.</td>
              <td>Адаптивные протоколы (HTTP/3, gRPC), сжатие, деградация качества медиа и тестирование под искусственной потерей пакетов (tc/netem).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Цена скрытого cross-AZ трафика</div>
        <p>На собеседовании и в RFC уровня Staff полезно помнить про седьмое заблуждение. Если 500 МБ/с внутреннего трафика случайно ходят между зонами доступности из-за случайного Round Robin, за месяц набегает ~1,3 ПБ трафика и ~$26 000 счета сверх серверов. Настройка zone-aware routing в Envoy и чтение с локальной реплики в той же AZ срезают и p99, и чек облака.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="partial-failures">Частичные отказы, таймауты и серая зона неизвестности</h2>
      <p>На одном компьютере отказ обычно бинарен: либо память сломана и ядро падает в kernel panic, либо инструкция выполнилась. В распределённой системе доминируют <strong>частичные отказы</strong>: 95% узлов здоровы, один узел отвечает за 12 секунд вместо 15 мс, а второй вообще замолчал из-за паузы сборщика мусора или переполнения диска.</p>
      <p>Когда клиент отправляет запрос на списание денег и не получает ответа за 2 секунды, он попадает в фундаментальную неопределённость. Невозможно отличить шесть разных сценариев по одному факту отсутствия ответа. Нажмите на каждый узел схемы ниже, чтобы увидеть, что произошло на самом деле и как система должна реагировать.</p>

      <div class="widget-card" id="failurePathWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Шесть причин таймаута в одном RPC (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по любому участку пути, чтобы разобрать точку отказа и безопасную реакцию</div>
          </div>
          <span class="badge badge-rose">Серая зона: ответ не пришёл</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 255" role="img" aria-label="Шесть точек возможного сбоя при одном сетевом запросе">
              <defs>
                <marker id="arrow-02" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="126" y1="68" x2="182" y2="68" marker-end="url(#arrow-02)" />
                <line class="svg-arrow" x1="322" y1="68" x2="378" y2="68" marker-end="url(#arrow-02)" />
                <line class="svg-arrow" x1="518" y1="68" x2="574" y2="68" marker-end="url(#arrow-02)" />
                <path class="svg-arrow" d="M 644 102 L 644 148" marker-end="url(#arrow-02)" />
                <line class="svg-arrow" x1="574" y1="184" x2="518" y2="184" marker-end="url(#arrow-02)" />
                <line class="svg-arrow" x1="378" y1="184" x2="126" y2="184" marker-end="url(#arrow-02)" stroke-dasharray="5 4" />
                <path class="svg-arrow" d="M 68 150 L 68 104" marker-end="url(#arrow-02)" stroke-dasharray="5 4" />
              </g>

              <g class="svg-node active" data-node="req_lost" tabindex="0">
                <rect x="14" y="34" width="112" height="68" rx="10" />
                <text class="node-label" x="70" y="63" text-anchor="middle">1. Клиент</text>
                <text class="node-sub" x="70" y="82" text-anchor="middle">Timeout: 2000ms</text>
              </g>

              <g class="svg-node" data-node="net_req" tabindex="0">
                <rect x="184" y="34" width="138" height="68" rx="10" />
                <text class="node-label" x="253" y="63" text-anchor="middle">2. Сеть (туда)</text>
                <text class="node-sub" x="253" y="82" text-anchor="middle">Packet drop / queue</text>
              </g>

              <g class="svg-node" data-node="node_pause" tabindex="0">
                <rect x="380" y="34" width="138" height="68" rx="10" />
                <text class="node-label" x="449" y="63" text-anchor="middle">3. Сервер: пауза</text>
                <text class="node-sub" x="449" y="82" text-anchor="middle">GC / CPU / Lock</text>
              </g>

              <g class="svg-node" data-node="db_commit" tabindex="0">
                <rect x="576" y="34" width="140" height="68" rx="10" />
                <text class="node-label" x="646" y="63" text-anchor="middle">4. Запись в БД</text>
                <text class="node-sub" x="646" y="82" text-anchor="middle">COMMIT выполнен</text>
              </g>

              <g class="svg-node" data-node="post_crash" tabindex="0">
                <rect x="576" y="150" width="140" height="68" rx="10" />
                <text class="node-label" x="646" y="179" text-anchor="middle">5. Краш после</text>
                <text class="node-sub" x="646" y="198" text-anchor="middle">OOM до ответа</text>
              </g>

              <g class="svg-node" data-node="net_resp" tabindex="0">
                <rect x="380" y="150" width="138" height="68" rx="10" />
                <text class="node-label" x="449" y="179" text-anchor="middle">6. Сеть (обратно)</text>
                <text class="node-sub" x="449" y="198" text-anchor="middle">Ответ потерян</text>
              </g>

              <g class="svg-node" data-node="client_retry" tabindex="0">
                <rect x="14" y="150" width="112" height="68" rx="10" />
                <text class="node-label" x="70" y="179" text-anchor="middle">Ретрай?</text>
                <text class="node-sub" x="70" y="198" text-anchor="middle">Дубль без ключа</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="failureInspector"></div>
        </div>
      </div>

      <h3>Как выбирать таймауты и обнаруживать отказы</h3>
      <p>Единственный способ выйти из бесконечного ожидания в асинхронной сети — таймаут. Но таймаут всегда ошибается в одну из двух сторон:</p>
      <ul>
        <li><strong>Слишком короткий таймаут</strong> объявляет здоровый узел мёртвым при кратком всплеске нагрузки. Клиенты начинают ретраить, трафик удваивается, и медленный узел гарантированно падает, запуская каскад на соседях.</li>
        <li><strong>Слишком длинный таймаут</strong> (например, 60 секунд по умолчанию в старых HTTP-клиентах) держит потоки и сокеты занятыми. При 500 RPS и 60-секундном зависании потребуется 30 000 одновременных слотов — пул воркеров кончится за секунды.</li>
      </ul>
      <p>На практике используют <strong>три правила таймаутов</strong>: разделяйте <code>connect timeout</code> (обычно 100–500 мс) и <code>read/request timeout</code> (ориентир 2–3× от p99 здорового сервиса); пробрасывайте оставшийся дедлайн по цепочке вызовов (<code>grpc-timeout</code>), чтобы сервис C не делал работу, от которой сервис A уже отказался; для кластерных heartbeats применяйте адаптивные детекторы вроде <strong>Phi Accrual Failure Detector</strong> (используется в Cassandra и Akka), который оценивает вероятность отказа по реальному распределению задержек, а не по жёсткой константе.</p>
    </section>

    <section class="lesson-section">
      <h2 id="clocks">Время и порядок событий: физические, монотонные и логические часы</h2>
      <p>Одна из самых дорогих ошибок в распределённых БД — попытка упорядочить записи с разных серверов по системному времени <code>System.currentTimeMillis()</code> (wall-clock / time-of-day clock). Физические кварцевые генераторы в серверах плывут со скоростью 10–50 ppm (до ~4 секунд в сутки). Демон NTP периодически подправляет часы, и если расхождение превышает 128 мс, NTP может совершить резкий <strong>скачок назад</strong>.</p>
      <p>Даже в одном дата-центре с локальным stratum-1 NTP сервером погрешность синхронизации составляет 1–10 мс, а при сетевой перегрузке подскакивает до 50–200 мс. Это означает два жёстких следствия:</p>
      <ul>
        <li><strong>Нельзя мерить длительность операций по wall-clock.</strong> Для таймаутов, метрик и TTL внутри одного узла всегда берите <strong>монотонные часы</strong> (<code>CLOCK_MONOTONIC</code> / <code>time.monotonic()</code> / <code>System.nanoTime()</code>). Они идут только вперёд и не прыгают при синхронизации NTP, но их значения бессмысленно сравнивать между разными машинами.</li>
        <li><strong>Нельзя опираться на Last-Write-Wins (LWW) по wall-clock без понимания потерь.</strong> Если сервер B спешит на 40 мс относительно сервера A, запись на A, случившаяся на 20 мс позже, получит меньшую метку и будет молча уничтожена при разрешении конфликта.</li>
      </ul>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Тип часов</th>
              <th>Что гарантирует</th>
              <th>Чего НЕ гарантирует</th>
              <th>Где применяют</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Wall-clock (NTP)</strong></td>
              <td>Приблизительное календарное время UTC.</td>
              <td>Монотонность и точный порядок между узлами (дрейф 1–100 мс).</td>
              <td>Логи для человека, отображение дат в UI, грубые бизнес-сроки.</td>
            </tr>
            <tr>
              <td><strong>Monotonic clock</strong></td>
              <td>Строгий рост на одном хосте, нечувствительность к NTP step.</td>
              <td>Смысл при сравнении двух разных серверов.</td>
              <td>Таймауты, измерение latency, локальные lease и rate limit окна.</td>
            </tr>
            <tr>
              <td><strong>Lamport Clocks</strong></td>
              <td>Если событие A причинно предшествовало B (<code>A → B</code>), то <code>L(A) &lt; L(B)</code>.</td>
              <td>Обратное неверно: из <code>L(A) &lt; L(B)</code> нельзя понять, причинно ли они связаны или конкурентны.</td>
              <td>Тотальный порядок в распределённых алгоритмах (пара <code>(counter, node_id)</code>).</td>
            </tr>
            <tr>
              <td><strong>Vector Clocks</strong></td>
              <td>Точно отличают причинную связь (<code>A → B</code>) от конкурентного конфликта (<code>A ∥ B</code>).</td>
              <td>Растут линейно от числа узлов/клиентов (раздувание метаданных).</td>
              <td>Dynamo, Riak, обнаружение конкурентных веток записи.</td>
            </tr>
            <tr>
              <td><strong>Hybrid Logical Clocks (HLC)</strong></td>
              <td>Каузальный порядок как у Lamport + близость к физическому времени (привязаны к NTP с ограниченным дрейфом).</td>
              <td>При дрейфе выше <code>max_offset</code> (обычно 250–500 мс) узел вынужден ждать или отключаться.</td>
              <td>CockroachDB, YugabyteDB, MongoDB cluster time.</td>
            </tr>
            <tr>
              <td><strong>Google TrueTime</strong></td>
              <td>Возвращает интервал <code>[earliest, latest]</code> с атомными часами + GPS (погрешность ε ≈ 1–7 мс).</td>
              <td>Требует специализированного железа и ожидания <code>commit-wait</code> (2ε) на записи.</td>
              <td>Google Spanner (глобальная внешняя согласованность).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="hlcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор часов: почему Wall-Clock ломает порядок, а HLC спасает</div>
            <div class="widget-subtitle">Задайте рассинхрон часов узла B и прошагайте передачу события A → B → C</div>
          </div>
          <span class="badge badge-violet">Lamport / HLC</span>
        </div>
        <div class="widget-body">
          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="clockSkewRange">Отставание часов Узла B от Узла A</label>
                <span class="calc-field-val" id="clockSkewVal"></span>
              </div>
              <input type="range" id="clockSkewRange" min="-150" max="150" step="10" value="-80" />
            </div>
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="netDelayRange">Сетевая задержка сообщения (one-way)</label>
                <span class="calc-field-val" id="netDelayVal"></span>
              </div>
              <input type="range" id="netDelayRange" min="5" max="100" step="5" value="15" />
            </div>
          </div>

          <div class="calc-metrics" id="hlcMetrics"></div>
          <div class="calc-verdict" id="hlcVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="protocols">Сетевые протоколы: TCP, HTTP/2, HTTP/3 (QUIC) и gRPC</h2>
      <p>Выбор транспортного протокола напрямую определяет хвостовую задержку на мобильных сетях и стоимость CPU внутри дата-центра. Сравним четыре базовых слоя, которые постоянно всплывают в проектировании API и межсервисного взаимодействия.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Протокол</th>
              <th>Установка соединения</th>
              <th>Мультиплексирование и HOL Blocking</th>
              <th>Когда выбирать</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>HTTP/1.1 поверх TCP+TLS</strong></td>
              <td>TCP (1 RTT) + TLS 1.3 (1 RTT) = 2 RTT до первого запроса.</td>
              <td>1 запрос за раз на соединение (pipelining сломан прокси). Браузеры держат до 6 TCP-соединений на домен.</td>
              <td>Простые публичные API, кэшируемые запросы через старые корпоративные прокси.</td>
            </tr>
            <tr>
              <td><strong>HTTP/2 поверх TCP+TLS</strong></td>
              <td>2 RTT (TCP + TLS 1.3).</td>
              <td>Сотни потоков (streams) в одном TCP, бинарные фреймы, сжатие заголовков HPACK. <strong>Ловушка:</strong> потеря 1 TCP-пакета останавливает <em>все</em> потоки в соединении (TCP-level HOL blocking).</td>
              <td>Внутренний RPC в стабильной сети дата-центра, мультиплексирование веб-ассетов.</td>
            </tr>
            <tr>
              <td><strong>HTTP/3 поверх QUIC (UDP)</strong></td>
              <td>1 RTT (TLS 1.3 встроен в handshake), 0-RTT при повторном подключении (осторожно: 0-RTT уязвим к replay-атакам).</td>
              <td>Независимые потоки внутри QUIC: потеря пакета в потоке 1 не тормозит поток 2. Connection ID сохраняет сессию при переключении Wi-Fi → 5G.</td>
              <td>Мобильные клиенты, нестабильные сети с потерями 1–5%, Edge/CDN.</td>
            </tr>
            <tr>
              <td><strong>gRPC (HTTP/2 + Protobuf)</strong></td>
              <td>Долгоживущие пулы поверх HTTP/2.</td>
              <td>Строгие контракты <code>.proto</code>, двусторонний стриминг, проброс дедлайнов, компактность (в 3–6 раз меньше JSON). <strong>Ловушка:</strong> L4 балансировщик приклеивает все RPC одного HTTP/2-соединения к одному бэкенд-поду.</td>
              <td>Внутренние микросервисы с высоким RPS и жёстким бюджетом latency. Балансировать только на L7 (Envoy / клиентский LB).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-trap">
        <div class="callout-title">Классическая авария gRPC + L4 Load Balancer</div>
        <p>Команда переводит сервис с HTTP/1.1 на gRPC за AWS NLB (L4) и масштабирует бэкенд с 5 до 20 подов под пиковой нагрузкой. Новые 15 подов стоят с 0% CPU, а старые 5 падают от перегрузки. Причина: клиенты держат одно долгоживущее HTTP/2-соединение, и L4-балансировщик распределяет <em>соединения</em>, а не отдельные запросы. Лечится L7-балансировкой (Envoy/Istio) или клиентской балансировкой с периодическим <code>max_connection_age</code> (например, 5–10 минут).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="idempotency">Семантики доставки и идемпотентность</h2>
      <p>Из-за серой зоны таймаутов сеть сама по себе никогда не даёт «ровно однократную» доставку. Между двумя узлами возможны только два честных режима транспорта и один архитектурный паттерн поверх них:</p>
      <ul>
        <li><strong>At-most-once (не более одного раза):</strong> отправили запрос и не ретраим при таймауте. Дублей нет, но часть событий теряется. Подходит для метрик, телеметрии GPS и логов кликов.</li>
        <li><strong>At-least-once (как минимум один раз):</strong> ретраим до получения подтверждения. Потерь нет, но дубли гарантированы (при потере ACK, краше воркера до коммита оффсета или ребалансировке).</li>
        <li><strong>Effectively-once (эффективно один раз):</strong> это <em>at-least-once доставка + идемпотентная обработка</em> на стороне получателя. Сообщение может прийти трижды, но состояние системы изменится ровно один раз.</li>
      </ul>

      <h3>Как реализовать идемпотентность без дыр</h3>
      <p>Недостаточно просто проверить <code>if (redis.exists(key)) return 200;</code> перед записью в PostgreSQL. Между проверкой в Redis и записью в БД есть окно гонки, а при падении между двумя базами ключ либо потеряется, либо заблокирует повтор после отката.</p>
      <pre><code>-- Надёжный паттерн: таблица идемпотентности в той же транзакции БД
BEGIN;
  INSERT INTO idempotency_keys (key, request_hash, status, created_at)
  VALUES ($1, $2, 'in_progress', now())
  ON CONFLICT (key) DO NOTHING
  RETURNING key;
  -- Если ничего не вернулось: либо запрос уже выполнен (отдаём сохранённый ответ),
  -- либо ещё в работе (409 Conflict / Retry-After), либо другой request_hash (422).

  -- Выполняем бизнес-изменение (списание баланса, создание заказа)
  UPDATE accounts SET balance = balance - $3 WHERE id = $4 AND balance >= $3;

  UPDATE idempotency_keys
  SET status = 'completed', response_code = 200, response_body = $5
  WHERE key = $1;
COMMIT;</code></pre>
      <p>Обратите внимание на <code>request_hash</code>: если клиент по ошибке переиспользовал старый <code>Idempotency-Key</code> для другой суммы списания, сервер должен вернуть ошибку 422, а не молча отдать старый ответ 200 OK. Ключи хранят с ограниченным TTL (обычно 24–72 часа для API-платежей), после чего очищают партиционированием по дате.</p>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: защита платёжного вызова</h2>
      <p>Ситуация на интервью и в реальной системе: <strong>«Сервис заказов вызывает внешний сервис биллинга <code>POST /charge</code>. Иногда биллинг отвечает по 5 секунд или обрывает соединение. Как сделать интеграцию надёжной?»</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение подходов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Переключайте уровни, чтобы увидеть эволюцию работы с отказами сети</div>
          </div>
          <span class="badge badge-violet">Кейс: ненадёжный RPC списания</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> поставить таймаут 3 секунды и обернуть вызов в цикл на 3 ретрая с паузой 1 секунда. Если три попытки упали — вернуть пользователю ошибку «попробуйте позже».</p>
            <p><strong>Что сломается:</strong> первый вызов мог успешно списать деньги, но ответ потерялся на 3,1-й секунде. Второй и третий ретрай спишут деньги повторно. А если биллинг просто перегружен, синхронные ретраи с одинаковой паузой утроят трафик в одну секунду и добьют его окончательно.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> опасный паттерн для денежных операций — нет идемпотентности и нет защиты от retry storm.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> генерировать <code>Idempotency-Key</code> на стороне сервиса заказов и сохранять его в таблице заказа до первого запроса. Настроить экспоненциальный backoff с jitter, ограничить число ретраев и добавить circuit breaker. При таймауте переводить заказ в статус <code>PENDING</code> и допроверять статус фоном.</p>
            <p><strong>Сильные стороны:</strong> снят риск двойного списания, ретраи не синхронизированы в пик, учтён статус неопределённости после таймаута.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> крепкий Senior. Система безопасна для денег и переживает кратковременный сбой биллинга.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Retry budget вместо фиксированного числа попыток.</strong> Ограничивает суммарную долю ретраев на уровне клиента (например, не более 10% от общего RPS) и запрещает ретраить на каждом слое цепочки (иначе 3 слоя × 3 ретрая = 27× усиление трафика).</p>
            <p><strong>2. Проброс дедлайнов и изоляция пула (bulkhead).</strong> Вызовы в биллинг идут через отдельный ограниченный пул соединений/семафор. Если биллинг тормозит, это не блокирует просмотр каталога и корзину. Сквозной дедлайн отменяет висящий запрос, если клиент уже ушёл.</p>
            <p><strong>3. Согласование состояния (reconciliation) и outbox.</strong> Статус <code>UNKNOWN</code> закрывается двумя путями: вебхуком от биллинга и периодическим поллингом по <code>Idempotency-Key</code> с отсечкой по TTL, плюс ночная сверка реестра с банком на случай расхождений контракта.</p>
            <p><strong>4. Безопасный выбор транспорта.</strong> Проверяет, что L7-прокси на пути не делает скрытые авторетраи на HTTP 502/504 для <code>POST</code> (частая скрытая настройка Envoy/Nginx), и мониторит долю ответов в статусе <code>UNKNOWN</code> как отдельный SLI.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень — контроль усиления нагрузки по всей цепочке, изоляция отказов и закрытие крайних состояний сверкой.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 производственные ловушки сети и времени</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Мультипликативные ретраи по цепочке сервисов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> цепочка A → B → C → D. В каждом сервисе разработчик «на всякий случай» поставил по 3 ретрая. Когда D замедляется, 1 запрос от клиента превращается в <code>4 × 4 × 4 = 64</code> запроса к D.</p>
            <p><strong>Защита:</strong> ретрайте только на одном уровне (обычно ближе к границе), вводите общий <strong>retry budget</strong> (например, ≤10% трафика) и при перегрузке возвращайте явный код <code>OVERLOADED</code>, который верхние уровни не имеют права ретраить.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Пауза GC приравнивается к смерти узла и ломает lease</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> воркер взял распределённую аренду (lease) на 10 секунд, проверил локальные часы («у меня ещё 8 секунд»), затем JVM ушла в Stop-The-World GC на 15 секунд. За это время аренду отдали другому узлу, но первый просыпается и записывает устаревшие данные поверх чужих.</p>
            <p><strong>Защита:</strong> никогда не полагайтесь на локальную проверку времени для защиты внешнего хранилища — используйте монотонно растущие <strong>fencing tokens</strong>, которые проверяет само хранилище (подробнее в уроке 09).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>QUIC 0-RTT на неидемпотентных запросах</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> включили TLS 1.3 / HTTP/3 0-RTT на балансировщике ради ускорения мобильного приложения, и злоумышленник (или повторная доставка на сетевом узле) переигрывает пакет ранних данных с запросом <code>POST /transfer</code>.</p>
            <p><strong>Защита:</strong> разрешайте 0-RTT early data строго для безопасных идемпотентных методов (<code>GET</code>, <code>HEAD</code>), а для мутаций требуйте завершения 1-RTT рукопожатия или возвращайте <code>425 Too Early</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Неограниченная очередь (unbounded queue) и bufferbloat</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при всплеске трафика сервис складывает входящие запросы в неограниченную очередь в памяти. Время ожидания в очереди вырастает до 10 секунд, клиенты давно отвалились по таймауту 2 секунды, а сервер продолжает тратить CPU на обработку уже мёртвых запросов (goodput падает до нуля).</p>
            <p><strong>Защита:</strong> жёстко ограничивайте размер очереди, при переполнении сбрасывайте лишнее сразу (fail-fast / 503) и проверяйте проброшенный дедлайн до начала тяжёлой работы; для перегруженных очередей часто лучше LIFO (CoDel), чтобы хотя бы свежие запросы успевали уложиться в SLO.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 инженерных задач</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: сеть, время и частичные отказы</div>
            <div class="widget-subtitle">6 сценариев из продакшена с разбором последствий</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и проведите мини-аудит самого критичного исходящего RPC в вашем текущем проекте:</p>
      <ol>
        <li>Заданы ли отдельно <code>connect timeout</code>, <code>read timeout</code> и сквозной дедлайн (deadline propagation)?</li>
        <li>Какие коды ошибок ретраятся? Есть ли экспоненциальный backoff с full jitter и защита от каскадных ретраев на соседних слоях?</li>
        <li>Что произойдёт, если запрос запишет данные в базу получателя, а ответ оборвётся на балансировщике — есть ли атомарная идемпотентность?</li>
        <li>Где в коде используется <code>System.currentTimeMillis()</code> / <code>Date.now()</code> вместо монотонных часов?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Peter Deutsch &amp; James Gosling — «The Eight Fallacies of Distributed Computing» (1994)</strong> — короткий список предпосылок, которые до сих пор объясняют большую часть аварий микросервисов.</li>
        <li><strong>Martin Kleppmann — «Designing Data-Intensive Applications» (глава 8: The Trouble with Distributed Systems)</strong> — детальный разбор частичных отказов, ненадёжных сетей, дрейфа часов, GC-пауз и модели асинхронной сети.</li>
        <li><strong>Marc Brooker (AWS Builders’ Library) — «Timeouts, retries, and backoff with jitter»</strong> — практическое руководство из AWS по расчёту retry budget и защите от retry storms.</li>
        <li><strong>Sandeep Kulkarni et al. — «Logical Physical Clocks and Consistent Snapshots in Globally Distributed Databases» (2014)</strong> — оригинальная статья про Hybrid Logical Clocks (HLC).</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Partial Failure SVG Inspector */
    const failureDetails = {
      req_lost: {
        title: '1. Клиент и истечение таймаута',
        badge: 'Статус: UNKNOWN',
        role: 'Таймер клиента истёк на 2000 мс. Клиент закрыл ожидание, но не знает, дошёл ли пакет до сервера.',
        failure: 'Попытка интерпретировать таймаут как «операция точно не выполнилась» приводит к двойным списаниям и дубликатам заказов.',
        mitigation: 'Всегда трактуйте таймаут мутации как состояние UNKNOWN: повторяйте только с Idempotency-Key или запрашивайте статус операции.'
      },
      net_req: {
        title: '2. Потеря или задержка запроса по пути к серверу',
        badge: 'Состояние БД: не изменено',
        role: 'Пакет был отброшен перегруженным свичом, потерян на Wi-Fi/LTE или пролежал 3 секунды в буфере маршрутизатора (bufferbloat).',
        failure: 'Запоздавший пакет может дойти до сервера ПОСЛЕ того, как клиент уже отправил ретрай или отменил заказ, и выполниться не по порядку.',
        mitigation: 'Пробрасывайте дедлайн (абсолютный или оставшийся TTL) и проверяйте идемпотентность/версию сущности на сервере.'
      },
      node_pause: {
        title: '3. Пауза на сервере (GC, CPU throttling, блокировка)',
        badge: 'Процесс жив, но молчит',
        role: 'Запрос принят сокетом, но поток встал на 4 секунды из-за Stop-The-World GC, троттлинга CFS quota в Kubernetes или ожидания row lock.',
        failure: 'Сервер всё ещё выполнит запрос, как только отвиснет — уже после того, как клиент получил ошибку и ушёл.',
        mitigation: 'Проверяйте отмену контекста (context.Done) до старта тяжёлых фаз и ставьте <code>statement_timeout</code> на запросы к БД.'
      },
      db_commit: {
        title: '4. Транзакция зафиксирована в БД',
        badge: 'Состояние БД: изменено',
        role: 'Запись попала в WAL и прошла fsync. Бизнес-эффект (списание, бронь) уже стал необратимым фактом.',
        failure: 'Без сохранения результата в таблице идемпотентности в той же транзакции сервер не сможет корректно ответить на повторный запрос.',
        mitigation: 'Фиксируйте <code>idempotency_keys</code> и бизнес-изменение в одной локальной транзакции БД.'
      },
      post_crash: {
        title: '5. Падение сервера сразу после COMMIT',
        badge: 'OOMKill / SIGKILL до отправки ответа',
        role: 'БД подтвердила транзакцию, но контейнер приложения получил OOMKill за миллисекунду до записи HTTP 200 в сокет.',
        failure: 'Клиент получает <code>Connection Reset by Peer</code> или 502 от балансировщика, хотя деньги уже списаны.',
        mitigation: 'При ретрае другой инстанс сервиса найдёт завершённый <code>Idempotency-Key</code> в БД и вернёт сохранённый ответ 200 без повторного списания.'
      },
      net_resp: {
        title: '6. Потеря ответа на обратном пути',
        badge: 'Самый коварный сценарий',
        role: 'Сервер успешно отправил HTTP 200, но пакет пропал в сети или балансировщик разорвал соединение по своему <code>idle/upstream timeout</code>.',
        failure: 'В логах сервера — зелёный 200 OK, в логах клиента — таймаут. Метрики двух систем расходятся.',
        mitigation: 'Согласуйте таймауты по всей цепочке (таймаут прокси > таймаут бэкенда) и используйте идемпотентные повторы.'
      },
      client_retry: {
        title: 'Повторная отправка запроса (Retry)',
        badge: 'Backoff + Full Jitter + Budget',
        role: 'Клиент решает повторить операцию после таймаута или 503.',
        failure: 'Ретраи без jitter выстраиваются в синхронные волны; ретраи без ключа идемпотентности дублируют побочные эффекты.',
        mitigation: 'Full jitter: <code>sleep = random(0, min(cap, base * 2^attempt))</code>, retry budget ≤ 10%, обязательный <code>Idempotency-Key</code>.'
      }
    };

    const inspectorEl = rootEl.querySelector('#failureInspector');
    const svgNodes = rootEl.querySelectorAll('#failurePathWidget .svg-node');

    function renderFailureInspector(key) {
      const info = failureDetails[key];
      if (!info || !inspectorEl) return;
      svgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      inspectorEl.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-rose">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Чем опасно</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Как защититься</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    svgNodes.forEach((node) => {
      node.addEventListener('click', () => renderFailureInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderFailureInspector(node.dataset.node);
        }
      });
    });
    renderFailureInspector('req_lost');

    /* 2. Wall-Clock vs HLC Simulator */
    const skewEl = rootEl.querySelector('#clockSkewRange');
    const delayEl = rootEl.querySelector('#netDelayRange');
    const skewVal = rootEl.querySelector('#clockSkewVal');
    const delayVal = rootEl.querySelector('#netDelayVal');
    const hlcMetrics = rootEl.querySelector('#hlcMetrics');
    const hlcVerdict = rootEl.querySelector('#hlcVerdict');

    function updateHlc() {
      if (!skewEl || !delayEl) return;
      const skew = Number(skewEl.value); // B wall clock offset relative to A (ms)
      const netDelay = Number(delayEl.value); // one-way ms

      skewVal.textContent = `${skew >= 0 ? '+' : ''}${skew} мс`;
      delayVal.textContent = `${netDelay} мс`;

      // Real physical time t0 = 1000 ms
      const tWriteA_real = 1000;
      const tWriteA_wall = 1000; // A clock = real time
      const hlcA = { pt: 1000, l: 0 };

      // Message arrives at B at real time 1000 + netDelay
      const tRecvB_real = tWriteA_real + netDelay;
      const tRecvB_wall = tRecvB_real + skew; // B's physical clock reading

      // HLC update rule at B on receiving hlcA:
      // pt' = max(hlcB.pt, hlcA.pt, localWallB)
      const hlcB_pt = Math.max(hlcA.pt, tRecvB_wall);
      const hlcB_l = hlcB_pt === hlcA.pt ? hlcA.l + 1 : 0;

      const wallBroken = tRecvB_wall <= tWriteA_wall;
      const hlcDrift = hlcB_pt - tRecvB_wall;

      hlcMetrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Событие E1 (Узел A)</div>
          <div class="metric-value">Wall: ${tWriteA_wall} мс</div>
          <div class="metric-hint">HLC: (${hlcA.pt}, ${hlcA.l})</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Ответное E2 (Узел B)</div>
          <div class="metric-value" style="color: ${wallBroken ? 'var(--rose)' : 'var(--emerald)'};">Wall: ${tRecvB_wall} мс</div>
          <div class="metric-hint">Реально позже на +${netDelay} мс</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Метка HLC на Узле B</div>
          <div class="metric-value" style="color: var(--emerald);">(${hlcB_pt}, ${hlcB_l})</div>
          <div class="metric-hint">HLC строго больше E1 (сдвиг ${hlcDrift} мс)</div>
        </div>
      `;

      if (wallBroken) {
        hlcVerdict.innerHTML = `<strong>Аномалия Wall-Clock!</strong> Событие E2 на узле B произошло <em>после</em> получения E1, но физические часы B показали <code>${tRecvB_wall} мс ≤ ${tWriteA_wall} мс</code>. В системе с Last-Write-Wins по wall-clock новая запись E2 будет отброшена как устаревшая. <strong>HLC решает проблему:</strong> узел B подтянул физическую часть до <code>${hlcB_pt}</code> и инкрементировал логический счётчик до <code>${hlcB_l}</code>, сохранив строгий причинный порядок <code>E1 &lt; E2</code>.`;
      } else {
        hlcVerdict.innerHTML = `<strong>При текущем сдвиге (${skew >= 0 ? '+' : ''}${skew} мс) и задержке (${netDelay} мс)</strong> физические часы B показали <code>${tRecvB_wall} мс &gt; ${tWriteA_wall} мс</code>, поэтому локально аномалии нет. Но стоит часам B отстать больше чем на <code>-${netDelay} мс</code> (например, при дрейфе NTP или быстром RPC внутри одного ЦОД за 1 мс), как wall-clock немедленно нарушит порядок. HLC гарантирует порядок при любом сдвиге.`;
      }
    }

    if (skewEl && delayEl) {
      skewEl.addEventListener('input', updateHlc);
      delayEl.addEventListener('input', updateHlc);
      updateHlc();
    }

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

    /* 5. Interactive Quiz */
    const quizData = [
      {
        q: '1. Вы измеряете время выполнения запроса к БД внутри одного Go/Java сервиса для выставления таймаута и метрики p99. Какие часы нужно использовать?',
        options: [
          'Wall-clock (UTC), синхронизированные через NTP',
          'Монотонные часы ОС (CLOCK_MONOTONIC / System.nanoTime)',
          'Hybrid Logical Clock (HLC)',
          'Временную метку из заголовка HTTP Date'
        ],
        answer: 1,
        explanation: 'Для измерения интервалов на одном узле нужны монотонные часы: они не скачут назад или вперёд при подстройке NTP или високосной секунде. Wall-clock может дать отрицательную длительность или мгновенно просрочить все активные таймауты.'
      },
      {
        q: '2. Сервис A вызывает B по gRPC через AWS NLB (L4). После автоскейлинга B с 4 до 16 подов нагрузка на старых 4 подах не упала. В чём причина?',
        options: [
          'Protobuf не умеет балансироваться на NLB',
          'gRPC мультиплексирует все запросы в одно долгоживущее HTTP/2 TCP-соединение, а L4-балансировщик распределяет только новые TCP-соединения',
          'У NLB есть жёсткий лимит в 4 бэкенда',
          'TLS 1.3 запрещает переключение соединений'
        ],
        answer: 1,
        explanation: 'L4 видит только TCP-поток. Пока HTTP/2-соединение живо, все RPC летят в тот же под. Нужна L7-балансировка (Envoy) или клиентская балансировка (DNS/xDS) с периодическим переподключением (max_connection_age).'
      },
      {
        q: '3. Мобильное приложение загружает 12 параллельных запросов к API в поезде с потерей 3% пакетов. Почему HTTP/3 (QUIC) даст заметно лучший p99, чем HTTP/2?',
        options: [
          'QUIC вообще не переотправляет потерянные пакеты',
          'HTTP/3 сжимает JSON в 10 раз лучше HTTP/2',
          'В HTTP/2 потеря одного TCP-пакета блокирует доставку всех 12 потоков (TCP HOL blocking), а в QUIC потоки независимы и задерживается только один затронутый поток',
          'HTTP/3 работает без шифрования TLS'
        ],
        answer: 2,
        explanation: 'TCP гарантирует строгий порядок байтов для всего соединения целиком. Поверх UDP протокол QUIC реализует независимые потоки и Connection Migration (при смене Wi-Fi на 5G сессия не рвётся).'
      },
      {
        q: '4. При вызове POST /payments клиент получил Read Timeout на 3-й секунде. Какое утверждение верно?',
        options: [
          'Платёж гарантированно не прошёл, можно безопасно показать форму оплаты заново',
          'Платёж гарантированно прошёл, нужно зачислить товар',
          'Состояние операции неизвестно: транзакция могла как не дойти до сервера, так и зафиксироваться в БД до потери ответа',
          'Таймаут означает, что упал именно DNS-сервер'
        ],
        answer: 2,
        explanation: 'Таймаут на границе сети не даёт информации о состоянии на удалённой стороне. Единственный безопасный выход — повтор с тем же Idempotency-Key или явный запрос статуса операции.'
      },
      {
        q: '5. Почему проверка идемпотентности вида "if (!redis.exists(key)) { db.charge(); redis.set(key); }" ломается в продакшене?',
        options: [
          'Redis слишком медленный для проверки ключей',
          'Два одновременных ретрая пройдут проверку до записи в Redis, а падение процесса между db.charge() и redis.set() оставит списание без ключа идемпотентности',
          'В Redis нельзя хранить строки длиной 36 байт (UUID)',
          'Эта схема абсолютно надёжна, если поставить TTL 24 часа'
        ],
        answer: 1,
        explanation: 'Это классическая проблема двух несвязанных хранилищ (dual write) и гонки TOCTOU. Ключ идемпотентности должен фиксироваться атомарно в той же транзакции БД (или через строгую блокировку + сверку состояния).'
      },
      {
        q: '6. В системе из 4 последовательных сервисов (A → B → C → D) каждый настроен на 3 ретрая с фиксированной паузой 200 мс. Сервис D начал отвечать ошибкой 503 на 50% запросов. Что случится?',
        options: [
          'Нагрузка на D вырастет максимум на 50%',
          'Ретраи сложатся мультипликативно (до 4^3 = 64 попыток на один исходный запрос) и синхронными волнами добьют D даже после восстановления',
          'Таймаут автоматически отменит лишние попытки на уровне TCP',
          'Система стабильно переждёт сбой без роста latency'
        ],
        answer: 1,
        explanation: 'Мультипликативное усиление ретраев (retry amplification) и отсутствие jitter — частая причина метастабильных отказов, когда система не может подняться после краткого сбоя, пока не перекрыть входящий трафик.'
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
