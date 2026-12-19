/* Proof of Flight · js/heroes/turbine.js · owner HEROES-A · shreds through the relays, recover one block (GAME_DESIGN 9.5) · public API: none */
(function () {
  'use strict';

  // GAME_DESIGN 9.5 (src/main.rs): BATCH_SIZE 64 shreds, RECOVER_SIZE 33, 200 relays each retransmitting to 49.
  // 128 shreds in four interleaved columns, 4 m apart (block 1 at x -6 and +2, block 2 at x -2 and +6; 32 per
  // column) stream at you between +1.0 and +11.0 s. The first shred you catch picks your block; 33 of it and none
  // of the other recovers the block, and its 5 stars burst out of the leader into your path at +11.5 to +12.5 s.
  // One column holds only 32, so 33 needs one crossing through the other block's column. A crossing costs about
  // 0.6 s, so each block's two columns are offset by 0.7 s (one runs +1.0 to +10.3 s, the other +1.7 to +11.0 s,
  // shreds about 14 m apart): ride one to its end and cross for the other's last shred, or the other way round.
  const SHREDS = { from: 1.0, to: 11.0, perColumn: 32, r: 1.4 };
  const COLUMNS = [
    { x: -6, block: 1, t0: 1.0, t1: 10.3 }, { x: -2, block: 2, t0: 1.15, t1: 10.45 },
    { x: 2, block: 1, t0: 1.7, t1: 11.0 }, { x: 6, block: 2, t0: 1.55, t1: 10.85 },
  ];
  const RECOVER = 33;
  const LEADER = { ds: 13, y: 20, scale: 1.4, core: 4.45 };     // core height in model space (glow_core)
  const RELAYS = 200, RELAY_R = 25;
  const BURST = { at: 11.5, every: 0.25, land: 12.5, settle: 0.6 };
  const JUDGE_AT = SHREDS.to + 0.06;
  const LABEL = '64 shreds, 33 to recover, 200 relays \u00d7 49 = 10,000 nodes';   // GAME_DESIGN 9.5, verbatim
  const TEXT = { mixed: 'mixed shreds: cannot recover', ok: 'block recovered', b1: 'block 1', b2: 'block 2' };
  const COLOUR = { 1: '#dea584', 2: '#6f8fa8' };
  const SPARKS = { high: 600, medium: 450, low: 300 };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const bend = (m) => PF.render.bend(m);

  // ---- layout ------------------------------------------------------------------------------------------------
  function layout(L) {
    const r = L.repo;
    const motes = [];
    // the shreds (set-piece tokens): each column a ridable strand (y steps under 2 m between neighbours)
    COLUMNS.forEach((col, c) => {
      const each = (col.t1 - col.t0) / (SHREDS.perColumn - 1);
      for (let k = 0; k < SHREDS.perColumn; k++) {
        const y = 6 + 3 * Math.sin((2 * Math.PI * k) / 16 + c * 1.7);
        motes.push({ ds: col.t0 + each * k, x: col.x, y: Math.round(y * 100) / 100, kind: 'shred', block: col.block, r: SHREDS.r, shape: col.block === 1 ? 'diamond' : 'square', color: COLOUR[col.block] });
      }
    });
    // commit motes: an on-ramp down the middle before the shreds, and a few after them toward the leader
    const lead = Math.min(r.motes, 6);
    for (let k = 0; k < r.motes; k++) {
      if (k < lead) motes.push({ ds: 0.2 + 0.75 * k / Math.max(1, lead - 1), x: 0, y: 6 });
      else { const j = k - lead, n = r.motes - lead; motes.push({ ds: 11.2 + 0.3 * j / Math.max(1, n - 1), x: 0, y: 6 }); }
    }
    // the recovery stars: conditional, laid on a straight strand; they burst out of the leader on success
    const stars = [];
    for (let k = 0; k < r.stars; k++) stars.push({ ds: BURST.land + BURST.every * k, x: 0, y: 6, strand: 0, conditional: true });
    // bad relays drifting across the columns; every 4th a chaser (era III)
    const bugs = [];
    for (let k = 0; k < r.bugs; k++) {
      const chaser = k % 4 === 3;
      bugs.push({ ds: 2.0 + 8.5 * (k + 0.5) / r.bugs, x: [-4, 0, 4][k % 3] + L.rng.range(-0.6, 0.6), y: L.rng.range(3.5, 8.5),
        kind: chaser ? 'chaser' : 'normal', motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: 2, vs: chaser ? -10 : 0 } });
    }
    let rings = L.shapes.rings('stagger', r.rings.count, L, { ds: [13.0, 13.75, 14.5].slice(0, r.rings.count) });
    if (!Array.isArray(rings) || rings.length !== r.rings.count) {
      rings = [];
      for (let k = 0; k < r.rings.count; k++) rings.push({ ds: 13.0 + 0.75 * k, x: [0, -5, 0][k % 3], y: 6 });
    }
    const labels = [
      { ds: 0.5, x: 0, y: 11.5, text: LABEL, source: 'fact' },
      { ds: SHREDS.from - 0.15, x: -6, y: 10, text: TEXT.b1, source: 'fact' },
      { ds: SHREDS.from - 0.15, x: 2, y: 10, text: TEXT.b1, source: 'fact' },
      { ds: SHREDS.from - 0.1, x: -2, y: 10, text: TEXT.b2, source: 'fact' },
      { ds: SHREDS.from - 0.1, x: 6, y: 10, text: TEXT.b2, source: 'fact' },
    ];
    return { rings, stars, motes, bugs, labels };
  }

  // ---- build ---------------------------------------------------------------------------------------------------
  function fetchNodes(B) {
    B.rotor = B.leader.getObjectByName('rotor') || null;
    const core = B.leader.getObjectByName('glow_core');
    B.coreMat = core && core.material && 'emissiveIntensity' in core.material ? core.material : null;
    B.coreBase = B.coreMat ? B.coreMat.emissiveIntensity || 1 : 1;
  }

  function build(ctx) {
    const B = ctx.built;
    const P = ctx.path;
    const root = ctx.root;
    B.fxRng = PF.rng(PF.seedFor(ctx.repo.name, 3));
    B.sLeader = ctx.sAt(LEADER.ds);
    B.coreY = LEADER.y + LEADER.core * LEADER.scale;

    // the leader, facing you, high over the road
    const holder = B.leader = PF.assets.get('turbine_leader');
    holder.matrixAutoUpdate = false;
    P.matrixAt(B.sLeader, 0, LEADER.y, holder.matrix, { facing: 'back', scale: LEADER.scale });
    root.add(holder);
    fetchNodes(B);
    B.offAsset = PF.bus.on('asset:ready', (e) => { if (e && e.id === 'turbine_leader') fetchNodes(B); });

    // 200 relay dots on a 25 m ring around its core, in the plane facing you
    const f = P.frameAt(B.sLeader, { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() });
    B.centre = P.toWorld(B.sLeader, 0, B.coreY, new THREE.Vector3());
    B.axisB = f.b.clone(); B.axisN = f.n.clone(); B.axisT = f.t.clone();
    const dotMat = bend(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    B.relays = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.55, 0), dotMat, RELAYS);
    const m = new THREE.Matrix4(), q = new THREE.Vector3();
    const c1 = PF.color('#fff3cf'), c2 = PF.color('#dea584');
    B.relayPos = [];
    for (let i = 0; i < RELAYS; i++) {
      const a = (i / RELAYS) * Math.PI * 2;
      q.copy(B.centre).addScaledVector(B.axisB, RELAY_R * Math.cos(a)).addScaledVector(B.axisN, RELAY_R * Math.sin(a));
      B.relayPos.push(q.clone());
      m.makeTranslation(q.x, q.y, q.z);
      B.relays.setMatrixAt(i, m);
      B.relays.setColorAt(i, i % 2 ? c1 : c2);
    }
    B.relays.instanceMatrix.needsUpdate = true;
    if (B.relays.instanceColor) B.relays.instanceColor.needsUpdate = true;
    B.relays.frustumCulled = false;
    root.add(B.relays);
    // the 200 x 49 fan: faint spokes from every 8th relay inward to the core (cosmetic)
    const sp = [];
    for (let i = 0; i < RELAYS; i += 8) { const p = B.relayPos[i]; sp.push(B.centre.x, B.centre.y, B.centre.z, p.x, p.y, p.z); }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    B.spokes = new THREE.LineSegments(sg, bend(new THREE.LineBasicMaterial({ color: PF.color('#dea584'), transparent: true, opacity: 0.35, depthWrite: false })));
    root.add(B.spokes);

    // sparks: each relay sprays toward the oncoming player (cosmetic, at most 600 live)
    const N = SPARKS.high;
    B.spark = { n: N, pos: new Float32Array(N * 3), col: new Float32Array(N * 3), vel: new Float32Array(N * 3), life: new Float32Array(N), age: new Float32Array(N) };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(B.spark.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(B.spark.col, 3));
    g.boundingSphere = new THREE.Sphere(B.centre.clone(), 200);
    B.sparks = new THREE.Points(g, bend(new THREE.PointsMaterial({ size: 0.17, sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    B.sparks.frustumCulled = false;
    root.add(B.sparks);
    for (let i = 0; i < N; i++) B.spark.age[i] = B.spark.life[i] = 1;
    B.tmpV = new THREE.Vector3();
  }

  // ---- runtime ---------------------------------------------------------------------------------------------------
  function state(ctx) {
    const L = ctx.local;
    if (!L.ready) Object.assign(L, { ready: true, block: 0, n: 0, mixed: false, judged: false, ok: false, seen: null, burst: 0, land: null, shown: '' });
    return L;
  }

  function show(ctx, st, text) {
    if (st.shown === text) return;
    st.shown = text;
    ctx.ui.hud.readout(ctx.repo.name, text);
  }

  function update(ctx, dt) {
    const st = state(ctx);
    const B = ctx.built;
    const tau = ctx.time.tau;
    const motes = ctx.placed.motes;
    if (!st.seen) st.seen = new Uint8Array(motes.length);
    const shredN = COLUMNS.length * SHREDS.perColumn;
    for (let k = 0; k < shredN && k < motes.length; k++) {
      const h = motes[k];
      if (st.seen[k] || !h || !h.caught) continue;
      st.seen[k] = 1;
      const block = COLUMNS[Math.floor(k / SHREDS.perColumn)].block;
      if (!st.block) st.block = block;
      if (block === st.block) { if (!st.mixed) st.n++; } else if (!st.mixed) {
        st.mixed = true;
        ctx.audio.play('fail', { gain: -6, rate: 1.0 });
        ctx.fx.burst(ctx.player.worldPos, 'shard', 26, COLOUR[block]);
      }
    }
    if (tau >= SHREDS.from - 0.6 && !st.judged) {
      show(ctx, st, st.mixed ? TEXT.mixed : 'shreds ' + st.n + '/' + RECOVER + (st.block ? ' \u00b7 block ' + st.block : ''));
    }
    if (!st.judged && tau >= JUDGE_AT) {
      st.judged = true;
      st.ok = !st.mixed && st.n >= RECOVER;
      ctx.hero.result(st.ok, st.ok ? TEXT.ok : null);
      show(ctx, st, st.ok ? TEXT.ok : st.mixed ? TEXT.mixed : 'shreds ' + st.n + '/' + RECOVER);
      if (st.ok) {                                       // the stars land on the line you are flying
        const p = ctx.player;
        st.land = { dx: clamp(p.x, -6, 6), dy: clamp(p.y, 3, 9) - 6 };
      }
    }
    // the recovery stars burst out of the leader into your path, one every 0.25 s from +11.5 s
    if (st.ok && st.land) {
      const pl = PF.layout.placements[ctx.slot.index];
      const list = pl ? pl.stars : [];
      while (st.burst < list.length && tau >= BURST.at + BURST.every * st.burst) {
        const g = list[st.burst];
        ctx.spawn.star({ id: g.id, s: g.s, x: g.x + st.land.dx, y: clamp(g.y + st.land.dy, 1.5, 10.5),
          from: { s: B.sLeader, x: 0, y: Math.min(10.5, B.coreY) }, settle: BURST.settle });
        ctx.audio.play('pickup', { gain: -14, rate: 1.2 + 0.06 * st.burst });
        st.burst++;
      }
    }
  }

  function frame(ctx, dt) {
    const B = ctx.built;
    const t = ctx.time.segT || 0;
    const tau = ctx.time.tau;
    if (B.rotor) B.rotor.rotation.y += dt * (2.2 + (tau > SHREDS.from && tau < SHREDS.to ? 2.5 : 0));
    if (B.coreMat) B.coreMat.emissiveIntensity = Math.min(1.1, B.coreBase * (0.8 + 0.2 * Math.sin(t * 6)));
    // sparks
    const S = B.spark;
    const live = SPARKS[ctx.quality()] || SPARKS.high;
    const active = tau > -14 && tau < LEADER.ds + 0.5;
    const rng = B.fxRng;
    const rate = active ? live / 1.1 : 0;
    let budget = rate * dt;
    const T = B.axisT;
    for (let i = 0; i < S.n; i++) {
      const i3 = 3 * i;
      if (S.age[i] < S.life[i]) {
        S.age[i] += dt;
        S.pos[i3] += S.vel[i3] * dt; S.pos[i3 + 1] += S.vel[i3 + 1] * dt; S.pos[i3 + 2] += S.vel[i3 + 2] * dt;
        S.col[i3] *= 0.985; S.col[i3 + 1] *= 0.985; S.col[i3 + 2] *= 0.985;
        if (S.age[i] >= S.life[i]) { S.pos[i3 + 1] = -1e5; }
      } else if (budget >= 1 && i < live) {
        budget -= 1;
        const p = B.relayPos[(rng.next() * RELAYS) | 0];
        S.pos[i3] = p.x; S.pos[i3 + 1] = p.y; S.pos[i3 + 2] = p.z;
        const sp = 18 + 22 * rng.next();
        const ix = (B.centre.x - p.x) * 0.25, iy = (B.centre.y - p.y) * 0.25, iz = (B.centre.z - p.z) * 0.25;
        S.vel[i3] = -T.x * sp + ix + rng.range(-3, 3); S.vel[i3 + 1] = -T.y * sp + iy + rng.range(-3, 3); S.vel[i3 + 2] = -T.z * sp + iz + rng.range(-3, 3);
        S.age[i] = 0; S.life[i] = 0.7 + 0.7 * rng.next();
        const warm = rng.next() < 0.6;
        S.col[i3] = warm ? 0.95 : 1.0; S.col[i3 + 1] = warm ? 0.55 : 0.8; S.col[i3 + 2] = warm ? 0.3 : 0.52;
      }
    }
    B.sparks.geometry.attributes.position.needsUpdate = true;
    B.sparks.geometry.attributes.color.needsUpdate = true;
  }

  function exit(ctx) {
    ctx.ui.hud.readout(ctx.repo.name, null);
    const S = ctx.built.spark;
    for (let i = 0; i < S.n; i++) { S.age[i] = S.life[i] = 1; S.pos[3 * i + 1] = -1e5; }
  }
  function reset(ctx) { exit(ctx); }

  function selfTest(L) {
    const out = [];
    const add = (code, msg) => out.push({ code: 'turbine:' + code, msg });
    const r = L.repo;
    const pl = layout(L);
    const shreds = pl.motes.filter((m) => m.kind === 'shred');
    if (shreds.length !== 128) add('shreds', shreds.length + ' shreds, expected 128');
    for (const b of [1, 2]) if (shreds.filter((m) => m.block === b).length !== 64) add('shreds', 'block ' + b + ' does not have 64 shreds');
    COLUMNS.forEach((col) => {
      const c = shreds.filter((m) => m.x === col.x).sort((a, b) => a.ds - b.ds);
      if (c.length !== SHREDS.perColumn) add('column', 'column x ' + col.x + ' has ' + c.length + ' shreds');
      for (let k = 1; k < c.length; k++) if (Math.abs(c[k].y - c[k - 1].y) > 2 + 1e-9) add('column', 'column x ' + col.x + ' steps more than 2 m in y');
      if (c.some((m) => m.y < 3 - 1e-9 || m.y > 9 + 1e-9 || m.ds < SHREDS.from - 1e-9 || m.ds > SHREDS.to + 1e-9)) add('column', 'a shred leaves y 3..9 or +1..+11 s');
    });
    if (pl.motes.length - shreds.length !== r.motes) add('motes', (pl.motes.length - shreds.length) + ' motes, data ' + r.motes);
    if (pl.stars.length !== r.stars || pl.stars.some((g) => !g.conditional)) add('stars', 'the ' + r.stars + ' recovery stars must all be conditional');
    if (pl.bugs.length !== r.bugs) add('bugs', pl.bugs.length + ' bugs, data ' + r.bugs);
    if (SHREDS.perColumn >= RECOVER) add('rule', 'one column must hold fewer than 33 shreds (crossing once is the skill beat)');
    return out;
  }

  PF.register('hero', 'turbine', {
    repo: 'turbine', seconds: 15, prebuild: true,
    layout, build, update, frame, exit, reset, selfTest,
    enter(ctx) { state(ctx); },
  });
}());
