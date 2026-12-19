/* Proof of Flight · js/heroes/rbm.js · owner HEROES-A · the I and H layers, the 54 strands and the learned-you reprise (GAME_DESIGN 9.2) · public API: none */
(function () {
  'use strict';

  // GAME_DESIGN 9.2, part A. An I layer of 12 x 6 input dots on the road plane (y 0.3) and an H layer of 8 x 3
  // hidden nodes on the ceiling (y 11.8), joined by cosmetic weight lines (each H node to 3 I nodes). The 54 stars
  // spell "54" flat at y 4 as seven-segment strands (top first, the glyph's right at -x, as PF.layout's text shape
  // reads from the finale pull-back): the "5" is one strand a, f, g, c, d (6, 5, 6, 5, 5 stars); the "4" is the
  // strand f, g, c (7, 6, 7) with b (7) as a parallel strand beside f. Five contrastive-divergence curtains, each
  // with two 4 x 3 m windows. Every 3 stars caught sharpens one of the ghost digits 0 to 9 hanging in the H layer.
  const Y_STARS = 4, Y_I = 0.3, Y_H = 11.8;
  const I_LAYER = { cols: 6, rows: 12, ds0: 0.5, ds1: 11.0, x0: -6.25, dx: 2.5 };
  const H_LAYER = { cols: 3, rows: 8, ds0: 0.5, ds1: 11.0, xs: [-5, 0, 5] };
  const FIVE = { ds: 1.0, h: 20.4, v: 15 };            // horizontal strokes run 20.4 m along s (slope 0.245), verticals 15 m
  const FOUR = { ds: 4.5, h: 20.4, v: 15 };
  const CURTAINS = [3.5, 7.0, 8.5, 10.0, 11.2];
  // the curtain grid: 4 x 4 cells of 4 x 3 m over x -8..8, y 0.5..12.5 (a hair wider, so the corridor's edge is inside)
  const GRID = { cols: 4, rows: 4, x0: -8.002, x1: 8.002, y0: 0.5, y1: 12.5 };
  const cellX = (c) => -6 + 4 * c, cellY = (r) => 2 + 3 * r;
  const WINDOW_ROWS = [1, 2];                           // fully inside the corridor (y 3.5..6.5 and 6.5..9.5)
  const RINGS_DS = [12.0, 12.5, 13.0, 13.5, 14.0];
  const LANGUAGE_RING = 2;                              // the middle ring switches you to Thunk; the others keep your gun
  const SHARPEN_EVERY = 3, DIGITS = 10, NEED = 30, JUDGE_AT = 6.05;
  const TEXT = {
    i: 'I (input nodes)', h: 'H (hidden nodes)', cd: 'contrastive divergence',
    win: 'output/label correlation 0.9697 to 0.9934 for every digit (README)',
  };
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const bend = (m) => PF.render.bend(m);
  const bit = (c, r) => 1 << (r * GRID.cols + c);

  // ---- the network (pure; shared by layout and build) ------------------------------------------------------------
  function network() {
    const I = [], H = [], lines = [];
    for (let j = 0; j < I_LAYER.rows; j++) for (let c = 0; c < I_LAYER.cols; c++) {
      I.push({ ds: I_LAYER.ds0 + (I_LAYER.ds1 - I_LAYER.ds0) * (j + 0.5) / I_LAYER.rows, x: I_LAYER.x0 + I_LAYER.dx * c, y: Y_I });
    }
    for (let j = 0; j < H_LAYER.rows; j++) for (let c = 0; c < H_LAYER.cols; c++) {
      H.push({ ds: H_LAYER.ds0 + (H_LAYER.ds1 - H_LAYER.ds0) * (j + 0.5) / H_LAYER.rows, x: H_LAYER.xs[c], y: Y_H });
    }
    for (let h = 0; h < H.length; h++) for (let q = 0; q < 3; q++) lines.push({ h, i: 3 * h + q });   // every I node once
    return { I, H, lines };
  }

  // the "54": strand points in (metres from the digit's start, x)
  function digitStars(v) {
    const five = [], four = [], b = [];
    const put = (arr, sM, x, base) => arr.push({ ds: base + sM / v, x, y: Y_STARS });
    // 5: a (6) top bar right -> left, f (5) down the left, g (6) middle left -> right, c (5) down the right, d (5) bottom right -> left
    let s = 0;
    for (let k = 0; k < 6; k++) put(five, s + FIVE.h * k / 5, -2.5 + 5 * k / 5, FIVE.ds);
    s += FIVE.h;
    for (let k = 1; k <= 5; k++) put(five, s + FIVE.v * k / 5, 2.5, FIVE.ds);
    s += FIVE.v;
    for (let k = 1; k <= 6; k++) put(five, s + FIVE.h * k / 6, 2.5 - 5 * k / 6, FIVE.ds);
    s += FIVE.h;
    for (let k = 1; k <= 5; k++) put(five, s + FIVE.v * k / 5, -2.5, FIVE.ds);
    s += FIVE.v;
    for (let k = 1; k <= 5; k++) put(five, s + FIVE.h * k / 5, -2.5 + 5 * k / 5, FIVE.ds);
    // 4: f (7) down the left, g (6) middle left -> right, c (7) down the right; b (7) beside f, down the right
    s = 0;
    for (let k = 0; k < 7; k++) put(four, s + FOUR.v * k / 6, 2.5, FOUR.ds);
    s += FOUR.v;
    for (let k = 1; k <= 6; k++) put(four, s + FOUR.h * k / 6, 2.5 - 5 * k / 6, FOUR.ds);
    s += FOUR.h;
    for (let k = 1; k <= 7; k++) put(four, s + FOUR.v * k / 7, -2.5, FOUR.ds);
    for (let k = 0; k < 7; k++) put(b, FOUR.v * k / 6, -2.5, FOUR.ds);
    return { five, four, b };
  }

  // two windows per curtain; the first curtain's sit on the lines from the end of the 5 to the starts of f and b,
  // and every window of each curtain reaches at least one window of the next (GAME_DESIGN 4.3 rule)
  function curtains(rng, v) {
    const cand = [];
    for (const r of WINDOW_ROWS) for (let c = 0; c < GRID.cols; c++) cand.push({ c, r });
    const reach = (p, q, dt) => Math.abs(cellX(p.c) - cellX(q.c)) / 14 + Math.abs(cellY(p.r) - cellY(q.r)) / 11 <= 0.8 * dt;
    const out = [[{ c: 2, r: 1 }, { c: 1, r: 1 }]];
    for (let k = 1; k < CURTAINS.length; k++) {
      const prev = out[k - 1], dt = CURTAINS[k] - CURTAINS[k - 1];
      let pick = null;
      for (let tries = 0; tries < 200 && !pick; tries++) {
        const a = cand[rng.int(0, cand.length - 1)], b = cand[rng.int(0, cand.length - 1)];
        if (a === b) continue;
        if (prev.every((p) => reach(p, a, dt) || reach(p, b, dt)) && !(prev.some((p) => p.c === a.c && p.r === a.r) && prev.some((p) => p.c === b.c && p.r === b.r))) pick = [a, b];
      }
      out.push(pick || prev.slice());
    }
    return out;
  }

  // ---- layout -----------------------------------------------------------------------------------------------------
  function layout(L) {
    const r = L.repo, v = L.slot.v;
    const W = curtains(L.rng, v);
    const D = digitStars(v);
    const stars = []
      .concat(D.five.map((p) => Object.assign({ strand: 0 }, p)))
      .concat(D.four.map((p) => Object.assign({ strand: 1 }, p)))
      .concat(D.b.map((p) => Object.assign({ strand: 2 }, p)));
    const walls = CURTAINS.map((ds, k) => {
      let open = 0;
      for (const w of W[k]) open |= bit(w.c, w.r);
      return { ds, thickness: 0.3, cause: 'curtain', curtain: k,
        cells: { cols: GRID.cols, rows: GRID.rows, x0: GRID.x0, x1: GRID.x1, y0: GRID.y0, y1: GRID.y1, open, soft: 0 }, membrane: 0 };
    });
    // motes lead into a window of curtains 2 to 5 (4 each), each guided window reachable from the one before
    const motes = [];
    const per = Math.ceil(r.motes / (CURTAINS.length - 1));
    const reach = (p, q, dt) => Math.abs(cellX(p.c) - cellX(q.c)) / 14 + Math.abs(cellY(p.r) - cellY(q.r)) / 11 <= 0.8 * dt;
    let guide = W[0][0];
    for (let k = 1; k < CURTAINS.length && motes.length < r.motes; k++) {
      const w = W[k].find((q) => reach(guide, q, CURTAINS[k] - CURTAINS[k - 1])) || W[k][0];
      for (let j = per - 1; j >= 0 && motes.length < r.motes; j--) {
        const f = (j / per) * 0.5;
        motes.push({ ds: CURTAINS[k] - 0.12 * j, x: cellX(w.c) + (cellX(guide.c) - cellX(w.c)) * f, y: cellY(w.r) + (cellY(guide.r) - cellY(w.r)) * f });
      }
      guide = w;
    }
    // bugs perch on the weight lines between the curtains
    const N = network();
    const spots = [];
    N.lines.forEach((ln) => {
      const a = N.I[ln.i], h = N.H[ln.h];
      const mid = (a.ds + h.ds) / 2;
      if (mid > 6.0 && mid < 11.6 && CURTAINS.every((c) => Math.abs(c - mid) > 0.3)) spots.push(ln);
    });
    const bugs = [];
    for (let k = 0; k < r.bugs && spots.length; k++) {
      const ln = spots.splice(L.rng.int(0, spots.length - 1), 1)[0];
      const a = N.I[ln.i], h = N.H[ln.h];
      const y = L.rng.range(3.5, 8.5), f = (y - Y_I) / (Y_H - Y_I);
      bugs.push({ ds: a.ds + (h.ds - a.ds) * f, x: clamp(a.x + (h.x - a.x) * f, -7.5, 7.5), y, motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: 0, vs: 0 } });
    }
    while (bugs.length < r.bugs) bugs.push({ ds: 9.3 + 0.1 * bugs.length, x: 0, y: 6, motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: 0, vs: 0 } });
    // five rings, the middle one the language ring (Thunk 6)
    let rings = L.shapes.rings('arc', r.rings.count, L, { ds: RINGS_DS.slice(0, r.rings.count) });
    if (!Array.isArray(rings) || rings.length !== r.rings.count) {
      rings = [];
      for (let k = 0; k < r.rings.count; k++) rings.push({ ds: RINGS_DS[k % RINGS_DS.length], x: [-4, -2, 0, 2, 4][k % 5], y: 6 });
    }
    rings = rings.map((g, k) => Object.assign({}, g, { kind: k === LANGUAGE_RING ? 'language' : 'plain' }));
    const labels = [
      { ds: 0.55, x: -7.2, y: 1.4, text: TEXT.i, source: 'fact' },
      { ds: 0.55, x: -7.2, y: 12.8, text: TEXT.h, source: 'fact' },
      { ds: CURTAINS[0], x: 0, y: 12.9, text: TEXT.cd, source: 'fact' },
    ];
    return { rings, stars, motes, bugs, walls, labels };
  }

  // ---- build ------------------------------------------------------------------------------------------------------
  function build(ctx) {
    const B = ctx.built;
    const P = ctx.path;
    const root = ctx.root;
    const v = ctx.slot.v;
    const N = B.net = network();
    B.W = curtains(PF.rng(PF.seedFor(ctx.repo.name, 1)), v);
    const m4 = new THREE.Matrix4();
    const V = new THREE.Vector3();

    // I layer: glowing input dots on the road plane
    const dotMat = bend(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    B.idots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 12), dotMat, N.I.length);
    B.iS = [];
    N.I.forEach((n, k) => {
      P.matrixAt(ctx.sAt(n.ds), n.x, n.y, m4);
      B.idots.setMatrixAt(k, m4);
      B.idots.setColorAt(k, PF.color('#5d4a9a'));
      B.iS.push(ctx.sAt(n.ds));
    });
    B.idots.instanceMatrix.needsUpdate = true;
    B.idots.frustumCulled = false;
    root.add(B.idots);
    B.dim = PF.color('#4a3c7e'); B.lit = PF.color('#a98ff0'); B.tmpC = new THREE.Color();
    // H layer: hidden nodes on the ceiling
    B.hnodes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.62, 1), bend(new THREE.MeshBasicMaterial({ color: PF.color('#e2a8c8') })), N.H.length);
    N.H.forEach((n, k) => { P.matrixAt(ctx.sAt(n.ds), n.x, n.y, m4); B.hnodes.setMatrixAt(k, m4); });
    B.hnodes.instanceMatrix.needsUpdate = true;
    B.hnodes.frustumCulled = false;
    root.add(B.hnodes);
    // weight lines: each H node to 3 I nodes
    const lp = [];
    for (const ln of N.lines) {
      const a = N.I[ln.i], h = N.H[ln.h];
      P.toWorld(ctx.sAt(a.ds), a.x, a.y, V); lp.push(V.x, V.y, V.z);
      P.toWorld(ctx.sAt(h.ds), h.x, h.y, V); lp.push(V.x, V.y, V.z);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    B.lines = new THREE.LineSegments(lg, bend(new THREE.LineBasicMaterial({ color: PF.color('#b9a6f0'), transparent: true, opacity: 0.38, depthWrite: false })));
    root.add(B.lines);

    // curtains: light planes with two window holes each, and bright window frames
    const cp = [], fp = [];
    const quad = (s, x0, x1, y0, y1) => {
      const a = P.toWorld(s, x0, y0, new THREE.Vector3()), b = P.toWorld(s, x1, y0, new THREE.Vector3());
      const c = P.toWorld(s, x1, y1, new THREE.Vector3()), d = P.toWorld(s, x0, y1, new THREE.Vector3());
      cp.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    };
    CURTAINS.forEach((ds, k) => {
      const s = ctx.sAt(ds);
      const open = new Set(B.W[k].map((w) => w.r * GRID.cols + w.c));
      for (let r = 0; r < GRID.rows; r++) for (let c = 0; c < GRID.cols; c++) {
        const x0 = c === 0 ? -9 : -8 + 4 * c, x1 = c === GRID.cols - 1 ? 9 : -4 + 4 * c;
        const y0 = r === 0 ? 0 : GRID.y0 + 3 * r, y1 = GRID.y0 + 3 * (r + 1);
        if (open.has(r * GRID.cols + c)) {
          const xa = -8 + 4 * c, xb = -4 + 4 * c;
          fp.push({ s, x: (xa + xb) / 2, y: y0, w: 4.2, h: 0.16 }, { s, x: (xa + xb) / 2, y: y1, w: 4.2, h: 0.16 },
            { s, x: xa, y: (y0 + y1) / 2, w: 0.16, h: 3.2 }, { s, x: xb, y: (y0 + y1) / 2, w: 0.16, h: 3.2 });
        } else quad(s, x0, x1, y0, y1);
      }
    });
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    B.curtainMat = bend(new THREE.MeshBasicMaterial({ color: PF.color('#7d62d9'), transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide }));
    B.curtains = new THREE.Mesh(cg, B.curtainMat);
    B.curtains.frustumCulled = false;
    root.add(B.curtains);
    B.frames = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bend(new THREE.MeshBasicMaterial({ color: PF.color('#fff1fb') })), fp.length);
    fp.forEach((f, k) => { P.matrixAt(f.s, f.x, f.y, m4, { scale: { x: f.w, y: f.h, z: 0.12 } }); B.frames.setMatrixAt(k, m4); });
    B.frames.instanceMatrix.needsUpdate = true;
    B.frames.frustumCulled = false;
    root.add(B.frames);

    // ghost digits 0 to 9 in the H layer: each lit segment three soft copies that converge when it sharpens
    B.segs = [];
    const segMat = bend(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false }));
    let count = 0;
    for (let d = 0; d < DIGITS; d++) count += SEG[d].length * 3;
    B.digits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), segMat, count);
    B.digitM = [];
    let n = 0;
    for (let d = 0; d < DIGITS; d++) {
      const ds = 1.0 + (10.0 * d) / (DIGITS - 1);
      const base = new THREE.Matrix4();
      P.matrixAt(ctx.sAt(ds), d % 2 ? 5.4 : -5.4, 16.5, base, { facing: 'back', scale: 1.7 });
      B.digitM.push({ base, first: n, n: SEG[d].length * 3 });
      for (const ch of SEG[d]) for (let q = 0; q < 3; q++) { B.segs.push({ d, ch, q }); n++; }
    }
    B.digits.count = n;
    B.digits.frustumCulled = false;
    root.add(B.digits);
    B.local = new THREE.Matrix4();
    B.dimSeg = PF.color('#a996e6'); B.sharpSeg = PF.color('#fff4fc');
    B.sharpT = new Float32Array(DIGITS).fill(-1);
    poseDigits(B, null, 0);
  }

  // segment centre and size in sign space (x mirrored: a 'back'-facing sign's +X is the viewer's left)
  const SEGS = { a: [0, 1.5, 1.5, 0.32], b: [0.8, 0.75, 0.32, 1.35], c: [0.8, -0.75, 0.32, 1.35], d: [0, -1.5, 1.5, 0.32], e: [-0.8, -0.75, 0.32, 1.35], f: [-0.8, 0.75, 0.32, 1.35], g: [0, 0, 1.5, 0.32] };
  const OFF = [[0, 0], [0.32, 0.22], [-0.3, -0.24]];
  function poseDigits(B, st, t) {
    const m = B.local, c = B.tmpC;
    for (let i = 0; i < B.segs.length; i++) {
      const sg = B.segs[i];
      const g = SEGS[sg.ch];
      const t0 = B.sharpT[sg.d];
      const k = t0 < 0 ? 0 : clamp((t - t0) / 0.5, 0, 1);
      const e = k * k * (3 - 2 * k);
      const spread = 1 - e;
      const ox = OFF[sg.q][0] * spread, oy = OFF[sg.q][1] * spread;
      const blur = 1 + 0.5 * spread;
      m.makeScale(g[2] * (g[2] > 1 ? 1 : blur), g[3] * (g[3] > 1 ? 1 : blur), 0.18);
      m.setPosition(-(g[0] + ox), g[1] + oy, 0);
      m.premultiply(B.digitM[sg.d].base);
      B.digits.setMatrixAt(i, m);
      c.copy(B.dimSeg).lerp(B.sharpSeg, e);
      if (sg.q > 0 && e < 1) c.multiplyScalar(0.85);
      B.digits.setColorAt(i, c);
    }
    B.digits.instanceMatrix.needsUpdate = true;
    if (B.digits.instanceColor) B.digits.instanceColor.needsUpdate = true;
  }

  // ---- runtime ----------------------------------------------------------------------------------------------------
  function state(ctx) {
    const L = ctx.local;
    if (!L.ready) {
      Object.assign(L, { ready: true, caught: 0, sharp: 0, judged: false, shown: '', anim: true });
      ctx.built.sharpT.fill(-1);
      ctx.built.anim = true;
    }
    return L;
  }

  function update(ctx) {
    const st = state(ctx);
    const B = ctx.built;
    const tau = ctx.time.tau;
    let caught = 0;
    const stars = ctx.placed.stars;
    for (let k = 0; k < stars.length; k++) if (stars[k] && stars[k].caught) caught++;
    st.caught = caught;
    const sharp = Math.min(DIGITS, Math.floor(caught / SHARPEN_EVERY));
    while (st.sharp < sharp) { B.sharpT[st.sharp] = ctx.time.segT; st.sharp++; B.anim = true; ctx.audio.play('tick', { gain: -12, rate: 1 + 0.05 * st.sharp }); }
    if (tau >= 0.3) {
      const text = 'stars ' + caught + '/' + ctx.repo.stars + ' \u00b7 ' + st.sharp + '/' + DIGITS + ' sharp';
      if (text !== st.shown) { st.shown = text; ctx.ui.hud.readout(ctx.repo.name, text); }
    }
    if (!st.judged && tau >= JUDGE_AT) {
      st.judged = true;
      const ok = caught >= NEED && st.sharp >= DIGITS;
      ctx.hero.result(ok, ok ? 'all 10 sharp' : null);
      if (ok) ctx.spawn.label({ ds: tau + 2.4, x: 0, y: 10.2, text: TEXT.win, source: 'fact' });
    }
  }

  function frame(ctx, dt) {
    const B = ctx.built;
    const t = ctx.time.segT || 0;
    const st = ctx.local.ready ? ctx.local : null;
    if (B.anim) {
      poseDigits(B, st, t);
      let busy = false;
      for (let d = 0; d < DIGITS; d++) if (B.sharpT[d] >= 0 && t - B.sharpT[d] < 0.6) busy = true;
      B.anim = busy;
    }
    // the curtains shimmer; the I dots light as you fly over them
    B.curtainMat.opacity = 0.26 + 0.06 * Math.sin(t * 5.3);
    const s = ctx.player.s;
    for (let k = 0; k < B.iS.length; k++) {
      const d = s - B.iS[k];
      const glow = d > -8 && d < 30 ? Math.exp(-Math.abs(d - 4) / 9) : 0;
      B.tmpC.copy(B.dim).lerp(B.lit, glow);
      B.idots.setColorAt(k, B.tmpC);
    }
    if (B.idots.instanceColor) B.idots.instanceColor.needsUpdate = true;
  }

  function exit(ctx) { ctx.ui.hud.readout(ctx.repo.name, null); }
  function reset(ctx) {
    exit(ctx);
    ctx.built.sharpT.fill(-1);
    poseDigits(ctx.built, null, 0);
  }

  function selfTest(L) {
    const out = [];
    const add = (code, msg) => out.push({ code: 'rbm:' + code, msg });
    const r = L.repo;
    const pl = layout(L);
    const byStrand = (k) => pl.stars.filter((g) => g.strand === k);
    if (pl.stars.length !== r.stars) add('stars', pl.stars.length + ' stars, data ' + r.stars);
    if (byStrand(0).length !== 27 || byStrand(1).length !== 20 || byStrand(2).length !== 7) add('digits', 'the 5 must be 27 stars, the 4 20 (f, g, c) plus b 7');
    if (pl.stars.some((g) => g.y !== Y_STARS)) add('digits', 'the 54 must lie flat at y 4');
    const five = byStrand(0), four = byStrand(1);
    if (five[0].ds < 1.0 - 1e-9 || five[five.length - 1].ds > 3.3 || four[0].ds < 4.5 - 1e-9 || four[four.length - 1].ds > 5.8 + 1e-9) add('digits', 'the 5 must run from +1.0 to about +3.2 s and the 4 from +4.5 to +5.8 s');
    if (pl.walls.length !== CURTAINS.length) add('curtains', pl.walls.length + ' curtains, expected 5');
    pl.walls.forEach((w, k) => {
      let n = 0;
      for (let i = 0; i < 16; i++) if (w.cells.open & (1 << i)) n++;
      if (n !== 2) add('curtains', 'curtain ' + (k + 1) + ' has ' + n + ' windows');
      if (Math.abs(w.ds - CURTAINS[k]) > 1e-9) add('curtains', 'curtain ' + (k + 1) + ' at +' + w.ds + ' s');
    });
    const w0 = pl.walls[0].cells;
    const endFive = five[five.length - 1];
    const col = Math.floor((endFive.x - GRID.x0) / ((GRID.x1 - GRID.x0) / GRID.cols)), row = Math.floor((Y_STARS - GRID.y0) / ((GRID.y1 - GRID.y0) / GRID.rows));
    if (!(w0.open & bit(col, row))) add('curtains', 'the first curtain has no window on the line from the 5 to the 4');
    const rings = pl.rings.filter((g) => g.commits !== false);
    if (rings.length !== r.rings.count || rings.filter((g) => g.kind === 'language').length !== 1) add('rings', 'five rings with exactly one language ring');
    if (pl.motes.length !== r.motes) add('motes', pl.motes.length + ' motes, data ' + r.motes);
    if (pl.bugs.length !== r.bugs) add('bugs', pl.bugs.length + ' bugs, data ' + r.bugs);
    // a clean line through the 5 and the 4's f, g, c catches 47
    if (five.length + four.length !== 47) add('digits', 'a clean line must catch 47');
    return out;
  }

  // ---- part B: the learned-you reprise (GAME_DESIGN 9.2) ---------------------------------------------------------
  // From rbm's exit to the Reef gate, the time you spend in each cell of a 4 x 4 grid over the corridor (4 m columns,
  // 2.5 m rows) is summed. In the reprise (the first 6 s of the Reef to Canyon gate span) waves at +1, +2, +3 and +4 s
  // hit your 4 most-visited cells, most-visited first: each cell's outline glows 0.8 s with its share, then a 3-bug
  // cluster fills it for 0.7 s (a sorry on contact). No contact: "generalised". Under 5 s recorded: the 4 centre
  // cells. It runs outside rbm's slot, so this small module hosts it with the public APIs.
  const RP = { waves: 4, first: 1.0, every: 1.0, glow: 0.8, fill: 0.7, minRec: 5, judge: 5.6, cols: 4, rows: 4, done: 'generalised' };
  const share = (p) => Math.round(p * 100) + '% of your time';
  const R = { ready: false };

  function rpCell(c, r) { return { x: -8 + 4 * c + 2, y: 1 + 2.5 * r + 1.25 }; }

  function rpInit() {
    const L = PF.layout;
    if (!L || !L.slots || !L.slots.length) return;
    const host = L.slots.find((sl) => sl.eraGate && sl.eraGate.reprise > 0);
    const rbm = L.slotOf('rbm');
    if (!host || !rbm) return;
    R.host = host.index;
    R.v = host.v;
    R.S0 = host.eraGate.s0;
    R.S1 = R.S0 + host.eraGate.reprise * host.v;
    R.rec0 = rbm.s1;
    R.rbmIndex = rbm.index;
    R.quote = rbm.repo.quote;
    R.time = new Float64Array(RP.cols * RP.rows);
    const root = R.root = new THREE.Group();
    root.name = 'rbm:reprise';
    root.visible = false;
    PF.render.roots.hero.add(root);
    const m4 = new THREE.Matrix4();
    // the H layer returns overhead
    R.h = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.62, 1), bend(new THREE.MeshBasicMaterial({ color: PF.color('#e2a8c8') })), 24);
    let k = 0;
    for (let j = 0; j < 8; j++) for (const x of H_LAYER.xs) {
      PF.path.matrixAt(R.S0 + (R.S1 - R.S0) * (j + 0.5) / 8, x, Y_H, m4);
      R.h.setMatrixAt(k++, m4);
    }
    R.h.instanceMatrix.needsUpdate = true;
    R.h.frustumCulled = false;
    root.add(R.h);
    // one glowing outline per wave (4 bars each), placed when the cells are known
    R.outlineMat = bend(new THREE.MeshBasicMaterial({ color: PF.color('#ff5fcf'), transparent: true, opacity: 0, depthWrite: false }));
    R.outline = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), R.outlineMat, RP.waves * 4);
    R.outline.frustumCulled = false;
    root.add(R.outline);
    R.bugs = [];
    for (let q = 0; q < 3; q++) { const b = PF.assets.get('bug'); b.visible = false; root.add(b); R.bugs.push(b); }
    R.tmpV = new THREE.Vector3();
    R.m4 = new THREE.Matrix4();
    R.ready = true;
    rpClear(true);
    PF.bus.on('phase:change', (e) => { if (e && e.to === 'title') rpClear(true); });   // quit: tidy the world
  }

  function rpClear(recording) {
    if (!R.ready) return;
    if (recording) { R.time.fill(0); R.rec = 0; }
    if (R.hz) for (const id of R.hz) if (id && PF.collide && PF.collide.remove) PF.collide.remove(id);
    if (R.labels) for (const h of R.labels) if (h && h.remove) h.remove();
    if (R.quoteLabel && R.quoteLabel.remove) R.quoteLabel.remove();
    R.hz = null; R.labels = null; R.quoteLabel = null;
    R.cells = null; R.judged = false; R.armed = false; R.hits0 = 0; R.shown = -1;
    for (const b of R.bugs) b.visible = false;
    R.outline.count = 0;
    R.outlineMat.opacity = 0;
    R.root.visible = false;
  }

  // pick the 4 most-visited cells (or the 4 centre cells), and arm the 4 clusters as box colliders over their windows
  function rpArm() {
    const total = R.rec;
    let order;
    if (total < RP.minRec) order = [{ c: 1, r: 1 }, { c: 2, r: 1 }, { c: 1, r: 2 }, { c: 2, r: 2 }].map((q) => Object.assign(q, { p: 0.25 }));
    else {
      const all = [];
      for (let r = 0; r < RP.rows; r++) for (let c = 0; c < RP.cols; c++) all.push({ c, r, t: R.time[r * RP.cols + c] });
      all.sort((a, b) => b.t - a.t || (a.r * RP.cols + a.c) - (b.r * RP.cols + b.c));
      order = all.slice(0, RP.waves).map((q) => ({ c: q.c, r: q.r, p: q.t / total }));
    }
    R.cells = order;
    R.hz = [];
    R.labels = [];
    const m4 = R.m4;
    order.forEach((q, k) => {
      const t0 = RP.first + RP.every * k + RP.glow, t1 = t0 + RP.fill;
      const ctr = rpCell(q.c, q.r);
      const sA = R.S0 + t0 * R.v, sB = R.S0 + t1 * R.v;
      const id = PF.collide && PF.collide.addHazard ? PF.collide.addHazard({ shape: 'box', s: (sA + sB) / 2, x: ctr.x, y: ctr.y, hx: 2, hy: 1.25, hs: (sB - sA) / 2, cause: 'bug', slot: R.host, repo: 'rbm' }) : 0;
      R.hz.push(id);
      const bars = [[0, 1.25, 4.3, 0.3], [0, -1.25, 4.3, 0.3], [-2, 0, 0.3, 2.8], [2, 0, 0.3, 2.8]];
      bars.forEach((b, j) => { PF.path.matrixAt(sA, ctr.x + b[0], ctr.y + b[1], m4, { scale: { x: b[2], y: b[3], z: 0.15 } }); R.outline.setMatrixAt(4 * k + j, m4); });
    });
    R.outline.count = RP.waves * 4;
    R.outline.instanceMatrix.needsUpdate = true;
    R.armed = true;
  }

  function rpHits() {
    let n = 0;
    if (R.hz && PF.collide && PF.collide.handle) for (const id of R.hz) { const h = id ? PF.collide.handle(id) : null; if (h) n += h.hits | 0; }
    return n;
  }

  function rpStep(dt) {
    if (!R.ready || !PF.run.state.active) return;
    const p = PF.player;
    const s = p.s;
    if (s >= R.rec0 && s < R.S0) {                       // recording
      const c = clamp(Math.floor((p.x + 8) / 4), 0, RP.cols - 1), r = clamp(Math.floor((p.y - 1) / 2.5), 0, RP.rows - 1);
      R.time[r * RP.cols + c] += dt;
      R.rec += dt;
    }
    if (s < R.S0 - 900 || s > R.S1 + 150) { if (R.root.visible) R.root.visible = false; return; }
    R.root.visible = true;
    const tr = (s - R.S0) / R.v;
    if (!R.armed && tr >= -1.2) {
      rpArm();
      if (R.quote && PF.fx && PF.fx.label) {
        R.quoteLabel = PF.fx.label(R.quote, { s: R.S0 + 0.6 * R.v, x: 0, y: 10.4, slot: R.host, source: 'quote' });
      }
    }
    if (R.armed && !R.judged && tr >= RP.judge) {
      R.judged = true;
      if (rpHits() === 0) {
        PF.run.award('hero');
        if (PF.ui && PF.ui.toast) PF.ui.toast(RP.done);
        if (PF.ui && PF.ui.live) PF.ui.live('rbm: ' + RP.done);
        if (PF.audio && PF.audio.play) PF.audio.play('era', { gain: -6, rate: 1.26 });
      }
    }
    if (s > R.S1 + 140) rpClear(false);
  }

  const RBM_BUG_BAKE = { key: 'static' };
  function rpFrame() {
    if (!R.ready || !R.root.visible || !R.cells) return;
    const s = PF.player.s;
    const tr = (s - R.S0) / R.v;
    // outlines glow 0.8 s before each cluster; the share label shows with them
    let glow = 0;
    R.cells.forEach((q, k) => {
      const a = RP.first + RP.every * k;
      const on = tr >= a && tr < a + RP.glow + RP.fill;
      if (on) glow = Math.max(glow, tr < a + RP.glow ? 0.7 + 0.3 * Math.sin((tr - a) * 18) : 0.5);
      if (on && R.labels[k] === undefined && PF.fx && PF.fx.label) {
        const ctr = rpCell(q.c, q.r), sl = R.S0 + (a + RP.glow) * R.v;
        R.labels[k] = PF.fx.label(share(q.p), { s: sl, x: ctr.x, y: ctr.y + 1.9, slot: R.host, source: 'fact' });
      }
      if (!on && R.labels[k] && tr >= a + RP.glow + RP.fill) { if (R.labels[k].remove) R.labels[k].remove(); R.labels[k] = null; }
    });
    R.outlineMat.opacity = glow;
    // the cluster: three bugs fill the cell over its window
    let wave = -1;
    for (let k = 0; k < R.cells.length; k++) { const t0 = RP.first + RP.every * k + RP.glow; if (tr >= t0 - 0.15 && tr < t0 + RP.fill) wave = k; }
    R.bugs.forEach((b, j) => {
      b.visible = wave >= 0;
      if (wave < 0) return;
      const q = R.cells[wave], ctr = rpCell(q.c, q.r);
      const t0 = RP.first + RP.every * wave + RP.glow;
      const sb = R.S0 + (t0 + RP.fill * (0.2 + 0.3 * j)) * R.v;
      const wob = Math.sin(PF.time.t * 9 + j * 2.1) * 0.35;
      if (PF.assets.bakeHolder) PF.assets.bakeHolder(b, RBM_BUG_BAKE);   // one draw call per bug, not six
      b.matrixAutoUpdate = false;
      PF.path.matrixAt(sb, ctr.x + (j - 1) * 1.1, ctr.y + wob, b.matrix, { facing: 'back', scale: 1.15 });
      b.matrixWorldNeedsUpdate = true;
    });
  }

  PF.register('module', 'rbm', {
    order: 28,
    init: rpInit,
    runStart() { rpClear(true); },
    step: rpStep,
    frame: rpFrame,
    reset(cp) { rpClear(!cp || !(cp.s >= R.S0 - 1)); },
    dispose() {},
  });

  PF.register('hero', 'rbm', {
    repo: 'rbm', seconds: 15, prebuild: true,
    layout, build, update, frame, exit, reset, selfTest,
    enter(ctx) { state(ctx); },
  });
}());
