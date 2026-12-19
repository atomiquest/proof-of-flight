/* Proof of Flight · js/debug.js · owner CORE · PF.debug: jump, headless steps, state, selfTest, events, force hooks, overlay · public API: PF.debug */
(function () {
  'use strict';

  const cfg = PF.cfg;
  const EVENT_CAP = 5000;
  const HUD_HZ = 0.25;   // headless: the HUD updates every 0.25 s of game time

  // Oracles from the design (no repo facts: those are checked against data/game-data.json).
  const EXPECT = {
    repos: 63, stars: 1177, forks: 522, eras: [13, 12, 20, 18], live: 13, mirror: 13, patched: 17,
    motes: 498, bugs: 464, rings: 162, heroes: 12, twists: 51, slotOverrides: 6,
    tipT: 441.7, tipS: 20547, length: 20963, hashchain: 2600, hash0: '8aa42f67bbb975fb', models: 43,
  };
  const SHIPPED_SOUNDS = new Set([   // GAME_DESIGN 16's files, minus engine and motor: the flight bed is synthesised wind now
    'ambience', 'bugbreak', 'bugpop', 'era', 'fail', 'gate', 'hurt', 'impact', 'pickup', 'shoot', 'ui',
    'gate-b', 'gate-c', 'gate-d', 'miss', 'tick', 'rotate', 'tileland', 'swap', 'jump', 'hop', 'land', 'attack',
    'repeater', 'skid',
  ]);
  const ORDERS = {   // ARCHITECTURE 5 (fixed)
    autopilot: 9, input: 10, player: 20, stream: 25, rings: 40, pickups: 41, bugs: 42, guns: 43, collide: 45,
    run: 50, ghost: 55, camera: 60, landmarks: 65, road: 65, fx: 70, sky: 75, hud: 80, card: 80, audio: 90, debug: 99,
  };
  const DOM_IDS = ['pf-canvas', 'pf-ui', 'pf-title', 'pf-btn-start', 'pf-btn-codex', 'pf-btn-settings', 'pf-btn-credits',
    'pf-btn-eras', 'pf-btn-turbine', 'pf-hud', 'pf-card', 'pf-toasts', 'pf-btn-pause', 'pf-touch', 'pf-btn-boost',
    'pf-grain', 'pf-dialogs', 'pf-live'];
  const REPO_FIELDS = ['n', 'index', 'name', 'url', 'fork', 'forkedFrom', 'forkUrl', 'forkKind', 'hisCommits', 'moteCommits',
    'badge', 'vineSide', 'language', 'languageColor', 'family', 'crest', 'stars', 'forks', 'live', 'proof', 'description',
    'descriptionTruncated', 'quote', 'summary', 'detail', 'updated', 'firstCommit', 'lastCommit', 'commitCount', 'timeline',
    'era', 'role', 'hero', 'twist', 'slot', 'rings', 'gun', 'motes', 'bugs', 'starBase', 'card', 'inGame'];
  const PRIZE_TEXT = ['$6,377', '$637', 'capture-the-flag'];
  // The sounds of the bus-driven rows of the GAME_DESIGN 16 audio map (set pieces, guns and twists may play more
  // through PF.audio.play): once PF.audio.soundIds() lists anything, each of these must be in it.
  const MAP_SOUNDS = {
    gate: 'ring commit', 'gate-b': 'ring commit', 'gate-c': 'ring commit', 'gate-d': 'ring commit', ui: 'language ring, admit, UI confirm',
    miss: 'ring missed', pickup: 'star', tileland: 'mote', bugpop: 'bug popped', hurt: 'sorry', impact: 'sorry, era gate, hero start',
    fail: 'proof failed', swap: 'rollback', era: 'streak tier, year and era gates, hero success, seal sweep', jump: 'boost start',
    attack: 'exploit latches', tick: 'UI focus move', rotate: 'codex open and close', ambience: 'ambience bed',
  };
  const HEROES_A = new Set(['solar', 'rbm', 'toaster', 'loom-1', 'turbine', 'tower_sim']);

  // ---- state ------------------------------------------------------------------------------------------------
  let headless = false;
  let commitCursor = 0;
  let hudAcc = 0;
  let rendered = 0;
  let waiters = [];
  let overlay = null;
  let overlayAcc = 0;
  // the peak render cost since the last peak(true): read in the debug frame hook (order 99), which runs before
  // this frame's PF.render.draw(), so each reading is the previous rendered frame
  const peakStats = { frames: 0, calls: 0, triangles: 0, over: 0, cap: 0, trisOver: 0, trisCap: 0, quality: null, fpsMin: 0, at: null };
  const flags = { invulnerable: false, commitAll: false };   // read by run.js (invulnerable) and stream.js (commitAll)
  const ring = new Array(EVENT_CAP);
  let ringN = 0;

  PF.bus.on('*', (name, payload) => {   // keeps the last 5,000 bus events
    ring[ringN % EVENT_CAP] = { t: PF.time.t, name, payload };
    ringN++;
  });

  const clamp = PF.util.clamp;
  const SIM = (phase) => PF.boot.isSimPhase(phase);
  const round = (x, k) => { const m = Math.pow(10, k); return Math.round(x * m) / m; };
  const layoutReady = () => !!(PF.layout && PF.layout.slots && PF.layout.slots.length);

  // ---- JSON-safe copies of event payloads -----------------------------------------------------------------------
  function plain(v, depth) {
    if (v === null || v === undefined) return null;
    const t = typeof v;
    if (t === 'number') return Number.isFinite(v) ? v : String(v);
    if (t === 'string' || t === 'boolean') return v;
    if (t === 'function' || t === 'symbol') return undefined;
    if (depth > 4) return '[deep]';
    if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.prototype.slice.call(v, 0, 200).map((x) => plain(x, depth + 1));
    if (v instanceof Set) return Array.from(v).slice(0, 200).map((x) => plain(x, depth + 1));
    if (v.isVector3) return { x: v.x, y: v.y, z: v.z };
    if (v.isObject3D || v.isMaterial || v.isBufferGeometry) return '[' + (v.type || 'three') + ']';
    if (typeof v.name === 'string' && 'starBase' in v && 'slot' in v) return v.name;   // a repo entry
    const out = {};
    for (const k of Object.keys(v)) { const x = plain(v[k], depth + 1); if (x !== undefined) out[k] = x; }
    return out;
  }

  // ---- debug calls ---------------------------------------------------------------------------------------------
  function ensureRun() {
    if (!PF.run.state.active) PF.run.start({ mode: 'normal' });
    return PF.run.state.active;
  }

  function resolveSlot(target) {
    const L = PF.layout;
    if (typeof target === 'number') return L.slots[target] || null;
    if (typeof target === 'string') return L.slotOf(target) || null;
    return null;
  }

  // Teleports to slot.s0 + offset in phase 'play'; earlier slots count as passed (committed with commitAll).
  function jump(target, opts) {
    if (!layoutReady() || !ensureRun()) return state();
    const offset = opts && opts.offset !== undefined && opts.offset !== null ? Number(opts.offset) : -60;
    const L = PF.layout;
    let s, index;
    if (target === 'tip') { s = L.tip.s0 + offset; index = L.slots.length; } else {
      const slot = resolveSlot(target);
      if (!slot) { console.warn('PF.debug.jump: no slot ' + target); return state(); }
      s = slot.s0 + offset;
      index = slot.index;
    }
    s = clamp(s, 0, Math.max(0, PF.path.length - 1));
    if (flags.commitAll) for (let i = 0; i < index; i++) PF.run.commit(L.slots[i].repo);
    PF.player.teleport(s, cfg.start.x, cfg.start.y);
    PF.stream.jumpTo(s);
    commitCursor = index;
    if (PF.phase !== 'play') PF.boot.setPhase('play');
    PF.camera.set('chase', { snap: true });
    return state();
  }

  function autopilot(on, opts) {
    PF.autopilot.enable(!!on, Object.assign({ boost: false }, opts || {}));
    return state();
  }

  const api = PF.debug = {
    flags,
    speedMul: 1,   // player.js multiplies its speed by this (setSpeed)
    jump, autopilot,
    setSpeed(x) { api.speedMul = clamp(Number(x) || 1, 0.25, 4); return api.speedMul; },
    timeScale(x) { PF.time.scale = clamp(Number(x) || 1, 0.1, 16); return PF.time.scale; },
    step, headless: setHeadless, isHeadless: () => headless,
    state, selfTest, events, force, frames, peak,
  };

  // Runs round(seconds / STEP) fixed steps synchronously, without rendering; stops early when the phase
  // leaves dive, play and ending (failed, end, pause). The HUD is updated every 0.25 s of game time.
  function step(seconds) {
    const STEP = cfg.STEP;
    const n = Math.max(0, Math.round((Number(seconds) || 0) / STEP));
    for (let i = 0; i < n; i++) {
      if (!SIM(PF.phase)) break;
      PF.boot.stepAll(STEP);
      hudAcc += STEP;
      if (hudAcc >= HUD_HZ - 1e-9) { hudAcc -= HUD_HZ; PF.ui.hud.frame(); }
    }
    return state();
  }

  function setHeadless(on) { headless = !!on; return headless; }

  function renderInfo() {
    try { return (PF.render && typeof PF.render.info === 'function' && PF.render.info()) || {}; } catch (e) { return {}; }
  }
  function tierRow() {
    const R = PF.render;
    try { return R && typeof R.tier === 'function' ? R.tier() : null; } catch (e) { return null; }
  }
  function hardCap() {
    const row = tierRow();
    if (row && Number.isFinite(row.callsHard)) return row.callsHard;
    return { high: 110, medium: 90, low: 70 }[PF.render && PF.render.quality] || 110;   // GAME_DESIGN 18
  }
  function triBudget() {   // GAME_DESIGN 18's triangles on screen (a budget, not a hard cap)
    const row = tierRow();
    if (row && Number.isFinite(row.triangles)) return row.triangles;
    return { high: 300000, medium: 180000, low: 100000 }[PF.render && PF.render.quality] || 300000;
  }

  // The render cost since the last peak(true): {frames, calls, triangles, over (frames above the tier's hard
  // draw-call cap), cap, trisOver (frames above the tier's triangle budget), trisCap, quality, fpsMin,
  // at: {t, s, repo} of the costliest frame}. peak(true) reads and resets.
  function peak(reset) {
    const out = Object.assign({}, peakStats, { at: peakStats.at ? Object.assign({}, peakStats.at) : null });
    if (reset) Object.assign(peakStats, { frames: 0, calls: 0, triangles: 0, over: 0, cap: 0, trisOver: 0, trisCap: 0, quality: null, fpsMin: 0, at: null });
    return out;
  }
  function samplePeak() {
    const info = renderInfo();
    const calls = info.calls | 0, tris = info.triangles | 0;
    if (!calls && !tris) return;
    const cap = hardCap();
    const triCap = triBudget();
    peakStats.frames++;
    if (calls > cap) peakStats.over++;
    if (tris > triCap) peakStats.trisOver++;
    peakStats.trisCap = triCap;
    if (calls > peakStats.calls) {
      peakStats.calls = calls;
      peakStats.cap = cap;
      peakStats.quality = (PF.render && PF.render.quality) || null;
      const st = state();
      peakStats.at = { t: st.t, s: st.s, repo: st.repo };
    }
    if (tris > peakStats.triangles) peakStats.triangles = tris;
    const fps = Number(info.fps) || 0;
    if (fps > 0 && (!peakStats.fpsMin || fps < peakStats.fpsMin)) peakStats.fpsMin = fps;
  }

  function state() {
    const p = PF.player || {};
    const r = PF.run.state;
    const info = renderInfo();
    let slot = -1, repo = null;
    if (layoutReady()) {
      slot = PF.layout.slotAt(p.s || 0);
      const sl = PF.layout.slots[slot];
      repo = sl && sl.repo ? sl.repo.name : null;
    }
    return {
      phase: PF.phase, t: round(PF.time.t, 4), s: round(Number(p.s) || 0, 3), slot, repo, era: r.era,
      score: r.score, mult: r.mult, pips: r.pips, sorry: r.sorry.length, committed: r.committed.size, stars: r.stars,
      // real numbers from PF.render (LOOK): fps is its frame-time EMA (0 while headless: nothing renders);
      // calls and triangles are the last rendered frame's
      fps: headless ? 0 : round(Number(info.fps) || 0, 1), calls: info.calls | 0, triangles: info.triangles | 0,
      dpr: Number(info.dpr) || (PF.render && Number(PF.render.dpr)) || 0, quality: (PF.render && PF.render.quality) || null,
    };
  }

  function events(n) {
    const total = Math.min(ringN, EVENT_CAP);
    const k = n === undefined || n === null ? total : clamp(n | 0, 0, total);
    const out = [];
    for (let i = ringN - k; i < ringN; i++) {
      const e = ring[i % EVENT_CAP];
      out.push({ t: round(e.t, 4), name: e.name, payload: plain(e.payload, 0) });
    }
    return out;
  }

  function force(kind, arg) {
    switch (kind) {
      case 'pips': PF.run.setPips(Number(arg) || 0); break;
      case 'sorry': PF.run.sorry('debug', arg || null, { force: true }); break;
      case 'invulnerable': flags.invulnerable = arg !== false; break;
      case 'commitAll':
        flags.commitAll = arg !== false;
        if (flags.commitAll && layoutReady()) commitCursor = PF.layout.slotAt(PF.player.s || 0);
        break;
      case 'grant': PF.run.grant(arg); break;
      default: console.warn('PF.debug.force: unknown kind "' + kind + '"');
    }
    return state();
  }

  // A Promise resolved after n rendered frames (n animation frames while headless or before boot).
  function frames(n) {
    const want = Math.max(1, n | 0);
    return new Promise((resolve) => {
      if (headless || !PF.boot.ready) {
        let k = 0;
        const tick = () => { if (++k >= want) resolve(PF.time.frame); else requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        return;
      }
      waiters.push({ until: rendered + want, resolve });
    });
  }

  // ---- the self-test (GAME_DESIGN 22 item 2, plus fallbacks and sounds; stricter as modules fill in) -----------
  // Mirrors tools/build-data.py: round half up on the shortest decimal form of the number.
  function rhu(x, places) {
    const p = places || 0;
    if (!Number.isFinite(x)) return x;
    const s = String(Math.abs(x));
    if (s.indexOf('e') >= 0) return Number(x.toFixed(p));
    const dot = s.indexOf('.');
    const ip = dot < 0 ? s : s.slice(0, dot);
    const fp = dot < 0 ? '' : s.slice(dot + 1);
    if (fp.length <= p) return x;
    let digits = ip + fp.slice(0, p);
    if (fp.charCodeAt(p) - 48 >= 5) {   // round the digit string up by one unit in the last place
      const a = digits.split('');
      let i = a.length - 1;
      while (i >= 0) { if (a[i] === '9') { a[i] = '0'; i--; } else { a[i] = String.fromCharCode(a[i].charCodeAt(0) + 1); break; } }
      digits = (i < 0 ? '1' : '') + a.join('');
    }
    const v = p ? Number(digits.slice(0, digits.length - p) + '.' + digits.slice(digits.length - p)) : Number(digits);
    return x < 0 ? -v : v;
  }
  const cs = (x) => Math.round(rhu(x, 2) * 100);   // seconds as whole hundredths
  const log2 = Math.log2;
  const day = (iso) => PF.util.dayNumber(iso);
  const near = (a, b, eps) => Math.abs(a - b) <= eps;

  function checkData(D, add, counts) {
    const repos = D.repos;
    if (repos.length !== EXPECT.repos) add('data:repos', repos.length + ' repos, expected ' + EXPECT.repos);
    const names = new Set(repos.map((r) => r.name));
    if (names.size !== repos.length) add('data:names', 'repo names are not unique');
    let stars = 0, forks = 0, live = 0, motes = 0, bugs = 0, rings = 0, base = 0, forkN = 0;
    const kinds = { original: 0, mirror: 0, patched: 0 };
    const eraIds = D.eras.map((e) => e.id);
    const eraN = eraIds.map(() => 0);
    repos.forEach((r, i) => {
      const missing = REPO_FIELDS.filter((k) => !(k in r));
      if (missing.length) add('data:fields', 'missing ' + missing.join(', '), r.name);
      if (r.index !== i || r.n !== i + 1) add('data:index', 'index ' + r.index + ' / n ' + r.n + ' at position ' + i, r.name);
      stars += r.stars; forks += r.forks; live += r.live ? 1 : 0; motes += r.motes; bugs += r.bugs; rings += r.rings.count;
      kinds[r.forkKind] = (kinds[r.forkKind] || 0) + 1;
      const e = eraIds.indexOf(r.era);
      if (e < 0) add('data:era', 'unknown era ' + r.era, r.name); else eraN[e]++;
      const byDate = D.eras.find((x) => x.from <= r.timeline.date && r.timeline.date <= x.to);
      if (!byDate || byDate.id !== r.era) add('data:era', 'era ' + r.era + ' does not hold ' + r.timeline.date, r.name);
      if (r.starBase !== base) add('data:starBase', 'starBase ' + r.starBase + ', expected ' + base, r.name);
      base += r.stars;
      // Table A formulas (GAME_DESIGN 4.3 to 4.5)
      const vacuous = r.twist === 'vacuous';
      const ringN = vacuous ? 0 : 1 + Math.min(7, rhu(log2(1 + r.forks)));
      if (r.rings.count !== ringN) add('tableA:rings', 'rings ' + r.rings.count + ', formula ' + ringN, r.name);
      const R = rhu(clamp(1.6 + 0.5 * log2(1 + r.stars), 1.6, 4.5), 2);
      if (r.rings.radius !== R) add('tableA:R', 'R ' + r.rings.radius + ', formula ' + R, r.name);
      const c = r.moteCommits;
      const cWant = r.forkKind === 'mirror' ? 0 : r.forkKind === 'patched' ? r.hisCommits
        : r.hisCommits !== null ? r.hisCommits : r.commitCount;
      if (c !== cWant) add('tableA:moteCommits', 'moteCommits ' + c + ', expected ' + cWant, r.name);
      const m = c === null ? 4 : Math.min(24, Math.ceil(2 * log2(1 + c)));
      if (r.motes !== m) add('tableA:motes', 'motes ' + r.motes + ', formula ' + m, r.name);
      let b = rhu(3 + 2 * log2(r.stars + r.forks + 1));
      b = i < 2 || vacuous ? 0 : r.era === eraIds[0] ? rhu(0.6 * b) : b;
      if (r.bugs !== b) add('tableA:bugs', 'bugs ' + r.bugs + ', formula ' + b, r.name);
      const lang = D.languages[r.language];
      if (r.forkKind === 'original' && !vacuous) {
        const want = lang ? lang.gun : null;
        const level = 1 + Math.floor(log2(r.stars + 1));
        if (!r.gun || r.gun.family !== want || r.gun.level !== level) add('tableA:gun', 'gun ' + JSON.stringify(r.gun) + ', expected ' + want + ' ' + level, r.name);
      } else if (r.gun !== null) add('tableA:gun', 'a fork or the vacuous repo has a gun', r.name);
      if (!lang || r.family !== lang.family) add('data:family', 'family ' + r.family + ' for ' + r.language, r.name);
      if (r.fork !== (r.forkKind !== 'original')) add('data:fork', 'fork and forkKind disagree', r.name);
      if (r.fork) {
        const side = 'LR'[forkN % 2];
        forkN++;
        if (r.vineSide !== side) add('data:vine', 'vine side ' + r.vineSide + ', expected ' + side, r.name);
      } else if (r.vineSide !== null) add('data:vine', 'an original has a vine side', r.name);
      const age = day(D.listingDate) - day(r.updated);
      if (r.live !== (age >= 0 && age <= 30)) add('data:live', 'live ' + r.live + ' but updated ' + r.updated, r.name);
      if ((r.role === 'hero') !== !!r.hero || (r.role === 'twist') !== !!r.twist) add('data:role', 'role, hero and twist disagree', r.name);
    });
    const tot = D.totals || {};
    if (stars !== EXPECT.stars || tot.stars !== stars) add('data:stars', 'stars ' + stars + ' (totals ' + tot.stars + '), expected ' + EXPECT.stars);
    if (forks !== EXPECT.forks || tot.forks !== forks) add('data:forks', 'forks ' + forks + ' (totals ' + tot.forks + '), expected ' + EXPECT.forks);
    if (tot.repos !== repos.length) add('data:totals', 'totals.repos ' + tot.repos);
    if (eraN.join() !== EXPECT.eras.join() || D.eras.map((e) => e.count).join() !== eraN.join()) {
      add('data:eras', 'era counts ' + eraN.join('/') + ' (eras[] ' + D.eras.map((e) => e.count).join('/') + '), expected ' + EXPECT.eras.join('/'));
    }
    if (live !== EXPECT.live) add('data:live', live + ' LIVE, expected ' + EXPECT.live);
    if (kinds.mirror !== EXPECT.mirror || kinds.patched !== EXPECT.patched) add('data:forks', kinds.mirror + ' mirror and ' + kinds.patched + ' patched, expected ' + EXPECT.mirror + ' and ' + EXPECT.patched);
    if (motes !== EXPECT.motes) add('data:motes', 'motes ' + motes + ', expected ' + EXPECT.motes);
    if (bugs !== EXPECT.bugs) add('data:bugs', 'bugs ' + bugs + ', expected ' + EXPECT.bugs);
    if (rings !== EXPECT.rings) add('data:rings', 'rings ' + rings + ', expected ' + EXPECT.rings);
    // honesty: no money figures in shown text (the codex notes may keep research facts), no prize text anywhere
    const walk = (node, path) => {
      if (typeof node === 'string') {
        if (PRIZE_TEXT.some((w) => node.indexOf(w) >= 0)) add('honesty:prize', 'prize text in ' + path);
        if (/\$\d/.test(node) && !/\.(summary|detail|card\.line2)$/.test(path)) add('honesty:money', 'money figure in ' + path);
      } else if (node && typeof node === 'object') {
        for (const k of Object.keys(node)) walk(node[k], path + '.' + k);
      }
    };
    walk(Object.assign({}, D, { hashchain: null }), 'data');
    const hc = D.hashchain;
    if (!hc || !Array.isArray(hc.hex)) add('data:hashchain', 'data/hashchain.json is not loaded');
    else {
      if (hc.hex.length !== EXPECT.hashchain) add('data:hashchain', hc.hex.length + ' entries, expected ' + EXPECT.hashchain);
      if (hc.hex[0] !== EXPECT.hash0) add('data:hashchain', 'hex[0] is ' + hc.hex[0] + ', expected ' + EXPECT.hash0);
      if (hc.hex.some((h) => !/^[0-9a-f]{16}$/.test(h))) add('data:hashchain', 'an entry is not 16 hex characters');
    }
    Object.assign(counts, { repos: repos.length, stars, forks, live, mirror: kinds.mirror, patched: kinds.patched,
      eras: eraN, motes, bugs, rings, hashchain: hc && hc.hex ? hc.hex.length : 0 });
  }

  // Table A's t0 and s0 reproduced by the GAME_DESIGN 5.4 rounding rule (as tools/build-data.py computes them).
  function checkTimeline(D, add, counts) {
    const run = D.run;
    const repos = D.repos;
    let tcs = 0, s = 0, overrides = 0, firstYearGate = true;
    repos.forEach((r, i) => {
      const v = 40 + 12 * i / 62;
      const slot = r.slot;
      let gap = 0, eraGate = 0, yearGate = 0, reprise = 0;
      if (i > 0) {
        const prev = repos[i - 1];
        const days = day(r.timeline.date) - day(prev.timeline.date);
        if (i >= 3 && days >= 120) gap = cs(clamp(0.5 * log2(days / 60), 0.5, 2.0)) / 100;
        if (r.era !== prev.era) { reprise = prev.era === D.eras[0].id ? run.reprise : 0; eraGate = run.eraGate + reprise; }
        if (r.timeline.date.slice(0, 4) !== prev.timeline.date.slice(0, 4)) {
          yearGate = firstYearGate ? run.firstYearGate : run.yearGate;
          firstYearGate = false;
        }
      }
      const gates = {};
      const pieces = [['intro', i === 0 ? run.intro : 0], ['gap', gap], ['era', eraGate], ['year', yearGate]];
      for (const [piece, sec] of pieces) {
        if (!sec) continue;
        gates[piece] = [rhu(s, 2), rhu(s + sec * v, 2)];
        s += sec * v;
        tcs += cs(sec);
      }
      const t0cs = tcs, s0 = s;
      if (r.role === 'twist') {
        const sec = cs(Math.min(6.0, 3.5 + 0.35 * log2(1 + r.stars + r.forks))) / 100;
        if (sec !== slot.seconds) overrides++;
      }
      const secCs = cs(slot.seconds);
      tcs += secCs;
      s += secCs / 100 * v;
      const want = {
        t0: Math.floor((t0cs + 5) / 10) / 10, s0: rhu(s0), t0Exact: t0cs / 100, s0Exact: rhu(s0, 2), v: rhu(v, 4),
        gapBefore: gap, eraGateBefore: eraGate, yearGateBefore: yearGate,
      };
      for (const k of Object.keys(want)) if (slot[k] !== want[k]) add('tableA:' + k, k + ' ' + slot[k] + ', the 5.4 rule gives ' + want[k], r.name);
      const yg = i === 0 ? gates.intro : gates.year;
      if (yg && (!slot.yearGate || slot.yearGate.s0 !== yg[0] || slot.yearGate.s1 !== yg[1])) add('tableA:yearGate', 'year gate ' + JSON.stringify(slot.yearGate) + ', expected ' + yg.join('..'), r.name);
      if (!yg && slot.yearGate) add('tableA:yearGate', 'an unexpected year gate', r.name);
      const eg = gates.era;
      if (eg && (!slot.eraGate || slot.eraGate.s0 !== eg[0] || slot.eraGate.s1 !== eg[1] || slot.eraGate.reprise !== reprise)) add('tableA:eraGate', 'era gate ' + JSON.stringify(slot.eraGate) + ', expected ' + eg.join('..'), r.name);
      if (!eg && slot.eraGate) add('tableA:eraGate', 'an unexpected era gate', r.name);
    });
    if (overrides !== EXPECT.slotOverrides) add('tableA:sec', overrides + ' twist slots differ from the 5.4 formula, expected ' + EXPECT.slotOverrides + ' overrides');
    const tip = {
      tipT: Math.floor((tcs + 5) / 10) / 10, tipTExact: tcs / 100, tipS: rhu(s), tipSExact: rhu(s, 2),
      endT: Math.floor((tcs + cs(run.tip) + 5) / 10) / 10, length: rhu(s + run.tip * run.tipV), lengthExact: rhu(s + run.tip * run.tipV, 2),
    };
    for (const k of Object.keys(tip)) if (run[k] !== tip[k]) add('run:' + k, 'run.' + k + ' ' + run[k] + ', the 5.4 rule gives ' + tip[k]);
    for (const k of ['tipT', 'tipS', 'length']) if (run[k] !== EXPECT[k]) add('run:' + k, 'run.' + k + ' ' + run[k] + ', the design says ' + EXPECT[k]);
    const words = Array.isArray(run.wordGates) ? run.wordGates : [];
    if (words.length !== 8 || words.some((w, k) => w !== rhu(s + (0.5 + 0.9 * k) * run.tipV, 2))) add('run:wordGates', 'word gates do not sit at +0.5 + 0.9k s of the tip');
    counts.slotOverrides = overrides;
  }

  function turnSum(ops) {
    let sum = 0;
    for (const op of ops || []) {
      if (typeof op.turn === 'number') sum += op.turn;
      if (op.helix && typeof op.helix.degrees === 'number') sum += op.helix.degrees;
    }
    return sum;
  }

  function checkRegistry(D, add, counts) {
    const heroRepos = D.repos.filter((r) => r.role === 'hero');
    for (const r of heroRepos) {
      const def = PF.get('hero', r.hero);
      if (!def) { add('hero:missing', 'no hero registered as "' + r.hero + '"', r.name); continue; }
      if (def.repo !== r.name) add('hero:repo', 'hero "' + r.hero + '" has repo ' + def.repo, r.name);
      if (def.seconds !== r.slot.seconds) add('hero:seconds', 'seconds ' + def.seconds + ', Table A ' + r.slot.seconds, r.name);
      if (def.prebuild !== true) add('hero:prebuild', 'heroes are prebuilt (prebuild: true)', r.name);
    }
    const heroDefs = PF.list('hero').filter((d) => d.repo);
    if (heroDefs.length !== EXPECT.heroes) add('hero:count', heroDefs.length + ' heroes registered, expected ' + EXPECT.heroes);
    for (const d of heroDefs) if (!heroRepos.some((r) => r.name === d.repo)) add('hero:stray', 'hero "' + d.id + '" names repo ' + d.repo + ', which is not a hero slot');
    const used = new Set();
    for (const r of D.repos) {
      if (!r.twist) continue;
      used.add(r.twist);
      if (!PF.get('twist', r.twist)) add('twist:missing', 'no twist registered as "' + r.twist + '" (basic is used)', r.name);
    }
    if (PF.count('twist') !== EXPECT.twists) add('twist:count', PF.count('twist') + ' twists registered, expected ' + EXPECT.twists);
    for (const id of PF.ids('twist')) if (!used.has(id)) add('twist:stray', 'twist "' + id + '" is not bound to any repo');
    // a segment's turns sum to 0 or +-360 degrees, inside its slot (ARCHITECTURE 7.2)
    for (const r of D.repos) {
      const def = r.role === 'hero' ? PF.get('hero', r.hero) : r.twist ? PF.get('twist', r.twist) : null;
      if (!def || !def.path) continue;
      const sum = turnSum(def.path);
      if (!(near(sum, 0, 1e-6) || near(Math.abs(sum), 360, 1e-6))) add('path:turns', 'turn ops sum to ' + sum + ' degrees', r.name);
      for (const op of def.path) if (!(op.at >= 0 && op.len > 0 && op.at + op.len <= r.slot.seconds + 1e-9)) add('path:op', 'op ' + JSON.stringify(op) + ' leaves the slot', r.name);
    }
    for (const id of Object.keys(ORDERS)) {
      const m = PF.get('module', id);
      if (!m) add('module:missing', 'no module "' + id + '"');
      else if (m.order !== ORDERS[id]) add('module:order', 'module "' + id + '" has order ' + m.order + ', expected ' + ORDERS[id]);
    }
    for (const m of PF.list('module')) if (!Number.isFinite(m.order)) add('module:order', 'module "' + m.id + '" has no numeric order');
    Object.assign(counts, { heroes: heroDefs.length, twists: PF.count('twist'), modules: PF.count('module'), procgen: PF.count('procgen') });
  }

  // Who wrote a slot's placements: its hero file, a twist with its own layout(), or PATH's basic rules.
  function layoutOwner(r) {
    if (r.role === 'hero') return HEROES_A.has(r.hero) ? 'HEROES-A' : 'HEROES-B';
    const def = r.twist ? PF.get('twist', r.twist) : null;
    return def && typeof def.layout === 'function' ? 'TWISTS' : 'PATH (basic)';
  }

  const committing = (g) => g.commits !== false && g.kind !== 'checkpoint' && g.kind !== 'bonus';

  // GAME_DESIGN 4.3: from every committing ring of the previous repo, at least one ring of this repo is reachable:
  // |dx|/14 + |dy|/11 <= 0.8 * ds / v (v: this slot's nominal speed, the faster of the two).
  function checkRingReach(D, P, add) {
    const S = cfg.steer;
    let prev = null, prevRepo = null;
    let n = 0;
    P.forEach((pl, i) => {
      const r = D.repos[i];
      const rings = (pl && pl.rings || []).filter(committing);
      if (!rings.length) return;
      if (prev) {
        const v = PF.layout.slots[i].v;
        for (const a of prev) {
          let best = Infinity, bestNeed = 0, bestDs = 0;
          for (const b of rings) {
            const ds = b.s - a.s;
            const need = Math.abs(b.x - a.x) / S.vxMax + Math.abs(b.y - a.y) / S.vyMax;
            const slack = ds > 0 ? 0.8 * ds / v - need : -Infinity;
            if (-slack < best) { best = -slack; bestNeed = need; bestDs = ds; }
          }
          if (best > 1e-9) {
            n++;
            add('reach:ring', 'no ring is reachable from ' + prevRepo + "'s ring at s " + a.s.toFixed(1) + ' (x ' + a.x + ', y ' + a.y +
              '): the best needs ' + bestNeed.toFixed(3) + ' s of steering in ' + (0.8 * bestDs / v).toFixed(3) + ' s (layout: ' + layoutOwner(r) + ')', r.name);
          }
        }
      }
      prev = rings;
      prevRepo = r.name;
    });
    return n;
  }

  // GAME_DESIGN 4.4, checked independently when the placements say which strand each star rides (star.strand).
  function checkStrandIds(stars, r, add) {
    if (!stars.length || !stars.every((g) => g.strand !== undefined && g.strand !== null)) return false;
    const S = cfg.strand;
    const by = new Map();
    for (const g of stars) { if (!by.has(g.strand)) by.set(g.strand, []); by.get(g.strand).push(g); }
    let bad = 0, first = null;
    for (const list of by.values()) {
      list.sort((a, b) => a.s - b.s);
      for (let k = 1; k < list.length; k++) {
        const a = list[k - 1], b = list[k], ds = b.s - a.s;
        if (Math.abs(b.x - a.x) > S.dxPerDs * ds + 1e-6 || Math.abs(b.y - a.y) > S.dyPerDs * ds + 1e-6) {
          bad++;
          if (!first) first = 'strand ' + a.strand + ' from s ' + a.s.toFixed(1) + ' (x ' + a.x + ', y ' + a.y + ') to s ' + b.s.toFixed(1) + ' (x ' + b.x + ', y ' + b.y + ')';
        }
      }
    }
    if (bad) add('place:strand', bad + ' star step(s) break |dx| <= 0.25 ds, |dy| <= 0.2 ds, first ' + first + ' (layout: ' + layoutOwner(r) + ')', r.name);
    return true;
  }

  // GAME_DESIGN 22.2 "every wall with a reachable opening": each wall has at least one open cell
  // (reachability between walls is PF.layout.checkReachability's, PATH).
  function checkWalls(walls, r, add) {
    for (const w of walls) {
      const c = w && w.cells;
      if (!c) { add('place:wall', 'a wall at s ' + Number(w && w.s).toFixed(1) + ' has no cells (layout: ' + layoutOwner(r) + ')', r.name); continue; }
      const n = (c.cols | 0) * (c.rows | 0);
      const mask = n >= 31 ? Number(c.open) : (Number(c.open) & ((1 << n) - 1));
      if (!(n > 0) || !mask) add('place:wall', 'the wall at s ' + Number(w.s).toFixed(1) + ' has no open cell (' + c.cols + 'x' + c.rows + ', open ' + c.open + '; layout: ' + layoutOwner(r) + ')', r.name);
    }
  }

  function checkLayout(D, add, counts) {
    if (!layoutReady()) { add('layout:slots', 'PF.layout has no slots'); return; }
    const L = PF.layout;
    if (L.slots.length !== D.repos.length) add('layout:slots', L.slots.length + ' slots for ' + D.repos.length + ' repos');
    L.slots.forEach((sl, i) => {
      const r = D.repos[i];
      if (!r || !sl || !sl.repo || sl.repo.name !== r.name) { add('layout:slot', 'slot ' + i + ' does not hold repo ' + (r && r.name)); return; }
      if (!near(sl.s0, r.slot.s0Exact, 0.011)) add('layout:s0', 'slot s0 ' + sl.s0 + ', data ' + r.slot.s0Exact, r.name);
      if (!(sl.s1 > sl.s0) || (i + 1 < L.slots.length && sl.s1 > L.slots[i + 1].s0 + 1e-6)) add('layout:s1', 'slot span ' + sl.s0 + '..' + sl.s1, r.name);
    });
    if (!near(PF.path.length, D.run.lengthExact, 1)) add('path:length', 'path length ' + PF.path.length + ', data ' + D.run.lengthExact);
    if (!L.tip || !near(L.tip.s0, D.run.tipSExact, 0.5)) add('layout:tip', 'tip s0 ' + (L.tip && L.tip.s0) + ', data ' + D.run.tipSExact);
    // valid frames: unit, orthogonal, right-handed (B = T x N)
    const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
    const cross = new THREE.Vector3();
    let bad = 0;
    for (let s = 0; s <= PF.path.length; s += 250) {
      PF.path.frameAt(s, f);
      cross.crossVectors(f.t, f.n);
      if (!near(f.t.length(), 1, 1e-3) || !near(f.n.length(), 1, 1e-3) || !near(f.t.dot(f.n), 0, 1e-3) || cross.distanceTo(f.b) > 1e-3) bad++;
    }
    if (bad) add('path:frames', bad + ' sampled path frames are not orthonormal');
    // placements: the counts match the data, everything sits inside the corridor, stars ride strands
    const P = L.placements;
    const placed = { rings: 0, stars: 0, motes: 0, bugs: 0 };
    let strandChecked = 0, walls = 0;
    if (Array.isArray(P) && P.length === D.repos.length) {
      const C = cfg.corridor, S = cfg.strand;
      P.forEach((pl, i) => {
        const r = D.repos[i];
        if (!pl) { add('place:missing', 'no placements', r.name); return; }
        const rings = (pl.rings || []).filter((x) => x.commits !== false);
        const motes = (pl.motes || []).filter((x) => !x.kind || x.kind === 'mote');
        const stars = pl.stars || [], bugs = pl.bugs || [];
        placed.rings += rings.length; placed.stars += stars.length; placed.motes += motes.length; placed.bugs += bugs.length;
        if (r.twist !== 'vacuous') {
          if (rings.length !== r.rings.count) add('place:rings', rings.length + ' committing rings, data ' + r.rings.count, r.name);
          if (stars.length !== r.stars) add('place:stars', stars.length + ' stars, data ' + r.stars, r.name);
          if (motes.length !== r.motes) add('place:motes', motes.length + ' motes, data ' + r.motes, r.name);
          if (bugs.length !== r.bugs) add('place:bugs', bugs.length + ' bugs, data ' + r.bugs, r.name);
        }
        for (const g of pl.rings || []) if (!(g.x >= C.xMin && g.x <= C.xMax && g.y >= C.yMin && g.y <= C.yMax)) add('place:ring', 'a ring at x ' + g.x + ', y ' + g.y + ' is outside the corridor', r.name);
        for (const g of stars) if (!(Math.abs(g.x) <= S.xMax && g.y >= S.yMin && g.y <= S.yMax)) add('place:star', 'a star at x ' + g.x + ', y ' + g.y + ' is outside x +-' + S.xMax + ', y ' + S.yMin + '..' + S.yMax, r.name);
        for (const g of pl.motes || []) if (!(g.x >= C.xMin && g.x <= C.xMax && g.y >= C.yMin && g.y <= C.yMax)) add('place:mote', 'a mote at x ' + g.x + ', y ' + g.y + ' is outside the corridor', r.name);
        if (stars.length && L.shapes && typeof L.shapes.checkStrands === 'function') {
          for (const x of L.shapes.checkStrands(stars, L.slots[i].v) || []) add(x.code || 'place:strand', x.msg || String(x), x.repo || r.name);
        }
        if (checkStrandIds(stars, r, add)) strandChecked++;
        checkWalls(pl.walls || [], r, add);
        walls += (pl.walls || []).length;
      });
      counts.reachRings = checkRingReach(D, P, add) === 0 ? 'ok' : 'issues';
    } else add('place:missing', 'PF.layout.placements does not hold ' + D.repos.length + ' slots');
    counts.strandIds = strandChecked;
    counts.walls = walls;
    if (typeof L.checkReachability === 'function') for (const x of L.checkReachability() || []) add(x.code || 'reach', x.msg || String(x), x.repo);
    // each segment's own checks
    if (typeof L.context === 'function') {
      D.repos.forEach((r, i) => {
        const def = r.role === 'hero' ? PF.get('hero', r.hero) : r.twist ? PF.get('twist', r.twist) : null;
        if (def && typeof def.selfTest === 'function') for (const x of def.selfTest(L.context(i)) || []) add(x.code || 'segment', x.msg || String(x), r.name);
      });
    }
    counts.placed = placed;
    counts.slots = L.slots.length;
  }

  // Once PF.assets.manifest is loaded (WORLD), every id must have a procgen fallback that builds an Object3D with
  // the manifest's required nodes (WORLD, js/procgen.js). 'pending' until both have landed: the manifest is null
  // before it loads, and no procgen id is registered while js/procgen.js is still the M0 stub.
  function checkModels(D, add, counts) {
    const man = PF.assets && PF.assets.manifest;
    if (!man || !man.models) { counts.models = 'pending'; return; }
    if (PF.count('procgen') === 0) { counts.models = 'pending (no procgen fallback registered yet: js/procgen.js, WORLD)'; return; }
    const ids = Object.keys(man.models);
    if (ids.length !== EXPECT.models) add('model:ids', 'data/models.json has ' + ids.length + ' ids, ASSETS 11 lists ' + EXPECT.models + ' (WORLD)');
    const none = [];
    let built = 0;
    for (const id of ids) {
      const m = man.models[id];
      const build = m && m.fallback ? PF.get('procgen', m.fallback) : null;
      if (typeof build !== 'function') { none.push(id + (m && m.fallback && m.fallback !== id ? ' (fallback "' + m.fallback + '")' : '')); continue; }
      let obj = null;
      try { obj = build(); } catch (e) { add('model:fallback', 'the procgen fallback of "' + id + '" throws: ' + ((e && e.message) || e) + ' (WORLD, js/procgen.js)'); continue; }
      if (!obj || !obj.isObject3D) { add('model:fallback', 'the procgen fallback of "' + id + '" does not return an Object3D (WORLD, js/procgen.js)'); continue; }
      built++;
      const req = (m.nodes && m.nodes.required) || [];
      const lost = req.filter((node) => !obj.getObjectByName(node));
      if (lost.length) add('model:nodes', 'the procgen fallback of "' + id + '" lacks the required node(s) ' + lost.join(', ') + ' (WORLD, js/procgen.js)');
    }
    if (none.length) add('model:fallback', none.length + ' of ' + ids.length + ' manifest ids have no PF.register(\'procgen\', id, ...) fallback (WORLD, js/procgen.js): ' + none.join(', '));
    counts.models = ids.length;
    counts.fallbacks = built;
  }

  // PF.audio.soundIds() (LOOK): the stems the event map uses. Empty means the map has not landed ('pending');
  // once it lists anything, every id must be a shipped file and every bus-driven row of GAME_DESIGN 16 must be there.
  function checkSounds(D, add, counts) {
    const ids = PF.audio && typeof PF.audio.soundIds === 'function' ? Array.from(PF.audio.soundIds() || []) : [];
    if (!ids.length) { counts.sounds = 'pending'; return; }
    const have = new Set(ids);
    for (const id of have) if (!SHIPPED_SOUNDS.has(id)) add('audio:file', 'the audio map uses "' + id + '", which is not one of the 25 shipped sounds/*.mp3 (LOOK, js/audio.js)');
    const lost = Object.keys(MAP_SOUNDS).filter((id) => !have.has(id));
    if (lost.length) add('audio:map', 'the audio map has no ' + lost.map((id) => id + '.mp3 (' + MAP_SOUNDS[id] + ')').join(', ') + ' (LOOK, js/audio.js; GAME_DESIGN 16)');
    counts.sounds = have.size;
  }

  function checkDom(D, add, counts) {
    for (const id of DOM_IDS) if (!document.getElementById(id)) add('dom:id', 'no #' + id);
    counts.dom = DOM_IDS.length;
  }

  function selfTest() {
    const issues = [];
    const counts = {};
    const add = (code, msg, repo) => issues.push(repo ? { code, msg, repo } : { code, msg });
    const D = PF.data;
    if (!D || !Array.isArray(D.repos)) {
      add('data:missing', 'PF.data is not loaded');
      return { ok: false, issues, counts };
    }
    const sections = [['data', checkData], ['timeline', checkTimeline], ['registry', checkRegistry], ['layout', checkLayout],
      ['models', checkModels], ['sounds', checkSounds], ['dom', checkDom]];
    for (const [name, fn] of sections) {
      try { fn(D, add, counts); } catch (e) { add('selftest:' + name, 'the ' + name + ' checks threw: ' + ((e && e.message) || e)); }
    }
    return { ok: issues.length === 0, issues, counts };
  }

  // ---- the module (order 99): commitAll, rendered-frame count, peak cost, the ?debug=1 overlay -------------------
  // The overlay (?debug=1 only): two lines of plain text at the right, just under the top HUD band (clear of the
  // card, the readouts and the ring zone's centre), never taking input.
  //   fps 58.3  calls 64/110  tris 123,456  dpr 1.50  high
  //   play  t 123.45 x1  s 5,678.9  #22 toaster  II  peak 71
  function buildOverlay() {
    const el = document.createElement('pre');
    el.id = 'pf-debug';
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, {
      position: 'fixed', right: 'calc(6px + env(safe-area-inset-right))', top: 'calc(70px + env(safe-area-inset-top))',
      maxWidth: 'calc(100vw - 12px)', overflow: 'hidden',
      margin: '0', padding: '4px 7px', zIndex: '50', font: '12px/1.4 ui-monospace, Menlo, Consolas, monospace',
      color: '#fbf7ee', background: 'rgba(29,26,24,0.72)', borderRadius: '6px', pointerEvents: 'none', whiteSpace: 'pre',
    });
    const line1 = document.createElement('span');
    const calls = document.createElement('span');
    const line1b = document.createElement('span');
    const tris = document.createElement('span');
    const line1c = document.createElement('span');
    const line2 = document.createElement('span');
    el.append(line1, calls, line1b, tris, line1c, document.createTextNode('\n'), line2);
    el._parts = { line1, calls, line1b, tris, line1c, line2 };
    document.body.appendChild(el);
    return el;
  }

  function paintOverlay() {
    const st = state();
    const parts = overlay._parts;
    const cap = hardCap();
    const fmt = PF.util.fmtInt;
    parts.line1.textContent = 'fps ' + (headless ? '-' : st.fps.toFixed(1)) + '  calls ';
    parts.calls.textContent = st.calls + '/' + cap;
    parts.calls.style.color = st.calls > cap ? '#ff8a8a' : '';
    parts.line1b.textContent = '  tris ';
    parts.tris.textContent = fmt(st.triangles);
    parts.tris.style.color = st.triangles > triBudget() ? '#ffc46b' : '';   // over the tier's triangle budget
    parts.line1c.textContent = '  dpr ' + st.dpr.toFixed(2) + '  ' + (st.quality || '-');
    parts.line2.textContent = st.phase + (headless ? ' (headless)' : '') + '  t ' + st.t.toFixed(2) + ' x' + PF.time.scale +
      '  s ' + st.s.toFixed(1) + '  #' + st.slot + ' ' + (st.repo || '-') + '  ' + (st.era || '-') + '  peak ' + peakStats.calls;
  }

  PF.register('module', 'debug', {
    order: 99,
    init() { if (PF.params.debug && !overlay) overlay = buildOverlay(); },
    runStart() { commitCursor = 0; hudAcc = 0; },
    reset(cp) { if (layoutReady() && cp) commitCursor = PF.layout.slotAt(cp.s); },
    step() {
      if (!flags.commitAll || !PF.run.state.active || !layoutReady()) return;
      const slots = PF.layout.slots;
      const s = PF.player.s;
      while (commitCursor < slots.length && slots[commitCursor].s0 <= s) { PF.run.commit(slots[commitCursor].repo); commitCursor++; }
    },
    frame(dt) {
      rendered++;
      samplePeak();
      if (waiters.length) {
        const keep = [];
        for (const w of waiters) { if (rendered >= w.until) w.resolve(PF.time.frame); else keep.push(w); }
        waiters = keep;
      }
      if (overlay) {
        overlayAcc += dt;
        if (overlayAcc >= 0.25) { overlayAcc = 0; paintOverlay(); }
      }
    },
  });
}());
