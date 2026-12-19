/* Proof of Flight · js/twists/early.js · owner TWISTS · 22 twists (eras I and II) · public API: none */
(function () {
  'use strict';
  // Every twist id of Table B for eras I and II. Each is defined with PF.twists.define (js/twists.js), which keeps
  // the basic layout unless the twist names a change, and releases what a pass makes on exit and reset. On-screen
  // words are listed in `phrases` and checked against the repo's Table B line (ARCHITECTURE 1.6) by selfTest.

  const T = PF.twists;
  const K = T.kit;
  const U = PF.util;
  const HALF_PI = Math.PI / 2;

  const nextSlot = (ctx) => (PF.layout.slots || [])[ctx.slot.index + 1] || null;
  const prevSlot = (ctx) => (PF.layout.slots || [])[ctx.slot.index - 1] || null;
  const placed = (ctx) => (PF.layout.placements || [])[ctx.slot.index] || null;
  const handles = (ctx, key) => (ctx.placed && Array.isArray(ctx.placed[key]) ? ctx.placed[key] : []);
  const firstRingS = (ctx, fallbackSec) => {
    const pl = placed(ctx);
    return pl && pl.rings.length ? pl.rings[0].s : ctx.sAt(fallbackSec);
  };

  // ==== 17 dcos-erlang-bootstrap: crane, and 18 tcp_metrics: vacuous ==========================================
  // The crane's ring sets the run flag `crane` (the game time of the thread; kept by checkpoints). Both twists
  // read the hoist from that flag, so the frame in the next slot tilts up on the crane's cable ("tilt-up": it lies
  // flat on the road, top edge toward the player, and is raised about its bottom bar).
  const HOIST_SEC = 2.2;
  const FRAME = { w: 18, h: 11, y0: 0.4, bar: 0.45, atSec: 1.5 };
  function hoist() {
    const st = PF.run.state;
    const t0 = st && st.flags ? Number(st.flags.crane) || 0 : 0;
    return t0 ? U.smoothstep(0, HOIST_SEC, PF.time.t - t0) : 0;
  }
  // the frame's top-centre in path space for a hoist u (0 flat, 1 upright), written into out {s, y}
  function frameTop(u, sF, out) {
    const a = (1 - u) * HALF_PI;
    out.s = sF - FRAME.h * Math.sin(a);
    out.y = FRAME.y0 + FRAME.h * Math.cos(a);
    return out;
  }

  // A procedural crane with the model's node names (ASSETS crane), used until WORLD's holder has a child.
  function craneFallback() {
    const root = new THREE.Group();
    const steel = K.lambert('#ffffff', { vc: true });
    const parts = [];
    for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) parts.push({ g: K.box(0.28, 24, 0.28), m: K.M4(x, 12, z), color: '#f4e3d0' });
    for (let k = 0; k < 8; k++) {
      const y = 1.5 + 3 * k;
      for (const [x, z, ry] of [[0, -1.1, 0], [0, 1.1, 0], [-1.1, 0, HALF_PI], [1.1, 0, HALF_PI]]) {
        parts.push({ g: K.box(0.16, 3.2, 0.16), m: K.M4(x, y, z, 0, ry, 0.72), color: '#e6d3bd' });
      }
    }
    const base = new THREE.Mesh(K.gradient(K.merge(parts, true), '#9a8a78', '#f4e3d0'), steel);
    base.name = 'base';
    root.add(base);
    const turret = new THREE.Group();
    turret.name = 'turret';
    turret.position.y = 24;
    root.add(turret);
    const tparts = [
      { g: K.box(2.6, 2.2, 2.6), m: K.M4(0, 0.6, 0), color: '#3a3632' },
      { g: K.box(1.0, 1.0, 18.5), m: K.M4(0, 1.6, -9.0), color: '#f4e3d0' },
      { g: K.box(0.9, 0.9, 6.5), m: K.M4(0, 1.6, 3.0), color: '#f4e3d0' },
      { g: K.box(2.2, 2.0, 1.8), m: K.M4(0, 1.0, 5.6), color: '#3a3632' },
      { g: K.box(0.18, 4.2, 0.18), m: K.M4(0, 3.6, 0), color: '#f4e3d0' },
    ];
    const tm = new THREE.Mesh(K.merge(tparts, true), steel);
    turret.add(tm);
    const trolley = new THREE.Group();
    trolley.name = 'trolley';
    trolley.position.set(0, 0.9, -16);
    turret.add(trolley);
    trolley.add(new THREE.Mesh(K.box(1.3, 0.6, 1.3), K.lambert('#3a3632')));
    const hook = new THREE.Group();
    hook.name = 'hook';
    hook.position.y = -4.5;
    trolley.add(hook);
    hook.add(new THREE.Mesh(K.box(0.7, 1.1, 0.7), K.lambert('#3a3632')));
    const sock = new THREE.Object3D();
    sock.name = 'socket_hook';
    sock.position.y = -0.7;
    hook.add(sock);
    const lamp = new THREE.Mesh(K.sphere(0.45, 1), K.basic('#ffd24a'));
    lamp.name = 'glow_lamp';
    lamp.position.set(0, 5.9, 0);
    turret.add(lamp);
    return root;
  }

  T.define('crane', {
    phrases: ['PACKAGE ?= tcp_metrics', 'urilib (circle.yml)'],
    build(ctx) {
      const B = ctx.built;
      const nx = nextSlot(ctx);
      B.sF = nx && nx.repo.twist === 'vacuous' ? nx.s0 + FRAME.atSec * nx.v : ctx.slot.s1;
      B.group = new THREE.Group();
      K.place(B.group, B.sF, 16, -4);
      K.addTo(ctx, B.group, true);
      B.holder = PF.assets.get('crane');
      B.group.add(B.holder);
      B.own = craneFallback();
      const own = B.own;
      K.own(ctx, () => own.traverse((o) => { if (o.geometry) o.geometry.dispose(); }), true);   // its merged parts are per build
      B.group.add(B.own);
      B.src = null;
      // the cable: hook to the frame's top bar (two points, rewritten each frame)
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      K.own(ctx, () => g.dispose(), true);   // built per pass of the window: free it with the build (no GPU leak per run)
      B.cable = new THREE.Line(g, K.lineMat('#3a3632'));
      B.cable.frustumCulled = false;
      B.cable.visible = false;
      K.addTo(ctx, B.cable, true);
      B.top = { s: 0, y: 0 };
      B.hookW = new THREE.Vector3();
      B.topW = new THREE.Vector3();
      B.signed = false;
    },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first || PF.run.state.flags.crane) return;
        PF.run.setFlag('crane', PF.time.t);
        PF.audio.play('rotate', { gain: -8 });
      },
    },
    frame(ctx, dt) {
      const B = ctx.built;
      const real = B.holder.children.length > 0;
      const src = real ? B.holder : B.own;
      B.own.visible = !real;
      if (src !== B.src || (real && B.holder.children[0] !== B.srcChild)) {
        B.src = src;
        B.srcChild = real ? B.holder.children[0] : null;
        B.turret = src.getObjectByName('turret');
        B.trolley = src.getObjectByName('trolley');
        B.hook = src.getObjectByName('hook');
        B.sock = src.getObjectByName('socket_hook') || B.hook;
        B.lamp = src.getObjectByName('glow_lamp');
      }
      const u = hoist();
      if (B.turret) B.turret.rotation.y = HALF_PI;          // the jib swings over the road
      if (B.trolley) B.trolley.position.z = -16;              // the trolley out at 16 m: over x 0
      if (B.hook && B.sock) {                                 // the hook reels in: its socket from 13.5 m down to the raised top bar
        const want = 13.5 - (13.5 - (FRAME.y0 + FRAME.h + 0.2)) * u;
        let y = -4;
        for (let n = B.sock; n && n !== B.group; n = n.parent) y += n.position.y;
        B.hook.position.y = U.clamp(B.hook.position.y + want - y, -14, -1);
      }
      if (B.lamp) B.lamp.visible = u > 0 && u < 1 ? Math.sin(PF.time.t * 12) > 0 : true;
      if (!B.signed && B.turret) {   // the sign on the jib (socket_banner) reads the PACKAGE label and urilib
        B.signed = true;
        B.group.updateMatrixWorld(true);
        const sock = src.getObjectByName('socket_banner');
        const at = new THREE.Vector3();
        if (sock) sock.getWorldPosition(at); else PF.path.toWorld(B.sF, 9, 17, at);
        const r = ctx.repo;
        T.label(ctx, K.phrase(r, 'PACKAGE ?= tcp_metrics'), { pos: at.clone().add(new THREE.Vector3(0, 1.9, 0)), size: 1.2, keep: true });
        T.label(ctx, K.phrase(r, 'urilib (circle.yml)'), { pos: at.clone().add(new THREE.Vector3(0, 0.4, 0)), size: 0.85, keep: true });
      }
      const live = u > 0;
      B.cable.visible = live;
      if (live && B.sock) {
        B.sock.getWorldPosition(B.hookW);
        frameTop(u, B.sF, B.top);
        PF.path.toWorld(B.top.s, 0, B.top.y, B.topW);
        const a = B.cable.geometry.attributes.position;
        a.setXYZ(0, B.hookW.x, B.hookW.y, B.hookW.z);
        a.setXYZ(1, B.topW.x, B.topW.y, B.topW.z);
        a.needsUpdate = true;
      }
    },
  });

  T.define('vacuous', {
    phrases: ['no commits, no files: 1 of 63, vacuous'],
    layout(L) { return K.emptyLayout(); },                    // no ring, no stars, no motes, no bugs: it commits itself
    build(ctx) {
      const B = ctx.built;
      B.sF = ctx.sAt(FRAME.atSec);
      const pivot = new THREE.Group();
      K.place(pivot, B.sF, 0, FRAME.y0);
      K.addTo(ctx, pivot, true);
      const tilt = B.tilt = new THREE.Group();
      pivot.add(tilt);
      const w = FRAME.w, h = FRAME.h, b = FRAME.bar;
      const g = K.geo('vacuous:frame', () => K.merge([
        { g: K.box(b, h, b), m: K.M4(-w / 2, h / 2, 0) }, { g: K.box(b, h, b), m: K.M4(w / 2, h / 2, 0) },
        { g: K.box(w + b, b, b), m: K.M4(0, h, 0) }, { g: K.box(w + b, b, b), m: K.M4(0, 0, 0) },
      ]));
      B.dim = K.lambert('#9aa3a8', { opacity: 0.55 });
      B.lit = K.lambert('#fff6d8', { emissive: '#ffd24a', k: 0.85 });
      B.mesh = new THREE.Mesh(g, B.dim);
      tilt.add(B.mesh);
      B.glow = new THREE.Mesh(K.geo('vacuous:glow', () => K.merge([
        { g: K.box(0.12, h, 0.12), m: K.M4(-w / 2, h / 2, -0.35) }, { g: K.box(0.12, h, 0.12), m: K.M4(w / 2, h / 2, -0.35) },
        { g: K.box(w, 0.12, 0.12), m: K.M4(0, h, -0.35) }])), K.basic('#ffd24a', { add: true }));
      tilt.add(B.glow);
      T.label(ctx, K.phrase(ctx.repo, 'no commits, no files: 1 of 63, vacuous'), { s: B.sF + 2, x: 0, y: FRAME.y0 + FRAME.h + 3.0, size: 1.1, keep: true, source: 'fact' });
      B.u = -1;
    },
    enter(ctx) { ctx.local.flashed = false; },
    update(ctx) {
      // the moment you fly through the raised frame: a gold burst (the commit itself is run.js's, on repo:enter)
      const L = ctx.local;
      if (!L.flashed && ctx.player.s >= ctx.built.sF && hoist() >= 1) {
        L.flashed = true;
        PF.fx.burst(PF.player.worldPos, 'confetti', 24, '#ffd24a');
      }
    },
    frame(ctx) {
      const B = ctx.built;
      const u = hoist();
      if (u === B.u) return;
      B.u = u;
      B.tilt.rotation.x = (1 - u) * HALF_PI;                 // flat (top edge toward the player) to upright
      B.mesh.material = u >= 0.98 ? B.lit : B.dim;
      B.glow.visible = u >= 0.98;
    },
  });

  // ==== 9 scala: hollow ===========================================================================================
  // The landmark is a dashed outline of the spiral tower (WORLD skips the solid family mesh for landmark 'hollow');
  // the ring is drawn as a dashed outline (ring flag `dashed`, PLAY) and still commits.
  T.define('hollow', {
    landmark: 'hollow',
    phrases: ['both main.scala files are 0 bytes', "build.sbt names the project 'empty'"],
    layout(L) {
      const out = L.basic();
      out.rings = K.shaped(L, 'rings', 'dashed', L.ringCount, {}).map((g) => Object.assign({}, g, { dashed: true }));
      return out;
    },
    build(ctx) {
      const a = K.anchor(ctx);
      const r = ctx.repo;
      K.hideLandmark(ctx);                                   // WORLD keeps the islet and the name tag
      const steps = [];
      for (let k = 0; k < 24; k++) {
        const th = k * (4 * Math.PI / 24);
        steps.push({ g: K.box(1.7, 0.28, 0.9), m: K.M4(Math.cos(th) * 2.1, 0.5 + k * 0.4, Math.sin(th) * 2.1, 0, -th, 0) });
      }
      steps.push({ g: K.cyl(1.05, 1.05, 10.2, 10), m: K.M4(0, 5.1, 0) });
      steps.push({ g: K.box(3.0, 0.3, 3.0), m: K.M4(0, 10.3, 0) });
      const tower = K.geo('hollow:tower', () => K.merge(steps));
      const hue = r.languageColor || '#d8434f';
      const h = T.prop(ctx, 'hollow', { s: a.s, x: a.x, y: -4, geometry: tower, dashed: true, dash: 0.45, gap: 0.3, color: hue, facing: 'back', yaw: -a.side * 0.26, keep: true });
      const ghost = new THREE.Mesh(tower, K.basic(hue, { opacity: 0.1 }));
      h.group.add(ghost);
      for (const o of h.group.children) o.scale.set(a.k, a.k * a.hy, a.k);
      T.label(ctx, K.phrase(r, 'both main.scala files are 0 bytes'), { s: a.s, x: a.x * 0.62, y: 12.4, size: 0.95, keep: true, source: 'fact' });
      T.label(ctx, K.phrase(r, "build.sbt names the project 'empty'"), { s: a.s, x: a.x * 0.62, y: 10.9, size: 0.85, keep: true, source: 'fact' });
    },
  });

  // ==== 12 distcc: compile_farm ===================================================================================
  // Three translucent ghost gliders join at the slot start and fire with you for 4 s at 2.6x (PF.guns does the
  // shooting: rateMul and extraShooters; the ghosts are the companions primitive).
  T.define('compile_farm', {
    phrases: ['three machines are 2.6 times faster than one'],
    build(ctx) {
      T.label(ctx, K.phrase(ctx.repo, 'three machines are 2.6 times faster than one'), { ds: 0.4, x: -9.2, y: 12.4, size: 1.0, keep: true, source: 'quote' });
    },
    enter(ctx) { ctx.local.joined = false; },
    update(ctx) {
      const L = ctx.local;
      if (L.joined || ctx.time.tau < 0) return;
      L.joined = true;
      T.companions(ctx, { count: 3, behaviour: 'fly', life: 4, color: '#f5f3ee', tag: 'compile_farm' });
      T.grant(ctx, 'fire', { rate: 2.6, shooters: 3, sec: 4 });
      PF.fx.burst(PF.player.worldPos, 'spark', 16, '#f5f3ee');
    },
  });

  // ==== 20 options: put_spread ====================================================================================
  // An arch over the first ring between an 85% and an 80% strike mark; the first commit grants the shield
  // (PF.run.grant('shield'): the next sorry within 30 s is absorbed). The bubble is drawn by twists.js.
  T.define('put_spread', {
    phrases: ['85%', '80%', 'Alg (0.85, 0.8) 300 0.001 0.55', 'put-spread shield'],
    build(ctx) {
      const r = ctx.repo;
      const s = firstRingS(ctx, 0.3 * ctx.slot.seconds);
      const pts = [];
      for (let k = 0; k <= 16; k++) { const u = k / 16; const x = -9.6 + 19.2 * u; pts.push(new THREE.Vector3(x, 13.6 * (1 - Math.pow(2 * u - 1, 2)), 0)); }
      const hue = r.languageColor || '#8f7ad6';
      const arch = new THREE.Mesh(K.geo('put_spread:arch', () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.32, 6, false)), K.lambert(hue, { emissive: hue, k: 0.45 }));
      const g = new THREE.Group();
      g.add(arch);
      const plate = K.box(1.6, 3.2, 0.3);
      for (const x of [-9.6, 9.6]) { const m = new THREE.Mesh(plate, K.lambert('#f5f1e6')); m.position.set(x, 3.0, 0); g.add(m); }
      K.place(g, s, 0, 0, { facing: 'back' });
      K.addTo(ctx, g, true);
      T.label(ctx, K.phrase(r, '85%'), { s: s - 1.2, x: -9.6, y: 5.6, size: 1.2, keep: true });
      T.label(ctx, K.phrase(r, '80%'), { s: s - 1.2, x: 9.6, y: 5.6, size: 1.2, keep: true });
      T.label(ctx, K.phrase(r, 'Alg (0.85, 0.8) 300 0.001 0.55'), { s, x: 0, y: 15.2, size: 0.9, keep: true, source: 'fact' });
    },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first) return;
        if (T.grant(ctx, 'shield')) PF.ui.toast(K.phrase(ctx.repo, 'put-spread shield'), { ms: 1200 });
      },
    },
  });

  // ==== 1 aeyakovenko.github.io: homepage_frame ====================================================================
  // A floating index.html browser frame around the run's first ring (fixed at the centre station), with three note
  // panels beside it titled as on his homepage.
  const NOTES = ['HOFs in CPP', 'counting args in CPP', 'compile time assert'];
  T.define('homepage_frame', {
    phrases: ['index.html'].concat(NOTES),
    build(ctx) {
      const r = ctx.repo;
      const ring = firstRingS(ctx, 1.5);
      const hue = r.languageColor || '#e8643c';
      const w = 15, h = 10.6, b = 0.28;
      const frame = K.geo('homepage:frame', () => K.merge([
        { g: K.box(b, h, b), m: K.M4(-w / 2, h / 2, 0), color: '#f5f1e6' }, { g: K.box(b, h, b), m: K.M4(w / 2, h / 2, 0), color: '#f5f1e6' },
        { g: K.box(w + b, b, b), m: K.M4(0, 0, 0), color: '#f5f1e6' },
        { g: K.box(w + b, 1.3, 0.4), m: K.M4(0, h, 0), color: hue },
        { g: K.sphere(0.24, 1), m: K.M4(-w / 2 + 0.7, h, -0.3), color: '#ff5a4e' }, { g: K.sphere(0.24, 1), m: K.M4(-w / 2 + 1.4, h, -0.3), color: '#ffd24a' },
        { g: K.sphere(0.24, 1), m: K.M4(-w / 2 + 2.1, h, -0.3), color: '#6fbf73' }], true));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(frame, K.lambert('#ffffff', { vc: true, emissive: '#3a3632', k: 0.15 })));
      K.place(g, ring + 6, 0, 0.6, { facing: 'back' });
      K.addTo(ctx, g, true);
      T.label(ctx, K.phrase(r, 'index.html'), { s: ring + 4.8, x: -2.6, y: h + 1.9, size: 0.8, keep: true, color: '#fbf7ee' });
      const panels = [];
      NOTES.forEach((t, k) => {
        const x = [-11.5, 0, 11.5][k], y = [7, 14.6, 7][k], s = ring + 14 + 8 * k;
        panels.push({ g: K.box(6.4, 2.4, 0.25), s, x, y, color: '#f5f1e6' });
        panels.push({ g: K.box(6.4, 0.45, 0.3), s, x, y: y + 0.98, color: hue });
        T.label(ctx, K.phrase(r, t), { s: s - 0.4, x, y: y - 0.25, size: 0.75, keep: true, color: '#f5f1e6' });
      });
      K.worldMesh(ctx, panels, { emissive: '#3a3632', k: 0.12 });
    },
  });

  // ==== 2 aws: first_vine ==========================================================================================
  // The first fork vine (WORLD draws the glass landmark, vine and stamp). Its one tight ring chimes going in (the
  // ring sound) and again coming out, a beat later: one request, one response.
  T.define('first_vine', {
    phrases: ['one request', 'one response'],
    build(ctx) {
      const pl = placed(ctx);
      const g = pl && pl.rings[0];
      const s = g ? g.s : ctx.sAt(1.6), x = g ? g.x : -6.5;
      T.label(ctx, K.phrase(ctx.repo, 'one request'), { s: s - 10, x: x - 3.2, y: 10.4, size: 0.8, keep: true });
      T.label(ctx, K.phrase(ctx.repo, 'one response'), { s: s + 8, x: x - 3.2, y: 10.4, size: 0.8, keep: true });
    },
    enter(ctx) { ctx.local.echo = 0; },
    on: { 'ring:thread'(ctx, p) { if (p.first) ctx.local.echo = PF.time.t + 0.28; } },
    update(ctx) {
      const L = ctx.local;
      if (L.echo && PF.time.t >= L.echo) {
        L.echo = 0;
        PF.audio.play('gate-b', { gain: -6, rate: 1.5 });
        PF.fx.burst(PF.player.worldPos, 'spark', 8, '#dfeef0');
      }
    },
  });

  // ==== 5 haste-compiler: js_trail =================================================================================
  // Haskell compiled to JavaScript: threading its ring turns the trail JavaScript yellow and the auto-fire into
  // Splash for 6 s (PF.guns.temp; a fork never changes the gun for good).
  T.define('js_trail', {
    phrases: ['Haskell compiled to JavaScript', 'Add support for 7.10.1'],
    build(ctx) {
      const pl = placed(ctx);
      const g = pl && pl.rings[0];
      const s = g ? g.s : ctx.sAt(1.6), x = g ? g.x : 6.5;
      T.label(ctx, K.phrase(ctx.repo, 'Haskell compiled to JavaScript'), { s: s - 12, x: x > 0 ? x + 2.6 : x - 2.6, y: 11.2, size: 0.85, keep: true, source: 'fact' });
      T.label(ctx, K.phrase(ctx.repo, 'Add support for 7.10.1'), { s: s + 6, x: x > 0 ? x + 3.0 : x - 3.0, y: 2.0, size: 0.7, keep: true, color: '#f2c14e' });
    },
    on: {
      'ring:thread'(ctx, p) {
        if (!p.first) return;
        const js = PF.data.languages.JavaScript;
        if (!js) return;
        T.grant(ctx, 'gun', { family: js.gun, sec: 6, trail: js.color });
        PF.fx.burst(PF.player.worldPos, 'confetti', 20, js.color);
      },
    },
  });

  // ==== 6 prep: dijkstra_path ======================================================================================
  // Ten node buoys joined by beams (graph.c's random 10-node graph): the six on the heap-driven Dijkstra path carry
  // its motes and light gold as you reach them; the Prim and Floyd-Warshall beams stay unlit (never called).
  function dijkstraNodes(L) {
    const v = L.slot.v, sec = L.slot.seconds;
    const rng = PF.rng(PF.seedFor(L.repo.name, 1) ^ 0x5bd1);
    const base = L.basic();
    const ring = base.rings[0] || { ds: 0.5 * sec, x: 0, y: 6 };
    const n = 6;
    const pathN = [];
    const d0 = 0.2 * sec, d1 = 0.85 * sec, step = (d1 - d0) / (n - 1);
    const kr = U.clamp(Math.round((ring.ds - d0) / step), 0, n - 1);
    for (let k = 0; k < n; k++) pathN.push({ ds: d0 + k * step, x: 0, y: 6 });
    pathN[kr] = { ds: ring.ds, x: ring.x, y: ring.y };
    for (let k = kr + 1; k < n; k++) { const a = pathN[k - 1], dt = pathN[k].ds - a.ds; pathN[k].x = U.clamp(a.x + rng.range(-1, 1) * 10 * dt * 0.7, -6, 6); pathN[k].y = U.clamp(a.y + rng.range(-1, 1) * 7 * dt * 0.7, 3, 9); }
    for (let k = kr - 1; k >= 0; k--) { const a = pathN[k + 1], dt = a.ds - pathN[k].ds; pathN[k].x = U.clamp(a.x + rng.range(-1, 1) * 10 * dt * 0.7, -6, 6); pathN[k].y = U.clamp(a.y + rng.range(-1, 1) * 7 * dt * 0.7, 3, 9); }
    const off = [];
    for (let k = 0; k < 4; k++) off.push({ ds: d0 + (k + 0.5) * (d1 - d0) / 4, x: (k % 2 ? 1 : -1) * rng.range(5, 7.5), y: rng.range(2.5, 10) });
    return { base, pathN, off };
  }
  T.define('dijkstra_path', {
    phrases: ['Dijkstra', 'Prim', 'Floyd-Warshall'],
    layout(L) {
      const { base, pathN } = dijkstraNodes(L);
      const n = L.repo.motes;
      base.motes = [];
      for (let k = 0; k < n; k++) { const g = pathN[Math.min(pathN.length - 1, Math.round(k * (pathN.length - 1) / Math.max(1, n - 1)))]; base.motes.push({ ds: g.ds + (n > pathN.length ? 0.04 * k : 0), x: g.x, y: g.y + 0.9 }); }
      return base;
    },
    build(ctx) {
      const B = ctx.built;
      const L = PF.layout.context(ctx.slot.index);
      const { pathN, off } = dijkstraNodes(L);
      const all = pathN.concat(off);
      B.nodes = all.map((g) => ({ s: ctx.sAt(g.ds), x: g.x, y: g.y }));
      B.n = pathN.length;
      B.buoys = new THREE.InstancedMesh(K.sphere(0.55, 1), K.lambert('#ffffff', { emissive: '#3a3632', k: 0.2 }), all.length);
      B.buoys.frustumCulled = false;
      const m = new THREE.Matrix4();
      B.gold = PF.color('#ffd24a'); B.grey = PF.color('#b9bfb6');
      B.nodes.forEach((g, k) => { PF.path.matrixAt(g.s, g.x, g.y, m); B.buoys.setMatrixAt(k, m); B.buoys.setColorAt(k, B.grey); });
      K.addTo(ctx, B.buoys, true);
      const w = new THREE.Vector3(), w2 = new THREE.Vector3();
      const seg = (list) => {
        const a = new Float32Array(list.length * 6);
        list.forEach(([i, j], k) => { const p = B.nodes[i], q = B.nodes[j]; PF.path.toWorld(p.s, p.x, p.y, w); PF.path.toWorld(q.s, q.x, q.y, w2); a.set([w.x, w.y, w.z, w2.x, w2.y, w2.z], 6 * k); });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(a, 3));
        return g;
      };
      const pathE = [], restE = [];
      for (let k = 1; k < B.n; k++) pathE.push([k - 1, k]);
      for (let k = 0; k < off.length; k++) { restE.push([B.n + k, Math.min(B.n - 1, k + 1)]); restE.push([B.n + k, Math.min(B.n - 1, k + 2)]); }
      restE.push([B.n, B.n + 2]); restE.push([B.n + 1, B.n + 3]);
      B.pathGeo = seg(pathE); B.restGeo = seg(restE);
      B.pathLine = new THREE.LineSegments(B.pathGeo, K.lineMat('#ffd24a'));
      B.restLine = new THREE.LineSegments(B.restGeo, K.lineMat('#8a8f8c', { opacity: 0.55 }));
      B.pathLine.frustumCulled = B.restLine.frustumCulled = false;
      B.pathLine.visible = false;
      K.addTo(ctx, B.pathLine, true); K.addTo(ctx, B.restLine, true);
      const r = ctx.repo;
      const o0 = B.nodes[B.n], o1 = B.nodes[B.n + 1];
      T.label(ctx, K.phrase(r, 'Prim'), { s: o0.s, x: o0.x, y: o0.y + 1.4, size: 0.7, keep: true, color: '#b9bfb6' });
      T.label(ctx, K.phrase(r, 'Floyd-Warshall'), { s: o1.s, x: o1.x, y: o1.y + 1.4, size: 0.7, keep: true, color: '#b9bfb6' });
      T.label(ctx, K.phrase(r, 'Dijkstra'), { s: B.nodes[0].s - 4, x: B.nodes[0].x, y: B.nodes[0].y + 2.0, size: 0.85, keep: true, color: '#ffd24a' });
      B.lit = -1;
    },
    frame(ctx) {
      const B = ctx.built;
      let lit = -1;
      for (let k = 0; k < B.n; k++) if (PF.player.s >= B.nodes[k].s - 45) lit = k;
      if (lit === B.lit) return;
      B.lit = lit;
      for (let k = 0; k < B.n; k++) B.buoys.setColorAt(k, k <= lit ? B.gold : B.grey);
      if (B.buoys.instanceColor) B.buoys.instanceColor.needsUpdate = true;
      B.pathLine.visible = lit >= 0;
      B.pathGeo.setDrawRange(0, Math.max(0, lit) * 2);
    },
    dispose(ctx) { if (ctx.built.pathGeo) { ctx.built.pathGeo.dispose(); ctx.built.restGeo.dispose(); } },
  });

  // ==== 7 scala-99: property_swarm =================================================================================
  // 22 harmless list-cubes (its ScalaCheck properties) tumble across the corridor: a shooting gallery, each pop
  // checks one property (a readout counts them), beside a sign of its commit messages.
  const PROPS_N = 22;
  T.define('property_swarm', {
    phrases: ['ScalaCheck', 'up to p13', 'up to p15', 'p17'],
    build(ctx) {
      const r = ctx.repo;
      const s = ctx.sAt(0.3);
      T.prop(ctx, 'panel', { s, x: -11.2, y: 8.6, w: 4.6, h: 4.4, color: '#f5f1e6', bar: r.languageColor || '#d8434f', facing: 'back', keep: true });
      ['up to p13', 'up to p15', 'p17'].forEach((t, k) => T.label(ctx, K.phrase(r, t), { s: s - 0.4, x: -11.2, y: 9.6 - 1.1 * k, size: 0.7, keep: true, color: '#f5f1e6' }));
    },
    enter(ctx) {
      const L = ctx.local;
      L.ids = new Set();
      L.popped = 0;
      L.spawned = false;
    },
    update(ctx) {
      const L = ctx.local;
      if (!L.spawned && ctx.time.tau >= -1.2) {
        L.spawned = true;
        const sec = ctx.slot.seconds;
        for (let k = 0; k < PROPS_N; k++) {
          const ds = 0.45 + (sec - 0.9) * k / (PROPS_N - 1);
          const lane = k % 2 ? 1 : -1, y = 3 + 6 * ((k * 7) % 11) / 10, ph = k * 0.7;
          const h = ctx.spawn.bug({ ds, x: lane * 5, y, kind: 'harmless', hp: 1, tint: '#ffb0bd',
            motion: { bobAmp: 0.3, bobHz: 1.1, driftToPlayer: 0, vs: 0, path: (tau, out) => { out.x = U.clamp(Math.sin(tau * 1.6 + ph) * 6.5, -7, 7); return out; } } });
          if (h && h.id) L.ids.add(h.id);
        }
      }
    },
    on: {
      'bug:pop'(ctx, p) {
        const L = ctx.local;
        if (!L.ids || !L.ids.has(p.id)) return;
        L.popped++;
        ctx.readout(ctx.repo.name, K.phrase(ctx.repo, 'ScalaCheck') + ' ' + L.popped + ' / ' + PROPS_N);
      },
    },
  });

  // ==== 8 mesos-edsl: orelse_rings =================================================================================
  // The big ring ('10 CPU, 2048 MB, uname -a') shuts 1 s before you arrive unless you are already lined up
  // (shrinkShut); its orElse fallback, a small '1 CPU, 128 MB' ring just behind, commits the repo if the big one
  // shut. No lane back.
  T.define('orelse_rings', {
    phrases: ['10 CPU, 2048 MB, uname -a', '1 CPU, 128 MB', 'no lane back'],
    layout(L) {
      const out = L.basic();
      const r = L.repo;
      out.rings = out.rings.map((g, k) => (k === 0 ? Object.assign({}, g, { shrinkShut: { ds: g.ds - 1.0, alignR: 1.25 * r.rings.radius }, label: K.phrase(r, '10 CPU, 2048 MB, uname -a') }) : g));
      const g = out.rings[0];
      if (g) out.rings.push({ ds: g.ds + 0.35, x: g.x, y: g.y, r: 1.6, kind: 'plain', commits: false, label: K.phrase(r, '1 CPU, 128 MB'), orElse: true });
      return out;
    },
    build(ctx) {
      const pl = placed(ctx);
      const g = pl && pl.rings[0];
      if (g) T.label(ctx, K.phrase(ctx.repo, 'no lane back'), { s: g.s + 30, x: g.x > 0 ? -8.6 : 8.6, y: 10.2, size: 0.75, keep: true });
    },
    enter(ctx) { ctx.local.prevS = PF.player.s; },
    update(ctx) {
      const L = ctx.local;
      const pl = placed(ctx);
      const p = PF.player;
      const g = pl && pl.rings.find((x) => x.orElse);
      if (g && L.prevS < g.s && p.s >= g.s && !PF.run.state.committed.has(ctx.repo.name)) {
        if (Math.hypot(p.x - g.x, p.y - g.y) <= (g.r || 1.6) + 0.35 && !(p.stunnedUntil > PF.time.t)) {
          PF.run.commit(ctx.repo);
          PF.audio.play('gate-c', { gain: -4 });
          PF.fx.burst(PF.player.worldPos, 'confetti', 16, ctx.repo.languageColor || '#d8434f');
        }
      }
      L.prevS = p.s;
    },
  });

  // ==== 10 scoogle: searchlight ====================================================================================
  // A search kiosk (port 8080) beside the road sweeps a searchlight over the corridor that settles on its ring, and
  // lights the three shelves it indexes as the beam crosses them.
  const SHELVES = ['ScalaCheck 1.13.0', 'cats 0.6.0', 'Mesos 0.28.1'];
  T.define('searchlight', {
    phrases: ['port 8080'].concat(SHELVES),
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const pl = placed(ctx);
      const ring = pl && pl.rings[0];
      B.ring = ring ? { s: ring.s, x: ring.x, y: ring.y } : { s: ctx.sAt(1.7), x: 0, y: 6 };
      B.kiosk = { s: B.ring.s - 26, x: -12.5, y: -1 };
      const parts = [{ g: K.box(3.2, 7, 2.4), s: B.kiosk.s, x: B.kiosk.x, y: B.kiosk.y + 3.5, color: '#2f3437' }];
      T.label(ctx, K.phrase(r, 'port 8080'), { s: B.kiosk.s, x: B.kiosk.x, y: 8.2, size: 0.8, keep: true, color: '#9fd0ff' });
      const cone = K.geo('searchlight:cone', () => { const g = new THREE.ConeGeometry(2.4, 1, 18, 1, true); g.translate(0, -0.5, 0); g.rotateX(-Math.PI / 2); return g; });
      B.beam = new THREE.Mesh(cone, K.basic('#fff6d8', { opacity: 0.22, add: true, side: true }));
      B.beam.frustumCulled = false;
      K.addTo(ctx, B.beam, true);
      B.from = new THREE.Vector3(); B.to = new THREE.Vector3();
      PF.path.toWorld(B.kiosk.s, B.kiosk.x, 6.5, B.from);
      B.beam.position.copy(B.from);
      B.shelves = SHELVES.map((t, k) => {
        const sh = { s: B.ring.s - 10 + 14 * k, x: 12.5, y: 2 + 1.2 * k };
        parts.push({ g: K.box(4.6, 0.4, 1.6), s: sh.s, x: sh.x, y: sh.y, color: '#6b4a35' });
        parts.push({ g: K.box(4.2, 1.2, 1.2), s: sh.s, x: sh.x, y: sh.y + 0.8, color: '#f5f1e6' });
        T.label(ctx, K.phrase(r, t), { s: sh.s, x: sh.x, y: sh.y + 2.3, size: 0.7, keep: true });
        return sh;
      });
      K.worldMesh(ctx, parts, { emissive: '#4a86c5', k: 0.12 });
      B.glow = new THREE.Mesh(K.box(4.5, 1.5, 1.5), K.basic('#ffd24a', { opacity: 0.55, add: true }));   // the lit shelf
      B.glow.matrixAutoUpdate = false;
      K.addTo(ctx, B.glow, true);
      B.lit = -1;
    },
    frame(ctx) {
      const B = ctx.built;
      const p = PF.player;
      const u = U.clamp((p.s - (B.ring.s - 160)) / 140, 0, 1);              // the sweep settles on the ring as you near it
      const k = Math.min(2, Math.floor((PF.time.t * 0.6) % 3));
      const sh = B.shelves[k];
      const settle = U.smoothstep(0.55, 1, u);
      const ts = U.lerp(sh.s, B.ring.s, settle), tx = U.lerp(sh.x, B.ring.x, settle), ty = U.lerp(sh.y, B.ring.y, settle);
      PF.path.toWorld(ts, tx, ty, B.to);
      B.beam.lookAt(B.to);
      B.beam.scale.set(1, 1, B.from.distanceTo(B.to));
      const lit = settle < 0.5 ? k : -1;
      B.glow.visible = lit >= 0;
      if (lit >= 0 && lit !== B.lit) { const sh = B.shelves[lit]; PF.path.matrixAt(sh.s, sh.x, sh.y + 0.8, B.glow.matrix); B.glow.matrixWorldNeedsUpdate = true; }
      B.lit = lit;
    },
  });

  // ==== 11 PrefixSumFramework: prefix_tree =========================================================================
  // A binary tree of 255 node lights over 1 to 128 (padded to a power of two, 2n-1 nodes) lies along the floor,
  // leaves first; as you fly over it the sums x + y flash up level by level to the root, where its 2 motes sit.
  const TREE_LEVELS = 8;
  T.define('prefix_tree', {
    phrases: ['255 node lights over 1 to 128', 'x + y'],
    layout(L) {
      const out = L.basic();
      const sec = L.slot.seconds;
      const root = { ds: 0.86 * sec, x: L.vineX ? L.vineX * 0.4 : 0, y: 5.2 };
      out.motes = out.motes.map((g, k) => ({ ds: root.ds + 0.05 * k, x: root.x + (k % 2 ? 0.8 : -0.8), y: root.y + 0.6 * (k % 3) }));
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const L = PF.layout.context(ctx.slot.index);
      const sRoot = ctx.sAt(0.86 * ctx.slot.seconds);
      const rootX = L.vineX ? L.vineX * 0.4 : 0;
      const total = (1 << TREE_LEVELS) - 1;     // 255
      B.nodes = new THREE.InstancedMesh(K.box(0.3, 0.2, 0.3), K.lambert('#ffffff', { emissive: '#ffd24a', k: 0.25 }), total);
      B.nodes.frustumCulled = false;
      const m = new THREE.Matrix4();
      const pts = [];
      B.level = new Int8Array(total);
      B.dim = PF.color('#6b5e4a'); B.lit = PF.color('#ffd24a');
      let i = 0;
      const posOf = [];
      for (let lv = 0; lv < TREE_LEVELS; lv++) {       // lv 0 = the root
        const count = 1 << lv;
        for (let k = 0; k < count; k++) {
          const x = rootX + (count === 1 ? 0 : (-7.4 + 14.8 * k / (count - 1)) * Math.min(1, lv / 5));
          const s = sRoot - 11 * lv;
          posOf.push({ s, x });
          PF.path.matrixAt(s, x, 0.35, m);
          B.nodes.setMatrixAt(i, m);
          B.nodes.setColorAt(i, B.dim);
          B.level[i] = lv;
          if (lv > 0) { const parent = (1 << (lv - 1)) - 1 + (k >> 1); pts.push(posOf[parent], posOf[i]); }
          i++;
        }
      }
      K.addTo(ctx, B.nodes, true);
      const a = new Float32Array(pts.length * 3);
      const w = new THREE.Vector3();
      pts.forEach((p, k) => { PF.path.toWorld(p.s, p.x, 0.3, w); a[3 * k] = w.x; a[3 * k + 1] = w.y; a[3 * k + 2] = w.z; });
      B.lineGeo = new THREE.BufferGeometry();
      B.lineGeo.setAttribute('position', new THREE.BufferAttribute(a, 3));
      const lines = new THREE.LineSegments(B.lineGeo, K.lineMat('#c98d62', { opacity: 0.6 }));
      lines.frustumCulled = false;
      K.addTo(ctx, lines, true);
      B.sRoot = sRoot;
      B.lit0 = -2;
      T.label(ctx, K.phrase(r, '255 node lights over 1 to 128'), { s: sRoot - 11 * (TREE_LEVELS - 1), x: -9.3, y: 4.0, size: 0.8, keep: true, source: 'fact' });
      T.label(ctx, K.phrase(r, 'x + y'), { s: sRoot, x: rootX, y: 2.4, size: 0.9, keep: true, color: '#ffd24a' });
    },
    frame(ctx) {
      const B = ctx.built;
      // the sums flash up from the leaves as you pass over each level (cosmetic)
      const lv = Math.floor((B.sRoot - PF.player.s) / 11);
      if (lv === B.lit0) return;
      B.lit0 = lv;
      for (let k = 0; k < B.level.length; k++) B.nodes.setColorAt(k, B.level[k] >= lv && B.level[k] <= lv + 1 ? B.lit : B.dim);
      if (B.nodes.instanceColor) B.nodes.instanceColor.needsUpdate = true;
    },
    dispose(ctx) { if (ctx.built.lineGeo) ctx.built.lineGeo.dispose(); },
  });

  // ==== 13 erlang99: nine_trials ===================================================================================
  // Nine small gates named for its nine functions; eight are open frames that carry its motes; the ninth, group, is
  // sealed (tested but not exported), a solid block to pass beside.
  const TRIALS = ['last', 'penultimate', 'nth', 'reverse', 'nelems', 'palindrome', 'flatten', 'compress', 'group'];
  const trialAt = (k, sec) => ({ ds: 0.3 + (sec - 0.75) * k / (TRIALS.length - 1), x: k % 2 ? 1.5 : -1.5, y: 6 });
  T.define('nine_trials', {
    phrases: TRIALS,
    layout(L) {
      const out = L.basic();
      const sec = L.slot.seconds;
      const n = L.repo.motes;
      if (n === TRIALS.length - 1) out.motes = TRIALS.slice(0, -1).map((t, k) => trialAt(k, sec));
      const g = trialAt(TRIALS.length - 1, sec);
      const ring = out.rings.find((q) => Math.abs(q.ds - g.ds) < 0.4);
      const x = ring ? (ring.x > 0 ? -4 : 4) : g.x;
      out.hazards = [{ ds: g.ds, shape: 'box', x, y: g.y, hx: 1.5, hy: 1.5, hs: 0.6, cause: 'gate', sealed: true }];
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const sec = ctx.slot.seconds;
      const f = 3.2, b = 0.22;
      const frame = K.geo('nine:frame', () => K.merge([
        { g: K.box(b, f, b), m: K.M4(-f / 2, 0, 0) }, { g: K.box(b, f, b), m: K.M4(f / 2, 0, 0) },
        { g: K.box(f + b, b, b), m: K.M4(0, f / 2, 0) }, { g: K.box(f + b, b, b), m: K.M4(0, -f / 2, 0) }]));
      const gates = new THREE.InstancedMesh(frame, K.lambert(r.languageColor || '#c64fa6', { emissive: r.languageColor || '#c64fa6', k: 0.35 }), TRIALS.length - 1);
      const m = new THREE.Matrix4();
      for (let k = 0; k < TRIALS.length - 1; k++) { const g = trialAt(k, sec); PF.path.matrixAt(ctx.sAt(g.ds), g.x, g.y, m); gates.setMatrixAt(k, m); }
      gates.frustumCulled = false;
      K.addTo(ctx, gates, true);
      const pl = placed(ctx);
      const hz = pl && pl.hazards.find((h) => h.sealed);
      if (hz) {
        const block = new THREE.Mesh(K.box(3.0, 3.0, 1.2), K.lambert('#3a3632', { emissive: r.languageColor || '#c64fa6', k: 0.15 }));
        K.place(block, hz.s, hz.x, hz.y);
        K.addTo(ctx, block, true);
      }
      TRIALS.forEach((t, k) => {
        const g = k < TRIALS.length - 1 ? trialAt(k, sec) : (hz ? { ds: (hz.s - ctx.slot.s0) / ctx.slot.v, x: hz.x, y: hz.y } : trialAt(k, sec));
        T.label(ctx, K.phrase(r, t), { ds: g.ds, x: g.x, y: g.y + 2.3, size: 0.6, keep: true, color: k === TRIALS.length - 1 ? '#ff8a7a' : '#fbf7ee' });
      });
    },
  });

  // ==== 14 gen_socket: socket_tunnel ==============================================================================
  // Five socket gates along its lane seal the moment you leave each one (the descriptor closes when the handle drops);
  // a sixth, netlink, on the far side is a short cut straight to the kernel: fly through it for a burst of speed.
  const SOCKETS = 5;
  T.define('socket_tunnel', {
    phrases: ['rsrc_sock_dtor', 'netlink'],
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const pl = placed(ctx);
      const ring = pl && pl.rings[0];
      const lx = ring ? ring.x : -6.5, ly = ring ? ring.y : 6;
      B.gates = [];
      const f = 5.2, b = 0.3;
      const frame = K.geo('socket:frame', () => K.merge([
        { g: K.box(b, f, b), m: K.M4(-f / 2, 0, 0) }, { g: K.box(b, f, b), m: K.M4(f / 2, 0, 0) },
        { g: K.box(f + b, b, b), m: K.M4(0, f / 2, 0) }, { g: K.box(f + b, b, b), m: K.M4(0, -f / 2, 0) }]));
      const frames = new THREE.InstancedMesh(frame, K.lambert('#c98d62', { emissive: '#c98d62', k: 0.3 }), SOCKETS);
      B.films = new THREE.InstancedMesh(K.box(f - 0.2, f - 0.2, 0.08), K.basic('#c98d62', { opacity: 0.45 }), SOCKETS);
      B.m = new THREE.Matrix4(); B.zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let k = 0; k < SOCKETS; k++) {
        const s = ctx.sAt(0.35 + 0.55 * k), x = U.clamp(lx * 0.85, -5.5, 5.5), y = ly;
        PF.path.matrixAt(s, x, y, B.m);
        frames.setMatrixAt(k, B.m);
        B.films.setMatrixAt(k, B.zero);
        B.gates.push({ s, x, y });
      }
      frames.frustumCulled = B.films.frustumCulled = false;
      K.addTo(ctx, frames, true); K.addTo(ctx, B.films, true);
      B.net = { s: ctx.sAt(0.35 + 0.55 * SOCKETS), x: -U.clamp(lx * 0.6, -4, 4) || 3.5, y: 6 };
      const ng = new THREE.Group();
      ng.add(new THREE.Mesh(frame, K.lambert('#7fe0d8', { emissive: '#7fe0d8', k: 0.6 })));
      K.place(ng, B.net.s, B.net.x, B.net.y);
      K.addTo(ctx, ng, true);
      T.label(ctx, K.phrase(r, 'rsrc_sock_dtor'), { s: B.gates[0].s, x: U.clamp(lx * 0.85, -5.5, 5.5), y: ly + 3.6, size: 0.7, keep: true });
      T.label(ctx, K.phrase(r, 'netlink'), { s: B.net.s, x: B.net.x, y: B.net.y + 3.6, size: 0.8, keep: true, color: '#7fe0d8' });
    },
    enter(ctx) {
      const L = ctx.local;
      L.prevS = PF.player.s;
      L.shut = 0;
      L.boost = false;
      const B = ctx.built;
      for (let k = 0; k < B.gates.length; k++) B.films.setMatrixAt(k, B.zero);
      B.films.instanceMatrix.needsUpdate = true;
    },
    update(ctx) {
      const L = ctx.local, B = ctx.built, p = PF.player;
      while (L.shut < B.gates.length && p.s >= B.gates[L.shut].s + 4) {   // you left it: it seals behind you
        const g = B.gates[L.shut];
        PF.path.matrixAt(g.s, g.x, g.y, B.m);
        B.films.setMatrixAt(L.shut, B.m);
        B.films.instanceMatrix.needsUpdate = true;
        PF.audio.play('miss', { gain: -7, rate: 0.7 });
        L.shut++;
      }
      const n = B.net;
      if (!L.boost && L.prevS < n.s && p.s >= n.s) {
        L.boost = true;
        if (Math.abs(p.x - n.x) <= 2.6 && Math.abs(p.y - n.y) <= 2.6) {
          if (typeof p.impulse === 'function') p.impulse(1.3, 1.2);
          PF.fx.burst(p.worldPos, 'spark', 14, '#7fe0d8');
        }
      }
      L.prevS = p.s;
    },
  });

  // ==== 15 dcos: conveyor ==========================================================================================
  // A build-and-release belt across the corridor carries three package crates; its ring rides the belt (the conveyor
  // ring pattern) and the pin label re-pins mid-segment, minuteman then navstar.
  const CRATES = ['Mesos', 'Marathon', 'AdminRouter'];
  T.define('conveyor', {
    phrases: CRATES.concat(['minuteman', 'navstar']),
    layout(L) {
      const out = L.basic();
      out.rings = K.shaped(L, 'rings', 'conveyor', L.ringCount, { amp: 4.5, hz: 0.22 });
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const pl = placed(ctx);
      B.ring = pl && pl.rings[0] ? pl.rings[0] : { s: ctx.sAt(1.7), x: 0, y: 6, path: null };
      const R = r.rings.radius;
      B.y = Math.max(1.2, B.ring.y - R - 1.2);
      const belt = new THREE.Group();
      belt.add(new THREE.Mesh(K.box(17, 0.5, 3.4), K.lambert('#3a3632')));
      const rollers = [];
      for (let k = 0; k < 9; k++) rollers.push({ g: K.cyl(0.32, 0.32, 3.6, 8), m: K.M4(-8 + 2 * k, -0.2, 0, Math.PI / 2, 0, 0) });
      belt.add(new THREE.Mesh(K.geo('conveyor:rollers', () => K.merge(rollers)), K.lambert('#c98d62')));
      K.place(belt, B.ring.s, 0, B.y - 0.3);
      K.addTo(ctx, belt, true);
      B.crateMesh = new THREE.InstancedMesh(K.box(2.2, 1.8, 2.2), K.lambert('#ffffff'), CRATES.length);
      B.crateMesh.frustumCulled = false;
      const cc = new THREE.Color();
      CRATES.forEach((t, k) => B.crateMesh.setColorAt(k, PF.colorInto(['#b98a5e', '#d9b08a', '#a9573f'][k], cc)));
      K.addTo(ctx, B.crateMesh, true);
      B.crates = CRATES.map((t, k) => ({ ph: k / 3 }));
      B.m = new THREE.Matrix4();
      B.out = { s: 0, x: 0, y: 0 };
      CRATES.forEach((t, k) => T.label(ctx, K.phrase(r, t), { s: B.ring.s - 3, x: -6 + 6 * k, y: B.y + 3.2, size: 0.65, keep: true }));
    },
    enter(ctx) { ctx.local.pin = null; ctx.local.which = -1; },
    update(ctx) {
      const L = ctx.local;
      const which = ctx.time.tau < 0.5 * ctx.slot.seconds ? 0 : 1;   // the pin re-pins mid-segment
      if (which !== L.which) {
        L.which = which;
        if (L.pin && L.pin.remove) L.pin.remove();
        L.pin = T.label(ctx, K.phrase(ctx.repo, which ? 'navstar' : 'minuteman'), { s: ctx.built.ring.s + 12, x: 9.4, y: 11.2, size: 0.9, color: which ? '#ffd24a' : '#fbf7ee' });
        if (which) PF.audio.play('tileland', { gain: -12, rate: 0.8 });
      }
    },
    frame(ctx) {
      const B = ctx.built;
      const tau = ctx.time.tau;
      B.crates.forEach((c, k) => {
        const u = ((tau * 0.22 + c.ph) % 1 + 1) % 1;
        PF.path.matrixAt(B.ring.s, -7 + 14 * u, B.y + 1.05, B.m);
        B.crateMesh.setMatrixAt(k, B.m);
      });
      B.crateMesh.instanceMatrix.needsUpdate = true;
    },
  });

  // ==== 16 weight-loss: sleep_fast =================================================================================
  // Two pickups from its README's sample output: sleep (-0.7369, the strongest loss) shrinks your hitbox 15% for the
  // rest of Cluster Canyon (a run-life zone to the era's end); nosleep (+0.6654) is one of its bugs.
  T.define('sleep_fast', {
    phrases: ['sleep (-0.7369, the strongest loss)', 'nosleep (+0.6654)'],
    layout(L) {
      const out = L.basic();
      if (out.bugs.length) out.bugs[0] = Object.assign({}, out.bugs[0], { nosleep: true });
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const pl = placed(ctx);
      const ring = pl && pl.rings[0];
      B.pick = { s: ctx.sAt(1.1), x: ring ? U.clamp(ring.x * 0.5, -4, 4) : 0, y: ring ? ring.y : 6 };
      B.orb = new THREE.Mesh(K.sphere(0.8, 2), K.lambert('#cfd8ff', { emissive: '#8fa8ff', k: 0.8 }));
      K.place(B.orb, B.pick.s, B.pick.x, B.pick.y);
      K.addTo(ctx, B.orb, true);
      T.label(ctx, K.phrase(r, 'sleep (-0.7369, the strongest loss)'), { s: B.pick.s, x: B.pick.x, y: B.pick.y + 1.8, size: 0.7, keep: true, color: '#cfd8ff' });
      const bug = pl && pl.bugs.find((g) => g.nosleep);
      if (bug) T.label(ctx, K.phrase(r, 'nosleep (+0.6654)'), { s: bug.s, x: bug.x, y: bug.y + 1.8, size: 0.7, keep: true, color: '#ff8a7a' });
    },
    enter(ctx) { ctx.local.got = false; ctx.built.orb.visible = true; },
    update(ctx) {
      const L = ctx.local, B = ctx.built, p = PF.player;
      if (L.got) return;
      if (Math.abs(p.s - B.pick.s) < 1.8 && Math.hypot(p.x - B.pick.x, p.y - B.pick.y) < 1.8) {
        L.got = true;
        B.orb.visible = false;
        const era = (PF.layout.eras || []).find((e) => e.id === ctx.slot.era);
        T.zone(ctx, { s0: p.s, s1: era ? era.s1 : ctx.slot.s1 + 2000, mods: { hitbox: 0.85 }, life: 'run' });
        PF.ui.toast(K.phrase(ctx.repo, 'sleep (-0.7369, the strongest loss)'), { ms: 1400 });
        PF.audio.play('pickup', { gain: -6, rate: 0.7 });
        PF.fx.burst(p.worldPos, 'spark', 16, '#cfd8ff');
      }
    },
  });

  // ==== 21 mesos: fork_vfork =======================================================================================
  // Two rings: fork() spawns an independent clone glider for 5 s; vfork() spawns it at once but freezes your streak
  // (no gains, no losses: a streakFrozen zone) until the clone exits.
  T.define('fork_vfork', {
    phrases: ['fork()', 'vfork()'],
    layout(L) {
      const out = L.basic();
      out.rings = out.rings.map((g, k) => Object.assign({}, g, { label: k === 0 ? 'fork()' : k === 1 ? 'vfork()' : g.label, call: k === 0 ? 'fork' : 'vfork' }));
      return out;
    },
    on: {
      'ring:thread'(ctx, p) {
        const pl = placed(ctx);
        const g = pl && pl.rings[Number.isFinite(p.ring) ? p.ring : 0];   // ring:thread's ring is its index in the slot
        if (!g || !g.call) return;
        T.companions(ctx, { count: 1, behaviour: 'fly', life: 5, color: '#f5f3ee', tag: 'fork_vfork' });
        if (g.call === 'vfork') {
          const sp = PF.player;
          T.zone(ctx, { s0: sp.s, s1: sp.s + 5 * sp.vNominal, mods: { streakFrozen: true }, life: 'run' });
          PF.ui.toast(K.phrase(ctx.repo, 'vfork()'), { ms: 1200 });
        } else PF.ui.toast(K.phrase(ctx.repo, 'fork()'), { ms: 1200 });
      },
    },
  });

  // ==== 22 corrode: transmute ======================================================================================
  // C to Rust: a grey C monolith across the road rusts into copper statement by statement as you pass, a copper gear
  // turning up at its top; a trace lantern hangs beside it (his Debug.Trace commits).
  const SLABS = 8;
  T.define('transmute', {
    phrases: ['C to Rust', 'Debug.Trace'],
    build(ctx) {
      const B = ctx.built;
      const r = ctx.repo;
      const side = -K.anchor(ctx).side;
      B.x = side * 12.5;
      B.s = ctx.sAt(0.55 * ctx.slot.seconds);
      const g = new THREE.Group();
      B.slabs = new THREE.InstancedMesh(K.box(4.2, 1.3, 2.2), K.lambert('#ffffff'), SLABS);
      const m = new THREE.Matrix4();
      B.grey = PF.color('#8c8c8c'); B.copper = PF.color('#c98d62');
      for (let k = 0; k < SLABS; k++) { m.makeTranslation(0, 0.7 + 1.45 * k, 0); B.slabs.setMatrixAt(k, m); B.slabs.setColorAt(k, B.grey); }
      g.add(B.slabs);
      const teeth = [];
      for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; teeth.push({ g: K.box(0.6, 0.7, 0.5), m: K.M4(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0, 0, 0, a) }); }
      teeth.push({ g: K.torus(1.6, 0.35, 20), m: K.M4(0, 0, 0) });
      B.gear = new THREE.Mesh(K.geo('transmute:gear', () => K.merge(teeth)), K.lambert('#c98d62', { emissive: '#c47a45', k: 0.4 }));
      B.gear.position.y = 0.7 + 1.45 * SLABS + 1.8;
      B.gear.scale.setScalar(0.01);
      g.add(B.gear);
      K.place(g, B.s, B.x, -3, { facing: 'back' });
      K.addTo(ctx, g, true);
      const lantern = new THREE.Mesh(K.sphere(0.6, 1), K.basic('#ffd89a'));
      K.place(lantern, B.s - 14, B.x * 0.75, 7);
      K.addTo(ctx, lantern, true);
      T.label(ctx, K.phrase(r, 'C to Rust'), { s: B.s, x: B.x, y: 15.6, size: 1.0, keep: true });
      T.label(ctx, K.phrase(r, 'Debug.Trace'), { s: B.s - 14, x: B.x * 0.75, y: 8.4, size: 0.7, keep: true, color: '#ffd89a' });
      B.done = -1;
    },
    frame(ctx, dt) {
      const B = ctx.built;
      const u = U.clamp((PF.player.s - (B.s - 120)) / 130, 0, 1);   // statement by statement as you pass
      const done = Math.floor(u * SLABS);
      if (done !== B.done) {
        B.done = done;
        for (let k = 0; k < SLABS; k++) B.slabs.setColorAt(k, k < done ? B.copper : B.grey);
        if (B.slabs.instanceColor) B.slabs.instanceColor.needsUpdate = true;
      }
      const gk = U.smoothstep(0.85, 1, u);
      B.gear.scale.setScalar(Math.max(0.01, gk));
      B.gear.rotation.z += dt * 0.8 * gk;
    },
  });

  // ==== 23 keras-rl: rival_dqn =====================================================================================
  // A rival DQN drone races you through the segment: clumsy at first, it keeps its step count between runs (PF.save
  // 'rival', his start_step change), so it starts sharper every replay.
  T.define('rival_dqn', {
    phrases: ['so you can watch it learn. How cool is that?', 'start_step'],
    build(ctx) {
      T.label(ctx, K.phrase(ctx.repo, 'so you can watch it learn. How cool is that?'), { ds: 0.3, x: 9.4, y: 12.4, size: 0.75, keep: true, source: 'quote' });
    },
    enter(ctx) {
      const L = ctx.local;
      const saved = PF.save.get('rival');
      L.steps = saved && Number.isFinite(saved.steps) ? saved.steps : 0;
      L.skill = U.clamp(0.82 + 0.05 * Math.log2(1 + L.steps / 500), 0.82, 1.08);
      L.saved = false;
      L.drone = null;
      L.label = T.label(ctx, K.phrase(ctx.repo, 'start_step') + ' ' + U.fmtInt(L.steps), { ds: 0.9, x: -9.4, y: 11.6, size: 0.75, color: '#ffd24a' });
    },
    update(ctx) {
      const L = ctx.local;
      const pl = placed(ctx);
      if (!L.drone && ctx.time.tau >= -1.0) {
        const rings = pl ? pl.rings : [];
        const wob = 4 * (1.1 - L.skill);
        const data = {
          x: 0, y: 6,
          aim(c) {   // the racing line through its rings, with a wobble that shrinks as it learns
            const g = rings.find((q) => q.s > c.s) || rings[rings.length - 1];
            const tx = g ? g.x : 0, ty = g ? g.y : 6;
            data.x = U.clamp(tx + wob * Math.sin(c.age * 2.3), -7.5, 7.5);
            data.y = U.clamp(ty + 0.5 * wob * Math.sin(c.age * 3.1), 1.5, 10.5);
          },
        };
        L.drone = T.companions(ctx, { count: 1, behaviour: 'rival', life: 'segment', speed: L.skill, color: '#4a86c5', tag: 'rival', data })[0] || null;
        if (L.drone) { L.drone.s = PF.player.s + 6; L.drone.x = -3; L.drone.y = 7; }
      }
      if (!L.saved && ctx.time.tau >= ctx.slot.seconds) {
        L.saved = true;
        PF.save.set('rival', { steps: L.steps + Math.round(ctx.slot.seconds / PF.cfg.STEP) });
      }
    },
  });

  // ==== 24 websocket: ping_pong ====================================================================================
  // A hub tower beside its tunnel ring pings every 0.54 s down a tether to the ring (54 s ping, 60 s pong wait, at
  // 1/100 time); a ping you answer (inside the tether's reach when it lands) lights the ring's tether gold.
  T.define('ping_pong', {
    phrases: ['54 s ping, 60 s pong wait, at 1/100 time'],
    layout(L) {   // its first ring stays open only if you answered the last ping before it (within the tether's reach)
      const out = L.basic();
      out.rings = out.rings.map((g, k) => (k === 0 ? Object.assign({}, g, { shrinkShut: { ds: g.ds - 0.54, alignR: 4 } }) : g));
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const pl = placed(ctx);
      const ring = pl && pl.rings[0];
      B.ring = ring ? { s: ring.s, x: ring.x, y: ring.y } : { s: ctx.sAt(1.8), x: -6.5, y: 6 };
      B.hub = { s: B.ring.s - 8, x: B.ring.x < 0 ? -15 : 15, y: -4 };
      const tower = new THREE.Group();
      tower.add(new THREE.Mesh(K.cyl(0.9, 1.6, 18, 8), K.lambert('#3fb8d6', { emissive: '#3fb8d6', k: 0.25 })));
      tower.children[0].position.y = 9;
      const top = new THREE.Mesh(K.sphere(1.3, 1), K.basic('#dff8ff'));
      top.position.y = 18.5;
      tower.add(top);
      K.place(tower, B.hub.s, B.hub.x, B.hub.y);
      K.addTo(ctx, tower, true);
      B.a = new THREE.Vector3(); B.b = new THREE.Vector3();
      PF.path.toWorld(B.hub.s, B.hub.x, B.hub.y + 18.5, B.a);
      PF.path.toWorld(B.ring.s, B.ring.x, B.ring.y, B.b);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([B.a.x, B.a.y, B.a.z, B.b.x, B.b.y, B.b.z]), 3));
      B.tetherGeo = g;
      B.tether = new THREE.Line(g, K.lineMat('#3fb8d6'));
      B.tetherGold = K.lineMat('#ffd24a');
      B.tetherBlue = B.tether.material;
      B.tether.frustumCulled = false;
      K.addTo(ctx, B.tether, true);
      B.pulse = new THREE.Mesh(K.sphere(0.45, 1), K.basic('#dff8ff'));
      K.addTo(ctx, B.pulse, true);
      T.label(ctx, K.phrase(ctx.repo, '54 s ping, 60 s pong wait, at 1/100 time'), { s: B.hub.s, x: B.hub.x * 0.7, y: 15.5, size: 0.75, keep: true, source: 'fact' });
    },
    enter(ctx) { ctx.local.k = -1; ctx.local.answered = false; },
    update(ctx) {
      const L = ctx.local, B = ctx.built, p = PF.player;
      const k = Math.floor(PF.time.t / 0.54);                          // a ping every 0.54 s (cosmetic answer)
      if (k !== L.k) {
        L.k = k;
        L.answered = Math.abs(p.x - B.ring.x) <= 4 && p.s > B.ring.s - 140 && p.s < B.ring.s + 10;
        if (L.answered && p.s > B.ring.s - 140) PF.audio.play('tick', { gain: -14, rate: 1.4 });
      }
    },
    frame(ctx) {
      const B = ctx.built, L = ctx.local;
      const u = (PF.time.t % 0.54) / 0.54;
      B.pulse.position.lerpVectors(B.a, B.b, u);
      B.tether.material = L.answered ? B.tetherGold : B.tetherBlue;
    },
    dispose(ctx) { if (ctx.built.tetherGeo) ctx.built.tetherGeo.dispose(); },
  });

  // ==== 25 rust-brotli: no_stdlib ==================================================================================
  // Accordion: bellows squeeze the corridor to half width for 1.5 s (box hazards either side of an 8 m window
  // around its ring lane), then spring back; a star or mote caught inside the squeeze counts double.
  const SQUEEZE = { ds: 1.1, sec: 1.5, w: 8 };
  T.define('no_stdlib', {
    phrases: ['a decompressor that optionally avoids the stdlib'],
    layout(L) {
      const out = L.basic();
      const ring = out.rings[0];
      const cx = U.clamp((ring ? ring.x : 0) * 0.6, -4, 4);
      const hl = SQUEEZE.sec * L.slot.v / 2, dsMid = SQUEEZE.ds + SQUEEZE.sec / 2;
      const C = PF.cfg.corridor;
      const left = cx - SQUEEZE.w / 2, right = cx + SQUEEZE.w / 2;
      out.hazards = [];
      if (left > C.xMin + 0.5) out.hazards.push({ ds: dsMid, shape: 'box', x: (C.xMin - 1 + left) / 2, y: 6, hx: (left - C.xMin + 1) / 2, hy: 6, hs: hl, cause: 'bellows', squeeze: true });
      if (right < C.xMax - 0.5) out.hazards.push({ ds: dsMid, shape: 'box', x: (right + C.xMax + 1) / 2, y: 6, hx: (C.xMax + 1 - right) / 2, hy: 6, hs: hl, cause: 'bellows', squeeze: true });
      // keep the slot's pickups and bugs out of the bellows
      const inside = (g) => g.ds < SQUEEZE.ds - 0.15 || g.ds > SQUEEZE.ds + SQUEEZE.sec + 0.15 || (g.x > left + 1 && g.x < right - 1);
      out.bugs = out.bugs.map((g) => (inside(g) ? g : Object.assign({}, g, { x: U.clamp(g.x, left + 1.2, right - 1.2) })));
      out.stars = out.stars.map((g) => (inside(g) ? g : Object.assign({}, g, { x: U.clamp(g.x, left + 1.2, right - 1.2) })));
      return out;
    },
    selfTest(L) {
      const out = [];
      const pl = this.layout(L);
      for (const g of pl.rings) for (const h of pl.hazards) {
        if (Math.abs(g.ds - h.ds) * L.slot.v < h.hs + 1 && Math.abs(g.x - h.x) - h.hx < PF.cfg.hit.r + 0.35) out.push({ code: 'twist:reach', msg: 'a ring sits inside the no_stdlib bellows' });
      }
      return out;
    },
    build(ctx) {
      const B = ctx.built;
      const pl = placed(ctx);
      B.haz = pl ? pl.hazards.filter((h) => h.squeeze) : [];
      B.folds = [];
      for (const h of B.haz) {
        const n = 10;
        const parts = [];
        for (let k = 0; k < n; k++) parts.push({ g: K.box(2 * h.hx, 11.5, 0.5), m: K.M4(0, 0, -h.hs + (2 * h.hs) * (k + 0.5) / n, 0, (k % 2 ? 1 : -1) * 0.5, 0) });
        const fg = K.merge(parts);
        K.own(ctx, () => fg.dispose(), true);
        const m = new THREE.Mesh(fg, K.lambert('#dfeef0', { opacity: 0.55, emissive: '#dea584', k: 0.25 }));
        const g = new THREE.Group();
        g.add(m);
        K.place(g, h.s, h.x, 5.75);
        K.addTo(ctx, g, true);
        B.folds.push(m);
      }
      T.label(ctx, K.phrase(ctx.repo, 'a decompressor that optionally avoids the stdlib'), { ds: SQUEEZE.ds - 0.4, x: 0, y: 13.2, size: 0.8, keep: true, source: 'fact' });
    },
    on: {
      'star:catch'(ctx) { if (inSqueeze(ctx)) PF.run.award('double', PF.cfg.points.star); },
      'mote:catch'(ctx, p) { if (p.kind === 'mote' && inSqueeze(ctx)) PF.run.award('double', PF.cfg.points.mote); },
    },
    frame(ctx) {
      const tau = ctx.time.tau;
      const k = 1 + 0.08 * Math.sin(tau * 9);              // the bellows breathe
      for (const m of ctx.built.folds) m.scale.set(1, 1, k);
    },
  });
  function inSqueeze(ctx) { const t = ctx.time.tau; return t >= SQUEEZE.ds && t <= SQUEEZE.ds + SQUEEZE.sec; }

}());
