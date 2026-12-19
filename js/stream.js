/* Proof of Flight · js/stream.js · owner PATH · slot lifecycle (build/enter/update/exit), repo/year/era events · public API: PF.stream */
(function () {
  'use strict';
  // Every slot (63) and the tip ('__tip', index 63) is a segment with one ctx (ARCHITECTURE 12). Three windows:
  //  - the visual window (per quality tier, GAME_DESIGN 18: High -150..+900 m, Medium -120..+700, Low -100..+520):
  //    twists build when their slot enters it and dispose when it leaves; heroes (prebuilt at boot, hidden) are
  //    shown; PF.landmarks.buildSlot(i) / clearSlot(i) follow it. Visual only, so the tier never changes the sim;
  //  - the spawn window (fixed, s0 - 900): the slot's static placements are spawned into PF.rings, PF.pickups,
  //    PF.bugs, PF.collide and PF.fx labels; everything a pass spawned is released at exit or reset;
  //  - the pass: enter(ctx) at s0 - 60, update(ctx, dt) each step to s1 + 40, then exit(ctx).
  // Events (ARCHITECTURE 13) fire as the player crosses their marks: repo:approach (2.0 s before the first ring),
  // repo:enter and hero:start at s0, hero:result (if the hero never called ctx.hero.result), hero:end and
  // repo:exit at s1, year:pass at a year gate's midpoint, gate:era at an era gate's s0 and era:enter at its s1.

  const SPAWN_AHEAD = 900;
  const ENTER = 60, EXIT = 40, APPROACH_SEC = 2.0;
  const WINDOW = { high: [150, 900], medium: [120, 700], low: [100, 520] };
  const RANK = { exit: 0, 'gate:era': 1, 'era:enter': 2, 'year:pass': 3, approach: 4, enter: 5 };

  let segs = [];
  let marks = [];
  let cursor = 0;
  let ready = false;
  const errors = new Set();

  const emptyPlaced = () => ({ rings: [], stars: [], motes: [], bugs: [], walls: [], hazards: [], zones: [], wells: [], labels: [] });
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const inert = (extra) => Object.assign({ id: 0, alive: false, caught: false, threaded: false, hits: 0, remove() {} }, extra || {});

  function defOf(repo) {
    if (!repo) return PF.get('hero', '__tip') || null;
    if (repo.role === 'hero') return PF.get('hero', repo.hero) || null;
    if (PF.twists && typeof PF.twists.forRepo === 'function') return PF.twists.forRepo(repo) || null;
    return repo.twist ? PF.get('twist', repo.twist) || null : null;
  }

  // Segment hooks are guarded: an error is reported once (console.error, so tests see it) and that segment's
  // code is switched off; the road, its placements and its events go on (its fallback is the basic layout).
  function call(seg, hook, a, b, c) {
    const def = seg.def;
    if (!def || seg.broken || typeof def[hook] !== 'function' || !seg.ctx) return undefined;
    try {
      return def[hook](seg.ctx, a, b, c);
    } catch (e) {
      seg.broken = true;
      const key = seg.name + ':' + hook;
      if (!errors.has(key)) { errors.add(key); console.error('PF.stream: ' + hook + '() of segment "' + seg.name + '" threw; its code is off for this session:', e); }
      return undefined;
    }
  }

  // Calls into other owners' modules (pools, landmarks) are guarded the same way: one console.error per kind,
  // and the stream (order 25) never takes the modules after it down with it.
  function safe(label, fn) {
    try {
      return fn();
    } catch (e) {
      if (!errors.has(label)) { errors.add(label); console.error('PF.stream: ' + label + ' threw:', e); }
      return undefined;
    }
  }

  // ---- segments --------------------------------------------------------------------------------------------
  function makeSeg(slot, index) {
    const repo = slot.repo;
    const def = defOf(repo);
    return {
      index, slot, repo, def, name: repo ? repo.name : '__tip',
      hero: !!(repo && repo.role === 'hero'), heroId: repo && repo.role === 'hero' ? repo.hero : null,
      prebuilt: !repo || repo.role === 'hero' || !!(def && def.prebuild === true),
      placement: repo ? PF.layout.placements[index] : PF.layout.tip.placement,
      ctx: null, built: false, building: false, broken: false, visible: false, landmark: false,
      spawned: false, entered: false, exited: false, repoEntered: false, repoExited: false, heroStarted: false, heroEnded: false, resulted: false,
      placed: emptyPlaced(), extras: [], readouts: new Set(),
    };
  }

  function tauOf(seg) { return (PF.player.s - seg.slot.s0) / seg.slot.v; }

  function absS(seg, o) { return Number.isFinite(o.s) ? o.s : seg.slot.s0 + num(o.ds, 0) * seg.slot.v; }

  // ctx.ui: PF.ui with hud.readout tracked, so the stream can clear a segment's readouts at exit
  function uiFor(seg) {
    const readout = (key, text) => {
      if (text === null || text === undefined) seg.readouts.delete(key); else seg.readouts.add(key);
      const hud = PF.ui && PF.ui.hud;
      return hud && typeof hud.readout === 'function' ? hud.readout(key, text) : undefined;
    };
    // bound methods are cached per (object, function), so reading ctx.ui.* in update allocates nothing
    const bound = new WeakMap();
    const bind = (obj, fn) => {
      let m = bound.get(fn);
      if (!m || m.obj !== obj) { m = { obj, f: fn.bind(obj) }; bound.set(fn, m); }
      return m.f;
    };
    const hudProxy = new Proxy({}, {
      get(t, k) {
        if (k === 'readout') return readout;
        const hud = PF.ui && PF.ui.hud;
        const v = hud ? hud[k] : undefined;
        return typeof v === 'function' ? bind(hud, v) : v;
      },
    });
    return new Proxy({}, {
      get(t, k) {
        if (k === 'hud') return hudProxy;
        const v = PF.ui ? PF.ui[k] : undefined;
        return typeof v === 'function' ? bind(PF.ui, v) : v;
      },
    });
  }

  function makeCtx(seg) {
    const slot = seg.slot;
    const root = new THREE.Group();
    root.name = 'segment:' + seg.name;
    root.visible = !seg.prebuilt;
    const roots = PF.render && PF.render.roots;
    const parent = roots ? (seg.prebuilt ? roots.hero : roots.world) : null;
    if (parent) parent.add(root);
    const ctx = {
      repo: seg.repo, slot, index: seg.index, name: seg.name,
      rng: PF.rng(PF.seedFor(seg.name, 2)),
      root, built: {}, local: {},
      time: { segT: 0, tau: tauOf(seg) },
      sAt: (sec) => slot.s0 + sec * slot.v,
      ds: (sec) => sec * slot.v,
      tauAt: (s) => (s - slot.s0) / slot.v,
      get player() { return PF.player; }, get run() { return PF.run; }, get path() { return PF.path; },
      get assets() { return PF.assets; }, get fx() { return PF.fx; }, get audio() { return PF.audio; },
      get camera() { return PF.camera; }, get bus() { return PF.bus; }, get layout() { return PF.layout; },
      ui: uiFor(seg), cfg: PF.cfg,
      reduceMotion: () => !!PF.settings.reduceMotion,
      quality: () => (PF.render && PF.render.quality) || 'high',
      spawn: spawnApi(seg),
      hero: { result: (success, label) => heroResult(seg, success, label), get done() { return seg.resulted; } },
      placed: seg.placed,
      get placement() { return seg.placement; },   // the slot's absolute static placements (read-only)
      readout: (key, text) => ctx.ui.hud.readout(key, text),
      get passed() { return seg.exited; },
    };
    return ctx;
  }

  function ensureBuilt(seg) {
    if (seg.built) return seg.ctx;
    seg.ctx = makeCtx(seg);
    seg.built = true;
    seg.building = true;
    call(seg, 'build');
    seg.building = false;
    return seg.ctx;
  }

  function disposeSeg(seg) {
    if (!seg.built || seg.prebuilt) return;
    if (seg.entered && !seg.exited) exitSeg(seg);
    call(seg, 'dispose');
    const root = seg.ctx && seg.ctx.root;
    if (root && root.parent) root.parent.remove(root);
    seg.ctx = null;
    seg.built = false;
  }

  function freshPass(seg) {
    const ctx = seg.ctx;
    if (!ctx) return;
    ctx.local = {};
    ctx.rng = PF.rng(PF.seedFor(seg.name, 2));
    ctx.time.segT = 0;
    ctx.time.tau = tauOf(seg);
    ctx.placed = seg.placed;
  }

  // ---- ctx.hero.result: once per pass; pays the 500 x multiplier bonus on success ---------------------------
  function heroResult(seg, success, label) {
    if (!seg.hero || seg.resulted) return false;
    seg.resulted = true;
    const ok = !!success;
    PF.bus.emit('hero:result', { hero: seg.heroId, success: ok, label: label === undefined || label === null ? null : String(label) });
    if (ok && PF.run && typeof PF.run.award === 'function') PF.run.award('hero');
    return true;
  }

  // ---- spawning: the same objects as layout() (ds in seconds, or s absolute) -------------------------------
  function ringSpec(seg, g, first) {
    const r = seg.repo;
    const fork = r && r.forkKind !== 'original';
    const kind = g.kind || (!r ? 'plain' : r.forkKind === 'mirror' ? 'glass' : r.forkKind === 'patched' ? 'copper' : first && r.gun ? 'language' : 'plain');
    const hoop = kind === 'checkpoint' || kind === 'bonus';
    const spec = Object.assign({}, g, {
      slot: seg.index, repo: r, s: absS(seg, g), x: num(g.x, 0), y: num(g.y, PF.cfg.start.y),
      r: num(g.r, r ? r.rings.radius : 1.6), kind,
      gun: g.gun || (kind === 'language' && !fork && r ? r.gun : null),
      drift: g.drift || (r && r.live ? { amp: 1.0, hz: 0.5 } : null),
      shrinkShut: g.shrinkShut || null, path: g.path || null, stunPass: !!g.stunPass, label: g.label || null,
      commits: g.commits !== undefined ? !!g.commits : !hoop,
    });
    delete spec.ds;
    return spec;
  }

  function spawnRing(seg, g, first) {
    const h = PF.rings && typeof PF.rings.spawn === 'function' ? PF.rings.spawn(ringSpec(seg, g, first)) : null;
    return h || inert();
  }
  function spawnStar(seg, g, k) {
    const r = seg.repo;
    const id = g.id !== undefined ? g.id : r && k >= 0 ? r.starBase + k : -1;
    const h = PF.pickups && typeof PF.pickups.star === 'function'
      ? PF.pickups.star(Object.assign({}, g, { id, slot: seg.index, repo: r, s: absS(seg, g), x: g.x, y: g.y })) : null;
    return h || inert({ id });
  }
  function spawnMote(seg, g) {
    const h = PF.pickups && typeof PF.pickups.mote === 'function'
      ? PF.pickups.mote(Object.assign({}, g, { slot: seg.index, repo: seg.repo, s: absS(seg, g), x: g.x, y: g.y, kind: g.kind || 'mote' })) : null;
    return h || inert();
  }
  function spawnBug(seg, g) {
    const h = PF.bugs && typeof PF.bugs.spawn === 'function'
      ? PF.bugs.spawn(Object.assign({}, g, { slot: seg.index, repo: seg.repo, s: absS(seg, g), x: g.x, y: g.y, kind: g.kind || 'normal', hp: g.hp || (g.kind === 'armoured' ? 3 : 1), motion: g.motion || null })) : null;
    return h || inert();
  }
  function spawnCollider(seg, kind, g) {
    const C = PF.collide;
    const base = Object.assign({}, g, { slot: seg.index, repo: seg.repo ? seg.repo.name : null });
    if (kind === 'zones' || kind === 'wells') {
      base.s0 = Number.isFinite(g.s0) ? g.s0 : seg.slot.s0 + num(g.ds0, 0) * seg.slot.v;
      base.s1 = Number.isFinite(g.s1) ? g.s1 : seg.slot.s0 + num(g.ds1, 0) * seg.slot.v;
    } else base.s = absS(seg, g);
    const add = { walls: C.addWall, hazards: C.addHazard, zones: C.addZone, wells: C.addWell || C.addZone }[kind];
    const id = typeof add === 'function' ? add.call(C, base) : 0;
    const h = typeof C.handle === 'function' ? C.handle(id) : null;
    return h || inert({ id, alive: !!id });
  }
  function spawnLabel(seg, g) {
    const text = g.text;
    if (text === null || text === undefined || text === '' || !PF.fx || typeof PF.fx.label !== 'function') return inert();
    const s = absS(seg, g), x = num(g.x, 0), y = num(g.y, 0);
    const position = PF.path.toWorld(s, x, y, new THREE.Vector3());
    const h = PF.fx.label(String(text), Object.assign({}, g, { s, x, y, position, slot: seg.index, source: g.source || 'label' }));
    return h || inert();
  }

  function track(seg, release) { if (!seg.building) seg.extras.push(release); }

  function spawnApi(seg) {
    const placedIndex = (list, g) => (seg.placement ? seg.placement[list].indexOf(g) : -1);
    return {
      ring(g) { return spawnRing(seg, g || {}, false); },
      star(g) {
        const o = g || {};
        let k = placedIndex('stars', o);
        if (k < 0 && o.id !== undefined && seg.placement) k = seg.placement.stars.findIndex((p) => p.id === o.id);
        const h = spawnStar(seg, o, k);
        if (k >= 0) seg.placed.stars[k] = h;   // a conditional star of the layout takes its place in ctx.placed
        return h;
      },
      // every conditional star of the layout not yet spawned this pass (turbine's recovery burst), or those
      // that pass filter(placement, k); returns their handles (they take their places in ctx.placed.stars)
      conditionalStars(filter) {
        const out = [];
        const list = seg.placement ? seg.placement.stars : [];
        list.forEach((g, k) => {
          if (!g.conditional || (seg.placed.stars[k] && seg.placed.stars[k].alive)) return;
          if (typeof filter === 'function' && !filter(g, k)) return;
          const h = spawnStar(seg, g, k);
          seg.placed.stars[k] = h;
          out.push(h);
        });
        return out;
      },
      mote(g) { return spawnMote(seg, g || {}); },
      bug(g) { return spawnBug(seg, g || {}); },
      wall(g) { return spawnCollider(seg, 'walls', g || {}); },
      hazard(g) { return spawnCollider(seg, 'hazards', g || {}); },
      zone(g) { return spawnCollider(seg, 'zones', g || {}); },
      well(g) { return spawnCollider(seg, 'wells', g || {}); },
      label(g) {
        const h = spawnLabel(seg, g || {});
        track(seg, () => { if (h && typeof h.remove === 'function') h.remove(); });
        return h;
      },
      // { count, behaviour: 'orbit'|'fly'|'rival'|'collector'|'keeper', life: sec | 'segment' | 'run', ... }
      companion(spec) {
        const o = spec || {};
        if (o.behaviour === 'keeper') {
          if (PF.guns && typeof PF.guns.keepers === 'function') PF.guns.keepers(o.count | 0);
          return [];
        }
        const T = PF.twists;
        const list = T && typeof T.companions === 'function' ? T.companions(seg.ctx, o) || [] : [];
        if (o.life !== 'run') track(seg, () => { for (const c of list) { if (c && typeof c.kill === 'function') c.kill(); else if (c && typeof c.remove === 'function') c.remove(); } });
        return list;
      },
      // a model under ctx.root at (s, x, y); opts {ds | s, x, y, facing, scale, yaw, pitch, roll, tint}
      prop(id, opts) {
        const o = opts || {};
        if (!PF.assets || typeof PF.assets.get !== 'function' || !seg.ctx) return null;
        const holder = PF.assets.get(id);
        if (!holder) return null;
        holder.matrixAutoUpdate = false;
        PF.path.matrixAt(absS(seg, o), num(o.x, 0), num(o.y, 0), holder.matrix, o);
        holder.matrixWorldNeedsUpdate = true;
        if (o.tint && typeof PF.assets.tint === 'function') PF.assets.tint(holder, o.tint);
        seg.ctx.root.add(holder);
        track(seg, () => { if (holder.parent) holder.parent.remove(holder); });
        return holder;
      },
      // a one-off burst {ds | s, x, y, kind, n, color}
      particles(g) {
        const o = g || {};
        if (!PF.fx || typeof PF.fx.burst !== 'function') return null;
        const p = PF.path.toWorld(absS(seg, o), num(o.x, 0), num(o.y, 0), PF.tmp.v3[0]);
        PF.fx.burst(p, o.kind || 'spark', o.n | 0 || 12, o.color || '#fff3cf');
        return null;
      },
    };
  }

  // the slot's static placements, in layout order (conditional stars wait for the segment to spawn them)
  function spawnPlacements(seg) {
    seg.spawned = true;
    safe('spawning the placements of a slot', () => spawnAll(seg));
  }
  function spawnAll(seg) {
    const pl = seg.placement;
    if (!pl) return;
    const P = seg.placed;
    let firstCommit = true;
    for (const g of pl.rings) {
      const commits = g.commits !== undefined ? !!g.commits : !(g.kind === 'checkpoint' || g.kind === 'bonus');
      P.rings.push(spawnRing(seg, g, commits && firstCommit));
      if (commits) firstCommit = false;
    }
    pl.stars.forEach((g, k) => { P.stars.push(g.conditional ? inert({ id: g.id, conditional: true }) : spawnStar(seg, g, k)); });
    for (const g of pl.motes) P.motes.push(spawnMote(seg, g));
    for (const g of pl.bugs) P.bugs.push(spawnBug(seg, g));
    for (const key of ['walls', 'hazards', 'zones', 'wells']) for (const g of pl[key]) P[key].push(spawnCollider(seg, key, g));
    for (const g of pl.labels) P.labels.push(spawnLabel(seg, g));
  }

  // everything the pass spawned goes: pools by slot, labels, props and companions by handle, readouts by key
  function release(seg) {
    safe('releasing a slot', () => releaseAll(seg));
    seg.extras = [];
    seg.readouts.clear();
    seg.placed = emptyPlaced();
    if (seg.ctx) seg.ctx.placed = seg.placed;
    seg.spawned = false;
  }
  function releaseAll(seg) {
    const i = seg.index;
    if (PF.rings && PF.rings.clearSlot) PF.rings.clearSlot(i);
    if (PF.pickups && PF.pickups.clearSlot) PF.pickups.clearSlot(i);
    if (PF.bugs && PF.bugs.clearSlot) PF.bugs.clearSlot(i);
    if (PF.collide && PF.collide.clearSlot) PF.collide.clearSlot(i);
    for (const h of seg.placed.labels) if (h && typeof h.remove === 'function') h.remove();
    const extras = seg.extras;
    seg.extras = [];
    for (const f of extras) f();
    for (const key of Array.from(seg.readouts)) {
      const hud = PF.ui && PF.ui.hud;
      if (hud && typeof hud.readout === 'function') hud.readout(key, null);
      PF.bus.emit('readout:clear', { key });
    }
  }

  function exitSeg(seg) {
    call(seg, 'exit');
    release(seg);
    seg.exited = true;
  }

  // back to a fresh pass (rollback, jump, new run): reset(ctx) if the pass had started, everything released
  function rearm(seg) {
    if (seg.ctx) call(seg, 'reset');
    release(seg);
    seg.entered = seg.exited = seg.repoEntered = seg.repoExited = seg.heroStarted = seg.heroEnded = seg.resulted = false;
    freshPass(seg);
  }

  // counts as passed: its pass is over without events (jumped over)
  function pass(seg) {
    if (seg.entered && !seg.exited) call(seg, 'exit');
    release(seg);
    seg.entered = seg.exited = true;
    seg.repoEntered = seg.repoExited = seg.heroStarted = seg.heroEnded = seg.resulted = true;
  }

  // ---- marks: the events, sorted by s ---------------------------------------------------------------------------
  function buildMarks() {
    const out = [];
    const L = PF.layout;
    const eraIndex = (id) => L.eras.findIndex((e) => e.id === id);
    if (L.eras.length) out.push({ s: 0, kind: 'era:enter', era: L.eras[0].id, index: 0 });
    for (const sl of L.slots) {
      const pl = L.placements[sl.index];
      const rings = pl ? pl.rings.slice().sort((a, b) => a.s - b.s) : [];
      const firstRing = rings.length ? rings[0].s : sl.s0;
      if (sl.eraGate) {
        out.push({ s: sl.eraGate.s0, kind: 'gate:era', era: sl.eraGate.era, index: eraIndex(sl.eraGate.era) });
        out.push({ s: sl.eraGate.s1, kind: 'era:enter', era: sl.eraGate.era, index: eraIndex(sl.eraGate.era) });
      }
      if (sl.yearGate) out.push({ s: sl.yearGate.s, kind: 'year:pass', year: sl.yearGate.year });
      out.push({ s: Math.max(0, firstRing - APPROACH_SEC * sl.v), kind: 'approach', slot: sl.index });
      out.push({ s: sl.s0, kind: 'enter', slot: sl.index });
      out.push({ s: sl.s1, kind: 'exit', slot: sl.index });
    }
    out.sort((a, b) => a.s - b.s || RANK[a.kind] - RANK[b.kind] || (a.slot || 0) - (b.slot || 0));
    return out;
  }

  function fire(m) {
    const bus = PF.bus;
    if (m.kind === 'era:enter' || m.kind === 'gate:era') { bus.emit(m.kind, { era: m.era, index: m.index }); return; }
    if (m.kind === 'year:pass') { bus.emit('year:pass', { year: m.year }); return; }
    const seg = segs[m.slot];
    if (!seg) return;
    const r = seg.repo;
    if (m.kind === 'approach') bus.emit('repo:approach', { slot: seg.index, repo: r.name });
    else if (m.kind === 'enter') {
      if (seg.repoEntered) return;
      seg.repoEntered = true;
      bus.emit('repo:enter', { slot: seg.index, repo: r.name });
      if (seg.hero && !seg.heroStarted) {
        seg.heroStarted = true;
        bus.emit('hero:start', { hero: seg.heroId });   // fx.js runs the shared 0.35 s at 0.6x entry on it
      }
    } else if (m.kind === 'exit') {
      if (seg.hero && seg.heroStarted && !seg.heroEnded) {
        if (!seg.resulted) { seg.resulted = true; bus.emit('hero:result', { hero: seg.heroId, success: false, label: null }); }
        seg.heroEnded = true;
        bus.emit('hero:end', { hero: seg.heroId });
      }
      if (seg.repoEntered && !seg.repoExited) {
        seg.repoExited = true;
        const st = PF.run && PF.run.state;
        const committed = !!(st && st.committed && st.committed.has(r.name));
        const sorry = st && Array.isArray(st.sorry) ? st.sorry.filter((n) => n === r.name).length : 0;
        bus.emit('repo:exit', { slot: seg.index, repo: r.name, committed, sorry });
      }
    }
  }

  function seekMarks(s, inclusive) {
    cursor = 0;
    while (cursor < marks.length && (inclusive ? marks[cursor].s < s - 1e-9 : marks[cursor].s <= s + 1e-6)) cursor++;
  }

  // ---- the window ----------------------------------------------------------------------------------------------
  // [behind, ahead] in metres: render.js's tier row (GAME_DESIGN 18) when it offers one, else the same table here
  const win = [150, 900];
  function visualWindow() {
    const R = PF.render;
    const row = R && typeof R.tier === 'function' ? R.tier() : null;
    if (row && row.window && Number.isFinite(row.window[0]) && Number.isFinite(row.window[1])) {
      win[0] = Math.abs(row.window[0]); win[1] = row.window[1];
      return win;
    }
    return WINDOW[R && R.quality] || WINDOW.high;
  }

  // At most HEAVY builds (a twist's build() or a landmark) per call, nearest first, so entering the window at a
  // run start or after a jump never costs one long step; a twist is always built by its enter at the latest.
  const HEAVY = 2;
  function stepWindows(s) {
    const [behind, ahead] = visualWindow();
    let heavy = 0;
    for (let k = 0; k < segs.length; k++) {
      const seg = segs[k];
      const sl = seg.slot;
      const want = s >= sl.s0 - ahead && s <= sl.s1 + behind;
      if (!want) {
        if (seg.visible) {
          seg.visible = false;
          if (seg.prebuilt) { if (seg.ctx) seg.ctx.root.visible = false; } else disposeSeg(seg);
        }
        if (seg.landmark) {
          seg.landmark = false;
          const f = PF.landmarks && PF.landmarks.clearSlot;
          if (typeof f === 'function') safe('PF.landmarks.clearSlot', () => f.call(PF.landmarks, k));
        }
        continue;
      }
      if (!seg.visible) {
        if (!seg.prebuilt && !seg.built) { if (heavy >= HEAVY) continue; heavy++; ensureBuilt(seg); }
        seg.visible = true;
        if (seg.ctx) seg.ctx.root.visible = true;
      }
      if (seg.repo && !seg.landmark && PF.landmarks && typeof PF.landmarks.buildSlot === 'function') {
        if (heavy >= HEAVY) continue;
        heavy++;
        seg.landmark = true;
        safe('PF.landmarks.buildSlot', () => PF.landmarks.buildSlot(k));
      }
    }
  }

  function stepSegments(s, dt) {
    for (let k = 0; k < segs.length; k++) {
      const seg = segs[k];
      if (seg.exited) continue;
      const sl = seg.slot;
      if (!seg.spawned && s >= sl.s0 - SPAWN_AHEAD) spawnPlacements(seg);
      if (!seg.entered) {
        if (s < sl.s0 - ENTER) continue;
        ensureBuilt(seg);
        if (!seg.visible) { seg.visible = true; seg.ctx.root.visible = true; }
        freshPass(seg);
        seg.entered = true;
        call(seg, 'enter');
      } else if (seg.ctx) seg.ctx.time.segT += dt;
      if (s > sl.s1 + EXIT) { exitSeg(seg); continue; }
      if (seg.ctx) {
        seg.ctx.time.tau = (s - sl.s0) / sl.v;
        call(seg, 'update', dt);
      }
    }
  }

  // ---- public API --------------------------------------------------------------------------------------------
  function init() {
    const L = PF.layout;
    segs = L.slots.map((sl, i) => makeSeg(sl, i));
    if (L.tip && L.tip.slot) segs.push(makeSeg(L.tip.slot, L.slots.length));
    marks = buildMarks();
    cursor = 0;
    ready = true;
  }

  // Every hero (and the tip) is built at boot, hidden (GAME_DESIGN 9: nothing is allocated mid-flight).
  function prebuildHeroes() {
    if (!ready) return;
    for (const seg of segs) if (seg.prebuilt) ensureBuilt(seg);
  }

  // Rebuilds the window at s: slots whose pass ended before s count as passed (no events: the debug jump
  // commits them itself with commitAll), the rest are fresh. Nothing is spawned here: the next step spawns.
  function jumpTo(s) {
    if (!ready) return;
    const ss = Math.max(0, Number(s) || 0);
    const commitAll = !!(PF.debug && PF.debug.flags && PF.debug.flags.commitAll);
    for (const seg of segs) {
      if (ss > seg.slot.s1 + EXIT) {
        pass(seg);
        if (commitAll && seg.repo && PF.run && PF.run.state.active) PF.run.commit(seg.repo);   // idempotent
      } else rearm(seg);
    }
    seekMarks(ss, true);
  }

  // rollback / hot restore: the slots at or after the checkpoint are reset and re-armed; earlier ones keep
  // their state (passed slots stay passed)
  function resetTo(s) {
    const ss = Math.max(0, Number(s) || 0);
    for (const seg of segs) {
      if (seg.slot.s0 >= ss - 1e-6) rearm(seg);                  // at or after the checkpoint: a fresh pass
      else if (seg.exited) continue;                             // passed before it: stays passed
      else if (ss > seg.slot.s1 + EXIT) pass(seg);               // its pass ends before s: passed, no events
      else if (seg.entered) {                                    // s inside its pass: reset, it enters again
        call(seg, 'reset');
        release(seg);
        seg.entered = false;
        freshPass(seg);
      }
    }
    seekMarks(ss, false);
  }

  function segment(i) { return segs[i] || null; }

  PF.stream = {
    prebuildHeroes, jumpTo,
    get ready() { return ready; },
    window: () => { const w = visualWindow(); return { behind: w[0], ahead: w[1], spawnAhead: SPAWN_AHEAD, enter: ENTER, exit: EXIT }; },
    ctx(i) { const seg = segs[i]; return seg ? seg.ctx : null; },
    active() { return segs.filter((g) => g.entered && !g.exited).map((g) => g.index); },
    state(i) {
      const g = segs[i];
      return g ? { index: g.index, name: g.name, built: g.built, visible: g.visible, spawned: g.spawned, entered: g.entered,
        exited: g.exited, heroStarted: g.heroStarted, heroEnded: g.heroEnded, resulted: g.resulted, broken: g.broken } : null;
    },
    segment,
  };

  PF.register('module', 'stream', {
    order: 25,
    init,
    runStart() { jumpTo(PF.player.s); },
    step(dt) {
      if (!ready) return;
      const s = PF.player.s;
      stepWindows(s);
      stepSegments(s, dt);
      while (cursor < marks.length && marks[cursor].s <= s) fire(marks[cursor++]);
    },
    frame(dt, alpha) {
      if (!ready) return;
      if (!PF.boot || !PF.boot.isSimPhase(PF.phase)) stepWindows(PF.player.s);   // title, pause: keep the window right
      for (let k = 0; k < segs.length; k++) {
        const seg = segs[k];
        if (seg.visible && seg.built && !seg.broken && seg.def && typeof seg.def.frame === 'function') call(seg, 'frame', dt, alpha);
      }
    },
    reset(cp) { if (ready) resetTo(cp ? cp.s : PF.player.s); },
    dispose() {},
  });
}());
