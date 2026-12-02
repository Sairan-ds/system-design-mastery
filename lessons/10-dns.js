window.SD_LESSONS['10-dns'] = {
  lead: 'DNS стоит первым в цепочке каждого сетевого запроса: от него зависят время установления соединения и то, сможет ли сервис пережить отказ дата-центра за секунды, а не за часы.',
  html: `
    <section class="lesson-section">
      <h2 id="dns-hierarchy">Иерархия DNS: рекурсивный и итеративный резолвинг</h2>
      <p>Большинство инженеров воспринимают DNS как простую таблицу соответствия имени и IP-адреса. В продакшене это глобально распределённая иерархическая база данных с агрессивным многоуровневым кэшированием, где ни один узел не владеет полной картиной мира.</p>
      <p>Когда приложение вызывает <code>getaddrinfo("api.shop.example")</code>, запрос проходит два разных режима работы:</p>
      <ul>
        <li><strong>Рекурсивный запрос</strong> идёт от клиентского стаб-резолвера (ОС или libc) к рекурсивному резолверу провайдера (ISP, корпоративный DNS, 1.1.1.1, 8.8.8.8). Клиент перекладывает всю работу на резолвер и ждёт готовый IP или ошибку.</li>
        <li><strong>Итеративные запросы</strong> выполняет сам рекурсивный резолвер, если записи нет в его кэше. Он по очереди спрашивает корневые серверы (Root <code>.</code>), серверы домена верхнего уровня (TLD, например <code>.com</code>) и авторитетные серверы зоны (Authoritative NS). Каждый уровень либо отвечает, либо выдаёт делегирование на следующий уровень.</li>
      </ul>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Уровень</th>
              <th>Что хранит</th>
              <th>Масштаб и кэширование</th>
              <th>Типичный RTT</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Браузер / ОС / libc</strong></td>
              <td>Недавние ответы приложений, <code>/etc/hosts</code></td>
              <td>Десятки–тысячи записей, кэш живёт секунды–минуты (часто с обрезкой TTL)</td>
              <td class="mono">0.01–0.1 мс</td>
            </tr>
            <tr>
              <td><strong>Рекурсивный резолвер</strong></td>
              <td>Кэш для миллионов абонентов, валидация DNSSEC</td>
              <td>Hit ratio 85–95% на популярных доменах, единая точка кэширования</td>
              <td class="mono">1–15 мс</td>
            </tr>
            <tr>
              <td><strong>Root-серверы (A–M)</strong></td>
              <td>Список NS-серверов всех TLD (<code>.com</code>, <code>.org</code>, <code>.ru</code>)</td>
              <td>13 логических имён, более 1 700 Anycast-инстансов по планете; кэшируются на 24–48 ч</td>
              <td class="mono">5–35 мс</td>
            </tr>
            <tr>
              <td><strong>TLD-серверы</strong></td>
              <td>NS-записи и glue-записи доменов второго уровня</td>
              <td>Высоконагруженные Anycast-кластеры; делегирование кэшируется на часы</td>
              <td class="mono">10–45 мс</td>
            </tr>
            <tr>
              <td><strong>Авторитетный NS</strong></td>
              <td>Первоисточник зоны (Route 53, Cloudflare, NS1, BIND)</td>
              <td>Принимает решения GeoDNS, weighted routing и health-check failover</td>
              <td class="mono">10–60 мс</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>UDP, EDNS0 и переключение на TCP</h3>
      <p>Классический RFC 1035 ограничивал UDP-пакет DNS размером 512 байт. С приходом IPv6, длинных TXT-записей (SPF/DKIM) и подписей DNSSEC этого перестало хватать. Расширение <strong>EDNS0</strong> (RFC 6891) позволило договариваться о большем буфере, однако пакеты крупнее MTU (1500 байт) фрагментируются на IP-уровне и часто отбрасываются файрволами. Поэтому со времени DNS Flag Day 2020 де-факто стандартом стал лимит <strong>1232 байта</strong> по UDP. Если ответ не помещается, сервер выставляет флаг <code>TC=1</code> (Truncated), и резолвер повторяет запрос по TCP, добавляя лишний TCP handshake (+1 RTT).</p>

      <div class="callout callout-staff">
        <div class="callout-title">Деталь уровня Staff: glue-записи</div>
        <p>Если авторитетный сервер для <code>example.com</code> называется <code>ns1.example.com</code>, возникает циклическая зависимость: чтобы узнать IP <code>example.com</code>, нужно сначала узнать IP <code>ns1.example.com</code> внутри той же зоны. TLD-сервер разрывает цикл с помощью <strong>glue records</strong> — A/AAAA-записей, которые отдаются в секции <code>ADDITIONAL</code> вместе с делегированием. Если сменить IP своих NS-серверов и забыть обновить glue у регистратора, домен исчезнет из сети.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dns-stepper">Интерактивный путь DNS-запроса</h2>
      <p>Выберите сценарий и пройдите запрос по шагам или кликайте по узлам схемы, чтобы увидеть пакеты, задержку и точки отказа на каждом этапе.</p>

      <div class="widget-card" id="dnsStepperWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор резолвинга DNS</div>
            <div class="widget-subtitle">Сравните холодный проход, кэш рекурсора, CNAME-цепочку и негативное кэширование</div>
          </div>
          <span class="badge badge-accent" id="dnsTotalRttBadge">Суммарно: 0 мс</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="dnsScenarioBar">
            <button type="button" class="preset-btn active" data-scenario="cold">Холодный резолвинг (без кэша)</button>
            <button type="button" class="preset-btn" data-scenario="cached">Попадание в кэш рекурсора</button>
            <button type="button" class="preset-btn" data-scenario="cname">CNAME + GeoDNS (ECS)</button>
            <button type="button" class="preset-btn" data-scenario="nxdomain">Ошибка NXDOMAIN (негативный кэш)</button>
          </div>

          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 230" role="img" aria-label="Схема этапов DNS резолвинга">
              <defs>
                <marker id="arrowhead-10" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="126" y1="115" x2="174" y2="115" marker-end="url(#arrowhead-10)" />
                <path class="svg-arrow" d="M 306 90 L 380 46" marker-end="url(#arrowhead-10)" />
                <line class="svg-arrow" x1="306" y1="115" x2="380" y2="115" marker-end="url(#arrowhead-10)" />
                <path class="svg-arrow" d="M 306 140 L 380 184" marker-end="url(#arrowhead-10)" />
                <line class="svg-arrow" x1="530" y1="184" x2="606" y2="184" marker-end="url(#arrowhead-10)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 240 154 L 240 202 L 68 202 L 68 154" marker-end="url(#arrowhead-10)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node" data-dns-node="stub" tabindex="0">
                <rect x="14" y="80" width="112" height="70" rx="10" />
                <text class="node-label" x="70" y="109" text-anchor="middle">Stub Resolver</text>
                <text class="node-sub" x="70" y="128" text-anchor="middle">Браузер / ОС</text>
              </g>

              <g class="svg-node" data-dns-node="recursive" tabindex="0">
                <rect x="176" y="80" width="130" height="70" rx="10" />
                <text class="node-label" x="241" y="109" text-anchor="middle">Recursive NS</text>
                <text class="node-sub" x="241" y="128" text-anchor="middle">ISP / 1.1.1.1 / 8.8.8.8</text>
              </g>

              <g class="svg-node" data-dns-node="root" tabindex="0">
                <rect x="384" y="14" width="144" height="58" rx="10" />
                <text class="node-label" x="456" y="40" text-anchor="middle">Root Server (.)</text>
                <text class="node-sub" x="456" y="57" text-anchor="middle">13 имён · Anycast</text>
              </g>

              <g class="svg-node" data-dns-node="tld" tabindex="0">
                <rect x="384" y="86" width="144" height="58" rx="10" />
                <text class="node-label" x="456" y="112" text-anchor="middle">TLD Server (.com)</text>
                <text class="node-sub" x="456" y="129" text-anchor="middle">Делегирование + Glue</text>
              </g>

              <g class="svg-node" data-dns-node="auth" tabindex="0">
                <rect x="384" y="156" width="144" height="58" rx="10" />
                <text class="node-label" x="456" y="182" text-anchor="middle">Authoritative NS</text>
                <text class="node-sub" x="456" y="199" text-anchor="middle">GeoDNS / Healthcheck</text>
              </g>

              <g class="svg-node" data-dns-node="target" tabindex="0">
                <rect x="610" y="156" width="194" height="58" rx="10" />
                <text class="node-label" x="707" y="182" text-anchor="middle">Целевой CNAME / Edge IP</text>
                <text class="node-sub" x="707" y="199" text-anchor="middle">CDN / GSLB / L4 VIP</text>
              </g>
            </svg>
          </div>

          <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 0 12px;">
            <div style="display: flex; gap: 8px;">
              <button type="button" class="btn btn-sm btn-secondary" id="dnsPrevStepBtn">← Назад</button>
              <button type="button" class="btn btn-sm btn-primary" id="dnsNextStepBtn">Следующий шаг →</button>
            </div>
            <span class="mono" style="font-size: 12.5px; color: var(--text-muted);" id="dnsStepCounter">Шаг 1 из 5</span>
          </div>

          <div class="diagram-inspector" id="dnsStepInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="record-types">Типы записей и ловушка корневого домена (Zone Apex)</h2>
      <p>Выбор типа записи напрямую влияет на число лишних DNS-запросов, возможность подключать CDN и схему отказоустойчивости.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Тип</th>
              <th>Назначение</th>
              <th>Инженерный нюанс в продакшене</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="mono"><strong>A / AAAA</strong></td>
              <td>Привязка имени к IPv4 / IPv6 адресу</td>
              <td>Можно отдавать несколько адресов (DNS Round Robin), но клиент сам выбирает порядок по RFC 6724 и часто «прилипает» к первому IP.</td>
            </tr>
            <tr>
              <td class="mono"><strong>CNAME</strong></td>
              <td>Псевдоним на другое доменное имя</td>
              <td>Запрещён на корне зоны (<code>example.com</code>), так как по RFC 1034 не может сосуществовать с <code>SOA</code> и <code>NS</code>. Длинные цепочки CNAME добавляют лишние раундтрипы.</td>
            </tr>
            <tr>
              <td class="mono"><strong>ALIAS / ANAME</strong></td>
              <td>Псевдо-CNAME на корне зоны (CNAME flattening)</td>
              <td>Нестандартная функция провайдера (Route 53 Alias, Cloudflare Flattening): авторитетный NS сам резолвит цель и отдаёт клиенту готовые <code>A/AAAA</code>.</td>
            </tr>
            <tr>
              <td class="mono"><strong>SRV</strong></td>
              <td>Имя, порт, приоритет и вес сервиса</td>
              <td>Используется для service discovery (Kubernetes DNS, Consul, LDAP, SIP), когда нужно знать и хост, и порт.</td>
            </tr>
            <tr>
              <td class="mono"><strong>NS / SOA</strong></td>
              <td>Делегирование зоны и параметры её синхронизации</td>
              <td>Поле <code>MINIMUM</code> в записи <code>SOA</code> задаёт верхнюю границу TTL негативного кэширования (<code>NXDOMAIN</code> / <code>NODATA</code>).</td>
            </tr>
            <tr>
              <td class="mono"><strong>HTTPS / SVCB</strong></td>
              <td>Подсказки протокола (HTTP/3, ALPN, ECH) и IP</td>
              <td>Позволяют клиенту сразу открыть QUIC-соединение и передать Encrypted Client Hello без отдельного перехода с HTTP/1.1/2.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="ttl-caching">TTL, негативное кэширование и проблема «прилипания»</h2>
      <p>TTL (Time-To-Live) задаёт, сколько секунд резолвер имеет право хранить ответ в кэше без повторного обращения к авторитетному серверу. Здесь всегда работает жёсткий компромисс:</p>
      <ul>
        <li><strong>Большой TTL (1–24 часа)</strong> разгружает авторитетные серверы и сокращает p99 холодных подключений. Цена — при аварии дата-центра или ошибке миграции вы часами не сможете увести трафик со сломанного IP.</li>
        <li><strong>Короткий TTL (30–60 секунд)</strong> ускоряет переключение при аварии, но умножает нагрузку на авторитетный DNS в десятки раз и увеличивает риск отказа при атаке или сбое DNS-провайдера.</li>
      </ul>

      <h3>Почему трафик продолжает идти на старый IP после истечения TTL</h3>
      <p>На практике переключение через DNS с <code>TTL = 60s</code> редко завершается за 60 секунд. Обычно «хвост» трафика тянется ещё 10–30 минут, а иногда часами. Причин четыре:</p>
      <ol>
        <li><strong>Игнорирование коротких TTL провайдерами.</strong> Часть мобильных и корпоративных рекурсоров принудительно поднимает TTL ниже 300 секунд до собственного минимума, чтобы сэкономить внешний трафик.</li>
        <li><strong>Кэш внутри рантайма приложения.</strong> Старые версии JVM кэшировали DNS-ответы навсегда при включённом SecurityManager (<code>networkaddress.cache.ttl</code>), а Node.js и Go при неправильной настройке агента держат старые адреса дольше TTL.</li>
        <li><strong>Долгоживущие TCP/HTTP2/gRPC соединения.</strong> DNS резолвится только при открытии нового соединения. Если клиент держит keep-alive пул или WebSocket, смена A-записи на него вообще не подействует, пока сервер сам не закроет сокет (<code>Connection: close</code> / HTTP/2 <code>GOAWAY</code>).</li>
        <li><strong>Негативное кэширование (RFC 2308).</strong> Если клиент запросил новый поддомен <code>pay-v2.example.com</code> за минуту до его публикации в DNS, резолвер закэширует ответ <code>NXDOMAIN</code> на время <code>min(SOA TTL, SOA MINIMUM)</code>. При <code>SOA MINIMUM = 3600</code> поддомен останется недоступен для этих пользователей целый час даже после создания записи.</li>
      </ol>

      <div class="callout callout-tip">
        <div class="callout-title">Рабочий протокол плановой миграции IP</div>
        <p>За 48 часов до переключения снизьте TTL целевой записи с 3600 с до 60 с (дождитесь истечения старого TTL). Переключите запись, проконтролируйте дренаж трафика со старого IP по логам балансировщика (держите старый вход проксирующим на новый ещё 24–72 часа), и только потом возвращайте рабочий TTL.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="anycast-geodns">Маршрутизация пользователей: GeoDNS против Anycast BGP</h2>
      <p>Чтобы пользователь из Токио попадал в азиатский дата-центр, а пользователь из Франкфурта — в европейский, используют два механизма, которые часто комбинируют.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Критерий</th>
              <th>GeoDNS (GSLB)</th>
              <th>Anycast BGP</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Уровень работы</strong></td>
              <td>Прикладной (DNS: разные IP в ответе на одно имя)</td>
              <td>Сетевой (L3 BGP: один и тот же IP анонсируется из всех PoP)</td>
            </tr>
            <tr>
              <td><strong>Время переключения при отказе</strong></td>
              <td>30–300 секунд (ограничено TTL и кэшами провайдеров)</td>
              <td>2–15 секунд (время сходимости BGP после отзыва анонса)</td>
            </tr>
            <tr>
              <td><strong>Точность локации</strong></td>
              <td>Видит IP рекурсора, а не пользователя; спасает <strong>EDNS Client Subnet (ECS)</strong>, который передаёт <code>/24</code> клиента, но режет hit ratio кэша и не поддерживается 1.1.1.1 из-за приватности</td>
              <td>Выбирает ближайший PoP по топологии BGP (AS-path), хотя иногда кратчайший AS-путь оказывается длиннее по физическому RTT</td>
            </tr>
            <tr>
              <td><strong>Управление весами и перегрузкой</strong></td>
              <td>Гибкое: можно отправить ровно 15% трафика в новый регион или увести перегруженный ЦОД</td>
              <td>Грубое: AS-path prepending и BGP communities работают неточно и зависят от политик соседних провайдеров</td>
            </tr>
            <tr>
              <td><strong>Устойчивость к DDoS</strong></td>
              <td>Слабая: все атаки идут на конкретный региональный IP</td>
              <td>Высокая: паразитный трафик поглощается ближайшими к источнику PoP по всему миру</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p>На практике крупные платформы используют связку: <strong>Anycast</strong> на периметре (для DNS-серверов и L4/CDN Edge-узлов) плюс <strong>GeoDNS / latency-based routing</strong> или внутренний L7-маршрутизатор для тонкого балансирования нагрузки между региональными бэкендами.</p>

      <div class="widget-card" id="dnsLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Обеспечьте отказоустойчивость глобального API при полном падении одного из двух регионов»</div>
          </div>
          <span class="badge badge-violet">Глобальный Failover</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> пропишем в DNS две A-записи (IP региона EU и IP региона US) с TTL 3600 секунд. Если один регион упадёт, клиенты перейдут на второй.</p>
            <p><strong>Почему не сработает:</strong> DNS Round Robin не проверяет здоровье хостов. Половина пользователей продолжит стучаться в мёртвый регион, упираясь в TCP-таймауты по 30–60 секунд на каждом запросе. При TTL 3600 ручная правка зоны спасёт систему только через час.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> базовое понимание записей без учёта health checks, TTL и поведения TCP-клиентов.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> используем GSLB (Route 53 / NS1) с latency-based маршрутизацией, активными HTTPS health checks с нескольких географических точек и TTL 60 секунд. При падении региона GSLB автоматически убирает его IP из выдачи.</p>
            <p><strong>Что остаётся уязвимым:</strong> 1–5 минут простоя из-за кэшей ISP и открытых keep-alive соединений; нет защиты от каскадного отказа, когда второй регион принимает 2x трафик и падает следом; зависимость от одного DNS-провайдера.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> рабочий Senior-подход, закрывающий большинство стандартных сценариев, но уязвимый к крупным сбоям периметра.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет периметр и вычисления.</strong> На входе стоит Anycast Edge (или мультипровайдерный DNS с двумя независимыми авторитетными сетями, например Route 53 + NS1, чтобы пережить DDoS на одного провайдера). Отзыв BGP при падении PoP срабатывает за 5–10 секунд без ожидания TTL.</p>
            <p><strong>2. Продумывает «тёплую» ёмкость и load shedding.</strong> Если EU держит 60% нагрузки, автоматический перелив всего трафика в US уронит оба региона. В GSLB заложены лимиты перелива, а на L7 включён приоритетный сброс второстепенного трафика.</p>
            <p><strong>3. Убирает скрытые зависимости control plane.</strong> Механизм переключения DNS не должен зависеть от того же региона или облачного API, который сейчас упал (static stability). В мобильных клиентах встроен запасной fallback-список и принудительное переоткрытие сокетов при деградации p99.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-уровень. Инженер контролирует время сходимости, избегает SPOF в самом DNS и предотвращает вторичный отказ живого региона.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dns-failures">DNS как точка отказа: реальные аварии и 5 производственных ловушек</h2>
      <p>DNS часто оказывается скрытой единой точкой отказа, потому что при его падении ломаются пользовательские запросы, внутренние инструменты восстановления, мониторинг и SSH-доступ.</p>
      <ul>
        <li><strong>Dyn DDoS (2016):</strong> ботнет Mirai завалил авторитетные серверы одного DNS-провайдера трафиком свыше 1 Tbps, одновременно «отключив» Twitter, GitHub, Spotify и Netflix на восточном побережье США. Урок: для Tier-0 доменов используют минимум два независимых DNS-провайдера (Multi-DNS).</li>
        <li><strong>Facebook (октябрь 2021):</strong> ошибочная команда конфигурации магистральной сети отозвала BGP-маршруты дата-центров. Авторитетные DNS-серверы Facebook перестали видеть бэкенды и по защитному правилу сами отозвали свои BGP-анонсы. Домен <code>facebook.com</code> исчез из глобального DNS вместе со внутренними инструментами починки.</li>
        <li><strong>Slack (сентябрь 2021):</strong> ошибка при миграции с включением DNSSEC привела к рассинхронизации DS-записи в родительской зоне <code>.com</code> и ключей подписи в зоне <code>slack.com</code>. Резолверы с проверкой DNSSEC начали возвращать <code>SERVFAIL</code> для всего домена.</li>
      </ul>

      <div class="accordion-list" id="dnsTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Отравление негативным кэшем при раскатке нового домена</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> фронтенд выкатили на 2 минуты раньше, чем применился Terraform для новой DNS-записи. Пользователи и рекурсоры получили <code>NXDOMAIN</code> и закэшировали его на <code>SOA MINIMUM</code> (часто 3600 с).</p>
            <p><strong>Защита:</strong> держите <code>SOA MINIMUM</code> в пределах 60–300 секунд и всегда создавайте DNS-записи до релиза кода, который к ним обращается.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Усиление нагрузки от ndots:5 в Kubernetes</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> по умолчанию в Kubernetes <code>/etc/resolv.conf</code> содержит <code>ndots:5</code> и 3–4 search-домена. Любое внешнее имя вроде <code>api.stripe.com</code> (2 точки &lt; 5) сначала резолвится через все внутренние суффиксы кластера, умножая число DNS-запросов в CoreDNS в 5–8 раз (с учётом A и AAAA) и исчерпывая таблицу <code>conntrack</code> ядра Linux.</p>
            <p><strong>Защита:</strong> используйте NodeLocal DNSCache, снижайте <code>ndots</code> до 2 для сервисов с внешним трафиком или ставьте завершающую точку в FQDN (<code>api.stripe.com.</code>).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Один DNS-провайдер на продакшен и на инструменты аварийного доступа</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> при падении основного домена перестают резолвиться VPN, статус-страница, Grafana и панель управления облаком, потому что все они живут под поддоменами той же зоны.</p>
            <p><strong>Защита:</strong> выносите статус-страницу и аварийные каналы (out-of-band) в отдельный домен у другого регистратора и другого DNS-провайдера.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>CNAME на корне зоны и сломанная почта</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> попытка прикрутить CNAME на <code>company.com</code> конфликтует с <code>MX</code>, <code>TXT</code> (SPF) и <code>NS</code> записями — часть резолверов перестаёт доставлять корпоративную почту.</p>
            <p><strong>Защита:</strong> используйте ALIAS/ANAME (CNAME flattening) у провайдера или перенаправляйте корень через Anycast A-запись на <code>www.company.com</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Ложное переключение GSLB из-за «моргания» health check</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> агрессивная проверка GSLB (1 неудачный пинг за 10 с) выводит живой регион из DNS при кратком сетевом лаге, а затем при перегрузке второго региона начинает перекидывать трафик туда-обратно (flapping).</p>
            <p><strong>Защита:</strong> требуйте кворум провалов (например, 3 проверки подряд с большинства географических проб), добавляйте гистерезис на возврат и держите «предохранитель» (fail-open), если пробы считают мёртвыми все регионы сразу.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dns-quiz">Проверка решений: 6 сценариев по DNS</h2>
      <div class="widget-card" id="dnsQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по DNS и глобальной маршрутизации</div>
            <div class="widget-subtitle">6 производственных кейсов с разбором последствий</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="dnsQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="dnsQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dns-practice">Практика и первоисточники</h2>
      <p>Проверьте свой продакшен-домен с помощью <code>dig +trace</code> и <code>dig +nocmd SOA</code>, откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и зафиксируйте ответы на четыре вопроса:</p>
      <ol>
        <li>Какой сейчас TTL у главных A/ALIAS-записей и какое значение <code>MINIMUM</code> стоит в записи <code>SOA</code>? Сколько времени реально займёт аварийное переключение?</li>
        <li>Сколько независимых авторитетных DNS-провайдеров обслуживают ваш домен? Что произойдёт, если ваш текущий DNS-провайдер ляжет на два часа?</li>
        <li>Используется ли у вас CNAME-цепочка длиной больше двух хопов и есть ли <code>ndots:5</code> в ваших Kubernetes-подах?</li>
        <li>Сможет ли ваша команда зайти в мониторинг и панель управления DNS, если основной домен перестанет резолвиться?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="dnsPracticeNotesBtn">Открыть заметки для аудита DNS</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>RFC 1034 / RFC 1035</strong> — базовая спецификация доменных имён, зон, делегирования и ограничений CNAME.</li>
        <li><strong>RFC 2308</strong> — Negative Caching of DNS Queries (как работает кэширование <code>NXDOMAIN</code> и <code>SOA MINIMUM</code>).</li>
        <li><strong>Cloudflare Engineering Blog — DNS &amp; Anycast</strong> — практические разборы Anycast BGP, CNAME flattening и защиты от DNS-флуда.</li>
        <li><strong>Meta Engineering (2021)</strong> — «More details about the October 4 outage», разбор каскадного отзыва BGP и авторитетного DNS.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. DNS Resolution Stepper & Clickable SVG */
    const scenarios = {
      cold: {
        label: 'Холодный резолвинг',
        steps: [
          {
            node: 'stub',
            title: '1. Stub Resolver проверяет локальный кэш ОС',
            rtt: 0,
            cumulative: 0,
            packet: 'Локальный вызов getaddrinfo("api.shop.example") → промах кэша ОС',
            detail: 'Браузер и ОС не нашли запись в локальном кэше. Stub resolver отправляет рекурсивный UDP-запрос (RD=1, порт 53) к настроенному рекурсору (например, 1.1.1.1).',
            risk: 'При исчерпании таблицы conntrack или потерях UDP клиент ждёт таймаут (обычно 2–5 с) до ретрая.'
          },
          {
            node: 'recursive',
            title: '2. Рекурсивный резолвер: промах кэша → запрос к Root',
            rtt: 4,
            cumulative: 4,
            packet: 'UDP → Root (198.41.0.4): QNAME=api.shop.example, QTYPE=A (RD=0)',
            detail: 'Рекурсор не имеет записи в кэше, но знает адреса 13 корневых серверов (root hints). Начинается итеративный обход с минимизацией имени (QNAME minimization по RFC 9156 — спрашивает только ".example").',
            risk: 'Отсутствие QNAME minimization раскрывает полный поддомен корневым и TLD-серверам.'
          },
          {
            node: 'root',
            title: '3. Root-сервер возвращает делегирование на TLD',
            rtt: 14,
            cumulative: 18,
            packet: 'Ответ Root: NOERROR, Authority: NS для TLD + Glue A/AAAA',
            detail: 'Корневой сервер не знает IP вашего сервиса, но отдаёт список NS-серверов домена верхнего уровня и их IP в секции Additional (glue). Рекурсор кэширует TLD NS на 24–48 часов.',
            risk: 'Редкие сбои благодаря >1700 Anycast-узлам, но плохая связность маршрута увеличивает холодный RTT.'
          },
          {
            node: 'tld',
            title: '4. TLD-сервер возвращает NS-серверы зоны shop.example',
            rtt: 18,
            cumulative: 36,
            packet: 'Ответ TLD: Authority: ns1/ns2.dnsprovider.net (TTL 172800s)',
            detail: 'TLD указывает на авторитетные серверы вашего DNS-провайдера. Если NS находятся в стороннем домене, рекурсор при необходимости резолвит и их IP.',
            risk: 'Устаревшие glue-записи или сломанная DS-запись DNSSEC на уровне TLD мгновенно превращают все ответы в SERVFAIL.'
          },
          {
            node: 'auth',
            title: '5. Авторитетный NS отдаёт A-запись и TTL',
            rtt: 22,
            cumulative: 58,
            packet: 'Ответ Auth (AA=1): api.shop.example A 203.0.113.42, TTL=60s',
            detail: 'Авторитетный сервер возвращает итоговый IP с флагом AA (Authoritative Answer). Рекурсор кладёт ответ в кэш на 60 секунд и пересылает его клиенту.',
            risk: 'Если ответ с DNSSEC превышает 1232 байта (TC=1), резолвер делает повторный запрос по TCP (+1 RTT).'
          }
        ]
      },
      cached: {
        label: 'Кэш рекурсора',
        steps: [
          {
            node: 'stub',
            title: '1. Клиент обращается к ближайшему рекурсору',
            rtt: 0,
            cumulative: 0,
            packet: 'UDP → Рекурсор провайдера: api.shop.example (QTYPE=A)',
            detail: 'В локальном кэше ОС записи ещё нет (пользователь открыл приложение впервые), запрос уходит к рекурсору провайдера.',
            risk: 'На мобильной сети первый UDP-пакет иногда теряется; HTTP/3 и горячий кэш ОС сглаживают это при повторных открытиях.'
          },
          {
            node: 'recursive',
            title: '2. Попадание в горячий кэш рекурсора (Cache Hit)',
            rtt: 6,
            cumulative: 6,
            packet: 'Ответ из кэша (AA=0): A 203.0.113.42, оставшийся TTL=38s',
            detail: 'Рекурсор уже резолвил домен для другого пользователя 22 секунды назад. Итеративный обход Root → TLD → Auth не нужен; ответ возвращается за один короткий RTT.',
            risk: 'Если 20 секунд назад IP региона умер, рекурсор всё равно отдаст старый адрес оставшиеся 38 секунд (или дольше, если ISP завышает TTL).'
          },
          {
            node: 'target',
            title: '3. Клиент открывает TCP + TLS к полученному IP',
            rtt: 18,
            cumulative: 24,
            packet: 'TCP SYN + TLS 1.3 ClientHello → 203.0.113.42:443',
            detail: 'DNS-этап завершён за 6 мс. Дальнейшее удержание соединения зависит от keep-alive и HTTP/2: пока сокет открыт, повторный DNS-запрос не выполняется.',
            risk: 'Долгие пулы соединений не заметят смену DNS, пока сервер не отправит GOAWAY или клиент не переподключится.'
          }
        ]
      },
      cname: {
        label: 'CNAME + GeoDNS',
        steps: [
          {
            node: 'stub',
            title: '1. Запрос к домену за CDN/GSLB',
            rtt: 0,
            cumulative: 0,
            packet: 'UDP → Рекурсор: static.shop.example (QTYPE=A)',
            detail: 'Клиент запрашивает поддомен, настроенный через CNAME на глобального провайдера трафика.',
            risk: 'Лишние звенья в цепочке CNAME напрямую добавляют раундтрипы при холодном резолвинге.'
          },
          {
            node: 'recursive',
            title: '2. Рекурсор добавляет EDNS Client Subnet (ECS)',
            rtt: 5,
            cumulative: 5,
            packet: 'UDP + EDNS0 ECS=198.51.100.0/24 → Auth NS',
            detail: 'Чтобы GeoDNS знал примерный регион пользователя, а не дата-центр публичного резолвера, рекурсор (например, 8.8.8.8) прикладывает /24 префикс клиента.',
            risk: 'ECS дробит кэш рекурсора по подсетям и снижает hit ratio; 1.1.1.1 намеренно не шлёт ECS ради приватности.'
          },
          {
            node: 'auth',
            title: '3. Авторитетный NS возвращает CNAME на GSLB-домен',
            rtt: 16,
            cumulative: 21,
            packet: 'Ответ: static.shop.example CNAME shop.edge.cdn.net',
            detail: 'Рекурсор видит, что это псевдоним в другой зоне, и вынужден выполнить ещё один цикл резолвинга для зоны cdn.net.',
            risk: 'Если на корне зоны попытаться поставить CNAME вместо ALIAS/flattening, сломаются NS/MX записи.'
          },
          {
            node: 'target',
            title: '4. GSLB выбирает ближайший здоровый Edge IP',
            rtt: 24,
            cumulative: 45,
            packet: 'Ответ GSLB (AA=1): shop.edge.cdn.net A 192.0.2.77 (TTL=30s)',
            detail: 'GeoDNS сопоставляет ECS-подсеть с картой задержек и текущим статусом health checks, отдавая ближайший живой PoP.',
            risk: 'Ошибочный геомаппинг IP или сбой health-проб может отправить трафик через океан (+120 мс RTT).'
          }
        ]
      },
      nxdomain: {
        label: 'Негативный кэш',
        steps: [
          {
            node: 'stub',
            title: '1. Клиент запрашивает ещё не опубликованный поддомен',
            rtt: 0,
            cumulative: 0,
            packet: 'UDP → Рекурсор: pay-v2.shop.example (QTYPE=A)',
            detail: 'Новая версия приложения вышла на 2 минуты раньше, чем DNS-запись раскатилась на авторитетные серверы.',
            risk: 'Нарушение порядка деплоя (код раньше DNS) запускает ловушку негативного кэша.'
          },
          {
            node: 'recursive',
            title: '2. Рекурсор пересылает запрос авторитетному NS',
            rtt: 5,
            cumulative: 5,
            packet: 'UDP → Auth NS: pay-v2.shop.example (QTYPE=A)',
            detail: 'Записи нет в кэше, рекурсор идёт напрямую к авторитетному серверу зоны shop.example.',
            risk: 'Множество запросов к несуществующим случайным поддоменам (Random Subdomain Attack) пробивают кэш и валят авторитетный NS.'
          },
          {
            node: 'auth',
            title: '3. Авторитетный NS возвращает NXDOMAIN + SOA',
            rtt: 19,
            cumulative: 24,
            packet: 'Ответ: RCODE=NXDOMAIN, Authority: SOA (MINIMUM=3600s)',
            detail: 'По RFC 2308 авторитетный сервер прикладывает запись SOA. Рекурсор обязан закэшировать отсутствие домена на min(SOA TTL, SOA MINIMUM).',
            risk: 'Даже если через 2 минуты вы создадите A-запись, миллионы пользователей с этим рекурсором будут получать NXDOMAIN целый час!'
          }
        ]
      }
    };

    let currentScenarioKey = 'cold';
    let currentStepIdx = 0;

    const scenarioBtns = rootEl.querySelectorAll('#dnsScenarioBar .preset-btn');
    const svgNodes = rootEl.querySelectorAll('[data-dns-node]');
    const rttBadge = rootEl.querySelector('#dnsTotalRttBadge');
    const stepCounter = rootEl.querySelector('#dnsStepCounter');
    const inspector = rootEl.querySelector('#dnsStepInspector');
    const prevBtn = rootEl.querySelector('#dnsPrevStepBtn');
    const nextBtn = rootEl.querySelector('#dnsNextStepBtn');

    function renderDnsStep() {
      const sc = scenarios[currentScenarioKey];
      const step = sc.steps[currentStepIdx];
      if (!step || !inspector) return;

      scenarioBtns.forEach((b) => b.classList.toggle('active', b.dataset.scenario === currentScenarioKey));
      svgNodes.forEach((n) => n.classList.toggle('active', n.dataset.dnsNode === step.node));

      if (rttBadge) rttBadge.textContent = `Суммарно: ${step.cumulative} мс (+${step.rtt} мс)`;
      if (stepCounter) stepCounter.textContent = `Шаг ${currentStepIdx + 1} из ${sc.steps.length}`;
      if (prevBtn) prevBtn.disabled = currentStepIdx === 0;
      if (nextBtn) nextBtn.disabled = currentStepIdx === sc.steps.length - 1;

      inspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${step.title}</div>
          <span class="badge badge-emerald">+${step.rtt} мс RTT</span>
        </div>
        <div class="mono" style="font-size: 12.5px; padding: 8px 10px; border-radius: 6px; background: var(--surface); border: 1px solid var(--border); margin-bottom: 10px; color: var(--accent);">${step.packet}</div>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label">Что происходит</div>
            <div>${step.detail}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Риск в продакшене</div>
            <div>${step.risk}</div>
          </div>
        </div>
      `;
    }

    scenarioBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        currentScenarioKey = btn.dataset.scenario;
        currentStepIdx = 0;
        renderDnsStep();
      });
    });

    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (currentStepIdx > 0) {
          currentStepIdx -= 1;
          renderDnsStep();
        }
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const sc = scenarios[currentScenarioKey];
        if (currentStepIdx < sc.steps.length - 1) {
          currentStepIdx += 1;
          renderDnsStep();
        }
      });
    }

    svgNodes.forEach((node) => {
      const selectNode = () => {
        const key = node.dataset.dnsNode;
        const sc = scenarios[currentScenarioKey];
        const idx = sc.steps.findIndex((s) => s.node === key);
        if (idx >= 0) {
          currentStepIdx = idx;
          renderDnsStep();
        } else {
          // Найдём первый сценарий, где участвует узел
          const fallbackKey = Object.keys(scenarios).find((k) =>
            scenarios[k].steps.some((s) => s.node === key)
          );
          if (fallbackKey) {
            currentScenarioKey = fallbackKey;
            currentStepIdx = scenarios[fallbackKey].steps.findIndex((s) => s.node === key);
            renderDnsStep();
          }
        }
      };
      node.addEventListener('click', selectNode);
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectNode();
        }
      });
    });
    renderDnsStep();

    /* 2. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#dnsLevelsWidget');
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

    /* 3. Accordion */
    rootEl.querySelectorAll('#dnsTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Quiz */
    const quizData = [
      {
        q: '1. Вы переключили A-запись API (TTL = 60 с) на новый дата-центр, но через 15 минут на старый балансировщик всё ещё приходит 18% трафика. В чём наиболее вероятная причина?',
        options: [
          'Корневые серверы DNS ещё не обновили вашу запись',
          'Авторитетный NS хранит старую запись 24 часа после редактирования',
          'Часть клиентов держит долгоживущие TCP/HTTP2-соединения, а некоторые ISP и рантаймы кэшируют ответы дольше 60 секунд',
          'Протокол UDP не поддерживает обновление TTL меньше 300 секунд'
        ],
        answer: 2,
        explanation: 'Root-серверы вообще не хранят ваши A-записи. Главные причины «хвоста» трафика после смены DNS — открытые keep-alive соединения (они не перерезолвят DNS) и агрессивное кэширование у части ISP и клиентских библиотек.'
      },
      {
        q: '2. Нужно привязать корневой домен shop.example (zone apex) к облачному балансировщику с динамическим IP, не сломав корпоративную почту (MX-записи). Какой тип записи выбрать?',
        options: [
          'Запись ALIAS / ANAME (CNAME flattening на стороне авторитетного DNS)',
          'Обычную CNAME-запись на имя балансировщика',
          'Запись PTR с обратным резолвингом',
          'Запись SRV с приоритетом 0'
        ],
        answer: 0,
        explanation: 'По RFC 1034 CNAME нельзя размещать на одном имени с другими записями (SOA, NS, MX). ALIAS/ANAME решает задачу на стороне провайдера, возвращая клиентам синтезированные A/AAAA-записи.'
      },
      {
        q: '3. Новый микросервис выкатили раньше, чем создали его DNS-запись. Запись добавили через 3 минуты, но клиенты через корпоративный резолвер получают NXDOMAIN уже 40 минут. Какой параметр виноват?',
        options: [
          'TTL самой новой A-записи',
          'Параметр EDNS0 max payload size',
          'Ограничение размера UDP-пакета 512 байт',
          'Поле MINIMUM в записи SOA зоны (негативное кэширование по RFC 2308)'
        ],
        answer: 3,
        explanation: 'Рекурсивные резолверы кэшируют ответы NXDOMAIN на время min(SOA TTL, SOA MINIMUM). Если в SOA стоит 3600 секунд, отрицательный ответ останется в кэше до часа.'
      },
      {
        q: '4. Чем Anycast BGP принципиально выигрывает у GeoDNS при аварии одного из периферийных PoP-узлов?',
        options: [
          'Anycast позволяет отдавать ровно 10% трафика на новый кластер',
          'Anycast не требует TTL-ожидания: отзыв BGP-анонса уводит трафик на соседние PoP за 2–15 секунд',
          'Anycast работает поверх HTTPS и шифрует заголовки запросов',
          'Anycast гарантирует, что все TCP-сессии пользователя останутся на одном сервере даже при перестройке маршрутов'
        ],
        answer: 1,
        explanation: 'Переключение Anycast происходит на уровне маршрутизации L3 (BGP) без зависимости от кэшей DNS. Обратная сторона — при смене маршрута существующие TCP-соединения могут оборваться (если нет проксирования состояния).'
      },
      {
        q: '5. После переноса сервисов в Kubernetes нагрузка на CoreDNS выросла в 6 раз, хотя число внешних HTTP-запросов не изменилось. Что проверить в первую очередь?',
        options: [
          'Включён ли DNSSEC на корневых серверах',
          'Не устарели ли glue-записи у регистратора домена',
          'Настройку ndots:5 и длинный список search-доменов в /etc/resolv.conf подов',
          'Размер буфера TCP keep-alive на ingress'
        ],
        answer: 2,
        explanation: 'При ndots:5 любое внешнее имя с менее чем 5 точками сначала ищется во всех внутренних search-суффиксах кластера (да ещё по A и AAAA), создавая до 8 запросов вместо одного. Лечится NodeLocal DNSCache, снижением ndots или точкой в конце FQDN.'
      },
      {
        q: '6. Авторитетный DNS-сервер вернул ответ с флагом TC=1 (Truncated) из-за большого набора записей и подписей DNSSEC. Что сделает корректный рекурсивный резолвер?',
        options: [
          'Повторит тот же запрос к авторитетному серверу по TCP (порт 53)',
          'Вернёт пользователю NXDOMAIN',
          'Обрежет лишние записи и отдаст неполный список IP',
          'Переключится на обращение к корневому серверу'
        ],
        answer: 0,
        explanation: 'Флаг TC=1 сообщает, что ответ не влез в лимит UDP (обычно 1232 байта по EDNS0). Резолвер открывает TCP-соединение на порт 53 и забирает полный ответ, поэтому блокировка TCP/53 на файрволе ломает DNSSEC и крупные ответы.'
      }
    ];

    const quizContainer = rootEl.querySelector('#dnsQuizContainer');
    const quizResetBtn = rootEl.querySelector('#dnsQuizResetBtn');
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

    /* 5. Practice Notes Button */
    const notesBtn = rootEl.querySelector('#dnsPracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
