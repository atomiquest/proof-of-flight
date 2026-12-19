/* Proof of Flight · js/pickups.js · owner PLAY · stars, motes, the persistent sky points · public API: PF.pickups */
(function () {
  'use strict';

  // Stars, commit motes and set-piece tokens in path space. Each step the player's swept centre point (last
  // step to this one, in s, x, y) is tested against every live pickup near it: within the pickup radius
  // (stars 1.6 m, 1.9 on touch, 2.1 with Assist; motes 1.8; a spec may give its own r) it is caught, flies
  // into the glider and emits star:catch or mote:catch (run.js scores them). Every caught star also lights
  // its point in the persistent 1,177-point sky (GAME_DESIGN 12), which PF.save stores as a bitset.

  const cfg = PF.cfg;
  const MAX_STARS = 800;          // GAME_DESIGN 18 live maxima
  const MAX_MOTES = 320;
  const MAX_TOKENS = 160;         // per token shape (square, diamond)
  const DRAW_AHEAD = 720;
  const DRAW_BEHIND = 6;
  const FLY_SEC = 0.16;           // a caught pickup flies into the glider
  const SETTLE_SEC = 0.6;         // bursts settle onto their strand (GAME_DESIGN 4.4)
  const SKY_R = 1500;             // the persistent sky's sphere around the camera
  const TELEPORT = 30;
  const TAU2 = Math.PI * 2;

  let kit = null;
  const stars = [];
  const motes = [];
  let nextMoteId = 1;
  let prevS = 0, prevX = 0, prevY = 0, havePrev = false;
  let meshStar = null, meshGlow = null, meshMote = null, meshSquare = null, meshDiamond = null;
  let byName = new Map();
  const fxList = [];
  const agg = { pts: 0, t0: 0, last: 0 };
  let glowT = -9;

  // scratch (no allocation in step or frame; made in init, so nothing touches THREE at load)
  let F = null, BASE = null, ROT = null, M = null, V = null, XB = null, C = null;
  const pos = { s: 0, x: 0, y: 0 };
  function makeScratch() {
    F = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
    BASE = new THREE.Matrix4(); ROT = new THREE.Matrix4(); M = new THREE.Matrix4();
    V = new THREE.Vector3(); XB = new THREE.Vector3(); C = new THREE.Color();
  }

  function repoEntry(x) {
    if (!x) return null;
    if (typeof x === 'string') return byName.get(x) || null;
    if (typeof x === 'object' && x.name) return byName.get(x.name) || x;
    return null;
  }
  function starRadius() {        // 1.6 m; 1.9 on touch and 2.1 with Assist (read from PILOT's pull factor)
    const k = PF.player ? Number(PF.player.pullK) : 0;
    if ((PF.settings && PF.settings.assist) || k === cfg.pull.assist) return cfg.pickup.starAssist;
    return (PF.input && PF.input.touch) || k === cfg.pull.touch ? cfg.pickup.starTouch : cfg.pickup.star;
  }

  // ---- geometry: a 4-point star (16 triangles), a soft glow disc, an octahedron mote, two token shapes ------------------
  function vcolGeometry(positions, colors) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
  function starGeometry() {
    const rim = [];
    for (let k = 0; k < 8; k++) {
      const a = k * TAU2 / 8 + Math.PI / 2;
      const r = k % 2 ? 0.2 : 0.62;
      rim.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const hot = PF.color('#fff4c2'), tip = PF.color('#ffc21f'), mid = PF.color('#f09a14');
    const P = [], Cc = [];
    const push = (x, y, z, c) => { P.push(x, y, z); Cc.push(c.r, c.g, c.b); };
    for (const z of [0.15, -0.15]) {
      for (let k = 0; k < 8; k++) {
        const a = rim[k], b = rim[(k + 1) % 8];
        const ca = k % 2 ? mid : tip, cb = (k + 1) % 2 ? mid : tip;
        if (z > 0) { push(0, 0, z, hot); push(a[0], a[1], 0, ca); push(b[0], b[1], 0, cb); }
        else { push(0, 0, z, hot); push(b[0], b[1], 0, cb); push(a[0], a[1], 0, ca); }
      }
    }
    return vcolGeometry(P, Cc);
  }
  function glowGeometry(inner) {
    const P = [], Cc = [];
    const seg = 16;
    const c0 = PF.color(inner);
    for (let k = 0; k < seg; k++) {
      const a = k * TAU2 / seg, b = (k + 1) * TAU2 / seg;
      P.push(0, 0, 0, Math.cos(a), Math.sin(a), 0, Math.cos(b), Math.sin(b), 0);
      Cc.push(c0.r, c0.g, c0.b, 0, 0, 0, 0, 0, 0);
    }
    return vcolGeometry(P, Cc);
  }
  function faceted(geo, light, dark, per) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const a = PF.color(light), b = PF.color(dark);
    const span = per || 3;
    for (let i = 0; i < n; i++) {
      const c = Math.floor(i / span) % 2 ? b : a;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }
  // WORLD's procedural shape when PF.procgen has it (same silhouette everywhere), sized to `radius` and given
  // PLAY's vertex colours (shade(geo) adds them); else PLAY's own geometry
  function procGeometry(name, build, radius, shade) {
    try {
      const o = PF.procgen && typeof PF.procgen[name] === 'function' ? PF.procgen[name]() : null;
      let geo = null;
      if (o && o.isObject3D) o.traverse((c) => { if (!geo && c.isMesh && c.geometry && c.geometry.attributes.position) geo = c.geometry; });
      if (geo) {
        let g = geo.clone();
        if (g.index) g = g.toNonIndexed();
        g.computeBoundingSphere();
        const r = g.boundingSphere ? g.boundingSphere.radius : 0;
        if (r > 1e-4 && radius) g.scale(radius / r, radius / r, radius / r);
        if (!g.attributes.normal) g.computeVertexNormals();
        return shade(g);
      }
    } catch (e) { /* not built yet: our own */ }
    return build();
  }
  // a radial gradient: hot at the centre, gold at the tips
  function radialColors(g, inner, outer) {
    const p = g.attributes.position;
    const a = PF.color(inner), b = PF.color(outer);
    let rmax = 1e-6;
    for (let i = 0; i < p.count; i++) rmax = Math.max(rmax, Math.hypot(p.getX(i), p.getY(i)));
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const k = Math.min(1, Math.hypot(p.getX(i), p.getY(i)) / rmax);
      col[i * 3] = a.r + (b.r - a.r) * k; col[i * 3 + 1] = a.g + (b.g - a.g) * k; col[i * 3 + 2] = a.b + (b.b - a.b) * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }
  function instMesh(name, geo, mat, max, colored) {
    const im = new THREE.InstancedMesh(geo, mat, max);
    im.name = 'play:' + name;
    im.count = 0;
    im.visible = false;
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (colored) kit.instColor(im, max);
    return im;
  }

  // ---- spawning ---------------------------------------------------------------------------------------------------------
  function common(o, kind) {
    const repo = repoEntry(o.repo);
    const h = {
      slot: Number.isFinite(o.slot) ? o.slot : (repo ? repo.index : -1), repo, repoName: repo ? repo.name : (typeof o.repo === 'string' ? o.repo : null),
      kind, s: Number(o.s) || 0, x: Number(o.x) || 0, y: Number.isFinite(o.y) ? o.y : cfg.start.y,
      rs: 0, rx: 0, ry: 0, from: null, t0: PF.time.t, settle: 0,
      r: Number(o.r) > 0 ? Number(o.r) : 0, alive: true, caught: false, catchT: 0,
      onCatch: typeof o.onCatch === 'function' ? o.onCatch : null, phase: 0,
    };
    h.rs = h.s; h.rx = h.x; h.ry = h.y;
    const f = o.from || o.burst;
    if (f && Number.isFinite(f.s)) {
      h.from = { s: f.s, x: Number(f.x) || 0, y: Number.isFinite(f.y) ? f.y : h.y };
      h.settle = Number(o.settle) > 0 ? Number(o.settle) : SETTLE_SEC;
      h.s = h.from.s; h.x = h.from.x; h.y = h.from.y;
    }
    return h;
  }
  // o: { id, slot, repo, s, x, y, from?: {s, x, y}, settle?, r?, onCatch? } -> { id, alive, caught, s, x, y }
  function star(o) {
    const spec = o || {};
    const h = common(spec, 'star');
    h.id = Number.isFinite(spec.id) ? spec.id : -1;
    h.phase = ((h.id * 0.618034) % 1) * TAU2;
    stars.push(h);
    return h;
  }
  // o: { slot, repo, s, x, y, kind?: 'mote'|'frame'|'shred', shape?: 'square'|'diamond', color?, r?, block?, onCatch? }
  function mote(o) {
    const spec = o || {};
    const kind = spec.kind === 'frame' || spec.kind === 'shred' ? spec.kind : 'mote';
    const h = common(spec, kind);
    h.id = nextMoteId++;
    const block2 = kind === 'shred' && Number(spec.block) === 2;
    h.shape = kind === 'mote' ? 'octa' : spec.shape === 'diamond' || spec.shape === 'square' ? spec.shape
      : kind === 'shred' ? (block2 ? 'square' : 'diamond') : 'square';
    h.color = kit.hexNum(spec.color, kind === 'frame' ? 0xffe9a8 : kind === 'shred' ? (block2 ? 0x6f8fa8 : 0xdea584) : 0xfff3cf);
    if (spec.block !== undefined) h.block = spec.block;
    h.phase = ((h.id * 0.381966) % 1) * TAU2;
    motes.push(h);
    return h;
  }
  // A companion, a lane or a twist catches a pickup for you (TWISTS): the same catch as the player's.
  function collect(h, by) {
    if (!h || !h.alive || h.caught || h.refused) return false;
    if ((h.kind === 'star' ? stars : motes).indexOf(h) < 0) return false;
    if (!PF.run.state.active) return false;
    h.by = by || 'companion';
    caught(h);
    return true;
  }
  function clearSlot(i) {
    for (let k = stars.length - 1; k >= 0; k--) if (stars[k].slot === i) { stars[k].alive = false; stars.splice(k, 1); }
    for (let k = motes.length - 1; k >= 0; k--) if (motes[k].slot === i) { motes[k].alive = false; motes.splice(k, 1); }
  }
  function clearAll() {
    for (const h of stars) h.alive = false;
    for (const h of motes) h.alive = false;
    stars.length = 0;
    motes.length = 0;
    for (const f of fxList) f.handle.remove();
    fxList.length = 0;
    agg.pts = 0;
  }

  // ---- catching -----------------------------------------------------------------------------------------------------------
  // squared distance from point (s, x, y) to the swept segment of the player's centre this step
  function sweepD2(ps, px, py, s, x, y) {
    const ds = s - prevS, dx = x - prevX, dy = y - prevY;
    const qs = ps - prevS, qx = px - prevX, qy = py - prevY;
    const L = ds * ds + dx * dx + dy * dy;
    let u = L > 1e-9 ? (qs * ds + qx * dx + qy * dy) / L : 0;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const es = qs - ds * u, ex = qx - dx * u, ey = qy - dy * u;
    return es * es + ex * ex + ey * ey;
  }
  function settle(h) {
    if (!h.from) return;
    const k = Math.min(1, (PF.time.t - h.t0) / h.settle);
    const e = 1 - (1 - k) * (1 - k);
    h.s = h.from.s + (h.rs - h.from.s) * e;
    h.x = h.from.x + (h.rx - h.from.x) * e;
    h.y = h.from.y + (h.ry - h.from.y) * e;
    if (k >= 1) h.from = null;
  }
  function caught(h) {
    h.caught = true;
    h.catchT = PF.time.t;
    const st = PF.run.state;
    const before = st.score;
    if (h.kind === 'star') {
      PF.bus.emit('star:catch', { repo: h.repoName, id: h.id });
      if (h.id >= 0) sky.markCaught(h.id);
    } else {
      PF.bus.emit('mote:catch', { repo: h.repoName, kind: h.kind });
    }
    if (h.onCatch) h.onCatch(h);
    const pts = st.score - before;
    if (pts > 0) { if (!agg.pts) agg.t0 = PF.time.t; agg.pts += pts; agg.last = PF.time.t; }
    PF.path.toWorld(h.s, h.x, h.y, V);
    PF.fx.burst(V, 'spark', h.kind === 'star' ? 6 : 3, h.kind === 'star' ? '#ffd24a' : kit.hexStr(h.color));
    // riding a strand: a warm glow pulses on the glider with each star (at most every 0.12 s)
    const glider = PF.player && PF.player.model;
    if (h.kind === 'star' && glider && glider.isObject3D && PF.time.t - glowT >= 0.12) {
      glowT = PF.time.t;
      const g = PF.fx.halo(glider, V.set(0, 0.1, 0), 1.15, '#ffd24a');
      if (g) fxList.push({ t: PF.time.t + 0.12, handle: g });
    }
  }
  function sweepList(list, rDefault, s, x, y, active) {
    const lo = Math.min(prevS, s) - 4, hi = Math.max(prevS, s) + 4;
    for (let k = 0; k < list.length; k++) {
      const h = list[k];
      if (h.caught || !h.alive || h.refused) continue;     // appendvec's full stack refuses motes
      if (h.from) settle(h);
      if (h.s < lo || h.s > hi) continue;
      const r = h.r || rDefault;
      if (active && sweepD2(h.s, h.x, h.y, s, x, y) <= r * r) caught(h);
    }
  }
  function step() {
    const p = PF.player;
    const s = p.s, x = p.x, y = p.y;
    if (Number.isFinite(p.prevS)) { prevS = p.prevS; prevX = p.prevX; prevY = p.prevY; havePrev = true; }   // PILOT's sweep start
    if (!havePrev || Math.abs(s - prevS) > TELEPORT) { prevS = s; prevX = x; prevY = y; havePrev = true; }
    const active = PF.run.state.active;
    sweepList(stars, starRadius(), s, x, y, active);
    sweepList(motes, cfg.pickup.mote, s, x, y, active);
    prevS = s; prevX = x; prevY = y;
  }

  // ---- drawing ------------------------------------------------------------------------------------------------------------
  function basisAt(s, x, y) {               // faces the approaching player: X = -B, Y = N, Z = T
    PF.path.frameAt(s, F);
    XB.copy(F.b).negate();
    BASE.makeBasis(XB, F.n, F.t);
    BASE.setPosition(F.p.x + x * F.b.x + y * F.n.x, F.p.y + x * F.b.y + y * F.n.y, F.p.z + x * F.b.z + y * F.n.z);
  }
  function drawPos(h, t) {                  // a caught pickup flies into the glider while it shrinks
    if (!h.caught) { if (!h.alive) return 0; pos.s = h.s; pos.x = h.x; pos.y = h.y; return 1; }
    const k = (t - h.catchT) / FLY_SEC;
    if (k >= 1) return 0;
    const p = PF.player, e = k * k;
    pos.s = h.s + (p.s + 0.6 - h.s) * e;
    pos.x = h.x + (p.x - h.x) * e;
    pos.y = h.y + (p.y - h.y) * e;
    return 1 - 0.75 * k;
  }
  function finishTokens(mesh, c) {
    mesh.count = c;
    mesh.visible = c > 0;
    if (c) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; }
  }
  function frame() {
    if (!meshStar) return;
    const t = PF.time.t;
    const clock = performance.now() / 1000;     // cosmetic spin only
    const ps = PF.player.s;
    for (let k = fxList.length - 1; k >= 0; k--) if (t >= fxList[k].t || PF.phase === 'title') { fxList[k].handle.remove(); fxList.splice(k, 1); }
    // the running score of a sweep, as one label
    if (agg.pts && (t - agg.last > 0.32 || t - agg.t0 > 1.1)) {
      kit.score('+' + PF.util.fmtInt(agg.pts), 0xffd24a, { size: 0.7, x: 1.6, y: 1.5, z: -5, life: 0.8, rise: 1.8 });
      agg.pts = 0;
    }
    let n = 0;
    for (let k = 0; k < stars.length && n < MAX_STARS; k++) {
      const h = stars[k];
      const d = h.s - ps;
      if (d > DRAW_AHEAD || d < -DRAW_BEHIND) continue;
      const sc = drawPos(h, t);
      if (!sc) continue;
      basisAt(pos.s, pos.x, pos.y);
      const pulse = 1 + 0.08 * Math.sin(clock * 5 + h.phase);
      ROT.makeRotationY(clock * 2.2 + h.phase);
      M.multiplyMatrices(BASE, ROT).scale(V.set(sc * pulse, sc * pulse, sc * pulse));
      meshStar.setMatrixAt(n, M);
      const g = (h.caught ? 1.6 : 1.15) * sc * pulse;
      M.copy(BASE).scale(V.set(g, g, g));
      meshGlow.setMatrixAt(n, M);
      n++;
    }
    meshStar.count = meshGlow.count = n;
    meshStar.visible = n > 0;
    meshGlow.visible = n > 0 && PF.render.quality === 'high';  // the soft glow discs are a High extra (one draw call)
    if (n) { meshStar.instanceMatrix.needsUpdate = true; meshGlow.instanceMatrix.needsUpdate = true; }
    let nm = 0, nq = 0, nd = 0;
    for (let k = 0; k < motes.length; k++) {
      const h = motes[k];
      const d = h.s - ps;
      if (d > DRAW_AHEAD || d < -DRAW_BEHIND) continue;
      const sc = drawPos(h, t);
      if (!sc) continue;
      basisAt(pos.s, pos.x, pos.y);
      if (h.shape === 'octa') {
        if (nm >= MAX_MOTES) continue;
        ROT.makeRotationY(clock * 1.6 + h.phase);
        M.multiplyMatrices(BASE, ROT).scale(V.set(sc, sc, sc));
        meshMote.setMatrixAt(nm++, M);
      } else {
        const mesh = h.shape === 'square' ? meshSquare : meshDiamond;
        const i = h.shape === 'square' ? nq : nd;
        if (i >= MAX_TOKENS) continue;
        ROT.makeRotationZ(Math.sin(clock * 2 + h.phase) * 0.5);
        M.multiplyMatrices(BASE, ROT).scale(V.set(sc, sc, sc));
        mesh.setMatrixAt(i, M);
        mesh.setColorAt(i, PF.colorInto(h.caught ? 0xffffff : h.refused ? 0x8a8580 : h.color, C));
        if (h.shape === 'square') nq++; else nd++;
      }
    }
    meshMote.count = nm; meshMote.visible = nm > 0; if (nm) meshMote.instanceMatrix.needsUpdate = true;
    finishTokens(meshSquare, nq);
    finishTokens(meshDiamond, nd);
    sky.frame(t);
  }

  // ---- the persistent sky (GAME_DESIGN 12) ----------------------------------------------------------------------------------
  const SKY_VERT = [
    'attribute float aCaught;', 'attribute float aSeed;', 'attribute float aBorn;',
    'uniform float uSize;', 'uniform float uTime;', 'uniform float uPixel;',
    'varying float vA;', 'varying float vSeed;', 'varying float vHot;',
    'void main() {',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float tw = 0.72 + 0.28 * sin(uTime * (1.1 + 2.3 * aSeed) + aSeed * 37.0);',
    '  float age = uTime - aBorn;',
    '  vHot = (age >= 0.0 && age < 1.5) ? 1.0 - age / 1.5 : 0.0;',
    '  gl_PointSize = aCaught * uSize * uPixel * (0.65 + 0.7 * aSeed) * (tw + 2.6 * vHot);',
    '  vA = aCaught * (0.5 + 0.5 * tw);',
    '  vSeed = aSeed;',
    '}',
  ].join('\n');
  const SKY_FRAG = [
    'uniform float uOpacity;', 'varying float vA;', 'varying float vSeed;', 'varying float vHot;',
    'void main() {',
    '  vec2 d = gl_PointCoord - 0.5;',
    '  float r = length(d) * 2.0;',
    '  float a = clamp(1.0 - r, 0.0, 1.0);',
    '  a = a * a * vA * uOpacity;',
    '  if (a < 0.004) discard;',
    '  vec3 gold = mix(vec3(1.0, 0.64, 0.07), vec3(1.0, 0.93, 0.72), vSeed);',
    '  gl_FragColor = vec4(min(gold * (0.75 + 0.7 * (1.0 - r) + 1.2 * vHot), vec3(1.0)), a);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}',
  ].join('\n');

  const sky = (function () {
    let N = 0;
    let bits = new Uint8Array(0);
    let caughtN = 0;
    let points = null, geo = null, mat = null;
    let aCaught = null, aBorn = null;
    let opacity = 0;

    // a repo's patch on the arc from the west horizon (2013) over the zenith to the east (2026), in its star shape
    function patchUV(shape, k, n, rng, out, digits) {
      const f = n > 1 ? k / (n - 1) : 0.5;
      switch (shape) {
        case 'text': {          // the star count spelled in seven-segment strokes (rbm's 54)
          const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
          const strokes = [];
          digits.split('').forEach((ch, j) => { for (const sg of SEG[ch] || '') strokes.push([j, sg]); });
          const st = strokes[Math.floor(f * strokes.length * 0.9999)] || [0, 'g'];
          const u0 = (st[0] - (digits.length - 1) / 2) * 1.1;
          const w = ((f * strokes.length) % 1);
          const P = { a: [-0.4 + 0.8 * w, 0.8], b: [0.4, 0.8 - 0.8 * w], c: [0.4, -0.8 * w], d: [0.4 - 0.8 * w, -0.8],
            e: [-0.4, -0.8 * w], f: [-0.4, 0.8 - 0.8 * w], g: [-0.4 + 0.8 * w, 0] }[st[1]];
          out.u = (u0 + P[0]) / Math.max(1, digits.length * 0.6); out.v = P[1];
          return;
        }
        case 'spiral': {
          const arm = k % 2, q = Math.floor(k / 2) / Math.max(1, Math.floor(n / 2));
          const a = q * 9.5 + arm * Math.PI, r = 0.12 + 0.88 * q;
          out.u = Math.cos(a) * r; out.v = Math.sin(a) * r; return;
        }
        case 'ring': case 'gearRing': case 'coil': {
          const a = f * TAU2 * (shape === 'coil' ? 3 : 1), r = shape === 'gearRing' && k % 3 === 0 ? 1.0 : 0.78;
          out.u = Math.cos(a) * r * (shape === 'coil' ? 0.5 + 0.5 * f : 1); out.v = Math.sin(a) * r; return;
        }
        case 'grid': case 'lattice': case 'frames': case 'lanes': case 'lines': {
          const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
          const cx = k % cols, cy = Math.floor(k / cols);
          out.u = cols > 1 ? cx / (cols - 1) * 2 - 1 : 0; out.v = cols > 1 ? cy / (cols - 1) * 2 - 1 : 0;
          if (shape === 'lattice' && cy % 2) out.u += 0.5 / cols;
          return;
        }
        case 'lambda': {
          if (f < 0.6) { const g = f / 0.6; out.u = -0.6 + 1.2 * g; out.v = 0.9 - 1.8 * g; }
          else { const g = (f - 0.6) / 0.4; out.u = 0.0 - 0.6 * g; out.v = -0.1 - 0.8 * g; }
          return;
        }
        case 'helix': case 'wave': { out.u = f * 2 - 1; out.v = 0.7 * Math.sin(f * TAU2 * 1.5); return; }
        case 'line': { out.u = f * 2 - 1; out.v = (f * 2 - 1) * 0.3; return; }
        default: {              // cloud, sparse, tree and anything else: a seeded disc
          const a = rng.next() * TAU2, r = Math.sqrt(rng.next());
          out.u = Math.cos(a) * r; out.v = Math.sin(a) * r;
        }
      }
    }
    function defaultPositions() {
      const D = PF.data;
      const out = new Float32Array(N * 3);
      const tilt = 0.5;          // the arc's plane leans toward +X (right of the road)
      const uv = { u: 0, v: 0 };
      const c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), d = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);
      D.repos.forEach((r, i) => {
        if (!r.stars) return;
        const th = (8 + 164 * (i + 0.5) / D.repos.length) * Math.PI / 180;
        c.set(Math.sin(tilt) * Math.sin(th), Math.cos(tilt) * Math.sin(th), Math.cos(th)).normalize();
        e1.set(0, 0, -1).projectOnPlane(c).normalize();
        if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
        e2.crossVectors(c, e1).normalize();
        if (e2.dot(up) < 0 && Math.abs(c.y) < 0.99) e2.negate();
        const ang = (1.4 + 0.9 * Math.sqrt(r.stars)) * Math.PI / 180;
        const fam = D.families && D.families[r.family];
        let shape = fam ? fam.starShape : 'cloud';
        if (r.hero === 'rbm') shape = 'text';
        if (r.hero === 'percolator') shape = 'spiral';
        const rng = PF.rng(PF.seedFor(r.name, 3));
        for (let k = 0; k < r.stars; k++) {
          const id = r.starBase + k;
          if (id < 0 || id >= N) continue;
          patchUV(shape, k, r.stars, rng, uv, String(r.stars));
          d.copy(c).addScaledVector(e1, uv.u * ang).addScaledVector(e2, uv.v * ang).normalize();
          if (d.y < 0.03) d.y = 0.03;
          d.normalize().multiplyScalar(SKY_R);
          out[id * 3] = d.x; out[id * 3 + 1] = d.y; out[id * 3 + 2] = d.z;
        }
      });
      return out;
    }
    function build(positions) {
      if (points) { points.parent && points.parent.remove(points); geo.dispose(); }
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      aCaught = new THREE.BufferAttribute(new Float32Array(N), 1);
      aBorn = new THREE.BufferAttribute(new Float32Array(N).fill(-1000), 1);
      const seed = new Float32Array(N);
      const rng = PF.rng(PF.seedFor('sky', 3));
      for (let i = 0; i < N; i++) { seed[i] = rng.next(); aCaught.array[i] = bits[i] ? 1 : 0; }
      aCaught.setUsage(THREE.DynamicDrawUsage);
      aBorn.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aCaught', aCaught);
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
      geo.setAttribute('aBorn', aBorn);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), SKY_R * 1.01);
      if (!mat) {
        mat = new THREE.ShaderMaterial({
          uniforms: { uSize: { value: 3.2 }, uTime: { value: 0 }, uPixel: { value: 1 }, uOpacity: { value: 0 } },
          vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
          transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
        });
      }
      points = new THREE.Points(geo, mat);
      points.name = 'play:sky';
      points.frustumCulled = false;
      points.renderOrder = 1;
      points.visible = caughtN > 0;
      if (PF.render.roots && PF.render.roots.sky) PF.render.roots.sky.add(points);
    }
    function recount() { caughtN = 0; for (let i = 0; i < N; i++) caughtN += bits[i]; }

    return {
      init(positions) {
        N = PF.data ? PF.data.totals.stars : 0;
        if (bits.length !== N) { const b = new Uint8Array(N); b.set(bits.subarray(0, Math.min(N, bits.length))); bits = b; }
        recount();
        const p = positions && positions.length >= N * 3 ? Float32Array.from(positions.slice(0, N * 3)) : defaultPositions();
        build(p);
      },
      markCaught(id) {
        const i = id | 0;
        if (i < 0 || i >= N || bits[i]) return false;
        bits[i] = 1;
        caughtN++;
        if (aCaught) {
          aCaught.array[i] = 1; aCaught.needsUpdate = true;
          aBorn.array[i] = PF.time.t; aBorn.needsUpdate = true;
          points.visible = true;
        }
        return true;
      },
      isCaught(id) { return !!bits[id | 0]; },
      count() { return caughtN; },
      bits() { return PF.util.base64FromBits(bits); },
      setFromBits(b64) {                 // '' clears the sky (PF.save.reset, "Reset progress")
        if (typeof b64 !== 'string') return;
        bits = PF.util.bitsFromBase64(b64, N);
        recount();
        if (aCaught) {
          for (let i = 0; i < N; i++) { aCaught.array[i] = bits[i]; aBorn.array[i] = -1000; }
          aCaught.needsUpdate = true; aBorn.needsUpdate = true;
          points.visible = caughtN > 0;
        }
      },
      // the sky reads clearly in the Loom night, faintly at dawn and in daylight (GAME_DESIGN 12)
      frame(t) {
        if (!points || !caughtN) return;
        const cam = PF.render.camera;
        if (cam) points.position.copy(cam.position);
        let want = 0.3;
        const L = PF.layout;
        const night = PF.sky && Number.isFinite(PF.sky.night) ? PF.sky.night : null;   // LOOK: 0 day .. 1 Loom night
        if (night !== null) want = 0.18 + 0.82 * PF.util.clamp(night, 0, 1);
        else if (L && L.slots && L.slots.length) {
          const era = L.eraAt(PF.player.s);
          const k = L.progressInEra(PF.player.s);
          want = era === 'III' ? 1.0 : era === 'II' ? 0.35 + 0.4 * k : era === 'IV' ? 0.55 - 0.35 * k : 0.22;
        }
        if (PF.phase === 'title') want = 0.45;
        if (PF.phase === 'ending' || PF.phase === 'end') want = 0.9;
        opacity += (want - opacity) * 0.05;
        mat.uniforms.uOpacity.value = opacity;
        mat.uniforms.uTime.value = t;
        mat.uniforms.uPixel.value = PF.render.dpr || 1;
      },
    };
  }());

  function init() {
    makeScratch();
    kit = PF.rings.kit;
    byName = new Map(PF.data.repos.map((r) => [r.name, r]));
    const root = new THREE.Group();
    root.name = 'play:pickups';
    PF.render.roots.world.add(root);
    const basic = (o) => kit.bendMat(new THREE.MeshBasicMaterial(o));
    meshStar = instMesh('stars', procGeometry('star', starGeometry, 0.62, (g) => radialColors(g, '#fff4c2', '#ffb914')),
      basic({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }), MAX_STARS, false);
    meshGlow = instMesh('starGlow', glowGeometry('#9a6a08'), basic({ vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false }), MAX_STARS, false);
    meshMote = instMesh('motes', procGeometry('mote', () => faceted(new THREE.OctahedronGeometry(0.3, 0), '#fff3cf', '#d9c79a'), 0.32,
      (g) => faceted(g, '#fff3cf', '#d9c79a')), basic({ vertexColors: true }), MAX_MOTES, false);
    meshSquare = instMesh('tokenSquare', faceted(new THREE.BoxGeometry(0.75, 0.75, 0.1), '#ffffff', '#c8c8c8', 6), basic({ vertexColors: true }), MAX_TOKENS, true);
    meshDiamond = instMesh('tokenDiamond', faceted(new THREE.OctahedronGeometry(0.42, 0).scale(0.8, 1.25, 0.35), '#ffffff', '#c8c8c8'),
      basic({ vertexColors: true }), MAX_TOKENS, true);
    meshGlow.renderOrder = 2;
    root.add(meshGlow, meshStar, meshMote, meshSquare, meshDiamond);
    sky.init(null);
    sky.setFromBits(PF.save.get('sky'));
    PF.bus.on('phase:change', (p) => { if (p.to === 'title') clearAll(); });
  }

  PF.pickups = {
    star,                 // { id, slot, repo, s, x, y } -> handle { id, alive, caught, ... }
    mote,                 // { slot, repo, s, x, y, kind?: 'mote'|'frame'|'shred' } -> handle
    clearSlot,
    collect,              // (handle, by) a companion or a twist catches it for you -> true when caught
    stars() { return stars; },
    motes() { return motes; },
    sky,                  // the persistent 1,177-point sky; PF.save stores its bits
  };

  PF.register('module', 'pickups', {
    order: 41,
    init,
    runStart() { clearAll(); havePrev = false; nextMoteId = 1; glowT = -9; },
    step,
    frame,
    reset() { clearAll(); havePrev = false; },
    dispose() { clearAll(); },
  });
}());
