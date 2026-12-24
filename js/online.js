/* Maxime — online leaderboard client + local run history. */
(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  // Test/dev URL options make runs unfair, so they never go on the leaderboard.
  const TEST_RUN = ['debug', 'autoplay', 'timescale', 'start', 'test'].some((k) => params.has(k));
  const HTTP = location.protocol === 'http:' || location.protocol === 'https:';
  const NAME_KEY = 'maxime.name';
  const RUNS_KEY = 'maxime.runs';

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
  };

  async function api(path, opts, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || 7000);
    try {
      const res = await fetch(path, Object.assign({ cache: 'no-store', signal: ctl.signal }, opts));
      let data = {};
      try { data = (await res.json()) || {}; } catch (e) { /* not JSON */ }
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      return { ok: false, status: 0, data: { error: 'Can’t reach the leaderboard right now.' } };
    } finally {
      clearTimeout(timer);
    }
  }

  const cleanName = (s) => String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, ' ').trim();
  const NAME_CHARS = /^[\p{L}\p{N} ._'!-]+$/u;
  function checkName(s) {
    const n = cleanName(s);
    if (n.length < 2 || n.length > 16) return 'Names need 2 to 16 letters.';
    if (!NAME_CHARS.test(n)) return 'Use letters, numbers and spaces only.';
    if ((n.match(/[\p{L}\p{N}]/gu) || []).length < 2) return 'Names need at least 2 letters.';
    return null;
  }

  function runs() {
    try {
      const v = JSON.parse(store.get(RUNS_KEY));
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }

  window.Online = {
    /** true when the page is served over http(s) – the leaderboard API exists */
    available: HTTP,
    /** true when this run may be submitted */
    canSubmit: HTTP && !TEST_RUN,
    checkName,
    cleanName,
    getName() { return cleanName(store.get(NAME_KEY)); },
    setName(n) { store.set(NAME_KEY, cleanName(n)); },

    startRun() {
      if (!this.canSubmit) return Promise.resolve(null);
      return api('/api/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
        .then((r) => (r.ok && typeof r.data.runId === 'string' ? r.data.runId : null));
    },
    submit(runId, name, run) {
      const body = JSON.stringify({ runId, name, distance: run.distance, stars: run.stars, goals: run.goals, punts: run.punts, score: run.score });
      return api('/api/score', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    },
    board(which) {
      return api('/api/leaderboard?board=' + (which === 'week' ? 'week' : 'all'), { method: 'GET' });
    },

    // ---- local history ("My runs") ----
    runs,
    addRun(r) {
      const list = runs();
      list.unshift(r);
      store.set(RUNS_KEY, JSON.stringify(list.slice(0, 25)));
    },
    markSaved(at, id) {
      const list = runs();
      const r = list.find((x) => x.at === at);
      if (r) {
        r.id = id;
        store.set(RUNS_KEY, JSON.stringify(list));
      }
    },
    myIds() {
      return new Set(runs().map((r) => r.id).filter(Boolean));
    },
  };
})();
