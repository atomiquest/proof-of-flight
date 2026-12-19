/* Proof of Flight · js/heroes/percolator.js · owner HEROES-B · the slab, the galaxy and the fork shower (GAME_DESIGN 9.8) · public API: none */
(function () {
  'use strict';
  // percolator: a zero-copy perpetual-futures risk engine, verified piece by piece (README proof status
  // 2026-11-25: 435 of 826 pieces done). The road makes one full helix (radius about 109 m, +40 m) around the
  // slab; its face shows the 826 pieces as cells. The repo's 573 stars ride two crossing spiral arms through
  // the corridor (two ridable strands, 2.4 m apart); the disc goes on beyond the road as cosmetic points. 190
  // fork threads leave the crown, and the first ring threaded rains 190 mini-slabs (cosmetic).
  // Success: 120 or more of its stars caught; the quote is then shown.

  const ID = 'percolator';
  const SEC = 18;
  const HELIX = { at: 1.0, len: 14.0, degrees: 360, climb: 40 };
  const RINGS = [3.0, 4.5, 6.0, 7.5, 9.0, 10.5, 12.0, 13.5];       // every 1.5 s along the helix
  const STAR_GAP = 2.4;                                            // metres between stars on an arm
  const ARM_T0 = 1.05;                                             // the arms start just inside the helix
  const NEED = 120;                                                // success: stars caught
  const CELLS = { cols: 14, rows: 59, aristotle: 215, kani: 141, local: 79 };   // 826 pieces, 435 lit
  const CELL_HEX = { aristotle: '#f2c14e', kani: '#5fb3a8', local: '#ece4d2', open: '#4a3a30' };
  const LABEL = '435 of 826 pieces done, 0 of 89 charter invariants closed (README, 2026-11-25)';
  const FACE = { tl: [15.6, 58, -3.2], br: [-15.6, 6, -3.2], threads: [0, 75.4, 0] };   // percolator_slab sockets
  const SLAB_SINK = 22;                                            // the slab's base sits 22 m under the helix start
  const DISC = { r0: 70, r1: 150, gap0: 96, gap1: 122, thick: 12, points: 2600 };
  const DEG = Math.PI / 180;

  // ---- the two arms (pure): progress seconds tau -> path-space x, y ---------------------------------------------
  // They cross like a double helix and drift at most 1.9 m/s sideways (the design allows 3 m/s).
  function arm(k, tau, out) {
    const ph = k ? Math.PI : 0;
    out.x = (k ? 2.6 : -2.6) + 3.4 * Math.sin(0.55 * tau + ph);
    out.y = 6 + 2.6 * Math.sin(0.8 * tau + ph + 0.7);
    return out;
  }
  const reach = (a, b, dt) => Math.abs(b.x - a.x) / 14 + Math.abs(b.y - a.y) / 11 <= 0.8 * dt;   // GAME_DESIGN 4.3
  const r2 = (x) => Math.round(x * 100) / 100;

  function layout(L) {
    const r = L.repo, v = L.slot.v;
    const p = { x: 0, y: 0 };
    const stars = [];
    const n0 = Math.ceil(r.stars / 2);
    for (let k = 0; k < 2; k++) {
      const n = k ? r.stars - n0 : n0;
      for (let i = 0; i < n; i++) {
        const tau = ARM_T0 + (i * STAR_GAP + k * STAR_GAP / 2) / v;
        arm(k, tau, p);
        stars.push({ ds: tau, x: r2(p.x), y: r2(p.y), strand: 'percolator:arm' + k });
      }
    }
    const rings = [];
    let prev = null;
    RINGS.forEach((tau, i) => {
      let a = arm(i % 2, tau, { x: 0, y: 0 });
      if (prev && !reach(prev, a, tau - prev.ds)) a = arm(1 - (i % 2), tau, { x: 0, y: 0 });
      const ring = { ds: tau, x: r2(PF.util.clamp(a.x, -6.5, 6.5)), y: r2(PF.util.clamp(a.y, 3, 9)) };
      rings.push(ring);
      prev = ring;
    });
    const motes = [];
    for (let i = 0; i < RINGS.length && motes.length < r.motes; i++) {
      for (const lead of [0.5, 0.25]) {
        if (motes.length >= r.motes) break;
        const tau = RINGS[i] - lead;
        const g = rings[i];
        motes.push({ ds: tau, x: g.x, y: r2(PF.util.clamp(g.y - 1.2, 1.5, 10.5)) });
      }
    }
    for (let i = 0; motes.length < r.motes; i++) motes.push({ ds: r2(15.4 + 0.36 * i), x: 0, y: 6 });
    const bugs = [];
    for (let j = 0; j < r.bugs; j++) {
      const tau = 2.1 + (12.4 * j) / Math.max(1, r.bugs - 1);
      arm(j % 2, tau, p);
      bugs.push({ ds: r2(tau), x: r2(PF.util.clamp(p.x, -7, 7)), y: r2(PF.util.clamp(p.y + 2.2, 2, 10.5)) });
    }
    return {
      rings, stars, motes, bugs, walls: [], hazards: [], zones: [], wells: [],
      labels: [{ ds: 1.6, x: 11, y: 13, text: LABEL, source: 'fact' }],
    };
  }

  // ---- build: the slab, its 826 cells, the crown threads, the disc and the shower (once, at boot, hidden) -------
  function helixCentre(ctx, out) {
    const v = new THREE.Vector3();
    const s0 = ctx.sAt(HELIX.at), s1 = ctx.sAt(HELIX.at + HELIX.len);
    let x = 0, z = 0, n = 0, yMin = Infinity;
    for (let s = s0; s <= s1; s += 3) { ctx.path.toWorld(s, 0, 0, v); x += v.x; z += v.z; n++; yMin = Math.min(yMin, v.y); }
    out.set(x / n, yMin - SLAB_SINK, z / n);
    return out;
  }

  function socket(holder, name, fallback, out) {
    const node = holder && holder.getObjectByName(name);
    if (node) {
      node.updateWorldMatrix(true, false);
      out.setFromMatrixPosition(node.matrixWorld);
      holder.worldToLocal(out);
    } else out.set(fallback[0], fallback[1], fallback[2]);
    return out;
  }

  function buildCells(ctx, B, rng) {
    const n = CELLS.cols * CELLS.rows;
    const kinds = new Array(n).fill('open');
    const order = rng.shuffle(Array.from({ length: n }, (_, i) => i));
    let k = 0;
    for (const kind of ['aristotle', 'kani', 'local']) for (let i = 0; i < CELLS[kind]; i++) kinds[order[k++]] = kind;
    const mat = PF.render.bend(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, n);
    mesh.name = 'percolator:cells';
    mesh.frustumCulled = false;        // the instances spread over the whole 31 x 52 m face
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) mesh.setColorAt(i, PF.colorInto(CELL_HEX[kinds[i]], c));
    mesh.instanceColor.needsUpdate = true;
    B.cells = mesh;
    B.cellKinds = kinds;
    placeCells(B);
    return mesh;
  }

  function placeCells(B) {
    const tl = socket(B.holder, 'socket_face_tl', FACE.tl, new THREE.Vector3());
    const br = socket(B.holder, 'socket_face_br', FACE.br, new THREE.Vector3());
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    const pos = new THREE.Vector3(), sc = new THREE.Vector3();
    const w = (tl.x - br.x) / CELLS.cols, h = (tl.y - br.y) / CELLS.rows;
    sc.set(Math.abs(w) * 0.84, Math.abs(h) * 0.78, 1);
    for (let row = 0; row < CELLS.rows; row++) {
      for (let col = 0; col < CELLS.cols; col++) {
        pos.set(tl.x - (col + 0.5) * w, tl.y - (row + 0.5) * h, Math.min(tl.z, br.z) - 0.06);
        B.cells.setMatrixAt(row * CELLS.cols + col, m.compose(pos, q, sc));
      }
    }
    B.cells.instanceMatrix.needsUpdate = true;
    B.crown = socket(B.holder, 'socket_threads', FACE.threads, B.crown || new THREE.Vector3());
    if (B.threads) {
      const a = B.threads.geometry.attributes.position;
      for (let i = 0; i < a.count; i += 2) a.setXYZ(i, B.crown.x, B.crown.y, B.crown.z);
      a.needsUpdate = true;
    }
  }

  function buildThreads(ctx, B, rng, forks) {
    const pos = new Float32Array(forks * 6);
    const crown = B.crown || new THREE.Vector3(FACE.threads[0], FACE.threads[1], FACE.threads[2]);
    for (let i = 0; i < forks; i++) {
      const az = (i / forks) * Math.PI * 2 + rng.range(-0.012, 0.012);
      const el = rng.range(-9, -2.5) * DEG;
      const len = rng.range(1900, 2500);
      pos.set([crown.x, crown.y, crown.z,
        crown.x + Math.cos(az) * Math.cos(el) * len, crown.y + Math.sin(el) * len, crown.z + Math.sin(az) * Math.cos(el) * len], i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = PF.data.constants;
    const mat = PF.render.bend(new THREE.LineBasicMaterial({ color: PF.color(c.threads), transparent: true, opacity: 0.38, depthWrite: false }));
    const lines = new THREE.LineSegments(geo, mat);
    lines.name = 'percolator:threads';
    lines.frustumCulled = false;
    return lines;
  }

  // a soft round dot for the cosmetic disc (a 32 px radial gradient)
  function dotTexture() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    const g = cv.getContext('2d');
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.85)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  function buildDisc(B, rng) {
    const n = DISC.points;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const c = new THREE.Color(), gold = PF.color('#f2c14e'), warm = PF.color('#ffd89a'), teal = PF.color('#7fe0d8');
    let i = 0;
    while (i < n) {
      const armK = i % 2;
      const t = rng.next();
      const r = DISC.r0 + (DISC.r1 - DISC.r0) * t;
      if (r > DISC.gap0 && r < DISC.gap1) continue;          // the road's band stays clear: those are real stars
      const th = armK * Math.PI + Math.log(r / DISC.r0) * 2.1 + rng.range(-0.22, 0.22) * (1.2 - t * 0.6);
      pos[i * 3] = Math.cos(th) * r + rng.range(-3, 3);
      pos[i * 3 + 1] = rng.range(-0.5, 0.5) * DISC.thick * (1 - 0.5 * t);
      pos[i * 3 + 2] = Math.sin(th) * r + rng.range(-3, 3);
      c.copy(gold).lerp(rng.chance(0.15) ? teal : warm, rng.next() * 0.6).multiplyScalar(0.7 + 0.3 * rng.next());
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      i++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = PF.render.bend(new THREE.PointsMaterial({ size: 1.6, map: dotTexture(), vertexColors: true, transparent: true, opacity: 0.95, alphaTest: 0.02, depthWrite: false, sizeAttenuation: true }));
    const pts = new THREE.Points(geo, mat);
    pts.name = 'percolator:disc';
    pts.frustumCulled = false;
    return pts;
  }

  function buildShower(B, forks) {
    const geo = new THREE.BoxGeometry(1.1, 1.9, 0.3);
    const mat = PF.render.bend(new THREE.MeshLambertMaterial({ color: PF.color('#3b2a22'), emissive: PF.color('#f2c14e'), emissiveIntensity: 0.35 }));
    const mesh = new THREE.InstancedMesh(geo, mat, forks);
    mesh.name = 'percolator:shower';
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    return mesh;
  }

  function build(ctx) {
    if (!M) { M = new THREE.Matrix4(); Q = new THREE.Quaternion(); P = new THREE.Vector3(); S = new THREE.Vector3(1, 1, 1); AX = new THREE.Vector3(); }
    const B = ctx.built;
    const r = ctx.repo;
    const rng = PF.rng(PF.seedFor(r.name, 3));
    B.centre = helixCentre(ctx, new THREE.Vector3());
    const start = new THREE.Vector3();
    ctx.path.toWorld(ctx.sAt(HELIX.at), 0, 0, start);
    B.frame = new THREE.Group();
    B.frame.name = 'percolator:slab';
    B.frame.position.copy(B.centre);
    // the cell face (-Z) looks at the helix entry: aim +Z at the point mirrored through the centre
    B.frame.lookAt(2 * B.centre.x - start.x, B.centre.y, 2 * B.centre.z - start.z);
    ctx.root.add(B.frame);
    B.holder = ctx.assets.get('percolator_slab');
    B.frame.add(B.holder);
    B.crown = socket(B.holder, 'socket_threads', FACE.threads, new THREE.Vector3());
    B.frame.add(buildCells(ctx, B, rng));
    B.threads = buildThreads(ctx, B, rng, r.forks);
    B.frame.add(B.threads);
    B.disc = buildDisc(B, rng);
    B.discPivot = new THREE.Group();
    B.discPivot.position.set(0, SLAB_SINK + HELIX.climb / 2, 0);
    B.discPivot.add(B.disc);
    B.frame.add(B.discPivot);
    B.shower = buildShower(B, r.forks);
    B.frame.add(B.shower);
    // the shower's 190 drops: azimuth offset from the player's bearing, horizontal and vertical speed, spin, delay
    B.drops = new Float32Array(r.forks * 7);
    for (let i = 0; i < r.forks; i++) {
      B.drops.set([rng.range(-0.45, 0.45) * (rng.chance(0.3) ? 2.6 : 1), rng.range(38, 62), rng.range(-8, 8), rng.range(0, Math.PI), rng.range(0, Math.PI * 2), rng.range(2, 7), rng.range(0, 0.35)], i * 7);
    }
    B.knob = null;
    const relink = (p) => {
      if (!p || p.id !== 'percolator_slab') return;
      placeCells(B);
      B.knob = null;
    };
    PF.bus.on('asset:ready', relink);
    // (the glowing slab card on the horizon from the era IV gate is LOOK's automatic 'percolator' card)
  }

  // ---- runtime ----------------------------------------------------------------------------------------------------
  function enter(ctx) {
    const l = ctx.local;
    l.caught = 0;
    l.shown = -1;
    l.judged = false;
    l.showerAt = -1;
    l.sfx = 0;
    ctx.built.shower.visible = false;
    ctx.built.shower.count = 0;
  }

  function caughtCount(ctx) {
    const a = ctx.placed.stars;
    let n = 0;
    for (let i = 0; i < a.length; i++) if (a[i] && a[i].caught) n++;
    return n;
  }

  function update(ctx) {
    const l = ctx.local;
    if (l.caught === undefined) enter(ctx);
    const tau = ctx.time.tau;
    if (tau >= HELIX.at - 0.5 && !l.judged) {
      l.caught = caughtCount(ctx);
      if (l.caught !== l.shown) {
        l.shown = l.caught;
        ctx.ui.hud.readout(ID, 'galaxy ' + l.caught + '/' + NEED);
      }
    }
    if (l.showerAt < 0) {
      const rings = ctx.placed.rings;
      for (let i = 0; i < rings.length; i++) if (rings[i] && rings[i].threaded) { l.showerAt = PF.time.t; break; }
      if (l.showerAt >= 0) {   // the slabs rain over the road where you will be in 2.6 s (in the slab's frame)
        const B = ctx.built, w = ctx.path.toWorld(ctx.player.s + 2.6 * ctx.slot.v, 0, 6, new THREE.Vector3());
        B.frame.updateWorldMatrix(true, false);
        B.frame.worldToLocal(w);
        l.showerAz = Math.atan2(w.z - B.crown.z, w.x - B.crown.x);
      }
    } else if (!l.sfx) {
      // the fork shower: bugbreak x3 at 120 ms and a pickup glissando 1.0 to 2.0 (GAME_DESIGN 16, LOOK's cue)
      l.sfx = 1;
      const a = ctx.audio;
      if (typeof a.cue === 'function') a.cue('forkShower');
      else for (let i = 0; i < 3; i++) a.play('bugbreak', { gain: -6, when: i * 0.12 });
    }
    if (!l.judged && tau >= HELIX.at + HELIX.len + 0.3) {
      l.judged = true;
      const ok = l.caught >= NEED;
      ctx.hero.result(ok, 'galaxy');
      if (ok && ctx.repo.quote) ctx.spawn.label({ ds: tau + 1.2, x: 0, y: 9.5, text: ctx.repo.quote, source: 'quote' });
    }
  }

  let M = null, Q = null, P = null, S = null, AX = null;   // scratch, made in build() (no THREE at load time)

  function frame(ctx, dt) {
    const B = ctx.built, l = ctx.local;
    const rate = (ctx.reduceMotion() ? 2 : 6) * DEG;
    B.discPivot.rotation.y -= rate * dt;
    if (!B.knob) {
      const k = B.holder.getObjectByName('glow_knob');
      if (k && k.material && !Array.isArray(k.material)) { k.material = k.material.clone(); B.knob = k; B.knobBase = k.material.emissiveIntensity || 1; }
    }
    if (B.knob) B.knob.material.emissiveIntensity = B.knobBase * (0.75 + 0.25 * Math.sin(PF.time.t * 2.2));
    // fork shower: 3 s of mini-slabs from the crown (cosmetic)
    const sh = B.shower;
    const t = l && l.showerAt >= 0 ? PF.time.t - l.showerAt : -1;
    if (t < 0 || t > 3.6) { if (sh.visible) { sh.visible = false; sh.count = 0; } return; }
    sh.visible = true;
    const n = ctx.repo.forks;
    sh.count = n;
    const d = B.drops, c = B.crown, az0 = l.showerAz || 0;
    for (let i = 0; i < n; i++) {
      const o = i * 7, tt = Math.max(0, t - d[o + 6]), az = az0 + d[o];
      P.set(c.x + Math.cos(az) * d[o + 1] * tt, c.y + d[o + 2] * tt - 4.9 * tt * tt, c.z + Math.sin(az) * d[o + 1] * tt);
      AX.set(Math.sin(d[o + 3]) * Math.cos(d[o + 4]), Math.cos(d[o + 3]), Math.sin(d[o + 3]) * Math.sin(d[o + 4]));
      Q.setFromAxisAngle(AX, d[o + 5] * tt);
      const k = tt <= 0 ? 0 : Math.min(1, tt * 6) * (t > 3 ? Math.max(0, 1 - (t - 3) / 0.6) : 1);
      S.setScalar(k);
      sh.setMatrixAt(i, M.compose(P, Q, S));
    }
    sh.instanceMatrix.needsUpdate = true;
  }

  function exit(ctx) { ctx.ui.hud.readout(ID, null); ctx.built.shower.visible = false; }

  function reset(ctx) { enter(ctx); ctx.ui.hud.readout(ID, null); }

  // ---- self-test: the counts and the arms' strand and reach rules -----------------------------------------------
  function selfTest(L) {
    const out = [];
    const p = layout(L), r = L.repo;
    if (p.stars.length !== r.stars) out.push({ code: 'percolator:stars', msg: p.stars.length + ' stars, data ' + r.stars });
    if (p.rings.length !== r.rings.count) out.push({ code: 'percolator:rings', msg: p.rings.length + ' rings, data ' + r.rings.count });
    if (p.motes.length !== r.motes) out.push({ code: 'percolator:motes', msg: p.motes.length + ' motes, data ' + r.motes });
    if (p.bugs.length !== r.bugs) out.push({ code: 'percolator:bugs', msg: p.bugs.length + ' bugs, data ' + r.bugs });
    for (let i = 1; i < p.rings.length; i++) {
      if (!reach(p.rings[i - 1], p.rings[i], p.rings[i].ds - p.rings[i - 1].ds)) out.push({ code: 'percolator:reach', msg: 'ring ' + i + ' is out of reach of ring ' + (i - 1) });
    }
    if (CELLS.aristotle + CELLS.kani + CELLS.local !== 435 || CELLS.cols * CELLS.rows !== 826) out.push({ code: 'percolator:cells', msg: 'the face does not hold 435 of 826' });
    return out;
  }

  PF.register('hero', ID, {
    repo: ID, seconds: SEC, prebuild: true,
    path: [{ at: HELIX.at, len: HELIX.len, helix: { degrees: HELIX.degrees, climb: HELIX.climb } }],
    layout, build, enter, update, frame, exit, reset, selfTest,
  });
}());
