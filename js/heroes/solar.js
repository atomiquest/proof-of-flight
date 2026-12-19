/* Proof of Flight · js/heroes/solar.js · owner HEROES-A · the gravity sling (GAME_DESIGN 9.1) · public API: none */
(function () {
  'use strict';

  // The set piece in slot seconds (ds) and path-space metres, exactly as GAME_DESIGN 9.1 gives it.
  // Gameplay (the ring, the star, earth's motes, jupiter, the bugs, the well) lives in path space; the orbits
  // are scenery drawn in world space around the sun and fitted through the points where the player meets them.
  const SUN = { ds: 2.1, x: -26, y: 6, r: 11, halo: 16 };
  const EARTH = { ds: 5.0, x: -11, y: 6, r: 2.5 };
  const LUNA = { r: 0.7, orbit: 3, period: 0.5 };
  const JUPITER = { ds: 7.5, y: 6, r: 4, speed: 14 };          // x = 14 (tau - 7.5): x -14 to +14 over tau 6.5 to 8.5
  const WELL = { ds0: 0.6, ds1: 3.6, x: -26, y: 6, k: 26000, cap: 30 };
  const SLING = { at: 3.0, mul: 1.4, decay: 2.5, kickDeg: 10, kickSec: 0.6 };
  const JUDGE_AT = 9.0;
  const TICKER = '1 day per step';                              // GAME_DESIGN 9.1 labels
  const BODY = { sun: 'sun', earth: 'earth', luna: 'luna', jupiter: 'jupiter' };
  const DUST = 150;                                             // cosmetic swirl into the sun during the well

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const bend = (m) => PF.render.bend(m);

  // ---- layout (pure) ------------------------------------------------------------------------------------------
  function layout(L) {
    const r = L.repo;
    const sJ = L.sAt(JUPITER.ds);
    const motes = [];
    for (let k = 0; k < r.motes; k++) {                         // trailing earth on an arc, +4.0 to +6.0 s
      const f = r.motes > 1 ? k / (r.motes - 1) : 0.5;
      const bow = Math.sin(Math.PI * f);
      motes.push({ ds: 4.0 + 2.0 * f, x: -4 - 3.5 * bow, y: 5 + 2 * bow });
    }
    const bugs = [];
    for (let k = 0; k < r.bugs; k++) {                          // drifting in from the left edge, +8.5 to +10.0 s
      const f = r.bugs > 1 ? k / (r.bugs - 1) : 0.5;
      bugs.push({ ds: 8.5 + 1.5 * f, x: L.rng.range(-7, -4), y: L.rng.range(4, 8) });
    }
    const labels = [
      // the planet names are read from 40 to 120 m out: larger than the 1.6 m default so they hold at 1280 x 720
      { ds: EARTH.ds, x: EARTH.x, y: EARTH.y + EARTH.r + 2.3, text: BODY.earth, source: 'fact', size: 3.2 },
      { ds: EARTH.ds + 0.12, x: EARTH.x, y: EARTH.y - EARTH.r - 1.9, text: BODY.luna, source: 'fact', size: 2.6 },
      { ds: SUN.ds, x: SUN.x, y: SUN.y + SUN.r + 3, text: BODY.sun, source: 'fact', size: 3.2 },
      { ds: JUPITER.ds, x: 0, y: JUPITER.y + JUPITER.r + 3.0, text: BODY.jupiter, source: 'fact', size: 4.4 },
      { ds: 11.0, x: 0, y: 9.5, text: TICKER, source: 'fact' },
    ];
    if (r.quote) labels.unshift({ ds: 0.5, x: -14, y: 10, text: r.quote, source: 'quote' });
    return {
      rings: [{ ds: 2.2, x: -5.5, y: 6 }],                      // the language ring (Splash 2) at the apex, sun side
      stars: [{ ds: 2.6, x: -7, y: 8, strand: 0 }],             // just past the apex, inside the pull
      motes,
      bugs,
      wells: [{ ds0: WELL.ds0, ds1: WELL.ds1, x: WELL.x, y: WELL.y, k: WELL.k, cap: WELL.cap }],
      hazards: [{
        ds: JUPITER.ds, shape: 'sphere', x: 0, y: JUPITER.y, r: JUPITER.r, cause: 'planet', body: 'jupiter',
        moving: (tau, out) => { out.s = sJ; out.x = JUPITER.speed * (tau - JUPITER.ds); out.y = JUPITER.y; },
      }],
      labels,
    };
  }

  // ---- build (once, at boot) ----------------------------------------------------------------------------------
  // one colour per quad (both triangles of a quad share their top and bottom rows), flat and painterly
  function bandedSphere(radius, wSeg, hSeg, colourAt) {
    const g = new THREE.SphereGeometry(radius, wSeg, hSeg).toNonIndexed();
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 3) {
      let y0 = 1, y1 = -1, lx = 0, lz = 0;
      for (let k = 0; k < 3; k++) {
        const y = pos.getY(i + k) / radius;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        lx += pos.getX(i + k); lz += pos.getZ(i + k);
      }
      PF.colorInto(colourAt((y0 + y1) / 2, Math.atan2(lz, lx)), c);
      for (let k = 0; k < 3; k++) { col[3 * (i + k)] = c.r; col[3 * (i + k) + 1] = c.g; col[3 * (i + k) + 2] = c.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  function earthColour(y, lon) {
    if (Math.abs(y) > 0.82) return '#f1f5ef';                  // ice caps
    const land = Math.sin(lon * 3 + y * 4) + 0.6 * Math.sin(lon * 7 - y * 9);
    return land > 0.55 ? '#6f9a4f' : land > 0.35 ? '#b9a26a' : '#2f6fa8';
  }
  const JUP = ['#efe0c4', '#d9a05b', '#f3dfc0', '#b8784a', '#e8c9a0', '#c98d62', '#f6e7cf', '#a8672f'];
  function jupiterColour(y, lon) {
    const b = Math.floor((y + 1) * 5.5);
    if (y < -0.2 && y > -0.45 && lon > 0.3 && lon < 0.95) return '#c25b3a';   // the great red spot
    return JUP[((b % JUP.length) + JUP.length) % JUP.length];
  }

  function circle(points, centre, e1, e2, radius, n) {          // a closed polyline as line segments
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      for (const a of [a0, a1]) {
        points.push(centre.x + radius * (Math.cos(a) * e1.x + Math.sin(a) * e2.x),
          centre.y + radius * (Math.cos(a) * e1.y + Math.sin(a) * e2.y),
          centre.z + radius * (Math.cos(a) * e1.z + Math.sin(a) * e2.z));
      }
    }
  }

  function build(ctx) {
    const B = ctx.built;
    const P = ctx.path;
    const root = ctx.root;
    const V = () => new THREE.Vector3();
    B.fxRng = PF.rng(PF.seedFor(ctx.repo.name, 3));
    B.sunPos = P.toWorld(ctx.sAt(SUN.ds), SUN.x, SUN.y, V());
    B.earthPos = P.toWorld(ctx.sAt(EARTH.ds), EARTH.x, EARTH.y, V());
    B.jupPos = P.toWorld(ctx.sAt(JUPITER.ds), 0, JUPITER.y, V());
    B.sJ = ctx.sAt(JUPITER.ds);

    // the orbit plane through the sun, earth's swing-by point and jupiter's crossing point
    const S = B.sunPos;
    const a = V().subVectors(B.earthPos, S), b = V().subVectors(B.jupPos, S);
    const n = V().crossVectors(a, b);
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
    n.normalize();
    if (n.y < 0) n.negate();
    B.n = n;
    B.e1 = a.clone().addScaledVector(n, -a.dot(n)).normalize();
    B.e2 = V().crossVectors(n, B.e1).normalize();
    B.rEarth = a.length();
    // earth moves toward the oncoming player at its swing-by point (prograde or retrograde as needed)
    const fr = P.frameAt(ctx.sAt(EARTH.ds), { p: V(), t: V(), n: V(), b: V() });
    B.wEarth = B.e2.dot(fr.t) > 0 ? -0.32 : 0.32;
    // jupiter's orbit: the circle through its crossing point, tangent to its path-space motion (+B there)
    const fj = P.frameAt(B.sJ, { p: V(), t: V(), n: V(), b: V() });
    const bj = fj.b.clone().addScaledVector(n, -fj.b.dot(n)).normalize();
    const u = V().crossVectors(n, bj).normalize();
    if (u.dot(V().subVectors(S, B.jupPos)) < 0) u.negate();
    B.rJup = Math.max(30, S.distanceTo(B.jupPos));
    B.cJup = B.jupPos.clone().addScaledVector(u, B.rJup);
    B.uJ = u; B.bJ = bj;

    // sun, corona shells (a bloom look without post) and the swirl
    const sunMat = bend(new THREE.MeshBasicMaterial({ color: PF.color('#ffcf6a') }));
    const sun = B.sun = new THREE.Mesh(new THREE.IcosahedronGeometry(SUN.r, 3), sunMat);
    sun.position.copy(S);
    root.add(sun);
    const shell = (r, hex, op) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), bend(new THREE.MeshBasicMaterial({
        color: PF.color(hex), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
      })));
      m.position.copy(S);
      m.renderOrder = 2;
      root.add(m);
      return m;
    };
    B.corona = [shell(SUN.r * 1.18, '#ffc46b', 0.34), shell(SUN.halo, '#ff9a3c', 0.13)];

    const dustPos = new Float32Array(DUST * 3);
    const dustCol = new Float32Array(DUST * 3);
    B.dust = [];
    for (let i = 0; i < DUST; i++) B.dust.push({ r: B.fxRng.range(SUN.r + 1.5, 22), a: B.fxRng.range(0, Math.PI * 2), h: B.fxRng.range(-1.2, 1.2), w: B.fxRng.range(0.8, 1.2) });
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dg.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
    dg.boundingSphere = new THREE.Sphere(S.clone(), 30);
    B.dustPts = new THREE.Points(dg, bend(new THREE.PointsMaterial({
      size: 0.32, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })));
    B.dustPts.frustumCulled = false;
    root.add(B.dustPts);

    // earth (with luna on its own small orbit) and jupiter: banded, flat-shaded spheres
    const lam = (opts) => bend(new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, opts || {})));   // non-indexed geometry: flat normals already
    B.earthGroup = new THREE.Group();
    const earth = B.earth = new THREE.Mesh(bandedSphere(EARTH.r, 20, 14, earthColour), lam());
    B.earthGroup.add(earth);
    const luna = B.luna = new THREE.Mesh(new THREE.IcosahedronGeometry(LUNA.r, 1), lam({ vertexColors: false, color: PF.color('#c9c6bd') }));
    B.earthGroup.add(luna);
    const lunaRing = [];
    circle(lunaRing, new THREE.Vector3(), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), LUNA.orbit, 48);
    const lineMat = bend(new THREE.LineBasicMaterial({ color: PF.color('#fff3d6'), transparent: true, opacity: 0.5, depthWrite: false }));
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lunaRing, 3));
    B.earthGroup.add(new THREE.LineSegments(lg, lineMat));
    // the small group's own frame lies in the orbit plane (local Y = the plane normal)
    B.earthGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    root.add(B.earthGroup);

    B.jupiter = new THREE.Mesh(bandedSphere(JUPITER.r, 28, 18, jupiterColour), lam());
    B.jupiter.rotation.z = 0.05;
    root.add(B.jupiter);

    const orbits = [];
    circle(orbits, S, B.e1, B.e2, B.rEarth, 160);
    circle(orbits, B.cJup, B.uJ.clone().negate(), B.bJ, B.rJup, 200);
    const og = new THREE.BufferGeometry();
    og.setAttribute('position', new THREE.Float32BufferAttribute(orbits, 3));
    B.orbits = new THREE.LineSegments(og, bend(new THREE.LineBasicMaterial({ color: PF.color('#fff3d6'), transparent: true, opacity: 0.42, depthWrite: false })));
    root.add(B.orbits);

    B.tmp = { v: new THREE.Vector3(), w: new THREE.Vector3() };
    place(ctx, -1);
  }

  // positions of earth and jupiter at progress time tau (jupiter is the hazard: exact in path space near the road)
  function place(ctx, tau) {
    const B = ctx.built;
    const th = B.wEarth * (tau - EARTH.ds);
    const S = B.sunPos;
    B.earthGroup.position.set(
      S.x + B.rEarth * (Math.cos(th) * B.e1.x + Math.sin(th) * B.e2.x),
      S.y + B.rEarth * (Math.cos(th) * B.e1.y + Math.sin(th) * B.e2.y),
      S.z + B.rEarth * (Math.cos(th) * B.e1.z + Math.sin(th) * B.e2.z));
    const x = JUPITER.speed * (tau - JUPITER.ds);
    const line = ctx.path.toWorld(B.sJ, x, JUPITER.y, B.tmp.v);
    const w = smooth(10, 24, Math.abs(x));
    if (w > 0) {
      const ph = x / B.rJup;
      const c = B.tmp.w.copy(B.cJup).addScaledVector(B.uJ, -B.rJup * Math.cos(ph)).addScaledVector(B.bJ, B.rJup * Math.sin(ph));
      line.lerp(c, w);
    }
    B.jupiter.position.copy(line);
  }

  // ---- runtime ------------------------------------------------------------------------------------------------
  function state(ctx) {
    const L = ctx.local;
    if (!L.ready) Object.assign(L, { ready: true, tau: ctx.time.tau, tauPrev: ctx.time.tau, flung: false, judged: false, days: 0, shown: '' });
    return L;
  }

  function readout(ctx, st, text) {
    if (st.shown === text) return;
    st.shown = text;
    ctx.ui.hud.readout(ctx.repo.name, text);
  }

  function enter(ctx) {
    state(ctx);
    const B = ctx.built;
    if (!B.halo) B.halo = ctx.fx.halo(true, B.sunPos, SUN.halo * 2, '#fff3d6');
  }

  function update(ctx, dt) {
    const st = state(ctx);
    const tau = ctx.time.tau;
    st.tauPrev = st.tau;
    st.tau = tau;
    if (tau >= 0) {                                             // the simulation's own clock: one day per step
      st.days++;
      if (st.days % 30 === 1) readout(ctx, st, TICKER + ' \u00b7 day ' + PF.util.fmtInt(st.days));
    }
    if (!st.flung && tau >= SLING.at) {
      st.flung = true;
      ctx.player.impulse(SLING.mul, SLING.decay);
      ctx.camera.kick(SLING.kickDeg, SLING.kickSec);           // a no-op with reduce motion
      ctx.audio.play('jump', { gain: -4, rate: 1.0 });
    }
    if (!st.judged && tau >= JUDGE_AT) {
      st.judged = true;
      const ring = ctx.placed.rings[0], jup = ctx.placed.hazards[0];
      const ok = !!(ring && ring.threaded) && !!jup && !(jup.hits > 0);
      ctx.hero.result(ok, ok ? 'slingshot' : null);
    }
  }

  function frame(ctx, dt, alpha) {
    const B = ctx.built;
    const st = ctx.local.ready ? ctx.local : null;
    const tau = st ? st.tauPrev + (st.tau - st.tauPrev) * (alpha || 0) : ctx.time.tau;
    const t = ctx.time.segT || 0;
    B.sun.rotation.y += 0.05 * dt;
    B.earth.rotation.y += 1.6 * dt;
    B.jupiter.rotation.y += 0.9 * dt;
    const la = (t / LUNA.period) * Math.PI * 2;
    B.luna.position.set(LUNA.orbit * Math.cos(la), 0, LUNA.orbit * Math.sin(la));
    place(ctx, tau);
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
    B.corona[0].material.opacity = 0.3 + 0.08 * pulse;
    B.corona[1].material.opacity = 0.11 + 0.05 * pulse;
    // the swirl: dust spirals in, faster near the sun, brightest inside the well's span
    const glow = 0.35 + 0.65 * smooth(-0.5, 0.6, tau) * (1 - smooth(3.6, 5.0, tau));
    const pos = B.dustPts.geometry.attributes.position.array;
    const col = B.dustPts.geometry.attributes.color.array;
    const S = B.sunPos, e1 = B.e1, e2 = B.e2, n = B.n;
    for (let i = 0; i < DUST; i++) {
      const d = B.dust[i];
      d.a += dt * d.w * 9 / Math.pow(d.r / SUN.r, 1.5);
      d.r -= dt * (0.8 + 14 / d.r);
      if (d.r < SUN.r + 0.5) { d.r = B.fxRng.range(18, 22); d.a = B.fxRng.range(0, Math.PI * 2); }
      const ca = Math.cos(d.a) * d.r, sa = Math.sin(d.a) * d.r;
      pos[3 * i] = S.x + ca * e1.x + sa * e2.x + d.h * n.x;
      pos[3 * i + 1] = S.y + ca * e1.y + sa * e2.y + d.h * n.y;
      pos[3 * i + 2] = S.z + ca * e1.z + sa * e2.z + d.h * n.z;
      const k = glow * clamp(1.5 - d.r / 20, 0.2, 1);
      col[3 * i] = k; col[3 * i + 1] = 0.82 * k; col[3 * i + 2] = 0.55 * k;
    }
    B.dustPts.geometry.attributes.position.needsUpdate = true;
    B.dustPts.geometry.attributes.color.needsUpdate = true;
  }

  function release(ctx) {
    const B = ctx.built;
    if (B.halo) { B.halo.remove(); B.halo = null; }
    ctx.ui.hud.readout(ctx.repo.name, null);
  }

  function exit(ctx) { release(ctx); }
  function reset(ctx) { release(ctx); place(ctx, -1); }

  // ---- self-test (counts are checked by PF.debug.selfTest; these are the set piece's own rules) ---------------
  function selfTest(L) {
    const out = [];
    const r = L.repo;
    const pl = layout(L);
    const add = (code, msg) => out.push({ code: 'solar:' + code, msg });
    if (pl.rings.length !== r.rings.count) add('rings', pl.rings.length + ' rings, data ' + r.rings.count);
    if (pl.stars.length !== r.stars) add('stars', pl.stars.length + ' stars, data ' + r.stars);
    if (pl.motes.length !== r.motes) add('motes', pl.motes.length + ' motes, data ' + r.motes);
    if (pl.bugs.length !== r.bugs) add('bugs', pl.bugs.length + ' bugs, data ' + r.bugs);
    const ring = pl.rings[0];
    if (!ring || !(ring.ds > WELL.ds0 && ring.ds < WELL.ds1 && ring.x < 0)) add('ring', 'the ring must sit at the apex inside the well, on the sun side');
    const o = { s: 0, x: 0, y: 0 };
    pl.hazards[0].moving(JUPITER.ds, o);
    if (Math.abs(o.x) > 1e-9 || Math.abs(o.s - L.sAt(JUPITER.ds)) > 1e-6) add('jupiter', 'jupiter is not at x 0 when the player reaches it');
    pl.hazards[0].moving(JUPITER.ds - 1, o);
    if (Math.abs(o.x + 14) > 1e-9) add('jupiter', 'jupiter does not come in from x -14 one second earlier');
    for (const m of pl.motes) if (m.ds < 4.0 - 1e-9 || m.ds > 6.0 + 1e-9 || m.x < -7.5 - 1e-9 || m.x > -4 + 1e-9 || m.y < 5 - 1e-9 || m.y > 7 + 1e-9) add('motes', 'a mote leaves the arc box +4..+6 s, x -7.5..-4, y 5..7');
    for (const g of pl.bugs) if (g.ds < 8.5 - 1e-9 || g.ds > 10 + 1e-9 || g.x < -7 || g.x > -4 || g.y < 4 || g.y > 8) add('bugs', 'a bug leaves its box +8.5..+10 s, x -7..-4, y 4..8');
    const turns = DEF.path.reduce((acc, op) => acc + (op.turn || 0), 0);
    if (Math.abs(turns) > 1e-9) add('path', 'turns sum to ' + turns);
    return out;
  }

  const DEF = {
    repo: 'solar', seconds: 15, prebuild: true,
    path: [{ at: 0.3, len: 0.8, climb: -6 }, { at: 0.6, len: 3.0, turn: -150 },
      { at: 4.0, len: 5.0, turn: 150 }, { at: 9.5, len: 1.0, climb: 6 }],
    layout, build, enter, update, frame, exit, reset, selfTest,
  };
  PF.register('hero', 'solar', DEF);
}());
