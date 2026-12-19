/* Proof of Flight · js/heroes/lean_svm.js · owner HEROES-B · the compile tunnel (GAME_DESIGN 9.11) · public API: none */
(function () {
  'use strict';
  // lean-svm compiles Lean 4 from its LCNF IR straight to Solana sBPF v3 ("zero heap allocations, no C runtime,
  // no LLVM"). The slot is a compile tunnel in three 5 s sections: Lean 4 (crystal walls; glass proof shards are
  // stripped off you), LCNF IR (a lattice) and sBPF v3 (hex bytecode blocks; the opening narrows to x +-5, y 2 to
  // 10). Ghost blocks LLVM, C runtime and heap dissolve 0.5 s before you reach them. Six labelled rings (the
  // example programs). At +15 s the counter reads the Noop size and the glider compiles to 352 B for the rest
  // of the run (PF.player.setCompact: hitbox x0.75, "native" speed x1.15). Success: no sorry in the tunnel.

  const ID = 'lean-svm';
  const SEC = 16;
  const SECTIONS = [{ t0: 0, t1: 5, name: 'Lean 4' }, { t0: 5, t1: 10, name: 'LCNF IR' }, { t0: 10, t1: 15, name: 'sBPF v3' }];
  const RINGS = [2.5, 4.5, 6.5, 8.5, 10.5, 12.5];
  const RING_LABELS = ['counter', 'vault', 'AMM', 'lending', 'Dutch auction', 'bonding curve'];
  const GHOSTS = [{ at: 4, text: 'LLVM' }, { at: 8, text: 'C runtime' }, { at: 12, text: 'heap' }];
  const COMPILE_AT = 15;
  const COUNTER = '1,136 B to 352 B (3.23x smaller)';
  const NARROW = { x: 5, y0: 2, y1: 10 };          // the sBPF v3 opening
  const TEAL = '#4fb3bf', CRYSTAL = '#7cc9cc', SEAL = '#7fe0d8';
  const C = { x: 0, y: 6 };                         // the corridor centre

  const r2 = (x) => Math.round(x * 100) / 100;
  const reach = (a, b, dt) => Math.abs(b.x - a.x) / 14 + Math.abs(b.y - a.y) / 11 <= 0.8 * dt;

  // The star spiral on the tunnel wall: one strand of 88 that circles the corridor 4.2 times, tightening into
  // the narrow sBPF section (|dx| <= 0.25 ds and |dy| <= 0.2 ds between neighbours, GAME_DESIGN 4.4).
  function spiral(tau, out) {
    const k = PF.util.smoothstep(8.6, 10.0, tau);
    const rx = 6.3 - 2.4 * k, ry = 4.0 - 1.1 * k;
    const th = 1.72 * tau;
    out.x = rx * Math.cos(th);
    out.y = 6 + ry * Math.sin(th);
    return out;
  }

  function layout(L) {
    const r = L.repo, v = L.slot.v, rng = L.rng;
    const p = { x: 0, y: 0 };
    const stars = [];
    const t0 = 0.55, t1 = 14.6;
    for (let i = 0; i < r.stars; i++) {
      const tau = t0 + (t1 - t0) * i / Math.max(1, r.stars - 1);
      spiral(tau, p);
      stars.push({ ds: r2(tau), x: r2(p.x), y: r2(p.y) });
    }
    const rings = [];
    let prev = null;
    RINGS.forEach((tau, i) => {
      const narrow = tau >= SECTIONS[2].t0;
      let g = { ds: tau, x: r2(rng.range(-1.6, 1.6)), y: r2(6 + rng.range(-1.4, 1.4)), label: RING_LABELS[i] };
      if (narrow) { g.x = r2(PF.util.clamp(g.x, -1, 1)); g.y = r2(PF.util.clamp(g.y, 5, 7)); }
      if (prev && !reach(prev, g, tau - prev.ds)) { g.x = prev.x; g.y = prev.y; }
      rings.push(g);
      prev = g;
    });
    const motes = [];
    for (let i = 0; i < rings.length; i++) for (const lead of [0.6, 0.4, 0.2]) if (motes.length < r.motes) motes.push({ ds: r2(rings[i].ds - lead), x: rings[i].x, y: rings[i].y });
    for (let i = 0; motes.length < r.motes; i++) motes.push({ ds: r2(15.3 + 0.2 * i), x: 0, y: 6 });
    const bugs = [];
    for (let j = 0; j < r.bugs; j++) {
      let tau = 1.0 + 13.0 * j / Math.max(1, r.bugs - 1);
      for (const t of RINGS) if (Math.abs(tau - t) < 0.3) tau = t + (tau < t ? -0.3 : 0.3);
      const lim = tau >= SECTIONS[2].t0 ? 3.4 : 5;
      bugs.push({ ds: r2(tau), x: r2(rng.range(-lim, lim)), y: r2(6 + rng.range(-2.5, 2.5)) });
    }
    // the sBPF v3 narrowing: four long blocks along the walls of the last section (they test the hitbox sphere)
    const t2 = SECTIONS[2];
    const mid = (t2.t0 + t2.t1) / 2, hs = r2((t2.t1 - t2.t0) * v / 2);
    const hazards = [
      { ds: mid, shape: 'box', x: -(NARROW.x + 1.75), y: 6, hx: 1.75, hy: 6, hs },
      { ds: mid, shape: 'box', x: NARROW.x + 1.75, y: 6, hx: 1.75, hy: 6, hs },
      { ds: mid, shape: 'box', x: 0, y: NARROW.y1 + 1, hx: 8, hy: 1, hs },
      { ds: mid, shape: 'box', x: 0, y: NARROW.y0 - 1, hx: 8, hy: 1, hs },
    ];
    const labels = SECTIONS.map((sec) => ({ ds: sec.t0 + 0.35, x: 0, y: 12.2, text: sec.name, source: 'fact' }))
      .concat(GHOSTS.map((g) => ({ ds: g.at, x: 0, y: 6, text: g.text, source: 'fact', ghost: true })));
    return { rings, stars, motes, bugs, walls: [], hazards, zones: [], wells: [], labels };
  }

  // ---- build: three tunnel sections, the ghost blocks (all instanced or shared; once, at boot) -------------------
  let M = null, V = null;   // scratch, made in build() (no THREE at load time)

  function inst(geo, mat, n, name) {
    const m = new THREE.InstancedMesh(geo, PF.render.bend(mat), n);
    m.name = 'lean-svm:' + name;
    m.frustumCulled = false;
    return m;
  }

  // GAME_DESIGN 18: the tunnel's ~2,300 shards, bars and blocks (~33k triangles) are drawn only over a window
  // around the glider (Low and Medium: 30 m behind to 170 m / 280 m ahead; High: 60 m behind to the far end), so
  // nothing costs while lean-svm is still far down the road or long passed. Each mesh keeps its instances in s
  // order with a master copy; the window's run is copied to the front and count set to its length.
  const AHEAD = { low: 170, medium: 280, high: Infinity };
  const BEHIND = { low: 30, medium: 30, high: 60 };
  function windowed(m, sList) {
    m.userData.win = { s: Float64Array.from(sList), mat: m.instanceMatrix.array.slice(), col: m.instanceColor ? m.instanceColor.array.slice() : null, lo: -1, hi: -1 };
    m.count = 0;
    m.visible = false;
  }
  function lowerBound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] < x) lo = mid + 1; else hi = mid; } return lo; }
  function slide(m, s) {
    const w = m.userData.win;
    if (!w) return;
    const q = PF.render.quality;
    const lo = lowerBound(w.s, s - (BEHIND[q] || 60)), hi = lowerBound(w.s, s + (AHEAD[q] === undefined ? Infinity : AHEAD[q]) + 1e-6);
    if (lo === w.lo && hi === w.hi) return;
    w.lo = lo; w.hi = hi;
    const n = Math.max(0, hi - lo);
    if (n) {
      m.instanceMatrix.array.set(w.mat.subarray(lo * 16, hi * 16), 0);
      m.instanceMatrix.needsUpdate = true;
      if (w.col) { m.instanceColor.array.set(w.col.subarray(lo * 3, hi * 3), 0); m.instanceColor.needsUpdate = true; }
    }
    m.count = n;
    m.visible = n > 0;
  }

  function build(ctx) {
    if (!M) { M = new THREE.Matrix4(); V = new THREE.Vector3(); }
    const B = ctx.built;
    const rng = PF.rng(PF.seedFor(ctx.repo.name, 3));
    const v = ctx.slot.v;
    const col = new THREE.Color();
    // Lean 4: crystal shards around the corridor, every 3 m, pointing inward
    const crystals = [];
    for (let d = 0; d < 5 * v; d += 3) {
      for (let k = 0; k < 9; k++) {
        const phi = (k / 9) * Math.PI * 2 + rng.range(-0.2, 0.2) + d * 0.013;
        const R = rng.range(11.5, 14);
        crystals.push({ s: ctx.slot.s0 + d, x: C.x + Math.cos(phi) * R * 1.05, y: C.y + Math.sin(phi) * R * 0.85, roll: phi - Math.PI / 2, len: rng.range(3.5, 8), w: rng.range(0.9, 1.8), pitch: rng.range(-0.35, 0.35) });
      }
    }
    B.crystal = inst(new THREE.CylinderGeometry(0, 0.5, 1, 6, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.18, metalness: 0.1, emissive: PF.color('#1f5b60'), emissiveIntensity: 0.6, flatShading: true }), crystals.length, 'crystal');
    crystals.forEach((c, i) => {
      ctx.path.matrixAt(c.s, c.x, c.y, M, { roll: c.roll, pitch: c.pitch, scale: V.set(c.w, c.len, c.w) });
      B.crystal.setMatrixAt(i, M);
      B.crystal.setColorAt(i, PF.colorInto(rng.chance(0.3) ? SEAL : rng.chance(0.5) ? CRYSTAL : TEAL, col));
    });
    // LCNF IR: a square lattice tube: frames every 8 m, longitudinal bars between them
    const bars = [];
    const half = 11, top = 6 + 9, bot = 6 - 9;
    for (let d = 5 * v; d < 10 * v; d += 8) {
      const s = ctx.slot.s0 + d;
      bars.push({ s, x: 0, y: top, sx: 2 * half, sy: 0.35, sz: 0.35 }, { s, x: 0, y: bot, sx: 2 * half, sy: 0.35, sz: 0.35 },
        { s, x: -half, y: 6, sx: 0.35, sy: top - bot, sz: 0.35 }, { s, x: half, y: 6, sx: 0.35, sy: top - bot, sz: 0.35 });
      for (const [x, y] of [[-half, top], [half, top], [-half, bot], [half, bot], [-half, 6], [half, 6], [0, top], [0, bot]]) {
        bars.push({ s: s + 4, x, y, sx: 0.28, sy: 0.28, sz: 8 });
      }
    }
    B.lattice = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: PF.color(TEAL), emissive: PF.color('#2a7f88'), emissiveIntensity: 0.55 }), bars.length, 'lattice');
    bars.forEach((b, i) => { ctx.path.matrixAt(b.s, b.x, b.y, M, { scale: V.set(b.sx, b.sy, b.sz) }); B.lattice.setMatrixAt(i, M); });
    // sBPF v3: hex bytecode blocks line the narrowed opening (x +-5, y 2 to 10)
    const blocks = [];
    for (let d = 10 * v; d < 15 * v; d += 3.2) {
      const s = ctx.slot.s0 + d + rng.range(-0.6, 0.6);
      for (const side of [-1, 1]) for (let k = 0; k < 4; k++) blocks.push({ s, x: side * (NARROW.x + 0.7 + rng.range(0, 1.6)), y: 2.6 + 2.2 * k, w: rng.range(0.8, 1.3) });
      for (let k = 0; k < 4; k++) {
        blocks.push({ s, x: -3.9 + 2.6 * k + rng.range(-0.4, 0.4), y: NARROW.y1 + 0.8 + rng.range(0, 1.2), w: rng.range(0.7, 1.1) });
        blocks.push({ s, x: -3.9 + 2.6 * k + rng.range(-0.4, 0.4), y: NARROW.y0 - 0.7, w: rng.range(0.8, 1.2) });
      }
    }
    B.blocks = inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: PF.color('#10181c'), emissiveIntensity: 1 }), blocks.length, 'blocks');
    const hexes = ['#2f3437', '#3a4652', '#c98d62', '#4fb3bf', '#7fe0d8', '#5c6670', '#dea584'];
    blocks.forEach((b, i) => {
      ctx.path.matrixAt(b.s, b.x, b.y, M, { scale: V.set(b.w, b.w, b.w) });
      B.blocks.setMatrixAt(i, M);
      B.blocks.setColorAt(i, PF.colorInto(hexes[rng.int(0, hexes.length - 1)], col));
    });
    for (const m of [B.crystal, B.lattice, B.blocks]) { if (m.instanceColor) m.instanceColor.needsUpdate = true; m.instanceMatrix.needsUpdate = true; ctx.root.add(m); }
    windowed(B.crystal, crystals.map((c) => c.s));
    windowed(B.lattice, bars.map((b) => b.s));
    windowed(B.blocks, blocks.map((b) => b.s));
    // ghost blocks: outlines in the corridor that dissolve 0.5 s before you reach them
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(7, 4.6, 5));
    B.ghosts = GHOSTS.map((g) => {
      const line = new THREE.LineSegments(edges, PF.render.bend(new THREE.LineBasicMaterial({ color: PF.color('#fbf7ee'), transparent: true, opacity: 0.85 })));
      line.name = 'lean-svm:ghost:' + g.text;
      line.matrixAutoUpdate = false;
      ctx.path.matrixAt(ctx.sAt(g.at), 0, 6, line.matrix);
      line.userData.at = g.at;
      ctx.root.add(line);
      return line;
    });
  }

  // ---- runtime ------------------------------------------------------------------------------------------------------
  function enter(ctx) {
    const l = ctx.local;
    l.base = PF.run.state.sorry.length;
    l.started = false;
    l.compiled = false;
    l.judged = false;
    l.shardAcc = 0;
    for (const g of ctx.built.ghosts) { g.visible = true; g.material.opacity = 0.85; }
  }

  function update(ctx) {
    const l = ctx.local;
    if (l.base === undefined) enter(ctx);
    const tau = ctx.time.tau;
    if (!l.started && tau >= 0) { l.started = true; l.base = PF.run.state.sorry.length; ctx.ui.hud.readout(ID, SECTIONS[0].name); }
    if (l.started && !l.compiled) {
      const sec = tau >= SECTIONS[2].t0 ? 2 : tau >= SECTIONS[1].t0 ? 1 : 0;
      if (l.sec !== sec) { l.sec = sec; ctx.ui.hud.readout(ID, SECTIONS[sec].name); }
    }
    if (!l.compiled && tau >= COMPILE_AT) {
      l.compiled = true;
      ctx.player.setCompact(true);
      ctx.ui.hud.readout(ID, COUNTER);
      ctx.spawn.label({ ds: COMPILE_AT + 0.9, x: 0, y: 10.2, text: COUNTER, source: 'fact' });
    }
    if (!l.judged && tau >= COMPILE_AT) {
      l.judged = true;
      const ok = PF.run.state.sorry.length === l.base;
      ctx.hero.result(ok, 'certified');
      if (ok) ctx.spawn.label({ ds: COMPILE_AT + 0.7, x: 0, y: 3.2, text: 'certified', source: 'fact' });
    }
  }

  function frame(ctx, dt) {
    const B = ctx.built, l = ctx.local;
    const tau = (ctx.player.s - ctx.slot.s0) / ctx.slot.v;
    slide(B.crystal, ctx.player.s); slide(B.lattice, ctx.player.s); slide(B.blocks, ctx.player.s);
    // ghost blocks fade out over the last 0.5 s before you reach them
    for (let i = 0; i < B.ghosts.length; i++) {
      const g = B.ghosts[i], at = g.userData.at;
      const k = PF.util.clamp((at - 0.5 - tau) / 0.5, 0, 1);
      g.visible = k > 0.001;
      g.material.opacity = 0.85 * k;
      const h = ctx.placed.labels ? ctx.placed.labels[SECTIONS.length + i] : null;   // its name tag dissolves with it
      if (h && l && !g.visible && !(l.gone & (1 << i))) {
        l.gone = (l.gone || 0) | (1 << i);
        if (typeof h.remove === 'function') h.remove();
      }
    }
    // Lean 4: glass proof shards are stripped off you (cosmetic)
    if (l && tau > 0.2 && tau < SECTIONS[0].t1 - 0.2) {
      l.shardAcc = (l.shardAcc || 0) + dt;
      if (l.shardAcc >= 0.35) { l.shardAcc = 0; ctx.fx.burst(ctx.player.worldPos, 'shard', 5, CRYSTAL); }
    }
  }

  function exit(ctx) { ctx.ui.hud.readout(ID, null); }

  function reset(ctx) {
    enter(ctx);
    ctx.ui.hud.readout(ID, null);
    if (ctx.player.compact) ctx.player.setCompact(false);   // a rollback to the era IV gate un-compiles you
  }

  function selfTest(L) {
    const out = [];
    const p = layout(L), r = L.repo;
    if (p.stars.length !== r.stars) out.push({ code: 'lean-svm:stars', msg: p.stars.length + ' stars, data ' + r.stars });
    if (p.rings.length !== r.rings.count) out.push({ code: 'lean-svm:rings', msg: p.rings.length + ' rings, data ' + r.rings.count });
    if (p.motes.length !== r.motes) out.push({ code: 'lean-svm:motes', msg: p.motes.length + ' motes, data ' + r.motes });
    if (p.bugs.length !== r.bugs) out.push({ code: 'lean-svm:bugs', msg: p.bugs.length + ' bugs, data ' + r.bugs });
    const v = L.slot.v;
    for (let i = 1; i < p.stars.length; i++) {
      const a = p.stars[i - 1], b = p.stars[i], ds = (b.ds - a.ds) * v;
      if (Math.abs(b.x - a.x) > 0.25 * ds + 1e-6 || Math.abs(b.y - a.y) > 0.2 * ds + 1e-6) { out.push({ code: 'lean-svm:strand', msg: 'stars ' + (i - 1) + ' and ' + i + ' break the strand rule' }); break; }
    }
    for (const s of p.stars) if (s.ds >= SECTIONS[2].t0 && (Math.abs(s.x) > NARROW.x - 0.9 || s.y < NARROW.y0 + 0.9 || s.y > NARROW.y1 - 0.9)) out.push({ code: 'lean-svm:narrow', msg: 'a star at ds ' + s.ds + ' sits in the sBPF blocks' });
    return out;
  }

  PF.register('hero', ID, {
    repo: ID, seconds: SEC, prebuild: true,
    layout, build, enter, update, frame, exit, reset, selfTest,
  });
}());
