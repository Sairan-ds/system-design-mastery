window.SD_LESSONS['16-distributed-cache'] = {
  lead: 'Распределённый кэш легко ускоряет чтение в 20–50 раз, пока всё работает штатно. Но одна ошибка в стратегии инвалидации, промах по горячему ключу или неудачная команда в Redis способны обрушить основную базу за секунды.',
  html: `
    <section class="lesson-section">
      <h2 id="cache-patterns">Паттерны взаимодействия кэша и базы данных</h2>
      <p>Выбор между Cache-Aside, Read-Through, Write-Through и Write-Behind задаёт p99, длительность окна устаревших данных и риск потери записей при отключении питания.</p>

      <div class="widget-card" id="cachePatternWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение стратегий кэширования (интерактивный разбор)</div>
            <div class="widget-subtitle">Переключайте паттерны, чтобы увидеть поток операций, гонки и область применения</div>
          </div>
          <span class="badge badge-accent">Read / Write Paths</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist" id="cachePatternTabs">
            <button type="button" class="tab-btn active" data-cpat="aside">Cache-Aside (Lazy)</button>
            <button type="button" class="tab-btn" data-cpat="readthrough">Read-Through</button>
            <button type="button" class="tab-btn" data-cpat="writethrough">Write-Through</button>
            <button type="button" class="tab-btn" data-cpat="writebehind">Write-Behind (Back)</button>
          </div>
          <div id="cachePatternDetail"></div>
        </div>
      </div>

      <div class="callout callout-staff">
        <div class="callout-title">Тонкая гонка в Cache-Aside: «удалять» лучше, чем «обновлять»</div>
        <p>При изменении записи в БД возникает соблазн сразу обновить ключ в кэше (<code>DB.Update → Cache.Set</code>). Но при двух конкурентных обновлениях (Запрос A и Запрос B) порядок может перепутаться: B обновил БД позже A, но <code>Cache.Set(A)</code> доехал до Redis позже <code>Cache.Set(B)</code> — в кэше застряло старое значение до конца TTL. Поэтому стандартная практика: <strong>DB.Update → Cache.Delete</strong> (invalidate), а в особо чувствительных сценариях используют Facebook <strong>Memcache Leases</strong> (версионный токен запрещает старому чтению записать устаревшее значение в кэш).</p>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="eviction-memory">Алгоритмы вытеснения и фрагментация памяти</h2>
      <p>Память кэша всегда ограничена. Когда RAM заканчивается, кэш решает, какой ключ выкинуть:</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Алгоритм</th>
              <th>Идея</th>
              <th>Сильная сторона и слабое место</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>LRU (Least Recently Used)</strong></td>
              <td>Вытесняет самый давно запрашиваемый ключ</td>
              <td>Прост (хеш-таблица + двусвязный список <code>O(1)</code>), но чувствителен к разовому скану (scan pollution): ночной бэкап или бот вымывают весь горячий рабочий набор.</td>
            </tr>
            <tr>
              <td><strong>LFU (Least Frequently Used)</strong></td>
              <td>Вытесняет ключ с наименьшим числом обращений</td>
              <td>Защищает популярные ключи от сканов, но требует экспоненциального затухания счётчиков (decay), иначе вчерашний хит навечно займёт память.</td>
            </tr>
            <tr>
              <td><strong>W-TinyLFU (Caffeine)</strong></td>
              <td>Малое окно LRU + фильтр допуска на Count-Min Sketch (частоты)</td>
              <td>Новый ключ попадает в главный кэш только если его частота выше вытесняемого кандидата; даёт на 10–30% выше Hit Ratio при минимальной памяти.</td>
            </tr>
            <tr>
              <td><strong>Approximated LRU/LFU (Redis)</strong></td>
              <td>Случайная выборка <code>maxmemory-samples</code> (по умолчанию 5–10 ключей) и удаление худшего</td>
              <td>Экономит 16 байт указателей на каждый ключ (миллиарды ключей), при выборке 10 ключей почти не уступает точному LRU.</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h3>Slab Allocator (Memcached) против jemalloc (Redis)</h3>
      <ul>
        <li><strong>Memcached</strong> режет память на страницы по 1 МБ, разбитые на фиксированные классы чанков (<em>slabs</em>: 96 Б, 120 Б, 152 Б, ... с шагом 1.25×). Это убирает внешнюю фрагментацию и работает быстро на многих потоках. Ловушка — <strong>Slab Calcification</strong>: если раньше 80% объектов весили по 2 КБ, память навсегда закрепилась за 2-КБ слэбами; при смене профиля на 8-КБ объекты новые ключи теснятся в крошечной доле памяти (лечится <code>slab_automove</code>).</li>
        <li><strong>Redis</strong> использует аллокатор <code>jemalloc</code> (и однопоточное исполнение команд с многопоточным сетевым I/O). При частых перезаписях значений разного размера возникает <code>mem_fragmentation_ratio &gt; 1.5</code> — лечится включением <code>activedefrag yes</code>.</li>
      </ul>
    </section>

    <section class="lesson-section">
      <h2 id="stampede-simulator">Триада катастроф кэша: Stampede, Penetration, Avalanche</h2>
      <p>На высоком трафике кэш становится несущей стеной, за которой стоит сравнительно хрупкая БД. Если эта стена пробивается одновременно тысячами запросов, база падает мгновенно. Проверьте в симуляторе, как ведут себя четыре механизма защиты при истечении TTL одного горячего ключа.</p>

      <div class="widget-card" id="stampedeWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Симулятор Cache Stampede (Thundering Herd)</div>
            <div class="widget-subtitle">Задайте трафик на горячий ключ и выберите стратегию защиты БД при истечении TTL</div>
          </div>
          <span class="badge badge-rose" id="stampedeStatusBadge">Удар по БД</span>
        </div>
        <div class="widget-body">
          <div class="calc-presets" id="stampedeDefenseBar">
            <button type="button" class="preset-btn active" data-def="none">Без защиты (наивный Cache-Aside)</button>
            <button type="button" class="preset-btn" data-def="local">Local Singleflight (на поде)</button>
            <button type="button" class="preset-btn" data-def="lease">Distributed Lease / Mutex (Redis)</button>
            <button type="button" class="preset-btn" data-def="xfetch">Probabilistic Early Expiration (XFetch)</button>
          </div>

          <div class="calc-controls">
            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stQps">Трафик на один горячий ключ (QPS)</label>
                <span class="calc-field-val" id="stQpsVal">12 000</span>
              </div>
              <input type="range" id="stQps" min="500" max="50000" step="500" value="12000" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stDbMs">Время пересчёта ключа в БД (мс)</label>
                <span class="calc-field-val" id="stDbMsVal">150 мс</span>
              </div>
              <input type="range" id="stDbMs" min="20" max="500" step="10" value="150" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stPods">Число подов приложения</label>
                <span class="calc-field-val" id="stPodsVal">40 подов</span>
              </div>
              <input type="range" id="stPods" min="2" max="200" step="2" value="40" />
            </div>

            <div class="calc-field">
              <div class="calc-field-top">
                <label for="stDbCap">Предел БД по конкурентным тяжёлым запросам</label>
                <span class="calc-field-val" id="stDbCapVal">120 слотов</span>
              </div>
              <input type="range" id="stDbCap" min="20" max="500" step="10" value="120" />
            </div>
          </div>

          <div class="calc-metrics" id="stampedeMetrics"></div>
          <div class="calc-verdict" id="stampedeVerdict"></div>
        </div>
      </div>

      <h3>Как лечат все три катастрофы кэша</h3>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Проблема</th>
              <th>Механика сбоя</th>
              <th>Инженерная защита</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Cache Stampede / Dogpile</strong></td>
              <td>Истёк TTL одного сверхпопулярного ключа; 2 000 потоков за 150 мс одновременно идут пересчитывать его в БД</td>
              <td><code>singleflight</code> (внутри пода), распределённый mutex/lease (только 1 воркер идёт в БД, остальные ждут или читают stale), <strong>XFetch</strong>: раннее вероятностное обновление по формуле <code>now − Δ·β·ln(rand()) ≥ expiry</code></td>
            </tr>
            <tr>
              <td><strong>Cache Penetration</strong></td>
              <td>Атака или баг шлёт запросы по несуществующим ключам (<code>user_id = -999</code>); каждый запрос пробивает кэш и бьёт в БД</td>
              <td>Кэширование пустого маркера (<code>NULL</code> с коротким TTL 30–60 с) + <strong>Bloom Filter / Cuckoo Filter</strong> перед БД (10 бит на ключ → ~1% ложных срабатываний)</td>
            </tr>
            <tr>
              <td><strong>Cache Avalanche</strong></td>
              <td>Миллион ключей получили одинаковый TTL (например, прогрев в 00:00 на 1 час) и протухли в одну секунду, либо упал целый шард кэша</td>
              <td><strong>TTL Jitter</strong> (<code>baseTTL + random(0, 15%)</code>), фоновый прогрев, резервный <strong>Gutter Pool</strong> (как в Facebook Memcache) и circuit breaker перед БД</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cluster-architecture">Кластеризация: Redis Cluster против Memcached + Mcrouter</h2>
      <p>Когда рабочий набор превышает память одного сервера (64–256 ГБ) или трафик превышает 100–150k команд/с одного потока Redis, кэш шардируют.</p>
      <ul>
        <li><strong>Redis Cluster:</strong> делит пространство ключей на <strong>16 384 хеш-слота</strong> (<code>CRC16(key) % 16384</code>), распределённых между мастер-узлами (каждый мастер имеет 1–2 асинхронных реплики). Клиент держит карту слотов локально; если слот переехал, Redis отвечает <code>MOVED</code> или <code>ASK</code>. Чтобы многоключевые операции (<code>MGET</code>, Lua) работали на одном шарде, используют <strong>hash tags</strong>: <code>{user:42}:profile</code> и <code>{user:42}:cart</code> попадут в один слот.</li>
        <li><strong>Memcached + Mcrouter / Twemproxy (подход Meta):</strong> сам Memcached не знает о кластере — консистентным хешированием, репликацией и маршрутизацией занимается прокси-слой (Mcrouter). При падении одного узла Memcached вместо мгновенного перехеширования (которое создаст лавину промахов) Mcrouter временно перенаправляет промахи на небольшой выделенный <strong>Gutter Pool</strong> с коротким TTL, спасая базу от шторма.</li>
      </ul>

      <div class="widget-card" id="cacheLevelsWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Сравнение ответов: L4 vs L5 vs L6+</div>
            <div class="widget-subtitle">Кейс: «Ускорьте выдачу карточек и профилей (500k read RPS), где 1% звёздных профилей собирает 35% всего трафика»</div>
          </div>
          <span class="badge badge-violet">Кэш + Hot Keys</span>
        </div>
        <div class="widget-body">
          <div class="tabs-bar" role="tablist">
            <button type="button" class="tab-btn active" data-tab="l4">L4 · Middle</button>
            <button type="button" class="tab-btn" data-tab="l5">L5 · Senior</button>
            <button type="button" class="tab-btn" data-tab="l6">L6+ · Staff / Principal</button>
          </div>
          <div class="tab-panel active" data-panel="l4">
            <p><strong>Решение:</strong> поставим один большой Redis перед PostgreSQL с Cache-Aside и TTL 10 минут. При обновлении профиля делаем <code>SET</code> нового значения в Redis.</p>
            <p><strong>Что сломается:</strong> 500k RPS превысят потолок одного потока Redis (~100–150k ops/s), <code>SET</code> при обновлении создаст гонку перезаписи старыми данными, а протухание ключа звезды положит PostgreSQL.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> не учтены однопоточный потолок Redis, перекос трафика и защита от stampede.</div>
          </div>
          <div class="tab-panel" data-panel="l5">
            <p><strong>Решение:</strong> Redis Cluster на 8 шардов (плюс read-реплики), Cache-Aside с удалением ключа при записи (<code>DEL</code>), TTL с jitter ±15%, кэширование пустых ответов от penetration и <code>singleflight</code> на приложении против stampede.</p>
            <p><strong>Что ещё сломается под нагрузкой:</strong> 35% трафика (175k RPS) по звёздным ключам всё равно прилетят в 1–2 конкретных шарда Redis Cluster и положат их сетевую карту/CPU, несмотря на 8 шардов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> сильный Senior. Осталась нерешённой проблема горячих ключей на уровне отдельного шарда.</div>
          </div>
          <div class="tab-panel" data-panel="l6">
            <p><strong>1. Вводит двухуровневый кэш (L1 In-Process + L2 Redis Cluster) для горячих ключей.</strong> Топ-0.1% самых горячих ключей кэшируется локально в памяти подов приложения (Caffeine/W-TinyLFU с коротким TTL 5–15 с или инвалидацией через Redis Client-Side Caching / Pub-Sub). Это мгновенно снимает 175k RPS с сети Redis и роняет p99 до долей миллисекунды.</p>
            <p><strong>2. Альтернативно реплицирует горячий ключ (Key Splitting).</strong> Если локальный кэш недопустим, горячий ключ дублируют с суффиксом <code>profile:star#{0..7}</code> на разные шарды (или разрешают чтение с нескольких read-реплик), распределяя чтение по всему кластеру.</p>
            <p><strong>3. Продумывает отказ кэша и память.</strong> Закладывает XFetch/lease против stampede, настраивает лимит <code>maxmemory</code> с запасом 30% под Copy-on-Write при BGSAVE (или вообще отключает RDB/AOF на чистом кэше!), использует компактную бинарную сериализацию (Protobuf + zstd для крупных значений) и проверяет деградацию БД при потере 1 из 8 шардов.</p>
            <div class="level-verdict"><strong>Вердикт:</strong> уровень Staff. Решены горячие ключи (L1/L2), CoW OOM, сериализация и защита от отказа шарда.</div>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cache-traps">5 производственных ловушек распределённого кэша</h2>
      <div class="accordion-list" id="cacheTrapsAccordion">
        <div class="accordion-item open">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">01</span>OOM в Redis из-за fork() Copy-on-Write во время RDB/AOF снимка</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> сервер Redis на 64 ГБ RAM заполнен на 50 ГБ. По расписанию запускается <code>BGSAVE</code> через системный вызов <code>fork()</code>. Под высокой нагрузкой записи страницы памяти начинают копироваться (Copy-on-Write), потребление RAM удваивается, и ядро Linux убивает Redis по OOM-killer.</p>
            <p><strong>Защита:</strong> для чистого кэша (данные восстановимы из БД) отключайте RDB и AOF полностью (<code>save ""</code>, <code>appendonly no</code>), а если персистентность нужна — держите <code>maxmemory</code> не выше 50–60% физической RAM и отключите Linux Transparent Huge Pages (THP).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">02</span>Команды O(N) и Big Keys замораживают однопоточный Redis</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> один вызов <code>KEYS user:*</code>, <code>HGETALL</code> на хеш из 500 000 полей или синхронный <code>DEL</code> на огромный список (Big Key на 20 МБ) блокирует главный поток исполнения Redis на 500 мс — за это время у всех остальных 100 000 запросов истекает таймаут.</p>
            <p><strong>Защита:</strong> запретите <code>KEYS</code> и <code>FLUSHALL</code> через ACL/<code>rename-command</code>; используйте <code>SCAN</code>/<code>HSCAN</code>, асинхронное удаление <code>UNLINK</code> (и <code>lazyfree-lazy-eviction yes</code>) и мониторьте большие ключи (<code>redis-cli --bigkeys</code>).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">03</span>Кэширование без верхнего ограничения размера и бесконечный рост (No Eviction)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> по умолчанию в Redis стоит политика <code>maxmemory-policy noeviction</code>. Как только память заполняется, все новые команды <code>SET</code> начинают падать с ошибкой <code>OOM command not allowed</code>, ломая запись и логин пользователей.</p>
            <p><strong>Защита:</strong> для кэша явно ставьте <code>allkeys-lfu</code> или <code>allkeys-lru</code> и обязательно задавайте TTL на каждый ключ.</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">04</span>Использование кэша как единственной БД (покупка скорости ценой потери данных)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> команда хранит в одном инстансе Redis одновременно кэш карточек (с <code>allkeys-lru</code>) и токены/балансы пользователей. При всплеске каталога LRU молча вытесняет активные сессии или платёжные ключи.</p>
            <p><strong>Защита:</strong> физически разделяйте кластеры кэша (эфемерные данные, потеря допустима) и оперативного state-хранилища (персистентность, <code>noeviction</code>, репликация).</p>
          </div>
        </div>

        <div class="accordion-item">
          <button type="button" class="accordion-trigger">
            <span><span class="accordion-num">05</span>Сбой репликации Redis при сетевом разделении (Async Failover Loss)</span>
            <svg class="accordion-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </button>
          <div class="accordion-content">
            <p><strong>Сбой:</strong> репликация в Redis Cluster асинхронна. Если мастер принял запись (или удаление инвалидации!), но упал до пересылки команды на реплику, новый мастер-реплика продолжает раздавать устаревшее значение.</p>
            <p><strong>Защита:</strong> никогда не полагайтесь на вечный TTL без резервного срока жизни; при критичной инвалидации используйте короткий TTL, версионированные ключи (<code>profile:v{version}</code>) или сверку версии с БД.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cache-quiz">Проверка решений: 6 сценариев по распределённому кэшу</h2>
      <div class="widget-card" id="cacheQuizWidget">
        <div class="widget-header">
          <div>
            <div class="widget-title">Тренажёр по кэшированию, вытеснению и защите БД</div>
            <div class="widget-subtitle">6 практических задач уровня Senior → Staff</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="cacheQuizResetBtn">Пройти заново</button>
        </div>
        <div class="widget-body" id="cacheQuizContainer"></div>
      </div>
    </section>

    <section class="lesson-section">
      <h2 id="cache-practice">Практика и первоисточники</h2>
      <p>Откройте панель <strong>«Заметки»</strong> (<kbd>N</kbd>) и проведите мини-аудит кэширования в вашем сервисе:</p>
      <ol>
        <li>Какая политика <code>maxmemory-policy</code> и включена ли персистентность (RDB/AOF) на вашем кэш-кластере? Не приведёт ли <code>BGSAVE</code> к OOM под пиком записи?</li>
        <li>Что произойдёт с PostgreSQL, если прямо сейчас истечёт TTL вашего самого популярного ключа (или упадёт один шард Redis)? Есть ли <code>singleflight</code>, lease или jitter TTL?</li>
        <li>Есть ли в сервисе горячий ключ, способный перегрузить один поток Redis, и как вы защитите его (L1 in-process кэш или key splitting)?</li>
      </ol>
      <div style="margin: 18px 0 28px;">
        <button type="button" class="btn btn-primary" id="cachePracticeNotesBtn">Открыть заметки для аудита кэша</button>
      </div>

      <h3>Первоисточники</h3>
      <ul>
        <li><strong>Rajesh Nishtala et al. — «Scaling Memcache at Facebook» (NSDI 2013)</strong> — классическая статья про Leases, Gutter Pool, региональные пулы и борьбу со stampede на миллиардах запросов.</li>
        <li><strong>Andrea Vattani et al. — «Optimal Probabilistic Cache Stampede Prevention» (VLDB 2015)</strong> — алгоритм XFetch (вероятностное раннее обновление без распределённых блокировок).</li>
        <li><strong>Gil Einziger et al. — «TinyLFU: A Highly Efficient Cache Admission Policy» (2017)</strong> — математика W-TinyLFU, лежащая в основе Caffeine и Ristretto.</li>
        <li><strong>Redis Cluster Specification</strong> — 16 384 хеш-слотов, hash tags, Gossip и асинхронный failover.</li>
      </ul>
    </section>
  `,

  mount(rootEl, helpers) {
    /* 1. Cache Strategy Explorer */
    const patterns = {
      aside: {
        title: 'Cache-Aside (Lazy Loading)',
        badge: 'Самый популярный · 85% систем',
        flow: 'Чтение: App → Cache (miss) → App → DB → App → Cache.Set(k, v, TTL)\nЗапись: App → DB.Update → App → Cache.Delete(k)',
        pros: 'В кэш попадают только реально запрашиваемые данные; падение кэша не роняет систему полностью (деградация на БД); кэш и БД полностью независимы по модели данных.',
        cons: 'Первый запрос всегда платит задержкой промаха (cold miss); возможны гонки чтения/записи (нужны Leases или короткий TTL); риск Cache Stampede на горячих ключах.'
      },
      readthrough: {
        title: 'Read-Through',
        badge: 'Инкапсуляция в слое кэша',
        flow: 'Чтение: App → Cache (miss) → Cache сам идёт в DB → Cache сохраняет и отдаёт App',
        pros: 'Упрощает код приложения (вся логика загрузки и singleflight/coalescing спрятана внутри библиотеки или прокси-кэша, например Caffeine или DAX).',
        cons: 'Кэш обязан знать схему и логику загрузки из БД (сильная связность); первый промах всё равно медленный; обычно комбинируют с Write-Through.'
      },
      writethrough: {
        title: 'Write-Through',
        badge: 'Высокая свежесть кэша',
        flow: 'Запись: App → Cache → синхронно DB.Write → Cache сохраняет → ответ App',
        pros: 'Кэш всегда согласован с БД сразу после записи; чтения почти никогда не ловят устаревшие данные.',
        cons: 'Повышает задержку каждой записи (2 последовательных перехода); кэш засоряется редкими ключами, которые никто никогда не прочитает (низкая эффективность RAM без хорошей eviction-политики).'
      },
      writebehind: {
        title: 'Write-Behind (Write-Back)',
        badge: 'Максимальная скорость записи · Риск потери',
        flow: 'Запись: App → Cache (мгновенный OK) → фоновый батч асинхронно сливает дельты в DB',
        pros: 'Молниеносная запись; склейка сотен обновлений одного ключа в один UPDATE в БД (идеально для счётчиков просмотров, игровых позиций, телеметрии).',
        cons: 'При падении узла кэша до сброса на диск несохранённые данные теряются навсегда; сложная отладка конфликтов и ошибок валидации при отложенной записи в БД.'
      }
    };

    const patTabs = rootEl.querySelectorAll('#cachePatternTabs .tab-btn');
    const patDetail = rootEl.querySelector('#cachePatternDetail');

    function renderPattern(key) {
      const p = patterns[key];
      if (!p || !patDetail) return;
      patTabs.forEach((b) => b.classList.toggle('active', b.dataset.cpat === key));
      patDetail.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">${p.title}</div>
          <span class="badge badge-violet">${p.badge}</span>
        </div>
        <pre style="margin: 10px 0 12px; padding: 12px 14px; font-size: 12.5px;"><code>${p.flow}</code></pre>
        <div class="inspector-grid">
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--emerald);">Сильные стороны</div>
            <div>${p.pros}</div>
          </div>
          <div class="inspector-cell">
            <div class="inspector-cell-label" style="color: var(--rose);">Компромиссы и риски</div>
            <div>${p.cons}</div>
          </div>
        </div>
      `;
    }

    patTabs.forEach((btn) => btn.addEventListener('click', () => renderPattern(btn.dataset.cpat)));
    renderPattern('aside');

    /* 2. Cache Stampede Simulator */
    const stEls = {
      qps: rootEl.querySelector('#stQps'),
      dbMs: rootEl.querySelector('#stDbMs'),
      pods: rootEl.querySelector('#stPods'),
      dbCap: rootEl.querySelector('#stDbCap'),
      qpsVal: rootEl.querySelector('#stQpsVal'),
      dbMsVal: rootEl.querySelector('#stDbMsVal'),
      podsVal: rootEl.querySelector('#stPodsVal'),
      dbCapVal: rootEl.querySelector('#stDbCapVal'),
      badge: rootEl.querySelector('#stampedeStatusBadge'),
      metrics: rootEl.querySelector('#stampedeMetrics'),
      verdict: rootEl.querySelector('#stampedeVerdict')
    };

    const defBtns = rootEl.querySelectorAll('#stampedeDefenseBar .preset-btn');
    let defense = 'none';

    function recalcStampede() {
      if (!stEls.qps) return;
      const qps = Number(stEls.qps.value);
      const dbMs = Number(stEls.dbMs.value);
      const pods = Number(stEls.pods.value);
      const dbCap = Number(stEls.dbCap.value);

      stEls.qpsVal.textContent = `${qps.toLocaleString('ru-RU')} QPS`;
      stEls.dbMsVal.textContent = `${dbMs} мс`;
      stEls.podsVal.textContent = `${pods} подов`;
      stEls.dbCapVal.textContent = `${dbCap} слотов`;
      defBtns.forEach((b) => b.classList.toggle('active', b.dataset.def === defense));

      // Requests arriving while the key is being recomputed (dbMs window)
      const concurrentMisses = Math.max(1, Math.round(qps * (dbMs / 1000)));
      let dbQueries = concurrentMisses;
      let userP99 = dbMs;
      let explanation = '';

      if (defense === 'none') {
        dbQueries = concurrentMisses;
        userP99 = dbQueries > dbCap ? dbMs * Math.min(20, Math.ceil(dbQueries / dbCap)) : dbMs;
        explanation = `За ${dbMs} мс, пока первый запрос считает ответ в БД, прилетает ещё ${concurrentMisses.toLocaleString('ru-RU')} запросов — все они бьют в БД одновременно!`;
      } else if (defense === 'local') {
        dbQueries = Math.min(pods, concurrentMisses);
        userP99 = dbQueries > dbCap ? dbMs * Math.ceil(dbQueries / dbCap) : dbMs + 5;
        explanation = `Local singleflight склеивает сотни потоков внутри каждого пода в 1 запрос к БД. В базу уходит максимум ${dbQueries} запросов (по 1 с каждого из ${pods} подов). При 100+ подах этого всё равно может хватить, чтобы перегрузить слабую БД.`;
      } else if (defense === 'lease') {
        dbQueries = 1;
        userP99 = dbMs + 15;
        explanation = `Распределённый Lease / Mutex пропускает к БД ровно 1 воркер на весь кластер. Остальные ${(concurrentMisses - 1).toLocaleString('ru-RU')} запросов либо ждут 15–50 мс в коротком backoff, либо мгновенно получают слегка устаревшую копию (stale).`;
      } else {
        dbQueries = 1;
        userP99 = 3; // Users hit warm cache!
        explanation = `Probabilistic Early Expiration (XFetch): один из запросов незадолго до истечения TTL с вероятностью, растущей к концу TTL, обновляет ключ заранее. Остальные пользователи вообще не видят паузы пересчёта (p99 ≈ 3 мс), и не нужны распределённые блокировки!`;
      }

      const overloaded = dbQueries > dbCap;
      const loadPct = Math.round((dbQueries / dbCap) * 100);

      if (stEls.badge) {
        if (overloaded) {
          stEls.badge.className = 'badge badge-rose';
          stEls.badge.textContent = `БД ЛЕГЛА (${loadPct}% пула!)`;
        } else if (loadPct > 60) {
          stEls.badge.className = 'badge badge-amber';
          stEls.badge.textContent = `На грани (${loadPct}% пула)`;
        } else {
          stEls.badge.className = 'badge badge-emerald';
          stEls.badge.textContent = `БД в безопасности (${loadPct}% пула)`;
        }
      }

      if (stEls.metrics) {
        stEls.metrics.innerHTML = `
          <div class="metric-tile">
            <div class="metric-label">Запросов в БД за окно ${dbMs} мс</div>
            <div class="metric-value" style="color: ${overloaded ? 'var(--rose)' : 'var(--emerald)'};">${dbQueries.toLocaleString('ru-RU')}</div>
            <div class="metric-hint">из ${concurrentMisses.toLocaleString('ru-RU')} одновременных промахов</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Загрузка пула БД</div>
            <div class="metric-value">${loadPct}%</div>
            <div class="metric-hint">лимит БД: ${dbCap} параллельных запросов</div>
          </div>
          <div class="metric-tile">
            <div class="metric-label">Оценка p99 пользователя</div>
            <div class="metric-value">${userP99 >= 1000 ? (userP99 / 1000).toFixed(1) + ' с' : userP99 + ' мс'}</div>
            <div class="metric-hint">в момент истечения TTL</div>
          </div>
        `;
      }

      if (stEls.verdict) {
        stEls.verdict.innerHTML = `<strong>Разбор всплеска:</strong> ${explanation}`;
      }
    }

    ['qps', 'dbMs', 'pods', 'dbCap'].forEach((k) => {
      if (stEls[k]) stEls[k].addEventListener('input', recalcStampede);
    });
    defBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        defense = btn.dataset.def;
        recalcStampede();
      });
    });
    recalcStampede();

    /* 3. L4 / L5 / L6 Tabs */
    const tabsWidget = rootEl.querySelector('#cacheLevelsWidget');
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
    rootEl.querySelectorAll('#cacheTrapsAccordion .accordion-trigger').forEach((trigger) => {
      trigger.addEventListener('click', () => {
        const item = trigger.closest('.accordion-item');
        if (item) item.classList.toggle('open');
      });
    });

    /* 5. Quiz */
    const quizData = [
      {
        q: '1. Бот перебирает миллионы несуществующих ID товаров (/item/999999991), которых нет ни в Redis, ни в PostgreSQL. Как называется эта проблема и как её закрыть?',
        options: [
          'Cache Avalanche — добавить случайный jitter к TTL',
          'Cache Stampede — включить Write-Behind',
          'Cache Penetration — поставить Bloom Filter перед БД и/или кэшировать пустой результат (NULL) с коротким TTL 30–60 с',
          'Slab Calcification — увеличить размер страницы до 4 МБ'
        ],
        answer: 2,
        explanation: 'Cache Penetration пробивает кэш насквозь, потому что отсутствующий в БД ключ не кладётся в кэш. Bloom Filter отсекает несуществующие ключи в памяти за O(1), а кэширование пустого ответа гасит повторные запросы по тем же ID.'
      },
      {
        q: '2. В полночь крон прогревает 500 000 ключей каталога в Redis с одинаковым TTL = 3600 с. Ровно в 01:00 база данных падает от 100% CPU. Что случилось и как исправить?',
        options: [
          'Cache Avalanche — добавить случайный разброс (TTL jitter, например 3600 ± 300 с), чтобы ключи протухали равномерно',
          'Cache Penetration — добавить Bloom Filter',
          'Сбой консистентного хеширования — перейти на 16 384 шарда',
          'Включилась политика allkeys-lfu'
        ],
        answer: 0,
        explanation: 'Синхронное истечение TTL сотен тысяч ключей создаёт лавину промахов (Cache Avalanche). Добавление случайного jitter размазывает пересчёт во времени.'
      },
      {
        q: '3. Почему в Redis на сервере с 64 ГБ RAM (занято 42 ГБ) при включённом RDB snapshot (BGSAVE) процесс иногда падает с OOM?',
        options: [
          'Потому что Redis сжимает ключи в два раза большего размера',
          'Потому что BGSAVE запускает алгоритм TinyLFU',
          'Потому что Redis создаёт 16 384 отдельных процесса',
          'BGSAVE делает fork() процесса; при активных записях срабатывает Copy-on-Write (CoW), и потребление памяти может вырасти почти вдвое'
        ],
        answer: 3,
        explanation: 'При fork() ОС делится страницами памяти до первого изменения; любая запись в родительском процессе копирует целую 4-КБ страницу (или 2 МБ при THP). Для чистого кэша RDB/AOF лучше отключить совсем.'
      },
      {
        q: '4. В Redis Cluster на 12 шардов одна карточка вирусного товара собирает 180 000 read RPS и полностью забивает один конкретный шард. Добавление ещё 12 шардов не помогает. Что реально решит проблему?',
        options: [
          'Увеличить maxmemory-samples до 50',
          'Добавить локальный L1-кэш в памяти подов (с коротким TTL или клиентской инвалидацией) либо дублировать горячий ключ с суффиксами по разным шардам',
          'Перейти с LRU на FIFO',
          'Запустить команду KEYS * для перебалансировки'
        ],
        answer: 1,
        explanation: 'Один ключ всегда живёт ровно в одном хеш-слоте одного шарда. Горизонтальное добавление шардов не разгружает горячий ключ — нужен L1 in-process кэш или key splitting / чтение с реплик.'
      },
      {
        q: '5. Как алгоритм XFetch (Probabilistic Early Expiration) предотвращает Cache Stampede без распределённых блокировок?',
        options: [
          'Он никогда не удаляет ключи из памяти',
          'Он переводит все записи в Kafka',
          'Чем ближе истечение TTL и дольше время пересчёта Δ, тем выше вероятность, что один из обычных читателей заранее пересчитает ключ до его протухания',
          'Он ограничивает число подов приложения до одного'
        ],
        answer: 2,
        explanation: 'Формула now - Δ * β * ln(rand()) >= expiry запускает досрочное обновление одним потоком, пока остальные продолжают мгновенно читать ещё живую копию из кэша.'
      },
      {
        q: '6. В чём главный риск стратегии Write-Behind (Write-Back) для хранения платёжных балансов?',
        options: [
          'Подтверждённые клиенту записи временно живут только в памяти кэша и будут безвозвратно потеряны при внезапном падении узла до асинхронного сброса в БД',
          'Слишком высокая задержка записи для пользователя',
          'Write-Behind не работает с Redis',
          'Write-Behind вызывает Slab Calcification'
        ],
        answer: 0,
        explanation: 'Write-Behind жертвует долговечностью (durability) ради скорости и батчинга записи. Он отлично подходит для счётчиков просмотров и телеметрии, но недопустим для финансовых операций.'
      }
    ];

    const quizContainer = rootEl.querySelector('#cacheQuizContainer');
    const quizResetBtn = rootEl.querySelector('#cacheQuizResetBtn');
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
    const notesBtn = rootEl.querySelector('#cachePracticeNotesBtn');
    if (notesBtn) {
      notesBtn.addEventListener('click', () => {
        const trigger = document.getElementById('notesToggleBtn');
        if (trigger) trigger.click();
      });
    }
  }
};
