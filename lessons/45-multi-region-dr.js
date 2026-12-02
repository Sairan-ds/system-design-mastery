window.SD_LESSONS['45-multi-region-dr'] = {
  lead: 'Пережить падение целого облачного региона без потери данных и за считанные минуты стоит кратно дороже одного региона: скорость света ограничивает синхронные транзакции, а непроверенный план DR почти гарантированно ломается в день реальной аварии.',
  html: `
    <section class="lesson-section">
      <h2 id="rpo-rto">RPO и RTO в деньгах: четыре эшелона Disaster Recovery</h2>
      <p>Разговор о мультирегиональности начинается с двух бизнес-чисел, а не с выбора базы данных:</p>
      <ul>
        <li><strong>RPO (Recovery Point Objective):</strong> максимальный интервал данных, который бизнес готов потерять безвозвратно при гибели региона (например, 24 часа, 5 минут, 10 секунд или строго 0 для финансового леджера).</li>
        <li><strong>RTO (Recovery Time Objective):</strong> максимальное время простоя до полного восстановления работы сервиса в резервном регионе.</li>
      </ul>
      <p>Снижение RPO и RTO с часов до секунд подчиняется экспоненциальной кривой стоимости. Выбор уровня DR — это баланс между ценой простоя бизнеса и постоянными расходами на резервную инфраструктуру и репликацию.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Стратегия DR</th>
              <th>Типичный RPO</th>
              <th>Типичный RTO</th>
              <th>Множитель инфры</th>
              <th>Архитектура и главная цена</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Backup &amp; Restore</strong></td>
              <td class="mono">1 – 24 ч</td>
              <td class="mono">4 – 24 ч</td>
              <td class="mono">~1.1×</td>
              <td>Регулярные бэкапы в другой регион + IaC (Terraform). Дешевле всего, но долгое восстановление и риск нехватки квот GPU/EC2 в момент общей аварии облака.</td>
            </tr>
            <tr>
              <td><strong>Pilot Light</strong></td>
              <td class="mono">1 – 15 мин</td>
              <td class="mono">15 – 60 мин</td>
              <td class="mono">~1.3–1.5×</td>
              <td>В резервном регионе постоянно крутится асинхронная реплика БД и сетевой каркас; вычислительные сервисы выключены и поднимаются при аварии.</td>
            </tr>
            <tr>
              <td><strong>Warm Standby</strong></td>
              <td class="mono">5 – 60 с</td>
              <td class="mono">2 – 15 мин</td>
              <td class="mono">~1.6–1.9×</td>
              <td>Уменьшенная живая копия всего стека (20–30% мощности) + непрерывная репликация БД; при переключении нужно быстро масштабировать и прогревать кэш.</td>
            </tr>
            <tr>
              <td><strong>Multi-Region Active-Active</strong></td>
              <td class="mono">0 – 5 с</td>
              <td class="mono">&lt; 1 – 2 мин (или 0 для локальных ячеек)</td>
              <td class="mono">~2.2–2.8×</td>
              <td>Оба (или 3+) региона постоянно принимают боевой трафик с запасом мощности на перелив. Минимум простоев, но максимум сложности с согласованностью и стоимостью egress.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="dr-comparator">Калькулятор Multi-Region DR: RPO, RTO и экономика простоя</h2>
      <p>Сопоставьте стоимость резервной инфраструктуры и межрегионального трафика (egress) со стоимостью часа простоя вашего бизнеса. Выберите стратегию DR и проверьте, окупается ли Active-Active для вашей нагрузки.</p>

      <div class="widget-card" id="drCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Компаратор стратегий DR: стоимость инфраструктуры против риска простоя</div>
            <div class="widget-subtitle">Оценка ежемесячных затрат, кросс-регионального трафика и ожидаемых потерь при региональной аварии</div>
          </div>
          <span class="badge badge-accent">Финансовая модель DR</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist" id="drTierTabs">
            <button type="button" class="tab-btn" data-tier="backup">Backup &amp; Restore</button>
            <button type="button" class="tab-btn" data-tier="pilot">Pilot Light</button>
            <button type="button" class="tab-btn active" data-tier="warm">Warm Standby</button>
            <button type="button" class="tab-btn" data-tier="active">Active-Active (Cells)</button>
            <button type="button" class="tab-btn" data-tier="global">Global Consensus (RPO=0)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="drInfra">Базовая инфра 1 региона ($/мес)</label>
                <span class="calc-field-val" id="drInfraVal"></span>
              </div>
              <input type="range" id="drInfra" min="10" max="500" step="10" value="80" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="drDowntime">Убыток бизнеса от простоя ($/час)</label>
                <span class="calc-field-val" id="drDowntimeVal"></span>
              </div>
              <input type="range" id="drDowntime" min="5" max="1000" step="5" value="150" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="drReplTb">Репликация данных между регионами (ТБ/мес)</label>
                <span class="calc-field-val" id="drReplTbVal"></span>
              </div>
              <input type="range" id="drReplTb" min="1" max="200" step="1" value="25" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="drOutageProb">Вероятность крупного сбоя региона в год (%)</label>
                <span class="calc-field-val" id="drOutageProbVal"></span>
              </div>
              <input type="range" id="drOutageProb" min="10" max="100" step="10" value="30" />
            </div>
          </div>

          <div class="calc-metrics" id="drMetrics"></div>
          <div class="calc-verdict" id="drVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="speed-of-light">Скорость света и проблема глобальных транзакций</h2>
      <p>Физика оптоволокна задаёт жёсткий нижний предел задержки (показатель преломления стекла ≈ 1.47, свет бежит ~200 км/мс, плюс маршрутизаторы):</p>
      <ul>
        <li><code>us-east-1</code> (Вирджиния) ↔ <code>us-west-2</code> (Орегон): <strong>~65–75 мс RTT</strong>.</li>
        <li><code>us-east-1</code> (Вирджиния) ↔ <code>eu-central-1</code> (Франкфурт): <strong>~85–100 мс RTT</strong>.</li>
        <li><code>eu-central-1</code> (Франкфурт) ↔ <code>ap-northeast-1</code> (Токио): <strong>~210–250 мс RTT</strong>.</li>
      </ul>
      <p>Если вы хотите получить <strong>RPO = 0</strong> при отказе целого региона, каждую транзакцию записи придётся синхронно подтверждать кворумом минимум в 3 географических регионах (Paxos/Raft, как в <strong>Google Spanner</strong> или <strong>CockroachDB</strong>). Тогда минимальное время <em>одного</em> коммита записи упирается в 1–2 межрегиональных раундтрипа (80–200 мс только на сеть). В Spanner для строгого глобального порядка транзакций (External Consistency) поверх Paxos добавляют <strong>TrueTime</strong> (атомные часы + GPS-приёмники с окном погрешности <code>ε ≈ 1–7 мс</code> и паузой <code>commit wait</code>).</p>

      <h3>Как обходят скорость света на практике: региональная привязка (Home Region)</h3>
      <p>95% реальных глобальных продуктов (Uber, Slack, Shopify, Netflix, банковские системы с GDPR) <strong>не делают глобальных синхронных записей через океан</strong> для обычных операций. Вместо этого применяют <strong>Active-Active с региональными ячейками (Regional Pinning)</strong>:</p>
      <ol>
        <li>Каждый пользователь или тенант привязан к своему «домашнему» региону (например, клиент из Берлина → <code>eu-central-1</code>). Все его чтения и записи выполняются локально за 5–15 мс.</li>
        <li>Данные асинхронно реплицируются в соседний резервный регион того же континента (<code>eu-west-1</code>, RTT 18–25 мс) — при таком коротком RTT возможен даже полусинхронный кворум без удара по UX.</li>
        <li>Глобальный синхронный консенсус (Spanner / CockroachDB) оставляют только для крошечного критичного мета-слоя: уникальные логины/email, таблица маршрутизации <code>tenant_id → home_region</code> и глобальные финансовые лимиты.</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="regional-evacuation">Топология Active-Active и переключение трафика при аварии</h2>
      <p>Самая опасная иллюзия мультирегиональности — считать, что достаточно поднять второй регион и включить DNS-healthcheck. На практике отказ региона редко бывает «чистым» (100% тишина): чаще случается <strong>серая деградация (Grey Failure)</strong> — теряется 15% пакетов или тормозит один сервис внутри региона, а DNS-проба продолжает видеть HTTP 200. Нажмите на узлы схемы, чтобы разобрать эвакуацию региона и скрытые грабли.</p>

      <div class="widget-card" id="drDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Мультирегиональная архитектура Active-Active и эвакуация региона</div>
            <div class="widget-subtitle">Кликните по любому узлу схемы, чтобы разобрать задержку переключения, риски split-brain и защиту</div>
          </div>
          <span class="badge badge-emerald">Regional Cells + Evacuation</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 290" role="img" aria-label="Схема мультирегиональной архитектуры Active-Active с Anycast/GeoDNS, региональными ячейками и эвакуатором">
              <defs>
                <marker id="arrow-45" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <path class="svg-arrow" d="M 355 82 L 210 130" marker-end="url(#arrow-45)" />
                <path class="svg-arrow" d="M 485 82 L 630 130" marker-end="url(#arrow-45)" />
                <!-- Cross-region replication -->
                <line class="svg-arrow" x1="364" y1="204" x2="474" y2="204" marker-end="url(#arrow-45)" stroke-dasharray="5 4" />
                <line class="svg-arrow" x1="474" y1="220" x2="364" y2="220" marker-end="url(#arrow-45)" stroke-dasharray="5 4" />
                <!-- Control/Evacuator -->
                <line class="svg-arrow" x1="212" y1="50" x2="310" y2="50" marker-end="url(#arrow-45)" stroke-dasharray="4 4" />
                <line class="svg-arrow" x1="628" y1="50" x2="530" y2="50" marker-end="url(#arrow-45)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node" data-node="evacuator" tabindex="0">
                <rect x="12" y="18" width="198" height="64" rx="10" />
                <text class="node-label" x="111" y="45" text-anchor="middle">Region Evacuator</text>
                <text class="node-sub" x="111" y="64" text-anchor="middle">Независимый Control Plane</text>
              </g>

              <g class="svg-node active" data-node="globaledge" tabindex="0">
                <rect x="312" y="18" width="216" height="64" rx="10" />
                <text class="node-label" x="420" y="45" text-anchor="middle">Global Edge (Anycast / GeoDNS)</text>
                <text class="node-sub" x="420" y="64" text-anchor="middle">BGP &lt;10с · DNS TTL 30–60с</text>
              </g>

              <g class="svg-node" data-node="globalmeta" tabindex="0">
                <rect x="630" y="18" width="198" height="64" rx="10" />
                <text class="node-label" x="729" y="45" text-anchor="middle">Global Routing Meta</text>
                <text class="node-sub" x="729" y="64" text-anchor="middle">Spanner / Multi-Region Quorum</text>
              </g>

              <!-- Regions -->
              <g class="svg-node" data-node="regionA" tabindex="0">
                <rect x="14" y="132" width="348" height="142" rx="12" />
                <text class="node-label" x="188" y="158" text-anchor="middle">Регион A (eu-central-1 · Home для EU)</text>
                <text class="node-sub" x="188" y="180" text-anchor="middle">Свои: Edge L7, App, KMS, Registry, Auth</text>
                <text class="node-sub" x="188" y="202" text-anchor="middle">Primary DB (EU) + Standby Replica (US)</text>
                <text class="node-sub" x="188" y="224" text-anchor="middle">Запас мощности ≥ 50% (или быстрый scale)</text>
                <text class="node-sub" x="188" y="250" text-anchor="middle" style="fill: var(--emerald);">Локальный p99 записи: 12 мс</text>
              </g>

              <g class="svg-node" data-node="regionB" tabindex="0">
                <rect x="476" y="132" width="350" height="142" rx="12" />
                <text class="node-label" x="651" y="158" text-anchor="middle">Регион B (eu-west-1 / us-east-1)</text>
                <text class="node-sub" x="651" y="180" text-anchor="middle">Свои: Edge L7, App, KMS, Registry, Auth</text>
                <text class="node-sub" x="651" y="202" text-anchor="middle">Primary DB (US) + Standby Replica (EU)</text>
                <text class="node-sub" x="651" y="224" text-anchor="middle">Фенсинг (Fencing) при промоуте реплики</text>
                <text class="node-sub" x="651" y="250" text-anchor="middle" style="fill: var(--accent);">Принимает трафик A при эвакуации</text>
              </g>

              <text x="419" y="196" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">Async / CRDT</text>
              <text x="419" y="236" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">Replication</text>
            </svg>
          </div>
          <div class="diagram-inspector" id="drInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="gamedays">Почему непроверенный план DR не работает: Chaos Engineering и Game Days</h2>
      <p>В инженерной культуре SRE действует жёсткое правило: <strong>бэкап, который ни разу не восстанавливали, и план DR, который ни разу не прогоняли в бою, считаются несуществующими</strong>. При первой попытке реальной эвакуации региона почти всегда всплывает одна из пяти проблем:</p>
      <ol>
        <li>Скрытая зависимость от <code>us-east-1</code>: образы Docker лежат в одном реестре, секреты в одном KMS, или CI/CD-пайплайн крутится именно в упавшем регионе.</li>
        <li>В резервном регионе не хватило квот облака на поднятие 200 инстансов, потому что все остальные клиенты того же облака одновременно эвакуируются туда же.</li>
        <li>Сбойный регион при отказе перелил 100% трафика в соседний регион, где кэш холодный — и удвоенная нагрузка + холодный кэш положили второй регион за 2 минуты.</li>
        <li>За последние 6 месяцев кто-то добавил новую таблицу или микросервис и забыл включить его в кросс-региональную репликацию.</li>
        <li>Команда в стрессе перепутала порядок шагов ручного runbook и получила <strong>split-brain</strong> (оба региона принимают запись для одних и тех же пользователей).</li>
      </ol>
      <p>Поэтому зрелые команды (как Netflix с <strong>Chaos Kong</strong>) проводят плановые <strong>Game Days</strong> раз в квартал в рабочее время: сначала тренируются на стейджинге, затем реально уводят 10% → 100% трафика одного боевого региона на 30 минут, фиксируют реальные RPO/RTO и закрывают найденные скрытые связи.</p>

      <div class="widget-card" id="drLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: международный финтех (США + Европа), нужна локальная задержка &lt; 50 мс и переживание падения региона с RPO &lt; 5 с, RTO &lt; 2 мин</div>
          </div>
          <span class="badge badge-violet">Интервью: Multi-Region DR</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> ставит Multi-Master PostgreSQL между США и Европой и балансировщик GeoDNS с TTL 5 минут. Оба региона пишут в локальную БД и синхронизируются между собой.</p>
            <p><strong>Что сломается:</strong> при асинхронном Multi-Master возможен двойной расход баланса одного счёта (конфликт записей); при синхронном — запись через океан замедлится до 150+ мс; DNS TTL 5 минут плюс кэши провайдеров не уложатся в RTO 2 минуты.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> не учитывает физику скорости света и конфликты финансовой согласованности.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> привязывает европейских пользователей к паре европейских регионов (<code>eu-central-1</code> + <code>eu-west-1</code>, RTT 20 мс), американских — к паре американских (<code>us-east-1</code> + <code>us-west-2</code>). Использует Anycast Edge (Cloudflare/Global Accelerator) для быстрого переключения без ожидания DNS TTL и асинхронную репликацию WAL с лагом &lt; 2 с.</p>
            <p><strong>Сильные стороны:</strong> снята межконтинентальная задержка, правильно выбран Anycast вместо одного GeoDNS, учтён GDPR/data residency.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> сильный Senior. Но не разобраны защита от split-brain при промоуте, прогрев/резерв ёмкости выжившего региона, независимость Control Plane и процедура сверки потерянных за 2 секунды транзакций.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Разделяет данные по требованиям RPO.</strong> Для денежного леджера в пределах континента (RTT 20 мс между 2–3 соседними регионами) ставит синхронный кворум (RPO = 0, запись ~30 мс); для нефинансовых профилей и аналитики — асинхронную репликацию (RPO &lt; 5 с). Между США и Европой — независимые региональные ячейки.</p>
            <p><strong>2. Убирает риск split-brain и каскада при эвакуации.</strong> Перед промоутом резервного региона старый регион жёстко отрезается от записи через fencing / lease epoch (и отзыв маршрута на L7 Edge, чтобы не ждать кэш DNS). В каждом парном регионе заранее зарезервирован тёплый запас ёмкости (или приоритетный Load Shedding Tier-2/3 на первые 5 минут эвакуации, пока кэш греется).</p>
            <p><strong>3. Проверяет реальную автономность.</strong> В каждом регионе свои KMS, реестр контейнеров, CI-артефакты и DNS-зоны; раз в квартал команда проводит боевой Game Day по эвакуации региона и измеряет фактический RTO и расхождения сверки.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> Staff/Principal уровень. Реалистичный баланс между физикой сети, деньгами, целостностью данных и эксплуатацией.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 ловушек мультирегиональности и DR</h2>
      <div class="accordion-list" id="drTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Скрытая зависимость всех регионов от одного us-east-1</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> у вас 3 региона Active-Active, но сервис авторизации, реестр Docker-образов, бакет конфигов или панель переключения DNS живут в одном «главном» регионе. Когда он падает, остальные два не могут ни масштабироваться, ни переключить маршруты.</p>
            <p><strong>Защита:</strong> принцип <strong>Regional Autonomy</strong> — каждый регион хранит локальные реплики образов, ключей KMS и конфигов; инструмент эвакуации развёрнут независимо и проверен при отключённом главном регионе.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Залипание DNS TTL у провайдеров и JVM/Go кэшей</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> вы переключили GeoDNS за 10 секунд, но ещё 30 минут 20% мобильных пользователей и корпоративных клиентов продолжают стучаться в мёртвый регион, потому что их локальный рекурсивный резолвер проигнорировал <code>TTL=30s</code>.</p>
            <p><strong>Защита:</strong> для быстрого RTO (&lt; 1–2 мин) ставьте перед регионами <strong>Anycast BGP Edge / L7 Proxy</strong> (как Cloudflare или AWS Global Accelerator): IP-адрес для клиента не меняется, а переключение трафика в здоровый регион происходит на стороне Edge за секунды.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Split-Brain после автоматического регионального Failover</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> пропала связь между регионом A и регионом B, но оба региона живы для пользователей. Автоматика переводит БД региона B в режим записи, пока регион A продолжает писать в свою БД. После восстановления связи две базы несовместимы.</p>
            <p><strong>Защита:</strong> не делайте слепой автоматический промоут в двухрегиональной топологии без третьего арбитра (кворум из 3 регионов) или явного fencing старого мастера; во многих компаниях решение о межрегиональном промоуте с ненулевым RPO принимает дежурный инженер по нажатию одной проверенной кнопки.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Второй регион падает от двойной нагрузки и холодного кэша</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> в режиме Active-Active каждый из двух регионов загружен на 65%. При эвакуации первого на второй падает 130% трафика плюс холодный Redis — через 90 секунд лежат оба региона.</p>
            <p><strong>Защита:</strong> держите 3+ региона (отказ одного даёт +50%, а не +100%), закладывайте заранее проплаченный запас ёмкости и при старте эвакуации автоматически включайте Load Shedding для Tier-2/Tier-3 трафика.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Скрытый счёт за межрегиональный трафик (Cross-Region Egress)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> сервис в регионе B случайно читает кэш, Kafka или S3 из региона A. При цене облачного межрегионального трафика $0.02–$0.09/ГБ месячный счёт неожиданно вырастает на десятки тысяч долларов.</p>
            <p><strong>Защита:</strong> жёсткое правило locality (все синхронные вызовы строго внутри своего региона), сжатие потока репликации (zstd) и отдельный дашборд мониторинга cross-region egress.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>«Серая» деградация региона (Grey Failure), невидимая для health-check</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> синтетический пинг <code>/healthz</code> зелёный (200 OK), но 25% реальных пользователей в регионе ловят таймаут при записи из-за деградации одного AZ или сетевого шлюза.</p>
            <p><strong>Защита:</strong> отслеживайте клиентские синтетические пробы и реальные бизнес-SLI (успешные заказы/логины) по каждому региону, имейте инструмент быстрой частичной или полной эвакуации (Traffic Shift / Region Evacuation).</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по Multi-Region и DR</h2>
      <div class="widget-card" id="drQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Multi-Region &amp; Disaster Recovery</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="drQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="drQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и подготовьте план DR для вашего рабочего сервиса:</p>
      <ol>
        <li>Оцените цену 1 часа простоя бизнеса и сформулируйте реалистичные целевые RPO и RTO. Какой из 4 уровней DR (Backup, Pilot Light, Warm Standby, Active-Active) экономически оправдан?</li>
        <li>Выпишите 5 скрытых зависимостей, которые сломают переключение во второй регион прямо сейчас (реестр образов, секреты, CI/CD, DNS, внешние вебхуки с IP-allowlist).</li>
        <li>Составьте сценарий безопасного 2-часового Game Day: что именно вы отключите, по каким метрикам оцените успех и какой критерий немедленной остановки эксперимента?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>AWS Well-Architected Framework — Reliability Pillar (Disaster Recovery)</strong> — формальное сравнение Backup &amp; Restore, Pilot Light, Warm Standby и Multi-Site Active-Active.</li>
        <li><strong>J. C. Corbett et al. — «Spanner: Google’s Globally-Distributed Database» (OSDI, 2012)</strong> — Paxos-группы, TrueTime и цена глобальной внешней согласованности.</li>
        <li><strong>Netflix TechBlog — «Chaos Kong: Active-Active Regional Evacuation»</strong> — практика регулярных боевых эвакуаций целого региона AWS.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Multi-Region DR RPO/RTO & Cost Comparator */
    const tiers = {
      backup: {
        name: 'Backup & Restore',
        rpo: '4–24 ч',
        rtoHours: 8,
        rtoLabel: '4–12 ч',
        infraMult: 1.08,
        egressMult: 0.4,
        writePenalty: '+0 мс',
        note: 'Подходит для внутренних инструментов и сервисов, где простой на рабочий день дешевле резервных серверов.'
      },
      pilot: {
        name: 'Pilot Light',
        rpo: '1–10 мин',
        rtoHours: 0.75,
        rtoLabel: '30–60 мин',
        infraMult: 1.38,
        egressMult: 1.0,
        writePenalty: '+0 мс',
        note: 'База данных уже реплицируется, но в момент аварии есть риск не получить мгновенно сотни инстансов в соседнем регионе без резерва квот.'
      },
      warm: {
        name: 'Warm Standby',
        rpo: '5–30 с',
        rtoHours: 0.15,
        rtoLabel: '5–15 мин',
        infraMult: 1.72,
        egressMult: 1.1,
        writePenalty: '+0 мс',
        note: 'Оптимальный баланс для большинства SaaS и e-commerce: стек жив и прогрет, нужно только масштабировать compute и переключить трафик.'
      },
      active: {
        name: 'Active-Active (Regional Cells)',
        rpo: '1–5 с',
        rtoHours: 0.03,
        rtoLabel: '1–2 мин',
        infraMult: 2.35,
        egressMult: 1.3,
        writePenalty: '+0 мс (локально)',
        note: 'Лучший выбор для глобальных высоконагруженных продуктов: локальная запись, постоянная проверка обоих регионов боевым трафиком.'
      },
      global: {
        name: 'Global Consensus (Spanner / CockroachDB)',
        rpo: '0 с (Zero Loss)',
        rtoHours: 0.015,
        rtoLabel: '< 1 мин',
        infraMult: 2.9,
        egressMult: 2.2,
        writePenalty: '+60–180 мс (кворум)',
        note: 'Оправдан для финансовых леджеров, биллинга и глобальных метаданных маршрутизации, где потеря даже 1 секунды записей недопустима.'
      }
    };

    let currentTier = 'warm';
    const els = {
      infra: rootEl.querySelector('#drInfra'),
      downtime: rootEl.querySelector('#drDowntime'),
      replTb: rootEl.querySelector('#drReplTb'),
      prob: rootEl.querySelector('#drOutageProb'),
      infraVal: rootEl.querySelector('#drInfraVal'),
      downtimeVal: rootEl.querySelector('#drDowntimeVal'),
      replTbVal: rootEl.querySelector('#drReplTbVal'),
      probVal: rootEl.querySelector('#drOutageProbVal'),
      metrics: rootEl.querySelector('#drMetrics'),
      verdict: rootEl.querySelector('#drVerdict')
    };

    function recalcDr() {
      if (!els.infra) return;
      const t = tiers[currentTier];
      const baseInfraK = Number(els.infra.value); // $K / month
      const downtimeLossK = Number(els.downtime.value); // $K / hour
      const replTb = Number(els.replTb.value);
      const outageProb = Number(els.prob.value) / 100;

      els.infraVal.textContent = `$${baseInfraK}K / мес`;
      els.downtimeVal.textContent = `$${downtimeLossK}K / час`;
      els.replTbVal.textContent = `${replTb} ТБ / мес`;
      els.probVal.textContent = `${Math.round(outageProb * 100)}% / год`;

      const baseInfraAnnual = baseInfraK * 1000 * 12;
      const drInfraAnnual = baseInfraAnnual * (t.infraMult - 1);
      // Cross-region egress ~$20 per TB ($0.02/GB)
      const egressAnnual = replTb * 20 * t.egressMult * 12;
      const extraDrAnnual = drInfraAnnual + egressAnnual;
      // Expected annual downtime loss = outageProb * rtoHours * downtimeLossPerHour
      const expectedLossAnnual = outageProb * t.rtoHours * downtimeLossK * 1000;
      const totalRiskPlusDr = extraDrAnnual + expectedLossAnnual;

      // Find economically optimal tier for current sliders
      let bestKey = 'backup';
      let bestTotal = Infinity;
      Object.entries(tiers).forEach(([key, cfg]) => {
        const extra = baseInfraAnnual * (cfg.infraMult - 1) + replTb * 20 * cfg.egressMult * 12;
        const loss = outageProb * cfg.rtoHours * downtimeLossK * 1000;
        if (extra + loss < bestTotal) {
          bestTotal = extra + loss;
          bestKey = key;
        }
      });

      const fmtMoney = (v) =>
        v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`;

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Целевые RPO / RTO</div>
          <div class="metric-value" style="font-size:16px;">${t.rpo} · ${t.rtoLabel}</div>
          <div class="metric-hint">влияние на запись: ${t.writePenalty}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Доплата за DR в год</div>
          <div class="metric-value">${fmtMoney(extraDrAnnual)}</div>
          <div class="metric-hint">инфра ${fmtMoney(drInfraAnnual)} + сеть ${fmtMoney(egressAnnual)}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Ожидаемый ущерб простоя/год</div>
          <div class="metric-value" style="color:${expectedLossAnnual > extraDrAnnual ? 'var(--rose)' : 'var(--emerald)'};">${fmtMoney(expectedLossAnnual)}</div>
          <div class="metric-hint">при ${Math.round(outageProb * 100)}% риске 1 сбоя/год</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Суммарная цена (DR + риск)</div>
          <div class="metric-value">${fmtMoney(totalRiskPlusDr)}/год</div>
          <div class="metric-hint">оптимум по деньгам: ${tiers[bestKey].name}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Множитель инфраструктуры</div>
          <div class="metric-value">×${t.infraMult.toFixed(2)}</div>
          <div class="metric-hint">к базовой стоимости 1 региона</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Убыток за 1 полную аварию</div>
          <div class="metric-value">${fmtMoney(t.rtoHours * downtimeLossK * 1000)}</div>
          <div class="metric-hint">за время RTO (${t.rtoLabel})</div>
        </div>
      `;

      els.verdict.innerHTML = `<strong>Анализ стратегии (${t.name}):</strong> ${t.note} По чистой экономике для ваших цифр минимальную сумму «DR + риск простоя» даёт <strong>${tiers[bestKey].name}</strong> (${fmtMoney(bestTotal)}/год), но регуляторные требования по RPO=0 могут перевесить экономику.`;
    }

    rootEl.querySelectorAll('#drTierTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentTier = btn.dataset.tier;
        rootEl.querySelectorAll('#drTierTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        recalcDr();
      });
    });

    ['infra', 'downtime', 'replTb', 'prob'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcDr);
    });
    recalcDr();

    /* 2. Interactive Multi-Region Topology Inspector */
    const drNodes = {
      evacuator: {
        title: 'Region Evacuator (Независимый Control Plane)',
        latency: 'Переключение веса: 15–60 с',
        role: 'Запускается вне регионов Data Plane (или в 3-м регионе) и управляет весами маршрутизации Anycast/GeoDNS, снятием региона с трафика и fencing БД.',
        failure: 'Если инструмент эвакуации развёрнут в том же регионе A, который упал, дежурные не смогут им воспользоваться.',
        mitigation: 'Статическая независимость: отдельные учётные записи, локальные CLI/runbooks и ежеквартальная проверка кнопки эвакуации на Game Days.'
      },
      globaledge: {
        title: 'Global Edge (Anycast BGP + GeoDNS)',
        latency: 'Переключение BGP: < 10 с · DNS: минуты',
        role: 'Принимает TLS-соединение в ближайшей точке присутствия и проксирует трафик в домашний или резервный регион пользователя.',
        failure: 'Ставка только на GeoDNS оставляет «хвост» пользователей, застрявших в мёртвом регионе из-за игнорирования низкого TTL провайдерами.',
        mitigation: 'Anycast L7 Edge, который мгновенно перенаправляет уже пришедшие запросы на здоровый origin-регион без изменения DNS у клиента.'
      },
      globalmeta: {
        title: 'Global Routing Metadata (Spanner / CockroachDB)',
        latency: 'Чтение из локального кэша: < 1 мс · Запись: 80–150 мс',
        role: 'Хранит крошечный, редко меняемый глобальный слой: <code>tenant_id → home_region</code>, уникальность email/доменов и активные эпохи fencing.',
        failure: 'Попытка сложить в глобальный синхронный кластер весь горячий OLTP-трафик приложения убивает p99 и раздувает счёт.',
        mitigation: 'Глобальный кворум только для редких метаданных (< 0.1% трафика) с агрессивным локальным кэшированием в регионах.'
      },
      regionA: {
        title: 'Регион A (Home для европейских пользователей)',
        latency: 'Локальный p99 записи: 10–20 мс',
        role: 'Полностью автономный стек с локальными образами контейнеров, KMS-ключами, Auth и Primary DB для своего среза клиентов.',
        failure: 'Если при деградации одного AZ внутри региона A трафик не выводится вовремя, регион входит в серую деградацию.',
        mitigation: 'Автономность от других регионов + двухуровневая защита: сначала Zonal Shift внутри региона (вывод больной AZ), при отказе региона — полная эвакуация.'
      },
      regionB: {
        title: 'Регион B (Парный Active-Active регион)',
        latency: 'При эвакуации A: прогрев кэша 2–5 мин',
        role: 'Обслуживает своих локальных клиентов и держит непрерывную реплику данных региона A, готовую принять трафик при эвакуации.',
        failure: 'Холодный кэш клиентов региона A и удвоенный трафик способны уронить регион B сразу после переключения.',
        mitigation: 'Запас ёмкости (N+1 по регионам), автоматический Load Shedding Tier-2/3 в первые минуты эвакуации и fencing старого мастера перед промоутом.'
      }
    };

    const drInspector = rootEl.querySelector('#drInspector');
    const drSvgNodes = rootEl.querySelectorAll('#drDiagramWidget .svg-node');

    function renderDrInspector(key) {
      const info = drNodes[key];
      if (!info || !drInspector) return;
      drSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      drInspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${info.title}</div>
          <span class="badge badge-accent">${info.latency}</span>
        </div>
        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Сценарий отказа</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Защита уровня Staff</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    drSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderDrInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderDrInspector(node.dataset.node);
        }
      });
    });
    renderDrInspector('globaledge');

    /* 3. Tabs */
    const tabsWidget = rootEl.querySelector('#drLevelsWidget');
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
    rootEl.querySelectorAll('#drTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Чем RPO отличается от RTO?',
        options: [
          'RPO — время поднятия серверов, RTO — число реплик БД',
          'Это одно и то же в разных облачных провайдерах',
          'RPO задаёт максимально допустимую потерю данных по времени (как давно сделан последний сохранённый снимок/реплика), а RTO — максимально допустимое время простоя до восстановления работы сервиса',
          'RPO относится только к сетевым балансировщикам'
        ],
        answer: 2,
        explanation: 'RPO про сохранность данных (сколько минут записей можно потерять), RTO про скорость восстановления доступности сервиса.'
      },
      {
        q: '2. Почему синхронная репликация с RPO = 0 между дата-центрами в США (Вирджиния) и Европе (Франкфурт) не подходит для высокочастотных записей с SLO p99 < 40 мс?',
        options: [
          'Физический RTT скорости света между Вирджинией и Франкфуртом составляет ~85–100 мс — один синхронный раундтрип уже нарушает бюджет 40 мс',
          'Трансатлантические кабели не поддерживают TCP',
          'PostgreSQL не умеет реплицировать через океан',
          'Затраты на шифрование TLS удваивают размер пакета'
        ],
        answer: 0,
        explanation: 'Скорость света в оптоволокне обойти нельзя. Поэтому для локальной низкой задержки используют региональную привязку (Home Region) или близкие пары регионов (RTT 15–25 мс).'
      },
      {
        q: '3. Почему для RTO < 1 минуты нельзя полагаться исключительно на переключение записей GeoDNS даже с TTL = 30 секунд?',
        options: [
          'DNS не поддерживает более двух IP-адресов',
          'GeoDNS работает только для HTTP/1.1',
          'TTL = 30 секунд запрещён стандартом RFC',
          'Часть провайдерских резолверов, ОС и корпоративных кэшей игнорирует короткий TTL и продолжает слать 15–25% трафика в мёртвый регион ещё 15–60 минут'
        ],
        answer: 3,
        explanation: 'Мгновенную эвакуацию трафика даёт Anycast BGP / L7 Edge перед регионами: IP-адрес у клиента не меняется, а переключение на здоровый origin происходит на Edge за секунды.'
      },
      {
        q: '4. Два региона Active-Active работают на 70% загрузки каждый. Первый регион падает, трафик эвакуируется во второй. Что произойдёт, если заранее не заложен запас и Load Shedding?',
        options: [
          'Второй регион автоматически ускорится в 2 раза',
          'Второй регион получит 140% трафика плюс холодный кэш первого региона и упадёт следом в течение пары минут (каскадная гибель обоих регионов)',
          'Трафик первого региона временно сохранится в DNS',
          'Ничего страшного — p99 вырастет на 10%'
        ],
        answer: 1,
        explanation: 'Active-Active из 2 регионов требует либо 50% запаса мощности в каждом (дорого), либо 3+ регионов, либо чёткого плана приоритетного Load Shedding на время автоскейлинга и прогрева кэша.'
      },
      {
        q: '5. Какую главную проблему выявляет первый реальный Game Day по отключению региона в большинстве компаний?',
        options: [
          'Нехватку места на жёстких дисках ноутбуков разработчиков',
          'Несовместимость часовых поясов серверов',
          'Скрытые жёсткие зависимости от «главного» региона (реестр контейнеров, KMS, CI/CD, DNS Control Plane, Auth), которые не дают второму региону автономно масштабироваться и принимать трафик',
          'Ошибка в выборе цвета кнопок интерфейса'
        ],
        answer: 2,
        explanation: 'Пока регион не выключали по-настоящему, команды почти всегда недооценивают скрытые Control Plane зависимости от первичного региона.'
      },
      {
        q: '6. Что обязательно сделать перед промоутом асинхронной реплики в регионе B в статус нового мастера при потере связи с регионом A?',
        options: [
          'Обеспечить fencing старого мастера (отрезать запись в регионе A на уровне маршрутизатора/lease), чтобы исключить одновременную запись в оба региона (split-brain) при сетевом разделении',
          'Просто выполнить PROMOTE в регионе B как можно быстрее',
          'Очистить все таблицы в регионе B',
          'Увеличить DNS TTL до 24 часов'
        ],
        answer: 0,
        explanation: 'Без надёжного fencing сетевой сбой между регионами легко превращается в split-brain, на ручную склейку которого уходят дни.'
      }
    ];

    const quizContainer = rootEl.querySelector('#drQuizContainer');
    const quizResetBtn = rootEl.querySelector('#drQuizResetBtn');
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
