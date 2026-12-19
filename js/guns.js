/* Proof of Flight · js/guns.js · owner PLAY · six auto-fire families and projectiles · public API: PF.guns */
(function () {
  'use strict';

  // Auto-fire is always on and targets the nearest bug within 60 m ahead (GAME_DESIGN 4.5). The gun is one of
  // six families at level 1 to 10: Bolt (twin homing bolts), Pulse (a radial shock around the glider), Thunk
  // (lazy thunks that hang and burst once armed), Splash (lobbed shells that slow), Proof (a hitscan beam) and
  // Spec (a 5-pellet fan). Threading a language ring calls set(); forks never change the gun. Projectiles live
  // in path space and are pooled; hits go through PF.bugs.damage(bug, n, family). Shots are heard through
  // PF.audio.play with GAME_DESIGN 16's auto-fire rows (no per-shot bus event). keepers(n) are percolator-cli's
  // wingmen: each catches one escaping bug (keeperIntercept) and is used up; twists.js draws them.

  const cfg = PF.cfg;
  const RANGE = 60;               // targets: the nearest bug within 60 m ahead
  const MAX_SHOTS = 160;
  const MAX_RINGS = 8;            // pulse and burst rings (visual)
  const MAX_BEAMS = 8;
  const HIT_PAD = 0.35;
  const TAU2 = Math.PI * 2;
  const DEG = Math.PI / 180;
  const FAMILY_IDS = ['bolt', 'pulse', 'thunk', 'splash', 'proof', 'spec'];

  // GAME_DESIGN 4.5 (L = level 1 to 10)
  const FAMILY = {
    bolt: { rate: (L) => 4 + 0.4 * L, speed: 120, life: 0.7 },
    pulse: { period: (L) => Math.max(0.3, 0.9 - 0.05 * L), radius: (L) => 4 + 0.3 * L },
    thunk: { period: () => 0.5, hang: 3.0, arm: 1.2, trigger: 2.5, burst: 3.0, dmg: 2, fly: 0.3 },
    splash: { rate: (L) => 2 + 0.2 * L, ahead: 40, burst: (L) => 3.5 + 0.2 * L, slow: 2.0, fly: 0.45 },
    proof: { rate: (L) => 2.5 + 0.3 * L, range: 50 },
    spec: { rate: (L) => 1.6 + 0.2 * L, speed: 90, pellets: 5, fan: 12 * DEG, life: 0.75 },
  };
  // GAME_DESIGN 16: the auto-fire rows (id, gain dB, rate, slice)
  const SOUND = {
    bolt: { id: 'shoot', gain: -16, rate: 1.15, slice: [0, 0.12] }, spec: { id: 'shoot', gain: -16, rate: 0.7, slice: [0, 0.12] },
    pulse: { id: 'impact', gain: -14, rate: 0.8, slice: [0, 0.15] }, thunk: { id: 'swap', gain: -14, rate: 0.9 },
    splash: { id: 'hop', gain: -15, rate: 1.2 }, proof: { id: 'tick', gain: -10, rate: 1.3 },
  };
  const EXTRA = [[-3.6, 1.3], [3.6, 1.3], [0, 3.2], [-6, 2.4], [6, 2.4]];
  const TWIN = [-0.45, 0.45];      // the Bolt's two muzzles

  let kit = null;
  const gun = { family: 'spec', level: 1 };      // the gun you own (run.state.gun follows gun:swap)
  const active = { family: 'spec', level: 1 };   // what fires now (a temp gun overrides it)
  let temp = null;                               // { family, level, until }
  const rateMuls = [];                           // { k, until }
  let extra = { n: 0, until: 0 };
  let keeperN = 0, keeperAtGate = 0;
  let cool = 0;
  let soundT = -9;
  let rngFx = null;
  const shots = [];                              // pooled projectiles
  const rings = [];                              // visual rings: { t0, s, x, y, r, hex, life }
  const beams = [];                              // visual beams: { t0, s0, x0, y0, s1, x1, y1, hex }
  let meshBox = null, meshBall = null, meshRing = null, beamLines = null;
  let famHex = {};

  // scratch (made in init, so nothing touches THREE at load)
  let F = null, M = null, V = null, D = null, SC = null, Q = null, ZAX = null, C = null;
  function makeScratch() {
    F = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
    M = new THREE.Matrix4(); V = new THREE.Vector3(); D = new THREE.Vector3(); SC = new THREE.Vector3();
    Q = new THREE.Quaternion(); ZAX = new THREE.Vector3(0, 0, 1); C = new THREE.Color();
  }
  const mopts = { facing: 'back', scale: 1 };
  const topts = { scale: 1, yaw: 0, pitch: 0 };
  const pick = { best: null, d: Infinity, s: 0, lo: 0, hi: 0 };

  const clamp = PF.util.clamp;

  // ---- targeting ----------------------------------------------------------------------------------------------------------
  function consider(b) {
    const d = b.s - pick.s;
    if (d < pick.lo || d > pick.hi) return;
    const dd = d * d + 0.25 * ((b.x - PF.player.x) * (b.x - PF.player.x) + (b.y - PF.player.y) * (b.y - PF.player.y));
    if (dd < pick.d) { pick.d = dd; pick.best = b; }
  }
  function nearest(s, lo, hi) {
    pick.best = null; pick.d = Infinity; pick.s = s; pick.lo = lo; pick.hi = hi;
    PF.bugs.forEachNear(s + (lo + hi) / 2, (hi - lo) / 2, consider);
    return pick.best;
  }
  // a burst: every live bug within r of (s, x, y) takes dmg (and Splash's slow); no closure per call
  const bs = { s: 0, x: 0, y: 0, r: 0, dmg: 0, family: '', slowSec: 0 };
  function burstVisit(b) {
    const rr = bs.r + cfg.hit.bugR * (b.size || 1);
    const ds = b.s - bs.s, dx = b.x - bs.x, dy = b.y - bs.y;
    if (ds * ds + dx * dx + dy * dy > rr * rr) return;
    if (bs.slowSec) PF.bugs.slow(b, bs.slowSec);
    PF.bugs.damage(b, bs.dmg, bs.family);
  }

  // ---- shots ----------------------------------------------------------------------------------------------------------------
  function shot(type, family, s, x, y, vs, vx, vy, life, target) {
    let p = null;
    for (let k = 0; k < shots.length; k++) if (!shots[k].alive) { p = shots[k]; break; }
    if (!p) { if (shots.length >= MAX_SHOTS) return null; p = {}; shots.push(p); }
    p.alive = true; p.type = type; p.family = family; p.s = s; p.x = x; p.y = y; p.vs = vs; p.vx = vx; p.vy = vy;
    p.t0 = PF.time.t; p.life = life; p.target = target || null; p.armed = false;
    p.fs = s; p.fx = x; p.fy = y; p.ts = s; p.tx = x; p.ty = y;
    return p;
  }
  function aimAt(p, sx, sy, sz, speed) {     // velocity from a muzzle toward a bug, plus the glider's own speed
    const len = Math.hypot(sx, sy, sz) || 1;
    p.vs = PF.player.speed + speed * sz / len;
    p.vx = speed * sx / len;
    p.vy = speed * sy / len;
  }
  function sound(family) {
    const t = PF.time.t;
    if (t - soundT < 0.125) return;          // max 8/s
    soundT = t;
    const o = SOUND[family];
    if (!o) return;
    const opts = { gain: o.gain, rate: o.rate * (1 + (rngFx.next() * 2 - 1) * 0.04), key: 'gun', max: 8 };
    if (o.slice) opts.slice = o.slice;
    PF.audio.play(o.id, opts);
  }
  function ringFx(s, x, y, r, hex, life) {
    if (rings.length >= MAX_RINGS) rings.shift();
    rings.push({ t0: PF.time.t, s, x, y, r, hex, life });
  }

  function burstAt(s, x, y, r, dmg, family, slowSec) {
    bs.s = s; bs.x = x; bs.y = y; bs.r = r; bs.dmg = dmg; bs.family = family; bs.slowSec = slowSec || 0;
    PF.bugs.forEachNear(s, r + 3, burstVisit);
    ringFx(s, x, y, r, famHex[family], 0.3);
    PF.path.toWorld(s, x, y, V);
    PF.fx.burst(V, 'pop', 1, kit.hexStr(famHex[family]));
  }

  function fireFrom(ox, oy, family, L, target) {
    const p = PF.player;
    const s0 = p.s + 0.6, x0 = p.x + ox, y0 = p.y + oy;
    const ds = target.s - s0, dx = target.x - x0, dy = target.y - y0;
    switch (family) {
      case 'bolt': {
        for (const side of TWIN) {
          const b = shot('bolt', family, s0, x0 + side, y0 - 0.05, 0, 0, 0, FAMILY.bolt.life, target);
          if (b) aimAt(b, dx - side, dy, ds, FAMILY.bolt.speed);
        }
        break;
      }
      case 'spec': {
        const yaw0 = Math.atan2(dx, Math.max(1, ds));
        for (let k = 0; k < FAMILY.spec.pellets; k++) {
          const a = yaw0 + (k - 2) / 2 * FAMILY.spec.fan;
          const b = shot('pellet', family, s0, x0, y0, 0, 0, 0, FAMILY.spec.life, null);
          if (b) aimAt(b, Math.sin(a) * Math.max(1, ds), dy, Math.cos(a) * Math.max(1, ds), FAMILY.spec.speed);
        }
        break;
      }
      case 'splash': {          // lobbed so it lands ahead of you: a near bug gets a shorter, flatter lob
        const d = target.s - p.s;
        const fly = d >= 25 ? FAMILY.splash.fly : clamp((d - 2) / Math.max(20, p.speed || 40), 0.12, FAMILY.splash.fly);
        const b = shot('shell', family, s0, x0, y0, 0, 0, 0, fly + 0.1, target);
        if (b) { b.ts = Math.min(target.s, p.s + FAMILY.splash.ahead + 5); b.tx = target.x; b.ty = target.y; b.L = L; b.fly = fly; }
        break;
      }
      case 'thunk': {          // hung where the bug will be once it is armed (it drifts toward your x)
        const b = shot('thunk', family, s0, x0, y0, 0, 0, 0, FAMILY.thunk.fly + FAMILY.thunk.hang, target);
        const drift = clamp(p.x - target.x, -2.4, 2.4) * 0.8;
        if (b) { b.ts = target.s; b.tx = target.x + drift; b.ty = target.y + 0.4; }
        break;
      }
      case 'proof': {
        PF.bugs.damage(target, 1, family);
        if (beams.length >= MAX_BEAMS) beams.shift();
        beams.push({ t0: PF.time.t, s0, x0, y0, s1: target.s, x1: target.x, y1: target.y, hex: famHex.proof });
        break;
      }
      default: break;
    }
  }

  function rateK() {
    const t = PF.time.t;
    let k = 1;
    for (let i = rateMuls.length - 1; i >= 0; i--) { if (rateMuls[i].until <= t) rateMuls.splice(i, 1); else k *= rateMuls[i].k; }
    const z = PF.collide.zoneMods(PF.player.s);
    if (z && Number.isFinite(z.fire)) k *= z.fire;
    return k;
  }

  function fire(dt) {
    const t = PF.time.t;
    if (temp && t >= temp.until) endTemp();
    const fam = active.family, L = active.level;
    const k = rateK();
    if (k <= 0) return;
    const p = PF.player;
    if (fam === 'pulse') {
      cool -= dt * k;
      if (cool > 0) return;
      const r = FAMILY.pulse.radius(L);
      if (!nearest(p.s, -r, r)) { cool = 0; return; }
      cool = FAMILY.pulse.period(L);
      burstAt(p.s, p.x, p.y, r, 1, 'pulse', 0);
      if (t < extra.until) for (let e = 0; e < Math.min(extra.n, EXTRA.length); e++) burstAt(p.s, p.x + EXTRA[e][0], p.y + EXTRA[e][1], r, 1, 'pulse', 0);
      sound('pulse');
      return;
    }
    const range = fam === 'proof' ? FAMILY.proof.range : RANGE;
    cool -= dt * k;
    if (cool > 0) return;
    // a thunk arms after 1.2 s, so it is hung on a bug you reach about then (38 m out and more), when there is one
    const target = (fam === 'thunk' && nearest(p.s, 38, range)) || (fam === 'splash' && nearest(p.s, 25, range)) || nearest(p.s, 0.5, range);
    if (!target) { cool = 0; return; }
    const rate = fam === 'thunk' ? 1 / FAMILY.thunk.period(L) : FAMILY[fam].rate(L);
    cool += 1 / rate;
    if (cool < 0) cool = 0;
    fireFrom(0, 0, fam, L, target);
    if (t < extra.until) {
      for (let e = 0; e < Math.min(extra.n, EXTRA.length); e++) {
        const tg = nearest(p.s, 0.5, range) || target;
        fireFrom(EXTRA[e][0], EXTRA[e][1], fam, L, tg);
      }
    }
    sound(fam);
  }

  let hitShot = null, hitBug = null;
  function hitTest(b) {
    if (hitBug) return;
    const r = cfg.hit.bugR * (b.size || 1) + HIT_PAD;
    const ds = b.s - hitShot.s, dx = b.x - hitShot.x, dy = b.y - hitShot.y;
    if (ds * ds + dx * dx + dy * dy <= r * r) hitBug = b;
  }
  function triggerTest(b) {             // a bug within 2.5 m of an armed thunk
    if (hitBug) return;
    const tr = FAMILY.thunk.trigger;
    const ds = b.s - hitShot.s, dx = b.x - hitShot.x, dy = b.y - hitShot.y;
    if (ds * ds + dx * dx + dy * dy <= tr * tr) hitBug = b;
  }
  function moveShots(dt) {
    const t = PF.time.t;
    for (let k = 0; k < shots.length; k++) {
      const p = shots[k];
      if (!p.alive) continue;
      const age = t - p.t0;
      if (age > p.life) { if (p.type === 'thunk') fizzle(p); p.alive = false; continue; }
      if (p.type === 'bolt' || p.type === 'pellet') {
        if (p.type === 'bolt' && p.target && p.target.alive) {       // light homing, so bolts hit what they aim at
          const ds = p.target.s - p.s, dx = p.target.x - p.x, dy = p.target.y - p.y;
          const len = Math.hypot(ds, dx, dy) || 1;
          const sp = FAMILY.bolt.speed, w = Math.min(1, 14 * dt);
          const rel = p.vs - PF.player.speed;
          p.vx += (sp * dx / len - p.vx) * w; p.vy += (sp * dy / len - p.vy) * w;
          p.vs = PF.player.speed + rel + (sp * ds / len - rel) * w;
        }
        p.s += p.vs * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        hitShot = p; hitBug = null;
        PF.bugs.forEachNear(p.s, 3, hitTest);
        if (hitBug) { PF.bugs.damage(hitBug, 1, p.family); p.alive = false; }
        else if (p.x < -12 || p.x > 12 || p.y < -2 || p.y > 14) p.alive = false;
      } else if (p.type === 'shell') {
        const q = clamp(age / (p.fly || FAMILY.splash.fly), 0, 1);
        p.s = p.fs + (p.ts - p.fs) * q; p.x = p.fx + (p.tx - p.fx) * q; p.y = p.fy + (p.ty - p.fy) * q + 2.2 * (p.fly || 0.45) / 0.45 * Math.sin(Math.PI * q);
        if (q >= 1) { burstAt(p.ts, p.tx, p.ty, FAMILY.splash.burst(p.L || 1), 1, 'splash', FAMILY.splash.slow); p.alive = false; }
      } else if (p.type === 'thunk') {
        const th = FAMILY.thunk;
        const q = clamp(age / th.fly, 0, 1);
        p.s = p.fs + (p.ts - p.fs) * q; p.x = p.fx + (p.tx - p.fx) * q; p.y = p.fy + (p.ty - p.fy) * q + 1.5 * Math.sin(Math.PI * q);
        if (age >= th.arm) {
          p.armed = true;
          hitShot = p; hitBug = null;
          PF.bugs.forEachNear(p.s, th.trigger + 2, triggerTest);
          if (hitBug) { burstAt(p.s, p.x, p.y, th.burst, th.dmg, 'thunk', 0); p.alive = false; }
        }
      }
    }
  }
  function fizzle(p) {
    PF.path.toWorld(p.s, p.x, p.y, V);
    PF.fx.burst(V, 'smoke', 3, kit.hexStr(famHex.thunk));
  }

  // ---- the gun, temps and helpers ---------------------------------------------------------------------------------------------
  function applyActive() {
    const src = temp && PF.time.t < temp.until ? temp : gun;
    active.family = src.family; active.level = src.level;
    const g = PF.data && PF.data.guns ? PF.data.guns[active.family] : null;
    if (g && PF.fx && PF.fx.trail && typeof PF.fx.trail.color === 'function') PF.fx.trail.color(g.color);
  }
  function endTemp() { temp = null; applyActive(); }
  function famOf(f) { return FAMILY_IDS.indexOf(f) >= 0 ? f : null; }

  // GAME_DESIGN 4.5: a new family gives max(its level, current - 1); the same family gives +1 (cap 10)
  function set(family, level) {
    const f = famOf(family);
    if (!f) return;
    const lv = clamp(level | 0 || 1, 1, 10);
    gun.level = f === gun.family ? Math.min(10, gun.level + 1) : Math.max(lv, gun.level - 1);
    gun.family = f;
    cool = Math.min(cool, 0.05);
    applyActive();
    PF.bus.emit('gun:swap', { family: gun.family, level: gun.level });
  }
  function tempGun(family, level, sec) {
    const f = famOf(family);
    if (!f || !(sec > 0)) return;
    temp = { family: f, level: clamp(level | 0 || 1, 1, 10), until: PF.time.t + sec };
    cool = 0;
    applyActive();
  }
  function rateMul(k, sec) { if (k > 0 && sec > 0) rateMuls.push({ k: Number(k), until: PF.time.t + sec }); }
  function extraShooters(n, sec) { if (n > 0 && sec > 0) extra = { n: n | 0, until: PF.time.t + sec }; }
  function keepers(n) { keeperN = clamp(keeperN + (n | 0), 0, 99); }
  function keeperIntercept(bug) {
    if (keeperN <= 0 || !bug) return false;
    keeperN--;
    return true;
  }
  function clearShots() {
    for (const p of shots) p.alive = false;
    rings.length = 0; beams.length = 0;
  }

  function step(dt) {
    if (!PF.run.state.active) return;
    fire(dt);
    moveShots(dt);
  }

  // ---- drawing ------------------------------------------------------------------------------------------------------------------
  function shotMatrix(p, len, wid) {
    PF.path.frameAt(p.s, F);
    V.set(F.p.x + p.x * F.b.x + p.y * F.n.x, F.p.y + p.x * F.b.y + p.y * F.n.y, F.p.z + p.x * F.b.z + p.y * F.n.z);
    const rel = p.type === 'bolt' || p.type === 'pellet' ? p.vs - PF.player.speed * 0.5 : 1;
    D.set(0, 0, 0).addScaledVector(F.b, p.vx || 0).addScaledVector(F.n, p.vy || 0).addScaledVector(F.t, rel);
    if (D.lengthSq() < 1e-6) D.copy(F.t);
    Q.setFromUnitVectors(ZAX, D.normalize());
    M.compose(V, Q, SC.set(wid, wid, len));
  }
  function frame() {
    if (!meshBox) return;
    const t = PF.time.t;
    const clock = performance.now() / 1000;
    let nb = 0, nl = 0;
    for (let k = 0; k < shots.length; k++) {
      const p = shots[k];
      if (!p.alive) continue;
      const hex = famHex[p.family];
      if (p.type === 'bolt' || p.type === 'thunk') {
        if (p.type === 'bolt') shotMatrix(p, 1.6, 0.16);
        else {                                   // a lazy thunk: a little cube that tumbles, and throbs once armed
          topts.scale = p.armed ? 0.55 + 0.12 * Math.sin(clock * 14) : 0.45;
          topts.yaw = clock * 3.1 + k; topts.pitch = clock * 2.3 + k;
          PF.path.matrixAt(p.s, p.x, p.y, M, topts);
        }
        meshBox.setMatrixAt(nb, M);
        meshBox.setColorAt(nb, PF.colorInto(p.type === 'thunk' && !p.armed ? kit.scaleHex(hex, 0.6) : hex, C));
        nb++;
      } else {
        const sz = p.type === 'shell' ? 0.3 : 0.2;
        shotMatrix(p, p.type === 'pellet' ? 0.6 : sz, sz);
        meshBall.setMatrixAt(nl, M);
        meshBall.setColorAt(nl, PF.colorInto(hex, C));
        nl++;
      }
    }
    finish(meshBox, nb, true);
    finish(meshBall, nl, true);
    let nr = 0;
    for (const r of rings) {
      const q = (t - r.t0) / r.life;
      if (q >= 1) continue;
      mopts.scale = Math.max(0.05, r.r * (0.3 + 0.7 * (1 - (1 - q) * (1 - q))));
      PF.path.matrixAt(r.s, r.x, r.y, M, mopts);
      meshRing.setMatrixAt(nr, M);
      meshRing.setColorAt(nr, PF.colorInto(kit.scaleHex(r.hex, 1 - q), C));
      nr++;
    }
    mopts.scale = 1;
    finish(meshRing, nr, true);
    const bp = beamLines.geometry.attributes.position.array;
    let nbm = 0;
    for (const b of beams) {
      if (t - b.t0 > 0.09) continue;
      PF.path.toWorld(b.s0, b.x0, b.y0, V); bp[nbm * 6] = V.x; bp[nbm * 6 + 1] = V.y; bp[nbm * 6 + 2] = V.z;
      PF.path.toWorld(b.s1, b.x1, b.y1, V); bp[nbm * 6 + 3] = V.x; bp[nbm * 6 + 4] = V.y; bp[nbm * 6 + 5] = V.z;
      nbm++;
    }
    beamLines.geometry.setDrawRange(0, nbm * 2);
    beamLines.geometry.attributes.position.needsUpdate = nbm > 0;
    beamLines.visible = nbm > 0;
  }
  function finish(mesh, n, colored) {
    mesh.count = n;
    mesh.visible = n > 0;
    if (n) { mesh.instanceMatrix.needsUpdate = true; if (colored && mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }
  function inst(name, geo, mat, max, colored) {
    const im = new THREE.InstancedMesh(geo, mat, max);
    im.name = 'play:' + name;
    im.count = 0;
    im.visible = false;
    im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colored) kit.instColor(im, max);
    return im;
  }

  function init() {
    makeScratch();
    kit = PF.rings.kit;
    rngFx = PF.rng(PF.seedFor('guns', 3));
    famHex = {};
    for (const f of FAMILY_IDS) famHex[f] = kit.hexNum(PF.data.guns && PF.data.guns[f] ? PF.data.guns[f].color : null, 0xf5f3ee);
    const root = new THREE.Group();
    root.name = 'play:guns';
    PF.render.roots.world.add(root);
    const glowMat = () => kit.bendMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    meshBox = inst('shots', new THREE.BoxGeometry(1, 1, 1), glowMat(), MAX_SHOTS, true);
    meshBall = inst('shells', new THREE.IcosahedronGeometry(1, 1), glowMat(), MAX_SHOTS, true);
    meshRing = inst('pulses', new THREE.TorusGeometry(1, 0.035, 4, 48), glowMat(), MAX_RINGS, true);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_BEAMS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    beamLines = new THREE.LineSegments(bg, kit.bendMat(new THREE.LineBasicMaterial({ color: PF.color(PF.data.guns && PF.data.guns.proof ? PF.data.guns.proof.color : '#7fe0d8'),
      transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));
    beamLines.name = 'play:beams';
    beamLines.frustumCulled = false;
    beamLines.visible = false;
    root.add(meshBox, meshBall, meshRing, beamLines);
    PF.bus.on('gate:era', () => { keeperAtGate = keeperN; });
    PF.bus.on('phase:change', (p) => { if (p.to === 'title') clearShots(); });
  }

  PF.guns = {
    gun,                  // the gun you own {family, level}
    active,               // what fires now (a temp gun overrides the owned one)
    set,                  // (family, level) the GAME_DESIGN 4.5 level rules; emits gun:swap
    temp: tempGun,        // (family, level, sec) haste-compiler's 6 s of Splash; not a gun change
    rateMul,              // (k, sec) distcc's 2.6x
    extraShooters,        // (n, sec) distcc's 3 ghost gliders
    keepers,              // (n) percolator-cli's keepers, for the run
    keeperIntercept,      // (bug) -> true and one keeper used up, if any are left
    keeperCount() { return keeperN; },
    families: FAMILY_IDS.slice(),
  };

  PF.register('module', 'guns', {
    order: 43,
    init,
    runStart() {
      gun.family = 'spec'; gun.level = 1;
      temp = null; rateMuls.length = 0; extra = { n: 0, until: 0 }; keeperN = 0; keeperAtGate = 0; cool = 0;
      clearShots();
      applyActive();
    },
    step,
    frame,
    reset(cp) {        // the checkpoint's exact gun (not through the level rules)
      if (cp && cp.gun && famOf(cp.gun.family)) { gun.family = cp.gun.family; gun.level = clamp(cp.gun.level | 0 || 1, 1, 10); }
      temp = null; rateMuls.length = 0; extra = { n: 0, until: 0 }; cool = 0;
      keeperN = keeperAtGate;
      clearShots();
      applyActive();
    },
    dispose() { clearShots(); },
  });
}());
