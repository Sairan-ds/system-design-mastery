window.SD_LESSONS['46-rfc-and-staff-review'] = {
  lead: 'Сильный RFC (Design Doc) пишется не ради бюрократии и не после того, как код уже готов: его цель — найти дорогие архитектурные промахи на бумаге за три часа вместо трёх месяцев переписывания в продакшене.',
  html: `
    <section class="lesson-section">
      <h2 id="why-rfc">Зачем нужен Design Doc до написания кода</h2>
      <p>На интервью по System Design вы защищаете схему у доски 45 минут. В работе Staff-инженера та же дисциплина принимает форму <strong>RFC / Design Doc</strong> на 3–8 страниц. Документ решает сразу четыре задачи:</p>
      <ul>
        <li><strong>Дешёвая проверка гипотез:</strong> перечеркнуть абзац в документе стоит 5 минут; откатить неверный ключ шардирования на 4 ТБ данных в бою — недели работы и риск простоя.</li>
        <li><strong>Выравнивание смежных команд:</strong> безопасность, SRE, аналитика и соседние сервисы заранее видят новые контракты, рост нагрузки и изменения квот.</li>
        <li><strong>Честное сравнение альтернатив:</strong> пока идея живёт только в голове, выбранное решение кажется очевидным. Когда приходится письменно заполнить таблицу компромиссов, слабые места вылезают сами.</li>
        <li><strong>Институциональная память:</strong> через полтора года новый инженер поймёт, <em>почему</em> выбрали PostgreSQL с Outbox, а не Kafka напрямую, и какие ограничения тогда действовали.</li>
      </ul>

      <div class="callout callout-note">
        <div class="callout-title">Когда RFC НЕ нужен</div>
        <p>Если изменение легко обратимо (one-way vs two-way door по классификации Джеффа Безоса), локально внутри одного сервиса и занимает меньше недели работы — пишите короткий ADR на полстраницы или сразу открывайте PR. RFC нужен для <strong>труднообратимых решений</strong>: схемы данных, публичные API, новые хранилища, межкомандные границы, изменения модели безопасности и критический путь Tier-0.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="rfc-structure">Структура сильного RFC и интерактивный тренажёр ревью</h2>
      <p>Главный признак слабого Design Doc — 6 страниц описания классов и JSON-полей при полном отсутствии цифр нагрузки, списка <strong>Non-Goals</strong> (чего мы сознательно не делаем), честных альтернатив и плана отката. Ниже — интерактивный чек-лист Staff-ревьюера: переключайте готовые профили документов или отмечайте пункты своего текущего RFC, чтобы увидеть слабые места и вердикт ревью.</p>

      <div class="widget-card" id="rfcChecklistWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный чек-лист и симулятор Staff-ревью RFC</div>
            <div class="widget-subtitle">Выберите профиль документа или отметьте пункты вручную — система оценит готовность к согласованию</div>
          </div>
          <span class="badge badge-accent" id="rfcScoreBadge">Оценка...</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="rfcPresets">
            <button type="button" class="preset-btn" data-preset="draft">Черновик Middle (много кода, нет рисков)</button>
            <button type="button" class="preset-btn" data-preset="senior">Плотный Senior RFC (забыли откат и цену)</button>
            <button type="button" class="preset-btn" data-preset="staff">Эталонный Staff RFC (готов к Approve)</button>
            <button type="button" class="preset-btn" data-preset="clear">Сбросить всё</button>
          </div>

          <div id="rfcChecklistBody"></div>
          <div class="calc-metrics" id="rfcMetrics" style="margin-top:16px;"></div>
          <div class="calc-verdict" id="rfcVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="honest-alternatives">Как сравнивать альтернативы честно, без подгонки</h2>
      <p>Самая частая манипуляция в RFC — «соломенное чучело» (strawman alternative): автор заранее влюбился в технологию X (например, новую распределённую БД или микросервис на Go) и рядом описывает два заведомо нелепых варианта («оставить как есть и упасть» или «переписать всё с нуля за 2 года»). Опытный Staff-ревьюер мгновенно видит такую подгонку и возвращает документ на доработку.</p>
      <p>Честный раздел <strong>Alternatives Considered</strong> обязан включать минимум два жизнеспособных варианта (один из которых — «улучшить текущую систему без новой технологии») и отвечать на три вопроса по каждому:</p>
      <ol>
        <li><strong>При каких условиях мы бы выбрали именно этот вариант?</strong> (Если вы не можете честно назвать сценарий, где альтернатива выигрывает, вы её не поняли.)</li>
        <li><strong>Какая цена миграции и эксплуатации в человеко-месяцах и долларах/мес?</strong></li>
        <li><strong>Какие конкретные риски мы принимаем, выбирая наш основной вариант?</strong> (Например: «Выбирая шардированный PostgreSQL вместо CockroachDB, мы экономим на лицензии и сохраняем экспертизу команды, но платим отказом от кросс-шардовых транзакций и ручным планированием решардинга через 18 месяцев».)</li>
      </ol>
    </section>

    <section class="lesson-section">
      <h2 id="zero-downtime">План миграции данных без простоя: Expand-Contract и Dual-Write</h2>
      <p>На интервью схему часто рисуют в вакууме, как будто завтра запускается новый стартап. В реальной работе 90% крупных RFC — это замена работающего двигателя на летящем самолёте с терабайтами данных и 10 000 RPS. «Остановим сайт в воскресенье на 6 часов» для Tier-0 сервиса почти никогда не вариант.</p>
      <p>Стандарт индустрии — паттерн <strong>Expand-Contract (Parallel Change)</strong> в пять контролируемых фаз, где на каждом шаге до точки невозврата есть мгновенный откат. Кликните по любой фазе ниже, чтобы увидеть инварианты проверки и риски.</p>

      <div class="widget-card" id="migTimelineWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">5 фаз Zero-Downtime миграции (Expand → Dual-Write → Backfill → Cutover → Contract)</div>
            <div class="widget-subtitle">Кликните по номеру этапа, чтобы увидеть проверки целостности и стратегию отката</div>
          </div>
          <span class="badge badge-emerald">Безопасный переезд БД</span>
        </div>
        <div class="widget-body">
          <div class="timeline-track" id="migTrack" style="grid-template-columns: repeat(5, minmax(0, 1fr));"></div>
          <div class="timeline-detail" id="migDetail"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="conducting-review">Как проводить архитектурное ревью, не превращаясь в блокера</h2>
      <p>Переход на уровень Staff меняет роль: вы перестаёте быть главным «самым умным кодером» и становитесь человеком, который поднимает качество решений десятков инженеров. Плохой ревьюер затягивает согласование на три недели спорами о вкусовщине и ломает мотивацию авторов. Сильный Staff-ревьюер работает по четырём правилам:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Правило ревью</th>
              <th>Как делает блокер</th>
              <th>Как делает Staff / Principal</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Разделение веса замечаний</strong></td>
              <td>Оставляет 45 комментариев вперемешку: от «неверного ключа шардирования» до «мне не нравится название поля».</td>
              <td>Явно маркирует: <code>[Blocker]</code> (риск потери данных, безопасности, необратимая ловушка), <code>[Suggestion]</code> (можно улучшить), <code>[Nit]</code> (на усмотрение автора).</td>
            </tr>
            <tr>
              <td><strong>Вопросы вместо директив</strong></td>
              <td>«Переделай всё на Kafka и ClickHouse, так правильнее».</td>
              <td>«При 12k write TPS на пике как поведёт себя этот индекс и сколько займёт восстановление после сбоя? Какие варианты рассматривали?»</td>
            </tr>
            <tr>
              <td><strong>Правило «Disagree and Commit»</strong></td>
              <td>Блокирует документ, пока автор не примет точную схему ревьюера.</td>
              <td>Если решение автора укладывается в ограничения, обратимо и автор отвечает за его эксплуатацию — одобряет, даже если сам сделал бы чуть иначе.</td>
            </tr>
            <tr>
              <td><strong>Скорость обратной связи</strong></td>
              <td>Молчит 10 дней, потом выкатывает 30 замечаний в пятницу вечером перед релизом.</td>
              <td>Даёт раннюю обратную связь на этапе 1-страничного черновика (до детальной проработки) и держит SLA на ревью 24–48 часов.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="rfcLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение подходов к RFC: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: перенос таблицы orders (4 ТБ, 8 000 write TPS, SLA 99.99%) из монолитной PostgreSQL в шардированное хранилище</div>
          </div>
          <span class="badge badge-violet">Кейс: Миграция Tier-0 БД</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>RFC:</strong> описывает, какую новую БД выбрать и как переписать ORM-модели. В разделе миграции одна строка: «сделаем pg_dump в ночное окно и переключим строку подключения».</p>
            <p><strong>Проблема:</strong> выгрузка и заливка 4 ТБ займут 6–12 часов простоя — прямое нарушение SLA 99.99% (бюджет простоя 52 минуты в год). Нет плана отката при баге в новом коде.</p>
            <div class="level-verdict"><strong>Вердикт ревью:</strong> блокировать до переработки стратегии миграции и проверки обратимости.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>RFC:</strong> фиксирует цифры (4 ТБ, 8K TPS, рост ×2 за год), выбирает ключ шардирования <code>customer_id</code>, описывает Expand-Contract: двойная запись, фоновый бэкфилл, переключение чтения и удаление старой таблицы.</p>
            <p><strong>Сильные стороны:</strong> миграция без простоя, адекватный выбор ключа, понятная техническая схема.</p>
            <div class="level-verdict"><strong>Вердикт ревью:</strong> сильный Senior-документ. Не хватает оценки альтернативы «сначала вертикальное партиционирование и архивирование старых заказов старше 1 года», автоматического сверщика расхождений (reconciliation) и плана отката <em>после</em> переключения записи.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Сначала проверяет, нужна ли миграция прямо сейчас.</strong> В альтернативах честно считает: 75% из 4 ТБ — заказы старше 18 месяцев. Архивация холодных заказов в партиции/S3 + PgBouncer дадут 18 месяцев запаса за 2 недели работы. Доказывает цифрами, что упираемся именно в 8K write TPS (а не в диск), поэтому шардирование всё же неизбежно в горизонте года.</p>
            <p><strong>2. Закрывает риски Dual-Write и обратного отката.</strong> Вместо неатомарного dual-write из приложения использует CDC (Debezium по WAL старой БД) + идемпотентный бэкфилл с rate limit (чтобы не положить прод-IOPS), затем теневое чтение (shadow reads) с непрерывным diff-сверщиком (цель: 0.000% расхождений 7 дней подряд). Перед переключением записи включает <strong>reverse CDC</strong> из новой БД в старую, чтобы сохранить мгновенный откат на 48 часов после cutover.</p>
            <p><strong>3. Фиксирует границы, деньги и владельцев.</strong> Чёткие Non-Goals (аналитические джойны переезжают в ClickHouse отдельным проектом), оценка затрат ($+14K/мес), дашборд burn-rate SLO, runbook для дежурных и поэтапный выкат по 1% → 10% → 100% тенантов.</p>
            <div class="level-verdict"><strong>Вердикт ревью:</strong> эталонный Staff RFC. Снимает риски простоя, доказывает необходимость проекта и даёт безопасный обратный билет.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 антипаттернов RFC и архитектурных ревью</h2>
      <div class="accordion-list" id="rfcTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>RFC пишется постфактум для оправдания уже написанного кода</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> команда 6 недель писала код, а за 3 дня до релиза принесла RFC «на формальный апрув». В документе критическая проблема масштабирования, но переделывать уже поздно — конфликт и техдолг на годы.</p>
            <p><strong>Защита:</strong> вводите лёгкий 1-страничный <em>Problem &amp; Approach</em> до старта разработки; короткий прототип (spike) для проверки рискованного узла допустим, но боевой код — только после согласования ключевых компромиссов.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Отсутствие раздела Non-Goals (границ задачи)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> на обсуждении документа каждая смежная команда просит «раз уж вы там рядом, добавьте ещё мультирегиональность, новый биллинг и реалтайм-аналитику». Проект раздувается с 2 месяцев до бесконечности.</p>
            <p><strong>Защита:</strong> выносите список <strong>Non-Goals</strong> прямо на первую страницу рядом с Goals — это лучший инструмент защиты сроков и фокуса.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Нет обратного билета после Cutover (No Reverse Sync)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> запись переключили на новую БД. Через 4 часа под вечерним пиком в новой БД проявился редкий баг блокировок. Откатиться обратно нельзя — в новую базу уже записано 2 миллиона новых заказов, которых нет в старой.</p>
            <p><strong>Защита:</strong> на время окна стабилизации (24–72 часа после переключения записи) держите включённой обратную асинхронную репликацию (reverse CDC) в старую БД, чтобы откат оставался безопасным.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Невидимый бэкфилл, который кладёт рабочую базу</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> скрипт миграции исторических данных запускает <code>SELECT *</code> без пауз, вымывает весь кэш буферов PostgreSQL, забивает диск IOPS и роняет боевые платежи.</p>
            <p><strong>Защита:</strong> читать бэкфилл с выделенной read-реплики (или снапшота) маленькими батчами по курсору первичного ключа с динамическим троттлингом по лагу репликации и загрузке CPU.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>«Ничей» сервис после запуска (нет Operational Ownership)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> в RFC добавили новый кластер Kafka, Elasticsearch и три воркера, но не указали, какая команда пойдёт на дежурство в 3 ночи, какие алерты настроены и сколько стоит железо.</p>
            <p><strong>Защита:</strong> любой RFC обязан содержать секцию <strong>Operations, Cost &amp; Ownership</strong>: кто дежурит, целевые SLI/SLO, оценка $/мес и базовые runbooks на 3 главных сценария отказа.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Архитектурный комитет как узкое горлышко (Architecture Ivory Tower)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> каждую мелкую правку API отправляют в очередь архитектурного совета с ожиданием 3 недели. Команды начинают маскировать крупные изменения под «мелкие рефакторинги», чтобы обойти процесс.</p>
            <p><strong>Защита:</strong> асинхронный процесс с чётким критерием входа (только необратимые/межкомандные решения), 48-часовой SLA на комментарии и культура помощи, а не «экзамена».</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по RFC и Staff-ревью</h2>
      <div class="widget-card" id="rfcQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: RFC &amp; Principal Engineering</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="rfcQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="rfcQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Финальная практика курса и первоисточники</h2>
      <p>Вы дошли до финального урока программы. Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и соберите одностраничный каркас RFC (One-Pager) для самой болезненной технической проблемы вашей текущей команды:</p>
      <ol>
        <li><strong>Context, Goals &amp; Non-Goals:</strong> какую бизнес-боль решаем, какие цифры (QPS, p99, объём данных, SLA) фиксируем и что сознательно оставляем за скобками?</li>
        <li><strong>2 честные альтернативы:</strong> вариант «улучшить текущее» vs «новая архитектура» — при каких условиях вы бы выбрали каждый?</li>
        <li><strong>Failure Modes &amp; Rollback:</strong> что сломается первым, какой радиус поражения и как мы откатимся через 4 часа после переключения без потери данных?</li>
        <li><strong>Migration &amp; Ownership:</strong> распишите шаги Expand-Contract, метрики проверки (shadow diff / SLI) и кто будет дежурить за новой системой.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и написать свой RFC</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Will Larson — «Staff Engineer: Leadership beyond the management track»</strong> — роль Staff-инженера, принятие технических решений и влияние без формальной власти.</li>
        <li><strong>Google Engineering Practices — Design Docs at Google (Malte Ubl)</strong> — структура, объём, жизненный цикл и культура обсуждения Design Docs.</li>
        <li><strong>Martin Fowler — «Parallel Change (Expand and Contract)»</strong> — классическое описание безопасной эволюции схем данных и API без простоя.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Interactive Staff RFC Checklist & Grader */
    const rfcItems = [
      { id: 'context', group: 'Контекст и границы', critical: true, label: 'Сформулирована конкретная проблема, бизнес-метрики и явный список Non-Goals' },
      { id: 'numbers', group: 'Контекст и границы', critical: true, label: 'Зафиксированы количественные ограничения: средний/пиковый QPS, объём на 3 года, SLO p99 и доступность' },
      { id: 'alts', group: 'Выбор решения', critical: true, label: 'Разобрано ≥ 2 честных альтернативы (включая «улучшить текущее») с реальными компромиссами, без соломенных чучел' },
      { id: 'contracts', group: 'Выбор решения', critical: false, label: 'Описаны контракты API/событий, идемпотентность, схема данных и ключи партиционирования' },
      { id: 'failures', group: 'Надёжность и безопасность', critical: true, label: 'Пройдены сценарии отказов (таймауты, горячие ключи, отказ кэша/зависимости, радиус поражения)' },
      { id: 'security', group: 'Надёжность и безопасность', critical: false, label: 'Проверены права доступа (AuthZ/ACL), приватность PII, лимиты и защита от злоупотреблений' },
      { id: 'migration', group: 'Миграция и откат', critical: true, label: 'Есть пошаговый план миграции без простоя (Expand-Contract, сверка данных) и безопасный план отката после cutover' },
      { id: 'ops', group: 'Эксплуатация и цена', critical: true, label: 'Указаны оценка стоимости ($/мес), дашборды SLI/SLO, алерты и команда-владелец на дежурстве' }
    ];

    const rfcPresets = {
      draft: ['contracts'],
      senior: ['context', 'numbers', 'alts', 'contracts', 'failures', 'security'],
      staff: rfcItems.map((i) => i.id),
      clear: []
    };

    const checked = new Set(rfcPresets.senior);
    const bodyEl = rootEl.querySelector('#rfcChecklistBody');
    const badgeEl = rootEl.querySelector('#rfcScoreBadge');
    const metricsEl = rootEl.querySelector('#rfcMetrics');
    const verdictEl = rootEl.querySelector('#rfcVerdict');

    function renderChecklist() {
      if (!bodyEl) return;
      bodyEl.innerHTML = rfcItems
        .map((item) => {
          const isOn = checked.has(item.id);
          return `
            <label style="display:flex; align-items:flex-start; gap:10px; padding:10px 12px; margin-bottom:8px; border-radius:8px; border:1px solid ${
              isOn ? 'var(--emerald-border)' : 'var(--border)'
            }; background:${isOn ? 'var(--emerald-soft)' : 'var(--bg)'}; cursor:pointer; font-size:14px;">
              <input type="checkbox" data-rfc-id="${item.id}" ${isOn ? 'checked' : ''} style="margin-top:3px; accent-color:var(--accent); cursor:pointer;" />
              <span style="flex:1;">
                <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted); margin-right:6px;">[${item.group}]</span>
                ${item.critical ? '<span class="badge badge-rose" style="font-size:10px; padding:1px 6px; margin-right:6px;">Blocker</span>' : ''}
                <span style="color:var(--text);">${item.label}</span>
              </span>
            </label>
          `;
        })
        .join('');

      bodyEl.querySelectorAll('input[data-rfc-id]').forEach((inp) => {
        inp.addEventListener('change', () => {
          const id = inp.dataset.rfcId;
          if (inp.checked) checked.add(id);
          else checked.delete(id);
          renderChecklist();
        });
      });

      const total = rfcItems.length;
      const doneCount = checked.size;
      const pct = Math.round((doneCount / total) * 100);
      const missingBlockers = rfcItems.filter((i) => i.critical && !checked.has(i.id));

      let statusLabel = 'Требует доработки (Request Changes)';
      let badgeCls = 'badge-rose';
      if (missingBlockers.length === 0 && pct >= 85) {
        statusLabel = 'Готов к Approve (Staff Bar)';
        badgeCls = 'badge-emerald';
      } else if (missingBlockers.length <= 2 && pct >= 60) {
        statusLabel = 'Условный Approve после правок';
        badgeCls = 'badge-amber';
      }

      badgeEl.textContent = `${pct}% · ${missingBlockers.length === 0 ? 'Без блокеров' : `Блокеров: ${missingBlockers.length}`}`;
      badgeEl.className = `badge ${badgeCls}`;

      metricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Полнота RFC</div>
          <div class="metric-value">${doneCount} / ${total}</div>
          <div class="metric-hint">${pct}% пунктов закрыто</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Открытые [Blocker] пробелы</div>
          <div class="metric-value" style="color:${missingBlockers.length ? 'var(--rose)' : 'var(--emerald)'};">${missingBlockers.length}</div>
          <div class="metric-hint">${missingBlockers.length ? 'блокируют согласование' : 'все критичные разделы на месте'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Вердикт Staff-ревьюера</div>
          <div class="metric-value" style="font-size:14px; line-height:1.3;">${statusLabel}</div>
          <div class="metric-hint">по критерию обратимости и рисков</div>
        </div>
      `;

      if (missingBlockers.length === 0 && doneCount === total) {
        verdictEl.innerHTML = `<strong>Комментарий ревьюера:</strong> Документ закрывает ограничения, честные альтернативы, отказы, безопасную миграцию и эксплуатацию. Можно переходить к реализации и фиксировать ADR.`;
      } else if (missingBlockers.length === 0) {
        verdictEl.innerHTML = `<strong>Комментарий ревьюера:</strong> Все критические риски закрыты — можно одобрять (<code>Approve</code>) с парой неблокирующих <code>[Suggestion]</code> по оставшимся пунктам.`;
      } else {
        const list = missingBlockers.map((b) => `«${b.group}»`).join(', ');
        verdictEl.innerHTML = `<strong>Комментарий ревьюера ([Blocker]):</strong> Пока нельзя переходить к коду. Закройте критические пробелы в блоках: ${list}. Назначьте короткую 20-минутную сверку после обновления черновика.`;
      }
    }

    rootEl.querySelectorAll('#rfcPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const list = rfcPresets[btn.dataset.preset] || [];
        checked.clear();
        list.forEach((id) => checked.add(id));
        renderChecklist();
      });
    });
    renderChecklist();

    /* 2. Interactive Expand-Contract 5-Phase Migration Timeline */
    const migPhases = [
      {
        letter: '1',
        time: 'Expand',
        name: 'Фаза 1. Expand — Расширение схемы и новой БД',
        goal: 'Разворачиваем новое хранилище/таблицы или добавляем новые колонки рядом со старыми. Старый код ничего не знает о новом слое и работает без изменений.',
        good: 'Любое DDL-изменение выполняется онлайн без блокировки таблицы (<code>ADD COLUMN NULL</code>, <code>CREATE INDEX CONCURRENTLY</code>). Откат — 0 усилий, трафик не затронут.',
        bad: 'Добавление <code>NOT NULL DEFAULT</code> со сканом таблицы в старых версиях БД или переименование колонки in-place, что сразу ломает работающие старые поды при rolling-деплое.'
      },
      {
        letter: '2',
        time: 'Dual-Write',
        name: 'Фаза 2. Dual-Write / CDC — Наполнение свежих изменений',
        goal: 'Все новые записи начинают попадать и в старое, и в новое хранилище. Предпочтительный способ — CDC (Debezium из WAL старой БД) вместо неатомарной двойной записи из приложения.',
        good: 'Старая БД остаётся единственным источником правды (Source of Truth); ошибки записи в новую БД логируются и ретраятся через очередь, не ломая пользовательский запрос.',
        bad: 'Синхронная запись <code>oldDB.Save(); newDB.Save()</code> в одном обработчике: сбой новой БД роняет прод, а падение процесса между вызовами создаёт тихое расхождение данных.'
      },
      {
        letter: '3',
        time: 'Backfill',
        name: 'Фаза 3. Backfill &amp; Verify — Перенос истории и сверка',
        goal: 'Фоновый воркер идемпотентно переносит исторические строки с read-реплики батчами (по 500–2000 строк) с троттлингом. Затем запускается автоматический сверщик (reconciliation) и теневое чтение (shadow reads).',
        good: 'Непрерывный diff-чек сравнивает 100% ключевых полей между старой и новой БД (и проверяет задержку p99 на теневых чтениях). Переход к фазе 4 только после 0.000% расхождений.',
        bad: 'Запуск <code>INSERT INTO ... SELECT *</code> без пауз (убивает IOPS прода) и перезапись свежих обновлений старыми версиями из бэкфилла из-за отсутствия проверки <code>updated_at / version</code>.'
      },
      {
        letter: '4',
        time: 'Cutover',
        name: 'Фаза 4. Read → Write Cutover + Reverse Sync',
        goal: 'Сначала канареечно (1% → 10% → 100%) переключаем чтение на новую БД, проверяем p99 и ошибки. Затем переключаем запись (Source of Truth) и на 24–72 часа оставляем обратный CDC в старую БД.',
        good: 'Обратный CDC (reverse sync) даёт безопасный «обратный билет»: если под вечерним пиком в новой БД обнаружится баг, переключение флага назад не потеряет ни одной новой записи.',
        bad: 'Одновременное переключение чтения и записи «рубильником» на 100% в пятницу вечером без обратного синка — единственная дорога при баге ведёт к простою.'
      },
      {
        letter: '5',
        time: 'Contract',
        name: 'Фаза 5. Contract — Уборка старой схемы и долга',
        goal: 'Через 1–2 недели стабильной работы выключаем обратный синк, удаляем старые ветки кода, фича-флаги миграции, делаем финальный архивный снимок и удаляем старую таблицу/кластер.',
        good: 'Фаза Contract заранее запланирована в календаре спринта как обязательная задача с владельцем, чтобы в базе не оставались «кладбища» старых колонок на 3 года.',
        bad: 'Бросить миграцию на фазе 4 («и так работает»): компания год платит двойной счёт за два кластера БД, а новые разработчики путаются, где истина.'
      }
    ];

    const migTrack = rootEl.querySelector('#migTrack');
    const migDetail = rootEl.querySelector('#migDetail');

    function renderMigPhase(idx) {
      if (!migTrack || !migDetail) return;
      migTrack.innerHTML = migPhases
        .map(
          (s, i) => `
          <button type="button" class="timeline-step ${i === idx ? 'active' : ''}" data-phase="${i}">
            <span class="timeline-letter">${s.letter}</span>
            <span class="timeline-time">${s.time}</span>
          </button>
        `
        )
        .join('');

      const p = migPhases[idx];
      migDetail.innerHTML = `
        <div class="timeline-detail-head">
          <h4>${p.name}</h4>
          <span class="badge badge-emerald">Шаг ${p.letter} из 5</span>
        </div>
        <p style="margin: 0;">${p.goal}</p>
        <div class="timeline-grid">
          <div class="signal-box signal-box-good">
            <div class="signal-box-title">Как делают на уровне Staff</div>
            <div>${p.good}</div>
          </div>
          <div class="signal-box signal-box-bad">
            <div class="signal-box-title">Где ломаются миграции</div>
            <div>${p.bad}</div>
          </div>
        </div>
      `;

      migTrack.querySelectorAll('.timeline-step').forEach((btn) => {
        btn.addEventListener('click', () => renderMigPhase(Number(btn.dataset.phase)));
      });
    }
    renderMigPhase(0);

    /* 3. Tabs */
    const tabsWidget = rootEl.querySelector('#rfcLevelsWidget');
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
    rootEl.querySelectorAll('#rfcTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Для какой задачи написание полноценного 5-страничного RFC точно оправдано, а для какой будет лишней бюрократией?',
        options: [
          'RFC нужен для труднообратимых решений (схема БД, публичный контракт, межкомандная граница, Tier-0 надёжность); локальный обратимый рефакторинг внутри одного сервиса быстрее обсудить в PR или коротком ADR',
          'RFC обязателен для любого PR длиннее 200 строк',
          'RFC нужен только после релиза, чтобы заполнить вики',
          'RFC вообще не нужен, если команда работает по Scrum'
        ],
        answer: 0,
        explanation: 'Критерий — цена ошибки и обратимость (one-way vs two-way door). RFC экономит месяцы там, где разворот назад дорог.'
      },
      {
        q: '2. Зачем в самом начале Design Doc выносить раздел Non-Goals?',
        options: [
          'Чтобы увеличить объём документа до 5 страниц',
          'Чтобы перечислить технологии, которые автор не любит',
          'Чтобы снять ответственность за отказы в продакшене',
          'Чтобы явно зафиксировать границы проекта, предотвратить расползание требований (scope creep) во время ревью и показать, какие задачи осознанно отложены'
        ],
        answer: 3,
        explanation: 'Явные Non-Goals экономят часы споров на обсуждении и защищают команду от превращения 2-месячного проекта в годовой долгострой.'
      },
      {
        q: '3. Почему в фазе бэкфилла (Expand-Contract) при параллельной живой записи нельзя делать слепой INSERT / UPDATE без проверки версии или временной метки?',
        options: [
          'Потому что SQL не поддерживает UPDATE во время INSERT',
          'Это сломает B-Tree индекс',
          'Бэкфилл, читающий старый снимок данных, может перезаписать более свежее обновление, уже записанное через Dual-Write / CDC (проблема race condition устаревшей записью)',
          'Это запрещено стандартом GDPR'
        ],
        answer: 2,
        explanation: 'Идемпотентный бэкфилл обязан использовать условную запись (например, <code>ON CONFLICT DO UPDATE WHERE target.version &lt; excluded.version</code>), чтобы старые данные никогда не затирали новые.'
      },
      {
        q: '4. Как сохранить возможность безопасного отката в первые 48 часов ПОСЛЕ переключения записи (Write Cutover) на новую базу данных?',
        options: [
          'Никак — после переключения записи откат всегда невозможен',
          'Включить на период стабилизации обратную репликацию (reverse CDC) из новой БД в старую, чтобы старая БД оставалась актуальной на случай экстренного возврата',
          'Просто не удалять старую таблицу в течение года',
          'Запретить пользователям создавать новые записи на 48 часов'
        ],
        answer: 1,
        explanation: 'Reverse CDC — стандартный приём Staff-инженеров при миграции Tier-0 хранилищ: он превращает точку невозврата в обратимый шаг.'
      },
      {
        q: '5. На архитектурном ревью вы видите, что предложенное автором решение отличается от того, как бы сделали вы, но оно укладывается в SLO, обратимо и автор отвечает за его поддержку. Как поступить?',
        options: [
          'Заблокировать RFC, пока автор не перепишет схему в точности по вашему варианту',
          'Переписать документ за автора самостоятельно',
          'Эскалировать директору инженерного департамента',
          'Оставить неблокирующие замечания с пометкой [Suggestion], убедиться, что нет скрытых [Blocker]-рисков, и одобрить документ (Disagree and Commit)'
        ],
        answer: 3,
        explanation: 'Роль Staff-ревьюера — снимать реальные системные риски и растить автономность команд, а не продавливать единственно «свой» стиль.'
      },
      {
        q: '6. Какой самый надёжный признак, что раздел Alternatives Considered в RFC написан нечестно?',
        options: [
          'Все альтернативы описаны как заведомо абсурдные («ничего не делать и умереть»), а у выбранного варианта нет ни одного перечисленного минуса или принятого риска',
          'В таблице сравнения есть колонка со стоимостью эксплуатации',
          'Сравнивается ровно три варианта',
          'Указан вариант «доработать текущую систему без новой БД»'
        ],
        answer: 0,
        explanation: 'Идеальных архитектур не бывает. Отсутствие честных минусов у основного варианта почти всегда означает, что автор не искал, где решение сломается.'
      }
    ];

    const quizContainer = rootEl.querySelector('#rfcQuizContainer');
    const quizResetBtn = rootEl.querySelector('#rfcQuizResetBtn');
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
