/* Proof of Flight · js/twists/late.js · owner TWISTS · 29 twists (eras III and IV) · public API: none */
(function () {
  'use strict';
  // Every twist id of Table B for eras III and IV, defined with PF.twists.define (js/twists.js). On-screen words are
  // listed in `phrases` and checked against the repo's Table B line by selfTest (ARCHITECTURE 1.6).

  const T = PF.twists;
  const K = T.kit;
  const U = PF.util;
  const HALF_PI = Math.PI / 2;

  const placed = (ctx) => (PF.layout.placements || [])[ctx.slot.index] || null;
  const firstRing = (ctx) => { const pl = placed(ctx); return pl && pl.rings.length ? pl.rings[0] : null; };
  const handles = (ctx, key) => (ctx.placed && Array.isArray(ctx.placed[key]) ? ctx.placed[key] : []);
  const canCollect = () => PF.pickups && typeof PF.pickups.collect === 'function';
  // a set-piece readout through ctx (the stream tracks it and clears it at exit), else straight to the HUD
  const hud = (ctx, key, text) => {
    if (ctx && typeof ctx.readout === 'function') return ctx.readout(key, text);
    if (PF.ui && PF.ui.hud && typeof PF.ui.hud.readout === 'function') return PF.ui.hud.readout(key, text);
    return undefined;
  };
  const fmt = (n) => U.fmtInt(n);

  // Segmented static strips along s follow the road's curve: one instance per segment, matrices from the path.
  function strip(ctx, geometry, mat, list) {
    const mesh = new THREE.InstancedMesh(geometry, mat, list.length);
    const m = new THREE.Matrix4(), sc = new THREE.Matrix4();
    list.forEach((o, i) => {
      PF.path.matrixAt(o.s, o.x, o.y, m, {});
      if (o.sx || o.sy || o.sz) m.multiply(sc.makeScale(o.sx || 1, o.sy || 1, o.sz || 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    K.addTo(ctx, mesh, true);
    return mesh;
  }

  // ==== 27 whitepaper: spools ======================================================================================
  // A giant fluttering page with the paper's title; three Spool drones orbit you for 6 s and pop (re-execute) bugs;
  // a 710k TPS speed line of copper dashes runs along the road's right edge.
  const SPOOL_DASHES = 48, SPOOL_GAP = 8;
  T.define('spools', {
    phrases: ['Loom: A new architecture for a high performance blockchain v0.8.9', '710k TPS'],
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const g = B.pageGeo = new THREE.PlaneGeometry(10, 14, 8, 1);
      g.translate(5, 7, 0);                                   // the spine on the left edge, the base on the road
      B.page0 = Float32Array.from(g.attributes.position.array);
      const page = new THREE.Mesh(g, K.lambert('#f5f1e6', { side: true, emissive: '#f5f1e6', k: 0.45 }));
      const grp = new THREE.Group();
      grp.add(page);
      K.place(grp, ctx.sAt(1.2), -21, 0.5, { facing: 'back', yaw: 0.35 });
      K.addTo(ctx, grp, true);
      B.page = page;
      T.label(ctx, K.phrase(r, 'Loom: A new architecture for a high performance blockchain v0.8.9'), { ds: 1.2, x: -14, y: 13.5, size: 0.75, keep: true, source: 'fact' });
      // the speed line
      B.dashes = new THREE.InstancedMesh(K.box(0.14, 0.14, 3.2), K.basic('#dea584', { add: true }), SPOOL_DASHES);
      B.dashes.frustumCulled = false;
      K.addTo(ctx, B.dashes, true);
      B.dashS0 = ctx.slot.s0 - 60;
      B.m = new THREE.Matrix4();
      B.off = 0;
      for (const ds of [0.2, 2.6]) T.label(ctx, K.phrase(r, '710k TPS'), { ds, x: 8.9, y: 2.2, size: 0.8, keep: true });
    },
    enter(ctx) { ctx.local.drones = false; },
    update(ctx) {
      const L = ctx.local;
      if (L.drones || ctx.time.tau < 0) return;
      L.drones = true;
      T.companions(ctx, { count: 3, behaviour: 'orbit', life: 6, radius: 3.4, color: '#c98d62', tag: 'spool', fire: { every: 0.4, range: 40, damage: 1 } });
    },
    frame(ctx, dt) {
      const B = ctx.built;
      const t = PF.time.t;
      // page flutter: the free edge waves, the spine stays put (cosmetic, 18 vertices)
      const a = B.pageGeo.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const x0 = B.page0[3 * i], y0 = B.page0[3 * i + 1];
        const u = x0 / 10;
        a.setZ(i, Math.sin(t * 2.3 + u * 2.2) * 1.4 * u * u + Math.sin(t * 3.7 + y0 * 0.3) * 0.25 * u);
      }
      a.needsUpdate = true;
      B.off = (B.off + dt * 42) % SPOOL_GAP;                // the TPS line streams forward
      for (let k = 0; k < SPOOL_DASHES; k++) {
        PF.path.matrixAt(B.dashS0 + k * SPOOL_GAP + B.off, 8.9, 0.7, B.m);
        B.dashes.setMatrixAt(k, B.m);
      }
      B.dashes.instanceMatrix.needsUpdate = true;
    },
    dispose(ctx) { if (ctx.built.pageGeo) ctx.built.pageGeo.dispose(); },
  });

  // ==== 30 solana-perf-libs: gpu_lanes =============================================================================
  // Seven light dividers split the corridor into 8 lanes; its 5 motes sit in different lanes; threading its ring
  // verifies them in parallel: every lane flashes and every mote still out there is collected at once.
  const LANES = 8;
  T.define('gpu_lanes', {
    phrases: ['up to 8 GPUs, 64 threads per block'],
    layout(L) {
      const out = L.basic();
      const r = L.repo;
      const w = (cfgW()) / LANES;
      const order = [1, 5, 3, 6, 2, 4, 0, 7];
      out.motes = [];
      for (let k = 0; k < r.motes; k++) {
        const lane = order[k % LANES];
        out.motes.push({ ds: 1.0 + 2.6 * (k + 0.5) / r.motes, x: PF.cfg.corridor.xMin + w * (lane + 0.5), y: 5 + (k % 3) });
      }
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const rails = [];
      const w = cfgW() / LANES;
      for (let d = 1; d < LANES; d++) {
        for (let j = 0; j < 22; j++) {
          const s = ctx.sAt(0.45) + j * 8, x = PF.cfg.corridor.xMin + d * w;
          rails.push({ s, x, y: 0.45 });
        }
      }
      B.mat = K.basic('#9fd99a', { add: true });
      B.lit = K.basic('#f4fff0', { add: true });
      B.lanes = strip(ctx, K.box(0.16, 0.16, 7.2), B.mat, rails);
      T.label(ctx, K.phrase(ctx.repo, 'up to 8 GPUs, 64 threads per block'), { ds: 0.3, x: -9.4, y: 12.4, size: 0.95, keep: true, source: 'fact' });
    },
    enter(ctx) { ctx.local.flashUntil = 0; },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first) return;
        ctx.local.flashUntil = PF.time.t + 0.6;
        const pl = placed(ctx);
        const hs = handles(ctx, 'motes');
        hs.forEach((h, k) => {
          if (!h || h.caught || h.alive === false) return;
          const g = pl && pl.motes[k];
          if (g) PF.fx.burst(K.worldAt(g.s, g.x, g.y), 'spark', 6, '#d8ffd0');
          if (canCollect()) PF.pickups.collect(h, 'lanes');
        });
      },
    },
    frame(ctx) {
      const B = ctx.built;
      const on = ctx.local.flashUntil > PF.time.t;
      B.lanes.material = on ? B.lit : B.mat;
    },
  });
  function cfgW() { return PF.cfg.corridor.xMax - PF.cfg.corridor.xMin; }

  // ==== 33 sputnikvm: satellite ===================================================================================
  // A Sputnik drone orbits you for the segment and collects any star or mote within 4 m of it; its VM cube beside the
  // road has six sockets labelled with the chains the research names.
  const CHAINS = ['Ethereum Classic', 'Ethereum', 'Ellaism', 'Expanse', 'Musicoin', 'Ubiq'];
  T.define('satellite', {
    phrases: CHAINS,
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const ant = [];
      for (let k = 0; k < 4; k++) {
        const a = (k + 0.5) * HALF_PI;
        ant.push({ g: K.cyl(0.035, 0.035, 2.6, 4), m: K.M4(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 1.3, HALF_PI - 0.25 * Math.sin(a), 0, -0.25 * Math.cos(a)) });
      }
      ant.push({ g: K.sphere(0.55, 2), m: K.M4(0, 0, 0) });
      B.sat = new THREE.Mesh(K.geo('satellite:sputnik', () => K.merge(ant)), K.lambert('#d8d4cc', { emissive: '#5b6a70', k: 0.25 }));
      B.sat.matrixAutoUpdate = false;
      B.sat.visible = false;
      K.addTo(ctx, B.sat, true);
      // the VM cube with six sockets, and its labels
      const cube = new THREE.Group();
      cube.add(new THREE.Mesh(K.box(5, 5, 5), K.lambert('#2f3437', { emissive: '#5b6a70', k: 0.5 })));
      const sock = K.geo('satellite:sockets', () => K.merge([
        { g: K.cyl(0.6, 0.6, 0.5, 10), m: K.M4(0, 2.6, 0) }, { g: K.cyl(0.6, 0.6, 0.5, 10), m: K.M4(0, -2.6, 0) },
        { g: K.cyl(0.6, 0.6, 0.5, 10), m: K.M4(2.6, 0, 0, 0, 0, HALF_PI) }, { g: K.cyl(0.6, 0.6, 0.5, 10), m: K.M4(-2.6, 0, 0, 0, 0, HALF_PI) },
        { g: K.cyl(0.6, 0.6, 0.5, 10), m: K.M4(0, 0, 2.6, HALF_PI, 0, 0) }, { g: K.cyl(0.6, 0.6, 0.5, 10), m: K.M4(0, 0, -2.6, HALF_PI, 0, 0) }]));
      cube.add(new THREE.Mesh(sock, K.lambert('#d8c9a8', { emissive: '#d8c9a8', k: 0.3 })));
      B.cube = cube;
      K.place(cube, ctx.sAt(2.0), -14, 5, { facing: 'back', yaw: 0.6 });
      K.addTo(ctx, cube, true);
      CHAINS.forEach((name, k) => T.label(ctx, K.phrase(r, name), { ds: 2.0, x: -10.2, y: 9.6 - k * 1.25, size: 0.7, keep: true }));
      B.m = new THREE.Matrix4();
    },
    enter(ctx) { ctx.local.sat = null; },
    update(ctx) {
      const L = ctx.local;
      if (!L.sat && ctx.time.tau >= -0.8) {
        L.sat = T.companions(ctx, { count: 1, behaviour: 'collector', life: 'segment', radius: 3.0, hidden: true, tag: 'sputnik', collect: { radius: 4 } })[0] || null;
      }
    },
    frame(ctx, dt) {
      const B = ctx.built;
      const c = ctx.local.sat;
      const on = !!(c && c.on);
      B.sat.visible = on;
      if (on) {
        PF.path.matrixAt(c.s, c.x, c.y, B.sat.matrix, { yaw: c.age * 1.3, roll: 0.4 });
        B.sat.matrixWorldNeedsUpdate = true;
      }
      B.cube.children[0].rotation.y += dt * 0.15;
    },
  });

  // ==== 34 bv-rs: get_ref ==========================================================================================
  // A row of on/off bit tiles across the floor before its rings; the rings commit even while you are stunned
  // (ring flag `stunPass`), because reading a bit no longer needs write access.
  const BITS = 16;
  T.define('get_ref', {
    phrases: ['BitVec::get takes &self'],
    layout(L) {
      const out = L.basic();
      out.rings = out.rings.map((g) => Object.assign({}, g, { stunPass: true }));
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const ring = firstRing(ctx);
      const s = ring ? ring.s - 9 : ctx.sAt(1.2);
      const rng = PF.rng(PF.seedFor(ctx.repo.name, 3));
      B.bits = [];
      for (let k = 0; k < BITS; k++) B.bits.push(rng.chance(0.5) ? 1 : 0);
      B.tiles = new THREE.InstancedMesh(K.box(0.86, 0.3, 2.6), K.lambert('#ffffff', { emissive: '#3a3632', k: 0.2 }), BITS);
      const m = new THREE.Matrix4();
      for (let k = 0; k < BITS; k++) {
        PF.path.matrixAt(s, -7.5 + k, 0.45, m);
        B.tiles.setMatrixAt(k, m);
      }
      B.tiles.frustumCulled = false;
      K.addTo(ctx, B.tiles, true);
      B.on = PF.color('#ffd24a'); B.off = PF.color('#3a3632'); B.flash = PF.color('#fff6d8');
      for (let k = 0; k < BITS; k++) B.tiles.setColorAt(k, B.bits[k] ? B.on : B.off);
      B.tick = -1;
      T.label(ctx, K.phrase(ctx.repo, 'BitVec::get takes &self'), { s: s + 2, x: -9.4, y: 11.8, size: 1.0, keep: true, source: 'fact' });
    },
    enter(ctx) { ctx.local.flashUntil = 0; },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first) return;
        if (PF.player.stunnedUntil > PF.time.t) {
          ctx.local.flashUntil = PF.time.t + 0.8;
          PF.ui.toast(K.phrase(ctx.repo, 'BitVec::get takes &self'), { ms: 1200 });
        }
      },
    },
    frame(ctx) {
      const B = ctx.built;
      const flash = ctx.local.flashUntil > PF.time.t;
      const tick = flash ? -2 : Math.floor(PF.time.t * 6) % BITS;   // a read head scans the row
      if (tick === B.tick) return;
      B.tick = tick;
      for (let k = 0; k < BITS; k++) B.tiles.setColorAt(k, flash ? B.flash : k === tick ? B.flash : B.bits[k] ? B.on : B.off);
      if (B.tiles.instanceColor) B.tiles.instanceColor.needsUpdate = true;
    },
  });

  // ==== 36 rayoff: thread_pool =====================================================================================
  // hardwareConcurrency - 1 drones (clamped 1 to 7; read as 4 in ?test=1) claim the slot's motes off one shared
  // counter, work_index, a fetch_add per claim, and collect them for you until the batch is done.
  T.define('thread_pool', {
    phrases: ['an atomic fetch_add on work_index'],
    build(ctx) {
      T.label(ctx, K.phrase(ctx.repo, 'an atomic fetch_add on work_index'), { ds: 0.3, x: 9.4, y: 13.2, size: 0.85, keep: true, source: 'fact' });
    },
    enter(ctx) {
      const L = ctx.local;
      L.pool = { next: 0 };
      L.drones = null;
      L.counter = T.grant(ctx, 'counter', { ds: 0.3, x: 9.4, y: 11.7, size: 1.1, color: '#ffd24a', text: () => 'work_index ' + L.pool.next });
    },
    update(ctx) {
      const L = ctx.local;
      if (L.drones || ctx.time.tau < -1.0) return;
      const n = U.clamp(U.cores() - 1, 1, 7);
      const pl = placed(ctx);
      const hs = handles(ctx, 'motes');
      const pool = L.pool;
      const aim = (c) => {
        if (c.task === undefined) c.task = -1;
        const total = pl ? pl.motes.length : 0;
        const done = (k) => { const h = hs[k]; return !h || h.caught || h.alive === false; };
        if (c.task >= 0 && done(c.task)) c.task = -1;
        if (c.task < 0) {
          while (pool.next < total && done(pool.next)) pool.next++;
          if (pool.next >= total) return null;                // the batch is done: back to formation
          if (pl.motes[pool.next].s - PF.player.s > 45) return null;
          c.task = pool.next++;                               // fetch_add on work_index
        }
        const g = pl.motes[c.task];
        if (g.s - PF.player.s > 45) return null;               // stay with the glider until the claim is near
        if (Math.abs(c.s - g.s) < 1.4 && Math.abs(c.x - g.x) < 1.4 && Math.abs(c.y - g.y) < 1.4) {
          if (canCollect()) PF.pickups.collect(hs[c.task], 'companion');
          c.task = -1;
        }
        return g;
      };
      L.drones = T.companions(ctx, { count: n, behaviour: 'fly', life: 'segment', color: ctx.repo.languageColor || '#dea584', tag: 'thread_pool', data: { aim } });
    },
    frame(ctx) { if (ctx.local.counter) ctx.local.counter.refresh(); },
  });

  // ==== 37 example-helloworld: hello_counter ======================================================================
  // A greeting shrine by its first ring; the counter over the ring shows how many rings you have ever threaded
  // across all runs (PF.save 'hello', which run.js counts on every ring:thread), then adds this one.
  T.define('hello_counter', {
    phrases: ['get back the number of times "hello" has been sent'],
    build(ctx) {
      const B = ctx.built;
      const ring = firstRing(ctx);
      const s = ring ? ring.s : ctx.sAt(1.6), x = ring ? ring.x : 0, y = ring ? ring.y : 6;
      const R = ctx.repo.rings.radius;
      const shrine = new THREE.Group();
      const side = x >= 0 ? 1 : -1;
      const parts = [
        { g: K.box(0.7, 13, 0.7), m: K.M4(side * 12.2, 2.5, 0), color: '#e9e2d2' },
        { g: K.box(0.7, 13, 0.7), m: K.M4(side * 15.8, 2.5, 0), color: '#e9e2d2' },
        { g: K.box(5.6, 0.7, 1.2), m: K.M4(side * 14, 9.2, 0), color: '#4a86c5' },
        { g: K.box(6.6, 0.5, 1.6), m: K.M4(side * 14, 10.2, 0), color: '#3a3632' },
        { g: K.box(Math.abs(side * 12.2 - x) + 1, 0.35, 0.35), m: K.M4((side * 12.2 + x) / 2, y + R + 3.0, 0), color: '#e9e2d2' },
        { g: K.box(4.4, 1.8, 0.25), m: K.M4(x, y + R + 3.0, 0), color: '#3a3632' },
      ];
      const sg = K.merge(parts, true);
      K.own(ctx, () => sg.dispose(), true);
      const mesh = new THREE.Mesh(sg, K.lambert('#ffffff', { vc: true }));
      K.place(shrine, s, 0, -3.5);
      mesh.position.y = 3.5;
      shrine.add(mesh);
      K.addTo(ctx, shrine, true);
      B.last = -1;
      B.where = { s: s - 1.2, x, y: y + R + 3.0 };   // just in front of the counter plate
      T.label(ctx, K.phrase(ctx.repo, 'get back the number of times "hello" has been sent'), { s: s - 4, x: side * 13.5, y: 12.2, size: 0.8, keep: true, source: 'quote' });
    },
    enter(ctx) {
      const B = ctx.built;
      B.last = -1;
      ctx.local.counter = T.grant(ctx, 'counter', Object.assign({ size: 1.5, color: '#ffd24a', text: () => fmt(Number(PF.save.get('hello')) || 0) }, B.where));
    },
    on: {
      'ring:thread'(ctx, p) { if (p.first) PF.fx.burst(K.worldAt(ctx.built.where.s, ctx.built.where.x, ctx.built.where.y), 'confetti', 18, '#ffd24a'); },
    },
    frame(ctx) {
      const B = ctx.built;
      const n = Number(PF.save.get('hello')) || 0;
      if (n !== B.last && ctx.local.counter) { B.last = n; ctx.local.counter.refresh(); }
    },
  });

  // ==== 39 bips: bip_slivers =======================================================================================
  // 141 thin proposal slivers line both edges of the corridor, tinted like its README table; the 10 yellow ones
  // (Proposed) stand short around its first ring, so the rings sit in the yellow gap.
  const BIP = [['#6fbf73', 43], ['#f2c14e', 10], ['#d8434f', 42], ['#f5f1e6', 46]];   // green, yellow, red, plain
  T.define('bip_slivers', {
    phrases: ['141 thin proposal slivers', '10 yellow (Proposed)'],
    build(ctx) {
      const B = ctx.built;
      const total = BIP.reduce((a, b) => a + b[1], 0);
      const ring = firstRing(ctx);
      const sRing = ring ? ring.s : ctx.sAt(2.0);
      const s0 = ctx.slot.s0 - 6, s1 = ctx.slot.s1 + 6;
      const per = Math.ceil(total / 2);
      const step = (s1 - s0) / per;
      // positions: alternate sides along s; the 10 nearest the ring are the yellow gap
      const pos = [];
      for (let k = 0; k < total; k++) pos.push({ s: s0 + (k >> 1) * step + (k & 1) * step * 0.5, x: k & 1 ? 9.1 : -9.1 });
      const byRing = pos.map((p, k) => k).sort((a, b) => Math.abs(pos[a].s - sRing) - Math.abs(pos[b].s - sRing));
      const yellow = new Set(byRing.slice(0, BIP[1][1]));
      const rest = [];
      for (const [hex, n] of [BIP[0], BIP[2], BIP[3]]) for (let k = 0; k < n; k++) rest.push(hex);
      PF.rng(PF.seedFor(ctx.repo.name, 3)).shuffle(rest);
      const mesh = new THREE.InstancedMesh(K.box(0.2, 1, 1.5), K.lambert('#ffffff', { emissive: '#3a3632', k: 0.12 }), total);
      const m = new THREE.Matrix4(), sc = new THREE.Matrix4(), c = new THREE.Color();
      let j = 0;
      pos.forEach((p, k) => {
        const isY = yellow.has(k);
        const h = isY ? 3.2 : 8.6;
        PF.path.matrixAt(p.s, p.x, h / 2 + 0.2, m);
        m.multiply(sc.makeScale(1, h, 1));
        mesh.setMatrixAt(k, m);
        mesh.setColorAt(k, PF.colorInto(isY ? BIP[1][0] : rest[j++], c));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      K.addTo(ctx, mesh, true);
      T.label(ctx, K.phrase(ctx.repo, '141 thin proposal slivers'), { ds: 0.25, x: -9.1, y: 10.6, size: 0.9, keep: true, source: 'fact' });
      T.label(ctx, K.phrase(ctx.repo, '10 yellow (Proposed)'), { s: sRing, x: ring ? ring.x : 6.5, y: 10.8, size: 0.8, keep: true });
    },
  });

  // ==== 40 token-omnibus: merkle_root ==============================================================================
  // Its 14 stars are the leaves of a Merkle tree: each leaf's 20-hash path curves up to one 32-byte root above the
  // slot's end. A caught leaf lights its path; catching all 14 relights the root and pays +100 (x multiplier).
  const HASHES = 20;
  T.define('merkle_root', {
    phrases: ['32-byte root'],
    layout(L) {
      const out = L.basic();
      out.stars = K.shaped(L, 'stars', 'tree', L.repo.stars, {});
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const pl = placed(ctx);
      const leaves = pl ? pl.stars : [];
      const n = leaves.length;
      let sMax = ctx.slot.s0;
      for (const g of leaves) sMax = Math.max(sMax, g.s);
      B.root = { s: sMax + 34, x: 0, y: 17 };
      B.n = n;
      B.nodes = new THREE.InstancedMesh(K.box(0.36, 0.36, 0.36), K.lambert('#ffffff', { emissive: '#ffd24a', k: 0.2 }), Math.max(1, n * HASHES));
      B.nodes.frustumCulled = false;
      const m = new THREE.Matrix4();
      const seg = new Float32Array(Math.max(1, n * (HASHES - 1)) * 6);
      const w = new THREE.Vector3(), w0 = new THREE.Vector3();
      B.dim = PF.color('#6b4a35'); B.lit = PF.color('#ffd24a');
      let o = 0;
      leaves.forEach((g, k) => {
        for (let j = 0; j < HASHES; j++) {
          const u = (j + 1) / (HASHES + 0.0001);
          const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;            // quadratic Bezier, leaf to root
          const s = a * g.s + b * (0.5 * (g.s + B.root.s)) + c * B.root.s;
          const x = a * g.x + b * (g.x * 0.45) + c * B.root.x;
          const y = a * g.y + b * 14.5 + c * B.root.y;
          PF.path.matrixAt(s, x, y, m);
          B.nodes.setMatrixAt(k * HASHES + j, m);
          B.nodes.setColorAt(k * HASHES + j, B.dim);
          PF.path.toWorld(s, x, y, w);
          if (j > 0) { seg.set([w0.x, w0.y, w0.z, w.x, w.y, w.z], o); o += 6; }
          w0.copy(w);
        }
      });
      B.nodes.instanceMatrix.needsUpdate = true;
      K.addTo(ctx, B.nodes, true);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(seg, 3));
      B.lineGeo = lg;
      const lines = new THREE.LineSegments(lg, K.lineMat('#c98d62', { opacity: 0.55 }));
      lines.frustumCulled = false;
      K.addTo(ctx, lines, true);
      const rootG = new THREE.Group();
      B.rootMesh = new THREE.Mesh(K.box(1.8, 1.8, 1.8), K.lambert('#6b4a35'));
      B.rootLit = K.lambert('#fff6d8', { emissive: '#ffd24a', k: 1.0 });
      B.rootDim = B.rootMesh.material;
      rootG.add(B.rootMesh);
      K.place(rootG, B.root.s, B.root.x, B.root.y);
      K.addTo(ctx, rootG, true);
      T.label(ctx, K.phrase(ctx.repo, '32-byte root'), { s: B.root.s, x: 0, y: B.root.y + 2.2, size: 0.9, keep: true });
    },
    enter(ctx) {
      const L = ctx.local;
      L.caughtAt = new Float64Array(Math.max(1, ctx.built.n)).fill(-1);
      L.count = 0;
      L.paid = false;
      ctx.built.paint = true;
      ctx.built.rootMesh.material = ctx.built.rootDim;
    },
    on: {
      'star:catch'(ctx, p) {
        const L = ctx.local, B = ctx.built;
        const k = (p.id | 0) - ctx.repo.starBase;
        if (!L.caughtAt || k < 0 || k >= B.n || L.caughtAt[k] >= 0) return;
        L.caughtAt[k] = PF.time.t;
        L.count++;
        if (L.count === B.n && !L.paid) {
          L.paid = true;
          PF.run.award('merkle', 100);
          PF.ui.toast(K.phrase(ctx.repo, '32-byte root') + ' +100', { ms: 1200 });
          PF.fx.burst(K.worldAt(B.root.s, B.root.x, B.root.y), 'shower', 40, '#ffd24a');
        }
        B.paint = true;
      },
    },
    frame(ctx) {
      const B = ctx.built, L = ctx.local;
      if (!L.caughtAt || !B.paint) return;
      let moving = false;
      const t = PF.time.t;
      for (let k = 0; k < B.n; k++) {
        const t0 = L.caughtAt[k];
        const lit = t0 < 0 ? -1 : Math.floor((t - t0) * 40);   // the light climbs 40 hashes a second
        if (t0 >= 0 && lit < HASHES) moving = true;
        for (let j = 0; j < HASHES; j++) B.nodes.setColorAt(k * HASHES + j, j <= lit ? B.lit : B.dim);
      }
      if (B.nodes.instanceColor) B.nodes.instanceColor.needsUpdate = true;
      if (L.paid) B.rootMesh.material = B.rootLit;
      B.paint = moving;
    },
    reset(ctx) { ctx.built.paint = true; },
    dispose(ctx) { if (ctx.built.lineGeo) ctx.built.lineGeo.dispose(); },
  });

  // ==== 45 solana-improvement-documents: fraud_proof ==============================================================
  // Four side-branch draft pages float by; threading grants one Fraud Proof (PF.run.grant('fraudProof')): at 0 pips
  // it re-runs and overturns the failure once (run.js), and twists.js shows the held proof as a gold page.
  const SIMDS = ['SIMD-0003', 'SIMD-0010', 'SIMD-0023 APEX', 'SIMD-0065'];
  T.define('fraud_proof', {
    phrases: SIMDS.concat(['Fraud Proof']),
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      // four pages on copper side branches: one instanced page set (they flutter) and one merged branch mesh
      B.pages = new THREE.InstancedMesh(K.box(3.2, 4.3, 0.08), K.lambert('#ffffff', { emissive: '#f5f1e6', k: 0.4 }), SIMDS.length);
      B.pages.frustumCulled = false;
      B.at = [];
      const twigs = [], c = new THREE.Color();
      SIMDS.forEach((name, k) => {
        const mine = k === SIMDS.length - 1, side = k % 2 ? 1 : -1;
        const at = { s: ctx.sAt(0.5 + 0.95 * k), x: side * 12.5, y: 8.2 + (k % 2) * 1.4, sc: mine ? 1.15 : 1 };
        B.at.push(at);
        B.pages.setColorAt(k, PF.colorInto(mine ? '#fff1c1' : '#f5f1e6', c));
        twigs.push({ g: K.box(3.6, 0.14, 0.14), s: at.s, x: at.x - side * 3.4, y: at.y - 1.6, color: '#c98d62' });
        if (mine) twigs.push({ g: K.box(3.9, 0.3, 0.12), s: at.s - 0.1, x: at.x, y: at.y + 2.6, color: '#c98d62' });
        T.label(ctx, K.phrase(r, name), { ds: 0.5 + 0.95 * k, x: side * 12.5, y: 11.4 + (k % 2) * 1.4, size: 0.8, keep: true });
      });
      K.addTo(ctx, B.pages, true);
      K.worldMesh(ctx, twigs, { emissive: '#c98d62', k: 0.3 });
      B.m = new THREE.Matrix4(); B.sc = new THREE.Matrix4();
      this.frame(ctx);
    },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first) return;
        if (T.grant(ctx, 'fraudProof')) PF.ui.toast(K.phrase(ctx.repo, 'Fraud Proof'), { ms: 1400 });
      },
    },
    frame(ctx) {
      const B = ctx.built, t = PF.time.t;
      B.at.forEach((a, k) => {
        PF.path.matrixAt(a.s, a.x, a.y, B.m, { facing: 'back', yaw: Math.sin(t * 0.9 + k) * 0.5, roll: Math.sin(t * 1.3 + 2 * k) * 0.08 });
        B.pages.setMatrixAt(k, B.m.multiply(B.sc.makeScale(a.sc, a.sc, 1)));
      });
      B.pages.instanceMatrix.needsUpdate = true;
    },
  });

  // ==== 51 percolator-cli: keepers =================================================================================
  // 126 stars burst from a terminal of TypeScript tiles and ride three strands; passing the terminal launches
  // ceil(forks / 4) keeper wingmen (PF.guns.keepers owns the intercepts; twists.js draws them and retires one on
  // every bug:pop by 'keeper'), who fly with you to the tip.
  T.define('keepers', {
    phrases: ['keepers, monitor and canary scripts', 'ceil(91/4) = 23'],
    layout(L) {
      const out = L.basic();
      out.stars = K.shaped(L, 'stars', 'lines', L.repo.stars, { strands: 3 });
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      B.sT = ctx.sAt(0.3);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(K.box(11, 6.6, 0.4), K.lambert('#1d2a36')));
      const tiles = new THREE.InstancedMesh(K.box(1.05, 0.9, 0.2), K.lambert('#ffffff', { emissive: r.languageColor || '#4a8fd6', k: 0.35 }), 40);
      const m = new THREE.Matrix4(), c = new THREE.Color();
      const rng = PF.rng(PF.seedFor(r.name, 3));
      for (let k = 0; k < 40; k++) {
        m.makeTranslation(-4.6 + (k % 8) * 1.3, 2.4 - Math.floor(k / 8) * 1.15, -0.3);
        tiles.setMatrixAt(k, m);
        tiles.setColorAt(k, PF.colorInto(rng.chance(0.7) ? (r.languageColor || '#4a8fd6') : '#dfe9f3', c));
      }
      g.add(tiles);
      K.place(g, B.sT, 0, 14.2, { facing: 'back' });
      K.addTo(ctx, g, true);
      B.n = Math.ceil(r.forks / 4);
      T.label(ctx, K.phrase(r, 'keepers, monitor and canary scripts'), { s: B.sT, x: 0, y: 18.4, size: 0.85, keep: true, source: 'fact' });
      T.label(ctx, K.phrase(r, 'ceil(91/4) = 23'), { s: B.sT - 2, x: 8.4, y: 12.2, size: 0.9, keep: true });
    },
    enter(ctx) { ctx.local.burst = false; ctx.local.launched = false; },
    update(ctx) {
      const L = ctx.local, B = ctx.built;
      const s = PF.player.s;
      if (!L.burst && s >= B.sT - ctx.slot.v * 1.1) {
        L.burst = true;
        PF.fx.burst(K.worldAt(B.sT, 0, 12), 'shower', 64, '#ffd24a');
      }
      if (!L.launched && s >= B.sT) {
        L.launched = true;
        if (PF.guns && typeof PF.guns.keepers === 'function') PF.guns.keepers(B.n);   // twists.js draws keeperCount() wingmen
        PF.fx.burst(K.worldAt(B.sT, 0, 12), 'spark', 23, ctx.repo.languageColor || '#4a8fd6');
      }
    },
  });

  // ==== 52 percolator-stress-test: armageddon =====================================================================
  // The road drops 30 m in 1 s (path ops) under a cosmetic cloud of 2,000 traders (90% long); one bug is a 10x whale;
  // 20 margin gates flash across the corridor over 4 s; each one flown through saves its 100 (a bonus hoop);
  // saving 8 or more wins the medal.
  const GATES = 20, GATE_HALF = 1.7, TRADERS = 2000;
  const gateAt = (k) => ({ ds: 2.6 + 0.2 * k, x: 4.5 * Math.sin(0.33 * k + 0.4), y: 6 + 2.4 * Math.sin(0.23 * k) });
  T.define('armageddon', {
    path: [{ at: 2.0, len: 1.0, climb: -30 }, { at: 5.5, len: 1.5, climb: 30 }],
    phrases: ['12_armageddon', 'insurance 0', 'its 50% crash', 'margin gates'],
    layout(L) {
      const out = L.basic();
      if (out.bugs.length) {   // the bug nearest the middle of the drop is the 10x whale
        let w = 0;
        out.bugs.forEach((b, k) => { if (Math.abs(b.ds - 4.2) < Math.abs(out.bugs[w].ds - 4.2)) w = k; });
        out.bugs[w] = Object.assign({}, out.bugs[w], { kind: 'armoured', hp: 10, scale: 2.2, whale: true });
      }
      return out;
    },
    selfTest(L) {   // every margin gate is reachable from the one before (GAME_DESIGN 4.3's rule)
      const out = [];
      for (let k = 1; k < GATES; k++) {
        const a = gateAt(k - 1), b = gateAt(k);
        if (Math.abs(b.x - a.x) / 14 + Math.abs(b.y - a.y) / 11 > 0.8 * (b.ds - a.ds)) out.push({ code: 'twist:reach', msg: 'margin gate ' + k + ' is not reachable from gate ' + (k - 1) });
      }
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      // the trader cloud: one Points, 90% long (green) and 10% short (red)
      const rng = PF.rng(PF.seedFor(r.name, 3));
      const pos = new Float32Array(3 * TRADERS), col = new Float32Array(3 * TRADERS);
      const cl = PF.color('#8fd694'), cs = PF.color('#ff6b7f');
      for (let k = 0; k < TRADERS; k++) {
        const a = rng.range(0, Math.PI * 2), d = Math.sqrt(rng.next());
        pos[3 * k] = Math.cos(a) * d * 30; pos[3 * k + 1] = rng.range(-4, 4) + Math.sin(a * 3) * 2; pos[3 * k + 2] = Math.sin(a) * d * 70;
        const c = k % 10 === 9 ? cs : cl;
        col[3 * k] = c.r; col[3 * k + 1] = c.g; col[3 * k + 2] = c.b;
      }
      const pg = B.cloudGeo = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pm = K.material('armageddon:points', () => new THREE.PointsMaterial({ size: 0.9, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.85, depthWrite: false }));
      B.cloud = new THREE.Points(pg, pm);
      B.cloud.frustumCulled = false;
      const cg = new THREE.Group();
      cg.add(B.cloud);
      K.place(cg, ctx.sAt(3.4), 0, 34);
      K.addTo(ctx, cg, true);
      // the 20 margin gates (square frames), one InstancedMesh, shown when they flash in
      const f = 2 * GATE_HALF, b = 0.16;
      const frame = K.geo('armageddon:gate', () => K.merge([
        { g: K.box(b, f, b), m: K.M4(-f / 2, 0, 0) }, { g: K.box(b, f, b), m: K.M4(f / 2, 0, 0) },
        { g: K.box(f + b, b, b), m: K.M4(0, f / 2, 0) }, { g: K.box(f + b, b, b), m: K.M4(0, -f / 2, 0) }]));
      B.gates = new THREE.InstancedMesh(frame, K.basic('#ffffff'), GATES);
      B.gates.frustumCulled = false;
      B.gate = []; B.gm = new THREE.Matrix4(); B.gs = new THREE.Matrix4(); B.gc = new THREE.Color();
      for (let k = 0; k < GATES; k++) { const g = gateAt(k); B.gate.push({ s: ctx.sAt(g.ds), x: g.x, y: g.y }); B.gates.setMatrixAt(k, B.gs.makeScale(0, 0, 0)); B.gates.setColorAt(k, B.gc.setRGB(1, 1, 1)); }
      K.addTo(ctx, B.gates, true);
      B.cNew = PF.color('#ffd89a'); B.cSaved = PF.color('#8fd694'); B.cLost = PF.color('#ff6b7f');
      T.label(ctx, K.phrase(r, '12_armageddon'), { ds: 0.9, x: 0, y: 14.6, size: 1.2, keep: true });
      T.label(ctx, K.phrase(r, 'insurance 0'), { ds: 1.5, x: 8.6, y: 10.4, size: 0.8, keep: true });
      T.label(ctx, K.phrase(r, 'its 50% crash'), { ds: 2.05, x: -8.6, y: 10.4, size: 0.8, keep: true });
    },
    enter(ctx) {
      const L = ctx.local;
      L.state = new Int8Array(GATES);   // 0 ahead, 1 saved, -1 lost
      L.saved = 0;
      L.done = false;
      L.prevS = PF.player.s;
      ctx.built.paint = true;
    },
    update(ctx) {
      const L = ctx.local, B = ctx.built, p = PF.player;
      const s = p.s;
      for (let k = 0; k < GATES; k++) {
        if (L.state[k]) continue;
        const g = B.gate[k];
        if (L.prevS < g.s && s >= g.s) {
          const hit = Math.abs(p.x - g.x) <= GATE_HALF && Math.abs(p.y - g.y) <= GATE_HALF;
          L.state[k] = hit ? 1 : -1;
          B.paint = true;
          if (hit) {
            L.saved++;
            PF.run.award('ringExtra');
            PF.audio.play('gate', { gain: -9, rate: 1.5 });
            PF.fx.burst(K.worldAt(g.s, g.x, g.y), 'confetti', 14, '#8fd694');
          }
          hud(ctx, ctx.repo.name, K.phrase(ctx.repo, 'margin gates') + ' ' + L.saved + '/' + GATES);
        }
      }
      L.prevS = s;
      if (!L.done && ctx.time.tau >= 6.6) {
        L.done = true;
        if (L.saved >= 8) {
          PF.run.setFlag('armageddonMedal', true);
          PF.ui.toast('medal: ' + fmt(L.saved * 100) + ' of ' + fmt(TRADERS) + ' saved', { ms: 1600 });
          PF.audio.play('era', { gain: -3, rate: 1 });
          PF.audio.play('era', { gain: -3, rate: 1.26, when: 0.09 });
          PF.audio.play('era', { gain: -3, rate: 1.5, when: 0.18 });
        }
      }
    },
    exit(ctx) { hud(ctx, ctx.repo.name, null); },
    reset(ctx) { hud(ctx, ctx.repo.name, null); },
    frame(ctx, dt) {
      const B = ctx.built, L = ctx.local;
      B.cloud.rotation.y += dt * 0.12;
      if (!L.state) return;
      const s = PF.player.s, v = ctx.slot.v, t = PF.time.t;
      for (let k = 0; k < GATES; k++) {
        const g = B.gate[k];
        const ahead = (g.s - s) / v;                       // seconds until the gate
        const show = L.state[k] !== 0 ? ahead > -0.4 : ahead < 1.25;
        PF.path.matrixAt(g.s, g.x, g.y, B.gm);
        const k1 = show ? (L.state[k] === -1 ? 0.55 : 1) : 0;     // a lost gate shrinks (a shape cue besides colour)
        B.gm.multiply(B.gs.makeScale(k1, k1, k1));
        B.gates.setMatrixAt(k, B.gm);
        const flash = L.state[k] === 0 && Math.sin(t * 8 + k) > 0.3;   // about 1.3 flashes a second (never more than 3)
        B.gates.setColorAt(k, L.state[k] === 1 ? B.cSaved : L.state[k] === -1 ? B.cLost : flash ? B.cNew : B.cSaved);
      }
      B.gates.instanceMatrix.needsUpdate = true;
      if (B.gates.instanceColor) B.gates.instanceColor.needsUpdate = true;
    },
    dispose(ctx) { if (ctx.built.cloudGeo) ctx.built.cloudGeo.dispose(); },
  });

  // Shared bits for the batch below.
  const frameGeo = (key, w, h, b) => K.geo(key, () => K.merge([
    { g: K.box(b, h, b), m: K.M4(-w / 2, 0, 0) }, { g: K.box(b, h, b), m: K.M4(w / 2, 0, 0) },
    { g: K.box(w + b, b, b), m: K.M4(0, h / 2, 0) }, { g: K.box(w + b, b, b), m: K.M4(0, -h / 2, 0) }]));
  const committedEver = (r) => { const c = PF.save.codexBest(r.name, null); return !!(c && c.committed); };
  const lineGeo = (pairs) => {   // [[Vector3, Vector3], ...] -> a LineSegments geometry
    const a = new Float32Array(pairs.length * 6);
    pairs.forEach(([p, q], k) => a.set([p.x, p.y, p.z, q.x, q.y, q.z], 6 * k));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    return g;
  };

  // ==== 28 slack-invite-automation: invite_gate ====================================================================
  // An envelope door across the middle of the corridor (open air around it) opens if you thread its small token ring
  // first or get through its 3 captcha bugs without a hit; once you have threaded it in any run, it shows
  // already_invited and stands open.
  T.define('invite_gate', {
    phrases: ['already_invited', 'captcha'],
    layout(L) {
      const out = L.basic();
      out.rings = out.rings.map((g, k) => (k === 0 ? Object.assign({}, g, { r: 1.6, label: 'token' }) : g));
      out.bugs = out.bugs.map((g, k) => (k < 3 ? Object.assign({}, g, { captcha: true }) : g));
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      B.s = ctx.sAt(0.88 * ctx.slot.seconds);
      T.label(ctx, K.phrase(ctx.repo, 'captcha'), { ds: 0.5, x: 9.2, y: 10.6, size: 0.7, keep: true, color: '#ff8a7a' });
    },
    enter(ctx) {
      const L = ctx.local, B = ctx.built;
      L.invited = committedEver(ctx.repo);
      L.open = L.invited;
      L.door = T.wall(ctx, { s: B.s, cols: 1, rows: 1, x0: -4, x1: 4, y0: 2, y1: 10, open: L.open ? 1 : 0, color: '#f5f1e6', thickness: 0.4, cause: 'door' });
      if (L.invited) L.tag = T.label(ctx, K.phrase(ctx.repo, 'already_invited'), { s: B.s - 1, x: 0, y: 11.2, size: 0.9, color: '#ffd24a' });
    },
    on: { 'ring:thread'(ctx, p) { if (p.ring === 0) openDoor(ctx); } },
    update(ctx) {
      const L = ctx.local;
      if (L.open || !L.door) return;
      const hs = handles(ctx, 'bugs'), pl = placed(ctx);
      let hit = 0, last = 0;
      if (pl) for (let k = 0; k < pl.bugs.length; k++) { const g = pl.bugs[k]; if (g.captcha) { last = Math.max(last, g.s); if (hs[k] && hs[k].hits) hit++; } }
      if (!hit && last && PF.player.s > last + 2) openDoor(ctx);   // dodged all three captcha bugs
    },
  });
  function openDoor(ctx) {
    const L = ctx.local;
    if (L.open || !L.door) return;
    L.open = true;
    L.door.setOpen(1);
    PF.audio.play('gate-d', { gain: -6 });
  }

  // ==== 29 demo-dapp: listings =====================================================================================
  // Three listing panels with the fields of contracts/Listing.sol float over the road; its first ring sits in an
  // 18-line crate (his Dockerfile, his only commit here).
  T.define('listings', {
    phrases: ['lister, IPFS hash, price, unitsAvailable', 'contracts/Listing.sol', 'his Dockerfile'],
    build(ctx) {
      const r = ctx.repo;
      const panels = [];
      for (let k = 0; k < 3; k++) {
        const s = ctx.sAt(0.5 + 0.9 * k), x = [-6, 0, 6][k], y = 14.2 - (k % 2) * 0.8;
        panels.push({ g: K.box(7.2, 2.2, 0.25), s, x, y, color: '#f5f1e6' });
        panels.push({ g: K.box(7.2, 0.45, 0.3), s, x, y: y + 0.88, color: '#4a86c5' });
        T.label(ctx, K.phrase(r, 'lister, IPFS hash, price, unitsAvailable'), { s: s - 0.5, x, y: y - 0.3, size: 0.55, keep: true, color: '#f5f1e6' });
      }
      K.worldMesh(ctx, panels, { emissive: '#3a3632', k: 0.12 });
      T.label(ctx, K.phrase(r, 'contracts/Listing.sol'), { ds: 0.5, x: -6, y: 16.2, size: 0.7, keep: true });
      const ring = firstRing(ctx);
      if (!ring) return;
      const R = r.rings.radius + 0.8;
      const slats = [];
      for (let k = 0; k < 18; k++) {   // 18 slats: 9 rows on each side of the ring's cage
        const side = k % 2 ? 1 : -1, row = k >> 1;
        slats.push({ g: K.box(0.25, 0.25, 6), m: K.M4(side * R, -R + (2 * R) * row / 8, 0) });
      }
      const crate = new THREE.Mesh(K.geo('listings:crate|' + R, () => K.merge(slats)), K.lambert('#b98a5e', { emissive: '#6b4a35', k: 0.2 }));
      K.place(crate, ring.s, ring.x, ring.y);
      K.addTo(ctx, crate, true);
      T.label(ctx, K.phrase(r, 'his Dockerfile'), { s: ring.s - 3, x: ring.x, y: ring.y + R + 1.2, size: 0.7, keep: true, color: '#f2c14e' });
    },
  });

  // ==== 31 bincode: zero_fluff =====================================================================================
  // 24 road tiles across the floor fold into a 24-byte strip at its first ring (8 bytes of length, 4 per float, two
  // x/y entities) and unfold unchanged behind you.
  const TILES = 24;
  T.define('zero_fluff', {
    phrases: ['24-byte strip', '8 bytes of length, 4 per float'],
    build(ctx) {
      const B = ctx.built;
      const ring = firstRing(ctx);
      B.s = ring ? ring.s : ctx.sAt(1.6);
      B.x = ring ? ring.x : 6.5;
      B.tiles = new THREE.InstancedMesh(K.box(0.62, 0.18, 1.6), K.lambert('#ffffff', { emissive: '#3a3632', k: 0.15 }), TILES);
      B.tiles.frustumCulled = false;
      const c = new THREE.Color();
      for (let k = 0; k < TILES; k++) B.tiles.setColorAt(k, PF.colorInto(k < 8 ? '#dea584' : (k - 8) % 8 < 4 ? '#7fe0d8' : '#f2c14e', c));
      K.addTo(ctx, B.tiles, true);
      B.m = new THREE.Matrix4();
      B.u = -1;
      T.label(ctx, K.phrase(ctx.repo, '24-byte strip'), { s: B.s - 6, x: -8.8, y: 3.6, size: 0.8, keep: true });
      T.label(ctx, K.phrase(ctx.repo, '8 bytes of length, 4 per float'), { s: B.s + 4, x: -8.8, y: 2.2, size: 0.65, keep: true });
    },
    frame(ctx) {
      const B = ctx.built;
      const d = B.s - PF.player.s;
      const u = d > 0 ? U.smoothstep(70, 15, d) : U.smoothstep(-30, -5, d);   // fold in, then unfold behind you
      if (Math.abs(u - B.u) < 1e-3) return;
      B.u = u;
      for (let k = 0; k < TILES; k++) {
        const spread = -7.6 + 15.2 * k / (TILES - 1);
        const packed = B.x * 0.4 - 7.4 * 0.62 / 2 + (k % 12) * 0.62;
        const x = U.lerp(spread, packed, u), y = U.lerp(0.35, 0.35 + (k < 12 ? 0 : 0.2), u), ds = U.lerp(0, (k < 12 ? -0.9 : 0.9), u);
        PF.path.matrixAt(B.s + ds, x, y, B.m);
        B.tiles.setMatrixAt(k, B.m);
      }
      B.tiles.instanceMatrix.needsUpdate = true;
    },
  });

  // ==== 32 recycler: landfill ======================================================================================
  // Every star and mote you missed in the previous two repos drops into a pit at the slot's start and is reset and
  // re-issued once in front of you (stars keep their ids; motes are counted per repo from mote:catch).
  const moteCaught = new Map();
  PF.bus.on('run:start', () => moteCaught.clear());
  PF.bus.on('run:rollback', () => moteCaught.clear());
  PF.bus.on('mote:catch', (p) => { if (p && p.kind !== 'frame' && p.kind !== 'shred') moteCaught.set(p.repo, (moteCaught.get(p.repo) || 0) + 1); });
  T.define('landfill', {
    phrases: ['allocate() pops the landfill before building new'],
    build(ctx) {
      const pit = new THREE.Mesh(K.cyl(3.2, 2.2, 1.4, 16), K.lambert('#2e2a25', { emissive: '#6b4a35', k: 0.2 }));
      K.place(pit, ctx.sAt(0.25), 0, -0.4);
      K.addTo(ctx, pit, true);
      T.label(ctx, K.phrase(ctx.repo, 'allocate() pops the landfill before building new'), { ds: 0.25, x: -9.2, y: 10.8, size: 0.75, keep: true, source: 'fact' });
    },
    enter(ctx) { ctx.local.done = false; },
    update(ctx) {
      const L = ctx.local;
      if (L.done || ctx.time.tau < 0.25) return;
      L.done = true;
      const st = PF.run.state;
      const ring = firstRing(ctx);
      const x = ring ? U.clamp(ring.x * 0.7, -6, 6) : 0, y = ring ? ring.y : 6;
      let k = 0;
      const at = () => ({ ds: 0.9 + 0.12 * k, x: U.clamp(x + 0.25 * 0.12 * ctx.slot.v * Math.sin(k * 0.9) * 0.9, -7, 7), y });
      for (let back = 1; back <= 2; back++) {
        const prev = (PF.layout.slots || [])[ctx.slot.index - back];
        if (!prev) continue;
        const r = prev.repo;
        for (let id = r.starBase; id < r.starBase + r.stars; id++) {
          if (st.starsRun[id]) continue;
          if (ctx.spawn && ctx.spawn.star) { const g = at(); ctx.spawn.star({ id, ds: g.ds, x: g.x, y: g.y }); k++; }
        }
        const miss = Math.max(0, r.motes - (moteCaught.get(r.name) || 0));
        for (let j = 0; j < miss; j++) if (ctx.spawn && ctx.spawn.mote) { const g = at(); ctx.spawn.mote({ ds: g.ds, x: g.x, y: g.y - 1 }); k++; }
      }
      if (k) PF.fx.burst(K.worldAt(ctx.sAt(0.25), 0, 1), 'smoke', 18, '#c98d62');
    },
  });

  // ==== 35 appendvec: append_only ==================================================================================
  // An append-only stack of record slabs beside the road fills from the bottom on its own and with every mote you
  // take; once full it refuses new pickups (append_account returns None): its motes go dark, so take them first.
  T.define('append_only', {
    phrases: ['append_account returns None'],
    build(ctx) {
      const B = ctx.built;
      B.n = Math.max(1, ctx.repo.motes);
      B.x = -K.anchor(ctx).side * 12;
      B.s = ctx.sAt(0.6 * ctx.slot.seconds);
      B.slabs = new THREE.InstancedMesh(K.box(4.4, 0.9, 2.6), K.lambert('#b98a5e', { emissive: '#dea584', k: 0.3 }), B.n);
      B.slabs.frustumCulled = false;
      B.m = new THREE.Matrix4(); B.sc = new THREE.Matrix4();
      K.addTo(ctx, B.slabs, true);
      B.filled = -1;
      T.label(ctx, K.phrase(ctx.repo, 'append_account returns None'), { s: B.s, x: B.x, y: 0.9 * B.n + 3, size: 0.75, keep: true });
    },
    enter(ctx) { const L = ctx.local; L.got = 0; L.full = false; },
    on: { 'mote:catch'(ctx, p) { if (p.kind === 'mote' || !p.kind) ctx.local.got++; } },
    update(ctx) {
      const L = ctx.local, B = ctx.built;
      const self = Math.max(0, Math.floor((ctx.time.tau - 0.2) / 0.42));   // it fills itself, a record every 0.42 s
      const filled = Math.min(B.n, self + L.got);
      if (filled >= B.n && !L.full) {
        L.full = true;
        PF.audio.play('miss', { gain: -10, rate: 0.8 });
        ctx.readout(ctx.repo.name, K.phrase(ctx.repo, 'append_account returns None'));
      }
      L.filled = filled;
    },
    frame(ctx) {
      const B = ctx.built, L = ctx.local;
      const f = L.filled | 0;
      if (f === B.filled) return;
      B.filled = f;
      for (let k = 0; k < B.n; k++) {
        PF.path.matrixAt(B.s, B.x, -3.4 + 0.95 * k, B.m, { facing: 'back' });
        B.m.multiply(B.sc.makeScale(1, k < f ? 1 : 0.0001, 1));
        B.slabs.setMatrixAt(k, B.m);
      }
      B.slabs.instanceMatrix.needsUpdate = true;
    },
  });

  // ==== 38 solana-program-library: swap_shelf ======================================================================
  // A slalom past five program shelves; its fork rings sit on the token-swap shelf, where his 'Token swap (#50)'
  // PR landed.
  const PROGRAMS = ['token', 'token-swap', 'stake-pool', 'governance', 'token-lending'];
  T.define('swap_shelf', {
    phrases: PROGRAMS.concat(['Token swap (#50)']),
    build(ctx) {
      const r = ctx.repo;
      const pl = placed(ctx);
      const rings = pl ? pl.rings : [];
      const sw = rings.length ? rings[0].s : ctx.sAt(1.6);
      const side = rings.length && rings[0].x < 0 ? -1 : 1;
      const parts = [];
      PROGRAMS.forEach((name, k) => {
        const s = k === 1 ? sw : ctx.sAt(0.3 + 0.95 * k), x = k === 1 ? side * 10.6 : (k % 2 ? 1 : -1) * 11;
        const o = { facing: 'back' };
        parts.push({ g: K.box(3.6, 9, 3), s, x, y: 3.5, opts: o, color: k === 1 ? '#c98d62' : '#6b4a35' });
        for (let j = 0; j < 3; j++) parts.push({ g: K.box(3.2, 0.9, 2.4), s: s - 0.4, x, y: 0.8 + 2.6 * j, opts: o, color: '#f5f1e6' });
        T.label(ctx, K.phrase(r, name), { s, x, y: 9.6, size: 0.75, keep: true, color: k === 1 ? '#f2c14e' : '#fbf7ee' });
      });
      K.worldMesh(ctx, parts, { emissive: '#3a3632', k: 0.2 });
      T.label(ctx, K.phrase(r, 'Token swap (#50)'), { s: sw + 6, x: side * 10.6, y: 11.2, size: 0.7, keep: true, color: '#f2c14e' });
    },
  });

  // ==== 43 test_interface: keyhole =================================================================================
  // A keyhole-shaped ring (one public Token form); the landmark is a dashed outline of the gear (a one-file sketch, no
  // Cargo project) with a counter that ticks on every ring you thread this run (the sketch's transfer counter).
  T.define('keyhole', {
    landmark: 'outline',
    phrases: ['one public Token form', 'transfer counter'],
    layout(L) {
      const out = L.basic();
      out.rings = K.shaped(L, 'rings', 'keyhole', L.ringCount, {}).map((g) => Object.assign({ shape: 'keyhole' }, g));
      return out;
    },
    build(ctx) {
      const a = K.anchor(ctx);
      K.hideLandmark(ctx);
      const r = ctx.repo;
      const teeth = [];
      for (let k = 0; k < 12; k++) { const t = k * Math.PI / 6; teeth.push({ g: K.box(0.9, 1.4, 1.6), m: K.M4(Math.cos(t) * 4.6, 5 + Math.sin(t) * 4.6, 0, 0, 0, t) }); }
      teeth.push({ g: K.cyl(3.9, 3.9, 1.6, 16), m: K.M4(0, 5, 0, Math.PI / 2, 0, 0) });
      const gear = K.geo('keyhole:gear', () => K.merge(teeth));
      const hue = r.languageColor || '#dea584';
      const h = T.prop(ctx, 'hollow', { s: a.s, x: a.x, y: -4, geometry: gear, dashed: true, color: hue, facing: 'back', keep: true });
      h.group.add(new THREE.Mesh(gear, K.basic(hue, { opacity: 0.08 })));
      for (const o of h.group.children) o.scale.setScalar(a.k);
      ctx.built.counterAt = { s: a.s, x: a.x * 0.7, y: 10.5 * a.k + 1.4 };
      // the keyhole's slot under each of its rings (PLAY draws the round part): two slanted jambs and a sill
      const pl = placed(ctx);
      const R = r.rings.radius, slot = [];
      for (const g of pl ? pl.rings : []) {
        const top = g.y - R * 0.55, bot = Math.max(0.6, g.y - R - 2.4), h = top - bot, lean = 0.32;
        slot.push({ g: K.box(0.28, h, 0.28), s: g.s, x: g.x - 0.75, y: bot + h / 2, m: K.M4(0, 0, 0, 0, 0, -lean), color: hue });
        slot.push({ g: K.box(0.28, h, 0.28), s: g.s, x: g.x + 0.75, y: bot + h / 2, m: K.M4(0, 0, 0, 0, 0, lean), color: hue });
        slot.push({ g: K.box(1.5 + 2 * h * Math.tan(lean), 0.28, 0.28), s: g.s, x: g.x, y: bot, color: hue });
      }
      if (slot.length) K.worldMesh(ctx, slot, { emissive: hue, k: 0.45 });
      T.label(ctx, K.phrase(r, 'one public Token form'), { ds: 0.4, x: -9.2, y: 11.4, size: 0.75, keep: true, source: 'fact' });
    },
    enter(ctx) {
      const B = ctx.built;
      B.last = -1;
      ctx.local.counter = T.grant(ctx, 'counter', Object.assign({ size: 1.1, color: '#ffd24a', text: () => K.phrase(ctx.repo, 'transfer counter') + ' ' + PF.run.state.ringsThreaded }, B.counterAt));
    },
    frame(ctx) {
      const n = PF.run.state.ringsThreaded;
      if (n !== ctx.built.last && ctx.local.counter) { ctx.built.last = n; ctx.local.counter.refresh(); }
    },
  });

  // ==== 44 solana: sprint ==========================================================================================
  // 'a high performance blockchain': a 1.5x sprint for 3 s (a speed zone; the wind bed swells and brightens);
  // 372 thin branch threads fan out from its landmark (the fork's 372 branches).
  const SPRINT = { at: 0.6, sec: 3, k: 1.5 }, BRANCHES = 372;
  T.define('sprint', {
    phrases: ['a high performance blockchain'],
    layout(L) {
      const out = L.basic();
      out.zones = [{ ds0: SPRINT.at, ds1: Math.min(L.slot.seconds, SPRINT.at + SPRINT.sec * SPRINT.k), mods: { speed: SPRINT.k }, sprint: true }];
      return out;
    },
    build(ctx) {
      const a = K.anchor(ctx);
      const rng = PF.rng(PF.seedFor(ctx.repo.name, 3));
      const o = new THREE.Vector3();
      PF.path.toWorld(a.s, a.x, 6, o);
      const pairs = [];
      for (let k = 0; k < BRANCHES; k++) {
        const th = rng.range(0, Math.PI * 2), ph = rng.range(0.15, 1.3), len = rng.range(30, 140);
        const q = new THREE.Vector3(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph)).multiplyScalar(len).add(o);
        pairs.push([o, q]);
      }
      ctx.built.geo = lineGeo(pairs);
      const lines = new THREE.LineSegments(ctx.built.geo, K.lineMat(PF.data.constants.threads || '#dea584', { opacity: 0.45 }));
      lines.frustumCulled = false;
      K.addTo(ctx, lines, true);
      T.label(ctx, K.phrase(ctx.repo, 'a high performance blockchain'), { ds: SPRINT.at - 0.3, x: 9.2, y: 12.2, size: 0.9, keep: true, source: 'quote' });
    },
    dispose(ctx) { if (ctx.built.geo) ctx.built.geo.dispose(); },
  });

  // ==== 47 starknet-rs: gear_ring ==================================================================================
  // A rotating gear rim with one tooth gap around its first ring (the gear ring pattern); thread it when the gap lines
  // up; a label quotes its description (nothing is stamped on the gear).
  T.define('gear_ring', {
    layout(L) {
      const out = L.basic();
      out.rings = K.shaped(L, 'rings', 'gear', L.ringCount, { teeth: 12, hz: 0.35 });
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const ring = firstRing(ctx);
      if (!ring) return;
      const R = ctx.repo.rings.radius;
      const teeth = [];
      for (let k = 1; k < 12; k++) { const t = k * Math.PI / 6; teeth.push({ g: K.box(0.7, 1.1, 0.6), m: K.M4(Math.cos(t) * (R + 0.9), Math.sin(t) * (R + 0.9), 0, 0, 0, t) }); }
      B.gear = new THREE.Mesh(K.geo('gear_ring:' + R, () => K.merge(teeth)), K.lambert('#dfeef0', { emissive: '#dea584', k: 0.25, opacity: 0.85 }));
      const g = new THREE.Group();
      g.add(B.gear);
      K.place(g, ring.s, ring.x, ring.y);
      K.addTo(ctx, g, true);
      const d = ctx.repo.description;
      if (d) T.label(ctx, d, { s: ring.s - 10, x: ring.x > 0 ? ring.x - 3 : ring.x + 3, y: ring.y + R + 2.6, size: 0.8, keep: true, source: 'description' });
    },
    frame(ctx) { if (ctx.built.gear) ctx.built.gear.rotation.z = ctx.time.tau * 0.35 * Math.PI * 2; },
  });

  // ==== 49 percolator-prog: quarantine =============================================================================
  // The corridor floor becomes a slab of asset slots; one faulty slot glows red across the corridor, and a sorry taken
  // inside it does not reset your streak (a quarantine zone: bad debt cannot drain another district).
  const SLOT_COLS = 16, SLOT_ROWS = 60;
  T.define('quarantine', {
    phrases: ['5,492 asset slots', '1,909 B each', 'bad debt cannot drain another district'],
    layout(L) {
      const out = L.basic();
      const at = 0.62 * L.slot.seconds;
      out.zones = [{ ds0: at - 0.12, ds1: at + 0.12, mods: { quarantine: true }, faulty: true }];
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const n = SLOT_COLS * SLOT_ROWS;
      B.tiles = new THREE.InstancedMesh(K.box(0.92, 0.08, 1.9), K.lambert('#ffffff', { emissive: '#3b2a22', k: 0.25 }), n);
      B.tiles.frustumCulled = false;
      const m = new THREE.Matrix4(), c = new THREE.Color();
      const s0 = ctx.sAt(0.1), len = (ctx.slot.seconds - 0.2) * ctx.slot.v;
      const pl = placed(ctx);
      const z = pl && pl.zones.find((q) => q.faulty);
      let k = 0;
      for (let j = 0; j < SLOT_ROWS; j++) {
        const s = s0 + len * j / (SLOT_ROWS - 1);
        for (let i = 0; i < SLOT_COLS; i++) {
          PF.path.matrixAt(s, -7.5 + i, 0.12, m);
          B.tiles.setMatrixAt(k, m);
          const bad = z && s >= z.s0 && s <= z.s1;
          B.tiles.setColorAt(k, PF.colorInto(bad ? '#ff5a4e' : (i + j) % 7 === 0 ? '#f2c14e' : '#5b4a3e', c));
          k++;
        }
      }
      K.addTo(ctx, B.tiles, true);
      if (z) {
        const glow = new THREE.Mesh(K.box(16, 10, 1), K.basic('#ff5a4e', { opacity: 0.16, add: true }));
        K.place(glow, (z.s0 + z.s1) / 2, 0, 6, { scale: { x: 1, y: 1, z: Math.max(1, z.s1 - z.s0) } });
        K.addTo(ctx, glow, true);
        T.label(ctx, K.phrase(ctx.repo, 'bad debt cannot drain another district'), { s: z.s0 - 4, x: 8.8, y: 11.6, size: 0.75, keep: true, color: '#ff8a7a' });
      }
      T.label(ctx, K.phrase(ctx.repo, '5,492 asset slots'), { ds: 0.3, x: -8.8, y: 2.4, size: 0.8, keep: true });
      T.label(ctx, K.phrase(ctx.repo, '1,909 B each'), { ds: 0.3, x: -8.8, y: 1.2, size: 0.6, keep: true });
    },
  });

  // ==== 50 percolator-match: bid_ask ===============================================================================
  // Twice in the slot, bid and ask walls lock onto your x and arrive 1.2 s later 2.5 m either side (open air between
  // them): hold your line and both miss. Bid rounds down, ask rounds up.
  T.define('bid_ask', {
    phrases: ['9950', '10050'],
    enter(ctx) { ctx.local.locks = [1.0, 3.0]; ctx.local.k = 0; },
    update(ctx) {
      const L = ctx.local;
      if (L.k >= L.locks.length || ctx.time.tau < L.locks[L.k]) return;
      L.k++;
      const p = PF.player, C = PF.cfg.corridor;
      const s = p.s + 1.2 * p.vNominal;
      // the window is 2.5 m either side of your x; a committing ring near the walls stays inside it (fairness)
      let lo = p.x - 2.5, hi = p.x + 2.5;
      const pl = placed(ctx);
      if (pl) for (const g of pl.rings) if (g.commits !== false && Math.abs(g.s - s) < 10) { lo = Math.min(lo, g.x - 2.5); hi = Math.max(hi, g.x + 2.5); }
      lo = U.clamp(lo, C.xMin + 1, C.xMax - 6); hi = U.clamp(Math.max(hi, lo + 5), C.xMin + 6, C.xMax - 1);
      if (lo > C.xMin + 0.5) T.wall(ctx, { s, cols: 1, rows: 1, x0: C.xMin, x1: lo, y0: C.yMin, y1: C.yMax, open: 0, color: '#6fbf73', thickness: 0.6, cause: 'bid' });
      if (hi < C.xMax - 0.5) T.wall(ctx, { s, cols: 1, rows: 1, x0: hi, x1: C.xMax, y0: C.yMin, y1: C.yMax, open: 0, color: '#d8434f', thickness: 0.6, cause: 'ask' });
      T.label(ctx, K.phrase(ctx.repo, '9950'), { s: s - 1, x: (C.xMin + lo) / 2, y: 11.6, size: 0.9, color: '#6fbf73' });
      T.label(ctx, K.phrase(ctx.repo, '10050'), { s: s - 1, x: (hi + C.xMax) / 2, y: 11.6, size: 0.9, color: '#ff8a7a' });
      PF.audio.play('swap', { gain: -10, rate: 1.2 });
    },
  });

  // ==== 53 percolator-meta: month_gates ============================================================================
  // Six 30-day month gates hold its stars on short strands; any star still in a gate as you pass it is burned in a
  // puff (it never mints).
  const MONTHS = 6;
  T.define('month_gates', {
    phrases: ['It never mints. Unclaimed genesis allocations are burned.'],
    layout(L) {
      const out = L.basic();
      const n = L.repo.stars, sec = L.slot.seconds;
      const stars = [];
      for (let k = 0; k < n; k++) {
        const gi = Math.floor(k * MONTHS / n), first = Math.ceil(gi * n / MONTHS), j = k - first;
        const gds = 0.12 * sec + (0.8 * sec) * (gi + 0.5) / MONTHS;
        const x = [-3.5, 3.5][gi % 2], y = 6 + (gi % 3 - 1) * 1.6;
        stars.push({ ds: gds - 0.09 + j * 0.06, x, y: y + (j % 2 ? 0.25 : -0.25), strand: 'month' + gi, gate: gi });
      }
      out.stars = stars;
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const pl = placed(ctx);
      B.gates = [];
      const frames = [];
      for (let gi = 0; gi < MONTHS; gi++) {
        const ss = pl ? pl.stars.filter((g) => g.gate === gi) : [];
        if (!ss.length) continue;
        const s = ss.reduce((a, g) => a + g.s, 0) / ss.length, x = ss[0].x, y = ss[0].y;
        frames.push({ g: frameGeo('month:frame', 5.2, 4.6, 0.25), s, x, y, color: '#f2c14e' });
        B.gates.push({ gi, s, idx: pl.stars.map((g, k) => (g.gate === gi ? k : -1)).filter((k) => k >= 0) });
      }
      if (frames.length) K.worldMesh(ctx, frames, { emissive: '#f2c14e', k: 0.35 });
      T.label(ctx, K.phrase(ctx.repo, 'It never mints. Unclaimed genesis allocations are burned.'), { ds: 0.3, x: 9.0, y: 12.2, size: 0.7, keep: true, source: 'quote' });
    },
    enter(ctx) { ctx.local.passed = 0; },
    update(ctx) {
      const L = ctx.local, B = ctx.built;
      const hs = handles(ctx, 'stars'), pl = placed(ctx);
      while (L.passed < B.gates.length && PF.player.s > B.gates[L.passed].s + 6) {
        for (const k of B.gates[L.passed].idx) {
          const h = hs[k];
          if (h && h.alive !== false && !h.caught && pl) { const g = pl.stars[k]; PF.fx.burst(K.worldAt(g.s, g.x, g.y), 'smoke', 6, '#8d7a6c'); }
        }
        L.passed++;
      }
    },
  });

  // ==== 54 mcp: proposers ==========================================================================================
  // 16 proposer drones race ahead into its leader ring; 200 relay dots along the corridor edges light as you pass,
  // counted as attestations (the leader ring's 120 is the mark).
  const PROPOSERS = 16, RELAYS = 200;
  T.define('proposers', {
    phrases: ['Multiple Concurrent Proposers, not the Model Context Protocol', 'attestations'],
    build(ctx) {
      const B = ctx.built;
      const ring = firstRing(ctx);
      B.ring = ring ? { s: ring.s, x: ring.x, y: ring.y } : { s: ctx.sAt(2), x: 6.5, y: 6 };
      B.dots = new THREE.InstancedMesh(K.sphere(0.22, 0), K.basic('#ffffff'), RELAYS);
      B.dots.frustumCulled = false;
      const m = new THREE.Matrix4();
      B.dotS = new Float32Array(RELAYS);
      B.dim = PF.color('#5b6a70'); B.lit = PF.color('#ffd24a');
      const s0 = ctx.sAt(-1.0), len = B.ring.s - s0;
      for (let k = 0; k < RELAYS; k++) {
        const s = s0 + len * (k >> 1) / (RELAYS / 2 - 1);
        B.dotS[k] = s;
        PF.path.matrixAt(s, k % 2 ? 8.6 : -8.6, k % 4 < 2 ? 0.6 : 1.9, m);
        B.dots.setMatrixAt(k, m);
        B.dots.setColorAt(k, B.dim);
      }
      K.addTo(ctx, B.dots, true);
      B.drones = new THREE.InstancedMesh(K.geo('dart', () => { const g = new THREE.ConeGeometry(0.55, 1.6, 3, 1); g.rotateX(-Math.PI / 2); g.scale(1, 0.35, 1); return g; }), K.lambert('#c98d62', { emissive: '#c98d62', k: 0.3 }), PROPOSERS);
      B.drones.frustumCulled = false;
      K.addTo(ctx, B.drones, true);
      B.m = m;
      B.lit0 = -1;
      T.label(ctx, K.phrase(ctx.repo, 'Multiple Concurrent Proposers, not the Model Context Protocol'), { ds: 0.2, x: -9.0, y: 12.4, size: 0.65, keep: true, source: 'fact' });
    },
    enter(ctx) { ctx.local.att = 0; ctx.local.shown = -1; },
    update(ctx) {
      const L = ctx.local, B = ctx.built;
      let n = 0;
      for (let k = 0; k < RELAYS; k++) if (PF.player.s >= B.dotS[k]) n++;
      if (n !== L.att) { L.att = n; if (n % 10 === 0 || n === 120) ctx.readout(ctx.repo.name, K.phrase(ctx.repo, 'attestations') + ' ' + Math.min(n, 120) + ' / 120'); }
    },
    frame(ctx) {
      const B = ctx.built, L = ctx.local;
      const p = PF.player;
      if (L.att === undefined) return;          // not entered yet
      for (let k = 0; k < PROPOSERS; k++) {   // they race ahead and converge on the leader ring (cosmetic)
        const u = U.clamp((p.s - (B.ring.s - 160)) / 160, 0, 1);
        const lane = -7 + 14 * k / (PROPOSERS - 1);
        const s = U.lerp(p.s + 20 + (k % 4) * 6, B.ring.s - 2, u);
        const x = U.lerp(lane, B.ring.x, u * u), y = U.lerp(4 + (k % 3) * 2.5, B.ring.y, u * u);
        PF.path.matrixAt(s, x, y, B.m, { roll: Math.sin(PF.time.t * 4 + k) * 0.3 });
        B.drones.setMatrixAt(k, B.m);
      }
      B.drones.instanceMatrix.needsUpdate = true;
      if (L.att !== B.lit0) {
        B.lit0 = L.att;
        for (let k = 0; k < RELAYS; k++) B.dots.setColorAt(k, PF.player.s >= B.dotS[k] ? B.lit : B.dim);
        if (B.dots.instanceColor) B.dots.instanceColor.needsUpdate = true;
      }
    },
  });

  // ==== 57 percolator-lean: evil_matcher ===========================================================================
  // EvilMatcher, a test-only boss bug (24 HP), fires eight volleys, one per attack mode, at eight position pods; its
  // reach stops at the one pod delegated to it (blast radius). Volleys carry only the modes the research names.
  const MODES = ['over-filling', "breaking the taker's limit price", 'stale replay', 'bad return magic', 'a price at twice the mark', 'writing a read-only account', 'mode 7', 'mode 8'];
  T.define('evil_matcher', {
    phrases: MODES.concat(['EvilMatcher']),
    layout(L) {
      const out = L.basic();
      if (out.bugs.length) out.bugs[0] = Object.assign({}, out.bugs[0], { kind: 'boss', hp: 24, scale: 2.4, motion: Object.assign({}, out.bugs[0].motion || {}, { driftToPlayer: 0, vs: 0 }), evil: true });
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const side = K.anchor(ctx).side > 0 ? -1 : 1;
      B.pods = [];
      B.podMesh = new THREE.InstancedMesh(K.cyl(0.9, 0.9, 2.6, 10), K.lambert('#e9e2d2', { emissive: '#4fb3bf', k: 0.2 }), 8);
      B.podMesh.frustumCulled = false;
      const m = new THREE.Matrix4();
      B.ok = PF.color('#e9e2d2'); B.hit = PF.color('#ff5a4e');
      for (let k = 0; k < 8; k++) {
        const pd = { s: ctx.sAt(0.6 + 0.55 * k), x: side * 11.5, y: 3 };
        PF.path.matrixAt(pd.s, pd.x, pd.y, m);
        B.podMesh.setMatrixAt(k, m);
        B.podMesh.setColorAt(k, B.ok);
        B.pods.push(pd);
      }
      B.delegated = 5;
      K.addTo(ctx, B.podMesh, true);
      const pl = placed(ctx);
      const boss = pl && pl.bugs.find((g) => g.evil);
      B.boss = boss ? { s: boss.s, x: boss.x, y: boss.y } : { s: ctx.sAt(2.5), x: 0, y: 7 };
      T.label(ctx, K.phrase(ctx.repo, 'EvilMatcher'), { s: B.boss.s - 6, x: B.boss.x, y: B.boss.y + 3.4, size: 0.9, keep: true, color: '#ff8a7a' });
      B.a = new THREE.Vector3(); B.b = new THREE.Vector3();
      const bg = lineGeo([[B.a, B.b]]);
      K.own(ctx, () => bg.dispose(), true);
      B.beam = new THREE.Line(bg, K.lineMat('#ff6b7f'));
      B.beam.frustumCulled = false;
      B.beam.visible = false;
      K.addTo(ctx, B.beam, true);
    },
    enter(ctx) { ctx.local.v = -1; ctx.local.tag = null; },
    update(ctx) {
      const L = ctx.local, B = ctx.built;
      const v = Math.floor((ctx.time.tau - 0.4) / 0.55);
      if (v === L.v || v < 0 || v >= 8) { if (v >= 8 && L.tag) { L.tag.remove(); L.tag = null; } return; }
      L.v = v;
      if (L.tag && L.tag.remove) L.tag.remove();
      const pd = B.pods[v];
      L.tag = T.label(ctx, K.phrase(ctx.repo, MODES[v]), { s: pd.s, x: pd.x * 0.82, y: 6.4, size: 0.7, color: v === B.delegated ? '#ff8a7a' : '#fbf7ee' });
      for (let k = 0; k < 8; k++) B.podMesh.setColorAt(k, k === B.delegated && v >= B.delegated ? B.hit : B.ok);
      if (B.podMesh.instanceColor) B.podMesh.instanceColor.needsUpdate = true;
      PF.audio.play('attack', { gain: -12, rate: 1.1 });
    },
    frame(ctx) {
      const B = ctx.built, L = ctx.local;
      const on = L.v >= 0 && L.v < 8;
      B.beam.visible = on;
      if (!on) return;
      const pd = B.pods[Math.min(L.v, B.delegated)];   // its reach stops at the delegated pod
      PF.path.toWorld(B.boss.s, B.boss.x, B.boss.y, B.a);
      PF.path.toWorld(pd.s, pd.x, pd.y + 1, B.b);
      const a = B.beam.geometry.attributes.position;
      a.setXYZ(0, B.a.x, B.a.y, B.a.z); a.setXYZ(1, B.b.x, B.b.y, B.b.z);
      a.needsUpdate = true;
    },
  });

  // ==== 60 sbpf: jit_lever =========================================================================================
  // A three-way lever, SBPF_JIT_BACKEND = lean, lean-lazy or agave, as three lanes: the lever swings to the lane you
  // fly in; in lean-lazy, the floor blocks draw only where you fly.
  const BACKENDS = ['lean', 'lean-lazy', 'agave'];
  T.define('jit_lever', {
    phrases: ['SBPF_JIT_BACKEND'].concat(BACKENDS),
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      B.s0 = ctx.sAt(0.5); B.s1 = ctx.sAt(ctx.slot.seconds - 0.3);
      const lanes = [];
      for (let j = 0; j < 22; j++) for (let k = 0; k < 3; k++) lanes.push({ s: B.s0 + (B.s1 - B.s0) * j / 21, x: -5 + 5 * k, y: 0.2 });
      B.lane = lanes;
      B.blocks = new THREE.InstancedMesh(K.box(4.4, 0.25, 6.6), K.lambert('#ffffff', { emissive: '#3a3632', k: 0.2 }), lanes.length);
      B.blocks.frustumCulled = false;
      B.m = new THREE.Matrix4(); B.sc = new THREE.Matrix4();
      const c = new THREE.Color();
      lanes.forEach((g, i) => { PF.path.matrixAt(g.s, g.x, g.y, B.m); B.blocks.setMatrixAt(i, B.m); B.blocks.setColorAt(i, PF.colorInto(['#4fb3bf', '#7fe0d8', '#dea584'][i % 3], c)); });
      K.addTo(ctx, B.blocks, true);
      const lever = new THREE.Group();
      const base = new THREE.Mesh(K.box(3, 1.2, 3), K.lambert('#2f3437'));
      B.arm = new THREE.Mesh(K.box(0.4, 6, 0.4), K.lambert('#c98d62', { emissive: '#c98d62', k: 0.3 }));
      B.arm.geometry = K.geo('jit:arm', () => { const g = new THREE.BoxGeometry(0.4, 6, 0.4); g.translate(0, 3, 0); return g; });
      lever.add(base); lever.add(B.arm);
      K.place(lever, B.s0 - 8, -11, 0, { facing: 'back' });
      K.addTo(ctx, lever, true);
      T.label(ctx, K.phrase(r, 'SBPF_JIT_BACKEND'), { s: B.s0 - 8, x: -11, y: 8.4, size: 0.75, keep: true });
      BACKENDS.forEach((t, k) => T.label(ctx, K.phrase(r, t), { s: B.s0 + 4, x: -5 + 5 * k, y: 1.6, size: 0.8, keep: true, color: ['#4fb3bf', '#7fe0d8', '#dea584'][k] }));
      B.lazy = -1;
    },
    frame(ctx, dt) {
      const B = ctx.built, p = PF.player;
      const k = p.x < -2.5 ? 0 : p.x > 2.5 ? 2 : 1;
      B.arm.rotation.z = U.damp(B.arm.rotation.z, (1 - k) * 0.6, 8, dt);
      const lazy = k === 1 && p.s > B.s0 - 40 && p.s < B.s1 + 10;
      const key = lazy ? Math.floor(p.s / 6) : -1;
      if (key === B.lazy) return;
      B.lazy = key;
      B.lane.forEach((g, i) => {   // lean-lazy: only the blocks within reach of your line are drawn
        const show = !lazy || i % 3 !== 1 || (g.s > p.s - 12 && g.s < p.s + 30);
        PF.path.matrixAt(g.s, g.x, g.y, B.m);
        if (!show) B.m.multiply(B.sc.makeScale(0, 0, 0));
        B.blocks.setMatrixAt(i, B.m);
      });
      B.blocks.instanceMatrix.needsUpdate = true;
    },
  });

  // ==== 61 open-math-agents: qed_board =============================================================================
  // A wall of '?' tiles; agent drones lease tiles and renew every 0.5 s; threading its ring turns one '?' into '∎'.
  T.define('qed_board', {
    phrases: ['54,956 problems, 52,983 open', 'A proof checker, not a person, decides what counts.'],
    build(ctx) {
      const B = ctx.built;
      const ring = firstRing(ctx);
      B.s = ring ? ring.s + 10 : ctx.sAt(2.2);
      B.side = ring && ring.x > 0 ? -1 : 1;
      B.tiles = new THREE.InstancedMesh(K.box(1.5, 1.5, 0.3), K.lambert('#ffffff', { emissive: '#2f3437', k: 0.3 }), 96);
      B.tiles.frustumCulled = false;
      const m = new THREE.Matrix4(), off = new THREE.Matrix4();
      B.free = PF.color('#5b6a70'); B.leased = PF.color('#4fb3bf'); B.done = PF.color('#ffd24a');
      for (let k = 0; k < 96; k++) {
        PF.path.matrixAt(B.s, B.side * 12, 0, m, { facing: 'back', yaw: -B.side * 0.5 });
        m.multiply(off.makeTranslation(-9 + (k % 12) * 1.65, 1 + Math.floor(k / 12) * 1.65, 0));
        B.tiles.setMatrixAt(k, m);
        B.tiles.setColorAt(k, B.free);
      }
      K.addTo(ctx, B.tiles, true);
      B.rng = PF.rng(PF.seedFor(ctx.repo.name, 3));
      B.tick = -1;
      T.label(ctx, K.phrase(ctx.repo, '54,956 problems, 52,983 open'), { s: B.s, x: B.side * 12, y: 15.2, size: 0.8, keep: true, source: 'fact' });
      T.label(ctx, K.phrase(ctx.repo, 'A proof checker, not a person, decides what counts.'), { ds: 0.3, x: -B.side * 9, y: 12, size: 0.65, keep: true, source: 'quote' });
    },
    enter(ctx) { ctx.local.proved = -1; },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first) return;
        const L = ctx.local, B = ctx.built;
        L.proved = 41;
        L.mark = T.label(ctx, '∎', { s: B.s - 1, x: B.side * 12, y: 8, size: 1.6, color: '#ffd24a' });
      },
    },
    frame(ctx) {
      const B = ctx.built, L = ctx.local;
      const tick = Math.floor(PF.time.t / 0.5);   // leases renew every 0.5 s (cosmetic)
      if (tick === B.tick) return;
      B.tick = tick;
      for (let k = 0; k < 96; k++) B.tiles.setColorAt(k, k === L.proved ? B.done : B.rng.chance(0.25) ? B.leased : B.free);
      if (B.tiles.instanceColor) B.tiles.instanceColor.needsUpdate = true;
    },
  });

  // ==== 62 svm-antt: cpi_portal ====================================================================================
  // A certificate plane solidifies as you approach its portal; inside the portal a callee bug that touches one of your
  // wingmen aborts and vanishes instead of costing them.
  T.define('cpi_portal', {
    phrases: ["a CPI into another program cannot touch the caller's accounts"],
    build(ctx) {
      const B = ctx.built;
      B.s = ctx.sAt(0.45 * ctx.slot.seconds);
      B.plane = new THREE.Mesh(K.box(18, 12, 0.1), K.material('cpi:plane', () => new THREE.MeshBasicMaterial({ color: PF.color('#7fe0d8'), transparent: true, opacity: 0, depthWrite: false })));
      K.place(B.plane, B.s, 0, 6);
      K.addTo(ctx, B.plane, true);
      const ring = new THREE.Mesh(K.torus(6.2, 0.35, 40), K.lambert('#7fe0d8', { emissive: '#7fe0d8', k: 0.6 }));
      K.place(ring, B.s, 0, 6);
      K.addTo(ctx, ring, true);
      T.label(ctx, K.phrase(ctx.repo, "a CPI into another program cannot touch the caller's accounts"), { s: B.s - 6, x: 0, y: 13.4, size: 0.7, keep: true, source: 'quote' });
    },
    update(ctx) {
      const B = ctx.built;
      const p = PF.player;
      if (Math.abs(p.s - B.s) > 40 || !PF.bugs || typeof PF.bugs.forEachNear !== 'function') return;
      T.kit.companionsInto('keeper', cpiWing);
      if (cpiWing.length) PF.bugs.forEachNear(B.s, 40, cpiVisit);
    },
    frame(ctx) {
      const B = ctx.built;
      const d = B.s - PF.player.s;
      B.plane.material.opacity = d > 0 ? 0.32 * U.smoothstep(160, 20, d) : 0.32 * U.smoothstep(-40, 0, d);
    },
  });

  // the callee check of cpi_portal (one function, no closure per step)
  const cpiWing = [];
  function cpiVisit(bug) {
    if (!bug || bug.alive === false || bug.kind === 'boss') return;
    for (let i = 0; i < cpiWing.length; i++) {
      const c = cpiWing[i];
      if (Math.abs(c.s - bug.s) < 2.5 && Math.abs(c.x - bug.x) < 2.5 && Math.abs(c.y - bug.y) < 2.5) {
        PF.fx.burst(K.worldAt(bug.s, bug.x, bug.y), 'smoke', 8, '#7fe0d8');
        PF.bugs.damage(bug, 99, 'companion');
        return;
      }
    }
  }

  // ==== 63 percolator-rattle: vault ================================================================================
  // The final vault (vault_door model): 13 mirrored pods (its 13 ported Core instructions) flank a withdrawal-queue
  // door that swings open as you arrive, gold if your run has no holes and no axioms, else on its warning light.
  // ending.js prints the console at the tip; the ring's commit is a proof seal (PLAY).
  T.define('vault', {
    phrases: ['13 mirrored pods'],
    build(ctx) {
      const B = ctx.built;
      B.s = ctx.sAt(ctx.slot.seconds - 0.25);
      B.g = new THREE.Group();
      K.place(B.g, B.s, 0, -4.8, { facing: 'back', scale: 1.35 });
      K.addTo(ctx, B.g, true);
      B.holder = PF.assets.get('vault_door');
      B.g.add(B.holder);
      const pods = new THREE.InstancedMesh(K.geo('vault:pod', () => K.merge([{ g: K.cyl(0.9, 0.9, 3.2, 10), m: K.M4(0, 1.6, 0) }, { g: K.sphere(0.9, 1), m: K.M4(0, 3.2, 0) }])), K.lambert('#e9e2d2', { emissive: '#c9a25a', k: 0.15 }), 13);
      const m = new THREE.Matrix4();
      for (let k = 0; k < 13; k++) {   // mirrored 6 + 7
        const left = k < 6, j = left ? k : k - 6;
        PF.path.matrixAt(B.s - 20 - 14 * j, left ? -12 : 12, -2, m);
        pods.setMatrixAt(k, m);
      }
      pods.frustumCulled = false;
      K.addTo(ctx, pods, true);
      B.gold = K.basic(PF.data.constants.qedGold || '#ffd24a'); B.warn = K.basic('#fff1c1');
      B.clean = true;
      B.src = null;
      T.label(ctx, K.phrase(ctx.repo, '13 mirrored pods'), { s: B.s - 40, x: -12, y: 6.6, size: 0.75, keep: true });
    },
    frame(ctx, dt) {
      const B = ctx.built;
      const child = B.holder.children[0] || null;
      if (child !== B.src) { B.src = child; B.swing = B.holder.getObjectByName('swing'); B.glow = B.holder.getObjectByName('glow_seal'); }
      const d = (B.s - PF.player.s) / ctx.slot.v;
      if (d < 3 && PF.time.t - (B.vt || -1) > 0.25) {       // the run's verdict: PF.ending.vault() (HEROES-B), 4 times a second
        B.vt = PF.time.t;
        const v = PF.ending && typeof PF.ending.vault === 'function' ? PF.ending.vault() : null;
        const st = PF.run.state;
        B.clean = v ? !!v.gold : st.sorry.length === 0 && st.admitted.length === 0 && st.axioms.length === 0;
      }
      const u = U.smoothstep(1.4, 0.4, d);                     // it swings open in the last second before you
      if (B.swing) B.swing.rotation.y = -100 * Math.PI / 180 * u;
      const mat = B.clean ? B.gold : B.warn;
      if (B.glow && B.glow.isMesh) B.glow.material = mat;
      else if (B.glow && B.glow.children.length) for (const o of B.glow.children) if (o.isMesh) o.material = mat;
    },
  });

}());
