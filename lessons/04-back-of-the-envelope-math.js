window.SD_LESSONS['04-back-of-the-envelope-math'] = {
  lead: 'Расчёты на салфетке нужны не ради красивой таблицы на доске. Они за три минуты показывают, в какой ресурс система упрётся первой — в пул соединений, в IOPS диска, в полосу сети или в хвостовую задержку на веерном запросе.',
  html: `
    <section class="lesson-section">
      <h2 id="latency-numbers">Справочник задержек современного железа</h2>
      <p>Классическая таблица Джеффа Дина 2012 года частично устарела: вращающиеся HDD в OLTP вытеснили NVMe SSD, а внутри дата-центров стоят 25–100 Gbps сети. Но порядки величин между уровнями иерархии памяти и сети по-прежнему задают физику любой архитектуры. Чтобы числа ощущались интуитивно, полезно масштабировать 1 наносекунду до 1 секунды человеческого времени:</p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Операция</th>
              <th>Реальное время</th>
              <th>Если 1 нс = 1 с</th>
              <th>Архитектурный вывод</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Доступ к L1 / L2 кэшу CPU</td>
              <td class="mono">~1 нс / ~4 нс</td>
              <td class="mono">1–4 секунды</td>
              <td>Линейные массивы (data-oriented layout) на порядок быстрее обхода указателей.</td>
            </tr>
            <tr>
              <td>Доступ к L3 кэшу / главной памяти (RAM)</td>
              <td class="mono">~15 нс / ~80–100 нс</td>
              <td class="mono">15 с / 1,5 минуты</td>
              <td>Промах мимо кэша процессора стоит ~100 тактов простоя.</td>
            </tr>
            <tr>
              <td>Системный вызов / переключение контекста</td>
              <td class="mono">~1–5 мкс</td>
              <td class="mono">15–80 минут</td>
              <td>Лишние syscalls в горячем цикле сжигают CPU; отсюда батчинг, <code>io_uring</code> и <code>sendfile</code>.</td>
            </tr>
            <tr>
              <td>Случайное чтение 4 КБ с NVMe SSD</td>
              <td class="mono">~50–120 мкс</td>
              <td class="mono">14–33 часа</td>
              <td>NVMe в 50–100× быстрее старых HDD (~5–10 мс), но всё равно в ~1 000× медленнее RAM.</td>
            </tr>
            <tr>
              <td>Чтение 1 МБ последовательно из RAM / NVMe</td>
              <td class="mono">~15 мкс / ~200–350 мкс</td>
              <td class="mono">4 ч / 3–4 дня</td>
              <td>Последовательный скан (WAL, Kafka, LSM compaction) на порядки дешевле случайного доступа.</td>
            </tr>
            <tr>
              <td>RTT внутри одной AZ (локальная сеть ЦОД)</td>
              <td class="mono">~0.3–0.8 мс</td>
              <td class="mono">3–9 дней</td>
              <td>Даже «мгновенный» поход в Redis по сети занимает ~0.5–1.5 мс. 50 последовательных RPC = 50 мс.</td>
            </tr>
            <tr>
              <td>RTT между AZ в одном регионе</td>
              <td class="mono">~1–2.5 мс</td>
              <td class="mono">11–29 дней</td>
              <td>Синхронный кворум между AZ обходится в +2–5 мс на коммит — приемлемо для большинства OLTP.</td>
            </tr>
            <tr>
              <td>RTT между регионами (Европа ↔ Восток США)</td>
              <td class="mono">~75–95 мс</td>
              <td class="mono">2,4–3 года</td>
              <td>Ограничено скоростью света в оптоволокне (~200 000 км/с). Синхронный трансатлантический запрос не бывает быстрее 80 мс.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="littles-law">Закон Литтла, теория очередей и «клюшка» насыщения</h2>
      <p>Большинство проблем производительности в продакшене рождается не потому, что сервер сломался, а потому, что утилизация ресурса перевалила за точку насыщения. Для оценки нужного числа потоков, воркеров и пула соединений достаточно двух формул.</p>
      <p><strong>Закон Литтла (Little’s Law)</strong> работает для любой стабильной системы независимо от распределения трафика:</p>
      <pre><code>L = λ × W</code></pre>
      <ul>
        <li><code>L</code> — среднее число запросов, одновременно находящихся в системе (concurrency / in-flight).</li>
        <li><code>λ</code> — скорость поступления запросов (RPS / QPS).</li>
        <li><code>W</code> — среднее время пребывания запроса в системе (latency, в секундах).</li>
      </ul>
      <p><strong>Пример на пальцах:</strong> на сервис приходит <code>λ = 2 000 RPS</code>, средний ответ <code>W = 0.05 с</code> (50 мс). В любой момент в работе находится <code>L = 2000 × 0.05 = 100</code> одновременных запросов. Теперь представим, что внешний API или БД замедлились с 50 мс до <code>1.5 с</code>. При том же трафике <code>L = 2000 × 1.5 = 3 000</code> одновременных запросов! Если у вас пул на 200 потоков или 100 соединений к БД, система мгновенно забивается очередью и ложится, хотя входной RPS не вырос ни на один процент.</p>

      <h3>Почему 85% загрузки CPU — это уже авария (модель M/M/1)</h3>
      <p>В простейшей очереди M/M/1 с коэффициентом загрузки <code>ρ = λ / μ</code> (где <code>μ = 1 / S</code> — пропускная способность сервера при чистом времени обработки <code>S</code>) среднее время ответа растёт нелинейно:</p>
      <pre><code>W = S / (1 - ρ)</code></pre>
      <p>При <code>ρ = 50%</code> задержка удваивается (<code>2×S</code>). При <code>ρ = 80%</code> — вырастает в <code>5×</code>. При <code>ρ = 95%</code> — в <code>20×</code>. При <code>ρ → 100%</code> очередь уходит в бесконечность. Именно поэтому в продакшене планируют рабочую загрузку CPU и пулов БД в коридоре <strong>50–70%</strong> на пике, оставляя запас под случайные микропики и фоновый GC/compaction.</p>

      <div class="widget-card" id="queueSimWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор закона Литтла и кривой насыщения (M/M/1 → пул воркеров)</div>
            <div class="widget-subtitle">Двигайте RPS, время обработки и размер пула — следите за точкой перегиба «клюшки»</div>
          </div>
          <span class="badge badge-accent">L = λ × W</span>
        </div>
        <div class="widget-body">
          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qRps">Входящий поток λ (RPS)</label>
                <span class="calc-field-val" id="qRpsVal"></span>
              </div>
              <input type="range" id="qRps" min="100" max="5000" step="50" value="1400" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qServiceMs">Чистое время обработки S (мс)</label>
                <span class="calc-field-val" id="qServiceVal"></span>
              </div>
              <input type="range" id="qServiceMs" min="5" max="150" step="5" value="25" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="qWorkers">Число воркеров / слотов пула (C)</label>
                <span class="calc-field-val" id="qWorkersVal"></span>
              </div>
              <input type="range" id="qWorkers" min="10" max="200" step="5" value="50" />
            </div>
          </div>

          <div class="diagram-canvas" style="padding: 4px 0 12px;">
            <svg class="arch-svg" id="queueCurveSvg" viewBox="0 0 760 210" role="img" aria-label="График зависимости времени ответа от утилизации ресурса"></svg>
          </div>

          <div class="calc-metrics" id="queueMetrics"></div>
          <div class="calc-verdict" id="queueVerdict"></div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="fanout-tail">Fan-out и амплификация хвостовых задержек (p99)</h2>
      <p>Если один экран собирает данные параллельно с <code>N</code> шардов или микросервисов и ждёт ответа от всех (scatter-gather), итоговое время ответа равно <code>max(t1, t2, ..., tN)</code>. Даже если каждый отдельный узел стабильно отвечает быстро в 99% случаев (<code>p99 = 40 мс</code>, а 1% тормозит до 800 мс), вероятность получить медленный ответ на странице растёт стремительно:</p>
      <pre><code>P(хотя бы 1 из N попал в хвост q) = 1 - (1 - q)^N</code></pre>
      <p>Как с этим борются в Google (<em>The Tail at Scale</em>) и высоконагруженных поисковых движках? Главный приём для <strong>идемпотентных чтений</strong> — <strong>Hedged Requests</strong> (подстраховочные запросы): если первый запрос к реплике A не ответил за <code>p95</code> (например, 15 мс), клиент отправляет дублирующий запрос к реплике B и берёт первый пришедший ответ, отменяя второй. Это добавляет всего <strong>+5%</strong> лишней нагрузки на кластер, но снижает вероятность двойного попадания в хвост с <code>q</code> до <code>q²</code> (с 1% до 0,01% на узел)!</p>

      <div class="widget-card" id="fanoutWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Калькулятор амплификации p99 и эффекта Hedged Requests</div>
            <div class="widget-subtitle">Посмотрите, как веерный запрос раздувает хвост и как подстраховка на p95 гасит его</div>
          </div>
          <span class="badge badge-violet">Tail at Scale</span>
        </div>
        <div class="widget-body">
          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="foWidth">Ширина fan-out (число параллельных узлов N)</label>
                <span class="calc-field-val" id="foWidthVal"></span>
              </div>
              <input type="range" id="foWidth" min="1" max="100" step="1" value="25" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="foTailPct">Доля медленных ответов на одном узле</label>
                <span class="calc-field-val" id="foTailVal"></span>
              </div>
              <input type="range" id="foTailPct" min="0.2" max="5" step="0.2" value="1" />
            </div>
          </div>

          <div class="calc-metrics" id="fanoutMetrics"></div>
          <div class="calc-verdict" id="fanoutVerdict"></div>
        </div>
      </div>

      <div class="callout callout-trap">
        <div class="callout-title">Когда Hedged Requests опасны</div>
        <p>Никогда не включайте hedged requests для неидемпотентных мутаций и не запускайте их, когда кластер уже перегружен: если медленные ответы вызваны не локальной GC-паузой одного узла, а общей перегрузкой базы, подстраховочные запросы только добьют кластер. В продакшене hedging всегда ограничивают токенами (retry/hedge budget не выше 5–10%).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="storage-math">Оценка хранилища с учётом индексов, WAL и оверхеда БД</h2>
      <p>Типичная ошибка расчёта на интервью: умножить размер JSON-полей (скажем, 200 байт) на 1 миллиард строк и объявить «нам нужно 200 ГБ диска». В реальной базе данных на диске окажется в <strong>3–6 раз больше</strong>. Откуда берётся разница?</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Статья расхода</th>
              <th>Типичный размер / множитель</th>
              <th>Почему нельзя забывать</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Заголовки кортежей (row header)</strong></td>
              <td class="mono">+24 байта на строку в PostgreSQL (+ выравнивание)</td>
              <td>Для узкой таблицы из двух <code>BIGINT</code> (16 байт) метаданные MVCC весят больше самих данных!</td>
            </tr>
            <tr>
              <td><strong>Индексы (Primary + 2–4 Secondary)</strong></td>
              <td class="mono">+50% — +150% к объёму таблицы</td>
              <td>Каждый B+Tree индекс хранит ключ, указатель на строку и заполнен в среднем на 65–75% (page fill factor).</td>
            </tr>
            <tr>
              <td><strong>Фрагментация и MVCC bloat</strong></td>
              <td class="mono">×1.25 — ×1.5</td>
              <td>Мёртвые версии строк до прохода VACUUM и полупустые страницы после сплитов B-Tree.</td>
            </tr>
            <tr>
              <td><strong>Репликация (RF)</strong></td>
              <td class="mono">×3 (или ×1.33–1.5 для Erasure Coding)</td>
              <td>На каждый гигабайт логических данных в кластере с RF=3 нужно 3 ГБ физического диска.</td>
            </tr>
            <tr>
              <td><strong>WAL, бэкапы и свободный запас диска</strong></td>
              <td class="mono">+20–30% пустого места обязательно</td>
              <td>При заполнении диска выше 80–85% резко деградирует LSM compaction (нужно место под слияние) и падает производительность SSD (wear leveling / GC).</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p><strong>Быстрая формула уровня Staff для OLTP-БД:</strong> берёте сырой размер полезной нагрузки, умножаете на <strong>2.5–3×</strong> (метаданные + индексы + фрагментация), умножаете на фактор репликации (обычно <strong>3</strong>) и делите на <strong>0.75</strong> (чтобы диск никогда не забивался выше 75%). Для логов и аналитики в ClickHouse/Parquet, наоборот, колоночное сжатие (ZSTD/LZ4) сжимает сырые данные в <strong>4–10×</strong>.</p>
    </section>

    <section class="lesson-section">
      <h2 id="sanity-checks">Проверка реалистичности оценок (Sanity Checks)</h2>
      <p>Ошибка в степени десятки (перепутать МБ с ГБ или биты с байтами) на собеседовании случается часто, но Staff-инженер ловит её сам через 10 секунд простыми контрольными ориентирами:</p>
      <ul>
        <li><strong>Степени двойки и десятки:</strong> <code>10³ = 1 КБ</code>, <code>10⁶ = 1 МБ</code>, <code>10⁹ = 1 ГБ</code>, <code>10¹² = 1 ТБ</code>, <code>10¹⁵ = 1 ПБ</code>. Сеть меряется в <strong>битах/с</strong>, диски в <strong>байтах/с</strong>: <code>10 Gbps ≈ 1.25 ГБ/с</code> (полезная полоса ~900 МБ/с после заголовков TCP/TLS).</li>
        <li><strong>Здравый смысл по пользователям:</strong> 100 млн DAU × 10 действий = 10⁹ действий/сутки ≈ <code>10 000 RPS</code> в среднем (делим на 10⁵), на пике ×5 = <code>50 000 RPS</code>. Если у вас на 100 000 пользователей вышло 2 млн RPS — вы ошиблись в нулях.</li>
        <li><strong>Реальные потолки одного узла (2025–2026):</strong>
          <ul>
            <li>Stateless Go/Rust/Java API: <code>10 000–50 000 RPS</code> на 8–16 vCPU (если нет тяжёлой криптографии/ML).</li>
            <li>PostgreSQL (NVMe, 32–64 vCPU): <code>5 000–15 000 write TPS</code>, <code>30 000–80 000 simple read QPS</code>, рабочий объём на один узел до <code>2–4 ТБ</code> (дальше бэкапы, VACUUM и реиндексация становятся болезненными).</li>
            <li>Redis (1 процесс): <code>80 000–150 000 cmd/s</code>, память на узел комфортно до <code>32–64 ГБ</code> (иначе fork() для RDB снапшота и failover занимают минуты).</li>
            <li>Kafka (1 брокер, NVMe, 10–25 Gbps): <code>500 МБ/с – 1.5 ГБ/с</code> суммарного I/O (вход + репликация + чтение консьюмерами).</li>
          </ul>
        </li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="levels-l4-l6">Как отвечают Middle, Senior и Staff: расчёт IoT-телеметрии</h2>
      <p>Постановка: <strong>«К системе подключено 5 млн датчиков. Каждый раз в 10 секунд шлёт JSON 500 байт. Хранить историю нужно 1 год. Оцените нагрузку и выберите архитектуру приёма и хранения».</strong></p>

      <div class="widget-card" id="levelTabsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение расчёта и выводов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Одни и те же входные данные — три уровня инженерной точности</div>
          </div>
          <span class="badge badge-violet">Кейс: 5M IoT-датчиков</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>

          <div class="tab-panel active" data-panel="l4">
            <p><strong>Расчёт:</strong> 5 млн / 10 с = 500 000 RPS. 500 000 × 500 байт = 250 МБ/с. Поставим PostgreSQL и пару серверов приёма, за год накопится «много терабайт».</p>
            <p><strong>Что сломается:</strong> один PostgreSQL захлебнётся на первых 20 000 write TPS (в 25 раз меньше нужного). За год 250 МБ/с × 3×10⁷ с ≈ <strong>7,5 ПБ сырых данных</strong> (а с репликацией RF=3 — 22,5 ПБ). Без сжатия и батчинга бюджет на диски убьёт проект.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не проверил масштаб диска на годовом горизонте и не сопоставил 500k write RPS с потолком БД.</div>
          </div>

          <div class="tab-panel" data-panel="l5">
            <p><strong>Расчёт:</strong> 500k RPS, входной трафик ~250 МБ/с (2 Гбит/с). Спереди ставит пул приёмников + Kafka, за ней ClickHouse / TimescaleDB с партиционированием по дням. Учитывает, что сырых данных ~7,5 ПБ/год, но колоночное сжатие (Gorilla/ZSTD) уменьшит объём в 5–8 раз до ~1–1,5 ПБ.</p>
            <p><strong>Сильные стороны:</strong> сразу видит невозможность OLTP-записи поштучно, переходит на батчевую вставку и колоночную TSDB с ретеншеном.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior — цифры напрямую продиктовали выбор Kafka + колоночного хранилища.</div>
          </div>

          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Оптимизирует протокол ещё на входе.</strong> 500 байт JSON на датчик — это 80% повторения имён ключей. Переход на бинарный Protobuf/CBOR + клиентский батчинг (слать пачку за 60 с вместо 1 пакета раз в 10 с, если SLA позволяет) снижает PPS в 6× (с 500k до 83k RPS) и входящую полосу в 4×.</p>
            <p><strong>2. Учитывает шторм реконнектов (Thundering Herd).</strong> Если у провайдера моргнула сеть, 5 млн датчиков одновременно откроют TLS-соединения. Считает CPU на TLS handshake и закладывает jitter на переподключение и MQTT/persistent connections с graceful backpressure.</p>
            <p><strong>3. Разделяет температуру данных (Tiered Storage).</strong> Последние 7–14 дней (горячие дашборды) лежат на NVMe в ClickHouse с быстрыми агрегациями; 15–365 дни переезжают в S3 (Parquet + ZSTD, ~×10 сжатие → ~750 ТБ в S3 стоят ~$17k/мес против ~$150k/мес на NVMe). Отдельно считает cross-AZ трафик Kafka (~750 МБ/с при RF=3) и включает сжатие lz4 на продюсерах.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> Staff-инженер пересчитывает задачу в деньги, протокол и сценарий массового реконнекта, а не только в голый QPS.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="traps">4 ловушки в расчётах мощности</h2>
      <div class="accordion-list" id="trapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>Планировать кластер под средний QPS, а не под пик и отказ зоны</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> посчитать 10 000 RPS в среднем и купить ровно 10 серверов по 1 000 RPS.</p>
            <p><strong>Правило N+1 и потерь AZ:</strong> вечерний пик обычно в 2–5× выше суточного среднего; при раскладке на 3 зоны доступности потеря одной AZ снимает 33% мощностей; плюс нужно держать утилизацию ≤70%. Реальный запас к среднему RPS — часто <strong>×4 – ×8</strong>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Забыть про асимметрию I/O при бэкапах, ребалансе и холодном кэше</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> считать только пользовательский трафик.</p>
            <p><strong>Реальность:</strong> если Redis с 95% hit-rate перезагрузится, трафик в основную базу мгновенно вырастет не на 5%, а в <strong>20 раз</strong> (с 5% промахов до 100%). То же происходит, когда узел Cassandra выходит из строя и кластер начинает стримить 2 ТБ для восстановления реплики.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Считать только байты, игнорируя PPS (пакеты/запросы в секунду)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> «У нас всего 50 МБ/с — любая 1 Gbps карта справится».</p>
            <p><strong>Реальность:</strong> 50 МБ/с, состоящие из 500 000 крошечных HTTP-запросов по 100 байт, упрутся в прерывания сетевой карты (softirq), парсинг заголовков и syscalls задолго до заполнения полосы. Всегда проверяйте оба предела: <strong>throughput (МБ/с)</strong> и <strong>rate (RPS / IOPS / PPS)</strong>.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Путать «биты» и «байты» и ломать расчёт сети в 8 раз</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Ошибка:</strong> 100 000 RPS × 10 КБ = 1 ГБ/с → «хватит 1 Gbps канала».</p>
            <p><strong>Реальность:</strong> 1 ГБ/с = <strong>8 Гбит/с</strong> (с накладными расходами ~9–10 Гбит/с). Одного 1 Gbps линка не хватит в восемь раз — нужен минимум 10 Gbps интерфейс, а с запасом под пики — 25 Gbps.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="self-check">Проверка мышления: 6 расчётных задач</h2>
      <div class="widget-card" id="quizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр: закон Литтла, очереди, fan-out и оценка дисков</div>
            <div class="widget-subtitle">6 коротких задач — считайте в уме, как на реальном интервью</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="quizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="quizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="practice">Практика и первоисточники</h2>
      <p>Откройте <strong>«Заметки»</strong> (клавиша <kbd>N</kbd>) и за 5 минут без калькулятора сделайте три прикидки:</p>
      <ol>
        <li>Сервис обрабатывает <code>3 000 RPS</code> со средним временем ответа <code>40 мс</code>. Сколько одновременных запросов в полёте (<code>L</code>)? Что случится с пулом из 200 соединений к БД, если задержка БД вырастет до <code>150 мс</code>?</li>
        <li>Платформа видеостриминга отдаёт <code>50 000</code> одновременных потоков с битрейтом <code>4 Мбит/с</code>. Сколько Гбит/с исходящего трафика (egress) потребуется?</li>
        <li>Таблица заказов растёт на <code>5 млн</code> строк в сутки, сырая строка — <code>400 байт</code>, есть 3 B-Tree индекса, репликация RF=3. Сколько физического диска заложить на 3 года с запасом 25% пустого места?</li>
      </ol>

      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="practiceNotesBtn">Открыть панель заметок и записать расчёт</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Jeff Dean — «Numbers Everyone Should Know» &amp; Colin Scott’s Interactive Latency Table</strong> — базовые порядки задержек железа и сети с учётом эволюции NVMe и дата-центровых сетей.</li>
        <li><strong>Brendan Gregg — «Systems Performance» (2nd ed.)</strong> — глубокий разбор теории очередей, утилизации, USE-метода и причин насыщения CPU, памяти и дисков.</li>
        <li><strong>Jeff Dean, Luiz André Barroso — «The Tail at Scale» (2013)</strong> — математика fan-out, hedged requests, tied requests и микропартиционирование.</li>
        <li><strong>Marc Brooker — «Little’s Law, Scalability and Fault Tolerance»</strong> — прикладной разбор того, как рост latency превращает нормальный трафик в исчерпание пулов.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Little's Law & Queue Saturation Simulator */
    const qRps = rootEl.querySelector('#qRps');
    const qServiceMs = rootEl.querySelector('#qServiceMs');
    const qWorkers = rootEl.querySelector('#qWorkers');
    const qRpsVal = rootEl.querySelector('#qRpsVal');
    const qServiceVal = rootEl.querySelector('#qServiceVal');
    const qWorkersVal = rootEl.querySelector('#qWorkersVal');
    const qCurveSvg = rootEl.querySelector('#queueCurveSvg');
    const qMetrics = rootEl.querySelector('#queueMetrics');
    const qVerdict = rootEl.querySelector('#queueVerdict');

    function updateQueueSim() {
      if (!qRps || !qCurveSvg) return;
      const lambda = Number(qRps.value);
      const S_ms = Number(qServiceMs.value);
      const C = Number(qWorkers.value);

      qRpsVal.textContent = `${lambda} RPS`;
      qServiceVal.textContent = `${S_ms} мс`;
      qWorkersVal.textContent = `${C} слотов`;

      const S_sec = S_ms / 1000;
      const maxCap = C / S_sec; // max RPS
      const rho = lambda / maxCap;
      const saturated = rho >= 0.99;

      // Approximate M/M/c waiting factor using Kingman/Erlang-C scaled approximation for smooth intuition:
      // For c workers, queue delay scales ~ (rho^(sqrt(2*(c+1))-1)) / (c*(1-rho)) * S
      let waitMs = 0;
      let totalMs = S_ms;
      if (saturated) {
        waitMs = Infinity;
        totalMs = Infinity;
      } else {
        const expPower = Math.sqrt(2 * (C + 1)) - 1;
        waitMs = (Math.pow(rho, expPower) / (C * (1 - rho))) * S_ms * (C > 1 ? 1.8 : 1);
        // Also compare with single-queue M/M/1 normalized curve for visual clarity
        totalMs = S_ms + waitMs;
      }

      const concurrencyL = saturated ? Infinity : lambda * (totalMs / 1000);

      // Draw utilization vs latency hockey-stick SVG (M/M/1 normalized curve W/S = 1/(1-rho) for clear visual intuition)
      const W_svg = 760;
      const H_svg = 210;
      const padL = 58;
      const padR = 24;
      const padT = 20;
      const padB = 34;
      const plotW = W_svg - padL - padR;
      const plotH = H_svg - padT - padB;
      const maxMult = 12; // y-axis up to 12x S

      const pts = [];
      for (let r = 0.02; r <= 0.93; r += 0.015) {
        const mult = Math.min(maxMult, 1 / (1 - r));
        const x = padL + r * plotW;
        const y = padT + plotH - ((mult - 1) / (maxMult - 1)) * plotH;
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }

      const curRhoClamped = Math.min(0.97, Math.max(0.02, rho));
      const curMult = saturated ? maxMult : Math.min(maxMult, 1 / (1 - curRhoClamped));
      const dotX = padL + curRhoClamped * plotW;
      const dotY = padT + plotH - ((curMult - 1) / (maxMult - 1)) * plotH;
      const dotColor = rho >= 0.85 ? 'var(--rose)' : rho >= 0.7 ? 'var(--amber)' : 'var(--emerald)';
      const x70 = padL + 0.7 * plotW;
      const x85 = padL + 0.85 * plotW;

      qCurveSvg.innerHTML = `
        <rect x="${x70}" y="${padT}" width="${x85 - x70}" height="${plotH}" fill="var(--amber-soft)" opacity="0.65" />
        <rect x="${x85}" y="${padT}" width="${padL + plotW - x85}" height="${plotH}" fill="var(--rose-soft)" opacity="0.7" />
        <line x1="${padL}" y1="${padT + plotH}" x2="${padL + plotW}" y2="${padT + plotH}" stroke="var(--border-strong)" stroke-width="1.2" />
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--border-strong)" stroke-width="1.2" />
        <line x1="${x70}" y1="${padT}" x2="${x70}" y2="${padT + plotH}" stroke="var(--amber)" stroke-dasharray="4 3" stroke-width="1" />
        <line x1="${x85}" y1="${padT}" x2="${x85}" y2="${padT + plotH}" stroke="var(--rose)" stroke-dasharray="4 3" stroke-width="1" />
        <polyline fill="none" stroke="var(--accent)" stroke-width="2.5" points="${pts.join(' ')}" />
        <circle cx="${dotX.toFixed(1)}" cy="${dotY.toFixed(1)}" r="7" fill="${dotColor}" stroke="var(--surface)" stroke-width="2.5" />
        <text x="${padL + plotW / 2}" y="${H_svg - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-family="var(--font-mono)">Утилизация ресурса ρ (0% → 100%)</text>
        <text x="${padL - 8}" y="${padT + 10}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-family="var(--font-mono)">12×S</text>
        <text x="${padL - 8}" y="${padT + plotH}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-family="var(--font-mono)">1×S</text>
        <text x="${x70 + 4}" y="${padT + 13}" fill="var(--amber)" font-size="10" font-family="var(--font-mono)" font-weight="700">70% зона риска</text>
        <text x="${x85 + 4}" y="${padT + 26}" fill="var(--rose)" font-size="10" font-family="var(--font-mono)" font-weight="700">85%+ срыв</text>
        <text x="${Math.min(padL + plotW - 75, Math.max(padL + 10, dotX - 40))}" y="${Math.max(padT + 14, dotY - 12)}" fill="${dotColor}" font-size="11" font-family="var(--font-mono)" font-weight="700">ρ = ${(rho * 100).toFixed(0)}%</text>
      `;

      qMetrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Утилизация пула (ρ)</div>
          <div class="metric-value" style="color: ${dotColor};">${(rho * 100).toFixed(1)}%</div>
          <div class="metric-hint">потолок пула: ${Math.round(maxCap)} RPS</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Итоговый ответ (W = S + Wq)</div>
          <div class="metric-value">${saturated ? '∞ (очередь)' : `${totalMs.toFixed(1)} мс`}</div>
          <div class="metric-hint">${saturated ? 'вход превышает мощность' : `из них ожидание в очереди: ${waitMs.toFixed(1)} мс`}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Запросов в полёте (L = λ×W)</div>
          <div class="metric-value">${saturated ? `> ${C} (переполнен)` : concurrencyL.toFixed(1)}</div>
          <div class="metric-hint">из ${C} доступных воркеров</div>
        </div>
      `;

      if (saturated) {
        qVerdict.innerHTML = `<strong>Перегрузка (ρ ≥ 100%):</strong> пул из ${C} воркеров физически пропускает максимум ${Math.round(maxCap)} RPS при S=${S_ms} мс. Очередь растёт неограниченно, клиенты падают по таймауту. Нужно либо добавить воркеры/инстансы (минимум ${Math.ceil((lambda * S_sec) / 0.7)} слотов для ρ=70%), либо ускорить S, либо включить load shedding.`;
      } else if (rho >= 0.8) {
        qVerdict.innerHTML = `<strong>Опасная близость к «клюшке» (ρ = ${(rho * 100).toFixed(0)}%):</strong> любой микропик трафика на +15% или небольшая пауза БД на +10 мс мгновенно опрокинут пул в бесконечную очередь. Рекомендуемый размер пула для безопасной загрузки 65–70%: <strong>~${Math.ceil((lambda * S_sec) / 0.68)} слотов</strong>.`;
      } else {
        qVerdict.innerHTML = `<strong>Стабильный режим (ρ = ${(rho * 100).toFixed(0)}%):</strong> очередь почти пуста (${waitMs.toFixed(1)} мс), по закону Литтла одновременно занято ~${concurrencyL.toFixed(0)} из ${C} слотов. Есть запас под пики и деградацию одной зоны доступности.`;
      }
    }

    [qRps, qServiceMs, qWorkers].forEach((el) => {
      if (el) el.addEventListener('input', updateQueueSim);
    });
    updateQueueSim();

    /* 2. Fan-out Tail Latency & Hedged Requests Calculator */
    const foWidth = rootEl.querySelector('#foWidth');
    const foTailPct = rootEl.querySelector('#foTailPct');
    const foWidthVal = rootEl.querySelector('#foWidthVal');
    const foTailVal = rootEl.querySelector('#foTailVal');
    const foMetrics = rootEl.querySelector('#fanoutMetrics');
    const foVerdict = rootEl.querySelector('#fanoutVerdict');

    function updateFanout() {
      if (!foWidth || !foTailPct) return;
      const N = Number(foWidth.value);
      const qPct = Number(foTailPct.value);
      const q = qPct / 100;

      foWidthVal.textContent = `${N} узлов`;
      foTailVal.textContent = `${qPct.toFixed(1)}%`;

      const pSlowNoHedge = 1 - Math.pow(1 - q, N);
      // With hedging triggered at p95: 5% requests get a second copy; both fail tail with probability q^2
      const qHedged = q * q;
      const pSlowHedged = 1 - Math.pow(1 - qHedged, N);

      foMetrics.innerHTML = `
        <div class="metric-tile">
          <div class="metric-label">Без Hedging: доля медленных страниц</div>
          <div class="metric-value" style="color: ${pSlowNoHedge > 0.1 ? 'var(--rose)' : pSlowNoHedge > 0.03 ? 'var(--amber)' : 'var(--emerald)'};">${(pSlowNoHedge * 100).toFixed(1)}%</div>
          <div class="metric-hint">1 - (1 - ${qPct.toFixed(1)}%)^${N}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">С Hedged Requests (триггер p95)</div>
          <div class="metric-value" style="color: var(--emerald);">${(pSlowHedged * 100).toFixed(2)}%</div>
          <div class="metric-hint">вероятность обоих хвостов q² = ${(qHedged * 100).toFixed(4)}%</div>
        </div>
        <div class="metric-tile">
          <div class="metric-label">Цена подстраховки по трафику</div>
          <div class="metric-value">+5%</div>
          <div class="metric-hint">дублируются только 5% запросов после p95</div>
        </div>
      `;

      foVerdict.innerHTML = `<strong>Вывод:</strong> при веерном опросе <strong>${N} узлов</strong> даже безобидные ${qPct.toFixed(1)}% медленных ответов на одном узле превращаются в <strong>${(pSlowNoHedge * 100).toFixed(1)}% тормозящих пользовательских страниц</strong>. Включение Hedged Requests по порогу p95 для идемпотентных чтений роняет эту долю до <strong>${(pSlowHedged * 100).toFixed(2)}%</strong> ценой всего +5% нагрузки (при условии независимых сбоев реплик).`;
    }

    if (foWidth && foTailPct) {
      foWidth.addEventListener('input', updateFanout);
      foTailPct.addEventListener('input', updateFanout);
      updateFanout();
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

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. На API приходит 1 000 RPS, средняя длительность запроса — 200 мс. Сколько запросов одновременно находится в обработке по закону Литтла?',
        options: [
          '50 запросов',
          '200 запросов',
          '5 000 запросов',
          'Невозможно посчитать без знания p99'
        ],
        answer: 1,
        explanation: 'L = λ × W = 1 000 RPS × 0.2 с = 200 одновременных запросов. Закон Литтла точен для средних величин при любом законе распределения задержек.'
      },
      {
        q: '2. У вашего сервиса пул соединений к БД рассчитан на 100 слотов, средняя нагрузка — 500 RPS при времени запроса 40 мс (L = 20). Из-за пропавшего индекса время запроса к БД выросло до 400 мс. Что произойдёт при том же трафике 500 RPS?',
        options: [
          'Загрузка пула просто вырастет до 50%',
          'Требуемая конкурентность станет L = 500 × 0.4 = 200, что в 2 раза выше размера пула (100) — возникнет неуправляемая очередь и таймауты',
          'Ничего страшного, потому что входящий RPS не вырос',
          'Соединения автоматически ускорятся за счёт кэша ОС'
        ],
        answer: 1,
        explanation: 'Классический эффект закона Литтла: рост latency в 10 раз при неизменном RPS увеличивает потребность в слотах в 10 раз. Пул на 100 соединений мгновенно упирается в 100% насыщение.'
      },
      {
        q: '3. Сервис отдаёт 25 000 ответов в секунду средним размером 50 КБ. Какова примерная исходящая сетевая полоса (egress)?',
        options: [
          'Около 1.25 Гбит/с — хватит одного 2 Gbps линка',
          'Около 1.25 ГБ/с, то есть ~10 Гбит/с — один 10 Gbps интерфейс уже на пределе',
          'Около 125 МБ/с',
          'Около 100 Гбит/с'
        ],
        answer: 1,
        explanation: '25 000 × 50 КБ ≈ 1.25 × 10^9 байт/с ≈ 1.25 ГБ/с. Умножаем на 8 бит = 10 Гбит/с. С учётом заголовков TCP/TLS реальный лимит 10 Gbps карты (~9 Гбит/с) уже превышен.'
      },
      {
        q: '4. В PostgreSQL хранится 1 миллиард коротких событий по 100 байт полезных данных, плюс 3 B-Tree индекса и репликация RF=3. Какая оценка физического диска реалистична?',
        options: [
          'Ровно 100 ГБ',
          '300 ГБ (100 ГБ × 3 реплики)',
          'Около 900 ГБ – 1.2 ТБ (учёт заголовков MVCC, индексов, фрагментации, RF=3 и 25% запаса пустого диска)',
          'Около 10 ТБ'
        ],
        answer: 2,
        explanation: '100 ГБ сырых данных в PostgreSQL с row headers (+24B), тремя B-Tree индексами и bloat займут ~250–300 ГБ на узел. При RF=3 это 750–900 ГБ, а с запасом 25% под VACUUM/WAL и рост нужно закладывать ~1–1.2 ТБ.'
      },
      {
        q: '5. Поисковый агрегатор параллельно опрашивает 50 шардов. У каждого шарда 1% запросов тормозит (p99). Какая примерно доля поисковых запросов попадёт в хвост без hedged requests?',
        options: [
          '1%',
          '5%',
          'Около 39% (1 - 0.99^50)',
          '50%'
        ],
        answer: 2,
        explanation: '0.99^50 ≈ 0.605 — только 60,5% запросов получат быстрый ответ от всех 50 шардов одновременно. Остальные ~39,5% будут ждать самый медленный шард.'
      },
      {
        q: '6. Команда хвастается, что кластер БД стабильно работает на 92% утилизации CPU, значит железо не простаивает. Почему Staff-инженер забьёт тревогу?',
        options: [
          'CPU при 92% перегревается физически',
          'По теории очередей выше 80–85% система находится на вертикальном участке «клюшки»: малейший всплеск трафика, GC или потеря одной AZ вызовут скачок p99 в разы и каскадные таймауты',
          'При 92% отключается репликация',
          'Тревогу бить не нужно, 92% — идеальная экономия облака'
        ],
        answer: 1,
        explanation: 'Экономия 20% серверов ценой работы на 92% утилизации обнуляется первым же вечерним пиком или выходом одной ноды из строя. Здоровый потолок для latency-sensitive сервисов — 50–70%.'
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
