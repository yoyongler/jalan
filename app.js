(function () {
  'use strict';

  const META = window.JALAN_META || {};
  const ALL = [];
  const TOPICS = Array.isArray(META.topics) ? META.topics : [];
  const TESTS = Array.isArray(META.tests) ? META.tests : [];
  const QUESTION_TOPICS = META.questionTopics && typeof META.questionTopics === 'object' ? META.questionTopics : {};
  const knownIds = new Set(Object.keys(QUESTION_TOPICS));
  const IMAGE_BASE = 'data/';

  const $app = document.getElementById('app');
  const $brand = document.getElementById('brand-home');
  const $live = document.getElementById('live-status');
  const $toast = document.getElementById('toast');
  const $skip = document.querySelector('.skip-link');

  const STORAGE_BEST = 'jalan.best.v1';
  const STORAGE_SESSION = 'jalan.session.v1';
  const STORAGE_SESSIONS = 'jalan.sessions.v2';
  const STORAGE_THEME = 'jalan.theme';
  const STORAGE_RESULT = 'jalan.result.v1';
  const STORAGE_BOOKMARKS = 'jalan.bookmarks.v1';
  const STORAGE_MISTAKES = 'jalan.mistakes.v1';
  const STORAGE_STATS = 'jalan.stats.v1';
  const STORAGE_ATTEMPTS = 'jalan.attempts.v1';
  const STORAGE_TAB = 'jalan.tab';

  const HOME_TITLE = 'Jalan — Singapore Driving Theory Practice';
  const dateFormatter = new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'long', year: 'numeric' });
  const shortDateFormatter = new Intl.DateTimeFormat('en-SG', { day: 'numeric', month: 'short', year: 'numeric' });
  const numberFormatter = new Intl.NumberFormat('en-SG');

  const byId = new Map();
  const topicLabels = new Map();
  const questionTypes = new Map();
  const papers = new Map();

  let dataLoaded = false;
  let dataPromise = null;
  let pendingRouteId = 0;

  TOPICS.forEach(function (t) { topicLabels.set(t.id, t.label); });

  function paperQuestions(test) {
    return (test.items || []).map(function (item) {
      const base = byId.get(item.id);
      if (!base) return null;
      return Object.assign({}, base, {
        questionNumber: item.questionNumber,
        paperKey: test.id,
        paperLabel: test.label,
      });
    }).filter(Boolean);
  }

  TESTS.forEach(function (test) {
    papers.set(test.id, {
      key: test.id,
      testType: test.testType,
      testNumber: test.testNumber,
      label: test.label,
      questionCount: test.questionCount || 0,
      questions: [],
    });
  });

  const paperList = Array.from(papers.values()).sort(function (a, b) {
    if (a.testType !== b.testType) return a.testType === 'BTT' ? -1 : 1;
    return a.testNumber - b.testNumber;
  });

  function hydrateData() {
    if (dataLoaded) return;
    const data = window.JALAN_DATA;
    if (!data || !Array.isArray(data.questions)) {
      throw new Error('Question data did not load.');
    }
    ALL.length = 0;
    data.questions.forEach(function (q) { ALL.push(q); });
    byId.clear();
    ALL.forEach(function (q) { byId.set(q.id, q); });
    backfillQuestionTopics(data);
    questionTypes.clear();
    const tests = Array.isArray(data.tests) ? data.tests : [];
    tests.forEach(function (test) {
      (test.items || []).forEach(function (item) {
        if (!questionTypes.has(item.id)) questionTypes.set(item.id, new Set());
        questionTypes.get(item.id).add(test.testType);
      });
    });
    papers.clear();
    tests.forEach(function (test) {
      papers.set(test.id, {
        key: test.id,
        testType: test.testType,
        testNumber: test.testNumber,
        label: test.label,
        questionCount: (test.items || []).length,
        questions: paperQuestions(test),
      });
    });
    dataLoaded = true;
  }

  function backfillQuestionTopics(data) {
    if (knownIds.size) return;
    (data.questions || []).forEach(function (q) {
      QUESTION_TOPICS[q.id] = q.topic;
      knownIds.add(q.id);
    });
  }

  function ensureData() {
    if (dataLoaded) return Promise.resolve();
    if (dataPromise) return dataPromise;
    dataPromise = new Promise(function (resolve, reject) {
      if (window.JALAN_DATA) {
        try {
          hydrateData();
          resolve();
        } catch (err) {
          dataPromise = null;
          reject(err);
        }
        return;
      }
      const script = document.createElement('script');
      script.src = 'data/questions.js';
      script.async = true;
      script.onload = function () {
        try {
          hydrateData();
          resolve();
        } catch (err) {
          dataPromise = null;
          reject(err);
        }
      };
      script.onerror = function () {
        dataPromise = null;
        reject(new Error('Could not load question data.'));
      };
      document.head.appendChild(script);
    });
    return dataPromise;
  }

  function showDataError() {
    setTitle(HOME_TITLE);
    $app.innerHTML = `
      <div class="empty-state container">
        <h1>Questions Are Missing</h1>
        <p>Could not load the question bank. Check your connection and reload the page.</p>
      </div>
    `;
  }

  const MIX_LENGTHS = [
    { id: '10', label: '10' },
    { id: '20', label: '20' },
    { id: 'all', label: 'All' },
  ];
  const SETS = [
    { id: 'pictures', label: 'Signs & Diagrams' },
    { id: 'unseen', label: 'Unseen Questions' },
  ];

  const state = {
    view: 'home',
    homeTab: 'BTT',
    mixAll: false,
    mixLength: '20',
    mixFocus: null,
    quiz: null,
    result: null,
    resultFilter: null,
    resultOpenIndex: null,
    resultVisibleCount: 12,
    resultFocusIndex: null,
    openAllReview: false,
    confirmDiscard: false,
    discardSessionKey: null,
    paletteOpen: false,
    reportItem: null,
    quizMotion: null,
    quizAnswerPulse: null,
    resultStaggerFrom: null,
  };

  let pendingFocusTab = false;
  let liveTimer = 0;
  let toastTimer = 0;
  let mockTimerId = null;
  let topicObserver = null;

  /* ------------------------------------------------------------------ *
   * Helpers
   * ------------------------------------------------------------------ */

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function shuffle(items) {
    const arr = items.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      /* storage unavailable — carry on without saving */
    }
  }

  function removeStore(key) {
    try {
      localStorage.removeItem(key);
    } catch (err) {
      /* ignore */
    }
  }

  function readHomeTab() {
    try {
      const stored = localStorage.getItem(STORAGE_TAB);
      if (stored === 'BTT' || stored === 'FTT') return stored;
    } catch (err) {
      /* ignore */
    }
    return 'BTT';
  }

  function writeHomeTab(tab) {
    try {
      localStorage.setItem(STORAGE_TAB, tab === 'FTT' ? 'FTT' : 'BTT');
    } catch (err) {
      /* ignore */
    }
  }

  function formatDate(isoDate) {
    const date = new Date(isoDate + 'T00:00:00');
    if (Number.isNaN(date.getTime())) return isoDate;
    return dateFormatter.format(date).replace(/ /g, '\u00A0');
  }

  function formatShortDate(at) {
    if (!at) return '';
    return shortDateFormatter.format(new Date(at));
  }

  function formatNumber(n) {
    return numberFormatter.format(n);
  }

  function sizeAttrs(width, height) {
    if (!width || !height) return '';
    return ' width="' + Number(width) + '" height="' + Number(height) + '"';
  }

  function announce(message) {
    if (!$live) return;
    window.clearTimeout(liveTimer);
    $live.textContent = '';
    liveTimer = window.setTimeout(function () {
      $live.textContent = message;
    }, 60);
  }

  function scrollTop() {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    } catch (err) {
      window.scrollTo(0, 0);
    }
  }

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function motionAllowed() {
    return !(motionQuery && motionQuery.matches);
  }

  function animateEl(el, keyframes, options) {
    if (!el || !motionAllowed() || typeof el.animate !== 'function') return null;
    try {
      return el.animate(keyframes, options || {});
    } catch (err) {
      return null;
    }
  }

  function showToast(message) {
    if (!$toast || !message) return;
    $toast.textContent = message;
    $toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      $toast.classList.remove('is-visible');
    }, 2200);
  }

  function setTitle(title) {
    document.title = title;
  }

  function replaceHash(hash) {
    if (location.hash === hash) return;
    try {
      history.replaceState(null, '', hash);
    } catch (err) {
      /* ignore — routing still works from state */
    }
  }

  function navigate(hash, opts) {
    opts = opts || {};
    if (opts.replace) {
      replaceHash(hash);
      handleRoute();
      return;
    }
    if (location.hash === hash) {
      handleRoute();
      return;
    }
    location.hash = hash;
  }

  function topicLabel(id) {
    return topicLabels.get(id) || 'General Driving';
  }

  function questionContext(item) {
    if (item.paperLabel) {
      return item.paperLabel + ', Question ' + item.questionNumber;
    }
    return item.testType + ' Test ' + item.testNumber + ', Question ' + item.questionNumber;
  }

  /* ------------------------------------------------------------------ *
   * Theme
   * ------------------------------------------------------------------ */

  function readThemePref() {
    try {
      const stored = localStorage.getItem(STORAGE_THEME);
      if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
    } catch (err) {
      /* ignore */
    }
    return 'dark';
  }

  function resolveTheme(pref) {
    if (pref === 'system') {
      return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return pref === 'light' ? 'light' : 'dark';
  }

  function applyTheme(pref, persist) {
    const theme = resolveTheme(pref);
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-theme-pref', pref);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0E181D' : '#F2F6F3');
    document.querySelectorAll('[data-theme-option]').forEach(function (btn) {
      const active = btn.dataset.themeOption === pref;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      btn.classList.toggle('is-active', active);
    });
    if (persist) {
      try {
        localStorage.setItem(STORAGE_THEME, pref);
      } catch (err) {
        /* storage unavailable */
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * User data: bookmarks, mistakes, stats, attempts
   * ------------------------------------------------------------------ */

  function getBookmarks() {
    const map = readStore(STORAGE_BOOKMARKS, {});
    return map && typeof map === 'object' ? map : {};
  }

  function bookmarkIds() {
    const map = getBookmarks();
    return Object.keys(map).filter(function (id) { return knownIds.has(id); }).sort(function (a, b) {
      return (map[b] || 0) - (map[a] || 0);
    });
  }

  function getMistakeBank() {
    const map = readStore(STORAGE_MISTAKES, {});
    return map && typeof map === 'object' ? map : {};
  }

  function mistakeIds() {
    const map = getMistakeBank();
    return Object.keys(map).filter(function (id) { return knownIds.has(id); }).sort(function (a, b) {
      const ma = map[a] || {};
      const mb = map[b] || {};
      return (mb.misses || 0) - (ma.misses || 0) || (mb.at || 0) - (ma.at || 0);
    });
  }

  function getStats() {
    const map = readStore(STORAGE_STATS, {});
    return map && typeof map === 'object' ? map : {};
  }

  function getAttempts() {
    const map = readStore(STORAGE_ATTEMPTS, {});
    return map && typeof map === 'object' ? map : {};
  }

  function getBest() {
    const best = readStore(STORAGE_BEST, {});
    return best && typeof best === 'object' ? best : {};
  }

  function recordOutcome(questionId, correct) {
    const stats = getStats();
    const entry = stats[questionId] || { seen: 0, correct: 0, at: 0 };
    entry.seen = (entry.seen || 0) + 1;
    if (correct) entry.correct = (entry.correct || 0) + 1;
    entry.at = Date.now();
    stats[questionId] = entry;
    writeStore(STORAGE_STATS, stats);

    const mistakes = getMistakeBank();
    if (correct) {
      if (mistakes[questionId]) {
        mistakes[questionId].streak = (mistakes[questionId].streak || 0) + 1;
        mistakes[questionId].at = Date.now();
        if (mistakes[questionId].streak >= 2) delete mistakes[questionId];
        writeStore(STORAGE_MISTAKES, mistakes);
      }
    } else {
      const m = mistakes[questionId] || { misses: 0, streak: 0, at: 0 };
      m.misses = (m.misses || 0) + 1;
      m.streak = 0;
      m.at = Date.now();
      mistakes[questionId] = m;
      writeStore(STORAGE_MISTAKES, mistakes);
    }
  }

  function recordAttempt(paperKey, correct, total, mode) {
    const attempts = getAttempts();
    const arr = Array.isArray(attempts[paperKey]) ? attempts[paperKey] : [];
    arr.push({ correct: correct, total: total, mode: mode || 'study', at: Date.now() });
    if (arr.length > 50) arr.splice(0, arr.length - 50);
    attempts[paperKey] = arr;
    writeStore(STORAGE_ATTEMPTS, attempts);

    const best = getBest();
    const prev = best[paperKey];
    if (!prev || correct > prev.correct) {
      best[paperKey] = { correct: correct, total: total, at: Date.now() };
      writeStore(STORAGE_BEST, best);
    }
  }

  function practiceSummary() {
    const stats = getStats();
    let unique = 0;
    let seen = 0;
    let correct = 0;
    Object.keys(stats).forEach(function (id) {
      if (!knownIds.has(id)) return;
      const s = stats[id];
      if (s && s.seen) {
        unique += 1;
        seen += s.seen;
        correct += s.correct || 0;
      }
    });
    return {
      unique: unique,
      seen: seen,
      correct: correct,
      accuracy: seen ? Math.round((correct / seen) * 100) : null,
    };
  }

  function topicStats(topicId) {
    const stats = getStats();
    let tried = 0;
    let seen = 0;
    let correct = 0;
    Object.keys(stats).forEach(function (id) {
      if (QUESTION_TOPICS[id] !== topicId) return;
      const s = stats[id];
      if (s && s.seen) {
        tried += 1;
        seen += s.seen;
        correct += s.correct || 0;
      }
    });
    return {
      tried: tried,
      seen: seen,
      correct: correct,
      accuracy: seen ? Math.round((correct / seen) * 100) : null,
    };
  }

  function unseenCount() {
    return Math.max(0, knownIds.size - practiceSummary().unique);
  }

  /* ------------------------------------------------------------------ *
   * Pools
   * ------------------------------------------------------------------ */

  function poolForScope(scope) {
    if (scope === 'btt' || scope === 'ftt') {
      return ALL.filter(function (q) {
        const types = questionTypes.get(q.id);
        return types && types.has(scope.toUpperCase());
      });
    }
    return ALL.slice();
  }

  function poolForSet(setId) {
    if (setId === 'pictures') return ALL.filter(function (q) { return !!q.image; });
    if (setId === 'unseen') {
      const stats = getStats();
      return ALL.filter(function (q) {
        const s = stats[q.id];
        return !s || !s.seen;
      });
    }
    return null;
  }

  function poolForTopic(topicId) {
    return ALL.filter(function (q) { return q.topic === topicId; });
  }

  /* ------------------------------------------------------------------ *
   * Session and result storage
   * ------------------------------------------------------------------ */

  function sessionKeyFor(s) {
    if (!s) return null;
    const kind = s.kind || 'paper';
    if (kind === 'paper') return 'paper:' + s.paperKey + ':' + (s.mode === 'mock' ? 'mock' : 'study');
    if (kind === 'mixed') return 'mixed:' + s.mixScope + ':' + s.mixLength;
    if (kind === 'topic') return 'topic:' + s.topicSlug;
    if (kind === 'set') return 'set:' + s.setId;
    if (kind === 'single') return 'single:' + ((s.questionIds && s.questionIds[0]) || '');
    return kind;
  }

  function sessionKeyForQuiz(q) {
    return sessionKeyFor({
      kind: q.kind,
      paperKey: q.paperKey,
      mode: q.mode,
      mixScope: q.mixScope,
      mixLength: q.mixLength,
      topicSlug: q.topicSlug,
      setId: q.setId,
      questionIds: q.questions.map(function (item) { return item.id; }),
    });
  }

  function validSession(s) {
    if (!s || typeof s !== 'object') return false;
    const ids = Array.isArray(s.questionIds) ? s.questionIds : [];
    if (!ids.length) return false;
    return ids.every(function (id) { return knownIds.has(id); });
  }

  function getSessionStore() {
    let map = readStore(STORAGE_SESSIONS, {});
    if (!map || typeof map !== 'object' || Array.isArray(map)) map = {};
    // Migrate a saved session from the old single-slot key if present.
    if (!Object.keys(map).length) {
      const legacy = readStore(STORAGE_SESSION, null);
      if (legacy) {
        const s = legacy.quiz || legacy;
        if (validSession(s)) {
          const key = sessionKeyFor(s);
          if (key) map[key] = Object.assign({}, s, { at: Number.isFinite(s.at) ? s.at : Date.now() });
        }
      }
    }
    return map;
  }

  function saveSession() {
    const q = state.quiz;
    if (!q) return;
    const s = {
      kind: q.kind,
      mode: q.mode,
      paperKey: q.paperKey || null,
      testType: q.testType || null,
      label: q.label,
      questionIds: q.questions.map(function (item) { return item.id; }),
      answers: q.answers,
      index: q.index,
      maxVisited: q.maxVisited || 0,
      deadline: q.deadline || null,
      mixScope: q.mixScope || null,
      mixLength: q.mixLength || null,
      topicSlug: q.topicSlug || null,
      setId: q.setId || null,
      at: Date.now(),
    };
    const key = sessionKeyFor(s);
    if (!key) return;
    const map = getSessionStore();
    map[key] = s;
    writeStore(STORAGE_SESSIONS, map);
    removeStore(STORAGE_SESSION);
  }

  function latestSession() {
    const map = getSessionStore();
    const all = Object.keys(map).map(function (key) { return map[key]; }).filter(validSession);
    if (!all.length) return null;
    all.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    return all[0];
  }

  function loadSession(key) {
    const map = getSessionStore();
    if (key) {
      const s = map[key];
      return validSession(s) ? s : null;
    }
    return latestSession();
  }

  function deleteSession(key) {
    const map = getSessionStore();
    if (key && map[key]) {
      delete map[key];
      writeStore(STORAGE_SESSIONS, map);
    }
    removeStore(STORAGE_SESSION);
  }

  function sessionToQuiz(s) {
    const questions = s.questionIds.map(function (id) { return byId.get(id); }).filter(Boolean);
    if (!questions.length) return null;
    const answers = questions.map(function (_, i) {
      const a = Array.isArray(s.answers) ? s.answers[i] : null;
      return a === 'A' || a === 'B' || a === 'C' ? a : null;
    });
    let index = Number.isFinite(s.index) ? Math.floor(s.index) : 0;
    index = Math.max(0, Math.min(questions.length - 1, index));
    const mode = s.mode === 'mock' ? 'mock' : 'study';
    let deadline = Number.isFinite(s.deadline) ? s.deadline : null;
    if (mode === 'mock' && !deadline) deadline = Date.now() + questions.length * 60 * 1000;
    return {
      kind: s.kind || 'paper',
      mode: mode,
      paperKey: s.paperKey || null,
      testType: s.testType || questions[0].testType,
      label: s.label || 'Practice',
      questions: questions,
      answers: answers,
      index: index,
      maxVisited: Number.isFinite(s.maxVisited) ? Math.max(index, Math.min(questions.length - 1, Math.floor(s.maxVisited))) : index,
      deadline: deadline,
      mixScope: s.mixScope || null,
      mixLength: s.mixLength || null,
      topicSlug: s.topicSlug || null,
      setId: s.setId || null,
    };
  }

  function restorePaperSession(paper, s) {
    const mode = s.mode === 'mock' ? 'mock' : 'study';
    const quiz = buildQuiz({
      kind: 'paper',
      mode: mode,
      paperKey: paper.key,
      testType: paper.testType,
      label: paper.label,
      questions: paper.questions,
    });
    quiz.answers = quiz.questions.map(function (_, i) {
      const a = Array.isArray(s.answers) ? s.answers[i] : null;
      return a === 'A' || a === 'B' || a === 'C' ? a : null;
    });
    let index = Number.isFinite(s.index) ? Math.floor(s.index) : 0;
    index = Math.max(0, Math.min(quiz.questions.length - 1, index));
    quiz.index = index;
    quiz.maxVisited = Number.isFinite(s.maxVisited) ? Math.max(index, Math.min(quiz.questions.length - 1, Math.floor(s.maxVisited))) : index;
    if (quiz.mode === 'mock') {
      quiz.deadline = Number.isFinite(s.deadline) ? s.deadline : Date.now() + quiz.questions.length * 60 * 1000;
    }
    return quiz;
  }

  function buildQuiz(opts) {
    const quiz = {
      kind: opts.kind,
      mode: opts.mode === 'mock' ? 'mock' : 'study',
      paperKey: opts.paperKey || null,
      testType: opts.testType || null,
      label: opts.label || 'Practice',
      questions: opts.questions,
      answers: new Array(opts.questions.length).fill(null),
      index: 0,
      maxVisited: 0,
      deadline: null,
      mixScope: opts.mixScope || null,
      mixLength: opts.mixLength || null,
      topicSlug: opts.topicSlug || null,
      setId: opts.setId || null,
    };
    if (quiz.mode === 'mock') quiz.deadline = Date.now() + quiz.questions.length * 60 * 1000;
    return quiz;
  }

  function saveResultSnapshot(result) {
    const q = result.quiz;
    writeStore(STORAGE_RESULT, {
      finishedAt: Date.now(),
      quiz: {
        kind: q.kind,
        mode: q.mode,
        paperKey: q.paperKey || null,
        testType: q.testType || null,
        label: q.label,
        questionIds: q.questions.map(function (item) { return item.id; }),
        answers: q.answers,
        mixScope: q.mixScope || null,
        mixLength: q.mixLength || null,
        topicSlug: q.topicSlug || null,
        setId: q.setId || null,
      },
    });
  }

  function loadResultSnapshot() {
    const snap = readStore(STORAGE_RESULT, null);
    if (!snap || !snap.quiz) return null;
    const ids = Array.isArray(snap.quiz.questionIds) ? snap.quiz.questionIds : [];
    if (!ids.length) return null;
    if (!snap.quiz.questionIds.every(function (id) { return typeof id === 'string'; })) return null;
    return snap;
  }

  function resultFromSnapshot(snap) {
    const s = snap.quiz;
    const usePaper = s.kind === 'paper' && s.paperKey && papers.has(s.paperKey);
    let questions;
    if (usePaper) {
      questions = papers.get(s.paperKey).questions;
    } else {
      questions = (s.questionIds || []).map(function (id) { return byId.get(id); }).filter(Boolean);
    }
    if (!questions.length) return null;
    const answers = questions.map(function (_, i) {
      const a = Array.isArray(s.answers) ? s.answers[i] : null;
      return a === 'A' || a === 'B' || a === 'C' ? a : null;
    });
    const total = questions.length;
    let correct = 0;
    const wrong = [];
    questions.forEach(function (item, i) {
      if (answers[i] === item.answer) correct += 1;
      else wrong.push({ q: item, chosen: answers[i] });
    });
    const threshold = Math.ceil(total * 0.9);
    const quiz = {
      kind: s.kind || 'paper',
      mode: s.mode === 'mock' ? 'mock' : 'study',
      paperKey: s.paperKey || null,
      testType: s.testType || questions[0].testType,
      label: s.label || 'Practice',
      questions: questions,
      answers: answers,
      index: total - 1,
      maxVisited: total - 1,
      deadline: null,
      mixScope: s.mixScope || null,
      mixLength: s.mixLength || null,
      topicSlug: s.topicSlug || null,
      setId: s.setId || null,
    };
    return {
      quiz: quiz,
      total: total,
      correct: correct,
      threshold: threshold,
      passed: correct >= threshold,
      wrong: wrong,
    };
  }

  /* ------------------------------------------------------------------ *
   * Mock timer
   * ------------------------------------------------------------------ */

  function clearMockTimer() {
    if (mockTimerId) {
      window.clearInterval(mockTimerId);
      mockTimerId = null;
    }
  }

  function updateTimerDisplay() {
    const q = state.quiz;
    if (!q || q.mode !== 'mock' || !q.deadline) return;
    const remaining = Math.max(0, Math.ceil((q.deadline - Date.now()) / 1000));
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    const el = document.querySelector('[data-timer]');
    const chip = document.querySelector('[data-timer-chip]');
    if (el) el.textContent = String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
    if (chip) {
      chip.classList.toggle('is-low', remaining <= 300);
      chip.setAttribute('aria-label', 'Time remaining ' + minutes + ' minutes ' + seconds + ' seconds');
    }
    if (remaining <= 0) {
      clearMockTimer();
      announce('Time is up. Your test has been submitted.');
      finishQuiz();
    }
  }

  function startMockTimer(q) {
    clearMockTimer();
    if (!q || q.mode !== 'mock' || !q.deadline) return;
    updateTimerDisplay();
    if (!state.quiz || state.quiz.mode !== 'mock') return;
    mockTimerId = window.setInterval(updateTimerDisplay, 1000);
  }

  /* ------------------------------------------------------------------ *
   * Routing
   * ------------------------------------------------------------------ */

  function parseHash() {
    const raw = location.hash.replace(/^#/, '');
    if (raw === '' || raw === 'papers') return { name: 'home', tab: readHomeTab(), anchor: raw === 'papers' ? 'papers' : null };
    if (!raw.startsWith('/')) return null;
    const parts = raw.slice(1).split('/').filter(Boolean).map(function (p) {
      try { return decodeURIComponent(p); } catch (err) { return p; }
    });
    if (!parts.length || parts[0] === 'papers') {
      let tab = readHomeTab();
      if (parts[1] && parts[1].toLowerCase() === 'ftt') tab = 'FTT';
      else if (parts[1] && parts[1].toLowerCase() === 'btt') tab = 'BTT';
      return { name: 'home', tab: tab };
    }
    if (parts[0] === 'paper' && parts[1]) {
      const qnum = parts[2] ? parseInt(parts[2], 10) : null;
      return { name: 'paper', paperKey: parts[1].toUpperCase(), mode: 'study', qnum: Number.isFinite(qnum) && qnum > 0 ? qnum : null };
    }
    if (parts[0] === 'mock' && parts[1]) {
      const qnum = parts[2] ? parseInt(parts[2], 10) : null;
      return { name: 'paper', paperKey: parts[1].toUpperCase(), mode: 'mock', qnum: Number.isFinite(qnum) && qnum > 0 ? qnum : null };
    }
    if (parts[0] === 'mixed' && parts[1]) {
      const rawScope = parts[1].toLowerCase();
      const scope = rawScope === 'btt' || rawScope === 'ftt' ? rawScope : 'all';
      let length = '20';
      let pos = null;
      if (parts[2] != null) {
        if (parts[2] === '10' || parts[2] === '20' || parts[2] === 'all') {
          length = parts[2];
          if (parts[3] != null) {
            const p = parseInt(parts[3], 10);
            pos = Number.isFinite(p) && p > 0 ? p : null;
          }
        } else {
          // backwards-compatible old route #/mixed/btt/3
          const p = parseInt(parts[2], 10);
          pos = Number.isFinite(p) && p > 0 ? p : null;
        }
      }
      return { name: 'mixed', scope: scope, length: length, pos: pos };
    }
    if (parts[0] === 'topic' && parts[1]) {
      const p = parts[2] ? parseInt(parts[2], 10) : null;
      return { name: 'topic', topicId: parts[1], pos: Number.isFinite(p) && p > 0 ? p : null };
    }
    if (parts[0] === 'set' && parts[1]) {
      const p = parts[2] ? parseInt(parts[2], 10) : null;
      return { name: 'set', setId: parts[1], pos: Number.isFinite(p) && p > 0 ? p : null };
    }
    if (parts[0] === 'mistakes') {
      const p = parts[1] ? parseInt(parts[1], 10) : null;
      return { name: 'mistakes', pos: Number.isFinite(p) && p > 0 ? p : null };
    }
    if (parts[0] === 'bookmarks') {
      const p = parts[1] ? parseInt(parts[1], 10) : null;
      return { name: 'bookmarks', pos: Number.isFinite(p) && p > 0 ? p : null };
    }
    if (parts[0] === 'review') {
      const p = parts[1] ? parseInt(parts[1], 10) : null;
      return { name: 'review', pos: Number.isFinite(p) && p > 0 ? p : null };
    }
    if (parts[0] === 'question' && parts[1]) {
      return { name: 'question', questionId: parts[1] };
    }
    if (parts[0] === 'results') return { name: 'results' };
    return { name: 'home', tab: 'BTT' };
  }

  function routeForQuiz(q) {
    if (q.kind === 'paper') {
      const item = q.questions[q.index];
      return (q.mode === 'mock' ? '#/mock/' : '#/paper/') + q.paperKey + '/' + item.questionNumber;
    }
    if (q.kind === 'mixed') {
      return '#/mixed/' + q.mixScope + '/' + q.mixLength + '/' + (q.index + 1);
    }
    if (q.kind === 'topic') return '#/topic/' + q.topicSlug + '/' + (q.index + 1);
    if (q.kind === 'set') return '#/set/' + q.setId + '/' + (q.index + 1);
    if (q.kind === 'mistakes') return '#/mistakes/' + (q.index + 1);
    if (q.kind === 'bookmarks') return '#/bookmarks/' + (q.index + 1);
    if (q.kind === 'single') return '#/question/' + encodeURIComponent(q.questions[0].id);
    return '#/review/' + (q.index + 1);
  }

  function enterQuiz(quiz, opts) {
    state.quiz = quiz;
    state.result = null;
    state.view = 'quiz';
    state.confirmDiscard = false;
    state.paletteOpen = false;
    quiz.maxVisited = Math.max(quiz.maxVisited || 0, quiz.index);
    saveSession();
    replaceHash(routeForQuiz(quiz));
    renderQuiz(opts || { scroll: true, focusHeading: true });
  }

  function openPaperRoute(route) {
    const paper = papers.get(route.paperKey);
    if (!paper) {
      navigate('#/', { replace: true });
      return;
    }
    const mode = route.mode === 'mock' ? 'mock' : 'study';
    let quiz = null;
    if (state.quiz && state.quiz.kind === 'paper' && state.quiz.paperKey === paper.key && state.quiz.mode === mode) {
      quiz = state.quiz;
    } else {
      const s = loadSession('paper:' + paper.key + ':' + mode);
      if (s) {
        quiz = restorePaperSession(paper, s);
      } else {
        quiz = buildQuiz({
          kind: 'paper',
          mode: mode,
          paperKey: paper.key,
          testType: paper.testType,
          label: paper.label,
          questions: paper.questions,
        });
      }
    }
    let idx = quiz.index;
    if (route.qnum != null) {
      const found = quiz.questions.findIndex(function (item) { return item.questionNumber === route.qnum; });
      idx = found >= 0 ? found : 0;
    }
    if (!Number.isFinite(idx) || idx < 0 || idx >= quiz.questions.length) idx = 0;
    quiz.index = idx;
    quiz.maxVisited = Math.max(quiz.maxVisited || 0, idx);
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openMixedRoute(route) {
    const scope = route.scope;
    const length = route.length;
    const sameConfig = function (q) {
      return q && q.kind === 'mixed' && q.mixScope === scope && String(q.mixLength) === String(length);
    };
    let quiz = null;
    if (sameConfig(state.quiz)) {
      quiz = state.quiz;
    } else {
      const s = loadSession('mixed:' + scope + ':' + length);
      if (s) {
        quiz = sessionToQuiz(s);
      } else {
        const pool = poolForScope(scope);
        const shuffled = shuffle(pool);
        const questions = length === 'all' ? shuffled : shuffled.slice(0, Math.min(parseInt(length, 10) || 20, shuffled.length));
        if (!questions.length) {
          navigate('#/', { replace: true });
          return;
        }
        const scopeName = scope === 'all' ? 'All Papers' : scope.toUpperCase();
        const lengthName = length === 'all' ? 'All Questions' : length + ' Questions';
        quiz = buildQuiz({
          kind: 'mixed',
          testType: scope === 'ftt' ? 'FTT' : scope === 'btt' ? 'BTT' : 'ALL',
          label: 'Mixed Practice (' + scopeName + ', ' + lengthName + ')',
          questions: questions,
          mixScope: scope,
          mixLength: length,
        });
      }
    }
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    if (route.pos != null) {
      const p = Math.floor(route.pos) - 1;
      quiz.index = Math.max(0, Math.min(quiz.questions.length - 1, Number.isFinite(p) ? p : 0));
    }
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openTopicRoute(route) {
    if (!topicLabels.has(route.topicId)) {
      navigate('#/', { replace: true });
      return;
    }
    let quiz = null;
    if (state.quiz && state.quiz.kind === 'topic' && state.quiz.topicSlug === route.topicId) {
      quiz = state.quiz;
    } else {
      const s = loadSession('topic:' + route.topicId);
      if (s) {
        quiz = sessionToQuiz(s);
      } else {
        const questions = poolForTopic(route.topicId);
        if (!questions.length) {
          navigate('#/', { replace: true });
          return;
        }
        quiz = buildQuiz({
          kind: 'topic',
          testType: questions[0].testType,
          label: topicLabel(route.topicId),
          questions: questions,
          topicSlug: route.topicId,
        });
      }
    }
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    if (route.pos != null) {
      const p = Math.floor(route.pos) - 1;
      quiz.index = Math.max(0, Math.min(quiz.questions.length - 1, Number.isFinite(p) ? p : 0));
    }
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openSetRoute(route) {
    const setDef = SETS.find(function (s) { return s.id === route.setId; });
    if (!setDef) {
      navigate('#/', { replace: true });
      return;
    }
    let quiz = null;
    if (state.quiz && state.quiz.kind === 'set' && state.quiz.setId === setDef.id) {
      quiz = state.quiz;
    } else {
      const s = loadSession('set:' + setDef.id);
      if (s) {
        quiz = sessionToQuiz(s);
      } else {
        const questions = poolForSet(setDef.id);
        if (!questions || !questions.length) {
          if (setDef.id === 'unseen') announce('You have tried every question.');
          navigate('#/', { replace: true });
          return;
        }
        quiz = buildQuiz({
          kind: 'set',
          testType: questions[0].testType,
          label: setDef.label,
          questions: shuffle(questions),
          setId: setDef.id,
        });
      }
    }
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    if (route.pos != null) {
      const p = Math.floor(route.pos) - 1;
      quiz.index = Math.max(0, Math.min(quiz.questions.length - 1, Number.isFinite(p) ? p : 0));
    }
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openMistakesRoute(route) {
    let quiz = null;
    if (state.quiz && state.quiz.kind === 'mistakes') {
      quiz = state.quiz;
    } else {
      const s = loadSession('mistakes');
      if (s) {
        quiz = sessionToQuiz(s);
      } else {
        const questions = mistakeIds().map(function (id) { return byId.get(id); }).filter(Boolean);
        if (!questions.length) {
          navigate('#/', { replace: true });
          return;
        }
        quiz = buildQuiz({
          kind: 'mistakes',
          testType: questions[0].testType,
          label: 'Mistake Practice',
          questions: questions,
        });
      }
    }
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    if (route.pos != null) {
      const p = Math.floor(route.pos) - 1;
      quiz.index = Math.max(0, Math.min(quiz.questions.length - 1, Number.isFinite(p) ? p : 0));
    }
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openBookmarksRoute(route) {
    let quiz = null;
    if (state.quiz && state.quiz.kind === 'bookmarks') {
      quiz = state.quiz;
    } else {
      const s = loadSession('bookmarks');
      if (s) {
        quiz = sessionToQuiz(s);
      } else {
        const questions = bookmarkIds().map(function (id) { return byId.get(id); }).filter(Boolean);
        if (!questions.length) {
          navigate('#/', { replace: true });
          return;
        }
        quiz = buildQuiz({
          kind: 'bookmarks',
          testType: questions[0].testType,
          label: 'Bookmarked Questions',
          questions: questions,
        });
      }
    }
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    if (route.pos != null) {
      const p = Math.floor(route.pos) - 1;
      quiz.index = Math.max(0, Math.min(quiz.questions.length - 1, Number.isFinite(p) ? p : 0));
    }
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openReviewRoute(route) {
    const s = loadSession('retry');
    if (!s || s.kind !== 'retry') {
      navigate('#/', { replace: true });
      return;
    }
    let quiz = state.quiz && state.quiz.kind === 'retry' ? state.quiz : sessionToQuiz(s);
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    if (route.pos != null) {
      const p = Math.floor(route.pos) - 1;
      quiz.index = Math.max(0, Math.min(quiz.questions.length - 1, Number.isFinite(p) ? p : 0));
    }
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openQuestionRoute(route) {
    const item = byId.get(route.questionId);
    if (!item) {
      navigate('#/', { replace: true });
      return;
    }
    let quiz = null;
    if (state.quiz && state.quiz.kind === 'single' && state.quiz.questions[0].id === item.id) {
      quiz = state.quiz;
    } else {
      const s = loadSession('single:' + item.id);
      if (s) {
        quiz = sessionToQuiz(s);
      } else {
        quiz = buildQuiz({
          kind: 'single',
          testType: item.testType,
          label: 'Quick Practice',
          questions: [item],
        });
      }
    }
    if (!quiz) {
      navigate('#/', { replace: true });
      return;
    }
    quiz.index = 0;
    enterQuiz(quiz, { scroll: true, focusHeading: true });
  }

  function openResultsRoute() {
    const snap = loadResultSnapshot();
    if (!snap) {
      navigate('#/', { replace: true });
      return;
    }
    const res = resultFromSnapshot(snap);
    if (!res) {
      navigate('#/', { replace: true });
      return;
    }
    state.quiz = null;
    state.result = res;
    state.resultFilter = null;
    state.resultOpenIndex = null;
    state.resultVisibleCount = 12;
    state.resultFocusIndex = null;
    state.openAllReview = false;
    state.view = 'result';
    state.confirmDiscard = false;
    renderResult();
  }

  function handleRoute() {
    const route = parseHash();
    if (!route) return;
    if (route.name === 'home') {
      pendingRouteId += 1;
      const fromOther = state.view !== 'home';
      state.homeTab = route.tab;
      writeHomeTab(route.tab);
      state.quiz = null;
      state.result = null;
      state.confirmDiscard = false;
      state.resultFilter = null;
      renderHome({ focusTab: pendingFocusTab });
      pendingFocusTab = false;
      if (route.anchor === 'papers') {
        const target = document.getElementById('papers');
        if (target) target.scrollIntoView();
      } else if (fromOther) {
        scrollTop();
      }
      return;
    }
    if (!dataLoaded) {
      const requestId = ++pendingRouteId;
      ensureData().then(function () {
        if (requestId !== pendingRouteId) return;
        handleRoute();
      }).catch(function () {
        if (requestId === pendingRouteId) showDataError();
      });
      return;
    }
    if (route.name === 'paper') { openPaperRoute(route); return; }
    if (route.name === 'mixed') { openMixedRoute(route); return; }
    if (route.name === 'topic') { openTopicRoute(route); return; }
    if (route.name === 'set') { openSetRoute(route); return; }
    if (route.name === 'mistakes') { openMistakesRoute(route); return; }
    if (route.name === 'bookmarks') { openBookmarksRoute(route); return; }
    if (route.name === 'review') { openReviewRoute(route); return; }
    if (route.name === 'question') { openQuestionRoute(route); return; }
    if (route.name === 'results') { openResultsRoute(); return; }
  }

  /* ------------------------------------------------------------------ *
   * Actions
   * ------------------------------------------------------------------ */

  function resumeFromSession() {
    const s = latestSession();
    if (!s) {
      renderHome({});
      return;
    }
    if (!dataLoaded) {
      ensureData().then(function () {
        resumeFromSession();
      }).catch(showDataError);
      return;
    }
    let quiz = null;
    if ((s.kind || 'paper') === 'paper' && s.paperKey && papers.has(s.paperKey)) {
      quiz = restorePaperSession(papers.get(s.paperKey), s);
    } else {
      quiz = sessionToQuiz(s);
    }
    if (!quiz) {
      renderHome({});
      return;
    }
    navigate(routeForQuiz(quiz));
  }

  function handleDiscardClick() {
    const s = latestSession();
    state.discardSessionKey = s ? sessionKeyFor(s) : null;
    state.confirmDiscard = true;
    renderHome({});
    announce('Confirm discarding saved progress. This cannot be undone.');
    const keepBtn = $app.querySelector('[data-action="keep-progress"]');
    if (keepBtn) keepBtn.focus({ preventScroll: true });
  }

  function handleKeepClick() {
    state.confirmDiscard = false;
    state.discardSessionKey = null;
    renderHome({});
    const resumeBtn = $app.querySelector('[data-action="resume"]');
    if (resumeBtn) resumeBtn.focus({ preventScroll: true });
  }

  function handleConfirmDiscard() {
    if (state.discardSessionKey) {
      deleteSession(state.discardSessionKey);
    } else {
      const s = latestSession();
      if (s) deleteSession(sessionKeyFor(s));
    }
    state.discardSessionKey = null;
    state.confirmDiscard = false;
    renderHome({});
    announce('Saved progress discarded.');
  }

  function handleAnswer(letter) {
    const q = state.quiz;
    if (!q) return;
    const item = q.questions[q.index];
    const isMock = q.mode === 'mock';
    const prev = q.answers[q.index];
    if (!isMock && prev !== null) return;
    if (prev === letter) {
      if (isMock) {
        const nextBtn = $app.querySelector('#next');
        if (nextBtn) nextBtn.focus({ preventScroll: true });
      }
      return;
    }
    q.answers[q.index] = letter;
    if (!isMock) {
      recordOutcome(item.id, letter === item.answer);
    }
    saveSession();
    state.quizMotion = null;
    state.quizAnswerPulse = letter;
    renderQuiz();
    if (isMock) {
      announce(prev === null ? 'Answer recorded.' : 'Answer changed.');
      const heading = $app.querySelector('#question-heading');
      if (heading) heading.focus({ preventScroll: true });
    } else {
      const feedback = feedbackFor(item, letter);
      announce(feedback.text);
      const nextBtn = $app.querySelector('#next');
      if (nextBtn) nextBtn.focus({ preventScroll: true });
    }
  }

  function handleNext() {
    const q = state.quiz;
    if (!q) return;
    if (q.index < q.questions.length - 1) {
      q.index += 1;
      q.maxVisited = Math.max(q.maxVisited || 0, q.index);
      saveSession();
      replaceHash(routeForQuiz(q));
      state.quizMotion = 'next';
      renderQuiz({ scroll: true, focusHeading: true });
      return;
    }
    if (q.mode === 'mock') {
      openSubmitDialog();
      return;
    }
    finishQuiz();
  }

  function handlePrev() {
    const q = state.quiz;
    if (!q || q.index === 0) return;
    q.index -= 1;
    q.maxVisited = Math.max(q.maxVisited || 0, q.index);
    saveSession();
    replaceHash(routeForQuiz(q));
    state.quizMotion = 'prev';
    renderQuiz({ scroll: true, focusHeading: true });
  }

  function canGoto(q, idx) {
    if (!q) return false;
    if (q.mode === 'mock') return true;
    return idx <= (q.maxVisited || 0) || q.answers[idx] !== null;
  }

  function handleGoto(idx) {
    const q = state.quiz;
    if (!q) return;
    if (idx < 0 || idx >= q.questions.length) return;
    if (!canGoto(q, idx)) return;
    if (idx === q.index) return;
    const direction = idx < q.index ? 'prev' : 'next';
    q.index = idx;
    q.maxVisited = Math.max(q.maxVisited || 0, idx);
    saveSession();
    replaceHash(routeForQuiz(q));
    state.quizMotion = direction;
    renderQuiz({ scroll: true, focusHeading: true });
  }

  function bookmarkLabel(isMock, isBookmarked) {
    if (isMock) return isBookmarked ? 'Flagged for Review' : 'Flag for Review';
    return isBookmarked ? 'Bookmarked' : 'Bookmark';
  }

  function handleBookmarkToggle() {
    const q = state.quiz;
    if (!q) return;
    const item = q.questions[q.index];
    const map = getBookmarks();
    const had = !!map[item.id];
    if (had) delete map[item.id];
    else map[item.id] = Date.now();
    writeStore(STORAGE_BOOKMARKS, map);
    const isMock = q.mode === 'mock';
    const nowMarked = !had;
    const btn = $app.querySelector('#bookmark');
    if (btn) {
      btn.setAttribute('aria-pressed', nowMarked ? 'true' : 'false');
      btn.classList.toggle('is-active', nowMarked);
      const label = btn.querySelector('[data-bookmark-label]');
      if (label) label.textContent = bookmarkLabel(isMock, nowMarked);
      const path = btn.querySelector('path');
      if (path) path.setAttribute('fill', nowMarked ? 'currentColor' : 'none');
    }
    const tile = $app.querySelector('[data-goto="' + q.index + '"]');
    if (tile) tile.classList.toggle('tile--flagged', nowMarked);
    if (btn) {
      const icon = btn.querySelector('svg');
      animateEl(icon || btn, nowMarked
        ? [{ transform: 'scale(1)' }, { transform: 'scale(1.22)', offset: 0.45 }, { transform: 'scale(0.96)', offset: 0.75 }, { transform: 'scale(1)' }]
        : [{ transform: 'scale(1)' }, { transform: 'scale(0.88)', offset: 0.5 }, { transform: 'scale(1)' }],
        { duration: 230, easing: 'ease-out' });
    }
    const message = nowMarked ? (isMock ? 'Flagged for review.' : 'Question bookmarked.') : (isMock ? 'Review flag removed.' : 'Bookmark removed.');
    announce(message);
    showToast(message.replace(/\.$/, ''));
  }

  function bindDialog(dlg) {
    if (!dlg || dlg.dataset.motionBound === 'true') return;
    dlg.dataset.motionBound = 'true';
    dlg.addEventListener('cancel', function (e) {
      e.preventDefault();
      closeDialog(dlg);
    });
    const form = dlg.querySelector('form[method="dialog"]');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        closeDialog(dlg);
      });
    }
  }

  function openDialog(dlg) {
    if (!dlg) return;
    bindDialog(dlg);
    if (dlg.dataset.closing === 'true' && typeof dlg._finalizeClose === 'function') {
      dlg._finalizeClose();
    }
    if (typeof dlg.showModal !== 'function') return;
    if (!dlg.open) dlg.showModal();
    animateEl(dlg, [
      { opacity: 0, transform: 'scale(0.96)' },
      { opacity: 1, transform: 'scale(1)' },
    ], { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }

  function closeDialog(dlg, done) {
    if (!dlg || !dlg.open) {
      if (done) done();
      return;
    }
    bindDialog(dlg);
    if (dlg.dataset.closing === 'true') return;
    if (!motionAllowed() || typeof dlg.animate !== 'function') {
      dlg.close();
      if (done) done();
      return;
    }
    dlg.dataset.closing = 'true';
    dlg.classList.add('is-closing');
    let finished = false;
    let fallback = 0;
    const finalize = function () {
      if (finished) return;
      finished = true;
      window.clearTimeout(fallback);
      dlg._finalizeClose = null;
      dlg.classList.remove('is-closing');
      delete dlg.dataset.closing;
      if (dlg.getAnimations) {
        dlg.getAnimations().forEach(function (anim) {
          try { anim.cancel(); } catch (err) { /* ignore */ }
        });
      }
      if (dlg.open) dlg.close();
      if (done) done();
    };
    dlg._finalizeClose = finalize;
    const anim = animateEl(dlg, [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(0.97)' },
    ], { duration: 130, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    if (!anim) {
      finalize();
      return;
    }
    anim.onfinish = finalize;
    anim.oncancel = finalize;
    fallback = window.setTimeout(finalize, 240);
  }

  function openSubmitDialog() {
    const q = state.quiz;
    if (!q) return;
    const dlg = $app.querySelector('#submit-dialog');
    const unanswered = q.answers.filter(function (a) { return a === null; }).length;
    const summary = $app.querySelector('#submit-summary');
    if (summary) {
      summary.textContent = unanswered > 0
        ? 'You have ' + unanswered + ' unanswered question' + (unanswered === 1 ? '' : 's') + '. Unanswered questions are marked as incorrect.'
        : 'You have answered all ' + q.questions.length + ' questions.';
    }
    if (dlg && typeof dlg.showModal === 'function') {
      openDialog(dlg);
    } else if (window.confirm('Submit mock test?')) {
      finishQuiz();
    }
  }

  function openShortcutsDialog() {
    const dlg = document.getElementById('shortcuts-dialog');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    openDialog(dlg);
  }

  function finishQuiz() {
    const q = state.quiz;
    if (!q) return;
    clearMockTimer();
    const total = q.questions.length;
    let correct = 0;
    const wrong = [];
    q.questions.forEach(function (item, i) {
      const chosen = q.answers[i];
      const isCorrect = chosen === item.answer;
      if (isCorrect) correct += 1;
      else wrong.push({ q: item, chosen: chosen });
      if (q.mode === 'mock') {
        recordOutcome(item.id, isCorrect);
      } else if (chosen === null) {
        recordOutcome(item.id, false);
      }
    });
    const threshold = Math.ceil(total * 0.9);
    const passed = correct >= threshold;

    if (q.kind === 'paper' && q.paperKey) {
      recordAttempt(q.paperKey, correct, total, q.mode);
    }

    const result = { quiz: q, total: total, correct: correct, threshold: threshold, passed: passed, wrong: wrong };
    state.result = result;
    state.resultFilter = null;
    state.resultOpenIndex = null;
    state.resultVisibleCount = 12;
    state.resultFocusIndex = null;
    state.openAllReview = false;
    state.quiz = null;
    state.view = 'result';
    state.confirmDiscard = false;
    clearMockTimer();
    deleteSession(sessionKeyForQuiz(q));
    saveResultSnapshot(result);
    replaceHash('#/results');
    renderResult();
  }

  /* ------------------------------------------------------------------ *
   * Home view
   * ------------------------------------------------------------------ */

  function resumeSummary(session) {
    const total = session.questionIds.length;
    const answered = Array.isArray(session.answers)
      ? session.answers.filter(function (a) { return a === 'A' || a === 'B' || a === 'C'; }).length
      : 0;
    const current = Math.max(1, Math.min(total, (Number.isFinite(session.index) ? session.index : 0) + 1));
    return { total: total, answered: answered, current: current };
  }

  function quickActionHtml(label, count, href, title) {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    if (count > 0) {
      return `<a class="quick-action" href="${href}"${titleAttr}>
        <span class="quick-action__label">${label}</span>
        <span class="quick-action__count">${formatNumber(count)}</span>
      </a>`;
    }
    return `<span class="quick-action quick-action--empty" aria-disabled="true"${titleAttr}>
      <span class="quick-action__label">${label}</span>
      <span class="quick-action__count">0</span>
    </span>`;
  }

  function animateHomeEntrance(isReturning) {
    if (topicObserver) {
      topicObserver.disconnect();
      topicObserver = null;
    }
    if (!motionAllowed()) return;

    if (!isReturning) {
      const copy = $app.querySelector('.hero__copy');
      if (copy) {
        Array.from(copy.children).forEach(function (el, i) {
          animateEl(el, [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], {
            duration: 280,
            delay: i * 45,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          });
        });
      }
      $app.querySelectorAll('.sign-plate').forEach(function (plate, i) {
        animateEl(plate, [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }], {
          duration: 340,
          delay: 80 + i * 70,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        });
      });
    }

    const bars = Array.from($app.querySelectorAll('.topic-card__bar span'));
    if (!bars.length || typeof IntersectionObserver !== 'function') return;
    bars.forEach(function (bar) { bar.style.transform = 'scaleX(0)'; });
    topicObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        const bar = entry.target;
        if (topicObserver) topicObserver.unobserve(bar);
        const anim = animateEl(bar, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
          duration: 420,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
        if (!anim) {
          bar.style.transform = '';
          return;
        }
        const clear = function () { bar.style.transform = ''; };
        anim.onfinish = clear;
        anim.oncancel = clear;
      });
    }, { threshold: 0.4 });
    bars.forEach(function (bar) { topicObserver.observe(bar); });
  }

  function renderHome(opts) {
    opts = opts || {};
    clearMockTimer();
    state.view = 'home';
    setTitle(HOME_TITLE);

    const session = latestSession();
    const summary = session ? resumeSummary(session) : null;
    const hasProgress = !!(session && summary);
    const best = getBest();
    const attempts = getAttempts();
    const tab = state.homeTab;
    const tabPapers = paperList.filter(function (p) { return p.testType === tab; });
    const totalQuestions = META.counts && META.counts.total ? META.counts.total : knownIds.size;

    const statsSummary = practiceSummary();
    const bookmarksCount = bookmarkIds().length;
    const mistakesCount = mistakeIds().length;
    const picturesCount = META.counts && Number.isFinite(META.counts.pictures) ? META.counts.pictures : 0;
    const unseen = unseenCount();

    const statsText = statsSummary.seen
      ? formatNumber(statsSummary.unique) + ' of ' + formatNumber(META.counts && META.counts.unique ? META.counts.unique : knownIds.size) + ' questions tried, ' + statsSummary.accuracy + '% correct.'
      : 'Answer a few questions and your progress will show up here.';
    const isReturning = statsSummary.seen > 0 || hasProgress;

    const dashboardHtml = `
      <section class="dashboard container" aria-label="Your practice">
        <div class="dashboard__summary">
          <p class="dashboard__label">Your Practice</p>
          <p class="dashboard__text">${statsText}</p>
        </div>
        <div class="dashboard__actions">
          ${quickActionHtml('Practise Mistakes', mistakesCount, '#/mistakes/1', 'Missed questions clear after two correct answers in a row')}
          ${quickActionHtml('Bookmarks', bookmarksCount, '#/bookmarks/1', 'Questions you bookmarked or flagged')}
          ${quickActionHtml('Signs & Diagrams', picturesCount, '#/set/pictures/1', 'Questions with an illustration or sign')}
          ${quickActionHtml('Unseen Questions', unseen, '#/set/unseen/1', 'Questions you have not answered yet')}
        </div>
      </section>
    `;

    const mixScope = state.mixAll ? 'all' : tab.toLowerCase();
    const mixLength = String(state.mixLength);
    const poolCounts = META.counts && META.counts.pool ? META.counts.pool : null;
    const mixPoolCount = poolCounts
      ? (mixScope === 'btt' ? poolCounts.btt : mixScope === 'ftt' ? poolCounts.ftt : poolCounts.all)
      : knownIds.size;
    const mixTotal = mixLength === 'all' ? mixPoolCount : Math.min(parseInt(mixLength, 10) || 20, mixPoolCount);
    const mixScopeLabel = state.mixAll ? 'all papers' : tab + ' papers';

    const mixerHtml = `
      <div class="mixer">
        <div class="mixer__intro">
          <p class="mixer__title">Mixed Practice</p>
          <p class="mixer__sub">${formatNumber(mixTotal)} questions ready from ${mixScopeLabel}.</p>
        </div>
        <div class="mixer__controls">
          <div class="segmented" role="group" aria-label="Number of questions">
            ${MIX_LENGTHS.map(function (l) {
              return `<button class="segmented__btn ${mixLength === l.id ? 'is-active' : ''}" type="button" data-mix-length="${l.id}" aria-pressed="${mixLength === l.id}">${l.label}</button>`;
            }).join('')}
          </div>
          <button class="mixer__all ${state.mixAll ? 'is-active' : ''}" type="button" data-mix-all aria-pressed="${state.mixAll}" title="Mix BTT and FTT papers together">All Papers</button>
          <a class="btn btn--primary mixer__start" href="#/mixed/${mixScope}/${mixLength}">Start Mixed Practice</a>
        </div>
      </div>
    `;

    const sessionStore = getSessionStore();
    const paperRows = tabPapers.map(function (paper) {
      const entry = best[paper.key];
      const arr = Array.isArray(attempts[paper.key]) ? attempts[paper.key] : [];
      const total = paper.questionCount || paper.questions.length;
      const studySaved = validSession(sessionStore['paper:' + paper.key + ':study']);
      const mockSaved = validSession(sessionStore['paper:' + paper.key + ':mock']);
      let bestHtml = '';
      if (entry && typeof entry.correct === 'number') {
        const passed = entry.correct >= Math.ceil((entry.total || total) * 0.9);
        bestHtml = `<span class="paper-row__best ${passed ? '' : 'paper-row__best--try'}">Best ${formatNumber(entry.correct)} / ${formatNumber(entry.total || total)}</span>`;
      }
      let attemptInfo = '';
      let subTitle = '';
      if (arr.length) {
        const last = arr[arr.length - 1];
        attemptInfo = ', last ' + formatNumber(last.correct) + ' / ' + formatNumber(last.total) +
          ' (' + formatNumber(arr.length) + ' attempt' + (arr.length === 1 ? '' : 's') + ')';
        subTitle = 'Last attempt on ' + formatShortDate(last.at);
      }
      return `
        <div class="paper-row">
          <a class="paper-row__main" href="#/paper/${paper.key}">
            <span class="paper-row__num">${String(paper.testNumber).padStart(2, '0')}</span>
            <span class="paper-row__body">
              <span class="paper-row__name">${paper.label}</span>
              <span class="paper-row__sub"${subTitle ? ` title="${escapeHtml(subTitle)}"` : ''}>${formatNumber(total)} questions${attemptInfo}</span>
            </span>
          </a>
          <div class="paper-row__foot">
            ${bestHtml}
            <div class="paper-row__actions">
              <a class="paper-row__go" href="#/paper/${paper.key}" aria-label="${studySaved ? 'Resume' : 'Study'} ${paper.label}">${studySaved ? 'Resume' : 'Study'}</a>
              <a class="paper-row__go paper-row__go--mock" href="#/mock/${paper.key}" aria-label="${mockSaved ? 'Resume' : 'Start'} ${paper.label} as a timed mock test">${mockSaved ? 'Resume Mock' : 'Mock Test'}</a>
            </div>
          </div>
        </div>
      `;
    }).join('');

    const topicData = TOPICS.map(function (t) {
      const st = topicStats(t.id);
      return { id: t.id, label: t.label, count: t.count, tried: st.tried, seen: st.seen, accuracy: st.accuracy };
    });
    const attemptedTopics = topicData.filter(function (t) { return t.tried > 0; }).sort(function (a, b) {
      return a.accuracy - b.accuracy || b.seen - a.seen;
    });
    const freshTopics = topicData.filter(function (t) { return !t.tried; });
    const sortedTopics = attemptedTopics.concat(freshTopics);

    const weakIds = new Set(
      attemptedTopics
        .filter(function (t) { return t.tried >= 5 && t.accuracy < 70; })
        .slice(0, 2)
        .map(function (t) { return t.id; })
    );

    const topicsHtml = sortedTopics.map(function (t) {
      const weak = weakIds.has(t.id);
      const coverage = t.tried > 0 ? (t.tried / t.count) * 100 : 0;
      const meta = t.tried > 0
        ? formatNumber(t.tried) + ' of ' + formatNumber(t.count) + ' tried, ' + t.accuracy + '% correct'
        : formatNumber(t.count) + ' questions';
      const bar = t.tried > 0
        ? `<span class="topic-card__bar" aria-hidden="true"><span style="width:${Math.max(2, Math.min(100, coverage)).toFixed(1)}%"></span></span>`
        : '';
      return `<a class="topic-card ${weak ? 'is-weak' : ''}" href="#/topic/${t.id}/1">
        <span class="topic-card__name">${escapeHtml(t.label)}</span>
        <span class="topic-card__meta">${meta}</span>
        ${bar}
      </a>`;
    }).join('');

    let resumeHtml = '';
    if (hasProgress) {
      if (state.confirmDiscard) {
        resumeHtml = `
          <div class="resume-card resume-card--danger">
            <div>
              <p class="resume-card__title">Discard Saved Progress?</p>
              <p class="resume-card__sub">This removes your answers for ${escapeHtml(session.label)} from this device and cannot be undone.</p>
            </div>
            <div class="resume-card__actions">
              <button class="btn btn--danger" type="button" data-action="confirm-discard">Discard Progress</button>
              <button class="btn btn--ghost" type="button" data-action="keep-progress">Keep Progress</button>
            </div>
          </div>
        `;
      } else {
        resumeHtml = `
          <div class="resume-card">
            <div>
              <p class="resume-card__title">Resume ${escapeHtml(session.label)}</p>
              <p class="resume-card__sub">Question ${summary.current} of ${summary.total}, ${summary.answered} answered</p>
            </div>
            <div class="resume-card__actions">
              <button class="btn btn--primary" type="button" data-action="resume">Pick Up Where You Left Off</button>
              <button class="btn btn--ghost" type="button" data-action="discard">Discard Progress</button>
            </div>
          </div>
        `;
      }
    }

    $app.innerHTML = `
      <div class="home">
        <section class="hero container ${isReturning ? 'hero--compact' : ''}">
          <div class="hero__copy">
            <h1 class="hero__title">Know the Road Before You Drive It.</h1>
            ${!isReturning ? '<p class="hero__lede">Practise every question from Singapore’s Basic and Final Theory papers. Choose an answer and find out straight away if it’s right, so the signs and rules stick.</p>' : ''}
            ${(!isReturning || !hasProgress) ? '<div class="hero__actions"><a class="btn btn--primary" href="#papers">Choose a Paper</a></div>' : ''}
            ${resumeHtml}
            ${!isReturning ? `<p class="hero__foot">${formatNumber(totalQuestions)} questions across ${formatNumber(paperList.length)} papers (${formatNumber(META.counts && META.counts.unique ? META.counts.unique : knownIds.size)} unique). No sign-up needed, and your progress stays on this device.</p>` : ''}
          </div>
          <div class="hero__art">
            <div class="hero__mat" aria-hidden="true"></div>
            <figure class="sign-plate sign-plate--back">
              <img src="${IMAGE_BASE}images/BTT-1-Q37.webp" width="281" height="211" decoding="async" alt="Illustration from a question about passing a stationary bus.">
            </figure>
            <figure class="sign-plate sign-plate--mid">
              <img src="${IMAGE_BASE}images/BTT-4-Q06.webp" width="281" height="212" decoding="async" alt="Warning sign for a cross-road ahead.">
            </figure>
            <figure class="sign-plate sign-plate--front">
              <img src="${IMAGE_BASE}images/BTT-1-Q02.webp" width="281" height="212" decoding="async" fetchpriority="high" alt="Blue keep-left road sign.">
            </figure>
          </div>
        </section>

        <div class="road-rule" aria-hidden="true"></div>

        ${dashboardHtml}

        <section class="picker container" id="papers" aria-labelledby="picker-title">
          <div class="picker__head">
            <h2 class="picker__title" id="picker-title">Choose a Paper</h2>
            <div class="tabs" role="group" aria-label="Test type">
              <a class="tab ${tab === 'BTT' ? 'is-active' : ''}" href="#/papers/btt" ${tab === 'BTT' ? 'aria-current="true"' : ''}>BTT</a>
              <a class="tab ${tab === 'FTT' ? 'is-active' : ''}" href="#/papers/ftt" ${tab === 'FTT' ? 'aria-current="true"' : ''}>FTT</a>
            </div>
          </div>
          <p class="picker__note">${tab === 'BTT'
            ? 'Basic Theory Test papers, the first theory test for learner drivers.'
            : 'Final Theory Test papers, the theory test before your practical driving test.'}</p>
          ${mixerHtml}
          <div class="paper-grid">
            ${paperRows}
          </div>
        </section>

        <section class="topics container" aria-labelledby="topics-title">
          <div class="topics__head">
            <h2 class="topics__title" id="topics-title">Practice by Topic</h2>
            <p class="topics__note">Weaker topics come first once you have answered questions.</p>
          </div>
          <div class="topic-grid">
            ${topicsHtml}
          </div>
        </section>

        <section class="handbooks container" aria-labelledby="handbooks-title">
          <div class="handbooks__head">
            <h2 class="handbooks__title" id="handbooks-title">Official Resources</h2>
            <p class="handbooks__note">Published by the Singapore Police Force and Traffic Police. Each link opens in a new tab.</p>
          </div>
          <div class="book-grid">
            <a class="book-link" href="https://www.police.gov.sg/docs/spf/SPF/Advisories/TP/BT-ENG-2126.pdf" target="_blank" rel="noopener noreferrer">
              <span class="book-link__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24"><path d="M5 4.5h8.2A4.8 4.8 0 0 1 18 9.3V19.5H9.2A4.2 4.2 0 0 1 5 15.3V4.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 15.3A4.2 4.2 0 0 1 9.2 11H18" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
              </span>
              <span class="book-link__body">
                <span class="book-link__name">Basic Theory of Driving</span>
                <span class="book-link__sub">Official handbook, updated ${formatDate('2026-01-02')}</span>
              </span>
              <span class="book-link__go">Open PDF <span class="sr-only">(opens in new tab)</span>
                <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M5.5 3H11v5.5M11 3 5.8 8.2M9.5 8.8V11H3V4.5h2.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
            </a>
            <a class="book-link book-link--ftt" href="https://www.police.gov.sg/docs/spf/SPF/Knowledge-Hub/Traffic/FT-ENG-2126-Revised.pdf" target="_blank" rel="noopener noreferrer">
              <span class="book-link__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24"><path d="M5 4.5h8.2A4.8 4.8 0 0 1 18 9.3V19.5H9.2A4.2 4.2 0 0 1 5 15.3V4.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5 15.3A4.2 4.2 0 0 1 9.2 11H18" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
              </span>
              <span class="book-link__body">
                <span class="book-link__name">Final Theory of Driving</span>
                <span class="book-link__sub">Official handbook, published ${formatDate('2026-01-02')}</span>
              </span>
              <span class="book-link__go">Open PDF <span class="sr-only">(opens in new tab)</span>
                <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M5.5 3H11v5.5M11 3 5.8 8.2M9.5 8.8V11H3V4.5h2.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
            </a>
            <a class="book-link book-link--spf" href="https://www.police.gov.sg/e-services/practise-driving-and-riding-theory-test" target="_blank" rel="noopener noreferrer">
              <span class="book-link__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="24" height="24"><path d="M5 6.2h14v11.6H5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.4 10.2h7.2M8.4 13.6h4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
              </span>
              <span class="book-link__body">
                <span class="book-link__name">Official Practice Sets</span>
                <span class="book-link__sub">Free online practice sets from the Singapore Police Force</span>
              </span>
              <span class="book-link__go">Open Page <span class="sr-only">(opens in new tab)</span>
                <svg viewBox="0 0 14 14" aria-hidden="true"><path d="M5.5 3H11v5.5M11 3 5.8 8.2M9.5 8.8V11H3V4.5h2.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </span>
            </a>
          </div>
        </section>
      </div>
    `;

    $app.querySelectorAll('.tab').forEach(function (link) {
      link.addEventListener('click', function () {
        if (!link.classList.contains('is-active')) pendingFocusTab = true;
      });
    });

    const mixAllBtn = $app.querySelector('[data-mix-all]');
    if (mixAllBtn) {
      mixAllBtn.addEventListener('click', function () {
        state.mixAll = !state.mixAll;
        renderHome({});
        const target = $app.querySelector('[data-mix-all]');
        if (target) target.focus({ preventScroll: true });
      });
    }

    $app.querySelectorAll('[data-mix-length]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mixLength = btn.dataset.mixLength;
        state.mixFocus = 'length-' + state.mixLength;
        renderHome({});
        const target = $app.querySelector('[data-mix-length="' + state.mixLength + '"]');
        if (target) target.focus({ preventScroll: true });
      });
    });

    if (opts.focusTab) {
      const active = $app.querySelector('.tab.is-active');
      if (active) active.focus({ preventScroll: true });
    }

    const resumeBtn = $app.querySelector('[data-action="resume"]');
    if (resumeBtn) resumeBtn.addEventListener('click', resumeFromSession);

    const discardBtn = $app.querySelector('[data-action="discard"]');
    if (discardBtn) discardBtn.addEventListener('click', handleDiscardClick);

    const keepBtn = $app.querySelector('[data-action="keep-progress"]');
    if (keepBtn) keepBtn.addEventListener('click', handleKeepClick);

    const confirmDiscardBtn = $app.querySelector('[data-action="confirm-discard"]');
    if (confirmDiscardBtn) confirmDiscardBtn.addEventListener('click', handleConfirmDiscard);

    animateHomeEntrance(isReturning);
  }

  /* ------------------------------------------------------------------ *
   * Quiz view
   * ------------------------------------------------------------------ */

  const CAR_SVG = `
    <svg viewBox="0 0 48 30" width="34" height="22" aria-hidden="true">
      <path d="M5 19l3.2-7.2C9.2 9.8 11 8.6 13.5 8.6h13.2c2.9 0 5.3 1.1 7.3 3.7l4.2 5.4h3.1c2 0 3.2 1.4 3.2 3.4V24h-5.6a4.6 4.6 0 0 1-8.8 0H14.9a4.6 4.6 0 0 1-8.8 0H3.4v-3c0-1.2.6-2 1.6-2z" fill="#F2B13C"/>
      <path d="M15.5 10.5h9.8c1.9 0 3.4.8 4.7 2.5l3 4H15.5z" fill="#E8EFF9"/>
      <circle cx="10.5" cy="24" r="3.3" fill="#17282F"/>
      <circle cx="31.8" cy="24" r="3.3" fill="#17282F"/>
      <circle cx="10.5" cy="24" r="1.3" fill="#D8E2DD"/>
      <circle cx="31.8" cy="24" r="1.3" fill="#D8E2DD"/>
    </svg>
  `;

  const CHECK_SVG = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M1.6 6.4 4.6 9.3 10.4 2.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ALERT_SVG = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 1.8v4.8M6 8.6v1.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const BOOKMARK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-3.6L5.5 20V5.5a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';

  function feedbackFor(item, chosen) {
    if (chosen === item.answer) {
      return {
        html: `<div class="feedback feedback--correct"><span class="feedback__icon" aria-hidden="true">${CHECK_SVG}</span><span>That’s right.</span></div>`,
        text: 'That’s right.',
      };
    }
    const correctOpt = item.options.find(function (o) { return o.label === item.answer; });
    const correctText = correctOpt && correctOpt.text
      ? item.answer + ': ' + correctOpt.text
      : item.answer;
    const tail = /[.!?]$/.test(correctText) ? '' : '.';
    return {
      html: `<div class="feedback feedback--wrong"><span class="feedback__icon" aria-hidden="true">${ALERT_SVG}</span><span>Not quite. The correct answer is <strong>${escapeHtml(correctText)}</strong>${tail}</span></div>`,
      text: 'Not quite. The correct answer is ' + correctText + tail,
    };
  }

  function bookmarkButtonHtml(isMock, isBookmarked) {
    return `<button class="btn btn--ghost bookmark-btn ${isBookmarked ? 'is-active' : ''}" id="bookmark" type="button" aria-pressed="${isBookmarked}">
      ${BOOKMARK_SVG}
      <span data-bookmark-label>${bookmarkLabel(isMock, isBookmarked)}</span>
    </button>`;
  }

  function prefetchNextQuestionMedia() {
    const q = state.quiz;
    if (!q) return;
    const next = q.questions[q.index + 1];
    if (!next) return;
    const urls = [];
    if (next.image) urls.push(IMAGE_BASE + next.image);
    (next.options || []).forEach(function (o) {
      if (o.image) urls.push(IMAGE_BASE + o.image);
    });
    if (!urls.length) return;
    const load = function () {
      urls.forEach(function (src) {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      });
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(load, { timeout: 900 });
    } else {
      window.setTimeout(load, 200);
    }
  }

  function submitDialogHtml() {
    return `
      <dialog class="submit-dialog" id="submit-dialog" aria-labelledby="submit-title">
        <h2 id="submit-title">Submit Mock Test?</h2>
        <p id="submit-summary"></p>
        <div class="dialog-actions">
          <button class="btn btn--ghost" id="submit-cancel" type="button">Keep Going</button>
          <button class="btn btn--primary" id="submit-confirm" type="button">Submit Test</button>
        </div>
      </dialog>
    `;
  }

  function renderQuiz(opts) {
    opts = opts || {};
    if (topicObserver) {
      topicObserver.disconnect();
      topicObserver = null;
    }
    const q = state.quiz;
    if (!q) return renderHome({});
    clearMockTimer();
    state.view = 'quiz';

    const isMock = q.mode === 'mock';
    const total = q.questions.length;
    const index = Math.max(0, Math.min(total - 1, q.index));
    const item = q.questions[index];
    const chosen = q.answers[index];
    const bookmarks = getBookmarks();
    const isBookmarked = !!bookmarks[item.id];

    q.maxVisited = Math.max(q.maxVisited || 0, index);

    let correctCount = 0;
    let answeredCount = 0;
    q.questions.forEach(function (qq, i) {
      const a = q.answers[i];
      if (a !== null) {
        answeredCount += 1;
        if (a === qq.answer) correctCount += 1;
      }
    });

    const progress = total > 1 ? index / (total - 1) : 1;
    const isPaper = q.kind === 'paper';
    const hasImageOptions = item.options.some(function (o) { return !!o.image; });
    const scoreTitle = isMock || !isPaper ? 'Your Progress' : 'Your Run';
    const scoreBig = isMock || !isPaper ? answeredCount : correctCount;
    const scoreSub = isMock ? 'answered' : isPaper ? 'Correct so far' : correctCount + ' correct so far';

    setTitle(q.label + ' — Question ' + (index + 1) + ' of ' + total + ' — Jalan');

    const optionsHtml = item.options.map(function (o) {
      const isChosen = chosen === o.label;
      const isCorrect = o.label === item.answer;
      let cls = 'option';
      if (isMock) {
        if (isChosen) cls += ' is-selected';
      } else if (chosen !== null) {
        if (isCorrect) cls += ' is-correct';
        else if (isChosen) cls += ' is-wrong';
        else cls += ' is-muted';
      }
      const content = o.image
        ? `<img class="option__img" src="${IMAGE_BASE}${escapeHtml(o.image)}" alt="Option ${o.label}"${sizeAttrs(o.imageWidth, o.imageHeight)} decoding="async">`
        : `<span class="option__text">${escapeHtml(o.text || '')}</span>`;
      const mark = (!isMock && chosen !== null && isCorrect)
        ? `<span class="option__mark" aria-hidden="true">${CHECK_SVG}</span>`
        : '';
      return `
        <button class="${cls}" type="button" data-option="${o.label}" ${(!isMock && chosen !== null) ? 'disabled' : ''} aria-pressed="${isChosen}">
          <span class="option__key" aria-hidden="true">${o.label}</span>
          ${content}
          ${mark}
        </button>
      `;
    }).join('');

    const figureHtml = item.image
      ? `<figure class="question-figure"><img src="${IMAGE_BASE}${escapeHtml(item.image)}" alt="Illustration for this question"${sizeAttrs(item.imageWidth, item.imageHeight)} decoding="async"></figure>`
      : '';

    let feedbackHtml = '';
    if (isMock) {
      feedbackHtml = '<p class="feedback-note">Answers are hidden until you submit.</p>';
    } else if (chosen !== null) {
      feedbackHtml = feedbackFor(item, chosen).html;
    }

    const tilesHtml = q.questions.map(function (qq, i) {
      const a = q.answers[i];
      const isCurrent = i === index;
      const marked = !!bookmarks[qq.id];
      let cls = 'tile';
      if (isMock) {
        if (a !== null) cls += ' tile--answered';
      } else if (a !== null) {
        cls += a === qq.answer ? ' tile--ok' : ' tile--bad';
      }
      if (isCurrent) cls += ' tile--now';
      if (marked) cls += ' tile--flagged';
      const canGo = isMock || i <= (q.maxVisited || 0) || a !== null;
      const disabled = !isCurrent && !canGo;
      let label = 'Question ' + (i + 1);
      if (isMock) {
        label += a !== null ? ', answered' : ', unanswered';
      } else if (a !== null) {
        label += a === qq.answer ? ', correct' : ', incorrect';
      } else {
        label += ', unanswered';
      }
      if (marked) label += ', flagged';
      if (isCurrent) label += ', current';
      return `<button class="${cls}" type="button" data-goto="${i}" ${disabled ? 'disabled' : ''} ${isCurrent ? 'aria-current="true"' : ''} aria-label="${label}">${i + 1}</button>`;
    }).join('');

    const isLast = index === total - 1;
    let nextLabel;
    if (isLast) nextLabel = isMock ? 'Submit Test' : 'See Results';
    else nextLabel = chosen === null ? 'Skip Question' : 'Next Question';

    $app.innerHTML = `
      <section class="quiz container" aria-label="Practice question">
        <div class="quiz__top">
          <a class="link-btn" href="#/">All Papers</a>
          <div class="quiz__meta">
            <p class="quiz__label">${escapeHtml(q.label)}${isMock ? ' <span class="mode-chip">Mock Test</span>' : ''}</p>
            <p class="quiz__count">Question ${index + 1} of ${total}${isMock ? ' <span class="timer-chip" data-timer-chip role="timer"><span class="timer-chip__label">Time left</span> <span data-timer></span></span>' : ''}</p>
          </div>
          <div class="road" role="progressbar" aria-label="Test progress" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${index + 1}" aria-valuetext="Question ${index + 1} of ${total}, ${answeredCount} answered" style="--p:${progress.toFixed(4)}">
            <div class="road__done"></div>
            <div class="road__car-track">
              <div class="road__car">${CAR_SVG}</div>
            </div>
          </div>
        </div>

        <div class="quiz-layout">
          <article class="question-card" data-question-id="${escapeHtml(item.id)}">
            <div class="question-card__bar">
              <button class="question-report" id="report-question" type="button">Report Question</button>
              ${bookmarkButtonHtml(isMock, isBookmarked)}
            </div>
            <h1 class="question-text" id="question-heading" tabindex="-1">${escapeHtml(item.question)}</h1>
            ${figureHtml}
            <div class="options ${hasImageOptions ? 'options--images' : ''}">${optionsHtml}</div>
            <div class="feedback-slot ${isMock ? 'feedback-slot--mock' : ''}">${feedbackHtml}</div>
            <div class="quiz-actions">
              <button class="btn btn--ghost" id="prev" type="button" ${index === 0 ? 'disabled' : ''}>Back</button>
              <button class="btn btn--primary" id="next" type="button">${nextLabel}</button>
            </div>
          </article>

          <aside class="score-panel" aria-label="Current score">
            <div class="score-panel__head">
              <p class="score-panel__title">${scoreTitle}</p>
              <p class="score-panel__big">${scoreBig}<span> / ${total}</span></p>
              <p class="score-panel__sub">${scoreSub}</p>
              <button class="palette-toggle" id="palette-toggle" type="button" aria-expanded="${state.paletteOpen}" aria-controls="palette">${state.paletteOpen ? 'Hide Question Map' : 'Question Map'}</button>
            </div>
            <div class="mini-strip ${state.paletteOpen ? 'is-open' : ''}" id="palette" role="group" aria-label="Jump to question">${tilesHtml}</div>
            ${isMock ? '<button class="btn btn--ghost submit-early" id="submit-early" type="button">Submit Test</button>' : ''}
            <div class="hint-box">
              <p class="hint-box__title">Keyboard Shortcuts</p>
              <p><kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> pick an answer</p>
              <p><kbd>Enter</kbd> next question</p>
              <button class="link-btn shortcut-link" id="shortcuts-open" type="button">All Shortcuts (?)</button>
            </div>
          </aside>
        </div>
      </section>
      ${isMock ? submitDialogHtml() : ''}
    `;

    $app.querySelectorAll('[data-option]').forEach(function (btn) {
      btn.addEventListener('click', function () { handleAnswer(btn.dataset.option); });
    });

    $app.querySelectorAll('[data-goto]').forEach(function (btn) {
      btn.addEventListener('click', function () { handleGoto(parseInt(btn.dataset.goto, 10)); });
    });

    $app.querySelector('#prev').addEventListener('click', handlePrev);
    $app.querySelector('#next').addEventListener('click', handleNext);
    $app.querySelector('#bookmark').addEventListener('click', handleBookmarkToggle);
    $app.querySelector('#shortcuts-open').addEventListener('click', openShortcutsDialog);
    const reportBtn = $app.querySelector('#report-question');
    if (reportBtn) reportBtn.addEventListener('click', openReportDialog);

    const paletteToggle = $app.querySelector('#palette-toggle');
    if (paletteToggle) {
      paletteToggle.addEventListener('click', function () {
        state.paletteOpen = !state.paletteOpen;
        const palette = $app.querySelector('#palette');
        if (palette) palette.classList.toggle('is-open', state.paletteOpen);
        paletteToggle.setAttribute('aria-expanded', state.paletteOpen ? 'true' : 'false');
        paletteToggle.textContent = state.paletteOpen ? 'Hide Question Map' : 'Question Map';
      });
    }

    const submitEarly = $app.querySelector('#submit-early');
    if (submitEarly) submitEarly.addEventListener('click', openSubmitDialog);

    const submitCancel = $app.querySelector('#submit-cancel');
    if (submitCancel) submitCancel.addEventListener('click', function () {
      const dlg = $app.querySelector('#submit-dialog');
      if (dlg) closeDialog(dlg);
    });
    const submitConfirm = $app.querySelector('#submit-confirm');
    if (submitConfirm) submitConfirm.addEventListener('click', function () {
      const dlg = $app.querySelector('#submit-dialog');
      if (dlg) closeDialog(dlg, finishQuiz);
      else finishQuiz();
    });

    const submitDlg = $app.querySelector('#submit-dialog');
    if (submitDlg) bindDialog(submitDlg);

    const quizMotion = state.quizMotion;
    state.quizMotion = null;
    const answerPulse = state.quizAnswerPulse;
    state.quizAnswerPulse = null;
    const card = $app.querySelector('.question-card');

    if (quizMotion && card) {
      const offset = quizMotion === 'prev' ? -14 : 14;
      animateEl(card, [
        { opacity: 0, transform: 'translateX(' + offset + 'px)' },
        { opacity: 1, transform: 'translateX(0)' },
      ], { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }

    if (answerPulse) {
      const chosenBtn = $app.querySelector('[data-option="' + answerPulse + '"]');
      if (chosenBtn) {
        animateEl(chosenBtn, [
          { transform: 'scale(1)' },
          { transform: 'scale(1.012)', offset: 0.45 },
          { transform: 'scale(1)' },
        ], { duration: 210, easing: 'ease-out' });
      }
      if (!isMock) {
        const mark = $app.querySelector('.option__mark');
        if (mark) {
          animateEl(mark, [
            { opacity: 0, transform: 'scale(0.4)' },
            { opacity: 1, transform: 'scale(1.15)', offset: 0.65 },
            { opacity: 1, transform: 'scale(1)' },
          ], { duration: 230, easing: 'ease-out' });
        }
        const feedback = $app.querySelector('.feedback');
        if (feedback) {
          animateEl(feedback, [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ], { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
        }
      }
    }

    if (opts.scroll) scrollTop();
    if (opts.focusHeading) {
      const heading = $app.querySelector('#question-heading');
      if (heading) heading.focus({ preventScroll: true });
    }

    startMockTimer(q);
    prefetchNextQuestionMedia();
  }

  /* ------------------------------------------------------------------ *
   * Results view
   * ------------------------------------------------------------------ */

  function optionFor(item, label) {
    return item.options.find(function (o) { return o.label === label; });
  }

  function reviewAnswerRow(item, label, kind, tagText) {
    const opt = optionFor(item, label);
    const text = opt && opt.text ? `<span>${escapeHtml(opt.text)}</span>` : '';
    const img = opt && opt.image
      ? `<img class="review-answer__img" src="${IMAGE_BASE}${escapeHtml(opt.image)}" alt="Option ${label}"${sizeAttrs(opt.imageWidth, opt.imageHeight)} loading="lazy" decoding="async">`
      : '';
    return `
      <div class="review-answer review-answer--${kind}">
        <span class="review-answer__tag">${tagText}</span>
        <span class="review-answer__letter">${label}</span>
        ${text}
        ${img}
      </div>
    `;
  }

  function animateScoreCount() {
    const plate = $app.querySelector('.score-plate');
    const num = $app.querySelector('.score-plate__num');
    const r = state.result;
    if (!plate || !num || !r) return;
    if (!motionAllowed()) return;
    animateEl(plate, [
      { opacity: 0.7, transform: 'scale(0.94)' },
      { opacity: 1, transform: 'scale(1)' },
    ], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    if (!Number.isFinite(r.correct) || r.correct <= 0) return;
    num.classList.add('is-counting');
    num.dataset.countCurrent = '0';
    const start = performance.now();
    const duration = 360;
    function frame(now) {
      if (!num.isConnected) return;
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      num.dataset.countCurrent = String(Math.round(r.correct * eased));
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        delete num.dataset.countCurrent;
        num.classList.remove('is-counting');
      }
    }
    requestAnimationFrame(frame);
  }

  function expandReviewDetails(details, animate) {
    if (!details || details.open) return;
    if (details.dataset.reviewAnimating === 'true') return;
    if (!animate || !motionAllowed()) {
      details.open = true;
      return;
    }
    details.open = true;
    const body = details.querySelector('.review-item__body');
    if (!body) return;
    const cs = getComputedStyle(body);
    const full = body.getBoundingClientRect().height;
    const pt = cs.paddingTop;
    const pb = cs.paddingBottom;
    details.dataset.reviewAnimating = 'true';
    body.style.overflow = 'hidden';
    const anim = animateEl(body, [
      { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 },
      { height: full + 'px', paddingTop: pt, paddingBottom: pb, opacity: 1 },
    ], { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    const finish = function () {
      body.style.overflow = '';
      delete details.dataset.reviewAnimating;
    };
    if (!anim) {
      finish();
      return;
    }
    anim.onfinish = finish;
    anim.oncancel = finish;
  }

  function collapseReviewDetails(details) {
    if (!details || !details.open) return;
    if (details.dataset.reviewAnimating === 'true') return;
    const body = details.querySelector('.review-item__body');
    if (!body || !motionAllowed()) {
      details.open = false;
      return;
    }
    const cs = getComputedStyle(body);
    const full = body.getBoundingClientRect().height;
    const pt = cs.paddingTop;
    const pb = cs.paddingBottom;
    details.dataset.reviewAnimating = 'true';
    body.style.overflow = 'hidden';
    const anim = animateEl(body, [
      { height: full + 'px', paddingTop: pt, paddingBottom: pb, opacity: 1 },
      { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 },
    ], { duration: 170, easing: 'cubic-bezier(0.4, 0, 1, 1)' });
    const finish = function () {
      body.style.overflow = '';
      details.open = false;
      delete details.dataset.reviewAnimating;
    };
    if (!anim) {
      finish();
      return;
    }
    anim.onfinish = finish;
    anim.oncancel = finish;
  }

  function wireReviewItem(details) {
    const summary = details.querySelector('summary');
    if (!summary) return;
    summary.addEventListener('click', function (e) {
      if (!motionAllowed()) return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      if (details.dataset.reviewAnimating === 'true') return;
      if (details.open) collapseReviewDetails(details);
      else expandReviewDetails(details, true);
    });
  }

  function renderResult(opts) {
    opts = opts || {};
    if (topicObserver) {
      topicObserver.disconnect();
      topicObserver = null;
    }
    clearMockTimer();
    const r = state.result;
    if (!r) return renderHome({});
    state.view = 'result';
    const quiz = r.quiz;
    const isMock = quiz.mode === 'mock';

    setTitle(quiz.label + ' — Results — Jalan');

    let title;
    let sub;
    if (r.correct === r.total) {
      title = 'A Perfect Run.';
      sub = 'You got all ' + r.total + ' questions right on ' + quiz.label + '.';
    } else if (r.passed) {
      title = 'You Passed This Paper.';
      sub = 'You answered ' + r.correct + ' of ' + r.total + ' correctly. The pass mark is 90%, so ' + r.threshold + ' of ' + r.total + ' is a pass.';
    } else {
      title = 'Not Quite This Time.';
      sub = 'You answered ' + r.correct + ' of ' + r.total + '. A pass is ' + r.threshold + ' of ' + r.total + ' (90%). Review the misses below and give it another go.';
    }

    const bookmarks = getBookmarks();
    const entries = quiz.questions.map(function (item, i) {
      const chosen = quiz.answers[i];
      const correct = chosen === item.answer;
      return {
        q: item,
        chosen: chosen,
        correct: correct,
        flagged: !!bookmarks[item.id],
        index: i,
      };
    });

    const counts = {
      all: entries.length,
      incorrect: entries.filter(function (e) { return e.chosen !== null && !e.correct; }).length,
      unanswered: entries.filter(function (e) { return e.chosen === null; }).length,
      flagged: entries.filter(function (e) { return e.flagged; }).length,
    };

    const defaultFilter = counts.incorrect > 0 ? 'incorrect' : counts.unanswered > 0 ? 'unanswered' : 'all';
    let filter = state.resultFilter || defaultFilter;
    if (!Object.prototype.hasOwnProperty.call(counts, filter)) filter = defaultFilter;
    state.resultFilter = filter;

    const filtered = entries.filter(function (e) {
      if (filter === 'all') return true;
      if (filter === 'incorrect') return e.chosen !== null && !e.correct;
      if (filter === 'unanswered') return e.chosen === null;
      if (filter === 'flagged') return e.flagged;
      return true;
    });

    const missedLabel = r.wrong.length === 1
      ? 'Practise the Missed Question'
      : 'Practise the ' + r.wrong.length + ' Missed Questions';

    let reviewHint = '';
    if (counts.incorrect > 0 && counts.unanswered > 0) {
      if (filter === 'incorrect') reviewHint = 'Blank answers are listed under Unanswered. Practise Missed Questions covers both.';
      else if (filter === 'unanswered') reviewHint = 'Wrong answers are listed under Incorrect. Practise Missed Questions covers both.';
    }

    let retryLabel = 'Try This Paper Again';
    if (quiz.kind === 'mixed') retryLabel = 'Try Another Mixed Set';
    else if (quiz.kind === 'retry') retryLabel = 'Try These Again';
    else if (quiz.kind === 'single') retryLabel = 'Try This Question Again';
    else if (quiz.kind === 'topic') retryLabel = 'Practise This Topic Again';
    else if (quiz.kind === 'set') retryLabel = quiz.setId === 'unseen' ? 'Find More Unseen Questions' : 'Practise Signs & Diagrams Again';
    else if (quiz.kind === 'mistakes') retryLabel = 'Practise Mistakes Again';
    else if (quiz.kind === 'bookmarks') retryLabel = 'Practise Bookmarks Again';

    const attempts = quiz.kind === 'paper' && quiz.paperKey && Array.isArray(getAttempts()[quiz.paperKey])
      ? getAttempts()[quiz.paperKey]
      : [];
    const lastAttempt = attempts.length ? attempts[attempts.length - 1] : null;
    const attemptNote = attempts.length
      ? 'Attempt ' + attempts.length + ' for ' + quiz.label + (lastAttempt && lastAttempt.at ? ' on ' + formatShortDate(lastAttempt.at) : '') + '.'
      : '';

    const paletteHtml = entries.map(function (e) {
      let cls = 'tile';
      if (e.correct) cls += ' tile--ok';
      else if (e.chosen === null) cls += ' tile--unanswered';
      else cls += ' tile--bad';
      if (e.flagged) cls += ' tile--flagged';
      let label = 'Question ' + (e.index + 1) + ': ';
      if (e.chosen === null) label += 'unanswered';
      else label += e.correct ? 'correct' : 'incorrect';
      if (e.flagged) label += ', flagged';
      return `<button class="${cls}" type="button" data-review-index="${e.index}" aria-label="${label}">${e.index + 1}</button>`;
    }).join('');

    const pageSize = 12;
    let visibleCount = Number.isFinite(state.resultVisibleCount) ? Math.max(pageSize, state.resultVisibleCount) : pageSize;
    if (visibleCount > filtered.length && filtered.length > 0) visibleCount = filtered.length;
    state.resultVisibleCount = visibleCount;
    const visible = filtered.slice(0, visibleCount);
    const remaining = filtered.length - visible.length;

    const reviewHtml = visible.map(function (entry) {
      const item = entry.q;
      const yourRow = entry.chosen
        ? reviewAnswerRow(item, entry.chosen, entry.correct ? 'right' : 'yours', 'Your Answer')
        : '<div class="review-answer review-answer--yours"><span class="review-answer__tag">Your Answer</span><span>Left Blank</span></div>';
      const correctRow = entry.correct ? '' : reviewAnswerRow(item, item.answer, 'right', 'Correct Answer');
      return `
        <details class="review-item" data-index="${entry.index}">
          <summary>
            <span class="review-item__context">${escapeHtml(questionContext(item))}</span>
            <span class="review-item__question">${escapeHtml(item.question)}</span>
          </summary>
          <div class="review-item__body">
            ${yourRow}
            ${correctRow}
            <a class="review-practice" href="#/question/${encodeURIComponent(item.id)}">Practise This Question</a>
          </div>
        </details>
      `;
    }).join('');

    const emptyMessage = filter === 'incorrect'
      ? 'No incorrect answers.'
      : filter === 'unanswered'
        ? 'No unanswered questions.'
        : filter === 'flagged'
          ? 'No flagged questions.'
          : 'No questions to show.';

    const filterButtons = [
      { id: 'all', label: 'All' },
      { id: 'incorrect', label: 'Incorrect' },
      { id: 'unanswered', label: 'Unanswered' },
      { id: 'flagged', label: 'Flagged' },
    ].map(function (f) {
      return `<button class="filter-btn ${filter === f.id ? 'is-active' : ''}" type="button" data-filter="${f.id}" aria-pressed="${filter === f.id}">${f.label} <span class="filter-btn__count">${counts[f.id]}</span></button>`;
    }).join('');

    $app.innerHTML = `
      <section class="results container" aria-labelledby="result-heading">
        <div class="results__head">
          <div>
            <p class="results__label">${escapeHtml(quiz.label)}${isMock ? ' <span class="mode-chip">Mock Test</span>' : ''}</p>
            <h1 class="results__verdict" id="result-heading" tabindex="-1">${title}</h1>
            <p class="results__sub">${escapeHtml(sub)}</p>
            ${attemptNote ? `<p class="results__attempt">${escapeHtml(attemptNote)}</p>` : ''}
          </div>
          <div class="score-plate ${r.passed ? 'score-plate--pass' : 'score-plate--try'}" role="img" aria-label="${r.correct} out of ${r.total} correct">
            <span class="score-plate__num" aria-hidden="true">${r.correct}</span>
            <span class="score-plate__den" aria-hidden="true">/ ${r.total}</span>
          </div>
        </div>

        <div class="results__actions">
          <button class="btn btn--primary" id="retry" type="button">${retryLabel}</button>
          ${r.wrong.length ? `<button class="btn btn--amber" id="retry-missed" type="button">${missedLabel}</button>` : ''}
          <a class="btn btn--ghost" href="#/">Choose Another Paper</a>
        </div>

        <section class="review" aria-labelledby="review-title">
          <div class="review__head">
            <h2 class="review__title" id="review-title">Review Questions</h2>
            <button class="link-btn review__expand" id="expand-all" type="button">Expand All</button>
          </div>
          <div class="result-palette" role="group" aria-label="Question results">${paletteHtml}</div>
          <div class="review-filters" role="group" aria-label="Filter questions">${filterButtons}</div>
          ${reviewHint ? `<p class="review-hint">${reviewHint}</p>` : ''}
          ${filtered.length
            ? `<div class="review-list">${reviewHtml}</div>${remaining > 0
              ? `<div class="review-more"><button class="btn btn--ghost" id="show-more" type="button">Show ${Math.min(pageSize, remaining)} More Questions</button><span class="review-more__count">${visible.length} of ${filtered.length} shown</span></div>`
              : ''}`
            : `<p class="review__empty">${emptyMessage}</p>`}
        </section>
      </section>
    `;

    const staggerFrom = state.resultStaggerFrom;
    state.resultStaggerFrom = null;
    $app.querySelectorAll('.review-item').forEach(wireReviewItem);
    if (!opts.preserveScroll) animateScoreCount();
    if (staggerFrom != null && motionAllowed()) {
      const newItems = Array.from($app.querySelectorAll('.review-list .review-item')).slice(staggerFrom);
      newItems.forEach(function (item, i) {
        animateEl(item, [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], {
          duration: 220,
          delay: Math.min(i, 7) * 24,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        });
      });
    }

    const retryBtn = $app.querySelector('#retry');
    retryBtn.addEventListener('click', function () {
      if (quiz.kind === 'mixed') {
        navigate('#/mixed/' + (quiz.mixScope || 'all') + '/' + (quiz.mixLength || '20'));
      } else if (quiz.kind === 'retry') {
        const again = buildQuiz({
          kind: 'retry',
          testType: quiz.testType,
          label: quiz.label,
          questions: quiz.questions,
        });
        state.quiz = again;
        saveSession();
        navigate('#/review/1');
      } else if (quiz.kind === 'single') {
        const again = buildQuiz({
          kind: 'single',
          testType: quiz.testType,
          label: quiz.label,
          questions: quiz.questions,
        });
        state.quiz = again;
        saveSession();
        navigate(routeForQuiz(again));
      } else if (quiz.kind === 'topic' && quiz.topicSlug) {
        navigate('#/topic/' + quiz.topicSlug + '/1');
      } else if (quiz.kind === 'set' && quiz.setId) {
        navigate('#/set/' + quiz.setId + '/1');
      } else if (quiz.kind === 'mistakes') {
        navigate('#/mistakes/1');
      } else if (quiz.kind === 'bookmarks') {
        navigate('#/bookmarks/1');
      } else if (quiz.kind === 'paper' && quiz.paperKey) {
        navigate((quiz.mode === 'mock' ? '#/mock/' : '#/paper/') + quiz.paperKey);
      } else {
        navigate('#/');
      }
    });

    const missedBtn = $app.querySelector('#retry-missed');
    if (missedBtn) {
      missedBtn.addEventListener('click', function () {
        const baseLabel = quiz.label.replace(/ \(Missed Questions\)$/, '');
        const missedQuiz = buildQuiz({
          kind: 'retry',
          testType: quiz.testType,
          label: baseLabel + ' (Missed Questions)',
          questions: r.wrong.map(function (entry) { return entry.q; }),
        });
        state.quiz = missedQuiz;
        saveSession();
        navigate('#/review/1');
      });
    }

    $app.querySelectorAll('[data-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.resultFilter = btn.dataset.filter;
        state.resultVisibleCount = 12;
        state.resultOpenIndex = null;
        state.openAllReview = false;
        renderResult({ preserveScroll: true, focusFilter: state.resultFilter });
      });
    });

    $app.querySelectorAll('[data-review-index]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const idx = parseInt(btn.dataset.reviewIndex, 10);
        state.resultFilter = 'all';
        state.resultVisibleCount = Math.max(12, idx + 1);
        state.resultOpenIndex = idx;
        state.openAllReview = false;
        renderResult({ preserveScroll: true });
      });
    });

    const showMore = $app.querySelector('#show-more');
    if (showMore) {
      showMore.addEventListener('click', function () {
        state.resultVisibleCount = Math.min(filtered.length, visibleCount + pageSize);
        state.resultFocusIndex = visibleCount;
        state.resultStaggerFrom = visibleCount;
        renderResult({ preserveScroll: true });
      });
    }

    const expandAll = $app.querySelector('#expand-all');
    if (expandAll) {
      expandAll.addEventListener('click', function () {
        const items = Array.from($app.querySelectorAll('.review-item'));
        if (!items.length) return;
        const anyClosed = items.some(function (d) { return !d.open; });
        if (anyClosed) {
          if (remaining > 0) {
            state.resultVisibleCount = filtered.length;
            state.openAllReview = true;
            renderResult({ preserveScroll: true, focusExpand: true });
            return;
          }
          items.forEach(function (d) { d.open = true; });
          expandAll.textContent = 'Collapse All';
        } else {
          items.forEach(function (d) { d.open = false; });
          expandAll.textContent = 'Expand All';
        }
      });
    }

    if (state.openAllReview) {
      state.openAllReview = false;
      $app.querySelectorAll('.review-item').forEach(function (d) { d.open = true; });
      const expandBtn = $app.querySelector('#expand-all');
      if (expandBtn) expandBtn.textContent = 'Collapse All';
    }

    if (opts.focusExpand) {
      const expandBtn = $app.querySelector('#expand-all');
      if (expandBtn) expandBtn.focus({ preventScroll: true });
    }

    if (state.resultFocusIndex != null) {
      const fi = state.resultFocusIndex;
      state.resultFocusIndex = null;
      const target = $app.querySelector('.review-item[data-index="' + fi + '"] summary');
      if (target) target.focus({ preventScroll: true });
    }

    if (opts.focusFilter) {
      const btn = $app.querySelector('[data-filter="' + opts.focusFilter + '"]');
      if (btn) btn.focus({ preventScroll: true });
    }

    if (state.resultOpenIndex != null) {
      const idx = state.resultOpenIndex;
      state.resultOpenIndex = null;
      const summary = $app.querySelector('.review-item[data-index="' + idx + '"] summary');
      if (summary) {
        const details = summary.parentElement;
        expandReviewDetails(details, true);
        summary.focus({ preventScroll: true });
        details.scrollIntoView({ block: 'center' });
        if (motionAllowed()) {
          animateEl(summary, [
            { backgroundColor: 'var(--amber-soft)' },
            { backgroundColor: 'transparent' },
          ], { duration: 700, easing: 'ease-out' });
        }
      }
    }

    if (!opts.preserveScroll) {
      scrollTop();
      const heading = $app.querySelector('#result-heading');
      if (heading) heading.focus({ preventScroll: true });
    }
  }

  /* ------------------------------------------------------------------ *
   * Your Data dialog
   * ------------------------------------------------------------------ */

  const PROGRESS_STORAGE_KEYS = [
    STORAGE_STATS,
    STORAGE_MISTAKES,
    STORAGE_BOOKMARKS,
    STORAGE_ATTEMPTS,
    STORAGE_BEST,
    STORAGE_SESSIONS,
    STORAGE_SESSION,
    STORAGE_RESULT,
  ];
  const EXPORTABLE_STORAGE_KEYS = [STORAGE_THEME, STORAGE_TAB].concat(PROGRESS_STORAGE_KEYS);

  let clearAllArmed = false;
  let clearAllTimer = 0;

  function rawGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (err) {
      return null;
    }
  }

  function rawSet(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (err) {
      /* ignore */
    }
  }

  function setDialogStatus(el, message, isError) {
    if (!el) return;
    el.textContent = message || '';
    el.classList.toggle('is-error', !!isError);
  }

  function dataStatsHtml() {
    const summary = practiceSummary();
    const sessionStore = getSessionStore();
    const sessionCount = Object.keys(sessionStore).filter(function (key) {
      return validSession(sessionStore[key]);
    }).length;
    const attemptMap = getAttempts();
    const attemptCount = Object.keys(attemptMap).reduce(function (sum, key) {
      const arr = attemptMap[key];
      return sum + (Array.isArray(arr) ? arr.length : 0);
    }, 0);
    const rows = [
      ['Questions tried', formatNumber(summary.unique) + ' of ' + formatNumber(META.counts && META.counts.unique ? META.counts.unique : knownIds.size)],
      ['Accuracy', summary.accuracy === null ? 'Not started' : summary.accuracy + '%'],
      ['Paper attempts', formatNumber(attemptCount)],
      ['Mistakes to review', formatNumber(mistakeIds().length)],
      ['Bookmarks', formatNumber(bookmarkIds().length)],
      ['Saved sessions', formatNumber(sessionCount)],
    ];
    return rows.map(function (row) {
      return `<div class="data-stat"><dt>${row[0]}</dt><dd>${row[1]}</dd></div>`;
    }).join('');
  }

  function resetClearAllButton() {
    clearAllArmed = false;
    window.clearTimeout(clearAllTimer);
    const btn = document.getElementById('data-clear-all');
    if (btn) {
      btn.classList.remove('is-armed');
      btn.textContent = 'Clear All Progress';
    }
  }

  function openDataDialog() {
    const dlg = document.getElementById('data-dialog');
    if (!dlg) return;
    const stats = document.getElementById('data-stats');
    if (stats) stats.innerHTML = dataStatsHtml();
    setDialogStatus(document.getElementById('data-status'), '', false);
    resetClearAllButton();
    openDialog(dlg);
  }

  function collectExportPayload() {
    const data = {};
    EXPORTABLE_STORAGE_KEYS.forEach(function (key) {
      const value = rawGet(key);
      if (value !== null) data[key] = value;
    });
    return { app: 'Jalan', version: 1, exportedAt: new Date().toISOString(), data: data };
  }

  function exportProgress() {
    const status = document.getElementById('data-status');
    try {
      const payload = collectExportPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const stamp = now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' +
        String(now.getDate()).padStart(2, '0');
      const link = document.createElement('a');
      link.href = url;
      link.download = 'jalan-progress-' + stamp + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      setDialogStatus(status, 'Progress exported.', false);
    } catch (err) {
      setDialogStatus(status, 'Could not export progress in this browser.', true);
    }
  }

  function resetTransientState() {
    state.quiz = null;
    state.result = null;
    state.resultFilter = null;
    state.resultOpenIndex = null;
    state.resultVisibleCount = 12;
    state.resultFocusIndex = null;
    state.openAllReview = false;
    state.confirmDiscard = false;
    state.discardSessionKey = null;
    state.paletteOpen = false;
    state.reportItem = null;
    state.quizMotion = null;
    state.quizAnswerPulse = null;
    state.resultStaggerFrom = null;
    state.homeTab = readHomeTab();
    state.mixAll = false;
    state.mixLength = '20';
  }

  function goHomeClean() {
    if (['', '#/', '#papers', '#/papers/btt', '#/papers/ftt'].indexOf(location.hash) !== -1) {
      handleRoute();
    } else {
      navigate('#/');
    }
  }

  function importProgressPayload(parsed) {
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object' || Array.isArray(parsed.data)) {
      throw new Error('That file is not a Jalan progress export.');
    }
    const allowed = EXPORTABLE_STORAGE_KEYS;
    const keys = Object.keys(parsed.data).filter(function (key) {
      return allowed.indexOf(key) !== -1 && typeof parsed.data[key] === 'string';
    });
    if (!keys.length) throw new Error('No Jalan progress was found in that file.');
    keys.forEach(function (key) {
      if (key === STORAGE_THEME || key === STORAGE_TAB) return;
      try {
        JSON.parse(parsed.data[key]);
      } catch (err) {
        throw new Error('That progress file contains invalid data.');
      }
    });
    PROGRESS_STORAGE_KEYS.forEach(removeStore);
    keys.forEach(function (key) { rawSet(key, parsed.data[key]); });
    applyTheme(readThemePref(), false);
    resetTransientState();
  }

  async function handleImportFile(file) {
    const status = document.getElementById('data-status');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      importProgressPayload(parsed);
      const dlg = document.getElementById('data-dialog');
      if (dlg && dlg.open) closeDialog(dlg);
      announce('Progress imported.');
      goHomeClean();
    } catch (err) {
      const message = err && err.message ? err.message : 'Could not import that file.';
      setDialogStatus(status, message, true);
    }
  }

  function refreshOpenView() {
    if (state.view === 'quiz' && state.quiz) {
      renderQuiz();
    } else if (state.view === 'result' && state.result) {
      renderResult({ preserveScroll: true });
    } else {
      renderHome({});
    }
  }

  function clearSavedRecords() {
    removeStore(STORAGE_MISTAKES);
    removeStore(STORAGE_BOOKMARKS);
    const stats = document.getElementById('data-stats');
    if (stats) stats.innerHTML = dataStatsHtml();
    setDialogStatus(document.getElementById('data-status'), 'Mistakes and bookmarks cleared.', false);
    announce('Mistakes and bookmarks cleared.');
    refreshOpenView();
  }

  function handleClearAllClick() {
    const btn = document.getElementById('data-clear-all');
    const status = document.getElementById('data-status');
    if (!clearAllArmed) {
      clearAllArmed = true;
      if (btn) {
        btn.classList.add('is-armed');
        btn.textContent = 'Click Again to Clear Everything';
      }
      setDialogStatus(status, 'This removes all progress, mistakes, bookmarks, attempts and saved sessions. Click again to confirm.', false);
      clearAllTimer = window.setTimeout(resetClearAllButton, 6000);
      return;
    }
    resetClearAllButton();
    PROGRESS_STORAGE_KEYS.forEach(removeStore);
    resetTransientState();
    const dlg = document.getElementById('data-dialog');
    if (dlg && dlg.open) closeDialog(dlg);
    announce('All saved progress cleared.');
    goHomeClean();
  }

  /* ------------------------------------------------------------------ *
   * Report a question
   * ------------------------------------------------------------------ */

  function githubIssueBase() {
    const match = location.hostname.match(/^([a-z0-9-]+)\.github\.io$/i);
    if (!match) return null;
    const repo = location.pathname.split('/').filter(Boolean)[0];
    if (!repo) return null;
    return 'https://github.com/' + match[1] + '/' + repo + '/issues/new';
  }

  function buildReportText(item, note) {
    const lines = [
      'Question ID: ' + item.id,
      'Location: ' + questionContext(item),
      'Question: ' + item.question,
      'Page: ' + location.href,
    ];
    const trimmed = (note || '').trim();
    if (trimmed) lines.push('', 'What is wrong:', trimmed);
    return lines.join('\n');
  }

  function updateReportGithubLink() {
    const gh = document.getElementById('report-github');
    const item = state.reportItem;
    if (!gh || !item) return;
    const base = githubIssueBase();
    if (!base) {
      gh.hidden = true;
      return;
    }
    gh.hidden = false;
    const note = document.getElementById('report-note');
    const title = 'Question issue: ' + item.id;
    const body = buildReportText(item, note ? note.value : '');
    gh.href = base + '?title=' + encodeURIComponent(title) + '&body=' + encodeURIComponent(body);
  }

  function openReportDialog() {
    const q = state.quiz;
    if (!q) return;
    const item = q.questions[q.index];
    const dlg = document.getElementById('report-dialog');
    if (!dlg) return;
    state.reportItem = item;
    const ctx = document.getElementById('report-context');
    if (ctx) {
      ctx.innerHTML = `<p class="report-context__meta">${escapeHtml(questionContext(item))} (${escapeHtml(item.id)})</p><p class="report-context__q">${escapeHtml(item.question)}</p>`;
    }
    const note = document.getElementById('report-note');
    if (note) note.value = '';
    setDialogStatus(document.getElementById('report-status'), '', false);
    const gh = document.getElementById('report-github');
    if (gh && !githubIssueBase()) gh.hidden = true;
    updateReportGithubLink();
    openDialog(dlg);
    if (note) window.setTimeout(function () { note.focus(); }, 0);
  }

  async function copyReportDetails() {
    const item = state.reportItem;
    const status = document.getElementById('report-status');
    if (!item) return;
    const note = document.getElementById('report-note');
    const text = buildReportText(item, note ? note.value : '');
    let copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (err) {
        copied = false;
      }
    }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { copied = document.execCommand('copy'); } catch (err) { copied = false; }
      ta.remove();
    }
    setDialogStatus(status, copied ? 'Details copied to clipboard.' : 'Could not copy automatically. Select the details above and copy them.', !copied);
  }

  /* ------------------------------------------------------------------ *
   * Global events
   * ------------------------------------------------------------------ */

  if ($brand) {
    $brand.addEventListener('click', function () {
      if (state.view === 'home') scrollTop();
    });
  }

  if ($skip) {
    $skip.addEventListener('click', function (e) {
      e.preventDefault();
      $app.focus();
    });
  }

  const themeMenu = document.querySelector('.theme-menu');

  document.querySelectorAll('[data-theme-option]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      applyTheme(btn.dataset.themeOption, true);
      if (themeMenu) {
        themeMenu.open = false;
        const trigger = themeMenu.querySelector('summary');
        if (trigger) trigger.focus({ preventScroll: true });
      }
    });
  });

  if (themeMenu) {
    document.addEventListener('click', function (e) {
      if (themeMenu.open && !themeMenu.contains(e.target)) themeMenu.open = false;
    });
    themeMenu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && themeMenu.open) {
        themeMenu.open = false;
        const trigger = themeMenu.querySelector('summary');
        if (trigger) trigger.focus({ preventScroll: true });
      }
    });
  }

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = function () {
      if (readThemePref() === 'system') applyTheme('system', false);
    };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onSystemChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onSystemChange);
  }

  const dataOpen = document.getElementById('data-open');
  if (dataOpen) dataOpen.addEventListener('click', openDataDialog);

  const dataDialog = document.getElementById('data-dialog');
  if (dataDialog) {
    dataDialog.addEventListener('close', function () {
      resetClearAllButton();
      setDialogStatus(document.getElementById('data-status'), '', false);
    });
  }

  const dataExport = document.getElementById('data-export');
  if (dataExport) dataExport.addEventListener('click', exportProgress);

  const dataImportBtn = document.getElementById('data-import-btn');
  const dataImportInput = document.getElementById('data-import');
  if (dataImportBtn && dataImportInput) {
    dataImportBtn.addEventListener('click', function () { dataImportInput.click(); });
    dataImportInput.addEventListener('change', function () {
      const file = dataImportInput.files && dataImportInput.files[0];
      if (file) {
        handleImportFile(file).finally(function () { dataImportInput.value = ''; });
      }
    });
  }

  const dataClearRecords = document.getElementById('data-clear-records');
  if (dataClearRecords) dataClearRecords.addEventListener('click', clearSavedRecords);

  const dataClearAll = document.getElementById('data-clear-all');
  if (dataClearAll) dataClearAll.addEventListener('click', handleClearAllClick);

  const reportNote = document.getElementById('report-note');
  if (reportNote) reportNote.addEventListener('input', updateReportGithubLink);

  const reportCopy = document.getElementById('report-copy');
  if (reportCopy) reportCopy.addEventListener('click', copyReportDetails);

  const reportGithub = document.getElementById('report-github');
  if (reportGithub) reportGithub.addEventListener('click', updateReportGithubLink);

  document.addEventListener('click', function (e) {
    const closeBtn = e.target && e.target.closest ? e.target.closest('dialog [data-close-dialog]') : null;
    if (closeBtn) {
      e.preventDefault();
      const dlg = closeBtn.closest('dialog');
      if (dlg) closeDialog(dlg);
      return;
    }
    const dlg = e.target;
    if (dlg && dlg.tagName === 'DIALOG' && dlg.open) closeDialog(dlg);
  });

  document.querySelectorAll('dialog').forEach(bindDialog);

  window.addEventListener('hashchange', handleRoute);

  document.addEventListener('keydown', function (e) {
    if (document.querySelector('dialog[open]')) return;

    const key = e.key.toLowerCase();

    if (state.view === 'quiz' && state.quiz) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        openShortcutsDialog();
        return;
      }

      const q = state.quiz;
      const isMock = q.mode === 'mock';
      const answered = q.answers[q.index] !== null;
      const active = document.activeElement;
      const onControl = active && active.closest && active.closest('a, button, summary, input, select, textarea');
      const onOption = active && active.classList && active.classList.contains('option');
      const allowPicker = !onControl || onOption;

      if (isMock || !answered) {
        if (allowPicker) {
          if (key === 'a' || key === '1') { e.preventDefault(); handleAnswer('A'); return; }
          if (key === 'b' || key === '2') { e.preventDefault(); handleAnswer('B'); return; }
          if (key === 'c' || key === '3') { e.preventDefault(); handleAnswer('C'); return; }
        }
      }

      if (key === 'f' && (!active || !active.closest || !active.closest('input, textarea, select, [contenteditable="true"]'))) {
        e.preventDefault();
        handleBookmarkToggle();
        return;
      }

      if (allowPicker && (key === 'n' || key === 's') && !answered) {
        e.preventDefault();
        handleNext();
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
        return;
      }

      if (e.key === 'Enter') {
        const onButton = active && active.tagName === 'BUTTON';
        if (!onButton) {
          e.preventDefault();
          handleNext();
        }
      }
      return;
    }

    if (state.view === 'result' && e.key === '?') {
      e.preventDefault();
      openShortcutsDialog();
    }
  });

  /* ------------------------------------------------------------------ *
   * Boot
   * ------------------------------------------------------------------ */

  applyTheme(readThemePref(), false);

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {
        /* offline support unavailable — the site still works online */
      });
    });
  }

  if (!META || !TOPICS.length || !knownIds.size) {
    showDataError();
    return;
  }

  handleRoute();
})();
