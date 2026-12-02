window.SD_LESSONS['33-design-google-docs'] = {
  lead: 'В совместном редакторе нельзя ждать ответа сервера на каждую нажатую клавишу: правка обязана применяться локально за миллисекунды, а затем сходиться к одинаковому тексту у всех участников без потери символов.',
  html: `
    <section class="lesson-section">
      <h2 id="requirements-scale">Требования, ограничения и математика нагрузки</h2>
      <p>Главное отличие Google Docs от обычного CRUD-хранилища документов — оптимистичное локальное редактирование. Если Алиса печатает в самолёте или на нестабильном Wi-Fi с RTT 250 мс, символы появляются на экране мгновенно (меньше 16 мс, один кадр 60 FPS), а фоновый протокол догоняет состояние сервера и сливает конкурентные правки Боба.</p>

      <h3>Функциональные требования и non-goals</h3>
      <ul>
        <li><strong>Совместное редактирование в реальном времени:</strong> до 100 одновременных редакторов и до 1 000+ зрителей в одном документе с отображением чужих курсоров и выделений.</li>
        <li><strong>Офлайн-режим и переподключение:</strong> клиент накапливает локальные операции при обрыве связи и без потерь сливает их при возврате сети.</li>
        <li><strong>История версий (Revision History):</strong> просмотр состояния документа на любой момент времени, откат и атрибуция правок по авторам.</li>
        <li><strong>Права доступа (ACL):</strong> владелец, редактор, комментатор, читатель; отзыв прав должен немедленно обрывать запись в живой сессии.</li>
        <li><strong>Non-goals:</strong> таблицы формул уровня Google Sheets, сложная вёрстка PDF и полнотекстовый поиск по всему Google Drive (выносятся в отдельные подсистемы).</li>
      </ul>

      <h3>Расчёты на салфетке (Back-of-the-Envelope)</h3>
      <p>Оценим масштаб редактора на <strong>50M DAU</strong>, где пользователь редактирует документы в среднем 20 минут в день и делает 150 операций в минуту (с учётом батчинга ввода каждые ~300–500 мс).</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>Расчёт</th>
              <th>Инженерный вывод</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Одновременные активные WebSocket-сессии</td>
              <td class="mono">50M × (20 / 1440) ≈ 700K средн. · пик ~2.5M</td>
              <td>Один WS-шлюз держит 50–100K соединений → нужен пул ~40–60 stateful шлюзов с маршрутизацией по <code>doc_id</code>.</td>
            </tr>
            <tr>
              <td>Поток операций редактирования</td>
              <td class="mono">2.5M сессий × 2 оп/с (с батчингом) ≈ 5M ops/s? Нет: активно печатают ~10% → ~500K ops/s в пике</td>
              <td>Обычная SQL-база с UPDATE всей строки документа ляжет мгновенно. Записи должны идти в append-only журнал операций и батчиться.</td>
            </tr>
            <tr>
              <td>Размер одной операции и объём журнала</td>
              <td class="mono">~200 байт/оп × 150K avg ops/s × 86 400 ≈ 2.6 ТБ/день</td>
              <td>За 3 года набегает ~2.8 ПБ сырого лога. Старые операции уплотняют (compaction) и выгружают в холодные снимки (S3).</td>
            </tr>
            <tr>
              <td>Fan-out в горячем документе (100 редакторов)</td>
              <td class="mono">100 × 2 ops/s → 200 входящих, 20 000 исходящих/с</td>
              <td>Вся координация одного документа обязана жить в одном акторе в RAM, без походов в БД на каждое нажатие клавиши.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Почему нельзя слать «весь документ» или diff-патчи</div>
        <p>Подход «клиент шлёт <code>PUT /doc</code> с новым текстом» ломается за секунду: последняя запись затрёт правки соседа (Last-Write-Wins). Подход «клиент шлёт <code>git diff</code>» не работает в реальном времени, потому что текстовый diff не знает <em>намерений</em> пользователя и даёт конфликты на одном и том же абзаце. Документ нужно моделировать не как изменяемую строку, а как <strong>упорядоченный журнал элементарных операций</strong> (<code>retain</code>, <code>insert</code>, <code>delete</code>, <code>format</code>).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="schema-api">Модель операций, протокол и хранение</h2>
      <p>Хранение разделяют на три независимых слоя с разными требованиями к задержке и долговечности: метаданные и ACL (строгая согласованность), журнал операций (append-only по <code>doc_id + rev</code>) и периодические снимки (snapshots) для быстрого открытия документа.</p>

      <pre><code>// 1. Журнал операций (Cassandra / Bigtable / Spanner, партиционирован по doc_id)
doc_operations {
  doc_id:       uuid        // partition key
  revision:     bigint      // строго монотонный номер версии документа (clustering key)
  op_id:        uuid        // ключ идемпотентности (защита от повторной отправки при ретрае)
  user_id:      uuid
  created_at:   timestamp
  ops_payload:  bytes       // Protobuf: [{ retain: 12 }, { insert: "fix" }, { delete: 2 }]
}

// 2. Периодические снимки (Metadata в SQL + тело в S3/Blob Store)
doc_snapshots {
  doc_id:       uuid
  revision:     bigint      // снимок содержит состояние ровно на ревизии R
  blob_uri:     string      // s3://docs-snapshots/{doc_id}/rev-{R}.zst
  created_at:   timestamp
}

// 3. WebSocket-сообщения между клиентом и Collaboration Server (OT)
// Клиент → Сервер (отправка батча поверх последней известной ревизии)
{ "type": "op", "doc_id": "d-42", "base_rev": 108, "op_id": "c7f1", "ops": [{"retain": 4}, {"insert": "!"}] }

// Сервер → Клиенту-автору (подтверждение)
{ "type": "ack", "op_id": "c7f1", "new_rev": 110 }

// Сервер → Остальным участникам комнаты (уже трансформированная операция)
{ "type": "remote_op", "rev": 110, "user_id": "u-9", "ops": [{"retain": 7}, {"insert": "!"}] }</code></pre>

      <p>При открытии документа клиент загружает последний снимок (например, <code>rev = 10 000</code>) из CDN/S3 и дочитывает хвост из 150 операций (<code>rev 10 001..10 150</code>) из журнала. Проигрывать с нуля миллион операций за пять лет жизни документа никогда не требуется.</p>
    </section>

    <section class="lesson-section">
      <h2 id="architecture">Архитектура Google Docs</h2>
      <p>Главная особенность топологии — <strong>sticky routing на уровень актора документа</strong>. Все активные редакторы одного документа попадают (напрямую или через маршрутизатор WS-шлюзов) к одному экземпляру <em>Document Session Actor</em>. Он держит актуальное состояние в памяти, последовательно присваивает номера ревизий, применяет OT-трансформацию и сбрасывает операции в журнал.</p>

      <div class="widget-card" id="docsArchWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сквозная архитектура совместного редактора</div>
            <div class="widget-subtitle">Кликните по компоненту для разбора задержек, отказов и защиты</div>
          </div>
          <span class="badge badge-accent">Stateful Room Actor</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 300" role="img" aria-label="Архитектура Google Docs">
              <defs>
                <marker id="arrowhead-33" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="126" y1="68" x2="168" y2="68" marker-end="url(#arrowhead-33)" />
                <line class="svg-arrow" x1="296" y1="68" x2="342" y2="68" marker-end="url(#arrowhead-33)" />
                <line class="svg-arrow" x1="494" y1="68" x2="544" y2="68" marker-end="url(#arrowhead-33)" />
                <line class="svg-arrow" x1="680" y1="68" x2="718" y2="68" marker-end="url(#arrowhead-33)" />
                <!-- Gateway to Presence -->
                <path class="svg-arrow" d="M 232 104 L 232 174" marker-end="url(#arrowhead-33)" stroke-dasharray="4 4" />
                <!-- Room Actor to ACL -->
                <path class="svg-arrow" d="M 418 104 L 418 174" marker-end="url(#arrowhead-33)" />
                <!-- Op Log to Snapshot Worker -->
                <path class="svg-arrow" d="M 612 104 L 612 174" marker-end="url(#arrowhead-33)" />
                <!-- Snapshot Worker to S3 -->
                <line class="svg-arrow" x1="680" y1="208" x2="718" y2="208" marker-end="url(#arrowhead-33)" />
              </g>

              <g class="svg-node active" data-node="editor" tabindex="0">
                <rect x="12" y="34" width="114" height="68" rx="10" />
                <text class="node-label" x="69" y="62" text-anchor="middle">Client Editor</text>
                <text class="node-sub" x="69" y="81" text-anchor="middle">Local OT + Buffer</text>
              </g>

              <g class="svg-node" data-node="ws" tabindex="0">
                <rect x="170" y="34" width="126" height="68" rx="10" />
                <text class="node-label" x="233" y="62" text-anchor="middle">WS Gateway</text>
                <text class="node-sub" x="233" y="81" text-anchor="middle">Auth + Fan-out</text>
              </g>

              <g class="svg-node" data-node="actor" tabindex="0">
                <rect x="344" y="34" width="150" height="68" rx="10" />
                <text class="node-label" x="419" y="62" text-anchor="middle">Collab Room Actor</text>
                <text class="node-sub" x="419" y="81" text-anchor="middle">OT Sequencer (RAM)</text>
              </g>

              <g class="svg-node" data-node="oplog" tabindex="0">
                <rect x="546" y="34" width="134" height="68" rx="10" />
                <text class="node-label" x="613" y="62" text-anchor="middle">Operation Log</text>
                <text class="node-sub" x="613" y="81" text-anchor="middle">Append-Only DB</text>
              </g>

              <g class="svg-node" data-node="kafka" tabindex="0">
                <rect x="720" y="34" width="108" height="68" rx="10" />
                <text class="node-label" x="774" y="62" text-anchor="middle">Event Bus</text>
                <text class="node-sub" x="774" y="81" text-anchor="middle">Search / Audit</text>
              </g>

              <g class="svg-node" data-node="presence" tabindex="0">
                <rect x="164" y="176" width="138" height="68" rx="10" />
                <text class="node-label" x="233" y="204" text-anchor="middle">Presence / Cursors</text>
                <text class="node-sub" x="233" y="223" text-anchor="middle">Redis Pub/Sub (TTL)</text>
              </g>

              <g class="svg-node" data-node="acl" tabindex="0">
                <rect x="352" y="176" width="134" height="68" rx="10" />
                <text class="node-label" x="419" y="204" text-anchor="middle">Metadata &amp; ACL</text>
                <text class="node-sub" x="419" y="223" text-anchor="middle">SQL / Zanzibar</text>
              </g>

              <g class="svg-node" data-node="snapworker" tabindex="0">
                <rect x="546" y="176" width="134" height="68" rx="10" />
                <text class="node-label" x="613" y="204" text-anchor="middle">Snapshot Worker</text>
                <text class="node-sub" x="613" y="223" text-anchor="middle">Compaction (100 ops)</text>
              </g>

              <g class="svg-node" data-node="s3" tabindex="0">
                <rect x="720" y="176" width="108" height="68" rx="10" />
                <text class="node-label" x="774" y="204" text-anchor="middle">Blob / CDN</text>
                <text class="node-sub" x="774" y="223" text-anchor="middle">Snapshots</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="docsInspector"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="ot-vs-crdt">Глубокий разбор: OT против CRDT (RGA / YATA)</h2>
      <p>Два главных семейства алгоритмов совместного редактирования текста — <strong>Operational Transformation (OT)</strong> и <strong>Conflict-Free Replicated Data Types (CRDT)</strong>. Оба гарантируют <em>Strong Eventual Consistency</em> (все участники, получившие один и тот же набор операций, сходятся к идентичному документу), но платят за это в разных местах.</p>

      <h3>Как работает OT в Google Docs (Jupiter / Google Wave OT)</h3>
      <p>В классическом децентрализованном OT требуется выполнение свойства <strong>TP2</strong> (порядок трансформации тройки конкурентных операций не влияет на результат), и почти все ранние публикации с доказательством TP2 позже оказались с багами. Google пошёл прагматичным путём (протокол Jupiter):</p>
      <ul>
        <li><strong>Единый линейный порядок на сервере:</strong> только Room Actor решает, какая операция получила ревизию <code>R+1</code>, а какая <code>R+2</code>. Это снимает необходимость TP2 — достаточно простого свойства сходимости для пары операций (TP1).</li>
        <li><strong>Не более одной неподтверждённой операции в полёте:</strong> клиент держит три состояния — <code>Synchronized</code>, <code>AwaitingConfirm</code> (отправлена одна операция, ждём <code>ack</code>) и <code>AwaitingWithBuffer</code> (пока ждём <code>ack</code>, все новые нажатия клавиш сливаются в один локальный буфер <code>compose()</code>). Как только приходит <code>ack</code>, буфер уходит на сервер одним пакетом.</li>
        <li><strong>Цена подхода:</strong> центральный сервер-секвенсер обязателен, поэтому полноценный P2P-обмен (например, слияние двух офлайн-веток без сервера) невозможен. Зато у документа нет вечных «надгробий» (tombstones) и накладные расходы памяти минимальны.</li>
      </ul>

      <h3>Как работают текстовые CRDT (RGA, YATA / Yjs, Automerge)</h3>
      <p>В текстовом CRDT позиция символа задаётся не числовым индексом <code>0, 1, 2...</code> (который плывёт при каждой вставке слева), а <strong>уникальным неизменяемым идентификатором</strong> <code>(lamport_clock, client_id)</code> и ссылкой на родительский символ слева (в RGA) или на обоих соседей (в YATA).</p>
      <ul>
        <li><strong>Сходимость без координатора:</strong> если Алиса и Боб одновременно вставили символы после одного родителя, порядок определяет детерминированное правило (например, больший <code>clock</code>, при равенстве — больший <code>client_id</code>). Операции коммутативны и идемпотентны, их можно доставлять в любом порядке и даже по Bluetooth без сервера.</li>
        <li><strong>Скрытая цена CRDT:</strong>
          <ol>
            <li><em>Tombstones (надгробия):</em> удалённый символ нельзя физически стереть из структуры, иначе на него не сможет сослаться запоздавшая вставка от офлайн-клиента. В длинноживущих документах без сборки мусора и сжатия (как run-length encoding в Yjs/Automerge) метаданные могут превышать размер самого текста в 5–20 раз.</li>
            <li><em>Проблема чередования (Interleaving):</em> в наивных CRDT при одновременной вставке слов «Привет» и «Мир» в одну точку буквы могут перемешаться в «ПМриирвет». В YATA (Yjs) и Fugue эту проблему решили алгоритмически, сохраняя целые слова неразрывными.</li>
          </ol>
        </li>
      </ul>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Критерий</th>
              <th>Server-centric OT (Google Docs)</th>
              <th>Text CRDT (Yjs / YATA / Automerge)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Нужен ли центральный сервер</td>
              <td>Да, единый Room Actor задаёт порядок ревизий</td>
              <td>Нет, работает в P2P, multi-master и длительном офлайне</td>
            </tr>
            <tr>
              <td>Память на 100K символов с историей правок</td>
              <td>Минимальная: чистый текст + компактный лог</td>
              <td>Выше из-за ID и tombstones (с RLE в Yjs ~2–4× от текста)</td>
            </tr>
            <tr>
              <td>Сложность реализации богатого форматирования</td>
              <td>Отлажена годами, сложная матрица трансформаций пар операций</td>
              <td>Сложно с перекрывающимися стилями (bold/link ranges), решается Peritext</td>
            </tr>
            <tr>
              <td>Оптимальный выбор в продакшене</td>
              <td>Облачные офисы с жёстким ACL и центральным аудитом (Google Docs)</td>
              <td>Local-first приложения, офлайн-заметки, децентрализованные редакторы (Linear, Notion-подобные, Figma-подходы)</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="widget-card" id="otCrdtWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Интерактивный симулятор конфликтов: OT vs CRDT (RGA)</div>
            <div class="widget-subtitle">Пройдите шаги конкурентного редактирования и сравните, как сходятся индексы в OT и ID символов в CRDT</div>
          </div>
          <span class="badge badge-emerald" id="simModeBadge">Режим: OT</span>
        </div>
        <div class="widget-body">
          <div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; margin-bottom: 14px;">
            <div class="tabs-bar" style="margin-bottom: 0;" id="simModeTabs">
              <button type="button" class="tab-btn active" data-mode="ot">OT (Серверный координатор)</button>
              <button type="button" class="tab-btn" data-mode="crdt">CRDT (RGA с уникальными ID)</button>
            </div>
            <div class="calc-presets" style="margin-bottom: 0;" id="simScenarioBtns">
              <button type="button" class="preset-btn" data-scenario="diffPos">Вставки в разные места</button>
              <button type="button" class="preset-btn" data-scenario="samePos">Вставка в одну точку</button>
              <button type="button" class="preset-btn" data-scenario="delInsert">Удаление + вставка</button>
            </div>
          </div>

          <div id="simStage" style="padding: 16px; border-radius: var(--radius-md); background: var(--bg); border: 1px solid var(--border);"></div>

          <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-top: 14px;">
            <div style="display: flex; gap: 8px;">
              <button type="button" class="btn btn-sm btn-secondary" id="simPrevBtn">← Шаг назад</button>
              <button type="button" class="btn btn-sm btn-primary" id="simNextBtn">Следующий шаг →</button>
              <button type="button" class="btn btn-sm btn-secondary" id="simResetBtn">Сброс</button>
            </div>
            <span class="mono" style="font-size: 12.5px; color: var(--text-muted);" id="simStepCounter"></span>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="failures-traps">Курсоры, права доступа, отказы и ловушки</h2>
      <p>Даже идеальный алгоритм слияния текста не спасёт редактор, если падает актор комнаты, в документ заходит 5 000 человек по публичной ссылке или бывший сотрудник продолжает слать пакеты в уже открытый WebSocket.</p>

      <div class="accordion-list" id="docsTraps">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Падение Room Actor и риск Split-Brain</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> узел с Room Actor завис в GC-паузе, координатор (etcd/ZooKeeper) отдал владение <code>doc_id</code> другому узлу. Старый актор очнулся и пытается дописать в Operation Log ревизию 115, которую уже занял новый владелец.</p>
            <p><strong>Защита:</strong> fencing token (эпоха владения) при каждом выделении актора плюс условная запись (CAS / LWT) в Operation Log по уникальному ключу <code>(doc_id, revision)</code>. Старый актор получает отказ записи и немедленно завершает сессию, а клиенты переподключаются с <code>last_acked_rev</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Вирусный документ: 10 000 зрителей кладут Room Actor</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> ссылку на публичный документ опубликовали в соцсети. Если слать каждое движение курсора и каждое нажатие клавиши 10 000 читателей, фан-аут забьёт CPU актора и сетевую карту.</p>
            <p><strong>Защита:</strong> жёсткое разделение редакторов (лимит 100 активных, живой WS с OT и курсорами) и зрителей (read-only). Когда зрителей больше порога (например, > 100), для них отключают трансляцию курсоров и переводят на агрегированный поток диффов раз в 2–5 секунд через отдельные fan-out прокси или CDN-снимки.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Отзыв прав доступа (ACL) на уже открытом WebSocket</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> права проверили один раз при HTTP Upgrade на WebSocket. Через час сотрудника уволили и забрали доступ в ACL, но его вкладка браузера всё ещё открыта и принимает чужие правки.</p>
            <p><strong>Защита:</strong> ACL-сервис (уровня Google Zanzibar) публикует события об изменении прав в канал инвалидации. WS-шлюз и Room Actor подписаны на изменения прав активных <code>doc_id</code> и немедленно разрывают сокет пользователя, плюс перепроверяют краткоживущий токен раз в несколько минут.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Курсоры присутствия (Presence) забивают журнал операций</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> перемещения курсора и выделение текста генерируют в 5–10 раз больше событий, чем печать. Если гнать их через тот же персистентный конвейер, растёт задержка коммита текста.</p>
            <p><strong>Защита:</strong> курсоры идут по отдельному эфемерному каналу (Redis Pub/Sub или in-memory broadcast без записи на диск) с троттлингом на клиенте (раз в 100 мс) и автоматическим TTL 30 секунд. Позиция чужого курсора трансформируется локально той же функцией OT при приходе текстовых правок.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Дубликаты операций при обрыве мобильной сети</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Что происходит:</strong> сервер принял операцию, применил её и записал в лог, но <code>ack</code> потерялся в сети. Клиент переподключается и отправляет ту же операцию повторно — слово вставляется дважды.</p>
            <p><strong>Защита:</strong> каждая клиентская операция несёт уникальный <code>op_id</code> (или пару <code>client_session_id + seq_no</code>). Room Actor хранит скользящее окно последних <code>op_id</code> в памяти (и уникальный индекс в логе) — повторная доставка возвращает сохранённый <code>ack</code> без повторного применения.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="level-comparison">Сравнение ответов: L4 vs L5 vs L6+</h2>
      <div class="widget-card" id="docsLevels">
        <div class="widget-header">
          <div>
            <div class="widget-title">Как отвечают на «Design Google Docs» на разных грейдах</div>
            <div class="widget-subtitle">Переключайте уровни для сравнения глубины архитектуры</div>
          </div>
          <span class="badge badge-violet">Калибровка грейда</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ответ:</strong> на каждое изменение текста фронтенд шлёт новый текст (или diff) по WebSocket на сервер, тот делает <code>UPDATE documents SET body = ...</code> в PostgreSQL и рассылает обновление остальным клиентам. Чтобы не перезаписывать друг друга, добавляет блокировку абзаца на время печати.</p>
            <p><strong>Проблемы:</strong> блокировка абзацев ломает UX совместной работы и зависает при обрыве связи; обновление всей строки БД на каждый символ сжигает IOPS; без OT/CRDT правки будут теряться или перемешиваться.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не решена главная задача системы — сходимость конкурентных правок с локальным откликом.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ответ:</strong> описывает модель операций (insert/delete/retain), объясняет базовую идею OT с центральным сервером или CRDT, вводит sticky routing по <code>doc_id</code>, журнал операций + периодические снимки в S3 и отдельный канал для курсоров.</p>
            <p><strong>Чего не хватает до L6:</strong> не разобран клиентский автомат состояний OT (1 операция в полёте + буфер), нет анализа цены tombstones и interleaving в CRDT, не решены split-brain актора, горячий документ на тысячи зрителей и живой отзыв ACL.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уверенный Senior. Верная архитектура, но поверхностный разбор распределённых краевых случаев.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Точный выбор OT vs CRDT под требования продукта:</strong> объясняет, почему Google Docs выбрал серверный OT (снятие TP2 через единый секвенсер, контроль ACL, отсутствие раздувания tombstones), а когда выигрывает YATA/Fugue CRDT (local-first, длительный офлайн, P2P).</p>
            <p><strong>2. Инварианты доставки и отказов:</strong> прописывает клиентскую машину состояний (<code>Synchronized / AwaitingConfirm / AwaitingWithBuffer</code>), идемпотентность по <code>op_id</code>, fencing tokens против split-brain Room Actor и условную запись <code>(doc_id, rev)</code> в Operation Log.</p>
            <p><strong>3. Масштабирование и эксплуатация:</strong> разделяет контур редакторов и read-only зрителей для вирусных документов, отделяет эфемерный Presence от персистентного текста, проектирует мгновенный отзыв прав на открытых WebSocket и compaction лога в снимки с сохранением истории версий.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff/Principal уровень — глубокое понимание как алгоритмов сходимости, так и продакшен-инфраструктуры.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="quiz">Проверка мышления: 6 инженерных развилок</h2>
      <div class="widget-card" id="docsQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сценарии из продакшена совместного редактора</div>
            <div class="widget-subtitle">Проверьте интуицию по OT, CRDT и отказоустойчивости</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="docsQuizReset">Пройти заново</button>
        </div>
        <div class="widget-body" id="docsQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (<kbd>N</kbd>) и проработайте три инженерных вопроса:</p>
      <ol>
        <li>Представьте, что вы проектируете локальный редактор заметок (как Obsidian / Notion Offline), где пользователь может редактировать файл с телефона и ноутбука неделю без интернета. Выберете ли вы серверный OT или CRDT (YATA/Fugue), и как будете чистить tombstones?</li>
        <li>Как реализовать операцию «Отменить» (<code>Ctrl+Z</code> / Undo) в многопользовательском документе, чтобы Алиса отменила <em>свою</em> последнюю правку, а не правку Боба, которая пришла позже?</li>
        <li>Как изменится архитектура Room Actor, если пользователи редактируют документ с разных континентов (Токио и Нью-Йорк, RTT 180 мс)?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть заметки и выполнить разбор</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Martin Kleppmann — «CRDTs: The Hard Parts» (2020)</strong> — разбор interleaving, перемещения поддеревьев и борьбы с раздуванием памяти в CRDT.</li>
        <li><strong>Google Wave Operational Transformation Whitepaper (David Wang et al., 2010)</strong> — как устроен клиент-серверный протокол OT с одной операцией в полёте и буферизацией.</li>
        <li><strong>Petru Nicolaescu et al. — «Near Real-Time Peer-to-Peer Shared Editing on Extensible Data Types» (YATA / Yjs)</strong> — алгоритм текстового CRDT, используемый в современных редакторах.</li>
        <li><strong>Geoffrey Litt et al. — «Peritext: A CRDT for Collaborative Rich Text Editing» (2022)</strong> — решение проблемы перекрывающегося форматирования (жирный, ссылки, комментарии) поверх CRDT.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Architecture Inspector */
    const nodes = {
      editor: {
        title: 'Client Editor (Локальный движок OT/CRDT)',
        latency: 'Локальный отклик < 16 мс (60 FPS)',
        role: 'Мгновенно применяет ввод пользователя к локальной модели документа, батчит символы (compose) в 300–500 мс окна и держит не более 1 неподтверждённой операции в сети (в протоколе Google OT).',
        failure: 'При долгом офлайне буфер операций может вырасти до мегабайтов; при баге в клиентской трансформации локальный текст расходится с сервером.',
        mitigation: 'Локальное сохранение буфера в IndexedDB, периодическая сверка контрольной суммы документа с сервером и мягкая пересинхронизация при расхождении.'
      },
      ws: {
        title: 'Stateful WebSocket Gateway',
        latency: 'p99 доставки фрейма: 20–60 мс (внутри региона)',
        role: 'Терминирует TLS и WebSocket, проверяет JWT, держит таблицу подписок и ретранслирует сообщения между клиентами и нужным Room Actor (маршрутизация по doc_id).',
        failure: 'При выкатке новой версии шлюза одновременный обрыв 50 000 WebSocket вызывает шторм переподключений (thundering herd) и лавину загрузок снимков.',
        mitigation: 'Постепенный graceful drain соединений с подсказкой клиенту переподключиться в случайном окне (jitter 1–15 с).'
      },
      actor: {
        title: 'Collaboration Room Actor (OT Sequencer)',
        latency: 'p99 трансформации в RAM < 1 мс',
        role: 'Единственный владелец активного документа в памяти. Принимает операции, трансформирует их против пропущенных ревизий, назначает монотонный номер revision и рассылает участникам.',
        failure: 'Падение узла или сетевое разделение (split-brain) может привести к появлению двух акторов для одного doc_id.',
        mitigation: 'Лизинг владения через координатор (etcd/ZooKeeper) с fencing token и условной записью (CAS) по ключу (doc_id, revision) в Operation Log.'
      },
      oplog: {
        title: 'Operation Log (Append-Only хранилище)',
        latency: 'p99 записи: 5–15 мс (групповой коммит)',
        role: 'Надёжно хранит последовательность операций документа, обеспечивает историю версий и восстановление состояния актора после сбоя.',
        failure: 'Синхронная запись на диск на каждое одиночное нажатие клавиши создаёт избыточные IOPS на горячих документах.',
        mitigation: 'Групповой коммит (group commit каждые 50–100 мс) в распределённый лог (Spanner / Cassandra / шардированный Postgres) и сжатие старых ревизий.'
      },
      kafka: {
        title: 'Event Bus (Kafka / Pub-Sub)',
        latency: 'Асинхронно (секунды)',
        role: 'Отправляет изменения документа во вторичные системы: индексацию полнотекстового поиска, уведомления о @упоминаниях, антивирус/DLP и аудит-логи.',
        failure: 'Если привязать индексацию поиска синхронно к сохранению операции, деградация Elasticsearch остановит редактирование текста.',
        mitigation: 'Полная изоляция через асинхронную шину с дедупликацией по (doc_id, revision) и коалесцингом частых правок.'
      },
      presence: {
        title: 'Presence & Cursors Service',
        latency: 'p50: 10–30 мс, без записи на диск',
        role: 'Рассылает позиции чужих курсоров, выделений и статус «онлайн» по эфемерному каналу Pub/Sub.',
        failure: 'Лавина событий курсоров в документе со множеством пользователей конкурирует с текстовыми операциями.',
        mitigation: 'Отдельный логический канал с троттлингом (100–200 мс), TTL на записи присутствия и автоматическим отключением курсоров при > 50–100 зрителях.'
      },
      acl: {
        title: 'Metadata & ACL Service (Zanzibar-like)',
        latency: 'p99 проверки права < 5 мс (с кэшем)',
        role: 'Хранит структуру папок, владельцев и граф разрешений (прямой доступ, доступ по группе, доступ по ссылке).',
        failure: 'Кэширование прав на долгий срок оставляет доступ у пользователя, которого уже удалили из документа.',
        mitigation: 'Пуш-инвалидация отзывов прав прямо в WS-шлюзы (Zookie / watch stream) и принудительное закрытие сессии при понижении роли.'
      },
      snapworker: {
        title: 'Snapshot & Compaction Worker',
        latency: 'Фоновый процесс (каждые 100–500 операций или 5 мин простоя)',
        role: 'Применяет хвост операций к предыдущему снимку и сохраняет новый сжатый снапшот, чтобы открытие документа всегда занимало миллисекунды.',
        failure: 'При отставании воркера клиентам приходится проигрывать десятки тысяч операций при открытии документа.',
        mitigation: 'Мониторинг длины хвоста операций на документ, приоритетная очередь снапшотов для горячих документов и ленивая сборка на Room Actor при выгрузке из памяти.'
      },
      s3: {
        title: 'Object Storage & CDN (Snapshots)',
        latency: '20–80 мс на загрузку сжатого снимка',
        role: 'Хранит неизменяемые версии снимков документа и встроенные изображения, отдавая их клиентам с минимальной нагрузкой на бэкенд.',
        failure: 'Публичное кэширование приватного документа на CDN при ошибке заголовков Cache-Control ведёт к утечке данных.',
        mitigation: 'Строго приватные pre-signed URL с коротким TTL, шифрование ключом тенанта и запрет shared-кэширования для непубличных документов.'
      }
    };

    const inspectorEl = rootEl.querySelector('#docsInspector');
    const svgNodes = rootEl.querySelectorAll('#docsArchWidget .svg-node');

    function renderNode(key) {
      const info = nodes[key];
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
            <div class="inspector-cell-label" style="color: var(--rose);">Типичный сбой</div>
            <div>${info.failure}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Инженерная защита</div>
            <div>${info.mitigation}</div>
          </div>
        </div>
      `;
    }

    svgNodes.forEach((n) => {
      n.addEventListener('click', () => renderNode(n.dataset.node));
      n.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderNode(n.dataset.node);
        }
      });
    });
    renderNode('editor');

    /* 2. Interactive OT vs CRDT Conflict Stepper */
    const scenarios = {
      diffPos: {
        title: 'Параллельные вставки в разные позиции',
        ot: [
          {
            label: 'Шаг 0 · Исходное состояние (rev 0)',
            alice: 'C O D E',
            server: 'C O D E (rev 0)',
            bob: 'C O D E',
            note: 'Оба клиента синхронизированы на ревизии 0. Индексы: 0:C, 1:O, 2:D, 3:E.'
          },
          {
            label: 'Шаг 1 · Локальные оптимистичные правки',
            alice: 'X C O D E  ← insert(0, "X")',
            server: 'C O D E (rev 0)',
            bob: 'C O D E !  ← insert(4, "!")',
            note: 'Алиса вставляет "X" в начало (pos=0), Боб вставляет "!" в конец (pos=4). Оба видят результат мгновенно, операции летят на сервер с base_rev=0.'
          },
          {
            label: 'Шаг 2 · Сервер первым принимает правку Алисы',
            alice: 'X C O D E (ack rev 1)',
            server: 'X C O D E (rev 1)',
            bob: 'C O D E ! (ждёт ack)',
            note: 'Сервер применяет insert(0, "X") как rev 1 и отправляет Алисе ack, а Бобу — remote_op insert(0, "X").'
          },
          {
            label: 'Шаг 3 · Трансформация операции Боба на сервере',
            alice: 'X C O D E',
            server: 'X C O D E ! (rev 2) ← T(ins(4,"!"), ins(0,"X")) = ins(5,"!")',
            bob: 'X C O D E !',
            note: 'На сервер приходит insert(4, "!") с base_rev=0. Так как rev 1 вставил 1 символ левее позиции 4, OT сдвигает индекс: 4 → 5. Без OT "!" попал бы перед "E" ("XCOD!E").'
          },
          {
            label: 'Шаг 4 · Полная сходимость (rev 2)',
            alice: 'X C O D E ! (rev 2)',
            server: 'X C O D E ! (rev 2)',
            bob: 'X C O D E ! (rev 2)',
            note: 'Алиса получает трансформированную insert(5, "!"), Боб получает insert(0, "X") и ack rev 2. Все три узла сошлись к "XCODE!".'
          }
        ],
        crdt: [
          {
            label: 'Шаг 0 · Начальный RGA-список (у каждого символа свой ID)',
            alice: '[C@1] [O@2] [D@3] [E@4]',
            server: 'Сеть / P2P (координатор не обязателен)',
            bob: '[C@1] [O@2] [D@3] [E@4]',
            note: 'Вместо числовых индексов каждый символ имеет глобальный ID (clock, site). Начало документа — виртуальный корень HEAD@0.'
          },
          {
            label: 'Шаг 1 · Локальные вставки со ссылкой на родителя',
            alice: '[X@5A after HEAD@0] [C@1] [O@2] [D@3] [E@4]',
            server: 'В пути: ins(X@5A after HEAD@0) и ins(!@5B after E@4)',
            bob: '[C@1] [O@2] [D@3] [E@4] [!@5B after E@4]',
            note: 'Алиса привязывает X@5A после HEAD@0. Боб привязывает !@5B после E@4. Числовые индексы вообще не участвуют в протоколе.'
          },
          {
            label: 'Шаг 2 · Обмен операциями в любом порядке',
            alice: '[X@5A] [C@1] [O@2] [D@3] [E@4] [!@5B]',
            server: 'Операции коммутативны: порядок доставки не важен',
            bob: '[X@5A] [C@1] [O@2] [D@3] [E@4] [!@5B]',
            note: 'Алиса вставляет !@5B сразу после узла с ID E@4, Боб вставляет X@5A сразу после HEAD@0. Никакой трансформации индексов не требуется.'
          },
          {
            label: 'Шаг 3 · Сходимость без центрального сервера',
            alice: 'X C O D E !',
            server: 'X C O D E ! (идентично при любой топологии сети)',
            bob: 'X C O D E !',
            note: 'Оба клиента получили одинаковый текст "XCODE!", даже если операции пришли в обратном порядке или через офлайн-синхронизацию.'
          }
        ]
      },
      samePos: {
        title: 'Одновременная вставка в одну и ту же позицию',
        ot: [
          {
            label: 'Шаг 0 · Исходное состояние (rev 0)',
            alice: 'C O D E',
            server: 'C O D E (rev 0)',
            bob: 'C O D E',
            note: 'Оба ставят курсор после буквы "O" (pos = 2).'
          },
          {
            label: 'Шаг 1 · Конфликт в точке pos = 2',
            alice: 'C O [A] D E  ← insert(2, "A")',
            server: 'C O D E (rev 0)',
            bob: 'C O [B] D E  ← insert(2, "B")',
            note: 'Алиса печатает "A" в pos=2, Боб одновременно печатает "B" в pos=2.'
          },
          {
            label: 'Шаг 2 · Сервер задаёт tie-breaker порядком прихода',
            alice: 'C O A D E (ack rev 1)',
            server: 'C O A B D E (rev 2) ← ins(2,"B") → ins(3,"B")',
            bob: 'C O B D E (получает ins(2,"A"))',
            note: 'Сервер принял "A" первым (rev 1). Когда пришла "B" на ту же позицию 2, правило tie-breaker сдвигает "B" вправо (pos=3). На стороне Боба пришедшая "A" остаётся на pos=2, сдвигая его локальную "B" на pos=3.'
          },
          {
            label: 'Шаг 3 · Единый результат (rev 2)',
            alice: 'C O A B D E (rev 2)',
            server: 'C O A B D E (rev 2)',
            bob: 'C O A B D E (rev 2)',
            note: 'Порядок "AB" зафиксирован единым сервером. Оба клиента видят "COABDE".'
          }
        ],
        crdt: [
          {
            label: 'Шаг 0 · Исходный RGA-список',
            alice: '[C@1] [O@2] [D@3] [E@4]',
            server: 'Без сервера',
            bob: '[C@1] [O@2] [D@3] [E@4]',
            note: 'Оба клиента вставляют новый символ с одним и тем же родителем O@2.'
          },
          {
            label: 'Шаг 1 · Два потомка у одного родителя O@2',
            alice: 'ins(A, id=(5, Alice), after=O@2)',
            server: 'Конфликт: оба ссылаются на O@2 с одинаковым clock=5',
            bob: 'ins(B, id=(5, Bob), after=O@2)',
            note: 'У обеих вставок один родитель O@2 и один Lamport clock = 5. Разрешение зависит от детерминированного сравнения site_id.'
          },
          {
            label: 'Шаг 2 · Детерминированное правило сортировки ID',
            alice: '[C@1] [O@2] [B@(5,Bob)] [A@(5,Alice)] [D@3] [E@4]',
            server: 'Правило RGA: больший (clock, site_id) идёт левее → "Bob" > "Alice"',
            bob: '[C@1] [O@2] [B@(5,Bob)] [A@(5,Alice)] [D@3] [E@4]',
            note: 'И Алиса, и Боб независимо сравнивают (5, "Bob") > (5, "Alice") и ставят B перед A без участия сервера.'
          },
          {
            label: 'Шаг 3 · Сходимость к "COBADE"',
            alice: 'C O B A D E',
            server: 'C O B A D E (100% детерминизм)',
            bob: 'C O B A D E',
            note: 'Важный нюанс: если Алиса и Боб печатают целые слова в одну точку, алгоритм YATA/Fugue гарантирует, что слова не перемешаются побуквенно.'
          }
        ]
      },
      delInsert: {
        title: 'Удаление символа и параллельная вставка рядом',
        ot: [
          {
            label: 'Шаг 0 · Исходное состояние (rev 0)',
            alice: 'C O D E',
            server: 'C O D E (rev 0)',
            bob: 'C O D E',
            note: 'Алиса собирается удалить "O" (pos=1), а Боб — вставить "S" после "D" (pos=3).'
          },
          {
            label: 'Шаг 1 · Локальные операции',
            alice: 'C D E  ← delete(1, len=1)',
            server: 'C O D E (rev 0)',
            bob: 'C O D S E  ← insert(3, "S")',
            note: 'Алиса удаляет символ на индексе 1 ("O"). Боб вставляет "S" на индекс 3 (между "D" и "E").'
          },
          {
            label: 'Шаг 2 · Трансформация вставки против удаления',
            alice: 'C D E (ack rev 1)',
            server: 'C D S E (rev 2) ← T(ins(3,"S"), del(1,1)) = ins(2,"S")',
            bob: 'C D S E (получает del(1,1))',
            note: 'Так как rev 1 удалил 1 символ левее позиции 3, OT уменьшает индекс вставки Боба: 3 → 2. "S" встаёт точно между "D" и "E".'
          },
          {
            label: 'Шаг 3 · Сходимость без мусора в памяти',
            alice: 'C D S E (rev 2)',
            server: 'C D S E (rev 2)',
            bob: 'C D S E (rev 2)',
            note: 'Удалённая буква "O" физически исчезла из состояния документа — никаких tombstones хранить не нужно.'
          }
        ],
        crdt: [
          {
            label: 'Шаг 0 · Исходный RGA-список',
            alice: '[C@1] [O@2] [D@3] [E@4]',
            server: 'Без сервера',
            bob: '[C@1] [O@2] [D@3] [E@4]',
            note: 'Алиса удаляет O@2, Боб вставляет S@5B после O@2 или D@3 — разберём сложный случай: вставка S@5B после удалённого O@2!'
          },
          {
            label: 'Шаг 1 · Удаление помечает узел как Tombstone',
            alice: '[C@1] [†O@2] [D@3] [E@4]  ← delete(O@2)',
            server: 'O@2 не удаляется физически, а получает флаг deleted=true',
            bob: '[C@1] [O@2] [S@5B after O@2] [D@3] [E@4]',
            note: 'Боб (ещё не зная об удалении) привязал S@5B к родителю O@2. Если бы Алиса физически стёрла O@2, она не знала бы, куда вставить S@5B.'
          },
          {
            label: 'Шаг 2 · Tombstone спасает точку привязки',
            alice: '[C@1] [†O@2] [S@5B] [D@3] [E@4] → рендер: C S D E',
            server: '†O@2 скрыт при отображении, но остаётся якорем в структуре',
            bob: '[C@1] [†O@2] [S@5B] [D@3] [E@4] → рендер: C S D E',
            note: 'Благодаря надгробию †O@2 оба клиента точно знают позицию S@5B. Обратная сторона: память под †O@2 занята, пока не пройдёт безопасная сборка мусора.'
          }
        ]
      }
    };

    let simMode = 'ot';
    let simScenario = 'diffPos';
    let simStep = 0;

    const stageEl = rootEl.querySelector('#simStage');
    const stepCounterEl = rootEl.querySelector('#simStepCounter');
    const modeBadgeEl = rootEl.querySelector('#simModeBadge');
    const prevBtn = rootEl.querySelector('#simPrevBtn');
    const nextBtn = rootEl.querySelector('#simNextBtn');
    const resetBtn = rootEl.querySelector('#simResetBtn');

    function renderSim() {
      if (!stageEl) return;
      const steps = scenarios[simScenario][simMode];
      if (simStep >= steps.length) simStep = steps.length - 1;
      if (simStep < 0) simStep = 0;
      const cur = steps[simStep];

      modeBadgeEl.textContent = simMode === 'ot' ? 'Режим: OT' : 'Режим: CRDT (RGA)';
      stepCounterEl.textContent = `Шаг ${simStep + 1} из ${steps.length} · ${scenarios[simScenario].title}`;

      stageEl.innerHTML = `
        <div style="font-weight: 700; font-size: 14.5px; margin-bottom: 12px; color: var(--accent);">${cur.label}</div>
        <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px;">
          <div style="padding: 12px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border);">
            <div class="inspector-cell-label" style="color: var(--emerald);">Алиса (Клиент A)</div>
            <div class="mono" style="font-size: 13px; word-break: break-word;">${cur.alice}</div>
          </div>
          <div style="padding: 12px; border-radius: 8px; background: var(--surface); border: 1px solid var(--accent-border);">
            <div class="inspector-cell-label" style="color: var(--accent);">${simMode === 'ot' ? 'Сервер (OT Actor)' : 'Сеть / P2P'}</div>
            <div class="mono" style="font-size: 13px; word-break: break-word;">${cur.server}</div>
          </div>
          <div style="padding: 12px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border);">
            <div class="inspector-cell-label" style="color: var(--violet);">Боб (Клиент B)</div>
            <div class="mono" style="font-size: 13px; word-break: break-word;">${cur.bob}</div>
          </div>
        </div>
        <div style="font-size: 13.5px; color: var(--text-secondary); padding-top: 8px; border-top: 1px solid var(--border);">${cur.note}</div>
      `;

      prevBtn.disabled = simStep === 0;
      nextBtn.disabled = simStep === steps.length - 1;
    }

    rootEl.querySelectorAll('#simModeTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        simMode = btn.dataset.mode;
        simStep = 0;
        rootEl.querySelectorAll('#simModeTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderSim();
      });
    });

    rootEl.querySelectorAll('#simScenarioBtns .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        simScenario = btn.dataset.scenario;
        simStep = 0;
        renderSim();
      });
    });

    if (prevBtn) prevBtn.addEventListener('click', () => { simStep -= 1; renderSim(); });
    if (nextBtn) nextBtn.addEventListener('click', () => { simStep += 1; renderSim(); });
    if (resetBtn) resetBtn.addEventListener('click', () => { simStep = 0; renderSim(); });
    renderSim();

    /* 3. Accordion */
    rootEl.querySelectorAll('#docsTraps .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 4. Level Tabs */
    const lvlWidget = rootEl.querySelector('#docsLevels');
    if (lvlWidget) {
      const btns = lvlWidget.querySelectorAll('.tab-btn');
      const panels = lvlWidget.querySelectorAll('.tab-panel');
      btns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.tab;
          btns.forEach((b) => b.classList.toggle('active', b === btn));
          panels.forEach((p) => p.classList.toggle('active', p.dataset.panel === id));
        });
      });
    }

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Почему в Google Docs (протокол Jupiter OT) все правки одного документа идут через единый Room Actor?',
        options: [
          'Единый сервер задаёт линейный порядок ревизий и снимает необходимость сложного свойства TP2, гарантируя сходимость только на базе TP1',
          'Чтобы сократить размер JSON в WebSocket',
          'Потому что браузеры не умеют общаться по WebSocket с несколькими серверами',
          'Чтобы хранить весь текст документа в PostgreSQL без лога'
        ],
        answer: 0,
        explanation: 'Децентрализованный OT без единого порядка требует доказательства свойства TP2, которое крайне сложно реализовать без ошибок. Центральный Room Actor сводит задачу к парным трансформациям TP1.'
      },
      {
        q: '2. Зачем клиент в Google OT держит не более одной неподтверждённой операции в полёте, а остальные складывает в локальный буфер?',
        options: [
          'Чтобы экономить заряд батареи ноутбука',
          'Потому что TCP не позволяет отправлять два пакета подряд',
          'Чтобы упростить пространство состояний трансформации и агрегировать (compose) быстрый ввод пользователя в один компактный пакет за RTT',
          'Чтобы заблокировать ввод других пользователей, пока не пришёл ack'
        ],
        answer: 2,
        explanation: 'Ограничение «1 операция в полёте + буфер» резко упрощает логику трансформации на клиенте и снижает число сетевых пакетов при быстрой печати без ухудшения локального отклика.'
      },
      {
        q: '3. Зачем текстовые CRDT (RGA / YATA) хранят удалённые символы в виде tombstones (надгробий)?',
        options: [
          'Чтобы можно было бесплатно восстановить документ из корзины',
          'Потому что в JavaScript нельзя удалять элементы из массива',
          'Чтобы ускорить шифрование текста',
          'Потому что запоздавшая операция от другого клиента может сослаться на удалённый символ как на родителя для новой вставки'
        ],
        answer: 3,
        explanation: 'В CRDT позиция вставки привязана к ID соседнего символа. Если физически стереть удалённый узел, пока в сети или в офлайне ещё могут прийти ссылки на него, граф документа нарушится.'
      },
      {
        q: '4. В документе с публичной ссылкой внезапно оказалось 8 000 зрителей и 3 редактора. Что станет узким местом, если всех подключить к Room Actor одинаково?',
        options: [
          'Диск Operation Log',
          'CPU и исходящий трафик Room Actor на fan-out операций и особенно событий перемещения курсоров',
          'Генерация UUID для операций',
          'Объём S3 под снимки'
        ],
        answer: 1,
        explanation: 'Fan-out 8 000 получателям на каждое событие положит актор. Решение — отделить read-only зрителей в отдельный слой раздачи, отключить для них курсоры и батчить обновления раз в несколько секунд.'
      },
      {
        q: '5. Пользователя удалили из списка доступа к конфиденциальному документу, но у него уже открыта вкладка с живым WebSocket. Как закрыть утечку?',
        options: [
          'Ждать, пока пользователь сам обновит страницу',
          'Проверять таблицу ACL в PostgreSQL на каждый символ ввода',
          'Подписать WS-шлюз и Room Actor на поток событий отзыва прав от ACL-сервиса и немедленно обрывать сессию',
          'Отключить WebSocket и перейти на HTTP polling раз в минуту'
        ],
        answer: 2,
        explanation: 'Поход в БД на каждую клавишу убьёт задержку, а ожидание перезагрузки страницы недопустимо по безопасности. Push-инвалидация прав в шлюзы решает задачу за доли секунды.'
      },
      {
        q: '6. Как защититься от ситуации, когда старый «зависший» Room Actor очнулся после GC-паузы и пытается записать операцию поверх нового владельца документа?',
        options: [
          'Использовать fencing token (номер эпохи) и условную запись (CAS) в Operation Log по уникальному ключу (doc_id, revision)',
          'Увеличить таймаут health check до 10 минут',
          'Переключиться на UDP вместо WebSocket',
          'Разрешить двум акторам писать одновременно и сливать потом кроном'
        ],
        answer: 0,
        explanation: 'Fencing token и уникальное ограничение (doc_id, revision) в хранилище гарантируют, что старый актор-зомби физически не сможет повредить линейную историю операций.'
      }
    ];

    const quizContainer = rootEl.querySelector('#docsQuizContainer');
    const quizReset = rootEl.querySelector('#docsQuizReset');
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

    if (quizReset) {
      quizReset.addEventListener('click', () => {
        Object.keys(answers).forEach((k) => delete answers[k]);
        renderQuiz();
        if (helpers && helpers.showToast) helpers.showToast('Тест сброшен');
      });
    }
    renderQuiz();

    /* 6. Practice Notes */
    const notesBtn = rootEl.querySelector('#practiceNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const toggle = document.getElementById('notesToggleBtn');
        if (toggle) toggle.click();
      });
    }
  }
};
