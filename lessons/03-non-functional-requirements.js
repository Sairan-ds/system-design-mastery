window.SD_LESSONS['03-non-functional-requirements'] = {
  lead: 'Девять из десяти споров про архитектуру на самом деле — спор о трёх числах: сколько минут простоя в год мы готовы оплатить, можно ли показать пользователю данные двухсекундной давности и что важнее при разрыве связи между дата-центрами — ответить ошибкой или разойтись в состоянии.',
  html: `
    <section class="lesson-section">
      <h2 id="av-rel-dur">Availability, Reliability и Durability — три разных свойства</h2>
      <p>На интервью эти термины часто смешивают в одну кучу, хотя в продакшене их обеспечивают разными механизмами и они нередко конфликтуют друг с другом.</p>
      <ul>
        <li><strong>Availability (доступность)</strong> — доля времени или запросов, когда система отвечает корректно в пределах таймаута. Базовая формула через время: <code>MTBF / (MTBF + MTTR)</code>. На практике в высоконагруженных сервисах считают <em>request-based availability</em>: <code>успешные запросы / все валидные запросы</code>, потому что минута простоя в «чёрную пятницу» стоит дороже часа простоя ночью.</li>
        <li><strong>Reliability (надёжность)</strong> — вероятность того, что система работает <em>правильно</em> без сбоев заданный интервал времени, даже при ошибках железа, багах и неверных действиях операторов. Система может быть доступна на 99,99%, но ненадёжна — если тихо портит балансы или раз в неделю теряет 0,5% заказов.</li>
        <li><strong>Durability (сохранность данных)</strong> — вероятность не потерять уже подтверждённые (committed) данные за год. Amazon S3 заявляет 11 девяток durability (<code>99.999999999%</code>: из 10 млн объектов теряется в среднем один за 10 000 лет) за счёт репликации и erasure coding в трёх зонах, но его availability — <code>99.99%</code> (четыре девятки). Хранилище может быть временно недоступно 52 минуты в год, но данные внутри остаются целыми.</li>
      </ul>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Уровень SLA / SLO</th>
              <th>Простой в год</th>
              <th>Простой в месяц (30 дн)</th>
              <th>Простой в неделю</th>
              <th>Что требуется на практике</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="mono"><strong>99%</strong> (2 девятки)</td>
              <td class="mono">3 дн 15 ч 36 мин</td>
              <td class="mono">7 ч 12 мин</td>
              <td class="mono">1 ч 41 мин</td>
              <td>Один регион, ручной failover, ночные окна обслуживания.</td>
            </tr>
            <tr>
              <td class="mono"><strong>99.9%</strong> (3 девятки)</td>
              <td class="mono">8 ч 46 мин</td>
              <td class="mono">43 мин 12 с</td>
              <td class="mono">10 мин 5 с</td>
              <td>Multi-AZ, автоматический health check, zero-downtime деплои.</td>
            </tr>
            <tr>
              <td class="mono"><strong>99.95%</strong> (3.5 девятки)</td>
              <td class="mono">4 ч 23 мин</td>
              <td class="mono">21 мин 36 с</td>
              <td class="mono">5 мин 2 с</td>
              <td>Автоматический failover БД за 30–60 с, канареечные релизы, автооткат.</td>
            </tr>
            <tr>
              <td class="mono"><strong>99.99%</strong> (4 девятки)</td>
              <td class="mono">52 мин 36 с</td>
              <td class="mono">4 мин 20 с</td>
              <td class="mono">1 мин</td>
              <td>Человек не успеет среагировать: только автоматическое переключение, multi-region или активная изоляция зон, строгий error budget.</td>
            </tr>
            <tr>
              <td class="mono"><strong>99.999%</strong> (5 девяток)</td>
              <td class="mono">5 мин 15 с</td>
              <td class="mono">26 с</td>
              <td class="mono">6 с</td>
              <td>Active-Active multi-region, клеточная архитектура (cell-based), репетиции отказов (GameDays), кратный рост стоимости команды и железа.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Правило 20 минут на реакцию человека</div>
        <p>Если целевой SLO — 99,99% (4 минуты 20 секунд простоя в месяц), любой инцидент, требующий пробуждения дежурного инженера, диагностики и ручного переключения, сожжёт бюджет ошибок за весь квартал за один вечер. После 99,95% восстановление должно происходить автоматически без участия человека.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="sla-chain">Математика цепочки SLA: последовательные и параллельные узлы</h2>
      <p>Композитная доступность системы складывается беспощадно. Если критический путь запроса проходит через <code>N</code> независимых обязательных сервисов последовательно, вероятности их безотказной работы перемножаются:</p>
      <pre><code>Последовательно (Serial):   A_total = A1 × A2 × ... × An
Параллельно (Redundant):    A_total = 1 - (1 - A1) × (1 - A2) × ... × (1 - Ak)</code></pre>
      <p>Пять сервисов по <code>99.9%</code> в одной синхронной цепочке дают <code>0.999^5 = 99.5%</code> — почти 44 часа простоя в год вместо обещанных 8,7 часа. Чтобы вытащить цепочку обратно к четырём девяткам, есть только три способа: уменьшать длину критического пути (убирать необязательные синхронные зависимости в фоновые очереди или graceful degradation), поднимать SLO каждого узла на порядок (до <code>99.99%</code>) или дублировать критические узлы параллельно (active-active реплики, независимые провайдеры платежей).</p>

      <div class="widget-card" id="slaCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор композитного SLA и Error Budget</div>
            <div class="widget-subtitle">Смоделируйте цепочку синхронных вызовов и эффект резервирования</div>
          </div>
          <span class="badge badge-emerald">Serial vs Parallel</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="slaPresets">
            <button type="button" class="preset-btn" data-preset="monolith">Монолит + БД (2 узла, 99.9%)</button>
            <button type="button" class="preset-btn" data-preset="micro">8 микросервисов по 99.9%</button>
            <button type="button" class="preset-btn" data-preset="payment">Платёжный шлюз (2 провайдера active-active)</button>
            <button type="button" class="preset-btn" data-preset="tier0">Tier-0 ядро (4 узла по 99.99%)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="slaNodes">Обязательных сервисов в цепочке (N)</label>
                <span class="calc-field-val" id="slaNodesVal"></span>
              </div>
              <input type="range" id="slaNodes" min="1" max="15" step="1" value="5" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="slaSingle">Доступность каждого сервиса</label>
                <span class="calc-field-val" id="slaSingleVal"></span>
              </div>
              <input type="range" id="slaSingle" min="0" max="4" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="slaParallel">Резервных независимых узлов на критичном звене (K)</label>
                <span class="calc-field-val" id="slaParallelVal"></span>
              </div>
              <input type="range" id="slaParallel" min="1" max="3" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="slaDegrade">Сколько звеньев переведено в деградацию (не ломают ответ)</label>
                <span class="calc-field-val" id="slaDegradeVal"></span>
              </div>
              <input type="range" id="slaDegrade" min="0" max="10" step="1" value="0" />
            </div>
          </div>

          <div class="calc-metrics" id="slaMetrics"></div>
          <div class="calc-verdict" id="slaVerdict"></div>
        </div>
      </div>

      <div class="callout callout-trap">
        <div class="callout-title">Осторожно: формула параллельного резервирования врёт при общих отказах</div>
        <p>Формула <code>1 - (1 - 0.99)^2 = 99.99%</code> работает только при <strong>статистически независимых отказах</strong>. Если два резервных сервиса лежат в одном кластере Kubernetes, читают один и тот же конфиг из etcd или выкатываются одновременно одним CI-пайплайном, баг в конфиге уронит оба узла в одну секунду. Реальная независимость требует разных failure domains: разные AZ, независимые развёртывания по волнам (cell-based rollout) и разные ревизии конфигурации.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cap-theorem">Теорема CAP без мифов: что она говорит на самом деле</h2>
      <p>В 2000 году Эрик Брюэр сформулировал гипотезу CAP, а в 2002-м Сет Гилберт и Нэнси Линч доказали её формально. В пересказах из блогов теорему часто искажают до «выбери две буквы из трёх: CA, CP или AP». Это неверная трактовка, которую на интервью уровня Staff срезают первым же уточняющим вопросом.</p>
      <p>Вот три точных определения из доказательства Гилберта–Линча:</p>
      <ul>
        <li><strong>C (Consistency в CAP) — это именно Linearizability (линеаризуемость).</strong> Каждое чтение видит самую последнюю завершённую запись. Это не буква C из ACID (целостность ограничений схемы).</li>
        <li><strong>A (Availability в CAP) — тотальная доступность.</strong> Каждый запрос к <em>любому не упавшему узлу</em> обязан вернуть не-ошибочный ответ без гарантии свежести. Если кластер отказал меньшинству узлов, он уже не AP в смысле CAP, даже если 99,99% запросов прошли через кворум.</li>
        <li><strong>P (Partition Tolerance) — устойчивость к сетевому разделению.</strong> Сеть может терять или произвольно задерживать сообщения между узлами.</li>
      </ul>
      <p>Почему <strong>CA-систем в распределённом мире не существует</strong>? Потому что сетевые разделения (P) не выбирают — они случаются сами: сбой свич-фабрики, ошибка BGP, разрыв оптики, зависание NIC, долгий GC. Вы не можете «отказаться от P». Выбор стоит ровно один: <strong>когда сеть разорвалась</strong>, отдаёте ли вы ошибку на изолированной стороне ради сохранности линеаризуемости (<strong>CP</strong>) или продолжаете принимать записи/чтения на обеих сторонах с риском расхождения данных (<strong>AP</strong>).</p>
      <p>В 2012 году сам Брюэр опубликовал статью <em>«CAP Twelve Years Later»</em>, где уточнил: в реальных системах выбор не бинарен и не навсегда. Во время разрыва можно разрешать чтения со старым кешем (AP), но блокировать списания денег (CP), а после восстановления связи автоматически сверять конфликтующие ветки (CRDT, компенсации, ручной аудит).</p>
    </section>

    <section class="lesson-section">
      <h2 id="pacelc">PACELC: компромисс, который работает каждую секунду</h2>
      <p>Главный практический недостаток CAP: сетевой разрыв между дата-центрами происходит раз в несколько месяцев, а система должна выбирать между задержкой и согласованностью <strong>на каждом запросе в нормальном режиме</strong>. В 2012 году Дэниел Абади сформулировал расширение <strong>PACELC</strong>:</p>
      <pre><code>Если есть Partition (P) → выбираем между Availability (A) и Consistency (C)
Иначе (Else, E — сеть исправна) → выбираем между Latency (L) и Consistency (C)</code></pre>
      <p>Даже когда оптика между Франкфуртом и Вирджинией (RTT ~80 мс) полностью исправна, вы не можете одновременно записать данные с линеаризуемостью и ответить за 5 мс: синхронная репликация физически требует хотя бы одного сетевого раундтрипа к кворуму. Поэтому базы данных делятся на четыре реальных класса:</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Класс PACELC</th>
              <th>При разрыве (P)</th>
              <th>В норме (E)</th>
              <th>Примеры систем</th>
              <th>Цена выбора</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="mono"><strong>PC / EC</strong></td>
              <td>Отказ меньшинству ради C</td>
              <td>Синхронная репликация (выше latency ради C)</td>
              <td>Google Spanner, CockroachDB, etcd, HBase</td>
              <td>Запись ждёт кворум (+1 RTT между AZ/регионами); при потере кворума запись встаёт.</td>
            </tr>
            <tr>
              <td class="mono"><strong>PA / EL</strong></td>
              <td>Доступность обеих частей</td>
              <td>Асинхронная/локальная запись (ниже latency)</td>
              <td>DynamoDB (eventual), Cassandra (CL=ONE), Riak</td>
              <td>Минимальная задержка и высокая доступность, но чтение может вернуть устаревшие данные и возникают конфликты записи.</td>
            </tr>
            <tr>
              <td class="mono"><strong>PC / EL</strong></td>
              <td>Защита C при разрыве</td>
              <td>Быстрые локальные чтения (могут отставать)</td>
              <td>Yahoo PNUTS, PostgreSQL с async read-репликами + sync standby</td>
              <td>Чтения быстрые с ближайшей реплики, но пользователь может увидеть лаг репликации.</td>
            </tr>
            <tr>
              <td class="mono"><strong>PA / EC</strong></td>
              <td>Доступность при разрыве (если настроено)</td>
              <td>Кворумная согласованность в норме</td>
              <td>MongoDB (при <code>w:majority</code> + чтении с secondary), настраиваемые кворумы Cassandra (<code>LOCAL_QUORUM</code>)</td>
              <td>Гибкость на уровне каждого запроса: разные операции в одной БД платят разную цену.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="consistency-spectrum">Спектр моделей консистентности (Jepsen)</h2>
      <p>«Строгая» и «конечная» согласованность — слишком грубые ярлыки. На практике между ними лежит целая иерархия моделей (подробно разобранная Кайлом Кингсбери в проекте Jepsen). Нажмите на любую модель на схеме ниже, чтобы увидеть её формальную гарантию, стоимость по сети и конкретные баги, которые она пропускает или закрывает.</p>

      <div class="widget-card" id="consistencyWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Спектр согласованности: от Linearizability до Eventual (интерактивная схема)</div>
            <div class="widget-subtitle">Кликните по уровню согласованности — чем левее, тем сильнее гарантия и дороже сетевой путь</div>
          </div>
          <span class="badge badge-accent">Иерархия Jepsen</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 820 210" role="img" aria-label="Спектр моделей согласованности от строгой линеаризуемости к конечной согласованности">
              <defs>
                <marker id="arrow-03" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="156" y1="90" x2="180" y2="90" marker-end="url(#arrow-03)" />
                <line class="svg-arrow" x1="316" y1="90" x2="340" y2="90" marker-end="url(#arrow-03)" />
                <line class="svg-arrow" x1="476" y1="90" x2="500" y2="90" marker-end="url(#arrow-03)" />
                <line class="svg-arrow" x1="636" y1="90" x2="660" y2="90" marker-end="url(#arrow-03)" />
              </g>

              <text x="20" y="26" fill="var(--rose)" font-size="11" font-family="var(--font-mono)" font-weight="700">← СИЛЬНЕЕ ГАРАНТИЯ · ВЫШЕ LATENCY (КООРДИНАЦИЯ)</text>
              <text x="800" y="26" text-anchor="end" fill="var(--emerald)" font-size="11" font-family="var(--font-mono)" font-weight="700">БЫСТРЕЕ · ДЕШЕВЛЕ · БОЛЬШЕ АНОМАЛИЙ →</text>

              <g class="svg-node active" data-node="linearizable" tabindex="0">
                <rect x="16" y="48" width="140" height="84" rx="10" />
                <text class="node-label" x="86" y="80" text-anchor="middle">Linearizability</text>
                <text class="node-sub" x="86" y="100" text-anchor="middle">Единая копия</text>
                <text class="node-sub" x="86" y="116" text-anchor="middle">в реальном времени</text>
              </g>

              <g class="svg-node" data-node="sequential" tabindex="0">
                <rect x="182" y="48" width="134" height="84" rx="10" />
                <text class="node-label" x="249" y="80" text-anchor="middle">Sequential</text>
                <text class="node-sub" x="249" y="100" text-anchor="middle">Единый порядок,</text>
                <text class="node-sub" x="249" y="116" text-anchor="middle">без реального t</text>
              </g>

              <g class="svg-node" data-node="causal" tabindex="0">
                <rect x="342" y="48" width="134" height="84" rx="10" />
                <text class="node-label" x="409" y="80" text-anchor="middle">Causal</text>
                <text class="node-sub" x="409" y="100" text-anchor="middle">Причина раньше</text>
                <text class="node-sub" x="409" y="116" text-anchor="middle">следствия</text>
              </g>

              <g class="svg-node" data-node="session" tabindex="0">
                <rect x="502" y="48" width="134" height="84" rx="10" />
                <text class="node-label" x="569" y="80" text-anchor="middle">Session (RYW)</text>
                <text class="node-sub" x="569" y="100" text-anchor="middle">Свои записи,</text>
                <text class="node-sub" x="569" y="116" text-anchor="middle">монотонное чтение</text>
              </g>

              <g class="svg-node" data-node="eventual" tabindex="0">
                <rect x="662" y="48" width="142" height="84" rx="10" />
                <text class="node-label" x="733" y="80" text-anchor="middle">Eventual</text>
                <text class="node-sub" x="733" y="100" text-anchor="middle">Сойдутся позже,</text>
                <text class="node-sub" x="733" y="116" text-anchor="middle">если не писать</text>
              </g>

              <text x="410" y="178" text-anchor="middle" fill="var(--text-muted)" font-size="11.5" font-family="var(--font-sans)">
                Примечание: Strict Serializability = Linearizability (по реальному времени) + Serializability (многообъектные транзакции)
              </text>
            </svg>
          </div>
          <div class="diagram-inspector" id="consistencyInspector"></div>
        </div>
      </div>

      <p>Обратите внимание на <strong>Causal Consistency (каузальную согласованность)</strong>: в теореме Mahajan et al. (2011) доказано, что это <em>самая сильная</em> модель согласованности, которая остаётся доступной при сетевом разделении (PA/EL). Для большинства пользовательских продуктов (комментарии к посту, статусы заказа, редактирование документов) её достаточно, а линейризуемость нужна только для узкого ядра: уникальных ограничений, выбора лидера, балансов и квот.</p>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: глобальный сервис авторизации</h2>
      <p>Задача: <strong>«Спроектируйте сервис хранения профилей и сессий пользователей для продукта в США, Европе и Азии с целью 99,99% доступности и p99 чтения &lt; 50 мс».</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных решений: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Как выбор модели согласованности меняет физику и SLA системы</div>
          </div>
          <span class="badge badge-violet">Кейс: глобальные сессии и профили</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> развернуть один кластер PostgreSQL в Европе с синхронной репликацией в США и Азию, чтобы везде были одинаковые данные и 99,99% доступности.</p>
            <p><strong>Почему не сработает:</strong> синхронный коммит между Европой, США и Азией добавит 150–250 мс на каждую запись. При обрыве связи с Азией кластер встанет или начнёт ронять таймауты, а перенос чтения профиля в Европу сломает p99 &lt; 50 мс для пользователей в Токио.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> нарушение физики PACELC — кандидат хочет одновременно глобальную линейризуемость, локальную задержку и 99,99% доступности.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> разнести данные по домашним регионам пользователей (US, EU, APAC). В каждом регионе свой кластер с multi-AZ синхронной репликацией. Сессии проверять через подписанные короткоживущие JWT (15 мин) + локальный Redis для списка отозванных токенов с асинхронной репликацией между регионами.</p>
            <p><strong>Сильные стороны:</strong> чтение и запись происходят в локальном регионе (p99 ~10–20 мс), отказ одного региона не роняет остальные два.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Осталось прояснить, как обрабатывать смену пароля / мгновенный отзыв сессии и переезд пользователя между регионами.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет операции по моделям согласованности.</strong> Регистрация и проверка уникальности email требуют строгой согласованности (PC/EC, глобальный индекс или home-region routing с кворумом). Чтение имени и аватарки профиля терпит eventual consistency (PA/EL) с локальным кэшем. Обновление своего профиля требует Read-Your-Writes (маршрутизация на мастера или sticky-токен версии).</p>
            <p><strong>2. Честно фиксирует окно уязвимости отзыва сессии.</strong> Если пользователь нажал «Выйти везде» в Европе, отзыв через асинхронную репликацию долетит до США за ~200–500 мс (а при сетевом разрыве — дольше). Для обычных запросов это допустимо; для критичных операций (перевод денег, смена 2FA) сервис делает синхронный вызов в home-region пользователя.</p>
            <p><strong>3. Проектирует SLA с учётом failure domains.</strong> Считает цепочку: Edge → Gateway → Auth → Profile DB. Чтобы вытянуть 99,99% (4,3 мин/мес), применяет клеточную изоляцию (cells), асинхронный failover DNS/Anycast, кэш публичных ключей JWKS на каждом узле (чтобы Auth работал даже при падении Identity Provider) и автоматические канарейки с автооткатом по error budget.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff — разные модели консистентности внутри одного продукта вместо догматичного «CP везде» или «AP везде».</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 частых заблуждения про SLA и CAP</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>«Наша база CA — нам не нужна устойчивость к разделению сети»</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> утверждать, что PostgreSQL или RDBMS — это «CA-система».</p>
            <p><strong>Реальность:</strong> одиночный узел БД не распределённая система, CAP к нему неприменима (и при падении узла доступность падает в 0). Как только вы добавляете реплику по сети, разрыв сети возможен, и вам приходится выбирать: синхронная репликация с остановкой записи (CP) или асинхронная репликация с потерей свежих транзакций при failover (AP).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Подмена Linearizability и Serializability</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> считать, что уровень изоляции <code>SERIALIZABLE</code> в БД автоматически даёт линейризуемость.</p>
            <p><strong>Реальность:</strong> Serializability гарантирует, что результат параллельных многообъектных транзакций эквивалентен <em>некоторому</em> последовательному порядку, но этот порядок может не совпадать с реальным временем (например, старое чтение на read-реплике формально сериализуемо в прошлое). Linearizability — свойство <em>одного объекта</em> в реальном времени. Их объединение называется <strong>Strict Serializability</strong> (Google Spanner).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Поставим 99,999% везде, чтобы было надёжно»</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> завышать SLO без привязки к пользовательскому опыту и стоимости.</p>
            <p><strong>Реальность:</strong> у мобильного пользователя сама сотовая сеть и Wi-Fi доступны примерно на 99%–99,5%. Разницу между 99,99% и 99,999% на бэкенде он физически не заметит, зато каждая лишняя девятка увеличивает инфраструктурные расходы в 2–5 раз и замораживает скорость релизов из-за крошечного error budget.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Игнорирование Error Budget и «серых» деградаций</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> считать доступность только по коду HTTP 500.</p>
            <p><strong>Реальность:</strong> если сервис возвращает HTTP 200 за 12 секунд (при таймауте клиента 3 секунды) или отдаёт пустой каталог товаров вместо реального, формально 5xx нет, но для пользователя система лежит. Правильный SLI включает одновременно статус ответа, корректность полезной нагрузки и порог задержки (<code>good events = 2xx AND latency &lt; 300ms</code>).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 инженерных сценариев</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: SLA, CAP, PACELC и согласованность</div>
            <div class="widget-subtitle">6 вопросов с разбором компромиссов в продакшене</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и разложите один критичный пользовательский сценарий вашей системы:</p>
      <ol>
        <li>Выпишите все синхронные зависимости на его пути и перемножьте их текущие SLO. Совпадает ли результат с обещанным продуктовым SLA?</li>
        <li>Какие 2 зависимости можно убрать с критического пути (перевести в асинхронный поток или graceful degradation), чтобы поднять итоговую доступность?</li>
        <li>Классифицируйте по PACELC основное хранилище вашей системы и проверьте, соответствует ли его класс бизнес-требованиям к задержке и целостности.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Eric Brewer — «CAP Twelve Years Later: How the "Rules" Have Changed» (IEEE Computer, 2012)</strong> — автор теоремы объясняет, почему «2 из 3» вводит в заблуждение и как системы ведут себя во время и после разрыва сети.</li>
        <li><strong>Daniel Abadi — «Consistency Tradeoffs in Modern Distributed Database System Design» (PACELC, 2012)</strong> — формулировка PACELC и классификация реальных БД по поведению в штатном режиме.</li>
        <li><strong>Kyle Kingsbury (Jepsen) — «Strong Consistency Models»</strong> — исчерпывающая карта моделей согласованности (от Strict Serializability до Eventual) с формальными отличиями.</li>
        <li><strong>Google SRE Book — «Service Level Objectives» &amp; «Embracing Risk»</strong> — расчёт композитных SLA, формулировка SLI и управление темпом релизов через Error Budget.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Composite SLA Calculator */
    const availLevels = [
      { label: '99.0%', val: 0.99 },
      { label: '99.5%', val: 0.995 },
      { label: '99.9%', val: 0.999 },
      { label: '99.95%', val: 0.9995 },
      { label: '99.99%', val: 0.9999 }
    ];

    const presets = {
      monolith: { nodes: 2, single: 2, parallel: 1, degrade: 0 },
      micro: { nodes: 8, single: 2, parallel: 1, degrade: 0 },
      payment: { nodes: 4, single: 2, parallel: 2, degrade: 1 },
      tier0: { nodes: 4, single: 4, parallel: 2, degrade: 0 }
    };

    const els = {
      nodes: rootEl.querySelector('#slaNodes'),
      single: rootEl.querySelector('#slaSingle'),
      parallel: rootEl.querySelector('#slaParallel'),
      degrade: rootEl.querySelector('#slaDegrade'),
      nodesVal: rootEl.querySelector('#slaNodesVal'),
      singleVal: rootEl.querySelector('#slaSingleVal'),
      parallelVal: rootEl.querySelector('#slaParallelVal'),
      degradeVal: rootEl.querySelector('#slaDegradeVal'),
      metrics: rootEl.querySelector('#slaMetrics'),
      verdict: rootEl.querySelector('#slaVerdict')
    };

    function fmtDuration(seconds) {
      if (seconds < 60) return `${seconds.toFixed(1)} сек`;
      if (seconds < 3600) {
        const m = Math.floor(seconds / 60);
        const s = Math.round(seconds % 60);
        return `${m} мин ${s} с`;
      }
      const h = Math.floor(seconds / 3600);
      const m = Math.round((seconds % 3600) / 60);
      return `${h} ч ${m} мин`;
    }

    function recalcSla() {
      if (!els.nodes) return;
      const totalNodes = Number(els.nodes.value);
      const singleObj = availLevels[Number(els.single.value)];
      const k = Number(els.parallel.value);
      let degrade = Number(els.degrade.value);
      if (degrade >= totalNodes) degrade = totalNodes - 1;

      const activeSerial = totalNodes - degrade;
      // 1 critical stage has k independent replicas, remaining (activeSerial - 1) stages are single
      const stageRedundant = 1 - Math.pow(1 - singleObj.val, k);
      const composite = stageRedundant * Math.pow(singleObj.val, activeSerial - 1);

      const downtimeYearSec = (1 - composite) * 365 * 86400;
      const downtimeMonthSec = (1 - composite) * 30 * 86400;
      const nines = composite >= 0.9999999 ? '>6' : (-Math.log10(1 - composite)).toFixed(2);

      els.nodesVal.textContent = `${totalNodes} узлов`;
      els.singleVal.textContent = singleObj.label;
      els.parallelVal.textContent = k === 1 ? '1 (без резерва)' : `×${k} active-active`;
      els.degradeVal.textContent = `${degrade} из ${totalNodes}`;

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Итоговый SLA цепочки</div>
          <div class="metric-value" style="color: ${composite >= 0.999 ? 'var(--emerald)' : composite >= 0.995 ? 'var(--amber)' : 'var(--rose)'};">${(composite * 100).toFixed(4)}%</div>
          <div class="metric-hint">~${nines} девяток (${activeSerial} критич. звеньев)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Error Budget в месяц</div>
          <div class="metric-value">${fmtDuration(downtimeMonthSec)}</div>
          <div class="metric-hint">допустимый простой за 30 дней</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Простой за год</div>
          <div class="metric-value">${fmtDuration(downtimeYearSec)}</div>
          <div class="metric-hint">при независимых отказах</div>
        </div>
      `;

      let msg = '';
      if (composite >= 0.9999) {
        msg = `<strong>Отличный запас (≥ 4 девяток):</strong> месячный бюджет простоя — ${fmtDuration(downtimeMonthSec)}. При таком бюджете ручное реагирование невозможно — нужны автоматический failover, автооткат деплоев и изоляция failure domains.`;
      } else if (composite >= 0.999) {
        msg = `<strong>Рабочий уровень (3+ девятки):</strong> подходит для большинства B2B и e-commerce сценариев. Обратите внимание, что каждое лишнее синхронное звено быстро съедает бюджет.`;
      } else {
        msg = `<strong>Риск не выполнить SLA:</strong> из-за ${activeSerial} последовательных узлов по ${singleObj.label} система теряет ${fmtDuration(downtimeMonthSec)} в месяц. Сокращайте цепочку через деградацию необязательных блоков, асинхронные очереди или поднимайте надёжность каждого узла.`;
      }
      els.verdict.innerHTML = msg;
    }

    ['nodes', 'single', 'parallel', 'degrade'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcSla);
    });

    rootEl.querySelectorAll('#slaPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.nodes.value = p.nodes;
        els.single.value = p.single;
        els.parallel.value = p.parallel;
        els.degrade.value = p.degrade;
        recalcSla();
      });
    });
    recalcSla();

    /* 2. Consistency Spectrum Interactive Inspector */
    const consDetails = {
      linearizable: {
        title: 'Linearizability (Линеаризуемость / Atomic Consistency)',
        badge: 'PACELC: PC/EC · 1+ RTT на запись и чтение',
        role: 'Система ведёт себя так, будто существует одна копия данных и каждая операция выполняется атомарно в некоторой точке между вызовом и возвратом ответа. Как только запись завершилась, ВСЕ последующие чтения на любом узле обязаны увидеть новое значение.',
        failure: 'Дорого по задержке (требует кворума/лидера и синхронной репликации) и теряет доступность на стороне меньшинства при сетевом разделении.',
        mitigation: 'Используйте точечно: выбор лидера (etcd/ZooKeeper), уникальность ключей, балансы, распределённые блокировки, инвентарь билетов.'
      },
      sequential: {
        title: 'Sequential Consistency (Последовательная согласованность)',
        badge: 'Единый порядок без привязки к реальному времени',
        role: 'Все узлы видят все операции в одном и том же глобальном порядке, и порядок операций каждого отдельного клиента сохранён. Но чтение может отставать от реального времени (увидеть прошлую точку этого общего порядка).',
        failure: 'Внеполосная коммуникация ломает ожидания: Алиса обновила статус заказа и позвонила Бобу, Боб открыл страницу и ещё 2 секунды видит старый статус.',
        mitigation: 'Пример из практики — чтение из реплик ZooKeeper без вызова <code>sync()</code>: быстро локально, порядок сохраняется, но данные могут немного отставать.'
      },
      causal: {
        title: 'Causal Consistency (Каузальная / причинная согласованность)',
        badge: 'PACELC: PA/EL · Сильнейшая модель без координации',
        role: 'Если операция B причинно зависит от A (пользователь прочитал A и написал ответ B), то каждый узел обязан увидеть A раньше B. Конкурентные независимые операции разные узлы могут видеть в разном порядке.',
        failure: 'Не предотвращает конфликты одновременного редактирования одного ключа без дополнительного механизма (LWW, CRDT или версионные ветки).',
        mitigation: 'Идеальна для комментариев, лент, совместных чатов и профилей. Реализуется через векторные часы, causal contexts или Lamport/HLC-зависимости.'
      },
      session: {
        title: 'Session Guarantees (Read-Your-Writes, Monotonic Reads)',
        badge: 'Практический минимум для пользовательского UI',
        role: 'Гарантии в рамках одной сессии клиента: пользователь всегда видит собственные недавние изменения (RYW), а время для него не откатывается назад при переключении между репликами (Monotonic Reads).',
        failure: 'Без RYW пользователь сохраняет аватар, обновляет страницу, попадает на отстающую реплику и видит старое фото — и отправляет багрепорт.',
        mitigation: 'Маршрутизация чтений владельца на лидера в первые N секунд после записи, либо передача <code>min_lsn / commit_timestamp</code> реплике.'
      },
      eventual: {
        title: 'Eventual Consistency (Конечная согласованность)',
        badge: 'PACELC: PA/EL · Минимальная задержка',
        role: 'Если прекратить новые записи, через какое-то неограниченное время все реплики сойдутся к одному значению. Никаких гарантий порядка и свежести во время работы нет.',
        failure: 'Пользователь видит «мигающие» данные (то новое, то старое), потерянные обновления при LWW и несовместимые ответы соседних микросервисов.',
        mitigation: 'Отлично подходит для DNS, кэшей каталога, счётчиков просмотров, рекомендаций и аналитических витрин, где свежесть до секунд не критична.'
      }
    };

    const consInspector = rootEl.querySelector('#consistencyInspector');
    const consNodes = rootEl.querySelectorAll('#consistencyWidget .svg-node');

    function renderCons(key) {
      const info = consDetails[key];
      if (!info || !consInspector) return;
      consNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      consInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.badge}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Цена и риски</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Где применять</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    consNodes.forEach((node) => {
      node.addEventListener('click', () => renderCons(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderCons(node.dataset.node);
        }
      });
    });
    renderCons('linearizable');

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
        q: '1. Страница оформления заказа синхронно вызывает 4 обязательных сервиса: Auth (99.95%), Cart (99.9%), Inventory (99.9%) и Payment (99.9%). Какова ориентировочная верхняя граница доступности оформления заказа при независимых отказах?',
        options: [
          '99.95% — по лучшему звену',
          '99.9% — по самому слабому звену',
          'Около 99.65% — произведение доступностей всех четырёх звеньев',
          '99.99% — за счёт микросервисной изоляции'
        ],
        answer: 2,
        explanation: '0.9995 × 0.999 × 0.999 × 0.999 ≈ 0.9965 (99.65%). Это ~30 часов простоя в год. Чтобы держать 99.9% на чекауте, каждое обязательное звено должно иметь SLO порядка 99.98%–99.99%.'
      },
      {
        q: '2. Почему в теореме CAP для распределённых систем нельзя выбрать пару «CA»?',
        options: [
          'Потому что сети со скоростью 100 Gbps не поддерживают CA',
          'Потому что сетевые разделения (P) случаются неизбежно и не зависят от выбора разработчика; выбирать можно только реакцию на разрыв — CP или AP',
          'Потому что CA разрешено только для NoSQL-баз',
          'Потому что линейризуемость несовместима с ACID'
        ],
        answer: 1,
        explanation: 'P — это свойство реальной среды, а не опция в конфиге. Как только у системы больше одного узла, связанных по сети, разрыв связи возможен, и нужно заранее решить: блокировать ли операции на отрезанной стороне (CP) или жертвовать линейризуемостью (AP).'
      },
      {
        q: '3. Объектное хранилище обещает 99.999999999% (11 девяток) durability и 99.99% availability. Что это значит на практике?',
        options: [
          'Хранилище не может падать дольше 0,3 миллисекунды в год',
          'Вероятность безвозвратно потерять записанный файл ничтожна, но сервис может отдавать 503 примерно до 52 минут в год',
          'Доступность выше сохранности данных',
          'Это маркетинговое противоречие, два числа должны совпадать'
        ],
        answer: 1,
        explanation: 'Durability измеряет сохранность байтов на дисках (благодаря копиям и erasure coding в разных зонах), а Availability — возможность прочитать или записать их в данный момент. Во время сетевой аварии доступ пропадёт, но данные не исчезнут.'
      },
      {
        q: '4. Чем теорема PACELC дополняет CAP для повседневного проектирования?',
        options: [
          'Запрещает использование асинхронной репликации',
          'Показывает, что даже при полностью исправной сети (Else) система всё равно выбирает между задержкой (Latency) и согласованностью (Consistency)',
          'Доказывает, что шардирование устраняет сетевую задержку',
          'Описывает только одноузловые реляционные БД'
        ],
        answer: 1,
        explanation: 'Сетевые разрывы редки, а дилемма E (Latency vs Consistency) действует на каждом запросе. Синхронная репликация между дата-центрами стоит физического RTT даже при идеальной сети.'
      },
      {
        q: '5. В социальной сети Алиса публикует пост A, а Боб пишет под ним комментарий B. Другие пользователи в другом регионе иногда видят комментарий B раньше, чем появляется сам пост A. Какой минимальный уровень согласованности устранит эту аномалию без потери доступности при разрыве сети?',
        options: [
          'Eventual Consistency',
          'Causal Consistency (каузальная согласованность)',
          'Strict Serializability',
          'Read Uncommitted'
        ],
        answer: 1,
        explanation: 'Каузальная согласованность гарантирует, что причина (пост A) всегда видна раньше следствия (комментарий B), и при этом остаётся доступной при сетевых разделениях (PA/EL), не требуя глобальных синхронных блокировок.'
      },
      {
        q: '6. Вы добавили второй инстанс платёжного сервиса для резервирования. Оба инстанса развёрнуты в одном кластере Kubernetes, читают общую таблицу конфигурации и выкатываются одновременно. Поднимется ли реальная доступность с 99.9% до 99.9999%?',
        options: [
          'Да, по формуле 1 - (1 - 0.999)^2',
          'Нет, потому что отказы скоррелированы: общий конфиг, одновременный деплой и один кластер образуют общий failure domain',
          'Да, если увеличить число реплик до трёх',
          'Только если перевести сервис на gRPC'
        ],
        answer: 1,
        explanation: 'Независимое перемножение вероятностей отказа работает только при отсутствии общих точек отказа. В продакшене большая часть простоев вызвана не поломкой одного сервера, а неудачным деплоем, изменением конфига или аварией общей зависимости.'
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
