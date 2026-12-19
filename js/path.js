/* Proof of Flight · js/path.js · owner PATH · spline LUT with parallel transport · public API: PF.path */
(function () {
  'use strict';
  // The road as a lookup table, one sample per metre of s (ARCHITECTURE 7.1 and 7.2):
  //  1. heading psi and pitch are integrated at 1 m steps from s = 0, where the road leaves (0, 120, 0) due east (-Z);
  //  2. psi' = the meander (two seeded sines, its own heading eased back inside +-25 degrees of east) + the ops'
  //     turn rates (never clamped: each segment's turns sum to 0 or +-360 degrees, so the mean heading stays east);
  //  3. the altitude follows the ops' climb targets through a critically damped filter (tau 0.6 s at the local
  //     nominal speed), and s stays the true arc length (the horizontal step is cos(pitch));
  //  4. frames by parallel transport, corrected toward world up so roll never drifts; B = T x N is right.
  // Positions, tangents, normals and binormals are Float32Arrays (3 floats per metre, about 1 MB in all).

  const DEG = Math.PI / 180;
  const ORIGIN = Object.freeze({ x: 0, y: 120, z: 0 });
  const MEANDER = Object.freeze({ a1: 0.0006, l1: 1800, a2: 0.0004, l2: 700, limit: 25 * DEG, restore: 1 / 4000 });
  const TAU_SEC = 0.6;        // the altitude filter's time constant at the local nominal speed
  const UP_PULL = 0.05;       // per-metre correction of N toward world up
  const MAX_SLOPE = 0.9;      // |dh/ds| never reaches 1 (s stays an arc length)

  let M = 0;                  // samples: s = 0, 1, ..., M - 1 (M - 1 >= length)
  let P = null, T = null, N = null, B = null, H = null, ALT = null;

  // scratch (never kept across calls), created on first use so that loading this file needs no THREE
  let fr = null, shared = null, basis = null, rot = null, euler = null, vx = null, vz = null, sc = null, pos = null;
  function scratch() {
    if (fr) return;
    const v4 = () => ({ p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() });
    fr = v4(); shared = v4();
    basis = new THREE.Matrix4(); rot = new THREE.Matrix4(); euler = new THREE.Euler(0, 0, 0, 'YXZ');
    vx = new THREE.Vector3(); vz = new THREE.Vector3(); sc = new THREE.Vector3(); pos = new THREE.Vector3();
  }

  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

  function vNominal(s) {
    const L = PF.layout;
    if (L && L.slots && L.slots.length && typeof L.vNominalAt === 'function') {
      const v = L.vNominalAt(s);
      if (Number.isFinite(v) && v > 0) return v;
    }
    return PF.cfg.speed.base;
  }

  // ---- build ------------------------------------------------------------------------------------------------
  // ops: [{s0, s1, turn?: degrees (+ right), climb?: metres (+ up, eased in and out), helix?: {degrees, climb}}]
  function build(ops, length) {
    const len = Math.max(1, Number(length) || 0);
    M = Math.ceil(len) + 2;
    P = new Float32Array(3 * M); T = new Float32Array(3 * M); N = new Float32Array(3 * M); B = new Float32Array(3 * M);
    H = new Float32Array(M); ALT = new Float32Array(M);

    // 1. the ops: turn radians inside each metre [i, i + 1), and the altitude target at every sample
    const turn = new Float64Array(M);
    const ramp = new Float64Array(M + 1);   // the eased part of each climb, inside its span
    const after = new Float64Array(M + 2);  // a climb's full height from the first sample past its span (prefix sum)
    const list = Array.isArray(ops) ? ops : [];
    let used = 0;
    for (const op of list) {
      if (!op) continue;
      const s0 = clamp(Number(op.s0), 0, M - 1), s1 = clamp(Number(op.s1), 0, M - 1);
      if (!(s1 > s0)) continue;
      const span = s1 - s0;
      const deg = (Number.isFinite(op.turn) ? op.turn : 0) + (op.helix && Number.isFinite(op.helix.degrees) ? op.helix.degrees : 0);
      if (deg) {
        const rate = deg * DEG / span;
        for (let i = Math.floor(s0); i < Math.ceil(s1) && i < M; i++) {
          const o = Math.min(i + 1, s1) - Math.max(i, s0);
          if (o > 0) turn[i] += rate * o;
        }
      }
      const lin = !!(op.helix && Number.isFinite(op.helix.climb) && op.helix.climb);
      const climb = (Number.isFinite(op.climb) ? op.climb : 0);
      for (const [h, ease] of [[climb, smooth], [lin ? op.helix.climb : 0, (u) => clamp(u, 0, 1)]]) {
        if (!h) continue;
        const iEnd = Math.floor(s1);
        for (let i = Math.ceil(s0); i <= iEnd && i <= M; i++) ramp[i] += h * ease((i - s0) / span);
        after[iEnd + 1] += h;
      }
      used++;
    }
    const target = new Float64Array(M + 1);
    let acc = 0;
    for (let i = 0; i <= M; i++) { acc += after[i]; target[i] = acc + ramp[i]; }

    // 2. integrate heading, the meander and the altitude filter, one metre at a time
    const rng = PF.rng(PF.seedFor('path', 1));
    const ph1 = rng.next() * 2 * Math.PI, ph2 = rng.next() * 2 * Math.PI;
    let psiM = 0, psiO = 0, h = 0, hv = 0, x = ORIGIN.x, z = ORIGIN.z;
    P[0] = x; P[1] = ORIGIN.y; P[2] = z; H[0] = 0; ALT[0] = 0;
    let sumSin = 0, sumCos = 0;
    for (let i = 0; i < M - 1; i++) {
      const sm = i + 0.5;
      let m = MEANDER.a1 * Math.sin(2 * Math.PI * sm / MEANDER.l1 + ph1) + MEANDER.a2 * Math.sin(2 * Math.PI * sm / MEANDER.l2 + ph2);
      if (m * psiM > 0) { const k = Math.abs(psiM) / MEANDER.limit; m *= Math.max(0, 1 - k * k); }
      m -= psiM * MEANDER.restore;
      const psiMid = psiM + 0.5 * m + psiO + 0.5 * turn[i];
      psiM += m;
      psiO += turn[i];
      // critically damped altitude filter: h'' = w^2 (target - h) - 2 w h', w = 1 / (tau v), four sub-steps
      const w = 1 / Math.max(4, TAU_SEC * vNominal(sm));
      const tgt = 0.5 * (target[i] + target[i + 1]);
      const h0 = h;
      for (let k = 0; k < 4; k++) { hv += (w * w * (tgt - h) - 2 * w * hv) * 0.25; h += hv * 0.25; }
      let dh = h - h0;
      if (dh > MAX_SLOPE || dh < -MAX_SLOPE) { dh = clamp(dh, -MAX_SLOPE, MAX_SLOPE); h = h0 + dh; hv = dh; }
      const horiz = Math.sqrt(1 - dh * dh);
      x += horiz * Math.sin(psiMid);
      z -= horiz * Math.cos(psiMid);
      const j = 3 * (i + 1);
      P[j] = x; P[j + 1] = ORIGIN.y + h; P[j + 2] = z;
      H[i + 1] = psiM + psiO;
      ALT[i + 1] = h;
      sumSin += Math.sin(psiMid); sumCos += Math.cos(psiMid);
    }

    // 3. tangents by central differences, then frames by parallel transport with the up correction
    const t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < M; i++) {
      const a = 3 * Math.max(0, i - 1), b = 3 * Math.min(M - 1, i + 1);
      t0.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]).normalize();
      T[3 * i] = t0.x; T[3 * i + 1] = t0.y; T[3 * i + 2] = t0.z;
    }
    t0.set(T[0], T[1], T[2]);
    n.copy(up).addScaledVector(t0, -up.dot(t0)).normalize();
    for (let i = 0; i < M; i++) {
      const j = 3 * i;
      t1.set(T[j], T[j + 1], T[j + 2]);
      if (i > 0) {
        q.setFromUnitVectors(t0, t1);
        n.applyQuaternion(q);
        u.copy(up).addScaledVector(t1, -up.dot(t1));
        n.addScaledVector(u, UP_PULL);
        n.addScaledVector(t1, -n.dot(t1)).normalize();
      }
      N[j] = n.x; N[j + 1] = n.y; N[j + 2] = n.z;
      u.crossVectors(t1, n).normalize();
      B[j] = u.x; B[j + 1] = u.y; B[j + 2] = u.z;
      t0.copy(t1);
    }

    // 4. what the title and finale overview shots read: bounds, centre and the mean heading
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const last = Math.min(M - 1, Math.ceil(len));
    for (let i = 0; i <= last; i++) {
      const j = 3 * i;
      if (P[j] < x0) x0 = P[j]; if (P[j] > x1) x1 = P[j];
      if (P[j + 1] < y0) y0 = P[j + 1]; if (P[j + 1] > y1) y1 = P[j + 1];
      if (P[j + 2] < z0) z0 = P[j + 2]; if (P[j + 2] > z1) z1 = P[j + 2];
    }
    const b = api.bounds;
    b.min.x = x0; b.min.y = y0; b.min.z = z0; b.max.x = x1; b.max.y = y1; b.max.z = z1;
    b.center.x = (x0 + x1) / 2; b.center.y = (y0 + y1) / 2; b.center.z = (z0 + z1) / 2;
    b.radius = 0.5 * Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0) + (z1 - z0) * (z1 - z0));
    api.meanHeading = M > 1 ? Math.atan2(sumSin, sumCos) : 0;   // circular mean: a helix adds 360 degrees
    api.length = len;
    api.samples = M;
    api.ops = used;
    api.P = P; api.T = T; api.N = N; api.B = B; api.heading = H;
    api.built = true;
  }

  // ---- queries (allocation-free) -------------------------------------------------------------------------------
  function frameInto(s, o) {
    if (!M) {   // before build: the straight placeholder road
      const ss = Number(s) || 0;
      o.p.set(ORIGIN.x, ORIGIN.y, ORIGIN.z - ss); o.t.set(0, 0, -1); o.n.set(0, 1, 0); o.b.set(1, 0, 0);
      return o;
    }
    const s0 = Number(s) || 0;
    let ss = s0;
    if (!(ss > 0)) ss = 0; else if (ss > M - 1) ss = M - 1;
    let i = Math.floor(ss);
    if (i >= M - 1) i = M - 2;
    const f = ss - i, g = 1 - f, j = 3 * i, k = j + 3;
    o.p.set(P[j] * g + P[k] * f, P[j + 1] * g + P[k + 1] * f, P[j + 2] * g + P[k + 2] * f);
    const t = o.t.set(T[j] * g + T[k] * f, T[j + 1] * g + T[k + 1] * f, T[j + 2] * g + T[k + 2] * f).normalize();
    const n = o.n.set(N[j] * g + N[k] * f, N[j + 1] * g + N[k + 1] * f, N[j + 2] * g + N[k + 2] * f);
    n.addScaledVector(t, -n.dot(t)).normalize();
    o.b.crossVectors(t, n);
    if (s0 !== ss) o.p.addScaledVector(t, s0 - ss);   // beyond either end: straight on along the end tangent
    return o;
  }

  // {p, t, n, b}, interpolated between samples and renormalised; out is reused (without out, a shared object
  // is returned: copy what you keep)
  function frameAt(s, out) { if (!out) scratch(); return frameInto(s, out || shared); }

  // P(s) + x B(s) + y N(s). The hot path (dozens of callers a frame): B and N are interpolated linearly without
  // renormalising; between 1 m samples on the tightest turn (R 45 m) that is off by under 0.1 mm at x 8.
  function toWorld(s, x, y, outV3) {
    const o = outV3 || new THREE.Vector3();
    const xx = Number(x) || 0, yy = Number(y) || 0;
    if (!M) return o.set(ORIGIN.x + xx, ORIGIN.y + yy, ORIGIN.z - (Number(s) || 0));
    const s0 = Number(s) || 0;
    let ss = s0;
    if (!(ss > 0)) ss = 0; else if (ss > M - 1) ss = M - 1;
    let i = Math.floor(ss);
    if (i >= M - 1) i = M - 2;
    const f = ss - i, g = 1 - f, j = 3 * i, k = j + 3;
    const e = s0 - ss;   // beyond either end: straight on along the end tangent
    return o.set(
      P[j] * g + P[k] * f + xx * (B[j] * g + B[k] * f) + yy * (N[j] * g + N[k] * f) + e * (T[j] * g + T[k] * f),
      P[j + 1] * g + P[k + 1] * f + xx * (B[j + 1] * g + B[k + 1] * f) + yy * (N[j + 1] * g + N[k + 1] * f) + e * (T[j + 1] * g + T[k + 1] * f),
      P[j + 2] * g + P[k + 2] * f + xx * (B[j + 2] * g + B[k + 2] * f) + yy * (N[j + 2] * g + N[k + 2] * f) + e * (T[j + 2] * g + T[k + 2] * f));
  }

  // basis X = B, Y = N, Z = -T (a -Z-front asset faces forward); opts.facing 'back': X = -B, Z = T (it faces
  // the approaching player). opts.yaw, pitch and roll in radians (local, order YXZ); opts.scale a number or a
  // Vector3 (or {x, y, z}).
  function matrixAt(s, x, y, outM4, opts) {
    scratch();
    const m = outM4 || new THREE.Matrix4();
    const o = opts || {};
    frameInto(s, fr);
    pos.copy(fr.p).addScaledVector(fr.b, Number(x) || 0).addScaledVector(fr.n, Number(y) || 0);
    if (o.facing === 'back') basis.makeBasis(vx.copy(fr.b).negate(), fr.n, vz.copy(fr.t));
    else basis.makeBasis(fr.b, fr.n, vz.copy(fr.t).negate());
    if (o.yaw || o.pitch || o.roll) {
      euler.set(o.pitch || 0, o.yaw || 0, o.roll || 0, 'YXZ');
      rot.makeRotationFromEuler(euler);
      m.multiplyMatrices(basis, rot);
    } else m.copy(basis);
    if (o.scale !== undefined && o.scale !== null) {
      if (typeof o.scale === 'number') sc.set(o.scale, o.scale, o.scale);
      else sc.set(Number(o.scale.x) || 0, Number(o.scale.y) || 0, Number(o.scale.z) || 0);
      m.scale(sc);
    }
    m.setPosition(pos);
    return m;
  }

  function headingAt(s) {
    if (!M) return 0;
    let ss = Number(s);
    if (!(ss > 0)) ss = 0; else if (ss > M - 1) ss = M - 1;
    let i = Math.floor(ss);
    if (i >= M - 1) i = M - 2;
    const f = ss - i;
    return H[i] * (1 - f) + H[i + 1] * f;
  }

  // altitude of the road surface above its start (metres), for the ground plane and the overview shots
  function altitudeAt(s) {
    if (!M) return 0;
    let ss = Number(s);
    if (!(ss > 0)) ss = 0; else if (ss > M - 1) ss = M - 1;
    let i = Math.floor(ss);
    if (i >= M - 1) i = M - 2;
    const f = ss - i;
    return ALT[i] * (1 - f) + ALT[i + 1] * f;
  }

  // the horizontal unit vector of a heading (0 = east = -Z, + = right), into out
  function dirOf(heading, out) {
    const o = out || new THREE.Vector3();
    return o.set(Math.sin(heading), 0, -Math.cos(heading));
  }

  // positions every `step` metres from 0 to the end of the road (inclusive), for the title line
  function overview(step) {
    const st = step > 0 ? step : 10;
    const len = api.length;
    const n = Math.floor(len / st) + 1 + (len % st > 1e-6 ? 1 : 0);
    const a = new Float32Array(n * 3);
    scratch();
    for (let i = 0; i < n; i++) {
      frameInto(Math.min(len, i * st), fr);
      a[3 * i] = fr.p.x; a[3 * i + 1] = fr.p.y; a[3 * i + 2] = fr.p.z;
    }
    return a;
  }

  const api = PF.path = {
    length: 0,
    samples: 0,
    built: false,
    ops: 0,                                  // path ops applied by the last build
    origin: ORIGIN,                          // P(0)
    P: null, T: null, N: null, B: null, heading: null,   // Float32Arrays (3 floats per metre; heading 1)
    meanHeading: 0,                          // radians, the mean of the heading over the road (east = 0)
    bounds: { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 }, center: { x: 0, y: 0, z: 0 }, radius: 0 },
    build, frameAt, toWorld, matrixAt, headingAt, altitudeAt, dirOf, overview,
    // nominal run seconds at s and back (Table A's clock; PF.layout keeps the knots)
    tAt(s) { return PF.layout && PF.layout.tAt ? PF.layout.tAt(s) : (Number(s) || 0) / PF.cfg.speed.base; },
    sAtT(t) { return PF.layout && PF.layout.sAtT ? PF.layout.sAtT(t) : (Number(t) || 0) * PF.cfg.speed.base; },
  };

  PF.register('module', 'path', { order: 1, init() {}, runStart() {}, reset() {}, dispose() {} });
}());
