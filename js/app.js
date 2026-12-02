(function () {
  'use strict';

  const STORAGE_KEYS = {
    theme: 'sd_mastery_theme',
    completed: 'sd_mastery_completed',
    notes: 'sd_mastery_notes',
    collapsed: 'sd_mastery_collapsed'
  };

  const course = window.SD_COURSE;
  const lessonsRegistry = window.SD_LESSONS || {};

  // Плоский список всех уроков с метаданными модуля
  const flatLessons = [];
  course.modules.forEach((mod) => {
    mod.lessons.forEach((lesson) => {
      flatLessons.push({
        ...lesson,
        moduleId: mod.id,
        moduleCode: mod.code,
        moduleTitle: mod.title
      });
    });
  });

  const state = {
    route: { type: 'lesson', id: '01-system-design-mindset' },
    filter: 'all',
    search: '',
    completed: new Set(loadJSON(STORAGE_KEYS.completed, [])),
    notes: loadJSON(STORAGE_KEYS.notes, {}),
    collapsed: loadJSON(STORAGE_KEYS.collapsed, {}),
    notesOpen: false,
    tocObserver: null
  };

  // DOM refs
  const els = {
    readingProgress: document.getElementById('readingProgress'),
    sidebar: document.getElementById('sidebar'),
    sidebarNav: document.getElementById('sidebarNav'),
    sidebarBackdrop: document.getElementById('sidebarBackdrop'),
    overviewNavBtn: document.getElementById('overviewNavBtn'),
    sidebarFilters: document.getElementById('sidebarFilters'),
    mainContent: document.getElementById('mainContent'),
    rightRail: document.getElementById('rightRail'),
    tocBlock: document.getElementById('tocBlock'),
    tocList: document.getElementById('tocList'),
    searchInput: document.getElementById('searchInput'),
    headerProgress: document.getElementById('headerProgress'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    notesToggleBtn: document.getElementById('notesToggleBtn'),
    notesDrawer: document.getElementById('notesDrawer'),
    notesCloseBtn: document.getElementById('notesCloseBtn'),
    notesTitle: document.getElementById('notesTitle'),
    notesTextarea: document.getElementById('notesTextarea'),
    notesStatus: document.getElementById('notesStatus'),
    exportNotesBtn: document.getElementById('exportNotesBtn'),
    mobileMenuBtn: document.getElementById('mobileMenuBtn'),
    toast: document.getElementById('toast')
  };

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) {
      // Игнорируем ограничения приватного режима браузера
    }
  }

  function isLessonReady(lessonId) {
    return Boolean(lessonsRegistry[lessonId]);
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('show');
    }, 2400);
  }

  /* ------------------------------------------------------------------------
     Theme
     ------------------------------------------------------------------------ */
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const preferred =
      saved ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light');
    applyTheme(preferred);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch (_) {}
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    showToast(next === 'dark' ? 'Тёмная тема включена' : 'Светлая тема включена');
  }

  /* ------------------------------------------------------------------------
     Progress Header
     ------------------------------------------------------------------------ */
  function updateProgressUI() {
    const total = flatLessons.length;
    const done = state.completed.size;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const textEl = els.headerProgress.querySelector('.progress-pill-text');
    const fillEl = els.headerProgress.querySelector('.progress-pill-fill');
    if (textEl) textEl.textContent = `${done} / ${total}`;
    if (fillEl) fillEl.style.width = `${pct}%`;
  }

  function toggleLessonComplete(lessonId) {
    if (state.completed.has(lessonId)) {
      state.completed.delete(lessonId);
      showToast('Отметка о прохождении снята');
    } else {
      state.completed.add(lessonId);
      showToast('Урок отмечен пройденным');
    }
    saveJSON(STORAGE_KEYS.completed, Array.from(state.completed));
    updateProgressUI();
    renderSidebar();
    renderCurrentView(false);
  }

  /* ------------------------------------------------------------------------
     Sidebar
     ------------------------------------------------------------------------ */
  function renderSidebar() {
    const q = state.search.trim().toLowerCase();
    const activeLessonId = state.route.type === 'lesson' ? state.route.id : null;

    els.overviewNavBtn.classList.toggle('active', state.route.type === 'overview');

    const htmlParts = [];

    course.modules.forEach((mod) => {
      const visibleLessons = mod.lessons.filter((lesson) => {
        const ready = isLessonReady(lesson.id);
        const done = state.completed.has(lesson.id);

        if (state.filter === 'ready' && !ready) return false;
        if (state.filter === 'done' && !done) return false;

        if (!q) return true;
        const haystack = [
          lesson.number,
          lesson.title,
          lesson.summary,
          mod.title,
          ...(lesson.topics || [])
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      });

      if (visibleLessons.length === 0) return;

      const isCollapsed = !q && state.filter === 'all' && Boolean(state.collapsed[mod.id]);

      const itemsHTML = visibleLessons
        .map((lesson) => {
          const ready = isLessonReady(lesson.id);
          const done = state.completed.has(lesson.id);
          const isActive = activeLessonId === lesson.id;
          const dotClass = done ? 'done' : ready ? 'ready' : '';
          const dotSymbol = done ? '✓' : '';

          return `
            <li>
              <a href="#lesson/${lesson.id}"
                 class="lesson-link ${isActive ? 'active' : ''} ${ready ? '' : 'planned'}"
                 data-lesson-id="${lesson.id}">
                <span class="lesson-dot ${dotClass}" aria-hidden="true">${dotSymbol}</span>
                <span><span class="lesson-num">${lesson.number}</span>${escapeHTML(lesson.title)}</span>
              </a>
            </li>
          `;
        })
        .join('');

      htmlParts.push(`
        <div class="module-group ${isCollapsed ? 'collapsed' : ''}" data-module-id="${mod.id}">
          <button class="module-toggle" type="button" data-toggle-module="${mod.id}">
            <span class="module-toggle-left">
              <span class="module-code">M${mod.code}</span>
              <span class="module-name">${escapeHTML(mod.title)}</span>
            </span>
            <svg class="module-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          </button>
          <ul class="module-lessons">${itemsHTML}</ul>
        </div>
      `);
    });

    if (htmlParts.length === 0) {
      els.sidebarNav.innerHTML = `<div style="padding: 18px 10px; font-size: 13px; color: var(--text-muted);">Ничего не нашлось по текущему фильтру.</div>`;
    } else {
      els.sidebarNav.innerHTML = htmlParts.join('');
    }
  }

  /* ------------------------------------------------------------------------
     Routing
     ------------------------------------------------------------------------ */
  function parseHash() {
    const raw = (window.location.hash || '').replace(/^#/, '');
    if (!raw) {
      return { type: 'lesson', id: '01-system-design-mindset' };
    }
    if (raw === 'overview') {
      return { type: 'overview' };
    }
    if (raw.startsWith('lesson/')) {
      const id = raw.slice('lesson/'.length);
      const exists = flatLessons.some((l) => l.id === id);
      if (exists) return { type: 'lesson', id };
    }
    return { type: 'overview' };
  }

  function navigateTo(hash) {
    if (window.location.hash === hash) {
      handleRouteChange();
    } else {
      window.location.hash = hash;
    }
    closeMobileSidebar();
  }

  function handleRouteChange() {
    state.route = parseHash();
    renderSidebar();
    renderCurrentView(true);
    syncNotesDrawer();
  }

  /* ------------------------------------------------------------------------
     View Rendering
     ------------------------------------------------------------------------ */
  function renderCurrentView(scrollToTop) {
    if (state.tocObserver) {
      state.tocObserver.disconnect();
      state.tocObserver = null;
    }

    if (state.route.type === 'overview') {
      renderOverview();
    } else {
      const meta = flatLessons.find((l) => l.id === state.route.id);
      if (!meta) {
        renderOverview();
      } else if (isLessonReady(meta.id)) {
        renderReadyLesson(meta, lessonsRegistry[meta.id]);
      } else {
        renderPlannedLesson(meta);
      }
    }

    if (scrollToTop) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    updateReadingProgress();
  }

  function renderOverview() {
    const readyCount = flatLessons.filter((l) => isLessonReady(l.id)).length;
    const doneCount = state.completed.size;

    const modulesHTML = course.modules
      .map((mod) => {
        const cards = mod.lessons
          .map((lesson) => {
            const ready = isLessonReady(lesson.id);
            const done = state.completed.has(lesson.id);
            const statusBadge = done
              ? '<span class="badge badge-emerald">Пройден</span>'
              : ready
              ? '<span class="badge badge-accent">Готов</span>'
              : '<span class="badge">В плане</span>';

            return `
              <a href="#lesson/${lesson.id}" class="roadmap-lesson-card">
                <div class="roadmap-lesson-top">
                  <span class="mono" style="font-size: 11.5px; color: var(--text-muted);">Урок ${lesson.number} · ${lesson.readTime}</span>
                  ${statusBadge}
                </div>
                <div class="roadmap-lesson-title">${escapeHTML(lesson.title)}</div>
                <div class="roadmap-lesson-summary">${escapeHTML(lesson.summary)}</div>
              </a>
            `;
          })
          .join('');

        return `
          <section class="roadmap-module" id="${mod.id}">
            <div class="roadmap-module-head">
              <div>
                <div class="eyebrow" style="margin-bottom: 4px;">Модуль ${mod.code}</div>
                <h2 class="roadmap-module-title">${escapeHTML(mod.title)}</h2>
                <p class="roadmap-module-desc">${escapeHTML(mod.summary)}</p>
              </div>
              <span class="badge">${mod.lessons.length} ур.</span>
            </div>
            <div class="roadmap-lessons">${cards}</div>
          </section>
        `;
      })
      .join('');

    els.mainContent.innerHTML = `
      <div class="article-container">
        <div class="hero-card">
          <div class="eyebrow">Персональная программа · Staff+ Track</div>
          <h1 class="page-title">${escapeHTML(course.title)}</h1>
          <p class="lead">${escapeHTML(course.sourceBasis)}</p>
          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            <a href="#lesson/01-system-design-mindset" class="btn btn-primary">Открыть Урок 1</a>
            <button type="button" class="btn btn-secondary" id="openNotesHeroBtn">Открыть конспект</button>
          </div>
          <div class="hero-stats">
            <div class="stat-box">
              <span class="stat-val">${course.modules.length}</span>
              <span class="stat-label">Модулей</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">${flatLessons.length}</span>
              <span class="stat-label">Уроков в программе</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">${readyCount}</span>
              <span class="stat-label">Готовых разборов</span>
            </div>
            <div class="stat-box">
              <span class="stat-val">${doneCount}</span>
              <span class="stat-label">Отмечено пройденными</span>
            </div>
          </div>
        </div>

        <div class="callout callout-staff">
          <div class="callout-title">Чем курс отличается от конспектов под собеседование</div>
          <p>В каждом готовом уроке разбираются реальные ограничения железа и сети, сравнение решений на уровнях Middle / Senior / Staff, сценарии деградации в продакшене и интерактивные модели. Любой урок из списка ниже можно открыть, посмотреть его план и скопировать готовый запрос для написания следующего модуля.</p>
        </div>

        ${modulesHTML}
      </div>
    `;

    const heroNotesBtn = document.getElementById('openNotesHeroBtn');
    if (heroNotesBtn) {
      heroNotesBtn.addEventListener('click', () => setNotesOpen(true));
    }

    // TOC для обзора — модули
    buildTOC(
      course.modules.map((m) => ({ id: m.id, title: `M${m.code}. ${m.title}` })),
      'Модули курса'
    );
  }

  function renderReadyLesson(meta, lesson) {
    const isDone = state.completed.has(meta.id);
    const navFooter = renderFooterNav(meta.id);

    els.mainContent.innerHTML = `
      <article class="article-container">
        <div class="eyebrow">Модуль ${meta.moduleCode} · ${escapeHTML(meta.moduleTitle)}</div>
        <h1 class="page-title">${escapeHTML(meta.title)}</h1>
        <p class="lead">${escapeHTML(lesson.lead || meta.summary)}</p>

        <div class="lesson-meta-bar">
          <div class="meta-badges">
            <span class="badge badge-accent">Урок ${meta.number}</span>
            <span class="badge badge-violet">${escapeHTML(meta.level)}</span>
            <span class="badge">${escapeHTML(meta.readTime)}</span>
            ${isDone ? '<span class="badge badge-emerald">Пройден</span>' : ''}
          </div>
          <div class="meta-actions">
            <button type="button" class="btn btn-sm btn-secondary" id="lessonNotesBtn">Заметки</button>
            <button type="button" class="btn btn-sm ${isDone ? 'btn-done' : 'btn-primary'}" id="toggleCompleteBtn">
              ${isDone ? '✓ Пройдено' : 'Отметить пройденным'}
            </button>
          </div>
        </div>

        <div class="lesson-body" id="lessonBody">
          ${lesson.html}
        </div>

        ${navFooter}
      </article>
    `;

    document.getElementById('toggleCompleteBtn').addEventListener('click', () => {
      toggleLessonComplete(meta.id);
    });
    document.getElementById('lessonNotesBtn').addEventListener('click', () => {
      setNotesOpen(true);
    });

    // Подключаем интерактивные виджеты урока
    if (typeof lesson.mount === 'function') {
      lesson.mount(document.getElementById('lessonBody'), { showToast });
    }

    // Собираем TOC из секций урока
    const headings = Array.from(els.mainContent.querySelectorAll('.lesson-section h2[id]')).map((h) => ({
      id: h.id,
      title: h.textContent.trim()
    }));
    buildTOC(headings, 'В этом уроке');
  }

  function renderPlannedLesson(meta) {
    const promptText = `Напиши урок ${meta.number} («${meta.title}») для сайта System Design Mastery в lessons/${meta.id}.js и подключи его в index.html.\nОбязательно: уровень Staff+, глубокий разбор компромиссов и отказов, интерактивная схема или симулятор, вопросы L5 vs L6, тест для самопроверки и вычитка текста по скиллу humanizer-ru.\nТемы урока: ${(meta.topics || []).join('; ')}.`;

    const topicsHTML = (meta.topics || [])
      .map((t) => `<span class="topic-chip">${escapeHTML(t)}</span>`)
      .join('');

    const refsHTML = (meta.references || [])
      .map((r) => `<li>${escapeHTML(r)}</li>`)
      .join('');

    els.mainContent.innerHTML = `
      <div class="article-container">
        <div class="eyebrow">Модуль ${meta.moduleCode} · ${escapeHTML(meta.moduleTitle)}</div>
        <h1 class="page-title">${escapeHTML(meta.title)}</h1>
        <p class="lead">${escapeHTML(meta.summary)}</p>

        <div class="lesson-meta-bar">
          <div class="meta-badges">
            <span class="badge">Урок ${meta.number}</span>
            <span class="badge badge-violet">${escapeHTML(meta.level)}</span>
            <span class="badge">${escapeHTML(meta.readTime)}</span>
            <span class="badge badge-amber">Запланирован</span>
          </div>
          <div class="meta-actions">
            <a href="#overview" class="btn btn-sm btn-secondary">К карте курса</a>
          </div>
        </div>

        <div class="blueprint-card">
          <h3 style="margin-top: 0;">Что войдёт в полный разбор</h3>
          <div class="topic-chips">${topicsHTML}</div>

          ${
            refsHTML
              ? `<h3>Ключевые первоисточники</h3><ul style="margin-bottom: 18px;">${refsHTML}</ul>`
              : ''
          }

          <div class="prompt-box">
            <div style="font-weight: 700; font-size: 14px;">Добавить этот урок в курс</div>
            <div class="prompt-preview" id="promptPreview">${escapeHTML(promptText)}</div>
            <button type="button" class="btn btn-sm btn-primary" id="copyPromptBtn">Скопировать запрос для генерации урока</button>
          </div>
        </div>

        ${renderFooterNav(meta.id)}
      </div>
    `;

    document.getElementById('copyPromptBtn').addEventListener('click', () => {
      copyToClipboard(promptText);
    });

    buildTOC([], 'В этом уроке');
  }

  function renderFooterNav(currentId) {
    const idx = flatLessons.findIndex((l) => l.id === currentId);
    const prev = idx > 0 ? flatLessons[idx - 1] : null;
    const next = idx >= 0 && idx < flatLessons.length - 1 ? flatLessons[idx + 1] : null;

    const prevCard = prev
      ? `<a href="#lesson/${prev.id}" class="footer-nav-card prev">
           <span class="footer-nav-dir">← Предыдущий урок</span>
           <span class="footer-nav-title">${prev.number}. ${escapeHTML(prev.title)}</span>
         </a>`
      : '';

    const nextCard = next
      ? `<a href="#lesson/${next.id}" class="footer-nav-card next">
           <span class="footer-nav-dir">Следующий урок →</span>
           <span class="footer-nav-title">${next.number}. ${escapeHTML(next.title)}</span>
         </a>`
      : '';

    return `<nav class="lesson-footer-nav" aria-label="Переход между уроками">${prevCard}${nextCard}</nav>`;
  }

  /* ------------------------------------------------------------------------
     Table of Contents & Scroll Spy
     ------------------------------------------------------------------------ */
  function buildTOC(items, headingText) {
    const headingEl = els.tocBlock.querySelector('.rail-heading');
    if (headingEl) headingEl.textContent = headingText;

    if (!items || items.length === 0) {
      els.tocBlock.style.display = 'none';
      els.tocList.innerHTML = '';
      return;
    }

    els.tocBlock.style.display = 'block';
    els.tocList.innerHTML = items
      .map(
        (item, idx) =>
          `<a href="#${item.id}" class="toc-link ${idx === 0 ? 'active' : ''}" data-toc-id="${item.id}">${escapeHTML(item.title)}</a>`
      )
      .join('');

    els.tocList.querySelectorAll('.toc-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.getElementById(link.dataset.tocId);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    const targets = items.map((i) => document.getElementById(i.id)).filter(Boolean);
    if ('IntersectionObserver' in window && targets.length) {
      state.tocObserver = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((en) => en.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length) {
            const activeId = visible[0].target.id;
            els.tocList.querySelectorAll('.toc-link').forEach((a) => {
              a.classList.toggle('active', a.dataset.tocId === activeId);
            });
          }
        },
        { rootMargin: '-80px 0px -65% 0px', threshold: 0 }
      );
      targets.forEach((t) => state.tocObserver.observe(t));
    }
  }

  /* ------------------------------------------------------------------------
     Personal Notes Drawer
     ------------------------------------------------------------------------ */
  function getNotesKey() {
    return state.route.type === 'lesson' ? state.route.id : 'course-general';
  }

  function syncNotesDrawer() {
    const key = getNotesKey();
    if (key === 'course-general') {
      els.notesTitle.textContent = 'Общие заметки по курсу';
    } else {
      const meta = flatLessons.find((l) => l.id === key);
      els.notesTitle.textContent = meta ? `Урок ${meta.number}: конспект` : 'Заметки';
    }
    els.notesTextarea.value = state.notes[key] || '';
    els.notesStatus.textContent = 'Сохраняется автоматически';
  }

  function setNotesOpen(open) {
    state.notesOpen = open;
    els.notesDrawer.classList.toggle('open', open);
    els.notesDrawer.setAttribute('aria-hidden', String(!open));
    if (open) {
      syncNotesDrawer();
      setTimeout(() => els.notesTextarea.focus(), 180);
    }
  }

  let notesSaveTimer = null;
  function handleNotesInput() {
    const key = getNotesKey();
    state.notes[key] = els.notesTextarea.value;
    els.notesStatus.textContent = 'Сохраняю...';
    clearTimeout(notesSaveTimer);
    notesSaveTimer = setTimeout(() => {
      saveJSON(STORAGE_KEYS.notes, state.notes);
      els.notesStatus.textContent = 'Сохранено локально';
    }, 250);
  }

  function exportNotesMarkdown() {
    const lines = ['# System Design Mastery — Личный конспект\n'];
    const entries = Object.entries(state.notes).filter(([, v]) => v && v.trim());
    if (entries.length === 0) {
      showToast('Заметки пока пустые');
      return;
    }
    entries.forEach(([key, text]) => {
      const meta = flatLessons.find((l) => l.id === key);
      const title = meta ? `Урок ${meta.number}. ${meta.title}` : 'Общие заметки';
      lines.push(`## ${title}\n\n${text.trim()}\n`);
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'system-design-notes.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Конспект сохранён в system-design-notes.md');
  }

  /* ------------------------------------------------------------------------
     Helpers & Global Events
     ------------------------------------------------------------------------ */
  function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast('Запрос скопирован в буфер обмена'),
        () => fallbackCopy(text)
      );
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('Запрос скопирован в буфер обмена');
    } catch (_) {
      showToast('Не удалось скопировать — выделите текст вручную');
    }
    ta.remove();
  }

  function updateReadingProgress() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
    els.readingProgress.style.width = `${pct}%`;
  }

  function openMobileSidebar() {
    els.sidebar.classList.add('open');
    els.sidebarBackdrop.classList.add('show');
  }

  function closeMobileSidebar() {
    els.sidebar.classList.remove('open');
    els.sidebarBackdrop.classList.remove('show');
  }

  function bindEvents() {
    window.addEventListener('hashchange', handleRouteChange);
    window.addEventListener('scroll', updateReadingProgress, { passive: true });

    els.overviewNavBtn.addEventListener('click', () => navigateTo('#overview'));
    els.themeToggleBtn.addEventListener('click', toggleTheme);
    els.notesToggleBtn.addEventListener('click', () => setNotesOpen(!state.notesOpen));
    els.notesCloseBtn.addEventListener('click', () => setNotesOpen(false));
    els.notesTextarea.addEventListener('input', handleNotesInput);
    els.exportNotesBtn.addEventListener('click', exportNotesMarkdown);

    els.mobileMenuBtn.addEventListener('click', () => {
      if (els.sidebar.classList.contains('open')) closeMobileSidebar();
      else openMobileSidebar();
    });
    els.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    els.searchInput.addEventListener('input', (e) => {
      state.search = e.target.value;
      renderSidebar();
    });

    els.sidebarFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-chip');
      if (!btn) return;
      state.filter = btn.dataset.filter;
      els.sidebarFilters.querySelectorAll('.filter-chip').forEach((c) => {
        c.classList.toggle('active', c === btn);
      });
      renderSidebar();
    });

    els.sidebarNav.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('[data-toggle-module]');
      if (toggleBtn) {
        const modId = toggleBtn.dataset.toggleModule;
        state.collapsed[modId] = !state.collapsed[modId];
        saveJSON(STORAGE_KEYS.collapsed, state.collapsed);
        const group = toggleBtn.closest('.module-group');
        if (group) group.classList.toggle('collapsed', state.collapsed[modId]);
        return;
      }

      const link = e.target.closest('.lesson-link');
      if (link) {
        closeMobileSidebar();
      }
    });

    // Горячие клавиши
    document.addEventListener('keydown', (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;

      if (e.key === 'Escape') {
        if (state.notesOpen) setNotesOpen(false);
        closeMobileSidebar();
        if (document.activeElement === els.searchInput) els.searchInput.blur();
        return;
      }

      if (isTyping) return;

      if (e.key === '/') {
        e.preventDefault();
        els.searchInput.focus();
      } else if (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е') {
        toggleTheme();
      } else if (e.key === 'n' || e.key === 'N' || e.key === 'т' || e.key === 'Т') {
        setNotesOpen(!state.notesOpen);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */
  const hubBackLink = document.getElementById('hubBackLink');
  if (hubBackLink && window.location.protocol === 'file:') {
    hubBackLink.setAttribute('href', '../Sairan-ds.github.io/index.html');
  }
  initTheme();
  updateProgressUI();
  bindEvents();
  handleRouteChange();
})();
