/* Proof of Flight · js/heroes/tower_sim.js · owner HEROES-A · three partitions and doubling lockouts (GAME_DESIGN 9.6) · public API: none */
(function () {
  'use strict';

  // GAME_DESIGN 9.6. From +1.0 s the corridor splits into 3 lanes (x -8..-4.4, -1.8..+1.8, +4.4..+8) divided by
  // rows of vote towers (2.6 m square, full height, one every 24 m). Each lane shows its fork weight as a vote
  // count (lit seams on the towers beside it and the digits on their plates), seeded and redrawn at each event.
  // Four partition events at +3, +6, +9, +12 s: the lightest lane flashes 1.2 s before, a prune wall closes it for
  // 1.5 s (a sorry, and a push to the nearest open lane, if you are in it), then it heals with new weights. Each
  // event survived in the heaviest lane adds a vote to your tower; four roots it at lockout 2^16.
  const LANES = [{ x0: -8, x1: -4.4, c: -6.2 }, { x0: -1.8, x1: 1.8, c: 0 }, { x0: 4.4, x1: 8, c: 6.2 }];
  const DIVIDERS = [-3.1, 3.1];
  const SPLIT = 1.0, LAST = 14.9;
  const TOWER = { half: 1.3, hit: 1.15, every: 24, block: 1.6, height: 11 };   // hit: the collider's half-width (a hair inside the 2.6 m block)
  const EVENTS = [3, 6, 9, 12];
  const WARN = 1.2, PRUNE = 1.5;
  const RINGS = [13.5, 14.0, 14.5];
  const MAX_VOTES = 7;
  const TEXT = {
    slots: 'every 256 slots',
    root: 'a vote roots at lockout 2^16 (DEPTH = 16); each event here stands for four doublings',
  };
  const STONE = { heavy: '#dea584', other: '#b9b2a6', pruned: '#6a3428' };
  const laneOf = (x) => (x < DIVIDERS[0] ? 0 : x > DIVIDERS[1] ? 2 : 1);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const bend = (m) => PF.render.bend(m);
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  const SEGP = { a: [0, 0.75, 0.7, 0.14], b: [0.42, 0.375, 0.14, 0.62], c: [0.42, -0.375, 0.14, 0.62], d: [0, -0.75, 0.7, 0.14], e: [-0.42, -0.375, 0.14, 0.62], f: [-0.42, 0.375, 0.14, 0.62], g: [0, 0, 0.7, 0.14] };

  // ---- the plan (pure; layout and build draw it from the same stream-1 seed) ----------------------------------------
  // four weight sets, one per event: distinct 1..7, the heaviest lane moves every event, at least once by two dividers
  function plan(rng) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const W = [];
      for (let e = 0; e < EVENTS.length; e++) {
        const pool = [1, 2, 3, 4, 5, 6, 7];
        W.push([0, 1, 2].map(() => pool.splice(rng.int(0, pool.length - 1), 1)[0]));
      }
      const heavy = W.map((w) => w.indexOf(Math.max.apply(null, w)));
      const light = W.map((w) => w.indexOf(Math.min.apply(null, w)));
      let ok = true, far = false;
      for (let e = 1; e < W.length; e++) { if (heavy[e] === heavy[e - 1]) ok = false; if (Math.abs(heavy[e] - heavy[e - 1]) === 2) far = true; }
      if (ok && far) return { W, heavy, light };
    }
    return { W: EVENTS.map(() => [3, 7, 1]), heavy: EVENTS.map(() => 1), light: EVENTS.map(() => 2) };
  }

  function towerS(L) {                                   // towers phased so the rings sit mid-gap
    const s1 = L.sAt(SPLIT), sR = L.sAt(RINGS[0]) - TOWER.every / 2;
    const first = sR - TOWER.every * Math.floor((sR - s1) / TOWER.every);
    const out = [];
    for (let s = first; s <= L.sAt(LAST) + 1e-6; s += TOWER.every) out.push(s);
    return out;
  }

  // ---- layout ---------------------------------------------------------------------------------------------------
  function layout(L) {
    const r = L.repo, v = L.slot.v;
    const P = plan(L.rng);
    const hazards = [];
    for (const s of towerS(L)) for (const x of DIVIDERS) {
      hazards.push({ s, shape: 'box', x, y: 5.75, hx: TOWER.hit, hy: 5.75, hs: TOWER.hit, cause: 'tower' });
    }
    // the prune walls: a box over the pruned lane (to the divider centre lines, inset by the hitbox) for 1.5 s,
    // parked far below the road outside its window
    const hr = L.cfg.hit.r;
    EVENTS.forEach((E, e) => {
      const lane = P.light[e];
      const xa = lane === 0 ? -9 : DIVIDERS[lane - 1], xb = lane === 2 ? 9 : DIVIDERS[lane];
      const cx = (xa + xb) / 2, hx = Math.max(0.2, (xb - xa) / 2 - hr);
      const sc = L.sAt(E + PRUNE / 2), hs = Math.max(0.5, PRUNE * v / 2 - hr);
      hazards.push({ s: sc, shape: 'box', x: cx, y: 6, hx, hy: 6.2, hs, cause: 'prune', prune: e,
        moving: (tau, out) => { out.s = sc; out.x = cx; out.y = tau >= E && tau < E + PRUNE ? 6 : -400; } });
    });
    const stars = [];
    EVENTS.forEach((E, e) => stars.push({ ds: E, x: LANES[P.heavy[e]].c, y: 8.2, strand: 0 }));
    const root = LANES[P.heavy[EVENTS.length - 1]].c;
    for (let k = stars.length; k < r.stars; k++) stars.push({ ds: 12.45 + 0.35 * (k - EVENTS.length), x: root, y: 7.2 + 0.6 * (k - EVENTS.length), strand: 0 });
    // motes guide you into each event's heaviest lane, three per stretch, and three more after the last event
    const motes = [];
    const starts = [SPLIT + 0.2].concat(EVENTS.slice(0, -1).map((E) => E + PRUNE));
    for (let e = 0; e < EVENTS.length && motes.length < r.motes; e++) {
      for (let j = 0; j < 3 && motes.length < r.motes; j++) motes.push({ ds: starts[e] + (EVENTS[e] - starts[e]) * (0.3 + 0.25 * j), x: LANES[P.heavy[e]].c, y: 4.6 });
    }
    for (let j = 0; motes.length < r.motes; j++) motes.push({ ds: 12.2 + 0.3 * j + (j > 0 ? 0.6 : 0), x: root, y: 4.6 });
    // bugs perch in the lanes between events; every 4th a chaser (era III)
    const bugs = [];
    for (let k = 0; k < r.bugs; k++) {
      const e = k % EVENTS.length;
      const lane = L.rng.int(0, 2);
      const chaser = k % 4 === 3;
      bugs.push({ ds: starts[e] + (EVENTS[e] - starts[e]) * L.rng.range(0.25, 0.75), x: LANES[lane].c + L.rng.range(-0.8, 0.8), y: L.rng.range(3, 9),
        kind: chaser ? 'chaser' : 'normal', motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: 0, vs: chaser ? -10 : 0 } });
    }
    // the rings: one per lane, mid-gap, the first in the last event's heaviest lane (Bolt 3)
    const order = [P.heavy[EVENTS.length - 1]].concat([0, 1, 2].filter((k) => k !== P.heavy[EVENTS.length - 1]));
    const rings = [];
    for (let k = 0; k < r.rings.count; k++) rings.push({ ds: RINGS[k % RINGS.length], x: LANES[order[k % 3]].c, y: 6 });
    const labels = [{ ds: EVENTS[0] - 0.3, x: 0, y: 12.2, text: TEXT.slots, source: 'fact' }];
    return { rings, stars, motes, bugs, hazards, labels };
  }

  // ---- build ------------------------------------------------------------------------------------------------------
  function build(ctx) {
    const B = ctx.built;
    const P = ctx.path;
    const root = ctx.root;
    const v = ctx.slot.v;
    const L = { sAt: ctx.sAt };
    B.plan = plan(PF.rng(PF.seedFor(ctx.repo.name, 1)));
    B.towerS = towerS(L);
    B.fxRng = PF.rng(PF.seedFor(ctx.repo.name, 3));
    const nT = B.towerS.length * 2;
    const m4 = new THREE.Matrix4();

    // the vote towers (instanced; the block stretched to full height)
    B.towers = PF.assets.instanced('vote_tower', nT);
    root.add(B.towers.group);
    B.tw = [];
    const stretch = new THREE.Matrix4().makeScale(1, TOWER.height / TOWER.block, 1);
    let i = 0;
    for (const s of B.towerS) for (const x of DIVIDERS) {
      const m = new THREE.Matrix4();
      P.matrixAt(s, x, 0, m, { facing: 'back' });
      B.towers.setAt(i, m);
      B.towers.setNodeAt(i, 'block', stretch);
      B.tw.push({ s, x, side: x < 0 ? 0 : 1 });
      i++;
    }
    B.towers.count = i;

    // seams (7 per lane-facing side) and plate digits (the two adjacent lanes' weights) share one instanced mesh
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const nSeam = nT * 2 * MAX_VOTES, nDigit = nT * 2 * 7;
    B.marks = new THREE.InstancedMesh(unit, bend(new THREE.MeshBasicMaterial({ color: 0xffffff })), nSeam + nDigit);
    B.seamLane = [];
    B.digitSeg = [];
    let k = 0;
    for (const t of B.tw) for (const face of [-1, 1]) for (let j = 0; j < MAX_VOTES; j++) {
      P.matrixAt(t.s, t.x + face * (TOWER.half + 0.05), 2.4 + 1.3 * j, m4, { scale: { x: 0.08, y: 0.24, z: 2.1 } });
      B.marks.setMatrixAt(k++, m4);
      B.seamLane.push({ lane: t.side + (face < 0 ? 0 : 1), j });
    }
    B.digit0 = k;
    for (const t of B.tw) for (const half of [-1, 1]) for (const ch of 'abcdefg') {
      const g = SEGP[ch];
      P.matrixAt(t.s - TOWER.half - 0.06, t.x + half * 0.6 + g[0], 7.6 + g[1], m4, { scale: { x: g[2], y: g[3], z: 0.06 } });
      B.marks.setMatrixAt(k++, m4);
      B.digitSeg.push({ lane: t.side + (half < 0 ? 0 : 1), ch });
    }
    B.marks.instanceMatrix.needsUpdate = true;
    B.marks.frustumCulled = false;
    root.add(B.marks);

    // lane floors: one mesh, three strips whose vertex colours carry the lane state (heavy copper, warning red, pruned dark)
    {
      const pos = [], idx = [], owner = [];
      const s0 = ctx.sAt(SPLIT), s1 = ctx.sAt(LAST + 0.1);
      const n = Math.ceil((s1 - s0) / 4);
      const w = new THREE.Vector3();
      LANES.forEach((ln, q) => {
        const base = pos.length / 3;
        for (let j = 0; j <= n; j++) {
          const s = s0 + (s1 - s0) * j / n;
          P.toWorld(s, ln.x0 + 0.2, 0.07, w); pos.push(w.x, w.y, w.z); owner.push(q);
          P.toWorld(s, ln.x1 - 0.2, 0.07, w); pos.push(w.x, w.y, w.z); owner.push(q);
          if (j < n) { const a0 = base + 2 * j; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
      g.setIndex(idx);
      B.laneOwner = owner;
      B.laneMesh = new THREE.Mesh(g, bend(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })));
      B.laneMesh.frustumCulled = false;
      root.add(B.laneMesh);
      B.laneKey = '';
    }
    // the prune wall: red gates across the pruned lane through its 1.5 s window (one event at a time)
    B.gates = new THREE.InstancedMesh(unit, bend(new THREE.MeshBasicMaterial({ color: PF.color('#e0453a'), transparent: true, opacity: 0.72, depthWrite: false })), 8);
    B.gates.count = 0;
    B.gates.frustumCulled = false;
    root.add(B.gates);
    B.colors = { lit: PF.color('#fff3cf'), off: PF.color('#3a332b'), segOn: PF.color('#ff6a5a'), segOff: PF.color('#3a1d1a'),
      heavy: PF.color('#dea584'), warn: PF.color('#ff5a4e'), pruned: PF.color('#6a3428'), calm: PF.color('#cfc8b8') };
    B.tmpC = new THREE.Color();
    B.shownSet = -1;
    paint(ctx, 0, -1);
  }

  // weights of set e on seams, plates and tower stone; pruned lane (or -1) darkens its towers
  function paint(ctx, e, pruned) {
    const B = ctx.built;
    const W = B.plan.W[e], heavy = B.plan.heavy[e];
    const C = B.colors;
    for (let k = 0; k < B.seamLane.length; k++) { const q = B.seamLane[k]; B.marks.setColorAt(k, q.j < W[q.lane] ? C.lit : C.off); }
    for (let k = 0; k < B.digitSeg.length; k++) { const q = B.digitSeg[k]; B.marks.setColorAt(B.digit0 + k, SEG[W[q.lane]].indexOf(q.ch) >= 0 ? C.segOn : C.segOff); }
    if (B.marks.instanceColor) B.marks.instanceColor.needsUpdate = true;
    for (let i = 0; i < B.tw.length; i++) {
      const t = B.tw[i];
      const near = [t.side, t.side + 1];
      const hex = near.indexOf(pruned) >= 0 ? STONE.pruned : near.indexOf(heavy) >= 0 ? STONE.heavy : STONE.other;
      B.towers.setColorAt(i, 'stone', hex);
    }
    B.towers.commit();
    B.shownSet = e;
    B.shownPruned = pruned;
  }

  // ---- runtime ------------------------------------------------------------------------------------------------------
  function state(ctx) {
    const L = ctx.local;
    if (!L.ready) Object.assign(L, { ready: true, ev: 0, votes: 0, rooted: false, judged: false, lane: laneOf(ctx.player.x), push: null, hits: {}, shown: -2, label: false });
    return L;
  }

  function push(ctx, st, toX) {
    const p = ctx.player;
    if (typeof p.push === 'function') { p.push(toX, 0.25); return; }
    st.push = { from: p.x, to: toX, t0: ctx.time.segT, sec: 0.25 };
  }

  function update(ctx) {
    const st = state(ctx);
    const B = ctx.built;
    const tau = ctx.time.tau;
    const p = ctx.player;
    // the skid when you cross a divider
    const lane = laneOf(p.x);
    if (lane !== st.lane) {
      if (tau > SPLIT && tau < LAST) ctx.audio.play('skid', { gain: -8, rate: B.fxRng.range(0.95, 1.05), slice: [0, 0.4] });
      st.lane = lane;
    }
    // events: at E the vote is cast (you in the heaviest lane) and the prune wall closes the lightest lane
    while (st.ev < EVENTS.length && tau >= EVENTS[st.ev]) {
      const e = st.ev;
      if (lane === B.plan.heavy[e]) st.votes++;
      ctx.audio.play('miss', { gain: -7, rate: 0.7 });
      st.ev++;
      if (e === EVENTS.length - 1 && !st.judged) {
        st.judged = true;
        st.rooted = st.votes === EVENTS.length;
        ctx.hero.result(st.rooted, st.rooted ? 'rooted' : null);
        if (st.rooted && !st.label) { st.label = true; ctx.spawn.label({ ds: tau + 1.6, x: 0, y: 10.6, text: TEXT.root, source: 'fact' }); }
      }
    }
    // a prune-wall sorry pushes you to the nearest open lane
    const hz = ctx.placed.hazards;
    for (let k = hz.length - EVENTS.length; k < hz.length; k++) {
      const h = hz[k];
      if (!h) continue;
      const n = h.hits | 0;
      if (n > (st.hits[k] | 0)) {
        st.hits[k] = n;
        const e = k - (hz.length - EVENTS.length);
        const pr = B.plan.light[e];
        const open = [0, 1, 2].filter((q) => q !== pr).sort((a, b) => Math.abs(LANES[a].c - p.x) - Math.abs(LANES[b].c - p.x));
        push(ctx, st, LANES[open[0]].c);
      }
    }
    if (st.push) {
      const f = clamp((ctx.time.segT - st.push.t0) / st.push.sec, 0, 1);
      const e = f * f * (3 - 2 * f);
      p.teleport(p.s, st.push.from + (st.push.to - st.push.from) * e, p.y);
      if (f >= 1) st.push = null;
    }
    // your vote tower: the oldest vote first, its lockout four doublings per event
    const key = tau < SPLIT ? -1 : st.rooted ? 99 : st.votes;
    if (key !== st.shown) {
      st.shown = key;
      if (key >= 0) {
        let text = 'your tower: ';
        if (st.rooted) text += 'rooted at 2^16';
        else if (!st.votes) text += 'no votes yet';
        else for (let q = st.votes; q >= 1; q--) text += '2^' + 4 * q + (q > 1 ? ' \u00b7 ' : '');
        ctx.ui.hud.readout(ctx.repo.name, text);
      }
    }
  }

  function frame(ctx) {
    const B = ctx.built;
    const t = ctx.time.segT || 0;
    const tau = ctx.time.tau;
    const C = B.colors;
    // which weight set shows: set e from the previous heal to its own heal
    let e = 0;
    while (e < EVENTS.length - 1 && tau >= EVENTS[e] + PRUNE) e++;
    let pruned = -1, warn = -1;
    const E = EVENTS[e];
    if (tau >= E && tau < E + PRUNE) pruned = B.plan.light[e];
    else if (tau >= E - WARN && tau < E) warn = B.plan.light[e];
    if (e !== B.shownSet || pruned !== B.shownPruned) paint(ctx, e, pruned);
    const flash = ctx.reduceMotion() ? Math.sin(t * 2 * Math.PI * 1.5) > 0 : Math.sin(t * 2 * Math.PI * 2.5) > 0;
    const heavy = tau < EVENTS[EVENTS.length - 1] + PRUNE ? B.plan.heavy[e] : -1;
    const key = pruned + ',' + (warn >= 0 && flash ? warn : -1) + ',' + heavy;
    if (key !== B.laneKey) {
      B.laneKey = key;
      const col = B.laneMesh.geometry.attributes.color;
      const pick = [0, 1, 2].map((q) => (q === pruned ? C.pruned : q === warn ? (flash ? C.warn : C.calm) : q === heavy ? C.heavy : C.calm));
      for (let i = 0; i < B.laneOwner.length; i++) { const c = pick[B.laneOwner[i]]; col.setXYZ(i, c.r, c.g, c.b); }
      col.needsUpdate = true;
    }
    B.laneMesh.visible = tau > SPLIT - 2 && tau < LAST + 1;
    // the prune wall: six red gates slam down across the lane over its window
    if (pruned >= 0) {
      const xa = pruned === 0 ? -8.4 : DIVIDERS[pruned - 1] + TOWER.half, xb = pruned === 2 ? 8.4 : DIVIDERS[pruned] - TOWER.half;
      const drop = clamp((tau - E) / 0.15, 0, 1);
      const m4 = B.m4 || (B.m4 = new THREE.Matrix4());
      B.gates.count = 6;
      for (let g = 0; g < 6; g++) {
        const s = ctx.sAt(E) + (PRUNE * ctx.slot.v) * g / 5;
        ctx.path.matrixAt(s, (xa + xb) / 2, 5.8 + (1 - drop) * 9, m4, { scale: { x: Math.max(0.5, xb - xa), y: 11.6, z: 0.35 } });
        B.gates.setMatrixAt(g, m4);
      }
      B.gates.instanceMatrix.needsUpdate = true;
    } else B.gates.count = 0;
  }

  function exit(ctx) { ctx.ui.hud.readout(ctx.repo.name, null); ctx.built.gates.count = 0; }
  function reset(ctx) { exit(ctx); paint(ctx, 0, -1); }

  function selfTest(L) {
    const out = [];
    const add = (code, msg) => out.push({ code: 'tower_sim:' + code, msg });
    const r = L.repo;
    const pl = layout(L);
    const P = plan(PF.rng(PF.seedFor(r.name, 1)));
    const towers = pl.hazards.filter((h) => h.cause === 'tower');
    if (towers.length < 50 || towers.length > 60) add('towers', towers.length + ' towers, about 56 expected');
    const ts = towers.filter((h) => h.x < 0).map((h) => h.s).sort((a, b) => a - b);
    for (let k = 1; k < ts.length; k++) if (Math.abs(ts[k] - ts[k - 1] - TOWER.every) > 1e-6) add('towers', 'towers are not 24 m apart');
    for (const g of pl.rings) if (ts.some((s) => Math.abs(s - L.sAt(g.ds)) < TOWER.half + 2)) add('rings', 'a ring at +' + g.ds + ' s sits beside a tower');
    if (pl.rings.length !== r.rings.count) add('rings', pl.rings.length + ' rings, data ' + r.rings.count);
    if (pl.stars.length !== r.stars) add('stars', pl.stars.length + ' stars, data ' + r.stars);
    if (pl.motes.length !== r.motes) add('motes', pl.motes.length + ' motes, data ' + r.motes);
    if (pl.bugs.length !== r.bugs) add('bugs', pl.bugs.length + ' bugs, data ' + r.bugs);
    P.W.forEach((w, e) => {
      if (new Set(w).size !== 3 || w.some((n) => n < 1 || n > MAX_VOTES)) add('weights', 'event ' + (e + 1) + ' weights ' + w.join(','));
      if (P.light[e] === P.heavy[e]) add('weights', 'event ' + (e + 1) + ' prunes its heaviest lane');
    });
    EVENTS.forEach((E, e) => { const st = pl.stars[e]; if (!st || Math.abs(st.ds - E) > 1e-9 || laneOf(st.x) !== P.heavy[e]) add('stars', 'no star over the heaviest lane at event ' + (e + 1)); });
    // the 1.2 s warning leaves time to leave the lightest lane through one divider (centre to the next lane's edge)
    for (let e = 0; e < EVENTS.length; e++) if ((Math.abs(LANES[0].c - LANES[1].c) - 1.8) / L.cfg.steer.vxMax > WARN) add('warning', 'the warning is too short');
    return out;
  }

  PF.register('hero', 'tower_sim', {
    repo: 'tower_sim', seconds: 15, prebuild: true,
    layout, build, update, frame, exit, reset, selfTest,
    enter(ctx) { state(ctx); },
  });
}());
