window.SD_LESSONS['48-tech-debt-and-legacy-migration'] = {
  lead: 'Успешный продукт почти всегда обрастает legacy-кодом. Разница между Senior и Staff проходит не по умению ругать старый монолит, а по способности вывести из него критический домен без остановки бизнеса и защитить эту работу на языке денег.',
  html: `
    <section class="lesson-section">
      <h2 id="debt-taxonomy">Таксономия техдолга: осознанный кредит против структурного яда</h2>
      <p>Словом «техдолг» в командах называют всё подряд: от некрасивого названия переменной до единой таблицы на 180 колонок, которую правят семь команд одновременно. Пока всё свалено в одну кучу, бизнес слышит жалобы про чистоту кода, а настоящие риски остаются без бюджета.</p>
      <p>Уорд Каннингем вводил финансовую метафору точно: долг — это осознанное ускорение сегодня под процент, который придётся платить завтра. В реальных системах полезно разделять четыре разных класса долга по тому, как быстро растёт этот «процент»:</p>
      <ul>
        <li><strong>Осознанный краткосрочный долг:</strong> мы срезали угол ради запуска к сезонной распродаже, но оставили чистый интерфейс, фича-флаг и задачу на закрытие в следующем спринте. Это нормальный инструмент бизнеса.</li>
        <li><strong>Застывший (холодный) legacy:</strong> модуль написан пять лет назад на старом фреймворке, выглядит страшно, но почти не меняется и стабильно работает без аварий. Процент по такому долгу близок к нулю — трогать его ради эстетики вредно.</li>
        <li><strong>Структурный яд на горячем пути (Hotspot Debt):</strong> файл или сервис, в который коммитят каждую неделю, где любая правка требует менять 12 соседних модулей и регулярно роняет прод. Здесь налог растёт с каждым новым релизом.</li>
        <li><strong>Операционный и платформенный долг:</strong> неподдерживаемая версия БД без патчей безопасности, отсутствие автоматических тестов миграций, ручные деплои по пятницам. Такой долг не замедляет работу плавно — он взрывается крупным инцидентом.</li>
      </ul>

      <div class="callout callout-note">
        <div class="callout-title">Правило горячих точек (Churn × Complexity)</div>
        <p>Посмотрите историю git за последние 6 месяцев: пересеките частоту изменений файлов (churn) с числом инцидентов и сложностью кода. Почти всегда 80% боли команды живёт в 5–10% кодовой базы. Именно эти узлы заслуживают инженерных инвестиций, а не весь «старый» репозиторий целиком.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="why-big-bang-fails">Почему «остановим фичи на полгода и всё перепишем» почти всегда проваливается</h2>
      <p>Рано или поздно в любой команде созревает идея: «Старый монолит безнадёжен, давайте заморозим фичи на шесть месяцев и напишем чистую систему v2 с нуля». В инженерной истории (от знаменитого переписывания Netscape 6.0 до сотен корпоративных платформ) такой сценарий — <strong>Big Bang Rewrite</strong> — проваливается чаще, чем любой другой архитектурный шаг. Причины системные, а не в слабости программистов:</p>
      <ol>
        <li><strong>Скрытые бизнес-правила в коде:</strong> за 4–7 лет работы в legacy накопились сотни мелких фиксов: особый расчёт НДС для одного региона, обход бага платёжного шлюза, нестандартный формат адреса. Ни в одной спецификации их нет — они живут только в «уродливых» <code>if</code> старого кода. Переписывание с нуля неизбежно возвращает все старые баги разом.</li>
        <li><strong>Эффект движущейся цели:</strong> бизнес не может замереть на полгода. Уже на втором месяце появляются срочные регуляторные правки и запросы крупных клиентов. Старая система продолжает меняться, а команда v2 пытается догнать убегающий поезд.</li>
        <li><strong>Эффект второй системы (Фред Брукс):</strong> получив чистый лист, инженеры пытаются сразу заложить все «правильные» абстракции на пять лет вперёд — событие-ориентированную шину, мультирегиональность, собственный движок правил. Срок 6 месяцев тихо превращается в 14.</li>
        <li><strong>Риск в момент переключения:</strong> весь риск накоплен в одном дне cutover. Если v2 падает под реальным трафиком, бизнес уже потерял год без новых фич и теряет доверие к инженерному руководству.</li>
      </ol>
      <p>Полное переписывание оправдано только в узких границах: сервис маленький (укладывается в 4–8 недель силами одной команды), бизнес-модель меняется радикально (старые правила больше не нужны) или текущая платформа юридически/технически мертва и не может работать в одном контуре.</p>
    </section>

    <section class="lesson-section">
      <h2 id="strangler-fig">Паттерн Strangler Fig: Branch by Abstraction, Shadow Traffic и Parity Checks</h2>
      <p>Безопасная альтернатива Big Bang — <strong>Strangler Fig</strong> (фикус-душитель, паттерн Мартина Фаулера). Новая система растёт вокруг старой по одному вертикальному срезу за раз: каждый месяц часть реального боевого трафика переезжает в новый сервис, принося измеримую пользу, пока старый модуль не опустеет полностью.</p>
      <p>Чтобы миграция шла без простоя и тихих расхождений в данных, вокруг Strangler Fig собирают четыре инженерных механизма:</p>
      <ul>
        <li><strong>Branch by Abstraction:</strong> если шов проходит внутри монолита (например, расчёт стоимости доставки), сначала выделяют строгий интерфейс внутри кода и переводят всех вызывающих на него. Пока интерфейс стабилизируется, система работает без изменений; затем за интерфейсом подключают новую реализацию под фича-флагом.</li>
        <li><strong>Anti-Corruption Layer (ACL):</strong> слой перевода моделей на границе нового сервиса. Он не позволяет грязным структурам и устаревшим статусам legacy просочиться в чистую доменную модель новой системы.</li>
        <li><strong>Shadow Traffic (Dark Launch):</strong> прокси-фасад отдаёт пользователю ответ legacy, но параллельно и асинхронно отправляет копию того же запроса в новый сервис. Новый сервис проверяется на реальном трафике, пиках и странных пользовательских данных с нулевым риском для клиента.</li>
        <li><strong>Parity Checks (сверщик расхождений):</strong> автоматический компаратор сравнивает ответы старого и нового сервисов (и строки БД после CDC), отфильтровывая шум вроде <code>request_id</code> или миллисекунд, и строит метрику <em>Parity Rate</em>. Переключение живого трафика разрешается только после устойчивых 99.99%+ совпадений на реальной нагрузке.</li>
      </ul>

      <div class="widget-card" id="stranglerDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Контур миграции Strangler Fig: Shadow Read, Parity Check и Cutover</div>
            <div class="widget-subtitle">Кликните по любому узлу схемы, чтобы разобрать механику переезда, метрики и риски</div>
          </div>
          <span class="badge badge-emerald">Поэтапная миграция</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 290" role="img" aria-label="Схема Strangler Fig с маршрутизирующим фасадом, legacy, новым сервисом, сверщиком расхождений и синхронизацией данных">
              <defs>
                <marker id="sd48Arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="150" y1="138" x2="206" y2="138" marker-end="url(#sd48Arrow)" />
                <!-- Facade to Legacy -->
                <path class="svg-arrow" d="M 380 118 L 444 74" marker-end="url(#sd48Arrow)" />
                <!-- Facade to New Service -->
                <path class="svg-arrow" d="M 380 158 L 444 202" marker-end="url(#sd48Arrow)" stroke-dasharray="5 4" />
                <!-- Legacy & New to Parity -->
                <path class="svg-arrow" d="M 624 72 L 672 114" marker-end="url(#sd48Arrow)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 624 204 L 672 162" marker-end="url(#sd48Arrow)" stroke-dasharray="4 4" />
                <!-- CDC between Legacy and New -->
                <line class="svg-arrow" x1="534" y1="108" x2="534" y2="164" marker-end="url(#sd48Arrow)" />
              </g>

              <g class="svg-node" data-node="clients" tabindex="0">
                <rect x="12" y="102" width="136" height="72" rx="10" />
                <text class="node-label" x="80" y="131" text-anchor="middle">Клиенты API</text>
                <text class="node-sub" x="80" y="151" text-anchor="middle">Единый внешний URL</text>
              </g>

              <g class="svg-node active" data-node="facade" tabindex="0">
                <rect x="210" y="96" width="170" height="84" rx="10" />
                <text class="node-label" x="295" y="126" text-anchor="middle">Strangler Proxy</text>
                <text class="node-sub" x="295" y="146" text-anchor="middle">Canary % + Shadow Copy</text>
                <text class="node-sub" x="295" y="164" text-anchor="middle" style="fill: var(--accent);">Мгновенный откат флагом</text>
              </g>

              <g class="svg-node" data-node="legacy" tabindex="0">
                <rect x="448" y="34" width="174" height="72" rx="10" />
                <text class="node-label" x="535" y="63" text-anchor="middle">Legacy-монолит</text>
                <text class="node-sub" x="535" y="83" text-anchor="middle">Старый Source of Truth</text>
              </g>

              <g class="svg-node" data-node="newsvc" tabindex="0">
                <rect x="448" y="168" width="174" height="74" rx="10" />
                <text class="node-label" x="535" y="198" text-anchor="middle">Новый сервис + ACL</text>
                <text class="node-sub" x="535" y="218" text-anchor="middle">Чистая доменная модель</text>
              </g>

              <g class="svg-node" data-node="parity" tabindex="0">
                <rect x="676" y="96" width="152" height="84" rx="10" />
                <text class="node-label" x="752" y="126" text-anchor="middle">Parity Engine</text>
                <text class="node-sub" x="752" y="146" text-anchor="middle">Diff ответов и БД</text>
                <text class="node-sub" x="752" y="164" text-anchor="middle" style="fill: var(--emerald);">Цель: 99.99%+ match</text>
              </g>

              <g class="svg-node" data-node="cdc" tabindex="0">
                <rect x="458" y="252" width="154" height="30" rx="8" />
                <text class="node-sub" x="535" y="271" text-anchor="middle">CDC / Reverse Sync</text>
              </g>

              <text x="580" y="142" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">WAL → CDC</text>
              <text x="404" y="84" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">90% live</text>
              <text x="404" y="198" text-anchor="middle" style="fill: var(--text-muted); font-family: var(--font-mono); font-size: 9.5px;">10% + shadow</text>
            </svg>
          </div>
          <div class="diagram-inspector" id="stranglerInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="debt-calculator">Экономика промедления: калькулятор Big Bang vs Strangler Fig</h2>
      <p>Пока долг описывается словами «код стал грязным», он всегда проигрывает новой фиче в планировании квартала. Чтобы решение стало рациональным, посчитайте три числа: сколько процентов инженерного времени уходит на обход костылей, сколько стоит каждый прод-инцидент и когда окупится поэтапная миграция по сравнению с полным переписыванием.</p>

      <div class="widget-card" id="debtCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор «Цена промедления vs Переписывание»</div>
            <div class="widget-subtitle">Сравнение стоимости сохранения долга, Big Bang Rewrite и Strangler Fig с буфером 20%</div>
          </div>
          <span class="badge badge-accent" id="debtBadge">Модель окупаемости</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="debtPresets">
            <button type="button" class="preset-btn" data-preset="startup">Выросший стартап (долг 20%)</button>
            <button type="button" class="preset-btn" data-preset="burning">Горящий монолит (аварии и 45% налога)</button>
            <button type="button" class="preset-btn" data-preset="enterprise">Крупный энтерпрайз (20 инженеров)</button>
            <button type="button" class="preset-btn" data-preset="early">Ранняя профилактика (10% налога)</button>
          </div>

          <div class="tabs-bar" role="tablist" id="debtRateTabs">
            <button type="button" class="tab-btn" data-rate="6000">Ставка: $6K / инж-мес</button>
            <button type="button" class="tab-btn active" data-rate="10000">Ставка: $10K / инж-мес</button>
            <button type="button" class="tab-btn" data-rate="15000">Ставка: $15K / инж-мес</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="debtTax">Доля времени команды на обход долга (%)</label>
                <span class="calc-field-val" id="debtTaxVal"></span>
              </div>
              <input type="range" id="debtTax" min="5" max="60" step="5" value="25" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="debtIncidents">Прод-инцидентов из-за долга в месяц</label>
                <span class="calc-field-val" id="debtIncidentsVal"></span>
              </div>
              <input type="range" id="debtIncidents" min="0" max="20" step="1" value="4" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="debtRewriteMonths">Оценка срока полного переписывания (мес.)</label>
                <span class="calc-field-val" id="debtRewriteMonthsVal"></span>
              </div>
              <input type="range" id="debtRewriteMonths" min="3" max="18" step="1" value="6" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="debtTeam">Размер команды (инженеров)</label>
                <span class="calc-field-val" id="debtTeamVal"></span>
              </div>
              <input type="range" id="debtTeam" min="3" max="30" step="1" value="10" />
            </div>
          </div>

          <div class="calc-metrics" id="debtMetrics"></div>
          <div class="calc-verdict" id="debtVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="business-language">Язык бизнеса и защищённый буфер 15–20%</h2>
      <p>Продакт-менеджеры и руководители не враги качества. Они несут ответственность за выручку, сроки и репутацию продукта. Когда инженер просит два месяца «навести порядок в коде», менеджер слышит чёрный ящик без гарантии результата. Та же задача, привязанная к скорости доставки, инцидентам и риску потери выручки, получает бюджет в разы быстрее.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Инженерная жалоба (не продаётся)</th>
              <th>Аргумент уровня Staff на языке бизнеса</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>«У нас ужасный спагетти-код в модуле скидок, невозможно читать».</td>
              <td>«За последний квартал запуск каждой новой промо-механики занимал 3 недели вместо 4 дней. Развязка модуля скидок за 4 недели вернёт нам 2,5 месяца инженерной мощности до конца года».</td>
            </tr>
            <tr>
              <td>«Старая версия PostgreSQL устарела, нужно обновиться».</td>
              <td>«В ноябре заканчивается поддержка ветки — без патчей безопасности мы не пройдём аудит партнёра и рискуем контрактом на $400K. Плюс новая версия уберёт блокировки, из-за которых в пик падали 1,5% оплат».</td>
            </tr>
            <tr>
              <td>«Надо распилить монолит на микросервисы, так современнее».</td>
              <td>«Сейчас деплой одной правки в рассылках блокирует релиз чекаута и дважды приводил к откату. Вынос только контура уведомлений через Strangler Fig снимет 60% конфликтных релизов за 5 недель».</td>
            </tr>
            <tr>
              <td>«Дайте нам один спринт на техдолг в конце квартала».</td>
              <td>«Закладываем постоянную квоту 20% ёмкости каждого спринта на горячие точки и надёжность. Если Error Budget сгорает быстрее нормы, квота временно растёт до 40% до стабилизации SLO».</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Почему «спринт на техдолг раз в полгода» не работает</h3>
      <p>Выделенный «рефакторинг-спринт» в конце квартала почти всегда срезают первым, как только задерживается крупная продуктовая фича. Гораздо устойчивее работает постоянное правило распределения мощности: <strong>15–20% инженерного времени в каждом спринте</strong> тратится на погашение структурного долга на горячем пути — либо прямо внутри продуктовых задач («правило бойскаута» с выделенной подзадачей подготовки шва), либо через ежеквартальный план Strangler Fig с измеримыми вехами каждые 3–4 недели.</p>

      <div class="widget-card" id="debtLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение подходов к legacy: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: 6-летний монолитный биллинг даёт 5 инцидентов в месяц и тормозит запуск новых тарифов</div>
          </div>
          <span class="badge badge-violet">Кейс: Миграция биллинга</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Предложение:</strong> «Код биллинга нечитаемый, тестов нет. Остановим новые тарифы на 6 месяцев и перепишем всё на чистый Go-микросервис с новой базой».</p>
            <p><strong>Что произойдёт:</strong> бизнес откажет в заморозке тарифов либо проект сорвёт сроки на 9-м месяце из-за забытых скидочных правил и налоговых исключений.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> высокий риск провала и потери доверия бизнеса.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Предложение:</strong> выделяет самый болезненный кусок — расчёт стоимости (Pricing Engine) — за интерфейсом Branch by Abstraction, запускает новый сервис рядом с монолитом, гонит теневой трафик и сверяет расчёты перед переключением.</p>
            <p><strong>Сильные стороны:</strong> нет остановки продукта, быстрая обратная связь по расхождениям, контролируемый риск.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior-план. Не хватает финансового обоснования для руководства, явного плана вывода старого кода (Contract) и защиты квоты 20% на следующие этапы.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Диагностика цифрами.</strong> Показывает руководству, что 75% инцидентов и задержек новых тарифов идут из 2 модулей (Pricing и Invoicing), а не из всего монолита. Потери составляют ~2,5 человеко-месяца в квартал и $45K/кв на сбоях и ручных перерасчётах.</p>
            <p><strong>2. Порядок разрезания с ранней выгодой.</strong> Первым выносит Pricing Engine (5 недель) через Strangler Proxy + Shadow Read + автоматический Parity Diff (цель: 0 расхождений по деньгам за 14 дней). Новые тарифы бизнеса сразу запускаются уже на новом движке — компания получает эффект через 6 недель, а не через год.</p>
            <p><strong>3. Закрытие хвоста и квота.</strong> В план сразу включены Reverse CDC на 72 часа после cutover, дата удаления старых таблиц и постоянный 20%-буфер в спринтах для доведения второго среза (Invoicing) до декомиссии.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff/Principal. Техническая стратегия, экономика и план вывода старого кода сшиты в единую дорожную карту.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по техдолгу и миграции legacy</h2>
      <div class="widget-card" id="debtQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Tech Debt &amp; Legacy Migration</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="debtQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="debtQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и соберите короткий бизнес-кейс по самому болезненному узлу техдолга в вашей команде:</p>
      <ol>
        <li><strong>Горячая точка:</strong> какой именно модуль даёт больше всего задержек доставки и инцидентов? Зафиксируйте 2–3 измеримые цифры за последний квартал.</li>
        <li><strong>Первый вертикальный срез Strangler Fig:</strong> какой узел можно вынести за 4–6 недель с заметной пользой для продукта, не замораживая фичи?</li>
        <li><strong>Проверка эквивалентности:</strong> как вы организуете Shadow Traffic и Parity Check, и по какому порогу разрешите переключение 1% → 100%?</li>
        <li><strong>План удаления (Decommission):</strong> что и когда будет удалено из старой системы, чтобы не остаться с двумя реализациями навечно?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и составить план миграции</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Martin Fowler — «StranglerFigApplication» &amp; «TechnicalDebtQuadrant»</strong> — базовые концепции поэтапного вытеснения legacy и классификации долга.</li>
        <li><strong>Sam Newman — «Monolith to Microservices»</strong> — практические паттерны разделения монолита и БД: Branch by Abstraction, Parallel Run, CDC и декомиссия.</li>
        <li><strong>Joel Spolsky — «Things You Should Never Do, Part I»</strong> — классический разбор того, почему переписывание с нуля разрушает накопленные знания в коде.</li>
        <li><strong>Adam Tornhill — «Your Code as a Crime Scene»</strong> — поиск горячих точек техдолга через анализ истории git (churn × complexity).</li>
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

    function fmtMoney(val) {
      if (val >= 1000000) return `$${(val / 1000000).toFixed(2)}M`;
      if (val >= 1000) return `$${Math.round(val / 1000).toLocaleString('ru-RU')}K`;
      return `$${Math.round(val)}`;
    }

    /* 1. Interactive SVG Diagram Inspector */
    const stranglerNodes = {
      clients: {
        title: 'Внешние и внутренние клиенты',
        badge: 'Стабильная точка входа',
        role: 'Продолжают обращаться по привычному домену и контракту, не подозревая, какой сервис обрабатывает запрос за фасадом.',
        criteria: 'Отсутствие обязательных обновлений клиентов до завершения переноса домена.',
        risk: 'Утечка внутренних деталей нового сервиса (другой формат ID или кодов ошибок) наружу.',
        defense: 'Контрактные тесты на входе Strangler Proxy и сохранение внешней семантики ошибок.'
      },
      facade: {
        title: 'Strangler Proxy / Маршрутизатор (L7 / BFF)',
        badge: 'Точка управления',
        role: 'Перенаправляет запросы по маршруту, тенанту или проценту трафика; умеет асинхронно дублировать чтения (Shadow Traffic) в новый сервис.',
        criteria: 'Изменение доли трафика 0% → 1% → 10% → 100% без редеплоя сервисов за секунды.',
        risk: 'Shadow-копия запросов на запись (POST/DELETE) случайно создаст дубли в новой системе или замедлит основной ответ.',
        defense: 'Изолированный неблокирующий буфер для shadow-вызовов с коротким таймаутом и жёстким запретом на дублирование небезопасных мутаций без песочницы.'
      },
      legacy: {
        title: 'Legacy-монолит (постепенно сжимается)',
        badge: 'Текущий Source of Truth',
        role: 'Обслуживает оставшиеся маршруты и служит эталоном в период сверки, пока новый сервис не подтвердит паритет.',
        criteria: 'После 100% перевода домена и окна стабилизации маршруты и код удаляются, а не остаются «про запас».',
        risk: 'Забыли удалить старый код — через год в обе системы одновременно начинают попадать правки.',
        defense: 'Запрет на новые фичи в мигрируемом модуле (feature freeze только на этот срез) и обязательная задача Contract в плане спринта.'
      },
      newsvc: {
        title: 'Новый сервис + Anti-Corruption Layer (ACL)',
        badge: 'Целевая архитектура',
        role: 'Реализует выделенный бизнес-домен с чистой схемой данных, понятным SLO и собственным циклом деплоя.',
        criteria: 'Все переводы старых идентификаторов и форматов изолированы в ACL на границе сервиса.',
        risk: 'Новый сервис напрямую ходит в таблицы старой базы — получается распределённый монолит с общей точкой отказа.',
        defense: 'Собственная БД сервиса, наполняемая через CDC/Outbox, и запрет прямых SQL-джойнов к таблицам legacy.'
      },
      parity: {
        title: 'Parity Engine (сверщик расхождений)',
        badge: 'Гарантия эквивалентности',
        role: 'Сравнивает JSON/Protobuf-ответы старой и новой систем на реальном потоке и фиксирует расхождения в логах и метриках.',
        criteria: 'Порог для перехода к канареечному cutover: 99.99%+ совпадений (100% по деньгам) на протяжении 7–14 дней.',
        risk: 'Шум от полей вроде <code>timestamp</code> или порядка массива скрывает реальные баги бизнес-логики.',
        defense: 'Семантическая нормализация ответов перед diff, классификация расхождений по серьёзности и алерт на регрессию.'
      },
      cdc: {
        title: 'CDC и Reverse Sync (синхронизация данных)',
        badge: 'Мост данных',
        role: 'Непрерывно переливает изменения из WAL старой БД в новую до переключения и включает обратный поток (Reverse CDC) на 48–72 часа после cutover.',
        criteria: 'Лаг репликации под пиком ниже 1 секунды, идемпотентное применение событий по версии строки.',
        risk: 'После переключения записи обнаружился баг в новом сервисе, а откатиться в legacy нельзя из-за новых данных.',
        defense: 'Обратный CDC на период стабилизации и регулярная фоновая сверка контрольных сумм строк.'
      }
    };

    const stranglerInspector = rootEl.querySelector('#stranglerInspector');
    const stranglerSvgNodes = rootEl.querySelectorAll('#stranglerDiagramWidget .svg-node');

    function selectStranglerNode(key) {
      const info = stranglerNodes[key];
      if (!info || !stranglerInspector) return;
      stranglerSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      stranglerInspector.innerHTML = `
        <div class="inspector-head">
          <span class="inspector-title">${info.title}</span>
          <span class="badge badge-emerald">${info.badge}</span>
        </div>
        <p style="margin:0;">${info.role}</p>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label">Критерий готовности</div>
            <div>${info.criteria}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label">Где обычно ломается</div>
            <div>${info.risk}</div>
          </div>
          <div class="inspector-cell" style="grid-column: 1 / -1;">
            <div class="inspector-cell-label">Инженерная защита</div>
            <div>${info.defense}</div>
          </div>
        </div>
      `;
    }

    stranglerSvgNodes.forEach((node) => {
      node.addEventListener('click', () => selectStranglerNode(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectStranglerNode(node.dataset.node);
        }
      });
    });
    selectStranglerNode('facade');

    /* 2. Tech Debt Economics Calculator */
    const debtPresets = {
      startup: { tax: 20, incidents: 3, months: 6, team: 8, rate: 10000 },
      burning: { tax: 45, incidents: 12, months: 9, team: 12, rate: 10000 },
      enterprise: { tax: 35, incidents: 7, months: 12, team: 20, rate: 15000 },
      early: { tax: 10, incidents: 1, months: 4, team: 6, rate: 6000 }
    };

    let engRate = 10000;
    const taxEl = rootEl.querySelector('#debtTax');
    const incEl = rootEl.querySelector('#debtIncidents');
    const monEl = rootEl.querySelector('#debtRewriteMonths');
    const teamEl = rootEl.querySelector('#debtTeam');

    const taxValEl = rootEl.querySelector('#debtTaxVal');
    const incValEl = rootEl.querySelector('#debtIncidentsVal');
    const monValEl = rootEl.querySelector('#debtRewriteMonthsVal');
    const teamValEl = rootEl.querySelector('#debtTeamVal');
    const debtBadgeEl = rootEl.querySelector('#debtBadge');
    const debtMetricsEl = rootEl.querySelector('#debtMetrics');
    const debtVerdictEl = rootEl.querySelector('#debtVerdict');

    function updateDebtCalc() {
      if (!taxEl || !incEl || !monEl || !teamEl) return;
      const taxPct = Number(taxEl.value);
      const incidents = Number(incEl.value);
      const estMonths = Number(monEl.value);
      const team = Number(teamEl.value);

      taxValEl.textContent = `${taxPct}% времени`;
      incValEl.textContent = `${incidents} ${pluralRu(incidents, 'инцидент', 'инцидента', 'инцидентов')}/мес`;
      monValEl.textContent = `${estMonths} ${pluralRu(estMonths, 'месяц', 'месяца', 'месяцев')}`;
      teamValEl.textContent = `${team} ${pluralRu(team, 'инженер', 'инженера', 'инженеров')}`;

      // Annual cost of doing nothing: wasted engineering capacity + incident cost (~0.35 eng-month + direct impact per incident)
      const wastedEngMonthsPerYear = team * (taxPct / 100) * 12;
      const incidentCostPerUnit = engRate * 0.45;
      const annualIncidentCost = incidents * 12 * incidentCostPerUnit;
      const annualDebtCost = wastedEngMonthsPerYear * engRate + annualIncidentCost;
      const monthlyDebtCost = annualDebtCost / 12;

      // Big Bang Rewrite: realistic slip factor 1.45x, freezes ~65% of team capacity during rewrite
      const bigBangMonths = Math.round(estMonths * 1.45);
      const bigBangCost = team * 0.65 * bigBangMonths * engRate;
      const monthlySavings = Math.max(engRate * 0.5, monthlyDebtCost * 0.72);
      const bigBangPayback = Math.max(1, Math.round(bigBangMonths + bigBangCost / monthlySavings));

      // Strangler Fig with 20% buffer + targeted squad (~30% effective effort, first slice value in 1.5 months, 1.15x overhead for facades/parity)
      const stranglerEffortCost = team * 0.55 * estMonths * 1.15 * engRate;
      const stranglerCalendarMonths = Math.max(3, Math.round(estMonths * 1.35));
      const stranglerPayback = Math.max(2, Math.round(stranglerEffortCost / (monthlySavings * 0.85)));

      let strategyBadge = 'Оптимально: Strangler Fig';
      let badgeCls = 'badge-emerald';
      if (taxPct <= 10 && incidents <= 1) {
        strategyBadge = 'Достаточно буфера 15%';
        badgeCls = 'badge-accent';
      } else if (taxPct >= 40 || incidents >= 10) {
        strategyBadge = 'Критичный налог: срочный Strangler';
        badgeCls = 'badge-rose';
      }

      debtBadgeEl.textContent = strategyBadge;
      debtBadgeEl.className = `badge ${badgeCls}`;

      debtMetricsEl.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Цена промедления (в год)</div>
          <div class="metric-value" style="color:var(--rose);">${fmtMoney(annualDebtCost)}</div>
          <div class="metric-hint">~${Math.round(wastedEngMonthsPerYear)} инж-мес впустую + ${incidents * 12} ${pluralRu(incidents * 12, 'инцидент', 'инцидента', 'инцидентов')}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Big Bang Rewrite</div>
          <div class="metric-value" style="color:var(--amber);">${bigBangPayback} ${pluralRu(bigBangPayback, 'месяц', 'месяца', 'месяцев')}</div>
          <div class="metric-hint">реальный срок ~${bigBangMonths} ${pluralRu(bigBangMonths, 'месяц', 'месяца', 'месяцев')}, заморозка фич</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Strangler Fig (окупаемость)</div>
          <div class="metric-value" style="color:var(--emerald);">${stranglerPayback} ${pluralRu(stranglerPayback, 'месяц', 'месяца', 'месяцев')}</div>
          <div class="metric-hint">первый эффект через 4–6 недель, всего ~${stranglerCalendarMonths} ${pluralRu(stranglerCalendarMonths, 'месяц', 'месяца', 'месяцев')}</div>
        </div>
      `;

      if (taxPct <= 10 && incidents <= 1) {
        debtVerdictEl.innerHTML = `<strong>Вердикт Staff:</strong> при налоге ${taxPct}% и ${incidents} ${pluralRu(incidents, 'инциденте', 'инцидентах', 'инцидентах')} в месяц крупная миграция не окупится быстро. Достаточно удерживать квоту 15% в спринтах на профилактику горячих точек и не запускать отдельный проект переписывания.`;
      } else {
        debtVerdictEl.innerHTML = `<strong>Вердикт Staff:</strong> бездействие стоит бизнесу <strong>${fmtMoney(annualDebtCost)}/год</strong> (${fmtMoney(monthlyDebtCost)} каждый месяц). Big Bang заморозит продукт примерно на ${bigBangMonths} ${pluralRu(bigBangMonths, 'месяц', 'месяца', 'месяцев')} и начнёт окупаться лишь к ${bigBangPayback}-му месяцу с высоким риском срыва. Рекомендуйте бизнесу <strong>Strangler Fig</strong>: выделяйте 20–30% ёмкости команды на поэтапный вынос самого горячего среза — первые плоды появятся через 4–6 недель, а вложения окупятся за ${stranglerPayback} ${pluralRu(stranglerPayback, 'месяц', 'месяца', 'месяцев')}.`;
      }
    }

    rootEl.querySelectorAll('#debtRateTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        engRate = Number(btn.dataset.rate);
        rootEl.querySelectorAll('#debtRateTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        updateDebtCalc();
      });
    });

    rootEl.querySelectorAll('#debtPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = debtPresets[btn.dataset.preset];
        if (!p) return;
        engRate = p.rate;
        taxEl.value = String(p.tax);
        incEl.value = String(p.incidents);
        monEl.value = String(p.months);
        teamEl.value = String(p.team);
        rootEl.querySelectorAll('#debtRateTabs .tab-btn').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.rate) === engRate);
        });
        updateDebtCalc();
      });
    });

    [taxEl, incEl, monEl, teamEl].forEach((el) => {
      if (el) el.addEventListener('input', updateDebtCalc);
    });
    updateDebtCalc();

    /* 3. Tabs L4/L5/L6 */
    const tabsWidget = rootEl.querySelector('#debtLevelsWidget');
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

    /* 4. Quiz (answers distributed across 0, 1, 2, 3) */
    const quizData = [
      {
        q: '1. Какой модуль legacy-монолита стоит чинить или выносить в первую очередь?',
        options: [
          'Самый старый модуль в репозитории, который не трогали три года и в котором нет аварий',
          'Модуль на пересечении высокой частоты изменений (churn), частых инцидентов и высокой стоимости доставки новых фич',
          'Любой модуль, написанный на непопулярном языке, независимо от нагрузки',
          'Весь монолит целиком за один крупный квартальный релиз'
        ],
        answer: 1,
        explanation: 'Холодный legacy с нулевой частотой правок почти не несёт процентов. Максимальная отдача — от устранения долга на горячем пути изменений (hotspots).'
      },
      {
        q: '2. В чём главная скрытая причина провала большинства проектов Big Bang Rewrite (переписывания с нуля за 6–12 месяцев)?',
        options: [
          'Новые языки программирования работают медленнее старых',
          'Бизнес никогда не соглашается обновлять базы данных',
          'Инженеры забывают написать документацию к новому коду',
          'Старая система продолжает обрастать срочными бизнес-правками (движущаяся цель), а в legacy скрыты сотни недокументированных краевых правил, которые неизбежно теряются при переписывании'
        ],
        answer: 3,
        explanation: 'Накопленный за годы код хранит бизнес-исключения и фиксы реальных кейсов. При переписывании с нуля эти знания теряются, а дедлайн уплывает.'
      },
      {
        q: '3. Зачем в паттерне Strangler Fig используют Shadow Traffic (Dark Launch) вместе с Parity Checks до переключения живого трафика?',
        options: [
          'Чтобы проверить новый сервис на реальных данных и пиковой нагрузке без влияния на пользователей и автоматически выявить расхождения с legacy до cutover',
          'Чтобы полностью отказаться от модульных и интеграционных тестов',
          'Чтобы сэкономить 50% облачного трафика',
          'Чтобы скрыть новый сервис от команды мониторинга'
        ],
        answer: 0,
        explanation: 'Shadow Traffic и автоматический сверщик расхождений ловят те самые недокументированные краевые случаи до того, как от них пострадает хотя бы один клиент.'
      },
      {
        q: '4. Какую роль выполняет Anti-Corruption Layer (ACL) при постепенном выносе домена из монолита?',
        options: [
          'Шифрует трафик между дата-центрами по TLS 1.3',
          'Блокирует DDoS-атаки на уровне API Gateway',
          'Переводит устаревшие структуры данных и статусы legacy на границе, не давая старой модели «заразить» архитектуру нового сервиса',
          'Автоматически удаляет старый код после деплоя'
        ],
        answer: 2,
        explanation: 'Без ACL новый сервис быстро копирует все неудачные сущности старого монолита, и через полгода вы получаете тот же долг, только разделённый сетью.'
      },
      {
        q: '5. Почему подход «выделим один спринт на техдолг раз в полгода» почти всегда проигрывает постоянной квоте 15–20% в каждом спринте?',
        options: [
          'Потому что за один спринт нельзя открыть Pull Request',
          'Потому что техдолг запрещено чинить в конце квартала',
          'Потому что 20% времени хватает на полное переписывание всей компании',
          'Потому что разовый рефакторинг-спринт почти всегда отменяют перед горящим релизом, а постоянная квота 15–20% позволяет системно срезать горячие точки и встраивать миграцию в обычный ритм'
        ],
        answer: 3,
        explanation: 'Непрерывная квота, привязанная к скорости доставки и Error Budget, переживает давление квартальных дедлайнов гораздо лучше, чем разовые «субботники».'
      },
      {
        q: '6. Какая формулировка лучше всего работает при согласовании миграции legacy с VP Product или CEO?',
        options: [
          '«Нам стыдно за этот спагетти-код, дайте квартал на переписывание по чистой архитектуре»',
          '«Текущий модуль биллинга добавляет 10 дней к запуску каждого нового тарифа и вызвал 4 аварии на $60K за квартал; вынос Pricing через Strangler Fig за 5 недель снимет блокировку без заморозки продукта»',
          '«Все конкуренты уже перешли на микросервисы и Kafka, мы отстаём»',
          '«Если не перепишем всё прямо сейчас, команда уволится в следующем месяце»'
        ],
        answer: 1,
        explanation: 'Руководство принимает решения на основе скорости вывода фич, финансовых потерь и управляемости рисков. Конкретный срок первого результата и отсутствие заморозки делают кейс убедительным.'
      }
    ];

    const quizContainer = rootEl.querySelector('#debtQuizContainer');
    const quizResetBtn = rootEl.querySelector('#debtQuizResetBtn');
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

    /* 5. Practice Notes */
    const practiceBtn = rootEl.querySelector('#practiceNotesBtn');
    if (practiceBtn) {
      practiceBtn.addEventListener('click', () => {
        const notesBtn = document.getElementById('notesToggleBtn');
        if (notesBtn) notesBtn.click();
      });
    }
  }
};
