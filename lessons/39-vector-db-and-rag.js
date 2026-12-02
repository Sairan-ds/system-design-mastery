window.SD_LESSONS['39-vector-db-and-rag'] = {
  lead: 'Поиск по векторам решает задачу семантической близости, но на миллионах документов ломается о память HNSW, фильтрацию по правам доступа, устаревшие чанки и отсутствие измеримых метрик качества.',
  html: `
    <section class="lesson-section">
      <h2 id="why-ann">Почему точный поиск не масштабируется и как устроен ANN</h2>
      <p>Модель эмбеддингов превращает фрагмент текста в плотный вектор из 768, 1536 или 3072 чисел с плавающей точкой. Семантическую близость между запросом и документом измеряют косинусным сходством, скалярным произведением (dot product) или евклидовым расстоянием L2.</p>
      <p>Точный поиск перебором (flat / brute-force scan) считает расстояние до каждого вектора в коллекции. На 50 000 векторов размерности 1536 (FP32) это около 300 МБ данных: при пропускной способности памяти 50 ГБ/с скан занимает ~6 мс на одном ядре. На 50 миллионах векторов объём вырастает до 307 ГБ, и один запрос требует нескольких секунд сканирования всей памяти. При нагрузке 500 QPS такой подход физически невозможен.</p>
      <p>Поэтому в продакшене применяют алгоритмы приближённого поиска ближайших соседей (Approximate Nearest Neighbor, ANN). Вы сознательно отдаёте 1–5% полноты (Recall@k), чтобы сократить время поиска с секунд до 5–20 миллисекунд.</p>

      <h3>HNSW против IVF-PQ: граф против кластеров</h3>
      <p>На практике доминируют два семейства индексов и дисковый гибрид DiskANN (Vamana). Выбор между ними определяет счёт за оперативную память и поведение при обновлениях.</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Индекс</th>
              <th>Как ищет</th>
              <th>Память на 10M × 1536d (FP32)</th>
              <th>Типичный p99 / Recall@10</th>
              <th>Слабое место в продакшене</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Flat (Brute Force)</strong></td>
              <td>Линейный SIMD-проход по всем векторам</td>
              <td class="mono">~61 ГБ</td>
              <td class="mono">200–900 мс / 100%</td>
              <td>Линейный рост задержки от числа векторов.</td>
            </tr>
            <tr>
              <td><strong>HNSW</strong></td>
              <td>Многослойный граф близости: верхние слои дают длинные прыжки, нижний слой (layer 0) — локальный спуск</td>
              <td class="mono">~65–72 ГБ (вектора + рёбра <code>M</code>)</td>
              <td class="mono">3–15 мс / 95–99%</td>
              <td>Должен почти целиком лежать в RAM; удаления оставляют tombstones и деградируют граф.</td>
            </tr>
            <tr>
              <td><strong>IVF-Flat / IVF-PQ</strong></td>
              <td>Разбиение пространства на <code>nlist</code> кластеров (k-means); поиск идёт только в ближайших <code>nprobe</code> кластерах; PQ сжимает вектора в коды подпространств</td>
              <td class="mono">~4–8 ГБ (с PQ 64×8bit)</td>
              <td class="mono">8–30 мс / 82–93% (выше с переранжированием сырых векторов)</td>
              <td>Нужна перетренировка центроидов при дрейфе данных; сильная потеря recall без rescoring.</td>
            </tr>
            <tr>
              <td><strong>DiskANN (Vamana)</strong></td>
              <td>Граф с низкой степенью вершин на NVMe SSD + сжатые PQ-вектора в RAM для навигации</td>
              <td class="mono">~6–10 ГБ RAM + ~65 ГБ NVMe</td>
              <td class="mono">10–35 мс / 93–97%</td>
              <td>Упирается в случайные IOPS SSD на высоком QPS; сложнее шардировать и реплицировать.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Квантизация: как срезать счёт за RAM в 4–32 раза</h3>
      <p>Хранить 1536 измерений в <code>float32</code> (4 байта на число = 6144 байта на вектор) на десятках миллионов чанков дорого. Векторные БД вроде Qdrant, Milvus, Vespa и pgvector используют три уровня сжатия:</p>
      <ul>
        <li><strong>Scalar Quantization (SQ8 / int8):</strong> переводит каждое число из 4 байт в 1 байт по квантилям распределения. Память падает в 4 раза, SIMD-вычисления ускоряются в 2–3 раза, а Recall@10 снижается меньше чем на 1–2%.</li>
        <li><strong>Product Quantization (PQ):</strong> режет вектор на <code>m</code> подвекторов (например, 96 блоков по 16 чисел) и заменяет каждый блок 1-байтным индексом ближайшего центроида из словаря на 256 кодов. Сжатие достигает 16–64×, но recall заметно проседает.</li>
        <li><strong>Binary Quantization (1-bit):</strong> оставляет только знак каждого измерения (1 бит на число — 192 байта вместо 6144 байт, сжатие 32×). Расстояние считается за десятки наносекунд через инструкцию процессора <code>POPCNT(a XOR b)</code>. Работает хорошо только на высокоразмерных моделях (от 1024d и выше) и обязательно требует этапа <strong>oversampling + rescoring</strong>: сначала по бинарным векторам в RAM достают 4×–10× кандидатов (например, top-100), затем читают исходные FP16/FP32 вектора с NVMe SSD и пересчитывают точный порядок top-10.</li>
      </ul>

      <div class="callout callout-staff">
        <div class="callout-title">Правило настройки HNSW</div>
        <p>У HNSW три главных ручки: <code>M</code> (число связей на узел, обычно 16–32), <code>efConstruction</code> (ширина поиска при вставке, 100–400) и <code>efSearch</code> (ширина луча при запросе, 32–256). Увеличение <code>M</code> навсегда раздувает RAM и время индексации, зато <code>efSearch</code> можно менять динамически на каждый запрос: отдавать <code>efSearch=64</code> для быстрых подсказок и <code>efSearch=200</code> для глубокого корпоративного поиска.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="hnsw-calculator">Калькулятор памяти HNSW и квантизации</h2>
      <p>В системном дизайне векторная база почти всегда упирается не в диск, а в оперативную память под граф и вектора. Подвигайте параметры ниже или выберите сценарий, чтобы оценить реальный размер кластера и понять, когда без квантизации и шардирования не обойтись.</p>

      <div class="widget-card" id="hnswCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Расчёт кластера HNSW: RAM, узлы и компромисс по Recall</div>
            <div class="widget-subtitle">Учитывает сырые вектора, квантизацию, граф HNSW (M × 2 × 4B на слое 0) и репликацию</div>
          </div>
          <span class="badge badge-accent">Интерактивный расчёт</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="hnswPresets">
            <button type="button" class="preset-btn" data-preset="kb">База знаний (2M чанков)</button>
            <button type="button" class="preset-btn" data-preset="enterprise">Enterprise RAG (25M)</button>
            <button type="button" class="preset-btn" data-preset="ecom">Каталог маркетплейса (80M)</button>
            <button type="button" class="preset-btn" data-preset="web">Веб-масштаб (250M)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="hnswCount">Число векторов (чанков)</label>
                <span class="calc-field-val" id="hnswCountVal"></span>
              </div>
              <input type="range" id="hnswCount" min="1" max="300" step="1" value="25" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="hnswDim">Размерность эмбеддинга (d)</label>
                <span class="calc-field-val" id="hnswDimVal"></span>
              </div>
              <input type="range" id="hnswDim" min="0" max="3" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="hnswM">Степень графа HNSW (M)</label>
                <span class="calc-field-val" id="hnswMVal"></span>
              </div>
              <input type="range" id="hnswM" min="8" max="64" step="8" value="16" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="hnswQuant">Квантизация векторов в RAM</label>
                <span class="calc-field-val" id="hnswQuantVal"></span>
              </div>
              <input type="range" id="hnswQuant" min="0" max="4" step="1" value="0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="hnswRf">Фактор репликации (RF)</label>
                <span class="calc-field-val" id="hnswRfVal"></span>
              </div>
              <input type="range" id="hnswRf" min="1" max="3" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="hnswPayload">Метаданные в памяти на вектор (байт)</label>
                <span class="calc-field-val" id="hnswPayloadVal"></span>
              </div>
              <input type="range" id="hnswPayload" min="64" max="1024" step="64" value="256" />
            </div>
          </div>

          <div class="calc-metrics" id="hnswMetrics"></div>
          <div class="calc-verdict" id="hnswVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="rag-architecture">Анатомия продакшен-RAG: гибридный поиск, RRF и реранкинг</h2>
      <p>Наивный прототип RAG («порезать PDF по 500 символов → сложить в векторную БД → взять top-5 → отправить в LLM») проваливается на первых же реальных запросах пользователей. Плотные эмбеддинги плохо ищут точные коды ошибок (<code>ERR_CONNECTION_REFUSED</code>), артикулы товаров (<code>SKU-99482A</code>), имена функций и редкие аббревиатуры. Лексический поиск (BM25), наоборот, находит точные токены, но слеп к синонимам и перефразированию.</p>
      <p>В продакшене строят <strong>двухстадийный гибридный конвейер</strong>. Нажмите на любой узел архитектуры ниже, чтобы изучить его бюджет задержки, сценарии отказа и защиту уровня Staff.</p>

      <div class="widget-card" id="ragDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Конвейер продакшен-RAG: Online Query Path и Offline Ingestion</div>
            <div class="widget-subtitle">Кликните по любому узлу схемы, чтобы увидеть бюджет времени и риски</div>
          </div>
          <span class="badge badge-emerald">Retrieval SLO: p99 &lt; 350 мс</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 300" role="img" aria-label="Схема гибридного RAG-пайплайна с индексацией и онлайн-поиском">
              <defs>
                <marker id="arrow-39" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <!-- Online path arrows -->
              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="108" y1="68" x2="142" y2="68" marker-end="url(#arrow-39)" />
                <path class="svg-arrow" d="M 250 56 L 288 38" marker-end="url(#arrow-39)" />
                <path class="svg-arrow" d="M 250 80 L 288 100" marker-end="url(#arrow-39)" />
                <path class="svg-arrow" d="M 412 38 L 450 58" marker-end="url(#arrow-39)" />
                <path class="svg-arrow" d="M 412 100 L 450 80" marker-end="url(#arrow-39)" />
                <line class="svg-arrow" x1="564" y1="68" x2="598" y2="68" marker-end="url(#arrow-39)" />
                <line class="svg-arrow" x1="712" y1="68" x2="740" y2="68" marker-end="url(#arrow-39)" />

                <!-- Offline ingestion arrows -->
                <line class="svg-arrow" x1="168" y1="234" x2="210" y2="234" marker-end="url(#arrow-39)" />
                <line class="svg-arrow" x1="342" y1="234" x2="384" y2="234" marker-end="url(#arrow-39)" />
                <path class="svg-arrow" d="M 460 202 L 460 156 L 352 156 L 352 132" marker-end="url(#arrow-39)" stroke-dasharray="4 4" />
                <path class="svg-arrow" d="M 476 202 L 476 168 L 548 168" marker-end="url(#arrow-39)" stroke-dasharray="4 4" />
              </g>

              <!-- Section Labels -->
              <text x="14" y="18" style="fill: var(--accent); font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;">ONLINE QUERY PATH</text>
              <text x="14" y="192" style="fill: var(--emerald); font-family: var(--font-mono); font-size: 10.5px; font-weight: 700;">OFFLINE / CDC INGESTION PIPELINE</text>

              <!-- Row 1 Online -->
              <g class="svg-node active" data-node="rewrite" tabindex="0">
                <rect x="12" y="34" width="96" height="68" rx="10" />
                <text class="node-label" x="60" y="62" text-anchor="middle">Query</text>
                <text class="node-sub" x="60" y="80" text-anchor="middle">Rewrite / ACL</text>
              </g>

              <g class="svg-node" data-node="router" tabindex="0">
                <rect x="144" y="34" width="106" height="68" rx="10" />
                <text class="node-label" x="197" y="62" text-anchor="middle">Embed + Route</text>
                <text class="node-sub" x="197" y="80" text-anchor="middle">15–35 мс</text>
              </g>

              <g class="svg-node" data-node="dense" tabindex="0">
                <rect x="290" y="8" width="122" height="54" rx="10" />
                <text class="node-label" x="351" y="32" text-anchor="middle">Dense ANN</text>
                <text class="node-sub" x="351" y="49" text-anchor="middle">HNSW + Pre-ACL</text>
              </g>

              <g class="svg-node" data-node="bm25" tabindex="0">
                <rect x="290" y="74" width="122" height="54" rx="10" />
                <text class="node-label" x="351" y="98" text-anchor="middle">Lexical BM25</text>
                <text class="node-sub" x="351" y="115" text-anchor="middle">Точные токены</text>
              </g>

              <g class="svg-node" data-node="rrf" tabindex="0">
                <rect x="452" y="34" width="112" height="68" rx="10" />
                <text class="node-label" x="508" y="62" text-anchor="middle">RRF Fusion</text>
                <text class="node-sub" x="508" y="80" text-anchor="middle">Top-100 → Top-40</text>
              </g>

              <g class="svg-node" data-node="reranker" tabindex="0">
                <rect x="600" y="34" width="112" height="68" rx="10" />
                <text class="node-label" x="656" y="62" text-anchor="middle">Reranker</text>
                <text class="node-sub" x="656" y="80" text-anchor="middle">Cross-Enc 50–120мс</text>
              </g>

              <g class="svg-node" data-node="llm" tabindex="0">
                <rect x="742" y="34" width="86" height="68" rx="10" />
                <text class="node-label" x="785" y="62" text-anchor="middle">LLM</text>
                <text class="node-sub" x="785" y="80" text-anchor="middle">Top-6 + Cite</text>
              </g>

              <!-- Row 2 Ingestion -->
              <g class="svg-node" data-node="cdc" tabindex="0">
                <rect x="12" y="204" width="156" height="60" rx="10" />
                <text class="node-label" x="90" y="230" text-anchor="middle">CDC / Connectors</text>
                <text class="node-sub" x="90" y="248" text-anchor="middle">Hash diff + ACL sync</text>
              </g>

              <g class="svg-node" data-node="chunker" tabindex="0">
                <rect x="212" y="204" width="130" height="60" rx="10" />
                <text class="node-label" x="277" y="230" text-anchor="middle">Parser &amp; Chunker</text>
                <text class="node-sub" x="277" y="248" text-anchor="middle">Structure + Parent ID</text>
              </g>

              <g class="svg-node" data-node="indexer" tabindex="0">
                <rect x="386" y="204" width="142" height="60" rx="10" />
                <text class="node-label" x="457" y="230" text-anchor="middle">Batch Indexer</text>
                <text class="node-sub" x="457" y="248" text-anchor="middle">Upsert + Soft-Delete</text>
              </g>

              <g class="svg-node" data-node="eval" tabindex="0">
                <rect x="550" y="142" width="148" height="58" rx="10" />
                <text class="node-label" x="624" y="168" text-anchor="middle">Eval &amp; Telemetry</text>
                <text class="node-sub" x="624" y="185" text-anchor="middle">Recall@k / Faithfulness</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="ragInspector"></div>
        </div>
      </div>

      <h3>Как склеить BM25 и вектора: Reciprocal Rank Fusion (RRF)</h3>
      <p>У BM25 оценка может быть 14.8, а у косинусного сходства — 0.78. Складывать их напрямую с весами хрупко: распределение скоров меняется при каждом обновлении корпуса и модели эмбеддингов. <strong>Reciprocal Rank Fusion (RRF)</strong> обходит несовместимость шкал, работая только с рангами документов в каждом списке:</p>
      <pre><code>RRF_score(doc) = Σ  1 / (k + rank_i(doc))   // обычно k = 60

Пример для документа D (1-е место в Dense, 4-е в BM25):
score(D) = 1/(60+1) + 1/(60+4) = 0.01639 + 0.01563 = 0.03202

Документ E (2-е место в Dense, не попал в BM25):
score(E) = 1/(60+2) = 0.01613</code></pre>
      <p>Константа <code>k = 60</code> сглаживает разрыв между первым и пятым местом, поэтому документы, поддержанные обоими поисковиками, стабильно выходят наверх. После RRF топ-30–50 кандидатов пропускают через <strong>Cross-Encoder Reranker</strong> (например, BGE-Reranker или Cohere Rerank): в отличие от би-энкодера, он читает запрос и текст чанка совместно через полный механизм внимания (cross-attention) и выдаёт точный топ-5–8 для промпта LLM.</p>
    </section>

    <section class="lesson-section">
      <h2 id="filtering-acl">Фильтрация по метаданным и права доступа (ACL)</h2>
      <p>В корпоративном поиске утечка одного чужого документа (зарплатной ведомости или M&A-плана) в ответ ассистента — инцидент безопасности класса Sev-0. Нельзя «попросить LLM не показывать секретные данные»: модель увидела их в контексте и может пересказать. Фильтрация по правам доступа обязана происходить на уровне поиска.</p>
      <p>Здесь возникает классический конфликт между фильтрами и графом HNSW. Существует три стратегии:</p>
      <ol>
        <li><strong>Post-filtering (сначала ANN, потом фильтр):</strong> граф возвращает top-50 ближайших векторов, затем код отбрасывает чужие документы. Если пользователю доступно лишь 0,5% корпоративной базы, среди top-50 может остаться <strong>ноль</strong> разрешённых чанков, хотя нужные документы есть.</li>
        <li><strong>Pre-filtering (сначала фильтр, потом поиск):</strong> строится битовая маска (Roaring Bitmap) разрешённых ID. Если после фильтрации осталось мало векторов (например, < 10 000), проще и точнее сделать линейный SIMD-скан только по ним. Если осталось 500 000, граф HNSW теряет связность: при обходе приходится прыгать через «закрытые» вершины, что резко снижает recall.</li>
        <li><strong>Single-stage Filtered HNSW (ACORN / фильтр внутри обхода):</strong> движок (Qdrant, Vespa, Lucene) проверяет битовую маску прямо во время шага по графу, а при низкой селективности фильтра автоматически расширяет рёбра (добавочные связи для подграфов фильтров) или переключается на brute-force по отфильтрованному подмножеству.</li>
      </ol>

      <div class="callout callout-trap">
        <div class="callout-title">Ловушка синхронизации ACL</div>
        <p>Если в чанке векторной БД зашит список <code>allowed_user_ids</code>, то добавление одного нового сотрудника в группу «Engineering» потребует переписать 2 миллиона чанков. Храните в метаданных индекса <code>acl_group_ids</code> и <code>tenant_id</code>, а на время запроса подтягивайте актуальный список групп пользователя из сервиса авторизации (Zanzibar / ReBAC / IdP кэш с коротким TTL). Для крупных B2B-клиентов дополнительно изолируйте данные физически через отдельный шард или коллекцию по <code>tenant_id</code>.</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="ingestion-eval">Чанкинг, обновление индекса и оценка качества (Eval)</h2>
      <p>Качество RAG на 70% определяется подготовкой данных до этапа LLM. Три инженерных решения, которые отличают рабочую систему от демо:</p>
      <ul>
        <li><strong>Структурный чанкинг и Parent-Child Retrieval:</strong> режьте документы по заголовкам Markdown, разделам HTML, AST-узлам кода и границам таблиц, а не по жёсткому числу символов. Для точного поиска индексируйте мелкие дочерние чанки (200–350 токенов) с приписанным заголовком документа и пути раздела (Contextual Retrieval), а в LLM передавайте родительский блок (800–1200 токенов), чтобы модель не теряла соседние условия и исключения.</li>
        <li><strong>Инкрементальное обновление без дублей и «зомби-чанков»:</strong> храните детерминированный ключ <code>(doc_id, chunk_hash, version)</code>. Когда документ обновляется, конвейер через CDC вычисляет новые чанки, вставляет их с <code>version + 1</code>, атомарно обновляет указатель активной версии и помечает старые чанки к удалению. Раз в сутки или при доле удалений выше 15–20% запускайте фоновую компакцию сегментов, чтобы вычистить tombstones из графа HNSW.</li>
        <li><strong>Измеримые регрессии вместо «посмотрели глазами»:</strong> разделяйте метрики поиска и генерации. Для ретривера собирайте золотой датасет (200–1000 пар «вопрос → ожидаемые <code>doc_id</code>») и прогоняйте в CI метрики <strong>Recall@k</strong>, <strong>MRR</strong> и <strong>nDCG@10</strong>. Для ответа LLM измеряйте <strong>Faithfulness</strong> (какая доля утверждений ответа подтверждена переданным контекстом, без выдумок) и <strong>Answer Relevance</strong> через LLM-as-a-Judge с калибровкой на человеческих оценках.</li>
      </ul>

      <div class="widget-card" id="ragLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: корпоративный RAG-поиск по Confluence, Jira и Google Drive (30M документов, 50K сотрудников)</div>
          </div>
          <span class="badge badge-violet">Интервью: Enterprise RAG</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> крон раз в сутки выкачивает все документы, режет текст кусками по 1000 символов с перекрытием 100, прогоняет через OpenAI Embeddings и пишет в Pinecone/pgvector. При вопросе пользователя делает поиск top-5 по косинусному сходству и отправляет чанки в LLM.</p>
            <p><strong>Что сломается:</strong> суточный крон пересчитывает 30M документов впустую и тратит десятки тысяч долларов; права доступа не учтены — стажёр увидит закрытый HR-документ; точные номера тикетов вроде <code>INC-4821</code> не находятся по эмбеддингам.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> прототип выходного дня. Нет инкрементальной синхронизации, безопасности и гибридного поиска.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> коннекторы слушают вебхуки и CDC-изменения источников, сохраняют хэш контента и обновляют только изменённые чанки. Поиск гибридный: BM25 в Elasticsearch + HNSW в Qdrant, склейка через RRF и переранжирование Cross-Encoder. В метаданных чанка лежат группы доступа, фильтрация идёт до выдачи в LLM.</p>
            <p><strong>Сильные стороны:</strong> закрыты точные совпадения, есть реранкер, инкрементальная индексация и базовая модель прав.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> сильный Senior. Но не разобраны расчёт RAM/квантизация, деградация HNSW при жёстких ACL-фильтрах, миграция модели эмбеддингов и контур оценки качества.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Считает экономику памяти и квантизацию.</strong> 30M документов × ~6 чанков = 180M векторов (1536d). В FP32 это >1,1 ТБ только сырых векторов без репликации. Переводит индекс на SQ8 или Binary Quantization в RAM + rescoring по FP16 с NVMe SSD, снижая расход памяти в 4–16× при сохранении Recall@10 > 95%.</p>
            <p><strong>2. Проектирует ACL без утечек и деградации HNSW.</strong> Индексирует <code>acl_group_ids</code> и <code>tenant_id</code>, синхронизирует членство групп отдельным быстрым потоком (ReBAC/Zanzibar). При селективности фильтра < 2% движок переключается с обхода графа на SIMD brute-force по Roaring Bitmap. После ретривера делает повторную проверку актуальных прав (live authz check) на top-20 ID, чтобы исключить окно устаревания прав.</p>
            <p><strong>3. Продумывает жизненный цикл модели эмбеддингов и Eval.</strong> Каждая коллекция привязана к версии модели (<code>emb_v2</code>); переезд на новую модель идёт через dual-write и теневой индекс с канареечной проверкой Recall@10 и Faithfulness на золотом датасете. На случай деградации реранкера заложен fallback на RRF top-8 в рамках жёсткого бюджета 350 мс.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> уровень Staff+. Архитектура опирается на расчёт памяти, закрывает security-гонки в ACL и умеет безопасно эволюционировать.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 производственных ловушек векторных БД и RAG</h2>
      <p>Эти отказы почти никогда не видны на тестовом наборе из тысячи документов, но регулярно выстреливают после запуска на живых пользователях.</p>

      <div class="accordion-list" id="ragTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Пустая выдача из-за Post-Filtering при строгом фильтре</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> пользователь ищет документ в маленьком проекте (0,2% от всей базы). Векторный поиск возвращает top-50 глобальных ближайших чанков, пост-фильтр выкидывает все 50 как чужие, ассистент отвечает «информация не найдена».</p>
            <p><strong>Защита:</strong> используйте встроенную фильтрацию внутри обхода HNSW (filtered search) и шардирование по <code>tenant_id</code> / крупным пространствам, с автоматическим переключением на точный скан при малой мощности отфильтрованного множества.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Утечка прав через семантический кэш ответов</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> финансовый директор спрашивает «какой план бонусов на Q4?», ответ сохраняется в общий семантический кэш. Через 5 минут рядовой сотрудник задаёт тот же вопрос и получает готовый ответ из кэша в обход ACL.</p>
            <p><strong>Защита:</strong> либо кэшируйте только публичную базу знаний без персональных ACL, либо включайте в ключ кэша канонический хэш набора разрешённых групп пользователя и валидируйте права на все цитируемые <code>doc_id</code> до выдачи из кэша.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Деградация графа HNSW от частых обновлений и удалений</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> HNSW плохо переносит удаление узлов in-place — движки ставят мягкую метку удаления (tombstone). Через несколько месяцев активного редактирования 35% вершин графа мертвы: память занята, переходы по рёбрам обрываются, p99 растёт в 2–3 раза, а recall падает.</p>
            <p><strong>Защита:</strong> храните данные в неизменяемых сегментах (как в Lucene/Qdrant), мониторьте долю удалённых векторов и настраивайте фоновую компакцию/перестройку сегмента при пороге 15–20% tombstones.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Смена модели эмбеддингов ломает весь индекс</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> вектора из разных моделей (и даже разных версий одной модели) лежат в несовместимых пространствах. Нельзя дописывать новые документы эмбеддингом v3 в индекс со старыми векторами v2 — косинусные расстояния потеряют смысл.</p>
            <p><strong>Защита:</strong> версионируйте коллекции по идентификатору модели, закладывайте пайплайн фонового бэкфилла в новую коллекцию + dual-write новых изменений, и переключайте трафик чтения только после сверки Recall@k.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Разрезанные таблицы и потеря контекста чанка</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> чанк содержит строку «Лимит: 500 000 ₽», но заголовок таблицы «Тариф Enterprise (только для юрлиц)» остался в предыдущем чанке. LLM уверенно называет этот лимит для бесплатного тарифа.</p>
            <p><strong>Защита:</strong> сохраняйте таблицы целыми или повторяйте шапку таблицы в каждом фрагменте, добавляйте в начало чанка иерархический контекст (<code>Документ &gt; Раздел &gt; Подраздел</code>) и используйте схему Parent-Child retrieval.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Ложное спокойствие при оценке только генерации</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> команда неделю меняет системный промпт и переходит на дорогую модель, но ответы всё равно галлюцинируют. Проверка показывает, что нужный чанк вообще не попадает в top-10 (Recall@10 = 58%).</p>
            <p><strong>Защита:</strong> всегда измеряйте ретривер отдельно от LLM. Пока Recall@10 ретривера не поднят выше 90–95% (через чанкинг, гибрид BM25+Dense и реранкер), тюнинг промпта не даст устойчивого результата.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по векторному поиску и RAG</h2>
      <p>Разберите шесть практических ситуаций с ограничениями по памяти, безопасности и качеству.</p>

      <div class="widget-card" id="ragQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: Векторные БД и RAG</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ragQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="ragQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и спроектируйте RAG для технической поддержки SaaS-платформы на 15 млн документов (тикеты, документация, спецификации API) с 2 000 изолированных компаний-клиентов:</p>
      <ol>
        <li>Посчитайте объём RAM под HNSW в FP32, SQ8 и Binary + NVMe rescoring для 45M чанков размерности 1536 (<code>M = 16</code>, <code>RF = 2</code>).</li>
        <li>Как вы организуете изоляцию по <code>tenant_id</code>, чтобы один крупный клиент на 5M документов и 1 500 мелких клиентов по 2 000 документов не мешали друг другу?</li>
        <li>Что произойдёт с задержкой p99, если сервис Cross-Encoder Reranker начнёт отвечать 800 мс? Опишите таймаут и план деградации.</li>
        <li>Какие три метрики вы положите в автоматический CI-гейт перед выкатом нового чанкера или модели эмбеддингов?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Yu. A. Malkov, D. A. Yashunin — «Efficient and robust approximate nearest neighbor search using Hierarchical Navigable Small World graphs» (IEEE TPAMI, 2018)</strong> — оригинальное описание HNSW и анализ параметров <code>M</code>, <code>efConstruction</code>, <code>efSearch</code>.</li>
        <li><strong>G. V. Cormack, C. L. A. Clarke, S. Buettcher — «Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods» (SIGIR, 2009)</strong> — математика и обоснование RRF для слияния поисковых выдач.</li>
        <li><strong>Qdrant / Pinecone / Vespa Architecture Documentation</strong> — детали фильтрации в HNSW, бинарной квантизации с oversampling + rescoring и сегментной компакции.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. HNSW RAM & Quantization Calculator */
    const dims = [384, 768, 1536, 3072];
    const quants = [
      { name: 'FP32 (без сжатия)', bytesPerDim: 4, recallNote: 'Базовый Recall (~98%)', factor: '1×' },
      { name: 'FP16 (half)', bytesPerDim: 2, recallNote: 'Потеря < 0.1% Recall', factor: '2×' },
      { name: 'SQ8 (int8 scalar)', bytesPerDim: 1, recallNote: 'Потеря ~0.5–1.5% Recall', factor: '4×' },
      { name: 'PQ (64 субвектора)', bytesPerDim: 0.0625, recallNote: 'Потеря 5–12% (нужен rescoring)', factor: '16–64×' },
      { name: 'Binary (1-bit)', bytesPerDim: 0.125, recallNote: 'Обязателен oversampling 4× + SSD rescoring', factor: '32×' }
    ];

    const presets = {
      kb: { count: 2, dimIdx: 2, m: 16, quantIdx: 0, rf: 2, payload: 256 },
      enterprise: { count: 25, dimIdx: 2, m: 16, quantIdx: 2, rf: 2, payload: 256 },
      ecom: { count: 80, dimIdx: 1, m: 24, quantIdx: 2, rf: 2, payload: 384 },
      web: { count: 250, dimIdx: 2, m: 16, quantIdx: 4, rf: 2, payload: 128 }
    };

    const els = {
      count: rootEl.querySelector('#hnswCount'),
      dim: rootEl.querySelector('#hnswDim'),
      m: rootEl.querySelector('#hnswM'),
      quant: rootEl.querySelector('#hnswQuant'),
      rf: rootEl.querySelector('#hnswRf'),
      payload: rootEl.querySelector('#hnswPayload'),
      countVal: rootEl.querySelector('#hnswCountVal'),
      dimVal: rootEl.querySelector('#hnswDimVal'),
      mVal: rootEl.querySelector('#hnswMVal'),
      quantVal: rootEl.querySelector('#hnswQuantVal'),
      rfVal: rootEl.querySelector('#hnswRfVal'),
      payloadVal: rootEl.querySelector('#hnswPayloadVal'),
      metrics: rootEl.querySelector('#hnswMetrics'),
      verdict: rootEl.querySelector('#hnswVerdict')
    };

    function fmtGB(gb) {
      if (gb >= 1024) return `${(gb / 1024).toFixed(2)} ТБ`;
      if (gb >= 10) return `${gb.toFixed(0)} ГБ`;
      return `${gb.toFixed(1)} ГБ`;
    }

    function recalcHnsw() {
      if (!els.count) return;
      const countM = Number(els.count.value);
      const count = countM * 1_000_000;
      const d = dims[Number(els.dim.value)];
      const m = Number(els.m.value);
      const q = quants[Number(els.quant.value)];
      const rf = Number(els.rf.value);
      const payloadB = Number(els.payload.value);

      els.countVal.textContent = `${countM}M`;
      els.dimVal.textContent = `${d}d`;
      els.mVal.textContent = `M = ${m}`;
      els.quantVal.textContent = q.name;
      els.rfVal.textContent = `RF = ${rf}`;
      els.payloadVal.textContent = `${payloadB} Б`;

      const vecBytesPerItem = q.name.startsWith('PQ') ? 64 : d * q.bytesPerDim;
      // Layer 0 holds up to 2*M links (4 bytes each), upper layers add ~10%
      const graphBytesPerItem = m * 2 * 4 * 1.1;
      const vectorsGB = (count * vecBytesPerItem) / 1024 ** 3;
      const graphGB = (count * graphBytesPerItem) / 1024 ** 3;
      const payloadGB = (count * payloadB) / 1024 ** 3;
      const singleCopyGB = (vectorsGB + graphGB + payloadGB) * 1.15; // 15% allocator & OS overhead
      const totalClusterGB = singleCopyGB * rf;
      // Raw FP16 on SSD for rescoring if quantized
      const ssdRawGB = (count * d * 2 * rf) / 1024 ** 3;
      // Usable RAM per 64GB node ~ 50GB
      const nodes64 = Math.max(rf, Math.ceil(totalClusterGB / 50));

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Вектора в RAM (1 копия)</div>
          <div class="metric-value">${fmtGB(vectorsGB)}</div>
          <div class="metric-hint">сжатие ${q.factor} · ${Math.round(vecBytesPerItem)} Б/вектор</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Граф HNSW + метаданные</div>
          <div class="metric-value">${fmtGB(graphGB + payloadGB)}</div>
          <div class="metric-hint">рёбра ${Math.round(graphBytesPerItem)} Б + мета ${payloadB} Б</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Итого RAM кластера (RF=${rf})</div>
          <div class="metric-value">${fmtGB(totalClusterGB)}</div>
          <div class="metric-hint">+15% на аллокатор и page cache</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Узлов по 64 ГБ RAM</div>
          <div class="metric-value">${nodes64}</div>
          <div class="metric-hint">из расчёта 50 ГБ полезной RAM</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">NVMe под сырые FP16 (rescore)</div>
          <div class="metric-value">${fmtGB(ssdRawGB)}</div>
          <div class="metric-hint">нужно при SQ8 / PQ / Binary</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Влияние на Recall@10</div>
          <div class="metric-value" style="font-size: 13.5px; line-height: 1.35;">${q.recallNote}</div>
          <div class="metric-hint">при efSearch = 64–128</div>
        </div>
      `;

      const notes = [];
      if (totalClusterGB <= 50) {
        notes.push('Индекс целиком помещается в один узел на 64 ГБ RAM (или два для отказоустойчивости) — шардирование по памяти пока не требуется.');
      } else if (totalClusterGB <= 400) {
        notes.push(`Потребуется ${nodes64} узлов по 64 ГБ (или 2–4 узла по 128–256 ГБ). Шардирование по tenant_id или хэшу документа обязательно для равномерной памяти.`);
      } else {
        notes.push(`Кластер на ${fmtGB(totalClusterGB)} RAM будет дорогим в эксплуатации. Переведите вектора на SQ8 или Binary Quantization с rescoring с NVMe SSD либо рассмотрите DiskANN.`);
      }
      if (q.name.startsWith('Binary') && d < 1024) {
        notes.push('Осторожно: Binary Quantization на размерности < 1024 сильно теряет точность — для 384d/768d безопаснее SQ8.');
      }
      if (m >= 48) {
        notes.push(`Значение M=${m} раздувает граф до ${fmtGB(graphGB)} на копию; на практике M=16–24 почти всегда даёт лучший баланс памяти и скорости.`);
      }

      els.verdict.innerHTML = `<strong>Архитектурный вывод:</strong> ${notes.join(' ')}`;
    }

    ['count', 'dim', 'm', 'quant', 'rf', 'payload'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcHnsw);
    });

    rootEl.querySelectorAll('#hnswPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.count.value = p.count;
        els.dim.value = p.dimIdx;
        els.m.value = p.m;
        els.quant.value = p.quantIdx;
        els.rf.value = p.rf;
        els.payload.value = p.payload;
        recalcHnsw();
      });
    });
    recalcHnsw();

    /* 2. Interactive RAG Diagram Inspector */
    const nodeInfo = {
      rewrite: {
        title: 'Query Rewrite, разрешение кореференций и ACL-контекст',
        latency: '10–80 мс (или 0 мс для первого вопроса)',
        role: 'Разворачивает диалоговые местоимения («а какие там лимиты?») в самодостаточный запрос и получает список актуальных ACL-групп пользователя из AuthZ-кэша.',
        failure: 'Тяжёлый LLM-rewrite на каждый запрос добавляет 400–800 мс к TTFT, а иногда искажает точные коды ошибок или названия функций.',
        mitigation: 'Используйте лёгкую модель (1–3B) только для follow-up реплик, сохраняйте исходный запрос параллельно с переписанным и ставьте жёсткий таймаут 120 мс.'
      },
      router: {
        title: 'Сервис эмбеддингов и маршрутизатор запроса',
        latency: 'p50: 15 мс · p99: 35–50 мс (батч на GPU / ONNX)',
        role: 'Вычисляет плотный вектор запроса и параллельно рассылает запросы в Dense ANN и BM25-движок с общим дедлайном.',
        failure: 'Вызов внешнего облачного API эмбеддингов на каждый запрос даёт пики p99 > 400 мс и привязывает доступность поиска к внешнему провайдеру.',
        mitigation: 'Хостите модель эмбеддингов локально на GPU/CPU (TEI / Triton) в том же регионе, кэшируйте частые запросы (exact + normalized) и пробрасывайте deadline.'
      },
      dense: {
        title: 'Dense ANN (HNSW / Filtered Vector Index)',
        latency: 'p50: 8 мс · p99: 25–45 мс (внутри региона)',
        role: 'Находит top-100 семантически близких чанков с учётом фильтра по tenant_id и acl_group_ids.',
        failure: 'Пост-фильтрация при узком ACL возвращает пустой список; перегруженный сегмент с 30% tombstones роняет recall и разгоняет p99.',
        mitigation: 'Фильтрация внутри обхода графа (Roaring Bitmap), автопереключение на SIMD brute-force для малых подмножеств и фоновая компакция сегментов.'
      },
      bm25: {
        title: 'Лексический поиск (BM25 / Inverted Index)',
        latency: 'p50: 10 мс · p99: 30–50 мс',
        role: 'Достаёт top-100 кандидатов по точным терминам, артикулам, именам классов, кодам ошибок и редким сущностям.',
        failure: 'Без ограничения длины запроса или при wildcard-запросах (<code>*error*</code>) сжигает CPU поискового кластера.',
        mitigation: 'Санитайзинг синтаксиса, стоп-слова с сохранением технических токенов, тот же ACL-фильтр на уровне инвертированного индекса.'
      },
      rrf: {
        title: 'Reciprocal Rank Fusion (RRF) и дедупликация',
        latency: '< 2 мс (CPU в памяти)',
        role: 'Склеивает списки Dense и BM25 по формуле 1/(60+rank), убирает дубликаты одного родительского блока и ограничивает число чанков с одного документа.',
        failure: 'Один длинный документ с 15 похожими абзацами забивает весь top-20, вытесняя остальные источники (отсутствие diversity).',
        mitigation: 'Ограничивайте вклад одного документа (например, максимум 2–3 чанка на doc_id) и подтягивайте родительский контекст после дедупликации.'
      },
      reranker: {
        title: 'Cross-Encoder Reranker (Stage 2)',
        latency: 'p50: 45 мс · p99: 110–150 мс (на 30–50 парах)',
        role: 'Точно оценивает релевантность пары (запрос, чанк) с полным cross-attention и отсеивает ложные срабатывания первого этапа по порогу уверенности.',
        failure: 'Отправка 200 длинных чанков в реранкер взрывает латентность и перегревает GPU-пул под пиком.',
        mitigation: 'Ограничивайте вход 30–40 кандидатами, используйте FP16/ONNX батчинг и заложите circuit breaker: при таймауте > 150 мс отдавайте top-8 напрямую из RRF.'
      },
      llm: {
        title: 'Сборка контекста, генерация LLM и цитирование',
        latency: 'TTFT: 300–900 мс · генерация со стримингом',
        role: 'Укладывает top-5–8 чанков в бюджет токенов, просит модель ссылаться на ID источников и честно отказывать при нехватке фактов.',
        failure: 'Эффект «lost in the middle» при раздувании контекста до 30 чанков, а также prompt injection, спрятанный внутри проиндексированного PDF.',
        mitigation: 'Жёсткий лимит 5–8 самых сильных чанков, структурное разделение инструкций и данных, пост-проверка валидности ссылок на источники.'
      },
      cdc: {
        title: 'Коннекторы и CDC-синхронизация',
        latency: 'Асинхронно: свежесть индекса 10 с – 5 мин',
        role: 'Отслеживает создание, правку, удаление документов и смену прав в Confluence, Jira, S3, БД через вебхуки и журналы изменений.',
        failure: 'Пропущенные вебхуки оставляют в поиске удалённые или переименованные документы на месяцы.',
        mitigation: 'Комбинация CDC/вебхуков (быстро) + периодический инкрементальный скан по modified_at/etag (страховка), хэш содержимого для пропуска пустых правок.'
      },
      chunker: {
        title: 'Парсер документов и структурный чанкер',
        latency: 'Фон: десятки–сотни мс на документ',
        role: 'Извлекает текст, таблицы и заголовки из PDF/DOCX/HTML/кода, режет по смысловым границам и приписывает иерархический заголовок к каждому чанку.',
        failure: 'Плохой OCR/PDF-парсер склеивает две колонки текста в одну строку и разрушает таблицы — модель получает бессмысленную кашу.',
        mitigation: 'Layout-aware парсеры для таблиц, сохранение parent_chunk_id и метаданных (автор, дата, URL), карантин (DLQ) для битых файлов.'
      },
      indexer: {
        title: 'Batch Indexer (Upsert + Soft-Delete)',
        latency: 'Фон: батчи по 64–256 чанков',
        role: 'Атомарно обновляет Dense и BM25 индексы: записывает новую версию чанков, переключает видимость и удаляет устаревшие версии.',
        failure: 'Пиковые массовые импорты (например, подключили новый Google Drive на 1M файлов) забивают I/O и CPU, роняя онлайн-поиск.',
        mitigation: 'Выделенная очередь индексации с rate limit, изоляция write-пула от онлайн-чтения и разделение первичного бэкфилла от живых обновлений.'
      },
      eval: {
        title: 'Контур оценки качества (Eval & Telemetry)',
        latency: 'Офлайн CI + онлайн сэмплирование 2–5%',
        role: 'Считает Recall@k, MRR, nDCG на эталонных запросах, отслеживает долю «пустых ответов» и проверяет Faithfulness (галлюцинации) в продакшене.',
        failure: 'Молчаливая деградация после смены чанкера или обновления модели — команда узнаёт об этом от недовольных пользователей через две недели.',
        mitigation: 'Золотой датасет в CI как обязательный блокер релиза, логирование выбранных чанков и кликов пользователей по цитатам.'
      }
    };

    const inspectorEl = rootEl.querySelector('#ragInspector');
    const svgNodes = rootEl.querySelectorAll('#ragDiagramWidget .svg-node');

    function renderRagInspector(key) {
      const info = nodeInfo[key];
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
      node.addEventListener('click', () => renderRagInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderRagInspector(node.dataset.node);
        }
      });
    });
    renderRagInspector('rewrite');

    /* 3. L4/L5/L6 Tabs */
    const tabsWidget = rootEl.querySelector('#ragLevelsWidget');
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

    /* 4. Traps Accordion */
    rootEl.querySelectorAll('#ragTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. У вас 40M чанков с эмбеддингами 1536d в HNSW (FP32, RF=2). Кластер требует > 550 ГБ RAM, бюджет позволяет только 180 ГБ. Нужно сохранить Recall@10 > 95% и p99 < 40 мс. Что выбрать?',
        options: [
          'Уменьшить M с 16 до 4 и оставить FP32',
          'Отключить репликацию (RF=1) и оставить FP32',
          'Перевести вектора в RAM на SQ8 (или Binary Quantization) с oversampling 4× и пересчётом точных расстояний по FP16 с NVMe SSD',
          'Перейти на brute-force scan с диска'
        ],
        answer: 2,
        explanation: 'SQ8 сразу срезает память под вектора в 4 раза с минимальной потерей точности, а oversampling + rescoring по FP16 с NVMe восстанавливает Recall@10 выше 95% без потери отказоустойчивости.'
      },
      {
        q: '2. Пользователи техподдержки жалуются, что RAG отлично отвечает на общие вопросы, но почти не находит инструкции по конкретным кодам ошибок вроде ERR_TLS_HANDSHAKE_409. В чём вероятная причина и как исправить?',
        options: [
          'Плотные эмбеддинги плохо кодируют редкие буквенно-цифровые идентификаторы; нужно добавить лексический поиск (BM25) и объединять результаты через RRF + Reranker',
          'Нужно увеличить температуру LLM с 0.2 до 0.8',
          'Нужно увеличить размер чанка с 400 до 4 000 токенов',
          'Нужно заменить косинусное сходство на L2'
        ],
        answer: 0,
        explanation: 'Dense-эмбеддинги сжимают смысл, теряя точные редкие токены. Гибридный поиск (BM25 + Dense) через RRF решает именно этот класс промахов.'
      },
      {
        q: '3. Почему в корпоративном RAG опасно хранить в метаданных каждого чанка плоский список allowed_user_ids вместо групп/ролей?',
        options: [
          'Векторные БД не умеют фильтровать по массивам строк',
          'Список пользователей увеличивает размерность эмбеддинга',
          'Это замедляет работу Cross-Encoder Reranker',
          'Любое изменение прав отдела (пришёл или уволился сотрудник) вызовет шторм перезаписи миллионов чанков, рост tombstones и лаг отзыва прав'
        ],
        answer: 3,
        explanation: 'Смена состава группы должна обновлять одну запись в сервисе авторизации, а не переиндексировать миллионы векторов. Для мгновенного отзыва прав поверх фильтра по группам делают live-проверку top-k ID.'
      },
      {
        q: '4. При жёсткой фильтрации (пользователю доступно 0,3% коллекции из 20M чанков) ваш HNSW с post-filtering возвращает 0–1 документ из нужных 5. Как правильно решить проблему?',
        options: [
          'Всегда запрашивать top-10 000 из HNSW и фильтровать в приложении',
          'Использовать фильтрацию внутри обхода графа (filtered HNSW) с переключением на SIMD brute-force по битовой маске, когда отфильтрованное множество мало, плюс шардирование по tenant_id',
          'Убрать фильтр и попросить LLM в системном промпте игнорировать чужие документы',
          'Увеличить efConstruction до 1000'
        ],
        answer: 1,
        explanation: 'Filtered HNSW проверяет маску при обходе, а при низкой селективности (десятки тысяч оставшихся векторов) точный SIMD-скан по Roaring Bitmap оказывается и быстрее, и со 100% recall.'
      },
      {
        q: '5. Вы обновили модель эмбеддингов на новую версию, которая даёт +8% к Recall@10 на бенчмарке. Как безопасно выкатить её в продакшен на 50M документов?',
        options: [
          'Создать версионированную коллекцию, запустить фоновый бэкфилл + dual-write новых документов, проверить Recall@k и p99 на теневом трафике, затем переключить чтение',
          'Переключить модель на лету: старые вектора пусть остаются, а новые документы будут кодироваться новой моделью',
          'Удалить текущий индекс и остановить поиск на 6 часов переиндексации',
          'Применить линейную матрицу поворота к старым векторам без переиндексации'
        ],
        answer: 0,
        explanation: 'Векторные пространства разных моделей несовместимы. Безопасная миграция — параллельный индекс с dual-write и валидацией на эталонном наборе до переключения трафика.'
      },
      {
        q: '6. После выката нового чанкера жалоб на галлюцинации стало больше. Какую диагностику провести первой?',
        options: [
          'Сразу перевести запросы на более дорогую LLM',
          'Увеличить число передаваемых в промпт чанков с 6 до 40',
          'Раздельно измерить Recall@k ретривера и Faithfulness генерации на золотом датасете, чтобы понять, потерялись нужные чанки при поиске или сломалась генерация',
          'Снизить параметр k в формуле RRF с 60 до 1'
        ],
        answer: 2,
        explanation: 'Если упал Recall@k после смены чанкера, замена LLM не спасёт: модель не может опереться на факты, которых нет в контексте. Изоляция этапов экономит недели отладки.'
      }
    ];

    const quizContainer = rootEl.querySelector('#ragQuizContainer');
    const quizResetBtn = rootEl.querySelector('#ragQuizResetBtn');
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
