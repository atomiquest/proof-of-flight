/* Proof of Flight · js/heroes/loom1.js · owner HEROES-A · the clock wakes: the road re-weaves into a hash chain (GAME_DESIGN 9.4) · public API: none */
(function () {
  'use strict';

  // GAME_DESIGN 9.4. The Era III gate ends the plank road; twelve giant spools stand along the slot with copper
  // warp threads rising to a point far ahead. At +1.0 s the clock wakes: the genesis tile shows the seed twice
  // and a wave re-weaves the road into hash tiles (road.js) at 400 m/s (200 with reduce motion). Six checkpoint
  // hoops; the "-s Spool" lane (x < -3) flickers from +6.5 s, dissolves at +8.0 s, and is a sorry until +9.0 s.
  const WAKE = 1.0;
  const WAVE_SPEED = 400, WAVE_SEC = 2.5;               // m/s and its run to the horizon (halved with reduce motion)
  const SPOOL_DS = [0, 2.4, 4.8, 7.2, 9.6, 12.0];       // six on each side, +0 to +12 s
  const SPOOL = { x: 15, y: -7, scale: 1.7, socket: [2.6154, 9.55, -1.51] };   // socket_thread in model space
  const LANE = { x0: -8, x1: -3, flicker: 6.5, gone: 8.0, until: 9.0 };
  const HOOPS = [                                       // ds, x, y: a weave through both lanes, R 1.8
    { ds: 3, x: -5.5, y: 6 }, { ds: 5, x: 0, y: 8 }, { ds: 7, x: -5, y: 4 },
    { ds: 9, x: 4, y: 6 }, { ds: 11, x: -2, y: 3.5 }, { ds: 13, x: 2, y: 7.5 },
  ];
  const HOOP_R = 1.8;
  const hoopLabel = (k) => (k + 1) + '\u00b72^20 hashes';          // "1·2^20 hashes" to "6·2^20 hashes"
  const RINGS = [{ ds: 14.0, y: 6 }, { ds: 14.75, y: 3 }, { ds: 15.5, y: 9 }];   // copper fork rings on side L
  const TEXT = { spool: '-s Spool', loom: '-l Loom', removed: 'Spool mode removed 2018-02-25' };
  const JUDGE_AT = 13.25;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const bend = (m) => PF.render.bend(m);

  // ---- layout ------------------------------------------------------------------------------------------------
  function layout(L) {
    const r = L.repo;
    const hc = PF.data && PF.data.hashchain;
    const rings = HOOPS.map((h, k) => ({ ds: h.ds, x: h.x, y: h.y, r: HOOP_R, kind: 'checkpoint', commits: false, label: hoopLabel(k) }));
    const side = L.vineX !== null ? L.vineX : -6.5;
    for (let k = 0; k < r.rings.count; k++) {
      const g = RINGS[Math.min(k, RINGS.length - 1)];
      rings.push({ ds: g.ds + (k >= RINGS.length ? 0.4 * (k - RINGS.length + 1) : 0), x: side, y: g.y });
    }
    // three motes lead into each hoop from the one before (18 = 6 x 3)
    const motes = [];
    const per = Math.floor(r.motes / HOOPS.length), extra = r.motes - per * HOOPS.length;
    HOOPS.forEach((h, k) => {
      const prev = k ? HOOPS[k - 1] : { ds: WAKE, x: 0, y: 2 };
      const n = per + (k < extra ? 1 : 0);
      for (let j = 0; j < n; j++) {
        const f = 0.62 + 0.3 * (j + 1) / (n + 1);
        motes.push({ ds: prev.ds + (h.ds - prev.ds) * f, x: prev.x + (h.x - prev.x) * f, y: prev.y + (h.y - prev.y) * f });
      }
    });
    // stars: on the genesis tile, at hoop 3 and at hoop 6
    const spots = [{ ds: WAKE, x: 0, y: 2 }, HOOPS[2], HOOPS[5]];
    const stars = [];
    for (let k = 0; k < r.stars; k++) { const p = spots[Math.min(k, spots.length - 1)]; stars.push({ ds: p.ds + (k >= spots.length ? 0.3 * (k - spots.length + 1) : 0), x: p.x, y: p.y, strand: 0 }); }
    // bugs in the Loom lane between the hoops; every 4th a chaser (era III)
    const bugDs = [3.8, 4.4, 5.8, 6.4, 9.8, 10.4, 11.8, 12.4];
    const bugs = [];
    for (let k = 0; k < r.bugs; k++) {
      const chaser = k % 4 === 3;
      bugs.push({ ds: bugDs[k % bugDs.length] + 0.1 * Math.floor(k / bugDs.length), x: L.rng.range(-1.5, 6.5), y: L.rng.range(3, 9),
        kind: chaser ? 'chaser' : 'normal', motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: 2, vs: chaser ? -10 : 0 } });
    }
    // the Spool lane is a sorry from +8.0 to +9.0 s for a centre point at x < -3 (the box is inset by the hitbox)
    const v = L.slot.v, hr = L.cfg.hit.r;
    const hazards = [{
      ds: (LANE.gone + LANE.until) / 2, shape: 'box', cause: 'spool',
      x: (-10 + (LANE.x1 - hr)) / 2, y: 6, hx: ((LANE.x1 - hr) + 10) / 2, hy: 6.5, hs: Math.max(0.5, (LANE.until - LANE.gone) * v / 2 - hr),
    }];
    const labels = [
      { ds: 1.6, x: -5.5, y: 1.7, text: TEXT.spool, source: 'fact' },
      { ds: 1.6, x: 2.5, y: 1.7, text: TEXT.loom, source: 'fact' },
    ];
    if (r.quote) labels.push({ ds: 0.2, x: 0, y: 11.6, text: r.quote, source: 'quote' });
    if (hc && hc.label) labels.push({ ds: 2.4, x: 0, y: 10.4, text: hc.label, source: 'fact' });
    return { rings, stars, motes, bugs, hazards, labels };
  }

  // ---- geometry helpers --------------------------------------------------------------------------------------
  // a ribbon that follows the path: cross-section (xa, ya) -> (xb, yb) swept from s0 to s1; colours lerp a -> b
  function ribbon(P, s0, s1, step, xa, ya, xb, yb, ca, cb) {
    const n = Math.max(1, Math.ceil((s1 - s0) / step));
    const pos = [], col = [], idx = [];
    const v = new THREE.Vector3();
    for (let i = 0; i <= n; i++) {
      const s = s0 + (s1 - s0) * i / n;
      P.toWorld(s, xa, ya, v); pos.push(v.x, v.y, v.z); col.push(ca.r, ca.g, ca.b);
      P.toWorld(s, xb, yb, v); pos.push(v.x, v.y, v.z); col.push(cb.r, cb.g, cb.b);
      if (i < n) { const a = 2 * i; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  function merge(geos) {
    let nv = 0, ni = 0;
    for (const g of geos) { nv += g.attributes.position.count; ni += g.index.count; }
    const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let ov = 0, oi = 0;
    for (const g of geos) {
      pos.set(g.attributes.position.array, ov * 3);
      col.set(g.attributes.color.array, ov * 3);
      const src = g.index.array;
      for (let i = 0; i < src.length; i++) idx[oi + i] = src[i] + ov;
      ov += g.attributes.position.count; oi += src.length;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    out.computeVertexNormals();
    return out;
  }

  // ---- build ---------------------------------------------------------------------------------------------------
  function build(ctx) {
    const B = ctx.built;
    const P = ctx.path;
    const root = ctx.root;
    const v = ctx.slot.v;
    B.sWake = ctx.sAt(WAKE);
    B.fxRng = PF.rng(PF.seedFor(ctx.repo.name, 3));
    const m4 = new THREE.Matrix4();

    // the loom frame: a walnut beam under each row of spools
    const walnutTop = PF.color('#8a6446'), walnutLow = PF.color('#3e2a1e');
    const beams = [];
    for (const side of [-1, 1]) {
      const xi = side * (SPOOL.x - 5), xo = side * (SPOOL.x + 5), y = SPOOL.y, d = 1.6;
      const s0 = ctx.sAt(-0.35), s1 = ctx.sAt(12.35);
      beams.push(ribbon(P, s0, s1, 3, xi, y, xo, y, walnutTop, walnutTop));
      beams.push(ribbon(P, s0, s1, 3, xi, y - d, xi, y, walnutLow, walnutTop));
      beams.push(ribbon(P, s0, s1, 3, xo, y, xo, y - d, walnutTop, walnutLow));
    }
    B.beams = new THREE.Mesh(merge(beams), bend(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    root.add(B.beams);

    // twelve spools (instanced; the rotor spins), and their warp threads to one point far ahead
    B.spools = PF.assets.instanced('loom_spool', 12);
    root.add(B.spools.group);
    B.spoolM = [];
    const sock = new THREE.Vector3();
    const tips = [];
    let i = 0;
    for (const side of [-1, 1]) {
      for (const ds of SPOOL_DS) {
        const m = new THREE.Matrix4();
        P.matrixAt(ctx.sAt(ds), side * SPOOL.x, SPOOL.y, m, { facing: 'back', yaw: side * 0.5 + 0.1 * ds, scale: SPOOL.scale });
        B.spools.setAt(i, m);
        B.spoolM.push(m);
        sock.set(SPOOL.socket[0], SPOOL.socket[1], SPOOL.socket[2]).applyMatrix4(m);
        tips.push(sock.clone());
        i++;
      }
    }
    B.spools.count = i;
    B.spools.commit();
    B.rotorM = new THREE.Matrix4();
    const far = P.toWorld(Math.min(P.length, ctx.sAt(16) + 650), 0, 150, new THREE.Vector3());
    const tpos = [], tcol = [], tidx = [];
    const copper = PF.color('#c98d62'), hot = PF.color('#ffd9b0');
    const a = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), w = new THREE.Vector3();
    const SEG = 28;
    for (const t0 of tips) {
      side.subVectors(far, t0).cross(up).normalize().multiplyScalar(0.05);
      for (let k = 0; k <= SEG; k++) {
        const f = k / SEG;
        a.lerpVectors(t0, far, f);
        w.copy(side).multiplyScalar(1 + 5 * f);
        const base = tpos.length / 3;
        tpos.push(a.x - w.x, a.y - w.y, a.z - w.z, a.x + w.x, a.y + w.y, a.z + w.z, a.x, a.y + 0.09 * (1 + 5 * f), a.z);
        const c = f < 0.04 ? hot : copper;
        for (let q = 0; q < 3; q++) tcol.push(c.r, c.g, c.b);
        if (k < SEG) for (const [p, q] of [[0, 1], [1, 2], [2, 0]]) tidx.push(base + p, base + q, base + 3 + p, base + q, base + 3 + q, base + 3 + p);
      }
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3));
    tg.setAttribute('color', new THREE.Float32BufferAttribute(tcol, 3));
    tg.setIndex(tidx);
    B.threadMat = bend(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
    B.threads = new THREE.Mesh(tg, B.threadMat);
    B.threads.frustumCulled = false;
    root.add(B.threads);

    // the "-s Spool" lane: a teal-copper strip over x -8..-3 to +9 s, with a dashed edge at x -3
    const laneA = PF.color('#2f8f88'), laneB = PF.color('#5fd0c0');
    B.laneMat = bend(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
    B.lane = new THREE.Mesh(ribbon(P, ctx.sAt(-0.2), ctx.sAt(LANE.until), 2, LANE.x0, 0.06, LANE.x1, 0.06, laneA, laneB), B.laneMat);
    root.add(B.lane);
    const dashN = Math.floor((LANE.until + 0.2) * v / 4);
    B.dashMat = bend(new THREE.MeshBasicMaterial({ color: PF.color('#bff3ea'), transparent: true, opacity: 0.95 }));
    B.dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), B.dashMat, dashN);
    for (let k = 0; k < dashN; k++) {
      P.matrixAt(ctx.sAt(-0.2) + 4 * k + 1, LANE.x1, 0.1, m4, { scale: { x: 0.22, y: 0.12, z: 2.0 } });
      B.dashes.setMatrixAt(k, m4);
    }
    B.dashes.instanceMatrix.needsUpdate = true;
    B.dashes.frustumCulled = false;
    root.add(B.dashes);

    // the genesis tile: a copper hexagon on the road showing the seed written twice
    const hc = PF.data && PF.data.hashchain;
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 512;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, 512, 512);
    g.fillStyle = '#2a1d17';
    g.beginPath();
    for (let k = 0; k < 6; k++) { const an = Math.PI / 6 + k * Math.PI / 3; g.lineTo(256 + 250 * Math.cos(an), 256 + 250 * Math.sin(an)); }
    g.closePath(); g.fill();
    g.strokeStyle = '#e7a774'; g.lineWidth = 10; g.stroke();
    g.fillStyle = '#ffd9b0'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 34px "JetBrains Mono", monospace';
    g.fillText('genesis', 256, 150);
    const seed = hc && hc.seed ? String(hc.seed) : '';
    g.font = '700 22px "JetBrains Mono", monospace';
    g.fillStyle = '#e7a774';
    if (seed) { g.fillText(seed, 256, 240); g.fillText(seed, 256, 280); }
    g.font = '700 26px "JetBrains Mono", monospace';
    g.fillStyle = '#fff3cf';
    if (hc && hc.hex && hc.hex[0]) g.fillText(String(hc.hex[0]), 256, 360);
    B.genTex = new THREE.CanvasTexture(cv);
    B.genTex.encoding = THREE.sRGBEncoding;
    B.genMat = bend(new THREE.MeshBasicMaterial({ map: B.genTex, transparent: true, depthWrite: false, toneMapped: false }));
    B.genesis = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), B.genMat);
    B.genesis.matrixAutoUpdate = false;
    P.matrixAt(B.sWake, 0, 0.12, B.genesis.matrix, { pitch: -Math.PI / 2 });
    root.add(B.genesis);

    // the wake wave: a copper band racing along the road from the genesis tile
    B.waveMat = bend(new THREE.MeshBasicMaterial({ color: PF.color('#ffb27a'), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    B.wave = new THREE.Mesh(new THREE.PlaneGeometry(18, 7), B.waveMat);
    B.wave.matrixAutoUpdate = false;
    B.wave.visible = false;
    root.add(B.wave);
    B.tmpM = new THREE.Matrix4();
  }

  // ---- runtime ---------------------------------------------------------------------------------------------------
  function state(ctx) {
    const L = ctx.local;
    if (!L.ready) Object.assign(L, { ready: true, woke: false, wakeT: -1, ticks: 0, nextTick: 0, dissolved: false, judged: false, hoops: 0, shown: '', removedLabel: false });
    return L;
  }

  function update(ctx, dt) {
    const st = state(ctx);
    const B = ctx.built;
    const tau = ctx.time.tau;
    if (!st.woke && tau >= WAKE) {
      st.woke = true;
      st.wakeT = ctx.time.segT;
      const speed = ctx.reduceMotion() ? WAVE_SPEED / 2 : WAVE_SPEED;
      if (PF.road && typeof PF.road.reweave === 'function') PF.road.reweave(B.sWake, speed);
      ctx.audio.play('era', { gain: -10, rate: 0.75 });
    }
    // the re-weave rows: swap.mp3 at most 20/s, rising 1.0 to 1.5 across the wave
    if (st.woke) {
      const dur = ctx.reduceMotion() ? 2 * WAVE_SEC : WAVE_SEC;
      const a = ctx.time.segT - st.wakeT;
      if (a <= dur && a >= st.nextTick) {
        st.nextTick += 0.05;
        ctx.audio.play('swap', { gain: -18, rate: 1 + 0.5 * clamp(a / dur, 0, 1) });
      }
    }
    if (!st.dissolved && tau >= LANE.gone) {
      st.dissolved = true;
      ctx.audio.play('miss', { gain: -7, rate: 0.7 });
      const p = B.tmpV || (B.tmpV = new THREE.Vector3());
      for (let k = 0; k < 6; k++) {
        ctx.path.toWorld(ctx.sAt(LANE.gone) + 14 * k, -5.5, 0.4, p);
        ctx.fx.burst(p, 'shard', 18, '#5fd0c0');
      }
    }
    if (!st.removedLabel && tau >= LANE.gone - 0.4) {
      st.removedLabel = true;
      ctx.spawn.label({ ds: LANE.gone + 0.55, x: -5.5, y: 6.5, text: TEXT.removed, source: 'fact' });
    }
    // hoop counter
    let n = 0;
    for (let k = 0; k < HOOPS.length; k++) { const h = ctx.placed.rings[k]; if (h && h.threaded) n++; }
    if (tau >= 0) {
      const text = 'checkpoints ' + n + '/' + HOOPS.length + (n ? ' \u00b7 ' + n + '\u00b72^20 hashes' : '');
      if (text !== st.shown) { st.shown = text; ctx.ui.hud.readout(ctx.repo.name, text); }
    }
    if (!st.judged && tau >= JUDGE_AT) {
      st.judged = true;
      ctx.hero.result(n === HOOPS.length, n === HOOPS.length ? 'verified history' : null);
    }
  }

  function frame(ctx, dt) {
    const B = ctx.built;
    const st = ctx.local.ready ? ctx.local : null;
    const t = ctx.time.segT || 0;
    const tau = ctx.time.tau;
    // spools turn; threads breathe. Once the last spool is well behind the chase camera the set draws nothing.
    const spoolsBehind = ctx.player.s > ctx.sAt(SPOOL_DS[SPOOL_DS.length - 1]) + 60;
    // Medium and Low hold the spools, threads and lane back until the loom is within PF.render.reach()
    const far = ctx.slot.s0 - ctx.player.s > (PF.render.reach ? PF.render.reach() : Infinity);
    B.threads.visible = B.genesis.visible = !far;
    B.spools.count = spoolsBehind || far ? 0 : B.spoolM.length;
    if (!spoolsBehind && !far) {
      for (let k = 0; k < B.spoolM.length; k++) B.spools.setNodeAt(k, 'rotor', B.rotorM.makeRotationY(t * (0.6 + 0.07 * k)));
      B.spools.commit();
    }
    B.threadMat.opacity = 0.7 + 0.15 * Math.sin(t * 1.7);
    // the Spool lane: steady, flickering from +6.5 s, gone at +8.0 s
    let lane = 1;
    if (tau >= LANE.flicker && tau < LANE.gone) {
      const f = (tau - LANE.flicker) / (LANE.gone - LANE.flicker);
      const hz = 1.5 + 1.5 * f;                          // at most 3 flashes a second (GAME_DESIGN 19)
      lane = (Math.sin(t * 2 * Math.PI * hz) > (f * 0.9 - 0.5) ? 1 : 0.18) * (1 - 0.4 * f);
    } else if (tau >= LANE.gone) lane = Math.max(0, 1 - (tau - LANE.gone) / 0.35);
    B.laneMat.opacity = 0.42 * lane;
    B.dashMat.opacity = 0.95 * lane;
    B.lane.visible = B.dashes.visible = lane > 0.01 && !far;
    // the genesis tile glows when the clock wakes; the wave races ahead along the road
    const woke = st && st.woke;
    B.genMat.opacity = woke ? 1 : 0.55;
    if (woke) {
      const a = t - st.wakeT;
      const speed = ctx.reduceMotion() ? WAVE_SPEED / 2 : WAVE_SPEED;
      const dur = ctx.reduceMotion() ? 2 * WAVE_SEC : WAVE_SEC;
      const s = B.sWake + a * speed;
      if (a <= dur && s < ctx.path.length) {
        B.wave.visible = true;
        ctx.path.matrixAt(s, 0, 0.2, B.wave.matrix, { pitch: -Math.PI / 2 });
        B.waveMat.opacity = 0.75 * (1 - a / dur);
      } else B.wave.visible = false;
    } else B.wave.visible = false;
  }

  function exit(ctx) { ctx.ui.hud.readout(ctx.repo.name, null); ctx.built.wave.visible = false; }
  function reset(ctx) { exit(ctx); }

  function selfTest(L) {
    const out = [];
    const add = (code, msg) => out.push({ code: 'loom-1:' + code, msg });
    const r = L.repo;
    const pl = layout(L);
    const hoops = pl.rings.filter((g) => g.kind === 'checkpoint');
    if (hoops.length !== 6 || hoops.some((g) => g.commits !== false || g.r !== HOOP_R)) add('hoops', 'six non-committing checkpoint hoops of R 1.8 expected');
    if (pl.rings.filter((g) => g.commits !== false).length !== r.rings.count) add('rings', 'committing rings differ from the data');
    if (pl.motes.length !== r.motes) add('motes', pl.motes.length + ' motes, data ' + r.motes);
    if (pl.stars.length !== r.stars) add('stars', pl.stars.length + ' stars, data ' + r.stars);
    if (pl.bugs.length !== r.bugs) add('bugs', pl.bugs.length + ' bugs, data ' + r.bugs);
    const lane = pl.hazards[0];
    if (!lane || lane.x + lane.hx + L.cfg.hit.r > LANE.x1 + 1e-6) add('lane', 'the Spool-lane box reaches past x -3');
    if (HOOPS[3].x <= LANE.x1) add('lane', 'hoop 4 (+9 s) sits in the dissolved Spool lane');
    return out;
  }

  PF.register('hero', 'loom-1', {
    repo: 'loom-1', seconds: 16, prebuild: true,
    layout, build, update, frame, exit, reset, selfTest,
    enter(ctx) { state(ctx); },
  });
}());
