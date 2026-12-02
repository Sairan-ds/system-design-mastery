window.SD_LESSONS['40-llm-serving-infra'] = {
  lead: 'Инференс больших языковых моделей ломает привычные правила масштабирования бэкенда: у одного запроса две противоположные по физике фазы, а главным ограничителем пропускной способности почти всегда оказывается память под KV-кэш, а не вычислительные ядра GPU.',
  html: `
    <section class="lesson-section">
      <h2 id="llm-metrics">Физика LLM-инференса: Prefill, Decode и метрики Goodput</h2>
      <p>Обычный веб-сервис оценивают по QPS и p99 всего запроса. Для LLM эти метрики сбивают с толку: ответ из 50 токенов и ответ из 1 500 токенов имеют разное время выполнения, а пользователь видит текст по мере генерации (streaming). В продакшене инференс измеряют четырьмя показателями:</p>
      <ul>
        <li><strong>TTFT (Time To First Token):</strong> задержка от отправки запроса до появления первого токена. Определяется очередью и фазой <strong>Prefill</strong> — обработкой входного промпта. Для чата комфортная цель — 250–800 мс, для автодополнения кода — ниже 150 мс.</li>
        <li><strong>TPOT (Time Per Output Token) / ITL (Inter-Token Latency):</strong> среднее и p99 время между соседними выходными токенами. Человек читает со скоростью ~5–8 токенов/с (125–200 мс/токен); комфортный стриминг требует TPOT 25–60 мс (16–40 токенов/с на пользователя).</li>
        <li><strong>Throughput (токенов/с на GPU):</strong> суммарная производительность кластера по всем одновременным запросам. Легко раздуть большим батчем за счёт ужасного TPOT.</li>
        <li><strong>Goodput:</strong> число запросов (или токенов) в секунду, которые <em>одновременно уложились в оба SLO</em> — по TTFT и по TPOT. Это единственная честная метрика эффективности GPU-флота.</li>
      </ul>

      <h3>Две несовместимые фазы на одном чипе</h3>
      <p>Авторегрессионная генерация трансформера устроена асимметрично:</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Параметр</th>
              <th>Фаза Prefill (входной промпт)</th>
              <th>Фаза Decode (генерация по 1 токену)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Вычислительный профиль</strong></td>
              <td>Матрица × матрица (GEMM) по всем токенам промпта сразу. <strong>Compute-bound</strong> (упирается в TFLOPS тензорных ядер).</td>
              <td>Матрица весов × вектор (GEMV) на каждом шаге для 1 нового токена. <strong>Memory-bandwidth-bound</strong> (упирается в ГБ/с HBM-памяти).</td>
            </tr>
            <tr>
              <td><strong>Утилизация GPU при batch=1</strong></td>
              <td>Высокая (70–90% compute уже на промпте 1K–4K токенов).</td>
              <td>Низкая (< 2% compute): чип простаивает, пока прогоняет десятки гигабайт весов из HBM ради одного токена.</td>
            </tr>
            <tr>
              <td><strong>Как ускорять</strong></td>
              <td>Tensor Parallelism, FlashAttention, Prefix Caching, Chunked Prefill.</td>
              <td>Continuous Batching (чтобы амортизировать чтение весов на 32–128 запросов), FP8/INT4 весов и KV-кэша, Speculative Decoding.</td>
            </tr>
            <tr>
              <td><strong>Конфликт при совмещении</strong></td>
              <td colspan="2">Если в один GPU-пул приходит длинный промпт на 32K токенов, его Prefill захватывает все SM-ядра на 1–2 секунды и замораживает Decode всех остальных 60 пользователей в батче (всплеск ITL).</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p>Отсюда растут два современных приёма продакшен-сервинга: <strong>Chunked Prefill</strong> (резать длинный промпт на куски по 512–2048 токенов и перемежать их с шагами Decode) и <strong>Prefill/Decode Disaggregation</strong> (архитектура DistServe / Mooncake / Dynamo): один пул GPU считает только Prefill и пересылает готовый KV-кэш по высокоскоростной сети RDMA/InfiniBand в отдельный пул GPU, который крутит только Decode.</p>
    </section>

    <section class="lesson-section">
      <h2 id="kv-paged">KV-кэш, PagedAttention и Continuous Batching</h2>
      <p>На каждом шаге Decode новому токену нужно посчитать внимание ко всем предыдущим токенам контекста. Пересчитывать их вектора Key и Value с нуля квадратично дорого, поэтому их держат в VRAM в виде <strong>KV-кэша</strong>. Его размер для одного запроса равен:</p>
      <pre><code>KV_bytes_per_token = 2 (K и V) × n_layers × n_kv_heads × head_dim × bytes_per_dtype

Пример: Llama-3 70B (80 слоёв, GQA: 8 KV-голов, head_dim=128, FP16 = 2 Б):
KV на 1 токен  = 2 × 80 × 8 × 128 × 2 = 327 680 Б = 320 КБ
Запрос на 8K   = 8 192 × 320 КБ ≈ 2.5 ГБ VRAM на ОДИН диалог
64 диалога     = 160 ГБ VRAM (больше, чем сами веса 70B модели в FP16 = 140 ГБ!)</code></pre>
      <p>Архитектура Grouped-Query Attention (GQA) сократила KV-кэш в 8 раз по сравнению со старым Multi-Head Attention (MHA), но при длинных контекстах 32K–128K кэш всё равно съедает всю свободную память видеокарт раньше, чем заканчиваются вычисления.</p>

      <h3>PagedAttention (vLLM)</h3>
      <p>Ранние движки выделяли под каждый запрос непрерывный буфер в VRAM на максимальную длину контекста (<code>max_seq_len</code>), потому что итоговая длина ответа неизвестна заранее. Из-за внутренней и внешней фрагментации пропадало <strong>60–80% памяти KV-кэша</strong>.</p>
      <p>vLLM перенёс в GPU идею виртуальной памяти операционной системы: <strong>PagedAttention</strong>. KV-кэш каждого запроса разбивается на фиксированные блоки по 16–32 токена, которые могут лежать в любых свободных слотах физической VRAM. Таблица страниц (Block Table) сопоставляет логические блоки запроса с физическими адресами. Это даёт три эффекта:</p>
      <ul>
        <li>Потери памяти от фрагментации падают с ~70% до менее 4% (незаполнен только последний блок).</li>
        <li>В один батч помещается в 2–4 раза больше параллельных запросов, напрямую поднимая пропускную способность Decode.</li>
        <li>Включается <strong>Copy-on-Write и Automatic Prefix Caching</strong>: общий системный промпт, описание инструментов или длинный документ хранятся в VRAM в одном наборе физических блоков и переиспользуются сотнями запросов без повторного Prefill.</li>
      </ul>

      <h3>Continuous Batching (Iteration-Level Scheduling)</h3>
      <p>При статическом батчинге GPU ждёт, пока завершится самый длинный ответ в пачке: если один запрос выдал 20 токенов, а соседний — 900, слот первого простаивает 880 итераций. В <strong>Continuous Batching</strong> (идея из статьи Orca, реализована в vLLM, TensorRT-LLM и SGLang) планировщик пересматривает батч <em>после каждого сгенерированного токена</em>: завершившийся запрос немедленно освобождает блоки KV-кэша, а на следующей итерации в батч вставляется новый запрос из очереди. Пропускная способность растёт в 5–10× без просадки TPOT.</p>
    </section>

    <section class="lesson-section">
      <h2 id="gpu-calculator">Калькулятор KV-кэша, VRAM и TTFT/TPOT на GPU</h2>
      <p>Проверьте физику инференса руками. Подберите модель, квантизацию, длину контекста и батч: калькулятор покажет, влезет ли KV-кэш в VRAM, какую скорость генерации ограничивает полоса HBM-памяти и когда кластер уйдёт в preemption (вытеснение запросов).</p>

      <div class="widget-card" id="llmCalcWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор GPU-инференса: VRAM, KV-кэш, TTFT и TPOT</div>
            <div class="widget-subtitle">Оценка по полосе HBM (Decode) и TFLOPS (Prefill) с учётом Tensor Parallelism</div>
          </div>
          <span class="badge badge-accent">Физика GPU</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="llmPresets">
            <button type="button" class="preset-btn" data-preset="8b">8B FP16 · 1×A100</button>
            <button type="button" class="preset-btn" data-preset="70b-fp16">70B FP16 · 4×H100</button>
            <button type="button" class="preset-btn" data-preset="70b-fp8">70B FP8 · 2×H100</button>
            <button type="button" class="preset-btn" data-preset="longctx">70B · Контекст 64K (OOM-тест)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="llmModel">Модель (с GQA)</label>
                <span class="calc-field-val" id="llmModelVal"></span>
              </div>
              <input type="range" id="llmModel" min="0" max="2" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="llmPrec">Точность весов / KV-кэша</label>
                <span class="calc-field-val" id="llmPrecVal"></span>
              </div>
              <input type="range" id="llmPrec" min="0" max="2" step="1" value="0" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="llmGpuType">Тип GPU</label>
                <span class="calc-field-val" id="llmGpuTypeVal"></span>
              </div>
              <input type="range" id="llmGpuType" min="0" max="1" step="1" value="1" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="llmGpus">Число GPU (Tensor Parallel)</label>
                <span class="calc-field-val" id="llmGpusVal"></span>
              </div>
              <input type="range" id="llmGpus" min="0" max="3" step="1" value="2" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="llmCtx">Средняя длина контекста (токенов)</label>
                <span class="calc-field-val" id="llmCtxVal"></span>
              </div>
              <input type="range" id="llmCtx" min="2" max="64" step="2" value="8" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="llmBatch">Активный батч (параллельных запросов)</label>
                <span class="calc-field-val" id="llmBatchVal"></span>
              </div>
              <input type="range" id="llmBatch" min="1" max="128" step="1" value="32" />
            </div>
          </div>

          <div class="calc-metrics" id="llmMetrics"></div>
          <div class="calc-verdict" id="llmVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="disaggregated-arch">Архитектура кластера инференса: Prefix Routing и Speculative Decoding</h2>
      <p>Когда трафик выходит за пределы пары GPU-узлов, узким местом становится не один движок vLLM, а уровень маршрутизации поверх десятков реплик. Обычный Round-Robin балансировщик разрушает локальность Prefix Cache: каждый повторный запрос диалога попадает на новую реплику и заново считает Prefill на 10 000 токенов истории.</p>
      <p>Нажмите на узлы схемы ниже, чтобы разобрать современный кластер инференса с дезагрегацией Prefill/Decode, кэшированием и резервным пулом.</p>

      <div class="widget-card" id="llmDiagramWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Кластер инференса LLM с Prefix-Aware Routing и дезагрегацией</div>
            <div class="widget-subtitle">Кликните по компоненту для разбора роли, задержки и отказа</div>
          </div>
          <span class="badge badge-emerald">SLO: TTFT &lt; 600 мс · TPOT &lt; 35 мс</span>
        </div>
        <div class="widget-body">
          <div class="diagram-canvas">
            <svg class="arch-svg" viewBox="0 0 840 270" role="img" aria-label="Схема кластера инференса LLM с разделением Prefill и Decode">
              <defs>
                <marker id="arrow-40" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                  <polygon points="0 0, 8 3, 0 6" fill="currentColor"></polygon>
                </marker>
              </defs>

              <g style="color: var(--text-muted);">
                <line class="svg-arrow" x1="110" y1="74" x2="146" y2="74" marker-end="url(#arrow-40)" />
                <line class="svg-arrow" x1="272" y1="74" x2="310" y2="74" marker-end="url(#arrow-40)" />
                <line class="svg-arrow" x1="448" y1="74" x2="492" y2="74" marker-end="url(#arrow-40)" />
                <line class="svg-arrow" x1="636" y1="74" x2="682" y2="74" marker-end="url(#arrow-40)" />
                <!-- Cache hit shortcut -->
                <path class="svg-arrow" d="M 60 110 L 60 184 L 146 184" marker-end="url(#arrow-40)" stroke-dasharray="4 4" />
                <!-- Fallback route -->
                <path class="svg-arrow" d="M 210 110 L 210 144 L 400 144 L 400 184" marker-end="url(#arrow-40)" stroke-dasharray="4 4" />
                <!-- Speculative / KV tier -->
                <path class="svg-arrow" d="M 564 110 L 564 184" marker-end="url(#arrow-40)" stroke-dasharray="4 4" />
              </g>

              <g class="svg-node active" data-node="gateway" tabindex="0">
                <rect x="10" y="38" width="100" height="72" rx="10" />
                <text class="node-label" x="60" y="68" text-anchor="middle">AI Gateway</text>
                <text class="node-sub" x="60" y="88" text-anchor="middle">TPM / Priority</text>
              </g>

              <g class="svg-node" data-node="router" tabindex="0">
                <rect x="148" y="38" width="124" height="72" rx="10" />
                <text class="node-label" x="210" y="68" text-anchor="middle">Prefix Router</text>
                <text class="node-sub" x="210" y="88" text-anchor="middle">Radix + KV Load</text>
              </g>

              <g class="svg-node" data-node="prefill" tabindex="0">
                <rect x="312" y="38" width="136" height="72" rx="10" />
                <text class="node-label" x="380" y="68" text-anchor="middle">Prefill Pool</text>
                <text class="node-sub" x="380" y="88" text-anchor="middle">Compute-bound</text>
              </g>

              <g class="svg-node" data-node="decode" tabindex="0">
                <rect x="494" y="38" width="142" height="72" rx="10" />
                <text class="node-label" x="565" y="68" text-anchor="middle">Decode Pool</text>
                <text class="node-sub" x="565" y="88" text-anchor="middle">PagedAttn + Batch</text>
              </g>

              <g class="svg-node" data-node="stream" tabindex="0">
                <rect x="684" y="38" width="144" height="72" rx="10" />
                <text class="node-label" x="756" y="68" text-anchor="middle">SSE Stream</text>
                <text class="node-sub" x="756" y="88" text-anchor="middle">Токены клиенту</text>
              </g>

              <!-- Row 2 -->
              <g class="svg-node" data-node="semcache" tabindex="0">
                <rect x="148" y="186" width="152" height="62" rx="10" />
                <text class="node-label" x="224" y="212" text-anchor="middle">Semantic Cache</text>
                <text class="node-sub" x="224" y="230" text-anchor="middle">Exact + Vector ≥0.96</text>
              </g>

              <g class="svg-node" data-node="fallback" tabindex="0">
                <rect x="330" y="186" width="156" height="62" rx="10" />
                <text class="node-label" x="408" y="212" text-anchor="middle">Fallback / Cascade</text>
                <text class="node-sub" x="408" y="230" text-anchor="middle">8B / External API</text>
              </g>

              <g class="svg-node" data-node="spec" tabindex="0">
                <rect x="516" y="186" width="174" height="62" rx="10" />
                <text class="node-label" x="603" y="212" text-anchor="middle">Speculative &amp; KV Offload</text>
                <text class="node-sub" x="603" y="230" text-anchor="middle">Draft / CPU-RAM KV</text>
              </g>
            </svg>
          </div>
          <div class="diagram-inspector" id="llmInspector"></div>
        </div>
      </div>

      <h3>Speculative Decoding: как обмануть ограничение памяти HBM</h3>
      <p>На фазе Decode при малом батче GPU тратит почти одинаковое время на проверку 1 токена и 5 токенов, потому что узкое место — чтение весов модели из HBM, а не умножения. <strong>Speculative Decoding</strong> использует этот резерв вычислений:</p>
      <ol>
        <li>Крошечная модель-черновик (draft model, например 1B–3B, либо встроенные головы предсказания вроде Medusa / Eagle) быстро генерирует <code>K = 4–6</code> следующих токенов подряд.</li>
        <li>Большая целевая модель (70B) проверяет все <code>K</code> токенов за <em>один</em> параллельный проход (как мини-prefill).</li>
        <li>Все совпавшие токены до первого расхождения принимаются сразу, а на месте расхождения сэмплируется исправленный токен из распределения целевой модели.</li>
      </ol>
      <p>Математически распределение выходных токенов остаётся <strong>идентичным</strong> целевой модели (zero quality loss). На коде, JSON и суммаризации (где много предсказуемых токенов) скорость на пользователя растёт в 1.8–2.8×. При большом батче (когда GPU уже упёрся в compute, а не в HBM) выигрыш исчезает — движок должен отключать спекуляцию адаптивно при загрузке батча выше порога.</p>

      <div class="widget-card" id="llmLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение архитектурных ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: свой инференс 70B-модели на 200 RPS (средний промпт 6K токенов, ответ 400 токенов, TTFT &lt; 800 мс, TPOT &lt; 40 мс)</div>
          </div>
          <span class="badge badge-violet">Интервью: LLM Serving</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Ход решения:</strong> поднимает 70B в HuggingFace Transformers за FastAPI + Gunicorn, ставит Kubernetes HPA по загрузке GPU > 70% и обычный Round-Robin Ingress.</p>
            <p><strong>Что сломается:</strong> без continuous batching и PagedAttention один узел 4×H100 выдаст 2–4 RPS вместо 25–40; автоскейлинг по GPU% сработает на 5–10 минут позже пика (время скачивания образа + загрузки 140 ГБ весов в VRAM); Round-Robin убьёт переиспользование системного промпта.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> нет понимания физики инференса и KV-кэша. Стоимость кластера будет выше в 8–10 раз.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Ход решения:</strong> разворачивает vLLM / SGLang с PagedAttention, Continuous Batching и квантизацией FP8 на узлах H100 (TP=2). Включает Automatic Prefix Caching, Chunked Prefill и разделяет интерактивный и фоновый трафик по приоритетным очередям.</p>
            <p><strong>Сильные стороны:</strong> понимает разницу Prefill/Decode, снимает фрагментацию VRAM, правильно выбирает движок и квантизацию.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> крепкий Senior. Не хватает расчёта Goodput, prefix-aware маршрутизации поверх пула реплик и стратегии деградации при исчерпании KV-кэша.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Считает физику от Goodput и KV-бюджета.</strong> 200 RPS × 400 output tokens = 80 000 output tok/s + 1,2M input tok/s. Считает реальный KV-кэш на 6.4K контекста (~1 ГБ в FP8 на запрос), закладывает запас VRAM против preemption и оценивает потребность в H100-узлах с запасом на N+1 отказ.</p>
            <p><strong>2. Проектирует Prefix-Aware Router + дезагрегацию.</strong> Вместо Round-Robin ставит маршрутизатор, который хэширует префиксы (radix tree) и направляет запросы с общим системным промптом/документом на реплики с горячим KV-кэшем, балансируя по метрике <code>kv_cache_usage_pct</code> и длине очереди. При всплесках длинных промптов (32K+) выносит Prefill в отдельный GPU-пул с передачей KV по RDMA.</p>
            <p><strong>3. Управляет хвостами и стоимостью.</strong> Веса хранит на локальном NVMe / расшаренном кэше для холодного старта за < 45 с; при росте TTFT выше SLO включается приоритетный load shedding (фоновые батчи в паузу) и переключение части трафика на 8B-модель или внешнего провайдера с жёстким бюджетом TPM.</p>
            <div class="level-verdict"><strong>Вердикт интервьюера:</strong> Staff-уровень. Видит систему как флот с ограничениями HBM, сетевой маршрутизацией KV-состояния и предсказуемой деградацией.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">6 производственных ловушек LLM-инфраструктуры</h2>
      <div class="accordion-list" id="llmTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Шторм вытеснения KV-кэша (Preemption &amp; Recompute Thrashing)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> все запросы в батче генерируют длинные ответы, свободные блоки KV-кэша заканчиваются на 98%. Планировщик вынужден вытеснять (preempt) активные запросы в CPU RAM или сбрасывать их KV-кэш, а потом пересчитывать Prefill заново. GPU крутится на 100%, но Goodput падает почти до нуля.</p>
            <p><strong>Защита:</strong> держите порог допуска новых запросов на уровне 80–85% занятости KV-кэша, маршрутизируйте по реальной утилизации KV на репликах и ограничивайте <code>max_tokens</code> по умолчанию.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Head-of-Line Blocking от одного длинного промпта</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> один клиент прислал промпт на 64K токенов. Без Chunked Prefill этот Prefill занимает GPU на 2–3 секунды, в течение которых у 40 других пользователей стриминг на экране замирает.</p>
            <p><strong>Защита:</strong> обязательно включайте Chunked Prefill (бюджет 1024–4096 токенов на итерацию) либо физически разделяйте пулы Prefill и Decode (или короткий/длинный контекст).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Round-Robin поверх реплик убивает Prefix Caching</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> в кластере 16 реплик vLLM. В многошаговом диалоге каждый ход пользователя попадает на случайную реплику, hit rate Prefix Cache падает с 85% до 6%, а нагрузка на Prefill вырастает в 5 раз.</p>
            <p><strong>Защита:</strong> используйте Prefix-Aware / Session-Sticky маршрутизацию (например, SGLang Router или Envoy с consistent hashing по префиксу промпта + fallback при перегрузе реплики).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Метрика GPU Utilization показывает 99%, но пользователи получают таймауты</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> стандартная метрика <code>DCGM_FI_DEV_GPU_UTIL</code> лишь показывает, что хоть одно CUDA-ядро было активно в интервале времени — она равна 95–100% даже при неэффективном ожидании памяти или в очереди из 500 просроченных запросов.</p>
            <p><strong>Защита:</strong> масштабируйте и стройте алерты по <code>TTFT p95</code>, <code>TPOT p95</code>, <code>num_requests_waiting</code>, <code>kv_cache_usage_perc</code> и <code>preemption_count</code>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Неконтролируемая деградация качества от агрессивной квантизации</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> перевод 70B в INT4 / KV-cache INT4 почти не меняет средний perplexity на википедии, но внезапно ломает строгий JSON-вывод, вызовы инструментов (tool calling) и длинный контекст на 32K+ токенов.</p>
            <p><strong>Защита:</strong> проверяйте квантизацию на задачах со строгим форматом, needle-in-a-haystack и tool-use evals. На H100 безопасным стандартом для продакшена остаётся FP8 (веса + KV-кэш).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">06</span>Холодный старт GPU-подов срывает автоскейлинг</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Как проявляется:</strong> пришёл утренний пик трафика. Новый GPU-инстанс выделяется в облаке 3 минуты, тянет контейнер на 15 ГБ ещё 2 минуты и качает веса 140 ГБ из S3 ещё 4 минуты. За 9 минут очередь переполняется и кластер падает.</p>
            <p><strong>Защита:</strong> держите тёплый буфер (warm pool), храните веса на локальном NVMe/сетевом параллельном кэше (safetensors + Tensorizer / Run:ai Model Streamer — загрузка за 15–30 с), а кратковременные пики сбрасывайте в резервный API-провайдер.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 сценариев по инфраструктуре LLM</h2>
      <div class="widget-card" id="llmQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр решений: LLM Serving &amp; GPU</div>
            <div class="widget-subtitle">6 вопросов уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="llmQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="llmQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и спроектируйте кластер инференса для корпоративного ассистента с двумя типами нагрузки: интерактивный чат (80% трафика, TTFT < 500 мс, контекст 4K) и ночная/фоновая суммаризация длинных документов (20% трафика, контекст 64K, допустим TTFT до 10 с):</p>
      <ol>
        <li>Сколько VRAM займёт KV-кэш одного документа на 64K токенов для модели 70B в FP8? Сколько таких документов поместится на 4×H100 параллельно?</li>
        <li>Как разделить или изолировать эти два типа трафика, чтобы один документ на 64K не замораживал стриминг у пользователей чата?</li>
        <li>Какой алгоритм маршрутизации вы поставите перед 12 репликами vLLM и по какой метрике будете отбрасывать фоновые задачи при пике чата?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и выполнить задание</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>W. Kwon et al. — «Efficient Memory Management for Large Language Model Serving with PagedAttention» (SOSP, 2023)</strong> — архитектура vLLM, блок-таблицы KV-кэша и Copy-on-Write для префиксов.</li>
        <li><strong>G. Yu et al. — «Orca: A Distributed Serving System for Transformer-Based Generative Models» (OSDI, 2022)</strong> — классическая работа по iteration-level (continuous) batching.</li>
        <li><strong>Y. Zhong et al. — «DistServe: Disaggregating Prefill and Decoding for Goodput-optimized Large Language Model Serving» (OSDI, 2024)</strong> — математика Goodput и разделения пулов Prefill/Decode.</li>
        <li><strong>Y. Leviathan et al. — «Fast Inference from Transformers via Speculative Decoding» (ICML, 2023)</strong> — формальное доказательство сохранения распределения при спекулятивном декодировании.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. LLM KV-Cache & GPU Calculator */
    const models = [
      { name: 'Llama-3 8B', paramsB: 8, layers: 32, kvHeads: 8, headDim: 128 },
      { name: 'Llama-3 70B', paramsB: 70, layers: 80, kvHeads: 8, headDim: 128 },
      { name: 'Dense 120B', paramsB: 120, layers: 96, kvHeads: 8, headDim: 128 }
    ];
    const precs = [
      { name: 'FP16 (2 Б)', weightB: 2, kvB: 2, tflopsMult: 1 },
      { name: 'FP8 (1 Б)', weightB: 1, kvB: 1, tflopsMult: 2 },
      { name: 'INT4 веса / FP8 KV', weightB: 0.55, kvB: 1, tflopsMult: 1.8 }
    ];
    const gpuTypes = [
      { name: 'A100 80GB', vramGB: 80, bwGBs: 2039, fp16Tflops: 312 },
      { name: 'H100 80GB SXM', vramGB: 80, bwGBs: 3350, fp16Tflops: 989 }
    ];
    const gpuCounts = [1, 2, 4, 8];

    const presets = {
      '8b': { model: 0, prec: 0, gpuType: 0, gpuCountIdx: 0, ctxK: 8, batch: 24 },
      '70b-fp16': { model: 1, prec: 0, gpuType: 1, gpuCountIdx: 2, ctxK: 8, batch: 32 },
      '70b-fp8': { model: 1, prec: 1, gpuType: 1, gpuCountIdx: 1, ctxK: 8, batch: 32 },
      longctx: { model: 1, prec: 0, gpuType: 1, gpuCountIdx: 2, ctxK: 64, batch: 32 }
    };

    const els = {
      model: rootEl.querySelector('#llmModel'),
      prec: rootEl.querySelector('#llmPrec'),
      gpuType: rootEl.querySelector('#llmGpuType'),
      gpus: rootEl.querySelector('#llmGpus'),
      ctx: rootEl.querySelector('#llmCtx'),
      batch: rootEl.querySelector('#llmBatch'),
      modelVal: rootEl.querySelector('#llmModelVal'),
      precVal: rootEl.querySelector('#llmPrecVal'),
      gpuTypeVal: rootEl.querySelector('#llmGpuTypeVal'),
      gpusVal: rootEl.querySelector('#llmGpusVal'),
      ctxVal: rootEl.querySelector('#llmCtxVal'),
      batchVal: rootEl.querySelector('#llmBatchVal'),
      metrics: rootEl.querySelector('#llmMetrics'),
      verdict: rootEl.querySelector('#llmVerdict')
    };

    function recalcLlm() {
      if (!els.model) return;
      const m = models[Number(els.model.value)];
      const p = precs[Number(els.prec.value)];
      const gpu = gpuTypes[Number(els.gpuType.value)];
      const nGpu = gpuCounts[Number(els.gpus.value)];
      const ctxK = Number(els.ctx.value);
      const ctxTokens = ctxK * 1024;
      const batch = Number(els.batch.value);

      els.modelVal.textContent = m.name;
      els.precVal.textContent = p.name;
      els.gpuTypeVal.textContent = gpu.name;
      els.gpusVal.textContent = `${nGpu}× GPU (TP=${nGpu})`;
      els.ctxVal.textContent = `${ctxK}K токенов`;
      els.batchVal.textContent = `${batch} запр.`;

      const totalVramGB = gpu.vramGB * nGpu;
      // 10% overhead for CUDA context, activations, workspace
      const usableVramGB = totalVramGB * 0.9;
      const weightsGB = m.paramsB * p.weightB;

      // KV per token in bytes: 2 * layers * kvHeads * headDim * kvB
      const kvBytesPerTok = 2 * m.layers * m.kvHeads * m.headDim * p.kvB;
      const kvPerReqGB = (kvBytesPerTok * ctxTokens) / 1024 ** 3;
      const totalKvGB = kvPerReqGB * batch;
      const usedVramGB = weightsGB + totalKvGB;
      const freeKvBudgetGB = usableVramGB - weightsGB;
      const maxBatchFit = freeKvBudgetGB > 0 ? Math.floor(freeKvBudgetGB / kvPerReqGB) : 0;

      // Memory-bandwidth bound TPOT (with ~72% effective HBM efficiency + TP all-reduce overhead)
      const tpPenalty = nGpu === 1 ? 1.0 : nGpu === 2 ? 1.08 : nGpu === 4 ? 1.18 : 1.32;
      const effBwGBs = gpu.bwGBs * nGpu * 0.72;
      // Each decode step reads weights + active KV cache
      const bytesReadPerStepGB = weightsGB + totalKvGB;
      const tpotMs = (bytesReadPerStepGB / effBwGBs) * 1000 * tpPenalty;
      const userTokPerSec = 1000 / Math.max(tpotMs, 1);
      const totalDecodeTokSec = userTokPerSec * Math.min(batch, Math.max(maxBatchFit, 1));

      // Prefill compute estimate for 1 prompt of ctxTokens: ~ 2 * params * ctxTokens FLOPs
      const effTflops = gpu.fp16Tflops * p.tflopsMult * nGpu * 0.55;
      const prefillMs = ((2 * m.paramsB * 1e9 * ctxTokens) / (effTflops * 1e12)) * 1000 * tpPenalty;

      const isOom = usedVramGB > usableVramGB;
      const vramPct = Math.round((usedVramGB / usableVramGB) * 100);

      els.metrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Веса модели + KV-кэш</div>
          <div class="metric-value" style="color: ${isOom ? 'var(--rose)' : 'var(--text)'};">${usedVramGB.toFixed(1)} / ${usableVramGB.toFixed(0)} ГБ</div>
          <div class="metric-hint">веса ${weightsGB.toFixed(0)} ГБ + KV ${totalKvGB.toFixed(1)} ГБ (${vramPct}%)</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">KV-кэш на 1 запрос (${ctxK}K)</div>
          <div class="metric-value">${kvPerReqGB >= 1 ? kvPerReqGB.toFixed(2) + ' ГБ' : Math.round(kvPerReqGB * 1024) + ' МБ'}</div>
          <div class="metric-hint">макс. батч в VRAM: ${maxBatchFit} запр.</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка TPOT (Decode)</div>
          <div class="metric-value">${tpotMs.toFixed(1)} мс/ток</div>
          <div class="metric-hint">${userTokPerSec.toFixed(1)} ток/с на пользователя</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Суммарный Decode Throughput</div>
          <div class="metric-value">${Math.round(totalDecodeTokSec).toLocaleString('ru-RU')} ток/с</div>
          <div class="metric-hint">на ${Math.min(batch, Math.max(maxBatchFit, 1))} активных запросах</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Оценка Prefill (1 промпт ${ctxK}K)</div>
          <div class="metric-value">${prefillMs >= 1000 ? (prefillMs / 1000).toFixed(2) + ' с' : Math.round(prefillMs) + ' мс'}</div>
          <div class="metric-hint">без учёта Prefix Cache hit</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Статус VRAM / Preemption</div>
          <div class="metric-value" style="font-size: 15px; color: ${isOom ? 'var(--rose)' : vramPct > 85 ? 'var(--amber)' : 'var(--emerald)'};">
            ${isOom ? 'OOM / Preemption!' : vramPct > 85 ? 'Опасная зона (>85%)' : 'Устойчивый запас'}
          </div>
          <div class="metric-hint">цель утилизации KV: до 80–85%</div>
        </div>
      `;

      const notes = [];
      if (weightsGB >= usableVramGB) {
        notes.push(`Даже веса модели (${weightsGB.toFixed(0)} ГБ) не влезают в ${usableVramGB.toFixed(0)} ГБ полезной VRAM. Увеличьте число GPU (TP) или перейдите на FP8/INT4.`);
      } else if (isOom) {
        notes.push(`Батч из ${batch} запросов по ${ctxK}K токенов требует ${totalKvGB.toFixed(1)} ГБ KV-кэша при доступных ${freeKvBudgetGB.toFixed(1)} ГБ. Начнётся preemption и пересчёт Prefill. Снизьте батч до ${Math.max(1, Math.floor(maxBatchFit * 0.85))}, включите FP8 KV-кэш или добавьте GPU.`);
      } else {
        notes.push(`Конфигурация помещается в VRAM (${vramPct}%).`);
      }

      if (tpotMs > 50) {
        notes.push(`TPOT ${tpotMs.toFixed(1)} мс/токен ниже комфортного стриминга (~20 ток/с) — батч и чтение KV-кэша перегружают полосу HBM.`);
      } else if (batch <= 4 && !isOom) {
        notes.push(`При малом батче (${batch}) скорость на пользователя высокая (${userTokPerSec.toFixed(0)} ток/с), но GPU простаивает по compute — имеет смысл либо повысить батч, либо включить Speculative Decoding.`);
      }

      if (prefillMs > 1200) {
        notes.push(`Prefill промпта ${ctxK}K занимает ${(prefillMs / 1000).toFixed(2)} с — без Chunked Prefill и Prefix Caching он будет замораживать Decode соседей.`);
      }

      els.verdict.innerHTML = `<strong>Инженерный вывод:</strong> ${notes.join(' ')}`;
    }

    ['model', 'prec', 'gpuType', 'gpus', 'ctx', 'batch'].forEach((k) => {
      if (els[k]) els[k].addEventListener('input', recalcLlm);
    });

    rootEl.querySelectorAll('#llmPresets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.preset];
        if (!p) return;
        els.model.value = p.model;
        els.prec.value = p.prec;
        els.gpuType.value = p.gpuType;
        els.gpus.value = p.gpuCountIdx;
        els.ctx.value = p.ctxK;
        els.batch.value = p.batch;
        recalcLlm();
      });
    });
    recalcLlm();

    /* 2. Interactive LLM Serving Diagram Inspector */
    const llmNodes = {
      gateway: {
        title: 'AI Gateway: квоты TPM/RPM и приоритеты',
        latency: '2–6 мс',
        role: 'Проверяет лимиты по токенам в минуту (TPM), классифицирует запросы (Tier-0 интерактивный чат vs Tier-2 фоновый батч) и отсекает лишнее до GPU.',
        failure: 'Отсутствие разделения очередей позволяет ночному батч-джобу забить все слоты и уронить TTFT живым пользователям.',
        mitigation: 'Приоритетные очереди, предварительная резервация токенов в Redis, сброс низкоприоритетных задач при росте ожидания выше 300 мс.'
      },
      router: {
        title: 'Prefix-Aware & Load-Aware Router',
        latency: '1–3 мс',
        role: 'Хранит компактное Radix-дерево известных префиксов по репликам и выбирает узел с максимальным совпадением KV-кэша при условии, что его очередь не перегружена.',
        failure: 'Жёсткая привязка только по префиксу создаёт горячую точку (все клиенты с одним системным промптом валятся на одну реплику).',
        mitigation: 'Power-of-Two-Choices с учётом cache-affinity: если загрузка KV целевой реплики > 80%, трафик переливается на вторую реплику и префикс реплицируется.'
      },
      prefill: {
        title: 'Prefill GPU Pool (Compute-Optimized)',
        latency: 'TTFT: 80–600 мс (зависит от длины промпта)',
        role: 'Быстро прогоняет длинные входные промпты с высокой загрузкой тензорных ядер и передаёт готовые KV-блоки в Decode-пул по RDMA/InfiniBand.',
        failure: 'Медленная межсерверная сеть (обычный 10–25 Gbps Ethernet вместо RDMA 200–400 Gbps) съедает весь выигрыш от дезагрегации при передаче 1–2 ГБ KV-кэша.',
        mitigation: 'Применяйте дезагрегацию только при наличии RDMA/RoCEv2 и высокой доли длинных промптов; в меньших кластерах достаточно Chunked Prefill на объединённом пуле.'
      },
      decode: {
        title: 'Decode GPU Pool (PagedAttention + Continuous Batching)',
        latency: 'TPOT: 18–35 мс/токен',
        role: 'Держит большой активный батч (32–128 запросов) в стабильном ритме без прерываний от тяжёлых Prefill, эффективно утилизируя полосу HBM.',
        failure: 'Утечка незакрытых стримов или зависшие клиенты держат блоки KV-кэша занятыми до таймаута.',
        mitigation: 'Мгновенная отмена генерации при разрыве TCP/SSE-соединения, жёсткий лимит max_tokens и мониторинг preemption_count.'
      },
      stream: {
        title: 'SSE Streamer и учёт токенов',
        latency: 'Буферизация < 5 мс',
        role: 'Отправляет каждый токен клиенту через Server-Sent Events и в конце стрима возвращает точную разницу зарезервированных и потраченных токенов в биллинг/лимитер.',
        failure: 'Прокси буферизует ответ до 4 КБ — пользователь видит пустой экран 3 секунды, а потом сразу абзац текста.',
        mitigation: 'Отключение буферизации прокси (X-Accel-Buffering: no), heartbeat-комментарии для удержания соединения и асинхронный учёт токенов.'
      },
      semcache: {
        title: 'Семантический и точный кэш ответов',
        latency: '10–25 мс (в обход GPU)',
        role: 'Мгновенно отдаёт готовые ответы на частые повторяющиеся вопросы (FAQ, классификация, извлечение сущностей) с очень высоким порогом близости (≥ 0.96).',
        failure: 'Слишком низкий порог (например, 0.85) возвращает чужой ответ на похожий, но противоположный по смыслу вопрос («как включить» vs «как выключить»).',
        mitigation: 'Высокий порог + проверка сущностей/интента, изоляция по tenant_id и ACL, короткий TTL для быстро устаревающих фактов.'
      },
      fallback: {
        title: 'Каскад моделей и внешний Fallback',
        latency: 'Переключение за < 50 мс при Circuit Breaker Open',
        role: 'Направляет простые запросы на дешёвую 8B-модель (model routing), а при перегрузе своего GPU-кластера переливает избыток во внешний API.',
        failure: 'Несовместимость системных промптов и формата tool-calling между основной 70B и резервной моделью ломает клиентский парсер.',
        mitigation: 'Единый контракт Structured Outputs (JSON Schema / grammar-constrained decoding) и регулярные геймдеи переключения на fallback.'
      },
      spec: {
        title: 'Speculative Decoding и CPU/NVMe KV Offload',
        latency: 'Ускорение Decode в 1.5–2.5× на малых батчах',
        role: 'Черновая модель предлагает 4–6 токенов на верификацию, а редкие длинные сессии могут сбрасывать неактивный KV-кэш в CPU RAM (LMCache / Mooncake) между ходами диалога.',
        failure: 'Включение Speculative Decoding на пиковом батче 96+ перегружает compute и замедляет систему вместо ускорения.',
        mitigation: 'Динамический порог отключения спекуляции по размеру батча и асинхронная подгрузка KV из CPU RAM параллельно с маршрутизацией.'
      }
    };

    const llmInspector = rootEl.querySelector('#llmInspector');
    const llmSvgNodes = rootEl.querySelectorAll('#llmDiagramWidget .svg-node');

    function renderLlmInspector(key) {
      const info = llmNodes[key];
      if (!info || !llmInspector) return;
      llmSvgNodes.forEach((n) => n.classList.toggle('active', n.dataset.node === key));
      llmInspector.innerHTML = `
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

    llmSvgNodes.forEach((node) => {
      node.addEventListener('click', () => renderLlmInspector(node.dataset.node));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          renderLlmInspector(node.dataset.node);
        }
      });
    });
    renderLlmInspector('gateway');

    /* 3. Tabs */
    const tabsWidget = rootEl.querySelector('#llmLevelsWidget');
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
    rootEl.querySelectorAll('#llmTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Почему фаза Decode при batch=1 на H100 выдаёт всего ~1–2% использования вычислительных ядер, хотя GPU занят на 100%?',
        options: [
          'Потому что для генерации одного токена нужно прочитать все веса модели из HBM-памяти — фаза ограничена пропускной способностью памяти (memory-bandwidth-bound)',
          'Потому что Python GIL блокирует CUDA-ядра',
          'Потому что сетевая карта не успевает отправлять токены',
          'Потому что трансформеры на Decode используют только CPU'
        ],
        answer: 0,
        explanation: 'На каждом шаге Decode для одного токена прогоняются десятки гигабайт весов. Арифметическая интенсивность минимальна, пока вы не объедините десятки запросов в один батч (Continuous Batching).'
      },
      {
        q: '2. Какую главную проблему решает PagedAttention в vLLM?',
        options: [
          'Уменьшает число параметров самой языковой модели в 4 раза',
          'Заменяет механизм внимания на линейную регрессию',
          'Ускоряет скачивание весов модели из S3',
          'Устраняет внутреннюю и внешнюю фрагментацию VRAM под KV-кэш за счёт несмежных блоков фиксированного размера и позволяет делить общие префиксы через Copy-on-Write'
        ],
        answer: 3,
        explanation: 'Без PagedAttention заранее зарезервированные непрерывные буферы на max_seq_len съедают 60–80% памяти впустую. Страничная организация KV-кэша возвращает эту память под больший батч.'
      },
      {
        q: '3. У пользователей чата резко вырос TPOT p99 с 30 мс до 950 мс (текст «залипает» рывками), хотя суммарный QPS не вырос. В логах видно, что в этот момент пришли запросы анализа PDF на 40K токенов. В чём причина?',
        options: [
          'Утечка памяти в браузере клиента',
          'Длинный Prefill захватывает GPU на сотни миллисекунд и блокирует итерации Decode для всех остальных запросов в том же пуле',
          'Слишком маленький размер блока PagedAttention',
          'Сработала квантизация FP8'
        ],
        answer: 1,
        explanation: 'Совмещение тяжёлого compute-bound Prefill и чувствительного к паузам Decode на одном GPU вызывает всплески ITL. Лечится Chunked Prefill и/или дезагрегацией Prefill/Decode пулов.'
      },
      {
        q: '4. В вашем кластере 20 реплик vLLM. У всех запросов общий системный промпт и описание инструментов на 4 000 токенов, плюс многошаговая история диалога. Какую стратегию балансировки выбрать?',
        options: [
          'Строгий Round-Robin, чтобы размазать запросы равномерно',
          'Random балансировку с 5 ретраями',
          'Prefix-Aware маршрутизацию (по хэшу префикса / ID диалога) с проверкой текущей загруженности KV-кэша целевой реплики',
          'Направлять все запросы на одну реплику, пока она не вернёт 503'
        ],
        answer: 2,
        explanation: 'Prefix-Aware routing направляет запросы туда, где KV-блоки префикса уже горячие в VRAM, сокращая TTFT в разы. Проверка kv_cache_usage не даёт создать перегруженную горячую точку.'
      },
      {
        q: '5. Когда Speculative Decoding даёт наибольший выигрыш, а когда может даже навредить?',
        options: [
          'Всегда ускоряет в 3 раза независимо от нагрузки',
          'Работает только для фазы Prefill',
          'Снижает качество ответов пропорционально числу спекулятивных токенов',
          'Максимально ускоряет на малых/средних батчах (memory-bound режим) и предсказуемом тексте (код, JSON); при очень больших батчах (compute-bound) лишняя работа черновика и верификации может замедлить Decode'
        ],
        answer: 3,
        explanation: 'Speculative Decoding тратит «свободные» TFLOPS, пока GPU ждёт память HBM. Когда большой батч уже полностью нагрузил тензорные ядра, спекуляция конкурирует за compute и должна отключаться.'
      },
      {
        q: '6. Какая метрика лучше всего подходит для оценки реальной ёмкости кластера инференса при планировании закупки GPU?',
        options: [
          'Goodput — число запросов/токенов в секунду, одновременно уложившихся в оба SLO: по TTFT и по TPOT',
          'Средний процент GPU Utilization в nvidia-smi',
          'Максимальный throughput при batch=256 без ограничений задержки',
          'Количество загруженных слоёв модели на один сервер'
        ],
        answer: 0,
        explanation: 'Высокий сырой throughput бесполезен, если TTFT составляет 8 секунд или текст идёт по 4 токена в секунду. Только Goodput связывает утилизацию железа с качеством сервиса.'
      }
    ];

    const quizContainer = rootEl.querySelector('#llmQuizContainer');
    const quizResetBtn = rootEl.querySelector('#llmQuizResetBtn');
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
