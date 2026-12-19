/* Proof of Flight · js/bugs.js · owner PLAY · bugs, formations, pops, exploits, seal sweep · public API: PF.bugs */
(function () {
  'use strict';

  // Googly-eyed beetle bugs in path space (GAME_DESIGN 4.5, 13). They hover at their s with a 0.6 m, 1.3 Hz
  // bob and drift toward the player's x at 2 m/s (0.6x in era I); chasers fly at you at 10 m/s from about
  // 110 m out. Contact (the player's swept hitbox against the bug's sphere) is a sorry through
  // PF.run.sorry('bug', repo); the bug bounces off dazed. A lethal hit pops it: bug:pop at once, then an
  // 80 ms squash, confetti and the eyes fly off. From percolator on, a bug that passes you un-popped turns
  // into an exploit, flies to your tail and latches on with a tether (8 at most); a proof repo's commit sends
  // the cyan seal sweep that pops every latched exploit and every bug within 40 m ahead.
  // Drawing: one InstancedMesh per bug part from PF.assets.instanced('bug', 96), through PF.rings.kit's
  // bridge, with squash and stretch in the per-instance scale, flapping wings and pupils that follow you.

  const cfg = PF.cfg;
  const MAX_DRAW = 96;
  const MAX_LATCHED = 8;
  const ESCAPE_BEHIND = 5;        // its s < player s - 5 m (GAME_DESIGN 13)
  const SQUASH_SEC = 0.08;
  const DAZE_SEC = 0.7;
  const LATCH_SEC = 0.45;         // the flight to your tail
  const SEAL_SEC = 0.6;
  const SEAL_AHEAD = 40;
  const SEAL_STEP = 0.03;         // the seal's pops come at least 30 ms apart (GAME_DESIGN 16)
  const CHASE_FROM = 110;
  const DRIFT_FROM = 160;
  const DRAW_AHEAD = 700;
  // GAME_DESIGN 18: lower tiers draw bugs over a shorter reach (a 1 m bug 300 m out is a few pixels on a phone);
  // they grow in over the last 40 m, so nothing pops. Drawing only: the simulation never reads this.
  const DRAW_TIER = { high: 700, medium: 460, low: 300 };
  const GROW_IN = 40;
  const TELEPORT = 30;
  const EYES_MAX = 96;
  const TAU2 = Math.PI * 2;
  const DEG = Math.PI / 180;

  // the runtime flavour of each formation (placement shapes are PATH's; ARCHITECTURE 7.3's list plus 'ring'
  // for go and 'lines' for tex, which GAME_DESIGN 7.1 names)
  const FORMATIONS = {
    drift: {}, swarm: { jitter: 0.8 }, chase: {}, split: { split: true }, boss: { drift: 0.4 },
    helix: { circle: 1.2, hz: 0.6 }, grid: { drift: 0.5 }, lanes: { vs: -6, drift: 0.3 },
    gearRing: { spin: 0.7 }, ring: { spin: 0.5 }, coil: { bob: 2.0, bobHz: 1.6 }, frames: { drift: 0.5, hop: 1 },
    lattice: { drift: 0.4 }, lambda: { assemble: 5 }, lines: { flutter: 1.5 },
  };

  let kit = null;
  const bugs = [];                // live, dazed, latching and latched bugs, in spawn order
  const latchedList = [];         // the latched exploits (PF.bugs.latched())
  const groups = new Map();       // 'slot|formation' -> { sx, sy, n } for rotating formations
  const slotN = new Map();        // slot -> bugs spawned in it this pass
  const seals = [];               // { t0, s, x, y } sweep visuals
  const eyes = [];                // flying googly eyes: { t0, x0, y0, z0, vx, vy, vz, spin }
  let nextId = 1;
  let set = null, eyeMesh = null, tether = null, sealMesh = null;
  // One draw call for every bug (PF.assets.bake): the parts merged, the shell tinted per
  // instance, the wings and pupils posed in the vertex shader from a per-instance (flap, look x, look y). While the
  // model cannot be baked, the per-part set (kit.makeSet) draws as before.
  const BAKE = { key: 'bugs', parts: [{ node: 'wing_l', pose: 'pfRotZ(-aPfPose.x)' }, { node: 'wing_r', pose: 'pfRotZ(aPfPose.x)' },
    { node: 'pupils', pose: 'pfMove(aPfPose.y, aPfPose.z)' }], flag: 'shell', tint: 'instance', instanced: MAX_DRAW };
  const baked = { b: null, mesh: null, root: null, count: 0 };
  let bugC = null;
  function bakedSync() {
    const b = PF.assets.bake ? PF.assets.bake('bug', BAKE) : null;
    if (b === baked.b) return !!b;
    if (baked.mesh) { baked.mesh.parent.remove(baked.mesh); baked.mesh.dispose(); baked.mesh = null; }
    baked.b = b;
    if (!b) return false;
    const m = new THREE.InstancedMesh(b.geometry, b.material, MAX_DRAW);
    m.name = 'play:bugs:baked';
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DRAW * 3).fill(1), 3);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.visible = false;
    baked.root.add(m);
    baked.mesh = m;
    set.count = 0;                                 // the per-part set draws nothing while the baked mesh does
    set.commit();
    return true;
  }
  const bakedSet = {
    setAt(i, m4) { m4.toArray(baked.mesh.instanceMatrix.array, i * 16); },
    setPose(i, flap, lx, ly) { const a = baked.b.geometry.attributes.aPfPose.array; a[4 * i] = flap; a[4 * i + 1] = lx; a[4 * i + 2] = ly; },
    setColorAt(i, mat, hex) { PF.colorInto(hex, bugC); const a = baked.mesh.instanceColor.array; a[3 * i] = bugC.r; a[3 * i + 1] = bugC.g; a[3 * i + 2] = bugC.b; },
    set count(n) { baked.count = n; },
    commit() {
      const m = baked.mesh;
      m.count = baked.count;
      m.visible = baked.count > 0;
      if (!baked.count) return;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
      baked.b.geometry.attributes.aPfPose.needsUpdate = true;
    },
  };
  let prevS = 0, prevX = 0, prevY = 0, havePrev = false;
  let byName = new Map();
  let exploitFrom = Infinity;     // the percolator slot index
  let lastProof = null;           // the last proof repo: its seal shows the bio
  let rngFx = null;
  let labelT = -9;
  const fxList = [];
  let colors = null;

  // scratch (made in init, so nothing touches THREE at load)
  let F = null, M = null, R = null, W = null, PUP = null, V = null, V2 = null, XB = null, SC = null, E = null;
  function makeScratch() {
    F = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
    M = new THREE.Matrix4(); R = new THREE.Matrix4(); W = new THREE.Matrix4(); PUP = new THREE.Matrix4();
    V = new THREE.Vector3(); V2 = new THREE.Vector3(); XB = new THREE.Vector3(); SC = new THREE.Vector3(); E = new THREE.Euler();
  }
  const pathOut = { s: 0, x: 0, y: 0 };
  const mopts = { scale: 1 };

  function repoEntry(x) {
    if (!x) return null;
    if (typeof x === 'string') return byName.get(x) || null;
    if (typeof x === 'object' && x.name) return byName.get(x.name) || x;
    return null;
  }
  const clamp = PF.util.clamp;

  // ---- the bug model's pieces (ASSETS 4), used until procgen registers 'bug' ----------------------------------------------
  function bugTemplate() {
    const g = new THREE.Group();
    g.name = 'bug';
    const lam = (name, hex) => kit.bendMat(new THREE.MeshLambertMaterial({ color: PF.color(hex) }), name);
    const shell = lam('shell', '#ffffff'), belly = lam('belly', '#9b2236'), eye = lam('eye', '#fbf7ee'), pupil = lam('pupil', '#1d1a18');
    eye.emissive = PF.color('#3a3632');
    const body = new THREE.Group();
    body.name = 'body';
    const dome = new THREE.Mesh(kit.placed(new THREE.IcosahedronGeometry(0.5, 1), 0, 0.04, 0.02, 0, 0, 0, 1.0, 0.72, 1.12), shell);
    dome.name = 'body_shell';
    const legs = [];
    for (const sx of [-1, 1]) for (const z of [-0.28, 0, 0.28]) {
      legs.push(kit.placed(new THREE.CylinderGeometry(0.035, 0.03, 0.34, 5), sx * 0.42, -0.24, z, 0, 0, sx * 0.9));
    }
    for (const sx of [-1, 1]) legs.push(kit.placed(new THREE.CylinderGeometry(0.02, 0.02, 0.36, 5), sx * 0.12, 0.42, -0.5, -0.6, 0, sx * -0.35));
    const under = new THREE.Mesh(kit.mergeGeometries([kit.placed(new THREE.SphereGeometry(0.42, 12, 8), 0, -0.13, 0.02, 0, 0, 0, 1.0, 0.5, 1.15)].concat(legs)), belly);
    under.name = 'body_belly';
    body.add(dome, under);
    g.add(body);
    for (const side of [-1, 1]) {      // wing cases: hinge on the spine, flap about local Z
      const wing = new THREE.Mesh(kit.placed(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI, 0, Math.PI / 2), side * 0.27, 0, 0.05,
        0, side > 0 ? 0 : Math.PI, 0, 0.56, 0.5, 1.05), shell);
      wing.name = side < 0 ? 'wing_l' : 'wing_r';
      wing.position.set(side * 0.02, 0.12, 0);
      g.add(wing);
    }
    const eyes = new THREE.Mesh(kit.mergeGeometries([kit.placed(new THREE.SphereGeometry(0.18, 14, 10), -0.2, 0.26, -0.44),
      kit.placed(new THREE.SphereGeometry(0.18, 14, 10), 0.2, 0.26, -0.44)]), eye);
    eyes.name = 'eyes';
    g.add(eyes);
    const pupils = new THREE.Mesh(kit.mergeGeometries([kit.placed(new THREE.CircleGeometry(0.085, 14), -0.2, 0.26, -0.64, 0, Math.PI, 0),
      kit.placed(new THREE.CircleGeometry(0.085, 14), 0.2, 0.26, -0.64, 0, Math.PI, 0)]), pupil);
    pupils.name = 'pupils';
    g.add(pupils);
    return g;
  }
  function eyeGeometry() {            // a googly eye: white ball with a dark pupil cap facing -Z
    const geo = new THREE.SphereGeometry(0.17, 12, 8).toNonIndexed();
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const white = PF.color('#fbf7ee'), dark = PF.color('#1d1a18');
    for (let i = 0; i < p.count; i++) {
      const c = p.getZ(i) < -0.11 ? dark : white;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }

  // ---- spawning ----------------------------------------------------------------------------------------------------------
  // o: { slot, repo, s, x, y, kind: 'normal'|'armoured'|'chaser'|'harmless'|'boss', hp,
  //      motion?: {bobAmp, bobHz, driftToPlayer, vs, path?: fn(tau, out)}, formation?, tint?, size? }
  function spawn(o) {
    const spec = o || {};
    const repo = repoEntry(spec.repo);
    const slot = Number.isFinite(spec.slot) ? spec.slot : (repo ? repo.index : -1);
    const kind = ['normal', 'armoured', 'chaser', 'harmless', 'boss'].indexOf(spec.kind) >= 0 ? spec.kind : 'normal';
    const fam = repo && PF.data.families ? PF.data.families[repo.family] : null;
    const formation = typeof spec.formation === 'string' && FORMATIONS[spec.formation] ? spec.formation : (fam && FORMATIONS[fam.formation] ? fam.formation : 'drift');
    const mo = spec.motion || {};
    const eraI = repo && PF.data.eras.length && repo.era === PF.data.eras[0].id;
    let hp = Number(spec.hp) > 0 ? Math.round(Number(spec.hp)) : 1;
    if (kind === 'armoured' && hp < 2) hp = 3;
    if (kind === 'boss' && !(Number(spec.hp) > 0)) hp = 24;
    const size = Number(spec.size) > 0 ? Number(spec.size) : Number(spec.scale) > 0 ? Number(spec.scale)
      : kind === 'boss' ? 2.4 : kind === 'armoured' ? 1.25 : 1;
    const nth = slotN.get(slot) || 0;     // the bug's index in its slot: phases come from it, so runs repeat
    slotN.set(slot, nth + 1);
    const b = {
      id: nextId++, slot, repo, repoName: repo ? repo.name : (typeof spec.repo === 'string' ? spec.repo : null),
      kind, formation, hp, hpMax: hp, size, alive: true, popped: false, hits: 0,
      s: Number(spec.s) || 0, x: Number(spec.x) || 0, y: Number.isFinite(spec.y) ? spec.y : cfg.start.y,
      s0: Number(spec.s) || 0, x0: Number(spec.x) || 0, y0: Number.isFinite(spec.y) ? spec.y : cfg.start.y,
      bobAmp: Number.isFinite(mo.bobAmp) ? mo.bobAmp : 0.6, bobHz: Number.isFinite(mo.bobHz) ? mo.bobHz : 1.3,
      drift: Number.isFinite(mo.driftToPlayer) ? mo.driftToPlayer : 2 * (eraI ? 0.6 : 1),
      vs: Number(mo.vs) || 0, path: typeof mo.path === 'function' ? mo.path : null,
      chase: kind === 'chaser' ? Math.abs(Number(mo.vs) || 10) : 0,
      splits: !!spec.split || formation === 'split', assembles: !!spec.assemble || formation === 'lambda',
      tint: spec.tint !== undefined ? kit.hexNum(spec.tint, colors.normal) : null,
      state: 'live', t0: PF.time.t, popT: 0, popBy: null, flashT: -9, slowUntil: 0, dazeT: 0, dvx: 0, dvy: 0,
      latchT: 0, lx: 0, ly: 0, ls: 0, latchK: 0, sealAt: 0, child: !!spec.child, split: false,
      phase: (((slot + 1) * 0.618034 + nth * 0.754877) % 1) * TAU2, scatterX: 0, scatterY: 0, gk: null,
    };
    const fl = FORMATIONS[formation];
    if (b.assembles) {                // lazy cubes: scattered until you near
      const a = b.phase * 3.1, r = (fl.assemble || 5) * (0.6 + 0.4 * Math.sin(b.phase * 7.3));
      b.scatterX = Math.cos(a) * r; b.scatterY = Math.sin(a) * r * 0.6;
    }
    if (fl.spin) {
      b.gk = slot + '|' + formation;
      const g = groups.get(b.gk) || { sx: 0, sy: 0, n: 0 };
      g.sx += b.x0; g.sy += b.y0; g.n++;
      groups.set(b.gk, g);
    }
    if (PF.player && b.s < PF.player.s - ESCAPE_BEHIND) { b.state = 'escaped'; b.alive = false; }
    bugs.push(b);
    return b;
  }

  function release(b) {
    b.alive = false;
    b.state = 'gone';
  }
  function clearSlot(i) {
    for (let k = bugs.length - 1; k >= 0; k--) {
      const b = bugs[k];
      if (b.slot !== i || b.state === 'latched' || b.state === 'latching') continue;
      release(b);
      bugs.splice(k, 1);
    }
    for (const key of Array.from(groups.keys())) if (key.split('|')[0] === String(i)) groups.delete(key);
    slotN.delete(i);
  }
  function clearAll() {
    for (const b of bugs) release(b);
    bugs.length = 0;
    latchedList.length = 0;
    groups.clear();
    slotN.clear();
    seals.length = 0;
    eyes.length = 0;
    for (const f of fxList) f.handle.remove();
    fxList.length = 0;
  }

  // ---- motion ----------------------------------------------------------------------------------------------------------------
  function move(b, dt, t, p) {
    const fl = FORMATIONS[b.formation];
    const ahead = b.s - p.s;
    const slow = t < b.slowUntil ? 0.7 : 1;
    const assist = PF.run.state.assist ? 0.6 : 1;
    if (b.chase && ahead > 0 && ahead < CHASE_FROM) {
      b.s0 -= b.chase * slow * assist * dt;   // flies at you, 10 m/s relative to the road
      b.x0 += clamp(p.x - b.x0, -1, 1) * 3 * slow * assist * dt;
      b.y0 += clamp(p.y - b.y0, -1, 1) * 2 * slow * assist * dt;
    } else if (ahead > 0 && ahead < DRIFT_FROM) {
      const d = p.x - b.x0;
      const v = b.drift * (fl.drift !== undefined ? fl.drift : 1) * slow * assist;
      b.x0 += clamp(d, -v * dt, v * dt);
      if (fl.vs && ahead < 120) b.s0 += fl.vs * slow * assist * dt;
    }
    if (b.vs && !b.chase && ahead > -ESCAPE_BEHIND && ahead < DRIFT_FROM) b.s0 += b.vs * slow * dt;
    let x = b.x0, y = b.y0 + (b.bobAmp * (fl.bob || 1)) * Math.sin(TAU2 * (fl.bobHz || b.bobHz) * t + b.phase), s = b.s0;
    if (fl.spin && b.gk) {
      const g = groups.get(b.gk);
      if (g && g.n > 1) {
        const cx = g.sx / g.n, cy = g.sy / g.n, a = fl.spin * t;
        const ox = b.x0 - cx, oy = b.y0 - cy, c = Math.cos(a), sn = Math.sin(a);
        x = cx + ox * c - oy * sn;
        y = cy + ox * sn + oy * c + (y - b.y0);
      }
    }
    if (fl.circle) { x += fl.circle * Math.sin(TAU2 * fl.hz * t + b.phase); y += fl.circle * Math.cos(TAU2 * fl.hz * t + b.phase); }
    if (fl.flutter) x += fl.flutter * Math.sin(TAU2 * 0.4 * t + b.phase);
    if (fl.jitter) { x += fl.jitter * Math.sin(t * 7.1 + b.phase * 3); y += fl.jitter * 0.6 * Math.sin(t * 5.3 + b.phase * 5); }
    if (fl.hop) y += 0.8 * Math.max(0, Math.sin(TAU2 * 0.8 * t + b.phase));
    if (b.assembles) {
      const k = clamp((ahead - 30) / 90, 0, 1);
      x += b.scatterX * k; y += b.scatterY * k;
    }
    if (b.path) {
      const sl = PF.layout.slots[b.slot];
      const tau = sl && sl.v > 0 ? (p.s - sl.s0) / sl.v : t;
      pathOut.s = s; pathOut.x = x; pathOut.y = y;
      const res = b.path(tau, pathOut);
      const src = res && typeof res === 'object' ? res : pathOut;
      if (Number.isFinite(src.s)) s = src.s;
      if (Number.isFinite(src.x)) x = src.x;
      if (Number.isFinite(src.y)) y = src.y;
    }
    b.s = s;
    b.x = clamp(x, cfg.corridor.xMin + 0.3, cfg.corridor.xMax - 0.3);
    b.y = clamp(y, cfg.corridor.yMin + 0.2, cfg.corridor.yMax - 0.2);
  }

  // ---- hits, pops, escapes and exploits -----------------------------------------------------------------------------------------
  function sweepD2(s, x, y, ps, px, py) {
    const ds = ps - prevS, dx = px - prevX, dy = py - prevY;
    const qs = s - prevS, qx = x - prevX, qy = y - prevY;
    const L = ds * ds + dx * dx + dy * dy;
    let u = L > 1e-9 ? (qs * ds + qx * dx + qy * dy) / L : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const es = qs - ds * u, ex = qx - dx * u, ey = qy - dy * u;
    return es * es + ex * ex + ey * ey;
  }
  function later(handle, sec) { if (handle) fxList.push({ t: PF.time.t + sec, handle }); }
  function worldOf(b, out) { return PF.path.toWorld(b.s, b.x, b.y, out); }

  // contact: a sorry, and the bug bounces off dazed (also callable by PATH's collide.js)
  function contact(b) {
    if (!b || !b.alive || b.state !== 'live' || b.kind === 'harmless') return false;
    const p = PF.player;
    if (p && typeof p.isInvulnerable === 'function' && p.isInvulnerable()) return false;
    const hit = PF.run.sorry('bug', b.repo || b.repoName);
    if (hit) b.hits++;
    b.state = 'dazed';
    b.dazeT = PF.time.t;
    const away = b.x >= p.x ? 1 : -1;
    b.dvx = away * 9; b.dvy = -2;
    worldOf(b, V);
    PF.fx.burst(V, 'spark', 10, '#fbf7ee');
    return hit;
  }

  function popEffects(b) {
    worldOf(b, V);
    const hex = kit.hexStr(shellOf(b));
    PF.fx.burst(V, 'confetti', b.kind === 'boss' ? 40 : 16, hex);
    PF.fx.burst(V, 'pop', 1, '#fbf7ee');
    // the googly eyes fly off (cosmetic, stream 3)
    const f = PF.path.frameAt(b.s, F);
    for (let k = 0; k < 2 && eyes.length < EYES_MAX; k++) {
      const side = k ? 1 : -1;
      const sp = 3 + 3 * rngFx.next();
      eyes.push({ t0: PF.time.t, x0: V.x + f.b.x * side * 0.2 * b.size, y0: V.y + 0.26 * b.size, z0: V.z + f.b.z * side * 0.2 * b.size,
        vx: f.b.x * side * sp + f.t.x * -2, vy: 5 + 3 * rngFx.next(), vz: f.b.z * side * sp + f.t.z * -2,
        spin: (rngFx.next() - 0.5) * 30, size: b.size });
    }
  }
  function scoreLabel(b, pts, hex) {
    if (pts <= 0 || PF.time.t - labelT < 0.08) return;
    labelT = PF.time.t;
    if (b.s - PF.player.s < 16) { kit.score('+' + PF.util.fmtInt(pts), hex, { size: 0.7, x: -1.6, y: 1.6, z: -5, life: 0.7, rise: 1.8 }); return; }
    PF.path.toWorld(b.s, b.x, b.y + 0.9 * b.size, V);
    kit.score('+' + PF.util.fmtInt(pts), hex, { pos: V, size: 0.8, life: 0.7, rise: 2.2 });
  }

  function pop(b, by) {
    if (!b || !b.alive || b.popped) return false;
    const exploit = b.state === 'latched' || b.state === 'latching';
    b.popped = true;
    b.alive = false;
    b.wasExploit = exploit;
    b.state = 'popping';
    b.popT = PF.time.t;
    b.popBy = by || 'spec';
    const st = PF.run.state, before = st.score;
    const payload = { repo: b.repoName, id: b.id, by: b.popBy };
    if (exploit) payload.exploit = true;
    PF.bus.emit('bug:pop', payload);
    scoreLabel(b, st.score - before, exploit ? '#ff6b7f' : '#fbf7ee');
    if (exploit) { const k = latchedList.indexOf(b); if (k >= 0) latchedList.splice(k, 1); }
    // erlang's split: each pop releases 2 half-size bugs, once
    if (b.splits && !b.child && by !== 'seal' && by !== 'keeper' && !exploit) {
      for (const side of [-1, 1]) {
        spawn({ slot: b.slot, repo: b.repo, s: b.s + 2, x: b.x + side * 1.1, y: b.y + 0.4, kind: 'normal', hp: 1,
          formation: 'drift', size: b.size * 0.5, child: true });
      }
    }
    return true;
  }

  function damage(b, n, by) {
    if (!b || !b.alive || b.popped || b.state === 'dazed') return false;
    b.hp -= Math.max(0, Number(n) || 1);
    b.flashT = PF.time.t;
    if (b.hp <= 0) return pop(b, by);
    PF.bus.emit('bug:hit', { repo: b.repoName, id: b.id, hp: b.hp, by: by || null });
    worldOf(b, V);
    PF.fx.burst(V, 'shard', 6, '#fbf7ee');
    return false;
  }
  function slow(b, sec) { if (b && b.alive) b.slowUntil = Math.max(b.slowUntil, PF.time.t + sec); }
  function remove(b) {             // a segment takes a bug away without a pop (no event, no points)
    if (!b || b.state === 'gone') return false;
    const k = latchedList.indexOf(b);
    if (k >= 0) latchedList.splice(k, 1);
    release(b);
    return true;
  }

  function escape(b, p) {
    b.state = 'escaped';
    if (b.kind === 'harmless') return;
    PF.bus.emit('bug:escape', { repo: b.repoName, id: b.id });
    if (b.kind === 'boss' || PF.layout.slotAt(p.s) < exploitFrom) return;
    if (PF.guns && typeof PF.guns.keeperIntercept === 'function' && PF.guns.keeperIntercept(b)) {
      b.state = 'live';
      pop(b, 'keeper');
      return;
    }
    let n = 0;
    for (const o of bugs) if (o.state === 'latched' || o.state === 'latching') n++;
    if (n >= MAX_LATCHED) { b.state = 'gone'; b.alive = false; return; }   // more are discarded
    b.state = 'latching';
    b.latchT = PF.time.t;
    b.ls = b.s - p.s; b.lx = b.x - p.x; b.ly = b.y - p.y;   // the flight starts where it escaped, relative to you
    b.latchK = n;
  }
  function latchPos(b, p, t, out) {      // small, dangling under and behind the glider's tail on their tethers
    const k = b.latchK;
    const side = k % 2 ? 1 : -1;
    const row = Math.floor(k / 2);
    const ts = -0.9 - 0.45 * row, tx = side * (0.75 + 0.3 * row), ty = -0.85 - 0.18 * row + 0.12 * Math.sin(t * 6 + b.phase);
    if (b.state === 'latching') {
      const e = clamp((t - b.latchT) / LATCH_SEC, 0, 1), q = 1 - (1 - e) * (1 - e) * (1 - e);
      out.s = p.s + b.ls + (ts - b.ls) * q; out.x = p.x + b.lx + (tx - b.lx) * q; out.y = p.y + b.ly + (ty - b.ly) * q;
    } else { out.s = p.s + ts; out.x = p.x + tx; out.y = p.y + ty; }
  }

  // the seal (GAME_DESIGN 13): pops the latched exploits and every bug within 40 m ahead; returns the count
  function sweep(repo) {
    const p = PF.player;
    const t = PF.time.t;
    const targets = [];
    for (const b of bugs) {
      if (b.state === 'latched' || b.state === 'latching') targets.push({ b, at: 0 });
      else if (b.alive && b.state === 'live') {
        const d = b.s - p.s;
        if (d >= -2 && d <= SEAL_AHEAD) targets.push({ b, at: SEAL_SEC * Math.max(0, d) / SEAL_AHEAD });
      }
    }
    targets.sort((a, c) => a.at - c.at);
    let at = 0;
    for (let k = 0; k < targets.length; k++) {
      at = Math.max(targets[k].at, k ? at + SEAL_STEP : 0.02);
      targets[k].b.sealAt = t + at;
      targets[k].b.sealed = true;
    }
    latchedList.length = 0;          // sealed: they pop over the next few 30 ms steps, the cap is restored now
    seals.push({ t0: t, s: p.s, x: p.x, y: p.y });
    PF.path.toWorld(p.s, p.x, p.y, V);
    PF.fx.burst(V, 'seal', 48, colors.seal);
    later(PF.fx.halo(true, V.clone(), 3.2, colors.seal), 0.3);
    const name = typeof repo === 'string' ? repo : repo && repo.name ? repo.name : null;
    PF.bus.emit('seal:sweep', { repo: name, popped: targets.length });
    if (name && lastProof && name === lastProof && PF.data.profile && PF.data.profile.bio) {
      const host = String(PF.data.profile.url || '').replace(/^https:\/\//, '');
      PF.path.toWorld(p.s + 16, p.x, p.y + 2.2, V);
      kit.score('"' + PF.data.profile.bio + '" (bio, ' + host + ')', colors.seal, { size: 0.85, y: 2.6, z: -14, life: 2.5, rise: 0, style: 'tag' });
    }
    return targets.length;
  }

  function popAll(filter) {
    let n = 0;
    const by = filter && typeof filter === 'object' && filter.by ? filter.by : 'companion';
    for (const b of bugs.slice()) {
      if (!b.alive || b.popped) continue;
      if (typeof filter === 'function' && !filter(b)) continue;
      if (filter && typeof filter === 'object') {
        if (filter.slot !== undefined && b.slot !== filter.slot) continue;
        if (filter.repo !== undefined && b.repoName !== (filter.repo && filter.repo.name ? filter.repo.name : filter.repo)) continue;
        if (filter.kind !== undefined && b.kind !== filter.kind) continue;
      }
      if (pop(b, by)) n++;
    }
    return n;
  }
  function forEachNear(s, range, fn) {
    for (let k = 0; k < bugs.length; k++) {
      const b = bugs[k];
      if (b.alive && !b.popped && b.state === 'live' && Math.abs(b.s - s) <= range) fn(b);
    }
  }

  // ---- the step ---------------------------------------------------------------------------------------------------------------
  function step(dt) {
    const p = PF.player;
    const ps = p.s, px = p.x, py = p.y;
    if (Number.isFinite(p.prevS)) { prevS = p.prevS; prevX = p.prevX; prevY = p.prevY; havePrev = true; }   // PILOT's sweep start
    if (!havePrev || Math.abs(ps - prevS) > TELEPORT) { prevS = ps; prevX = px; prevY = py; havePrev = true; }
    const t = PF.time.t;
    const active = PF.run.state.active;
    const reach = (p.hitR || cfg.hit.r);
    for (let k = 0; k < bugs.length; k++) {
      const b = bugs[k];
      switch (b.state) {
        case 'live': {
          if (!b.alive) { b.state = 'gone'; break; }            // released by its owner (handle.alive = false)
          if (b.sealed && t >= b.sealAt) { pop(b, 'seal'); break; }
          move(b, dt, t, p);
          if (active && b.kind !== 'harmless') {
            const r = reach + cfg.hit.bugR * b.size;
            if (Math.abs(b.s - ps) < r + 2 && sweepD2(b.s, b.x, b.y, ps, px, py) <= r * r) { contact(b); break; }
          }
          if (active && b.s < ps - ESCAPE_BEHIND) escape(b, p);
          break;
        }
        case 'dazed': {
          const k2 = t - b.dazeT;
          b.x += b.dvx * dt; b.y += b.dvy * dt; b.dvy -= 6 * dt;
          if (k2 > DAZE_SEC) { b.state = 'escaped'; b.alive = false; }
          break;
        }
        case 'latching': case 'latched': {
          latchPos(b, p, t, pathOut);
          b.s = pathOut.s; b.x = pathOut.x; b.y = pathOut.y;
          if (b.sealed && t >= b.sealAt) { pop(b, 'seal'); break; }
          if (b.state === 'latching' && !b.sealed && t - b.latchT >= LATCH_SEC) {
            b.state = 'latched';
            latchedList.push(b);
            PF.bus.emit('exploit:latch', { count: latchedList.length });
          }
          break;
        }
        case 'popping':
          if (t - b.popT >= SQUASH_SEC) { popEffects(b); b.state = 'gone'; }
          break;
        default: break;
      }
    }
    // drop what is gone, and escaped bugs well behind
    for (let k = bugs.length - 1; k >= 0; k--) {
      const b = bugs[k];
      if (b.state === 'gone' || (b.state === 'escaped' && b.s < ps - 60)) { b.alive = false; bugs.splice(k, 1); }
    }
    for (let k = eyes.length - 1; k >= 0; k--) if (t - eyes[k].t0 > 0.9) eyes.splice(k, 1);
    for (let k = seals.length - 1; k >= 0; k--) if (t - seals[k].t0 > SEAL_SEC) seals.splice(k, 1);
    prevS = ps; prevX = px; prevY = py;
  }

  // ---- drawing ------------------------------------------------------------------------------------------------------------------
  function shellOf(b) {
    if (b.state === 'latched' || b.state === 'latching' || (b.state === 'popping' && b.wasExploit)) return colors.exploit;
    if (b.tint !== null) return b.tint;
    if (b.kind === 'armoured') return colors.armoured;
    if (b.kind === 'harmless') return colors.harmless;
    return colors.normal;
  }
  function frame() {
    if (!set) return;
    const t = PF.time.t;
    const clock = performance.now() / 1000;        // cosmetic flutter only
    const p = PF.player;
    for (let k = fxList.length - 1; k >= 0; k--) if (t >= fxList[k].t || PF.phase === 'title') { fxList[k].handle.remove(); fxList.splice(k, 1); }
    let n = 0, nt = 0;
    const tp = tether.geometry.attributes.position.array;
    PF.path.toWorld(p.s - 0.9, p.x, p.y, V2);       // the glider's tail
    const reach = DRAW_TIER[PF.render && PF.render.quality] || DRAW_AHEAD;
    const bk = bakedSync();
    const S = bk ? bakedSet : set;
    for (let k = 0; k < bugs.length && n < MAX_DRAW; k++) {
      const b = bugs[k];
      const d = b.s - p.s;
      if (b.state === 'gone' || b.state === 'escaped' || d > reach || d < -40) continue;
      // squash and stretch: y 0.6 to 1.3, x and z 1/sqrt(y) (ASSETS 4)
      let sy = 1 + 0.12 * Math.sin(clock * 9 + b.phase), sxz = 1 / Math.sqrt(sy);
      let roll = 0.12 * Math.sin(clock * 3.1 + b.phase), yaw = 0.25 * Math.sin(clock * 1.7 + b.phase * 2);
      if (b.state === 'popping') {
        const q = clamp((t - b.popT) / SQUASH_SEC, 0, 1);
        sy = 1 + (0.4 - 1) * q; sxz = 1 + 0.6 * q;
      } else if (t - b.flashT < 0.12) { sy = 1.3; sxz = 0.88; }
      else if (b.state === 'dazed') { roll = (t - b.dazeT) * 14; }
      else if (b.chase && d > 0 && d < CHASE_FROM) { sy = 0.8; sxz = 1.15; }
      if (b.assembles && b.state === 'live') {
        const q = clamp((d - 30) / 90, 0, 1);
        roll += q * clock * 2.3; yaw += q * clock * 1.9;
      }
      let born = clamp((t - b.t0) / 0.25, 0, 1);
      born = born < 1 ? born * (1.15 - 0.15 * born) : 1;
      let sc = b.size * born;
      if (b.state === 'latched' || b.state === 'latching' || (b.state === 'popping' && b.wasExploit)) {
        sc *= b.state === 'latching' ? 0.65 - 0.2 * clamp((t - b.latchT) / LATCH_SEC, 0, 1) : 0.45;
      } else if (d < 0) sc *= clamp(1 + d / 5, 0, 1);       // a bug you passed shrinks away before it reaches the camera
      else if (d > reach - GROW_IN) sc *= clamp((reach - d) / GROW_IN, 0, 1);   // grows in at the tier's reach
      if (b.state === 'dazed') sc *= clamp(1 - (t - b.dazeT) / DAZE_SEC, 0, 1);
      if (sc <= 0.001) continue;
      PF.path.frameAt(b.s, F);
      XB.copy(F.b).negate();
      M.makeBasis(XB, F.n, F.t);
      M.setPosition(F.p.x + b.x * F.b.x + b.y * F.n.x, F.p.y + b.x * F.b.y + b.y * F.n.y, F.p.z + b.x * F.b.z + b.y * F.n.z);
      E.set(0, yaw, roll, 'YXZ');
      R.makeRotationFromEuler(E);
      M.multiply(R).scale(SC.set(sc * sxz, sc * sy, sc * sxz));
      S.setAt(n, M);
      // wings flap at 8 Hz, up to 35 degrees; pupils look at you within 0.06 m
      const flap = 35 * DEG * (0.5 + 0.5 * Math.sin(clock * TAU2 * 8 + b.phase));
      const lx = clamp(-(p.x - b.x) * 0.02, -0.06, 0.06), ly = clamp((p.y - b.y) * 0.02, -0.06, 0.06);
      if (bk) S.setPose(n, flap, lx, ly);
      else {
        W.makeRotationZ(-flap); set.setNodeAt(n, 'wing_l', W);
        W.makeRotationZ(flap); set.setNodeAt(n, 'wing_r', W);
        PUP.makeTranslation(lx, ly, 0); set.setNodeAt(n, 'pupils', PUP);
      }
      let shell = shellOf(b);
      if (t - b.flashT < 0.08 || b.state === 'popping') shell = kit.mixHex(shell, 0xffffff, 0.6);
      S.setColorAt(n, 'shell', shell);
      n++;
      if ((b.state === 'latched' || b.state === 'latching') && nt < MAX_LATCHED) {
        worldOf(b, V);
        tp[nt * 6] = V.x; tp[nt * 6 + 1] = V.y; tp[nt * 6 + 2] = V.z;
        tp[nt * 6 + 3] = V2.x; tp[nt * 6 + 4] = V2.y; tp[nt * 6 + 5] = V2.z;
        nt++;
      }
    }
    S.count = n;
    S.commit();
    tether.geometry.setDrawRange(0, nt * 2);
    tether.geometry.attributes.position.needsUpdate = nt > 0;
    tether.visible = nt > 0;
    // flying eyes
    let ne = 0;
    for (const e of eyes) {
      const q = t - e.t0;
      M.makeRotationFromEuler(E.set(e.spin * q, e.spin * 0.7 * q, 0));
      M.setPosition(e.x0 + e.vx * q, e.y0 + e.vy * q - 9 * q * q, e.z0 + e.vz * q);
      M.scale(SC.set(e.size, e.size, e.size));
      eyeMesh.setMatrixAt(ne++, M);
    }
    eyeMesh.count = ne;
    eyeMesh.visible = ne > 0;
    if (ne) eyeMesh.instanceMatrix.needsUpdate = true;
    // the seal sweep: a cyan ring racing 40 m ahead as it widens
    if (seals.length) {
      const sw = seals[seals.length - 1];
      const q = clamp((t - sw.t0) / SEAL_SEC, 0, 1);
      mopts.scale = 1.5 + 10.5 * q;
      PF.path.matrixAt(p.s + SEAL_AHEAD * q, sw.x, sw.y, sealMesh.matrix, mopts);
      sealMesh.material.opacity = 0.9 * (1 - q);
      sealMesh.visible = true;
    } else sealMesh.visible = false;
  }

  function init() {
    makeScratch();
    kit = PF.rings.kit;
    const D = PF.data;
    byName = new Map(D.repos.map((r) => [r.name, r]));
    const C = D.constants || {};
    colors = {
      normal: kit.hexNum(C.bugShell, 0xff3b5c), exploit: kit.hexNum(C.exploitShell, 0xc2183a), armoured: 0xd0304e,
      harmless: 0xffb0bd, seal: C.seal || '#7fe0d8', tether: C.exploitTether || '#ff6b7f',
    };
    const perc = D.repos.find((r) => r.hero === 'percolator');
    exploitFrom = perc ? perc.index : Infinity;
    const proofs = D.repos.filter((r) => r.proof);
    lastProof = proofs.length ? proofs[proofs.length - 1].name : null;
    rngFx = PF.rng(PF.seedFor('bugs', 3));
    const root = new THREE.Group();
    root.name = 'play:bugs';
    PF.render.roots.world.add(root);
    set = kit.makeSet('bug', MAX_DRAW, {}, { nodes: ['body', 'wing_l', 'wing_r', 'eyes', 'pupils'], template: kit.fallbackTemplate('bug', bugTemplate) });
    root.add(set.group);
    baked.root = root;
    bugC = new THREE.Color();
    eyeMesh = new THREE.InstancedMesh(eyeGeometry(), kit.bendMat(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })), EYES_MAX);
    eyeMesh.name = 'play:flyingEyes';
    eyeMesh.count = 0;
    eyeMesh.visible = false;
    eyeMesh.frustumCulled = false;
    eyeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(eyeMesh);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_LATCHED * 6), 3).setUsage(THREE.DynamicDrawUsage));
    tether = new THREE.LineSegments(tg, kit.bendMat(new THREE.LineBasicMaterial({ color: PF.color(colors.tether), transparent: true, opacity: 0.85 })));
    tether.name = 'play:tethers';
    tether.frustumCulled = false;
    tether.visible = false;
    root.add(tether);
    sealMesh = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 64), kit.bendMat(new THREE.MeshBasicMaterial({ color: PF.color(colors.seal),
      transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })));
    sealMesh.name = 'play:seal';
    sealMesh.matrixAutoUpdate = false;
    sealMesh.frustumCulled = false;
    sealMesh.visible = false;
    root.add(sealMesh);
    PF.bus.on('phase:change', (e) => { if (e.to === 'title') clearAll(); });
  }

  PF.bugs = {
    spawn,                // -> handle { id, alive, hits, hp, s, x, y, kind, ... }
    damage,               // (bug, n, by) -> true when it popped
    forEachNear,          // (s, range, fn(bug)) live bugs within range of s
    popAll,               // (filter: fn(bug) | {slot, repo, kind, by}) -> count
    clearSlot,
    latched() { return latchedList; },
    sweep,                // (repo) the seal: returns how many it pops
    contact,              // (bug) a bug touched the player: sorry and bounce (bugs.js tests contact itself)
    slow,                 // (bug, sec) Splash's 30% slow
    remove,               // (bug) take it away silently (a set piece's wave ends)
    live() { return bugs; },
    formations: Object.keys(FORMATIONS),
  };

  PF.register('module', 'bugs', {
    order: 42,
    init,
    runStart() { clearAll(); havePrev = false; nextId = 1; labelT = -9; rngFx = PF.rng(PF.seedFor('bugs', 3)); },
    step,
    frame,
    reset() { clearAll(); havePrev = false; },    // rollback clears latched exploits
    dispose() { clearAll(); if (set) set.dispose(); },
  });
}());
