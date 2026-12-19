/* Proof of Flight · js/run.js · owner CORE · run state, scoring, streak, pips, sorry, grade, rollback, snapshot · public API: PF.run */
(function () {
  'use strict';

  // Scoring contract: run.js scores stars, motes, set-piece tokens, bugs, exploits
  // and rings itself from the bus events star:catch, mote:catch, bug:pop, ring:thread and ring:miss.
  // Emitters only emit; they never call award() for those. award(kind, base) is for set-piece points
  // ('hero' from ctx.hero.result, or any kind with an explicit base). commit() and miss() are idempotent,
  // so rings.js may call them directly as well as emitting its events.

  const cfg = PF.cfg;
  const FAIL_DELAY = 0.6;          // 0.2x slow motion before the 0-pip dialog (GAME_DESIGN 11), game time
  const FAIL_SLOW = 0.2;
  const SHIELD_SEC = 30;
  const TURBINE_SCORE = 1.25;
  const MODES = ['normal', 'turbine', 'era'];
  const GRADES = [[57, 'Model-checked'], [48, 'Fuzzed'], [32, 'Tested'], [0, 'Unaudited']];
  const STREAK_KINDS = { star: 1, mote: 1, token: 1, ring: 1, ringExtra: 1, bug: 1, exploit: 1 };
  const BOOST_FILL = { star: cfg.boost.star, mote: cfg.boost.mote, token: cfg.boost.mote, ring: cfg.boost.ring, ringExtra: cfg.boost.ring };
  const MAX_CAP = 1 << cfg.tiers.length;   // x32

  let byName = new Map();
  let frozen = false;        // zone streakFrozen at the player's s (mesos vfork), read once per step
  let assistUsed = false;    // Assist was on at some point of this run: the end panel's flag (GAME_DESIGN 15.5, 19)
  let quarantine = false;    // zone quarantine at the player's s (percolator-prog)
  let final = null;          // the result of a finished run

  // PF.run.state is read-only outside run.js.
  const state = {
    phase: 'boot', mode: 'normal', t: 0, score: 0, streak: 0, tier: 0, mult: 1, multCap: MAX_CAP, pips: cfg.pips,
    sorry: [], admitted: [], committed: new Set(), axioms: [], starsRun: new Uint8Array(0), motes: 0,
    heroResults: {}, gun: { family: 'spec', level: 1 }, grants: { shield: 0, fraudProof: 0 }, flags: {},
    era: null, checkpoint: null,
    // additions: live flags and counters for the HUD, the end panel and the tests
    active: false, startEra: null, stars: 0, tokens: 0, bugsPopped: 0, exploitsPopped: 0, ringsThreaded: 0,
    latched: 0, failing: null, failAt: 0, failedRepo: null, rollbacks: 0, assist: false, newCodex: [],
  };

  // ---- helpers ------------------------------------------------------------------------------------
  const clamp = PF.util.clamp;
  const num = (v, d) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : d);
  const strings = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
  const unique = (a) => Array.from(new Set(a));

  function repoOf(x) {
    if (!x) return null;
    if (typeof x === 'string') return byName.get(x) || null;
    if (typeof x === 'object' && x.name) return byName.get(x.name) || x;
    if (typeof x === 'number' && PF.data && PF.data.repos[x]) return PF.data.repos[x];
    return null;
  }
  function nameOf(x) { const r = repoOf(x); return r ? r.name : (typeof x === 'string' ? x : null); }
  function slotRepo() {
    const L = PF.layout, p = PF.player;
    if (!L || !L.slots || !L.slots.length || !p) return null;
    const i = L.slotAt(p.s);
    const slot = L.slots[i];
    return slot ? slot.repo : null;
  }
  function starsOf(repo) {
    let n = 0;
    const a = state.starsRun, end = Math.min(a.length, repo.starBase + repo.stars);
    for (let i = repo.starBase; i < end; i++) n += a[i];
    return n;
  }
  function emit(name, payload) { PF.bus.emit(name, payload); }

  // ---- streak, tiers and the lockout multiplier -----------------------------------------------------
  function updateTier(silent) {
    const tiers = cfg.tiers;
    let tier = 0;
    while (tier < tiers.length && state.streak >= tiers[tier]) tier++;
    const prev = state.tier;
    state.tier = tier;
    state.mult = Math.min(1 << tier, state.multCap);
    if (tier > prev && !silent) emit('streak:tier', { tier, mult: state.mult });
  }
  function updateCap() {   // every 2 latched exploits lower the cap one tier, minimum x1 (GAME_DESIGN 13)
    state.multCap = Math.max(1, MAX_CAP >> Math.floor(state.latched / 2));
    state.mult = Math.min(1 << state.tier, state.multCap);
  }
  function streakAdd(n) {
    if (!state.active || frozen) return state.streak;
    state.streak = Math.max(0, state.streak + (Math.round(Number(n)) || 0));
    updateTier(false);
    return state.streak;
  }
  function resetStreak(cause) {
    if (frozen || state.streak === 0) return;
    state.streak = 0;
    updateTier(true);
    emit('streak:reset', { cause: cause || 'sorry' });
  }

  // ---- points ---------------------------------------------------------------------------------------
  // Applies the multiplier and the boost (x2 while boosting; the meter fill for pickups and rings);
  // adds 1 to the streak for stars, motes, tokens, bugs, exploits and rings, first. Returns the points.
  function award(kind, base) {
    if (!state.active) return 0;
    let pts = base !== undefined && base !== null ? Number(base) || 0
      : cfg.points[kind] !== undefined ? cfg.points[kind] : kind === 'token' ? cfg.points.mote : 0;
    if (STREAK_KINDS[kind]) streakAdd(1);
    const p = PF.player;
    const fill = BOOST_FILL[kind];
    if (fill && p && typeof p.fillBoost === 'function') p.fillBoost(fill);
    pts = Math.round(pts * state.mult * (p && p.boosting ? 2 : 1) * (state.mode === 'turbine' ? TURBINE_SCORE : 1));
    state.score += pts;
    return pts;
  }

  function markCommitted(name) {
    state.committed.add(name);
    const k = state.axioms.indexOf(name);
    if (k >= 0) state.axioms.splice(k, 1);
    PF.save.codexBest(name, { committed: true });
  }

  function commit(repo) {
    const name = nameOf(repo);
    if (!state.active || !name || state.committed.has(name)) return 0;
    markCommitted(name);
    return award('ring');
  }

  function miss(repo) {
    const name = nameOf(repo);
    if (!state.active || !name || state.committed.has(name) || state.axioms.indexOf(name) >= 0) return false;
    state.axioms.push(name);
    resetStreak('miss');
    return true;
  }

  function grant(kind) {
    if (!state.active) return false;
    if (kind === 'shield') state.grants.shield = PF.time.t + SHIELD_SEC;
    else if (kind === 'fraudProof') state.grants.fraudProof = 1;
    else return false;
    emit('grant', { kind });
    return true;
  }

  function setFlag(key, value) { if (typeof key === 'string' && key) state.flags[key] = value; }

  // ---- sorry, pips and the 0-pip flow -----------------------------------------------------------------
  function setPipsRaw(n) {
    const v = clamp(Math.round(n), 0, cfg.pips);
    if (v !== state.pips) { state.pips = v; emit('pips:change', { pips: v }); }
  }

  // opts.force (debug and tests): ignore stun, invulnerability and the shield.
  function sorry(cause, repo, opts) {
    if (!state.active || state.failing || PF.phase === 'failed' || PF.phase === 'end') return false;
    const force = !!(opts && opts.force);
    if (!force) {
      if (PF.debug && PF.debug.flags && PF.debug.flags.invulnerable) return false;
      const p = PF.player;
      if (p && typeof p.isInvulnerable === 'function' && p.isInvulnerable()) return false;
      if (state.grants.shield > PF.time.t) {          // the options put-spread shield absorbs it, unlogged
        state.grants.shield = 0;
        emit('grant', { kind: 'shield', used: true });
        return false;
      }
    }
    const r = repoOf(repo) || slotRepo();
    const name = r ? r.name : nameOf(repo);
    state.sorry.push(name);
    if (!quarantine) resetStreak(cause || 'sorry');
    if (PF.player && typeof PF.player.stun === 'function') PF.player.stun();
    emit('player:sorry', { repo: name, cause: cause || 'hit' });
    setPipsRaw(state.pips - 1);
    if (state.pips <= 0) fail(name);
    return true;
  }

  function fail(name) {
    if (state.grants.fraudProof) {   // solana-improvement-documents: re-run and overturn it, once
      state.grants.fraudProof = 0;
      setPipsRaw(1);
      PF.ui.toast('fraud proof: re-run and overturned');
      emit('grant', { kind: 'fraudProof', used: true });
      return;
    }
    state.failing = name || nameOf(slotRepo()) || null;
    state.failAt = PF.time.t + FAIL_DELAY;
    PF.fx.slowmo(FAIL_SLOW, FAIL_DELAY);
  }

  function openFailed() {
    const name = state.failing;
    state.failing = null;
    state.failedRepo = name;
    PF.boot.setPhase('failed');
    PF.ui.menus.failed(repoOf(name));           // the dialog first: a run:failed handler may admit at once
    emit('run:failed', { repo: name });
  }

  // debug and tests: set the pips; 0 starts the failure flow (fraud proof first)
  function setPips(n) {
    if (!state.active) return;
    setPipsRaw(n);
    if (state.pips === 0 && !state.failing && PF.phase !== 'failed') fail(nameOf(slotRepo()));
  }

  // ---- checkpoints, rollback and admit -----------------------------------------------------------------
  function capture() {
    return {
      score: state.score, streak: state.streak, pips: state.pips,
      sorry: state.sorry.slice(), admitted: state.admitted.slice(), committed: new Set(state.committed),
      axioms: state.axioms.slice(), starsRun: state.starsRun.slice(), stars: state.stars, motes: state.motes,
      tokens: state.tokens, bugsPopped: state.bugsPopped, exploitsPopped: state.exploitsPopped,
      ringsThreaded: state.ringsThreaded, heroResults: copyResults(state.heroResults),
      gun: Object.assign({}, state.gun), grants: Object.assign({}, state.grants), flags: Object.assign({}, state.flags),
    };
  }
  function apply(saved) {
    state.score = saved.score; state.streak = saved.streak; state.pips = saved.pips;
    state.sorry = saved.sorry.slice(); state.admitted = saved.admitted.slice();
    state.committed = new Set(saved.committed); state.axioms = saved.axioms.slice();
    state.starsRun = saved.starsRun.slice(); state.stars = saved.stars; state.motes = saved.motes;
    state.tokens = saved.tokens; state.bugsPopped = saved.bugsPopped; state.exploitsPopped = saved.exploitsPopped;
    state.ringsThreaded = saved.ringsThreaded; state.heroResults = copyResults(saved.heroResults);
    state.gun = Object.assign({}, saved.gun); state.grants = Object.assign({}, saved.grants);
    state.flags = Object.assign({}, saved.flags);
    state.latched = 0;                               // rollback clears latched exploits
    state.multCap = MAX_CAP;
    updateTier(true);
  }
  function copyResults(o) {
    const out = {};
    for (const k of Object.keys(o || {})) out[k] = Object.assign({}, o[k]);
    return out;
  }

  // Taken at every era gate (run.js listens to gate:era) and at the start of a run.
  function checkpoint(era) {
    if (!state.active) return null;
    const p = PF.player || {};
    state.checkpoint = {
      era: era || state.era, s: num(p.s, 0), x: num(p.x, cfg.start.x), y: num(p.y, cfg.start.y), t: PF.time.t,
      gun: Object.assign({}, state.gun), boost: num(p.boostMeter, cfg.boost.start), saved: capture(),
    };
    return state.checkpoint;
  }

  // What every module's reset(checkpoint) hook receives (a superset of ARCHITECTURE 5's {era, s}).
  function resetArg(cp) {
    return { era: cp.era, s: cp.s, x: cp.x, y: cp.y, gun: Object.assign({}, cp.gun), boost: cp.boost };
  }

  function rollback() {
    const cp = state.checkpoint;
    if (!state.active || !cp) return false;
    apply(cp.saved);
    state.failing = null;
    state.failedRepo = null;
    state.rollbacks++;
    const arg = resetArg(cp);
    if (PF.player && typeof PF.player.teleport === 'function') PF.player.teleport(cp.s, cp.x, cp.y);
    PF.boot.callAll('reset', arg);
    PF.boot.setPhase('play');
    emit('pips:change', { pips: state.pips });
    emit('run:rollback', { era: cp.era, s: cp.s });
    return true;
  }

  function admit() {
    if (!state.active || (PF.phase !== 'failed' && !state.failing)) return false;
    const name = state.failedRepo || state.failing || nameOf(slotRepo());
    state.failing = null;
    state.failedRepo = null;
    if (name && state.admitted.indexOf(name) < 0) state.admitted.push(name);
    if (name) PF.save.codexBest(name, { admittedEver: true });
    setPipsRaw(cfg.pips);
    if (PF.phase === 'failed') PF.boot.setPhase('play');
    emit('run:admit', { repo: name });
    return true;
  }

  // ---- grade and result -----------------------------------------------------------------------------------
  function committedCount() {
    const repos = PF.data ? PF.data.repos : [];
    let n = 0;
    for (const r of repos) if (state.committed.has(r.name) || r.rings.count === 0) n++;   // tcp_metrics always counts
    return n;
  }
  function grade() {
    const total = PF.data ? PF.data.repos.length : 0;
    const n = committedCount();
    const qed = state.sorry.length === 0 && state.admitted.length === 0;
    let name = GRADES.find((g) => n >= g[0])[1];
    if (total && n >= total && qed) name = 'Formally verified';
    return { name, committedCount: n, qed };
  }

  function result() {
    if (final) return final;
    const g = grade();
    const repos = PF.data ? PF.data.repos : [];
    const sorryRepos = unique(state.sorry.filter(Boolean));
    const holeRepos = unique(sorryRepos.concat(state.admitted));
    const bests = PF.save.get('bests') || {};
    const best = state.mode === 'turbine' ? (bests.turbine || {}) : bests;
    const eligible = state.mode !== 'era';
    let sky = 0;
    try { sky = PF.pickups && PF.pickups.sky ? PF.pickups.sky.count() || 0 : 0; } catch (e) { sky = 0; }
    return {
      mode: state.mode, era: state.startEra, score: state.score, grade: g.name, qed: g.qed,
      perfect: g.qed && state.axioms.length === 0,
      committedCount: g.committedCount, total: repos.length, committed: Array.from(state.committed),
      sorry: state.sorry.length, sorryRepos, holes: holeRepos.length, holeRepos,
      admitted: state.admitted.slice(), axioms: state.axioms.slice(),
      vacuous: repos.filter((r) => r.rings.count === 0).map((r) => r.name),
      stars: state.stars, starsTotal: PF.data ? PF.data.totals.stars : 0, sky,
      motes: state.motes, tokens: state.tokens, bugs: state.bugsPopped, exploits: state.exploitsPopped,
      rings: state.ringsThreaded, heroResults: copyResults(state.heroResults), assist: assistUsed,
      rollbacks: state.rollbacks, t: PF.time.t, best: best.score || 0,
      newBest: eligible && state.score > (best.score || 0), eligible, newCodex: state.newCodex.slice(),
      from: repos.length ? repos[0].timeline.date : null, to: PF.data ? PF.data.listingDate : null,
    };
  }

  function persist(res) {
    const save = PF.save;
    if (res.eligible) {
      const bests = save.get('bests');
      const slot = state.mode === 'turbine' ? bests.turbine : bests;
      if (res.score > (slot.score || 0)) {
        Object.assign(slot, { score: res.score, grade: res.grade, qed: res.qed, rings: res.committedCount, stars: res.stars });
      }
      save.set('bests', bests);
    }
    save.set('runs', (save.get('runs') || 0) + 1);
    const unlocks = save.get('unlocks') || {};
    unlocks.turbine = true;
    unlocks.eras = true;
    save.set('unlocks', unlocks);
    for (const r of PF.data.repos) { const n = starsOf(r); if (n) save.codexBest(r.name, { starsBest: n }); }
  }

  // The ending emits ending:done; run.js then closes the run, saves and emits run:end. The ending
  // (not run.js) asks UI for the end panel with PF.ui.menus.end(PF.run.result()).
  function finish() {
    if (!state.active) return null;
    const res = result();
    persist(res);
    final = res;
    state.active = false;
    state.failing = null;
    PF.boot.setPhase('end');
    emit('run:end', { result: res });
    return res;
  }

  // ---- starting, restarting and quitting -----------------------------------------------------------------
  function freshState(mode, era) {
    const stars = PF.data ? PF.data.totals.stars : 0;
    Object.assign(state, {
      mode, t: 0, score: 0, streak: 0, tier: 0, mult: 1, multCap: MAX_CAP, pips: cfg.pips,
      sorry: [], admitted: [], committed: new Set(), axioms: [], starsRun: new Uint8Array(stars), motes: 0,
      heroResults: {}, gun: { family: 'spec', level: 1 }, grants: { shield: 0, fraudProof: 0 }, flags: {},
      era: null, checkpoint: null, active: true, startEra: era, stars: 0, tokens: 0, bugsPopped: 0,
      exploitsPopped: 0, ringsThreaded: 0, latched: 0, failing: null, failAt: 0, failedRepo: null,
      rollbacks: 0, assist: !!PF.settings.assist, newCodex: [],
    });
    frozen = false;
    quarantine = false;
    assistUsed = state.assist;
    final = null;
  }

  let lastOpts = { mode: 'normal' };

  function begin(opts, restoring) {
    if (!PF.data || !PF.boot || !PF.boot.ready) return false;
    const o = opts || {};
    const mode = MODES.indexOf(o.mode) >= 0 ? o.mode : 'normal';
    const era = mode === 'era' && o.era ? o.era : null;
    lastOpts = { mode, era };
    freshState(mode, era);
    PF.time.t = 0;
    PF.boot.callAll('runStart', { mode, era });
    const L = PF.layout;
    state.era = era || (L && L.slots && L.slots.length ? L.eraAt(PF.player.s) : null) || PF.data.eras[0].id;
    checkpoint(state.era);
    PF.boot.setPhase(restoring ? 'play' : 'dive');
    emit('run:start', { mode, era });
    return true;
  }

  // The one way to start a run: Start, Replay, Restart, Turbine mode and Era select all call it.
  function start(opts) { return begin(opts, false); }
  function restart() { return begin(lastOpts, false); }
  function quit() {
    state.active = false;
    state.failing = null;
    if (PF.phase !== 'title') PF.boot.setPhase('title');
    if (PF.camera && typeof PF.camera.set === 'function') PF.camera.set('title');
  }

  // ---- live state for claude.hot (GAME_DESIGN 20): plain JSON, no side effects, well under 1 ms ---------------
  const b64 = (bits) => PF.util.base64FromBits(bits);
  function packSaved(s) {
    return Object.assign({}, s, { committed: Array.from(s.committed), starsRun: b64(s.starsRun) });
  }
  function unpackSaved(s, nStars) {
    return {
      score: num(s.score, 0), streak: num(s.streak, 0), pips: clamp(num(s.pips, cfg.pips), 1, cfg.pips),
      sorry: strings(s.sorry), admitted: strings(s.admitted), committed: new Set(strings(s.committed)),
      axioms: strings(s.axioms), starsRun: PF.util.bitsFromBase64(s.starsRun, nStars), stars: num(s.stars, 0),
      motes: num(s.motes, 0), tokens: num(s.tokens, 0), bugsPopped: num(s.bugsPopped, 0),
      exploitsPopped: num(s.exploitsPopped, 0), ringsThreaded: num(s.ringsThreaded, 0),
      heroResults: s.heroResults && typeof s.heroResults === 'object' ? s.heroResults : {},
      gun: s.gun && s.gun.family ? s.gun : { family: 'spec', level: 1 },
      grants: Object.assign({ shield: 0, fraudProof: 0 }, s.grants), flags: Object.assign({}, s.flags),
    };
  }

  function snapshot() {
    if (!state.active || !PF.data) return { v: 1, phase: PF.phase };
    const p = PF.player || {};
    const cp = state.checkpoint;
    return {
      v: 1, phase: PF.phase, mode: state.mode, startEra: state.startEra,
      s: num(p.s, 0), x: num(p.x, cfg.start.x), y: num(p.y, cfg.start.y), t: PF.time.t,
      score: state.score, streak: state.streak, pips: state.pips,
      sorry: state.sorry.slice(), admitted: state.admitted.slice(), committed: Array.from(state.committed),
      axioms: state.axioms.slice(), stars: b64(state.starsRun), boost: num(p.boostMeter, 0),
      gun: Object.assign({}, state.gun), flags: Object.assign({}, state.flags), era: state.era,
      settings: Object.assign({}, PF.save.get('settings')),
      motes: state.motes, tokens: state.tokens, grants: Object.assign({}, state.grants),
      heroResults: copyResults(state.heroResults), assist: assistUsed,
      checkpoint: cp ? { era: cp.era, s: cp.s, x: cp.x, y: cp.y, t: cp.t, gun: Object.assign({}, cp.gun), boost: cp.boost, saved: packSaved(cp.saved) } : null,
    };
  }

  // Reopens a run from a snapshot (boot then sets phase 'pause'). Inside a hero it resumes 40 m before s0.
  function restore(j) {
    if (!j || j.v !== 1 || !PF.data) return false;
    if (j.settings && typeof j.settings === 'object') {
      for (const k of Object.keys(j.settings)) if (PF.save.setting(k) !== j.settings[k]) PF.save.setSetting(k, j.settings[k]);
    }
    if (!begin({ mode: j.mode, era: j.startEra }, true)) return false;
    if (j.assist === true) assistUsed = true;
    const L = PF.layout;
    let s = Math.max(0, num(j.s, 0));
    if (L && L.slots && L.slots.length) {
      const slot = L.slots[L.slotAt(s)];
      if (slot && slot.repo && slot.repo.role === 'hero' && s >= slot.s0 && s < slot.s1) s = Math.max(0, slot.s0 - 40);
    }
    const x = clamp(num(j.x, cfg.start.x), cfg.corridor.xMin, cfg.corridor.xMax);
    const y = clamp(num(j.y, cfg.start.y), cfg.corridor.yMin, cfg.corridor.yMax);
    const nStars = PF.data.totals.stars;
    const saved = unpackSaved(Object.assign({}, j, { starsRun: j.stars, stars: 0 }), nStars);
    saved.stars = saved.starsRun.reduce((a, b) => a + b, 0);   // the snapshot's stars field is the bitset
    apply(saved);
    state.era = typeof j.era === 'string' ? j.era : state.era;
    PF.time.t = Math.max(0, num(j.t, 0));
    const c = j.checkpoint;
    state.checkpoint = c && c.saved
      ? { era: c.era, s: num(c.s, 0), x: num(c.x, cfg.start.x), y: num(c.y, cfg.start.y), t: num(c.t, 0),
        gun: Object.assign({ family: 'spec', level: 1 }, c.gun), boost: num(c.boost, cfg.boost.start), saved: unpackSaved(c.saved, nStars) }
      : null;
    const arg = { era: state.era, s, x, y, gun: Object.assign({}, state.gun), boost: clamp(num(j.boost, 0), 0, 1) };
    if (PF.player && typeof PF.player.teleport === 'function') PF.player.teleport(s, x, y);
    PF.boot.callAll('reset', arg);
    if (!state.checkpoint) checkpoint(state.era);
    if (PF.camera && typeof PF.camera.set === 'function') PF.camera.set('chase', { snap: true });
    emit('pips:change', { pips: state.pips });
    return true;
  }

  // ---- bus handlers ----------------------------------------------------------------------------------------------
  function onStar(p) {
    if (!state.active) return;
    const id = p.id | 0;
    if (id >= 0 && id < state.starsRun.length && !state.starsRun[id]) { state.starsRun[id] = 1; state.stars++; }
    award('star');
  }
  function onMote(p) {
    if (!state.active) return;
    if (p.kind === 'frame' || p.kind === 'shred') { state.tokens++; award('token'); } else { state.motes++; award('mote'); }
  }
  function onBugPop(p) {
    if (!state.active) return;
    if (p.exploit) { state.exploitsPopped++; award('exploit'); } else { state.bugsPopped++; award('bug'); }
  }
  function onRing(p) {
    if (!state.active) return;
    state.ringsThreaded++;
    PF.save.set('hello', (Number(PF.save.get('hello')) || 0) + 1);
    if (p.first) commit(p.repo); else award('ringExtra');
  }
  function onRepoEnter(p) {
    const r = repoOf(p.repo);
    if (!state.active || !r) return;
    const cur = PF.save.codexBest(r.name, null);
    if (!cur.seen && state.newCodex.indexOf(r.name) < 0) state.newCodex.push(r.name);
    PF.save.codexBest(r.name, { seen: true });
    if (r.rings.count === 0 && !state.committed.has(r.name)) markCommitted(r.name);   // vacuous: it commits itself
  }
  function onRepoExit(p) {
    const r = repoOf(p.repo);
    if (!state.active || !r) return;
    const n = starsOf(r);
    if (n) PF.save.codexBest(r.name, { starsBest: n });
  }

  function init() {
    byName = new Map(PF.data.repos.map((r) => [r.name, r]));
    state.starsRun = new Uint8Array(PF.data.totals.stars);
    const on = PF.bus.on;
    on('star:catch', onStar);
    on('mote:catch', onMote);
    on('bug:pop', onBugPop);
    on('ring:thread', onRing);
    on('ring:miss', (p) => miss(p.repo));
    on('hero:result', (p) => { if (state.active && p.hero) state.heroResults[p.hero] = { success: !!p.success, label: p.label || null }; });
    on('gun:swap', (p) => { if (p.family) state.gun = { family: p.family, level: p.level | 0 || 1 }; });
    on('exploit:latch', (p) => { state.latched = Math.max(0, p.count | 0); updateCap(); });
    on('seal:sweep', () => { state.latched = 0; updateCap(); });
    on('gate:era', (p) => { if (!state.active) return; setPipsRaw(cfg.pips); checkpoint(p.era); });
    on('repo:enter', onRepoEnter);
    on('repo:exit', onRepoExit);
    on('ending:done', finish);
    // Assist follows the live setting (speed 0.85x and bugs 0.6x read state.assist); once on, the run is flagged
    on('settings:change', (p) => {
      if (!p || p.key !== 'assist') return;
      state.assist = !!p.value;
      if (state.active && state.assist) assistUsed = true;
    });
    on('phase:change', (p) => {
      state.phase = p.to;
      if (p.to === 'title') { state.active = false; state.failing = null; }
    });
  }

  function step() {
    if (!state.active) return;
    state.t = PF.time.t;
    const p = PF.player;
    const z = PF.collide.zoneMods(p.s);
    frozen = !!(z && z.streakFrozen);
    quarantine = !!(z && z.quarantine);
    const L = PF.layout;
    if (L && L.slots && L.slots.length) {
      const era = L.eraAt(p.s);
      if (era) state.era = era;
    }
    if (state.grants.shield && state.grants.shield <= PF.time.t) state.grants.shield = 0;
    if (state.failing && PF.time.t >= state.failAt) openFailed();
  }

  PF.run = {
    state,
    start, restart, quit,
    award, commit, miss, sorry, streakAdd, grant, checkpoint, rollback, admit, grade, result,
    snapshot, restore,
    setPips, setFlag,
  };

  PF.register('module', 'run', { order: 50, init, step, reset() {}, dispose() {} });
}());
