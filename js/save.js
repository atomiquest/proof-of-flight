/* Proof of Flight · js/save.js · owner CORE · storage wrapper, settings, bests, codex, sky bitset · public API: PF.save */
(function () {
  'use strict';

  // One localStorage key holds one JSON object (GAME_DESIGN 20). Every storage access is wrapped:
  // if storage is missing or throws, the same object lives in memory and the game plays the same.
  const KEY = 'proof-of-flight:v1';
  const PROBE = 'proof-of-flight:probe';
  const THROTTLE_MS = 1000;
  const BUDGET_BYTES = 80 * 1024;   // GAME_DESIGN 20: the whole object stays under 80 KB
  const KEYS = ['settings', 'bests', 'codex', 'sky', 'hello', 'rival', 'runs', 'unlocks', 'ghost'];
  const DEFAULT_SETTINGS = Object.freeze({
    quality: 'auto',          // 'auto' | 'high' | 'medium' | 'low'
    volume: 80,               // 0..100
    mute: false,
    ambience: true,
    reduceMotion: 'auto',     // stored mode 'auto' | 'on' | 'off'; PF.settings.reduceMotion is the effective boolean
    assist: false,
    ghost: true,
    hints: true,
    mouse: 'absolute',        // 'absolute' | 'relative'
  });

  function blankBest() { return { score: 0, grade: null, qed: false, rings: 0, stars: 0 }; }
  function blank() {
    return {
      settings: Object.assign({}, DEFAULT_SETTINGS),
      bests: Object.assign(blankBest(), { turbine: blankBest() }),
      codex: {},                // name -> { seen, committed, starsBest, admittedEver }
      sky: '',                  // base64 of the persistent 1,177-bit sky (PF.pickups.sky.bits())
      hello: 0,                 // rings ever threaded, all runs (example-helloworld)
      rival: null,              // keras-rl's rival (TWISTS stores {steps}); null accepts any shape on load
      runs: 0,                  // finished runs
      unlocks: { turbine: false, eras: false },
      ghost: null,              // PF.ghost's best run, owned by ghost.js
    };
  }

  let store = blank();
  let storage = null;
  let loaded = false;
  let timer = 0;
  let lastWrite = -Infinity;
  let reduceQuery = null;
  let overBudget = false;

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

  function sameType(a, b) {
    if (a === null) return true;                 // null defaults (ghost) accept anything
    if (Array.isArray(a)) return Array.isArray(b);
    return typeof a === typeof b && (typeof a !== 'object' || isObj(b));
  }

  // Merge stored JSON over the defaults, keeping only known keys of the right type.
  function merge(raw) {
    const base = blank();
    if (!isObj(raw)) return base;
    for (const k of KEYS) {
      if (!(k in raw) || !sameType(base[k], raw[k])) continue;
      if (k === 'settings') {
        for (const s of Object.keys(raw.settings)) base.settings[s] = raw.settings[s];
      } else if (k === 'bests') {
        Object.assign(base.bests, raw.bests);
        base.bests.turbine = Object.assign(blankBest(), isObj(raw.bests.turbine) ? raw.bests.turbine : {});
      } else if (k === 'unlocks') {
        Object.assign(base.unlocks, raw.unlocks);
      } else {
        base[k] = raw[k];
      }
    }
    return base;
  }

  function openStorage() {
    try {
      const s = window.localStorage;
      if (!s) return null;
      s.setItem(PROBE, '1');
      s.removeItem(PROBE);
      return s;
    } catch (e) {
      return null;
    }
  }

  function systemReduceMotion() {
    try {
      if (!reduceQuery && typeof window.matchMedia === 'function') reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      return !!(reduceQuery && reduceQuery.matches);
    } catch (e) {
      return false;
    }
  }

  // PF.settings mirrors the stored settings, except reduceMotion, which is the effective boolean
  // (the stored mode is PF.settings.reduceMotionMode). The object is updated in place.
  function applySettings() {
    const s = store.settings;
    for (const k of Object.keys(s)) PF.settings[k] = s[k];
    const mode = s.reduceMotion === 'on' || s.reduceMotion === 'off' ? s.reduceMotion : 'auto';
    PF.settings.reduceMotionMode = mode;
    PF.settings.reduceMotion = mode === 'on' ? true : mode === 'off' ? false : systemReduceMotion();
  }

  function schedule() {
    if (timer) return;
    const wait = Math.max(0, THROTTLE_MS - (now() - lastWrite));
    timer = setTimeout(flush, wait);
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = 0; }
    // The persistent sky lives in PF.pickups.sky; pull its bits on every write. Only a sky that holds
    // at least one caught star is pulled, so a sky that has not loaded the saved bits yet never wipes them.
    try {
      const sky = PF.pickups && PF.pickups.sky;
      if (sky && typeof sky.bits === 'function' && typeof sky.count === 'function' && sky.count() > 0) {
        const bits = sky.bits();
        if (typeof bits === 'string' && bits) store.sky = bits;
      }
    } catch (e) {
      console.warn('PF.save: could not read the sky bits', e);
    }
    lastWrite = now();
    if (!storage) return false;
    try {
      const text = JSON.stringify(store);
      if (text.length > BUDGET_BYTES && !overBudget) {
        overBudget = true;   // still written; the owners of the big keys (ghost, codex) must trim
        console.warn('PF.save: the save is ' + Math.round(text.length / 1024) + ' KB, over the 80 KB budget (ghost ' +
          Math.round(JSON.stringify(store.ghost || null).length / 1024) + ' KB)');
      }
      storage.setItem(KEY, text);
      return true;
    } catch (e) {
      // quota or a revoked permission: keep playing from memory and stop touching storage
      storage = null;
      api.available = false;
      console.warn('PF.save: storage write failed; progress is kept in memory only');
      return false;
    }
  }

  function load() {
    if (loaded) return store;
    loaded = true;
    storage = openStorage();
    api.available = !!storage;
    let raw = null;
    if (storage) {
      try {
        const text = storage.getItem(KEY);
        raw = text ? JSON.parse(text) : null;
      } catch (e) {
        raw = null;   // unreadable or corrupt: start fresh (the next write replaces it)
      }
    }
    store = merge(raw);
    applySettings();
    // follow the system reduce-motion preference while the mode is 'auto'
    try {
      systemReduceMotion();
      if (reduceQuery) {
        const onChange = () => {
          if (PF.settings.reduceMotionMode !== 'auto') return;
          applySettings();
          PF.bus.emit('settings:change', { key: 'reduceMotion', value: PF.settings.reduceMotion });
        };
        if (typeof reduceQuery.addEventListener === 'function') reduceQuery.addEventListener('change', onChange);
        else if (typeof reduceQuery.addListener === 'function') reduceQuery.addListener(onChange);
      }
    } catch (e) { /* no matchMedia: the mode stays as it is */ }
    // writes also happen at repo exit, era gates and the end (GAME_DESIGN 20)
    PF.bus.on('repo:exit', flush);
    PF.bus.on('gate:era', flush);
    PF.bus.on('run:end', flush);
    try {
      window.addEventListener('pagehide', () => flush());
      document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
    } catch (e) { /* no window events */ }
    return store;
  }

  function get(key) { return store[key]; }

  function set(key, value) {
    if (KEYS.indexOf(key) < 0) { console.warn('PF.save.set: unknown key "' + key + '"'); return; }
    store[key] = value;
    schedule();
  }

  function nameOf(repo) { return typeof repo === 'string' ? repo : repo && repo.name; }

  // Merge a repo's codex best: seen and committed and admittedEver are sticky, starsBest is a max.
  function codexBest(repo, patch) {
    const name = nameOf(repo);
    if (!name) return null;
    const cur = store.codex[name] || (store.codex[name] = { seen: false, committed: false, starsBest: 0, admittedEver: false });
    if (patch) {
      for (const k of Object.keys(patch)) {
        const v = patch[k];
        if (k === 'seen' || k === 'committed' || k === 'admittedEver') cur[k] = !!(cur[k] || v);
        else if (k === 'starsBest') cur[k] = Math.max(cur[k] || 0, Number(v) || 0);
        else cur[k] = v;
      }
      schedule();
    }
    return cur;
  }

  function setting(name) { return store.settings[name]; }

  function setSetting(name, value) {
    if (store.settings[name] === value) return;
    store.settings[name] = value;
    applySettings();
    PF.bus.emit('settings:change', { key: name, value: name === 'reduceMotion' ? PF.settings.reduceMotion : value });
    flush();
  }

  // "Reset progress" (settings, two-step button): forget everything except the settings.
  function reset() {
    const settings = store.settings;
    store = blank();
    store.settings = settings;
    try { if (PF.pickups && PF.pickups.sky && PF.pickups.sky.setFromBits) PF.pickups.sky.setFromBits(''); } catch (e) { /* stub */ }
    flush();
  }

  const api = PF.save = {
    available: false,
    KEY,
    load, flush, get, set, codexBest, setting, setSetting, reset,
    defaults: DEFAULT_SETTINGS,
  };
}());
