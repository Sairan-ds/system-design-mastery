window.SD_LESSONS['49-architectural-negotiations-and-adr'] = {
  lead: 'Самая красивая схема на доске бесполезна, если три смежные команды не согласны с ней жить. На уровне Staff половина архитектурной работы происходит не в редакторе кода, а в переговорах без формальной власти, в коротких ADR и в умении переводить технические споры в ясные опции.',
  html: `
    <section class="lesson-section">
      <h2 id="influence-without-authority">Влияние без власти: как выравнивать 3–5 команд без административного рычага</h2>
      <p>Инженеры, выросшие до Staff, часто натыкаются на неприятное открытие: правота в техническом споре сама по себе ничего не двигает. У соседней команды свой продакт-менеджер, свой квартальный план, свой долг и своё дежурство. Если вы приносите им готовое решение с формулировкой «по архитектуре правильно делать вот так», в лучшем случае вас вежливо выслушают и положат задачу в конец бэклога, в худшем — начнут открытый конфликт.</p>
      <p>У Staff-инженера нет права уволить или переписать чужой роадмап приказом. Вместо административной власти работают три опоры:</p>
      <ul>
        <li><strong>Общая картина фактов:</strong> вместо споров о вкусе вы приносите данные, которые трудно оспорить — график роста задержки p99, число инцидентов, стоимость кросс-командных блокировок и общую цель компании на квартал.</li>
        <li><strong>Pre-alignment до общей встречи:</strong> сложные архитектурные решения почти никогда не принимаются на созвоне из 12 человек. Если ключевой оппонент впервые видит ваше предложение на общем ревью, его естественная реакция — защита. Короткие 15-минутные разговоры 1:1 с 3–4 главными стейкхолдерами за два дня до встречи снимают 80% острых углов и открывают скрытые ограничения, о которых вы не знали.</li>
        <li><strong>Снижение цены перехода для соседей:</strong> просить чужую команду «переделайте у себя интеграцию за месяц, чтобы нам стало удобнее» почти бесполезно. Предложение «мы сделаем адаптер обратной совместимости, подготовим PR-шаблон и возьмём на себя миграцию старых данных» меняет расклад мгновенно.</li>
      </ul>

      <div class="callout callout-staff">
        <div class="callout-title">Правило отсутствия сюрпризов</div>
        <p>На финальном архитектурном митинге не должно быть ни одного участника с правом вето, который читает ваш документ впервые. Общая встреча нужна для фиксации финального решения и открытых рисков, а не для публичной дуэли в прямом эфире.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="decision-cycle">Цикл принятия сложного решения: интерактивная схема</h2>
      <p>Затянутые холивары («монолит или микросервисы», «PostgreSQL или MongoDB», «общая библиотека или копипаста») обычно буксуют по одной причине: участники прыгают сразу к обсуждению инструментов, пропустив фиксацию ограничений и предварительное выравнивание. Кликните по этапам цикла ниже, чтобы увидеть цель, артефакт и типовую ошибку каждого шага.</p>

      <div class="widget-card" id="negCycleWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">5 шагов принятия межкомандного архитектурного решения</div>
            <div class="widget-subtitle">Кликните по любому узлу цикла, чтобы разобрать артефакты и приёмы Staff-инженера</div>
          </div>
          <span class="badge badge-emerald">Alignment Loop</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 250" role="img" aria-label="Цикл принятия сложного архитектурного решения: Framing, Pre-alignment, ADR/RFC, Commit и Post-Decision Review">
              <defs>
                <marker id="sd49Arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="158" y1="86" x2="206" y2="86" marker-end="url(#sd49Arrow)" />
                <line class="svg-arrow" x1="364" y1="86" x2="412" y2="86" marker-end="url(#sd49Arrow)" />
                <line class="svg-arrow" x1="572" y1="86" x2="620" y2="86" marker-end="url(#sd49Arrow)" />
                <path class="svg-arrow" d="M 720 124 L 720 194 L 520 194" marker-end="url(#sd49Arrow)" />
                <path class="svg-arrow" d="M 320 194 L 84 194 L 84 128" marker-end="url(#sd49Arrow)" stroke-dasharray="5 4" />
              </g>

              <g class="svg-node" data-node="framing" tabindex="0">
                <rect x="12" y="48" width="144" height="76" rx="10" />
                <text class="node-label" x="84" y="79" text-anchor="middle">1. Framing</text>
                <text class="node-sub" x="84" y="99" text-anchor="middle">Факты и ограничения</text>
              </g>

              <g class="svg-node active" data-node="prealign" tabindex="0">
                <rect x="210" y="48" width="152" height="76" rx="10" />
                <text class="node-label" x="286" y="79" text-anchor="middle">2. Pre-alignment</text>
                <text class="node-sub" x="286" y="99" text-anchor="middle">1:1 с оппонентами</text>
              </g>

              <g class="svg-node" data-node="doc" tabindex="0">
                <rect x="416" y="48" width="154" height="76" rx="10" />
                <text class="node-label" x="493" y="79" text-anchor="middle">3. ADR / RFC</text>
                <text class="node-sub" x="493" y="99" text-anchor="middle">Опции A / B / C</text>
              </g>

              <g class="svg-node" data-node="align" tabindex="0">
                <rect x="624" y="48" width="202" height="76" rx="10" />
                <text class="node-label" x="725" y="79" text-anchor="middle">4. Align &amp; Commit</text>
                <text class="node-sub" x="725" y="99" text-anchor="middle">Решение + Disagree &amp; Commit</text>
              </g>

              <g class="svg-node" data-node="review" tabindex="0">
                <rect x="324" y="162" width="192" height="64" rx="10" />
                <text class="node-label" x="420" y="189" text-anchor="middle">5. Revisit Trigger</text>
                <text class="node-sub" x="420" y="209" text-anchor="middle">Пересмотр при смене вводных</text>
              </g>

              <text x="200" y="212" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">Если условия изменились</text>
            </svg>
          </div>
          <div class="diagram-inspector" id="negCycleInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="adr-vs-rfc">ADR против тяжёлого RFC и конструктор ADR</h2>
      <p>Не каждое техническое решение заслуживает шестистраничного RFC с месяцем согласований. Когда процесс слишком тяжёлый, команды начинают принимать важные решения в переписке в мессенджере — и через год никто не помнит, почему выбрана именно эта очередь или схема БД.</p>
      <p>Для быстрой фиксации инженерной памяти используют <strong>ADR (Architecture Decision Record)</strong> — короткий Markdown-файл на 0,5–1,5 страницы, который живёт прямо в репозитории рядом с кодом (<code>docs/adr/0014-use-outbox-for-billing.md</code>). Главное правило ADR: он неизменяем (immutable). Если через год решение устарело, старый ADR не стирают — его статус меняют на <code>Superseded by ADR-0029</code>, сохраняя историю контекста.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>ADR (Architecture Decision Record)</th>
              <th>RFC / Design Doc</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Объём и время написания</strong></td>
              <td>0,5–1,5 страницы, пишется за 30–60 минут.</td>
              <td>3–8 страниц, проработка занимает от пары дней до недели.</td>
            </tr>
            <tr>
              <td><strong>Когда выбирать</strong></td>
              <td>Выбор библиотеки, схемы индексов, контракта внутри 1–2 команд, фиксация итога уже проведённого RFC.</td>
              <td>Межкомандные границы (3+ команды), новые хранилища, миграция Tier-0, труднообратимые «односторонние двери».</td>
            </tr>
            <tr>
              <td><strong>Место хранения</strong></td>
              <td>В git рядом с кодом (проходит обычный PR-ревью).</td>
              <td>В едином реестре RFC / Confluence / Google Docs со ссылкой на итоговый ADR.</td>
            </tr>
            <tr>
              <td><strong>Главный фокус</strong></td>
              <td>Контекст → Принятое решение → Последствия и условия пересмотра.</td>
              <td>Детальный дизайн, математика нагрузок, отказы, миграция, стоимость и план отката.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="adrBuilderWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный конструктор ADR (формат Nygard + Staff Revisit Triggers)</div>
            <div class="widget-subtitle">Выберите типовую развилку, настройте параметры и скопируйте готовый черновик ADR</div>
          </div>
          <span class="badge badge-violet" id="adrQualityBadge">Проверка полноты...</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="adrPresets">
            <button type="button" class="preset-btn" data-preset="outbox">Transactional Outbox вместо двойной записи</button>
            <button type="button" class="preset-btn" data-preset="postgres">PostgreSQL вместо отдельной NoSQL БД</button>
            <button type="button" class="preset-btn" data-preset="duplicate">Дублирование DTO вместо общего SDK</button>
            <button type="button" class="preset-btn" data-preset="monolith">Модульный монолит вместо 4 микросервисов</button>
          </div>

          <div class="tabs-bar" role="tablist" id="adrDoorTabs">
            <button type="button" class="tab-btn active" data-door="twoway">Двусторонняя дверь (обратимо)</button>
            <button type="button" class="tab-btn" data-door="oneway">Односторонняя дверь (дорого менять)</button>
          </div>

          <div id="adrChecks" style="margin-bottom: 14px;"></div>

          <pre id="adrPreview" style="margin: 12px 0; white-space: pre-wrap;"></pre>

          <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-top:12px;">
            <span id="adrMetaInfo" style="font-size:13px; color:var(--text-secondary);"></span>
            <button type="button" class="btn btn-sm btn-primary" id="adrCopyBtn">Скопировать ADR (.md)</button>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="stakeholder-simulator">Тренажёр переговоров: разбор 4 тупиковых ситуаций</h2>
      <p>В реальной работе холивары редко завязаны на одном техническом факте. За спором «монолит против микросервисов» часто скрывается желание команды получить независимый график релизов, а за продавливанием новой базы данных — страх дежурить за чужим монолитом. Переключайте сценарии ниже, выбирайте реакцию и смотрите, к чему она приведёт через неделю и через полгода.</p>

      <div class="widget-card" id="negSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр архитектурных переговоров со стейкхолдерами</div>
            <div class="widget-subtitle">4 реальных конфликта: выберите стратегию и разберите краткосрочные и долгосрочные последствия</div>
          </div>
          <span class="badge badge-accent" id="negSimScore">Пройдено: 0 / 4</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist" id="negSimTabs">
            <button type="button" class="tab-btn active" data-case="0">1. Монолит vs Микросервисы</button>
            <button type="button" class="tab-btn" data-case="1">2. Экзотическая БД «для резюме»</button>
            <button type="button" class="tab-btn" data-case="2">3. Общий SDK vs Дублирование</button>
            <button type="button" class="tab-btn" data-case="3">4. Нереальный срок от VP</button>
          </div>

          <div id="negSimBody"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="options-for-execs">Опции A / B / C для руководства, Disagree and Commit и 4 ловушки</h2>
      <p>Когда вы приходите к CTO или VP Product с техническим компромиссом, два сценария почти гарантированно проваливаются: ультиматум («либо делаем полгода идеально, либо всё рухнет») и перекладывание выбора («вот три технологии, решите сами»). Сильный Staff-инженер всегда приносит <strong>три внятные опции с ценой, риском и собственной рекомендацией</strong>:</p>
      <ul>
        <li><strong>Option A — Быстрый тактический путь:</strong> минимальный срок (например, 2 недели), закрывает ближайший бизнес-дедлайн, но имеет явный потолок масштаба и цену будущего долга.</li>
        <li><strong>Option B — Сбалансированный путь (обычно рекомендуемый):</strong> разумный срок (5–6 недель), снимает критические риски и даёт плацдарм для роста на 18–24 месяца без переинжиниринга.</li>
        <li><strong>Option C — Максимальный запас на вырост:</strong> длинный срок и высокая цена эксплуатации; оправдана, только если бизнес уже подписал контракт на кратный рост нагрузки.</li>
      </ul>
      <p>Финальная строчка записки для руководства всегда однозначна: «Я рекомендую <strong>Option B</strong>, потому что она закрывает риск X за один квартал. Если приоритет сейчас — жёсткая дата запуска через 2 недели, можем взять <strong>Option A</strong>, но тогда заранее фиксируем слот на миграцию в Q3 и принимаем риск Y».</p>

      <h3>Как честно применять «Disagree and Commit»</h3>
      <p>Даже после сильной аргументации решение может пойти не по вашему сценарию. Принцип <strong>Disagree and Commit</strong> означает три конкретных действия: вы открыто и письменно фиксируете своё возражение и метрику риска в ADR; после принятия решения перестаёте оспаривать его за спиной в чатах и помогаете команде довести выбранный вариант до успеха; при срабатывании заранее оговорённого триггера (Revisit Trigger) возвращаетесь к вопросу с фактами, а не со словами «я же говорил».</p>

      <h3>4 ловушки архитектурных переговоров</h3>
      <div class="accordion-list" id="negTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Засада на общем митинге без pre-alignment</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> автор выкатывает 7-страничный документ на встречу с техлидами четырёх команд без предварительного обсуждения. Тимлид, чью систему предлагают сильно переделать, чувствует угрозу и прилюдно разносит документ в пух и прах.</p>
            <p><strong>Защита:</strong> проведите короткие 1:1 с ключевыми владельцами затронутых систем до общего ревью; включите их замечания в черновик и укажите их соавторами или рецензентами.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Ловушка 100%-го консенсуса и паралич решений</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> восемь инженеров спорят четыре недели подряд, потому что ждут единогласия по каждому пункту, а дедлайн продукта давно прошёл.</p>
            <p><strong>Защита:</strong> заранее назначайте одного владельца решения (DRI — Directly Responsible Individual) и жёсткий таймбокс на сбор комментариев (48–72 часа). Консультация обязательна со всеми, но финальное решение принимает DRI.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>«Архитектура-франкенштейн» ради компромисса</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> чтобы никого не обидеть, в один проект впихивают и любимую БД первой команды, и брокер второй, и общий фреймворк третьей. Система наследует минусы всех трёх вариантов сразу.</p>
            <p><strong>Защита:</strong> спорьте сначала о критериях оценки (задержка, простота эксплуатации, время выхода на рынок), а не о названиях технологий — тогда «сшить две несовместимые схемы» сразу выглядит абсурдно.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Незафиксированные устные договорённости</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> на часовом созвоне «обо всём договорились», но через две недели каждый участник помнит свою версию итогов, и спор начинается с нуля.</p>
            <p><strong>Защита:</strong> в течение двух часов после встречи публикуйте короткий ADR или резюме в общий канал с чёткими пунктами: «Что решили», «От чего отказались», «Кто владелец» и «При какой метрике пересматриваем».</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по переговорам, стейкхолдерам и ADR</h2>
      <div class="widget-card" id="negQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Architectural Negotiations &amp; ADR</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="negQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="negQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Финальная практика курса и первоисточники</h2>
      <p>Вы завершили программу курса System Design Mastery. Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и подготовьте реальный переговорный пакет для текущего архитектурного спора или сложной задачи в вашей компании:</p>
      <ol>
        <li><strong>Карта стейкхолдеров (Pre-alignment):</strong> выпишите 3–4 людей, чьи команды затронуты решением, их реальные интересы/опасения и один вопрос, который вы зададите каждому на 1:1 до общей встречи.</li>
        <li><strong>Опции A / B / C для руководства:</strong> сформулируйте тактический, сбалансированный и «на вырост» варианты со сроком, ценой, главным риском и вашей явной рекомендацией.</li>
        <li><strong>Короткий ADR:</strong> запишите контекст, решение, принятые минусы и 2 измеримых триггера пересмотра (Revisit Triggers), при которых команда вернётся к вопросу.</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и оформить переговорный пакет</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Michael Nygard — «Documenting Architecture Decisions»</strong> — первоисточник формата ADR (Context, Decision, Status, Consequences).</li>
        <li><strong>Tanya Reilly — «The Staff Engineer’s Path»</strong> — глава о влиянии без формальной власти, выравнивании команд и управлении сложными проектами.</li>
        <li><strong>Will Larson — «Staff Engineer: Leadership beyond the management track»</strong> — работа с руководством, выбор битв и техника принятия решений.</li>
        <li><strong>Gregor Hohpe — «The Software Architect Elevator»</strong> — перевод архитектурных решений между машинным отделением и советом директоров (Option A / B / C).</li>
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

    /* 1. Interactive Decision Cycle SVG Inspector */
    const cycleNodes = {
      framing: {
        title: '1. Framing — Сбор фактов и границ задачи',
        badge: 'До старта споров',
        role: 'Переводите размытое недовольство в измеряемые ограничения: нагрузку, SLA, сроки, стоимость инцидентов и границы Non-Goals.',
        artifact: 'Короткая постановка проблемы на полстраницы с 3–5 цифрами и списком затронутых команд.',
        mistake: 'Начинать обсуждение сразу с названия технологии («переедем на Kafka»), не доказав, какую проблему это решает.',
        tip: 'Спросите себя: какие две метрики должны улучшиться через 3 месяца после этого решения?'
      },
      prealign: {
        title: '2. Pre-alignment — Выравнивание 1:1 до общего митинга',
        badge: 'Снятие скрытых вето',
        role: 'Проходите по 3–4 ключевым техлидам и продактам заранее, чтобы собрать скрытые ограничения и убрать эффект публичной защиты.',
        artifact: 'Обновлённый черновик, в котором уже учтены реальные страхи и дедлайны соседних команд.',
        mistake: 'Выносить спорный документ сразу на 15 человек и удивляться жёсткому сопротивлению.',
        tip: 'На 1:1 спрашивайте не «нравится ли тебе схема», а «что в этом плане сломает ваш квартальный релиз или дежурство?».'
      },
      doc: {
        title: '3. ADR / RFC — Письменные опции A / B / C',
        badge: 'Единый артефакт',
        role: 'Фиксируете жизнеспособные альтернативы без соломенных чучел, цену каждого варианта и явную рекомендацию владельца решения.',
        artifact: 'Короткий ADR в git (для обратимых решений) или RFC с таблицей A/B/C (для межкомандных и необратимых).',
        mistake: 'Прятать минусы рекомендуемого варианта — ревьюеры мгновенно теряют доверие к документу.',
        tip: 'Для руководства выносите на самый верх блок Executive Summary на 5 строк: проблема, 3 опции, рекомендация.'
      },
      align: {
        title: '4. Alignment & Commit — Фиксация решения и DRI',
        badge: 'Точка закрытия',
        role: 'Собираете короткую финальную встречу (или асинхронный дедлайн 48 ч), закрываете открытые блокеры и фиксируете решение с именем владельца.',
        artifact: 'ADR в статусе Accepted, список принятых рисков и явное согласие на Disagree and Commit.',
        mistake: 'Расходиться с формулировкой «подумаем ещё неделю» без назначенного владельца и срока.',
        tip: 'Если две опции близки по цене и обратимы, уступите выбор той команде, которой предстоит дежурить за этим кодом.'
      },
      review: {
        title: '5. Revisit Trigger — Запланированный пересмотр',
        badge: 'Снижение тревоги',
        role: 'Заранее прописываете объективные условия, при которых команда вернётся к альтернативе (например: рост трафика выше 10k RPS или p99 выше 200 мс).',
        artifact: 'Раздел Revisit Triggers в ADR + дашборд с пороговой метрикой.',
        mistake: 'Обещать «мы вернёмся к этому позже» без числа и даты — оппоненты чувствуют, что их просто проигнорировали.',
        tip: 'Явный Revisit Trigger — лучший способ разблокировать Disagree and Commit: оппонент видит честный механизм пересмотра.'
      }
    };

    const cycleInspector = rootEl.querySelector('#negCycleInspector');
    const cycleSvgNodes = rootEl.querySelectorAll('#negCycleWidget .svg-node');

    function selectCycleNode(key) {
      const info = cycleNodes[key];
      if (!info || !cycleInspector) return;
      cycleSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      cycleInspector.innerHTML = `
        <div class="inspector-head">
          <span class="inspector-title">${info.title}</span>
          <span class="badge badge-emerald">${info.badge}</span>
        </div>
        <p style="margin:0;">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label">Артефакт этапа</div>
            <div>${info.artifact}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label">Типовая ошибка</div>
            <div>${info.mistake}</div>
          </div>
          <div class="inspector-cell" style="grid-column: 1 / -1;">
            <div class="inspector-cell-label">Приём уровня Staff</div>
            <div>${info.tip}</div>
          </div>
        </div>
      `;
    }

    cycleSvgNodes.forEach((node) => {
      node.addEventListener('click', () => selectCycleNode(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectCycleNode(node.dataset.node);
        }
      });
    });
    selectCycleNode('prealign');

    /* 2. Interactive ADR Constructor */
    const adrPresets = {
      outbox: {
        num: 'ADR-0042',
        title: 'Переход на Transactional Outbox для событий биллинга',
        context: 'При двойной записи в PostgreSQL и Kafka за квартал зафиксировано 14 расхождений счетов из-за сетевых сбоев между коммитом БД и публикацией события.',
        decision: 'Записывать события биллинга в таблицу outbox в одной транзакции с изменением баланса; доставку в Kafka выполнять отдельным релеем (CDC) с гарантией at-least-once.',
        options: 'A) Оставить двойную запись + ночная сверка (дёшево, но клиент видит расхождение до ночи); B) Transactional Outbox (рекомендовано, 2 недели работы); C) Распределённый 2PC (сложно и бьёт по p99).',
        consequences: 'Плюс: нулевая потеря событий при падении подов. Минус: все консьюмеры обязаны стать идемпотентными по event_id, задержка доставки вырастает на 50–150 мс.',
        triggers: 'Пересмотреть схему партиционирования outbox при росте потока свыше 5 000 write TPS или лаге релея выше 2 секунд.'
      },
      postgres: {
        num: 'ADR-0043',
        title: 'Хранение каталога поставщиков в PostgreSQL JSONB вместо внедрения MongoDB',
        context: 'Нагрузка каталога — 450 RPS (90% чтение), объём данных на 3 года — 40 ГБ. Команда уже эксплуатирует кластер PostgreSQL с настроенными бэкапами и дежурством.',
        decision: 'Использовать PostgreSQL с реляционным ядром и колонкой JSONB + GIN-индексом для вариативных атрибутов, отказавшись от ввода нового типа СУБД.',
        options: 'A) PostgreSQL + JSONB (рекомендовано, 0 новых систем на дежурстве); B) Кластер MongoDB (гибкая схема, но +$4K/мес и обучение дежурных); C) Elasticsearch как основная БД (риск потери данных).',
        consequences: 'Плюс: единый стек, ACID-транзакции с заказами, быстрый запуск за 1 неделю. Минус: нужна дисциплина валидации JSON-схемы на уровне приложения.',
        triggers: 'Вернуться к вопросу отдельного документного хранилища при объёме каталога выше 2 ТБ или доле сложных полнотекстовых фильтров свыше 30%.'
      },
      duplicate: {
        num: 'ADR-0044',
        title: 'Генерация клиентских DTO из OpenAPI вместо общей runtime-библиотеки',
        context: 'Общий внутренний SDK связал релизные циклы 4 продуктовых команд: любое минорное обновление модели требовало синхронного релиза всех 4 сервисов.',
        decision: 'Прекратить развитие монолитного SDK; публиковать версионированную OpenAPI-схему и генерировать тонкие локальные клиенты в каждом сервисе независимо.',
        options: 'A) Оставить общий SDK и строгий семвер (высокий налог координации); B) Кодогенерация по OpenAPI + oasdiff в CI (рекомендовано); C) Полностью ручные HTTP-клиенты без схем (высокий риск дрейфа).',
        consequences: 'Плюс: команды деплоятся независимо, контракт проверяется в CI. Минус: небольшое дублирование сгенерированного кода в 4 репозиториях.',
        triggers: 'Пересмотреть подход, если появится сложная общая криптография или протокол стриминга, который дорого поддерживать в нескольких языках.'
      },
      monolith: {
        num: 'ADR-0045',
        title: 'Развитие нового модуля лояльности внутри модульного монолита',
        context: 'Команда из 5 инженеров запускает программу лояльности с жёстким сроком 8 недель. Нагрузка на первый год не превысит 600 RPS.',
        decision: 'Реализовать модуль внутри существующего монолита с жёсткой границей пакетов, собственной схемой БД (schema loyalty) и запретом прямых SQL-джойнов к чужим таблицам.',
        options: 'A) Модульный монолит с изолированной схемой (рекомендовано, запуск за 6 недель); B) 4 отдельных микросервиса сразу (+5 недель на CI/CD, трейсинг и контракты); C) Встроить прямо в старые таблицы заказов (быстро, но структурный долг).',
        consequences: 'Плюс: быстрый выход на рынок и простая отладка. Минус: нужен контроль линтером границ модулей, чтобы не допустить перекрёстных зависимостей.',
        triggers: 'Вынести модуль в отдельный сервис через Strangler Fig, когда над лояльностью начнут работать 2+ независимые команды или потребуется отдельный профиль масштабирования.'
      }
    };

    const adrCheckItems = [
      { id: 'context', label: 'Зафиксированы цифры контекста и ограничения' },
      { id: 'options', label: 'Добавлены 3 честные опции (A / B / C)' },
      { id: 'consequences', label: 'Явно указаны принятые минусы (trade-offs)' },
      { id: 'triggers', label: 'Записаны измеримые Revisit Triggers' }
    ];

    let activeAdrKey = 'outbox';
    let activeDoor = 'twoway';
    const adrIncluded = new Set(['context', 'options', 'consequences', 'triggers']);

    const adrChecksEl = rootEl.querySelector('#adrChecks');
    const adrPreviewEl = rootEl.querySelector('#adrPreview');
    const adrQualityBadge = rootEl.querySelector('#adrQualityBadge');
    const adrMetaInfo = rootEl.querySelector('#adrMetaInfo');
    const adrCopyBtn = rootEl.querySelector('#adrCopyBtn');
    let latestAdrMarkdown = '';

    function renderAdrBuilder() {
      const p = adrPresets[activeAdrKey];
      if (!p || !adrChecksEl || !adrPreviewEl) return;

      adrChecksEl.innerHTML = adrCheckItems
        .map((item) => {
          const on = adrIncluded.has(item.id);
          return `
            <label style="display:inline-flex; align-items:center; gap:7px; padding:6px 10px; margin:0 8px 8px 0; border-radius:8px; border:1px solid ${
              on ? 'var(--emerald-border)' : 'var(--border)'
            }; background:${on ? 'var(--emerald-soft)' : 'var(--bg)'}; cursor:pointer; font-size:13px;">
              <input type="checkbox" data-adr-chk="${item.id}" ${on ? 'checked' : ''} style="accent-color:var(--accent); cursor:pointer;" />
              <span>${item.label}</span>
            </label>
          `;
        })
        .join('');

      adrChecksEl.querySelectorAll('input[data-adr-chk]').forEach((inp) => {
        inp.addEventListener('change', () => {
          const id = inp.dataset.adrChk;
          if (inp.checked) adrIncluded.add(id);
          else adrIncluded.delete(id);
          renderAdrBuilder();
        });
      });

      const doorLabel =
        activeDoor === 'oneway'
          ? 'Односторонняя дверь (требуется pre-alignment и ревью смежных команд)'
          : 'Двусторонняя дверь (достаточно PR-ревью команды и DRI)';

      const sections = [
        `# ${p.num}: ${p.title}`,
        `Статус: Proposed · Обратимость: ${doorLabel}`,
        ''
      ];
      if (adrIncluded.has('context')) {
        sections.push('## Контекст', p.context, '');
      }
      sections.push('## Решение', p.decision, '');
      if (adrIncluded.has('options')) {
        sections.push('## Рассмотренные опции (A / B / C)', p.options, '');
      }
      if (adrIncluded.has('consequences')) {
        sections.push('## Последствия и принятые компромиссы', p.consequences, '');
      }
      if (adrIncluded.has('triggers')) {
        sections.push('## Условия пересмотра (Revisit Triggers)', p.triggers);
      }

      latestAdrMarkdown = sections.join('\n').trim();
      adrPreviewEl.textContent = latestAdrMarkdown;

      const count = adrIncluded.size;
      const total = adrCheckItems.length;
      adrQualityBadge.textContent = `Полнота: ${count} / ${total}`;
      adrQualityBadge.className = `badge ${count === total ? 'badge-emerald' : count >= 2 ? 'badge-amber' : 'badge-rose'}`;

      const missing = total - count;
      adrMetaInfo.textContent =
        missing === 0
          ? 'Готовый Staff-шаблон: закрыты контекст, альтернативы, минусы и триггер пересмотра.'
          : `Не хватает ${missing} ${pluralRu(missing, 'обязательного блока', 'обязательных блоков', 'обязательных блоков')} — документ оставит место для повторных споров.`;
    }

    rootEl.querySelectorAll('#adrPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeAdrKey = btn.dataset.preset;
        renderAdrBuilder();
      });
    });

    rootEl.querySelectorAll('#adrDoorTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDoor = btn.dataset.door;
        rootEl.querySelectorAll('#adrDoorTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderAdrBuilder();
      });
    });

    if (adrCopyBtn) {
      adrCopyBtn.addEventListener('click', () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(latestAdrMarkdown).then(
            () => {
              if (helpers && helpers.showToast) helpers.showToast('ADR скопирован в буфер обмена');
            },
            () => {
              if (helpers && helpers.showToast) helpers.showToast('Не удалось скопировать — выделите текст вручную');
            }
          );
        } else if (helpers && helpers.showToast) {
          helpers.showToast('Выделите текст ADR вручную для копирования');
        }
      });
    }
    renderAdrBuilder();

    /* 3. Interactive Stakeholder Negotiation Simulator */
    const scenarios = [
      {
        title: 'Спор 3 недели: монолит против микросервисов',
        setup: 'Команда поиска (6 человек) требует вынести новый модуль рекомендаций в отдельный микросервис. Команда платформы возражает: инфраструктура не готова к ещё одному сервису, и предлагает оставить всё в монолите. Обе стороны перешли на эмоции в общем чате.',
        choices: [
          {
            label: 'Встать на сторону платформы и запретить микросервис ссылкой на общую архитектуру.',
            quality: 'bad',
            week1: 'Спор затихает в чате, но команда поиска теряет мотивацию и начинает делать «скрытые обходы» внутри монолита.',
            month6: 'Вы становитесь «полицейским архитектуры», к которому перестают приходить за советом до запуска проектов.',
            takeaway: 'Директивный запрет без разбора реальной боли команды (обычно это медленные релизы или конфликты в CI) не решает первопричину.'
          },
          {
            label: 'Найти компромисс «посередине»: сделать микросервис, но подключить его к той же базе монолита.',
            quality: 'bad',
            week1: 'Обе стороны временно довольны, работа стартует.',
            month6: 'Вы получили распределённый монолит: сетевые задержки и отдельный деплой уже есть, а независимости данных нет — падения миграций бьют сразу по обоим сервисам.',
            takeaway: 'Политический компромисс, объединяющий минусы обоих подходов («франкенштейн»), хуже любого из чистых решений.'
          },
          {
            label: 'На 1:1 выяснить истинную боль команды поиска, зафиксировать критерии в ADR и предложить модульный монолит со строгой границей схемы + Revisit Trigger (вынос при росте команды или независимого SLA).',
            quality: 'good',
            week1: 'Выясняется, что главная боль — 40-минутный CI монолита, а не масштабирование. Платформа берёт в план ускорение пайплайна, поиск запускается за 4 недели.',
            month6: 'Модуль работает стабильно с чёткой границей; когда нагрузка вырастает в 5 раз, вынос по готовому шву занимает две недели без драмы.',
            takeaway: 'Сильный ход: отделить реальную проблему (боль релизов) от предложенного решения (микросервис) и дать честный триггер пересмотра.'
          }
        ]
      },
      {
        title: 'Выбор экзотической БД ради «современного стека»',
        setup: 'Тимлид новой продуктовой команды предлагает поставить новую распределённую графовую БД для сервиса на 200 RPS. В компании нет экспертизы по этой БД, зато есть надёжный кластер PostgreSQL с настроенными бэкапами и SRE-дежурством.',
        choices: [
          {
            label: 'Публично высмеять предложение на архитектурном совете как «резюме-драйвен девелопмент».',
            quality: 'bad',
            week1: 'Тимлид обижается и встаёт в глухую оборону; обсуждение превращается в защиту личного эго.',
            month6: 'На любом следующем проекте команда будет избегать архитектурного ревью до последнего дня.',
            takeaway: 'Атака на личность убивает культуру ревью. Всегда критикуйте операционный риск, а не мотивацию автора.'
          },
          {
            label: 'Задать 4 спокойных вопроса про эксплуатацию: кто дежурит в 3 ночи, как проверяются бэкапы, какова цена кластера и какую конкретно задачу не тянет PostgreSQL — и предложить оформить сравнение Option A / B в ADR.',
            quality: 'good',
            week1: 'Заполняя таблицу стоимости, бэкапов и дежурств, автор сам видит, что для 200 RPS цена новой БД не окупается, и выбирает PostgreSQL с рекурсивным CTE.',
            month6: 'Сервис запущен вовремя, без нового ночного дежурства, а автор сохранил лицо и стал союзником по качеству ADR.',
            takeaway: 'Вопросы об эксплуатации и стоимости (TCO) снимают хайп гораздо надёжнее прямых запретов.'
          },
          {
            label: 'Согласиться без вопросов — пусть команда учится на своём опыте.',
            quality: 'bad',
            week1: 'Команда довольна свободой выбора и быстро собирает прототип.',
            month6: 'Через полгода тимлид уходит в другую компанию, а SRE и соседние команды остаются с непонятной БД, которая падает раз в месяц при росте графа.',
            takeaway: 'Ввод нового хранилища — «односторонняя дверь» с ценой на годы. Здесь Staff обязан включить [Blocker] до закрытия вопросов эксплуатации.'
          }
        ]
      },
      {
        title: 'Переиспользование против дублирования',
        setup: 'Платформенная команда построила «универсальный бизнес-SDK» и требует встроить его во все 4 продуктовых сервиса. Продуктовые команды жалуются, что каждый апдейт SDK ломает их сборки и тормозит фичи.',
        choices: [
          {
            label: 'Разделить общую инфраструктуру (логирование, трейсинг, авторизация) и доменную логику: оставить тонкий инфра-слой, а доменные контракты перевести на OpenAPI/Protobuf-генерацию с допустимым дублированием.',
            quality: 'good',
            week1: 'Напряжение спадает: платформа не теряет зону ответственности (observability и безопасность), а продуктовые команды возвращают независимость релизов.',
            month6: 'Частота деплоев продуктовых команд растёт вдвое, число ломающих обновлений от платформы падает до нуля.',
            takeaway: 'Дёшево дублировать тонкий доменный код гораздо безопаснее, чем связывать четыре команды общей мутирующей библиотекой.'
          },
          {
            label: 'Обязать все команды обновлять общий SDK каждую пятницу в синхронном релизном поезде.',
            quality: 'bad',
            week1: 'Формально версии выровнены, но все команды тратят полдня пятницы на синхронизацию.',
            month6: 'Релизный поезд постоянно откатывается из-за одной команды; скорость поставки падает во всём департаменте.',
            takeaway: 'Синхронные релизы нескольких независимых команд — классический антипаттерн, убивающий автономность.'
          },
          {
            label: 'Разрешить каждой команде написать собственный клиент авторизации, логирования и трейсинга с нуля.',
            quality: 'bad',
            week1: 'Продуктовые команды рады, но тратят лишние недели на базовую обвязку.',
            month6: 'Трейсинг рвётся между сервисами, а при срочном патче безопасности приходится чинить четыре разных велосипеда.',
            takeaway: 'Крайность «дублировать вообще всё» ломает сквозную наблюдаемость и безопасность. Важна правильная граница между инфраструктурой и доменом.'
          }
        ]
      },
      {
        title: 'Нереальный срок от руководства на критичный запуск',
        setup: 'VP Product сообщает, что через 4 недели выходит крупная рекламная кампания и нужно успеть запустить мультирегиональный биллинг с нулевой потерей данных. По честным расчётам такая архитектура требует 4 месяцев.',
        choices: [
          {
            label: 'Сказать «это невозможно» и закрыть обсуждение.',
            quality: 'bad',
            week1: 'Руководство воспринимает вас как блокера, не понимающего цели бизнеса, и начинает искать обходной путь мимо инженеров.',
            month6: 'Подрядчик или другая команда всё равно выкатывает сырое решение к дате кампании, а разгребать аварию приходите вы.',
            takeaway: 'Голое «нет» без альтернатив не помогает бизнесу принять осознанное решение.'
          },
          {
            label: 'Пообещать успеть за 4 недели за счёт переработок команды и отказа от тестов.',
            quality: 'bad',
            week1: 'VP доволен, команда работает по выходным.',
            month6: 'В день рекламной кампании биллинг падает от гонки репликации, часть платежей теряется, а двое ключевых инженеров выгорают и увольняются.',
            takeaway: 'Согласие на невозможный срок в критичном денежном контуре переносит конфликт на день аварии, когда цена ошибки максимальна.'
          },
          {
            label: 'Принести 3 опции (A / B / C): A — запуск кампании в одном регионе с Warm Standby и проверкой нагрузки за 3 недели; B — региональная привязка + асинхронная репликация за 8 недель; C — полный Active-Active RPO=0 за 16 недель — и рекомендовать Option A к кампании с переходом к B в следующем квартале.',
            quality: 'good',
            week1: 'VP видит реальный путь успеть к рекламной дате без потери платежей и осознанно соглашается на фазовый запуск.',
            month6: 'Кампания проходит без простоя, а второй этап мультирегиональности спокойно финансируется из заработанной выручки.',
            takeaway: 'Опции A / B / C переводят конфликт «бизнес против инженерии» в совместный выбор управляемого компромисса.'
          }
        ]
      }
    ];

    let activeCaseIdx = 0;
    const simSelections = {};
    const simBodyEl = rootEl.querySelector('#negSimBody');
    const simScoreEl = rootEl.querySelector('#negSimScore');

    function renderSim() {
      if (!simBodyEl) return;
      const sc = scenarios[activeCaseIdx];
      const chosenIdx = simSelections[activeCaseIdx];

      const doneCount = Object.keys(simSelections).length;
      const strongCount = Object.entries(simSelections).filter(
        ([sIdx, cIdx]) => scenarios[Number(sIdx)].choices[cIdx].quality === 'good'
      ).length;
      simScoreEl.textContent = `Пройдено: ${doneCount} / ${scenarios.length} · Сильных ходов: ${strongCount}`;

      const choicesHTML = sc.choices
        .map((ch, idx) => {
          let cls = 'quiz-opt';
          if (chosenIdx !== undefined) {
            if (idx === chosenIdx) {
              cls += ch.quality === 'good' ? ' correct' : ' wrong';
            } else if (ch.quality === 'good') {
              cls += ' correct';
            }
          }
          return `<button type="button" class="${cls}" data-choice="${idx}">${ch.label}</button>`;
        })
        .join('');

      let outcomeHTML = '';
      if (chosenIdx !== undefined) {
        const ch = sc.choices[chosenIdx];
        const isGood = ch.quality === 'good';
        outcomeHTML = `
          <div class="timeline-grid" style="margin-top:14px;">
            <div class="signal-box ${isGood ? 'signal-box-good' : 'signal-box-bad'}">
              <div class="signal-box-title">Через 1 неделю</div>
              <div>${ch.week1}</div>
            </div>
            <div class="signal-box ${isGood ? 'signal-box-good' : 'signal-box-bad'}">
              <div class="signal-box-title">Через 6 месяцев</div>
              <div>${ch.month6}</div>
            </div>
          </div>
          <div class="calc-verdict" style="margin-top:12px;">
            <strong>${isGood ? 'Сильная Staff-позиция:' : 'Разбор последствий:'}</strong> ${ch.takeaway}
          </div>
        `;
      }

      simBodyEl.innerHTML = `
        <div class="timeline-detail">
          <div class="timeline-detail-head">
            <h4>${sc.title}</h4>
            <span class="badge">${activeCaseIdx + 1} из ${scenarios.length} ${pluralRu(scenarios.length, 'ситуации', 'ситуаций', 'ситуаций')}</span>
          </div>
          <p style="margin:0 0 14px;">${sc.setup}</p>
          <div class="quiz-options">${choicesHTML}</div>
          ${outcomeHTML}
        </div>
      `;

      simBodyEl.querySelectorAll('[data-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          simSelections[activeCaseIdx] = Number(btn.dataset.choice);
          renderSim();
        });
      });
    }

    rootEl.querySelectorAll('#negSimTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCaseIdx = Number(btn.dataset.case);
        rootEl.querySelectorAll('#negSimTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderSim();
      });
    });
    renderSim();

    /* 4. Accordion */
    rootEl.querySelectorAll('#negTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz (answers distributed across 0, 1, 2, 3) */
    const quizData = [
      {
        q: '1. Зачем проводить короткие встречи 1:1 (pre-alignment) с ключевыми техлидами за пару дней до общего архитектурного ревью?',
        options: [
          'Чтобы договориться втайне и не проводить общее ревью',
          'Чтобы переложить написание RFC на соседние команды',
          'Чтобы увеличить количество созвонов в календаре',
          'Чтобы заранее собрать скрытые ограничения, убрать эффект публичной защиты и прийти на общий митинг без неприятных сюрпризов для людей с правом вето'
        ],
        answer: 3,
        explanation: 'Публичная критика на встрече из 12 человек почти всегда включает защитную реакцию. Pre-alignment превращает оппонентов в соавторов до финальной встречи.'
      },
      {
        q: '2. Когда короткого ADR в репозитории достаточно, а полноценный 6-страничный RFC будет лишней бюрократией?',
        options: [
          'Всегда: RFC устарели и больше не используются',
          'Когда решение локально для 1–2 команд, достаточно обратимо (двусторонняя дверь) и нужно быстро зафиксировать контекст, альтернативы и последствия рядом с кодом',
          'Когда решение затрагивает миграцию Tier-0 БД пяти команд',
          'Только после того, как система уже проработала год в продакшене'
        ],
        answer: 1,
        explanation: 'ADR идеально закрывает быстрые и среднемасштабные решения, оставляя живую историю в git без недель согласований.'
      },
      {
        q: '3. Что делают со старым ADR в git, если через полтора года условия изменились и команда приняла новое решение?',
        options: [
          'Создают новый ADR и обновляют статус старого на Superseded by ADR-XXXX, сохраняя исходный документ как исторический контекст',
          'Удаляют старый файл, чтобы новые разработчики не путались',
          'Переписывают текст старого ADR задним числом без следа',
          'Оставляют оба файла в статусе Accepted без ссылок друг на друга'
        ],
        answer: 0,
        explanation: 'Неизменяемость ADR хранит институциональную память: через год важно видеть и новое решение, и причины, по которым старое когда-то имело смысл.'
      },
      {
        q: '4. Как правильно приносить сложный технический компромисс руководству (CTO / VP Product)?',
        options: [
          'Принести только один идеальный вариант и отказаться обсуждать сроки',
          'Показать 5 технических диаграмм классов и попросить руководителя самому выбрать базу данных',
          'Подготовить 3 внятные опции (A / B / C) со сроком, ценой, рисками и чётко назвать одну рекомендуемую опцию с обоснованием',
          'Согласиться на любой срок бизнеса, а риски не упоминать, чтобы не пугать стейкхолдеров'
        ],
        answer: 2,
        explanation: 'Фреймворк Option A / B / C с явной рекомендацией даёт руководству реальный выбор в бизнес-координатах, не снимая с инженера ответственность за техническую позицию.'
      },
      {
        q: '5. Что означает правильное применение принципа «Disagree and Commit» в архитектурном споре?',
        options: [
          'Молча согласиться, не высказывая сомнений, а потом саботировать внедрение',
          'Честно зафиксировать свои возражения и пороговые метрики риска (Revisit Triggers) в ADR, а после принятия решения полноценно поддержать реализацию выбранного варианта',
          'Блокировать документ до тех пор, пока все 100% участников не примут вашу схему',
          'Выносить любой спор на уровень CEO'
        ],
        answer: 1,
        explanation: 'Disagree and Commit — это сочетание честной дискуссии до решения и полной командной поддержки после него, подстрахованное объективными триггерами пересмотра.'
      },
      {
        q: '6. Какая главная опасность «политического компромисса», когда ради прекращения спора в одну систему объединяют подходы двух разных команд?',
        options: [
          'Документ становится слишком коротким',
          'Разработчикам приходится учить Git',
          'Компромисс всегда ускоряет разработку в два раза',
          'Система часто превращается в «франкенштейна», который наследует минусы обоих вариантов (например, сетевую сложность микросервисов и общую БД монолита)'
        ],
        answer: 3,
        explanation: 'Хорошее архитектурное решение опирается на согласованные критерии и приоритеты, а не на попытку механически склеить несовместимые предложения.'
      }
    ];

    const quizContainer = rootEl.querySelector('#negQuizContainer');
    const quizResetBtn = rootEl.querySelector('#negQuizResetBtn');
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
