/* Proof of Flight · js/heroes/toaster.js · owner HEROES-A · seventeen failure-injection doors (GAME_DESIGN 9.3) · public API: none */
(function () {
  'use strict';

  // GAME_DESIGN 9.3. Door n (1..17) stands at +1.0 + 0.9 (n - 1) s; doors 1..16 are 4 x 4 grids of 4 x 2.5 m
  // slots with min(n, 12) injected (blocked) slots, cumulatively: each door blocks one more seeded slot than
  // the one before, so every open slot of a door was open at the door before (Chebyshev distance 0).
  // Door 17 swings fully open. The giant toaster stands 18 m right at +9 s and pops toast at every door.
  const DOORS = 17;
  const doorDs = (n) => 1.0 + 0.9 * (n - 1);
  const MAX_BLOCKED = 12;
  const COLS = 4, ROWS = 4;
  // the grid covers the corridor x -8..8, y 1..11 (a hair wider, so a glider clamped to the edge is still inside a cell)
  const GRID = { x0: -8.002, x1: 8.002, y0: 0.998, y1: 11.002 };
  const cellX = (c) => -6 + 4 * c;
  const cellY = (r) => 2.25 + 2.5 * r;
  const TOASTER = { ds: 9, x: 22, y: -5, scale: 2.2, yaw: 0.42 };
  // README figures, verbatim (GAME_DESIGN 9.3): coverage rises over the 17 doors
  const BRANCH = { from: 50.00, to: 84.62, of: 52 };
  const LINE = { from: 89.80, to: 100, of: 49 };
  const PASSED = 'test count 17: passed';
  const STAR_RUN = [15.15, 15.25, 15.35, 15.45, 15.55, 15.65];   // door 17's star and the 5 inside it

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const bend = (m) => PF.render.bend(m);
  const bit = (c, r) => 1 << (r * COLS + c);

  // ---- the injection plan (pure; layout and build draw it from the same stream-1 seed) ---------------------------
  // order[k] is the cell injected at door k + 1 (k < 12); doors 1..11 carry their star in the cell the next door
  // injects, so you catch it and dodge out of it; the strand rule (|dx| <= 0.25 ds over the 39 m between doors)
  // allows at most two columns of travel, so each next injected cell stays within two columns of the last.
  function plan(rng) {
    for (let attempt = 0; attempt < 64; attempt++) {
      const P = draw(rng);
      if (P.ok) return P;
    }
    return draw(rng);
  }
  function draw(rng) {
    const cells = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) cells.push({ c, r });
    const order = [];
    const left = cells.slice();
    let prev = { c: 1.5, r: 1.5 };
    while (left.length) {
      const near = left.filter((q) => Math.abs(q.c - prev.c) <= 2 && Math.abs(q.r - prev.r) <= 2);
      const pool = order.length < MAX_BLOCKED && near.length ? near : left;
      const pick = pool[rng.int(0, pool.length - 1)];
      left.splice(left.indexOf(pick), 1);
      order.push(pick);
      prev = pick;
    }
    const open = [];                                     // open bitmask per door (index 1..17)
    for (let n = 1; n <= DOORS; n++) {
      let m = 0xffff;
      if (n < DOORS) for (let k = 0; k < Math.min(n, MAX_BLOCKED); k++) m &= ~bit(order[k].c, order[k].r);
      open[n] = m;
    }
    const final = order.slice(MAX_BLOCKED);              // never injected
    const star = [];                                     // star cell per door 1..16
    let last = order[1];
    for (let n = 1; n < DOORS; n++) {
      let cell;
      if (n < MAX_BLOCKED) cell = order[n];
      else {
        cell = final.slice().sort((p, q) => (Math.abs(p.c - last.c) + Math.abs(p.r - last.r)) - (Math.abs(q.c - last.c) + Math.abs(q.r - last.r)))[0];
      }
      star[n] = cell;
      last = cell;
    }
    let ok = true;                                       // consecutive stars 39 m apart: at most 2 columns and 2 rows
    for (let n = 2; n < DOORS; n++) if (Math.abs(star[n].c - star[n - 1].c) > 2 || Math.abs(star[n].r - star[n - 1].r) > 2) ok = false;
    return { order, open, final, star, ok };
  }

  function layout(L) {
    const r = L.repo;
    const P = plan(L.rng);
    const walls = [];
    for (let n = 1; n < DOORS; n++) {
      walls.push({ ds: doorDs(n), thickness: 0.4, cause: 'door', door: n,
        cells: { cols: COLS, rows: ROWS, x0: GRID.x0, x1: GRID.x1, y0: GRID.y0, y1: GRID.y1, open: P.open[n], soft: 0 }, membrane: 0 });
    }
    const stars = [];
    for (let n = 1; n < DOORS; n++) stars.push({ ds: doorDs(n), x: cellX(P.star[n].c), y: cellY(P.star[n].r), strand: 0 });
    // door 17 swings open: its star and the 5 inside it ride a short arc from the last star's cell to the centre
    const last = stars[stars.length - 1];
    const extra = r.stars - stars.length;
    for (let k = 0; k < extra; k++) {
      const f = extra > 1 ? k / (extra - 1) : 0;
      const ds = STAR_RUN[Math.min(k, STAR_RUN.length - 1)];
      stars.push({ ds, x: last.x * (1 - f) * 0.6, y: last.y + (6.5 - last.y) * f, strand: 0 });
    }
    // bugs: one in each gap from door 4 to 16, drifting, in a cell the next door leaves open
    const bugs = [];
    const gaps = [];
    for (let n = 4; n <= 16; n++) gaps.push(n);
    for (let k = 0; k < r.bugs; k++) {
      const n = gaps[k % gaps.length];
      const nextOpen = [];
      for (let rr = 0; rr < ROWS; rr++) for (let c = 0; c < COLS; c++) if (P.open[n + 1] & bit(c, rr)) nextOpen.push({ c, r: rr });
      const cell = nextOpen[L.rng.int(0, nextOpen.length - 1)];
      bugs.push({ ds: doorDs(n) + 0.45, x: cellX(cell.c), y: cellY(cell.r) + L.rng.range(-0.5, 0.5),
        motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: 2, vs: 0 } });
    }
    // motes: four lead in to door 1's star, then two in each gap 1..3 lead from one star cell to the next
    const motes = [];
    const s1 = stars[0];
    const lead = Math.min(4, r.motes);
    for (let k = 0; k < lead; k++) { const f = (k + 1) / (lead + 1); motes.push({ ds: 0.3 + 0.6 * f, x: s1.x * f, y: 6 + (s1.y - 6) * f }); }
    for (let k = lead, g = 0; k < r.motes; k++, g++) {
      const n = 1 + Math.floor(g / 2);
      const a = stars[Math.min(n - 1, stars.length - 1)], b = stars[Math.min(n, stars.length - 1)];
      const f = (g % 2 ? 2 : 1) / 3;
      motes.push({ ds: doorDs(n) + 0.9 * f, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    // rings: four at +16.0 to +17.5 s (Pulse 5 on the first), placed by PATH's reachability rules
    let rings = L.shapes.rings('stagger', r.rings.count, L, { ds: [16.0, 16.5, 17.0, 17.5].slice(0, r.rings.count) });
    if (!Array.isArray(rings) || rings.length !== r.rings.count) {
      const xs = [0, -5, 0, 5];
      rings = [];
      for (let k = 0; k < r.rings.count; k++) rings.push({ ds: 16.0 + 0.5 * k, x: xs[k % 4], y: 6 });
    }
    const labels = [{ ds: doorDs(DOORS) + 0.05, x: 0, y: 11.8, text: PASSED, source: 'fact' }];
    if (r.quote) labels.unshift({ ds: 0.4, x: 0, y: 13.4, text: r.quote, source: 'quote' });   // centred above the door grid (x 9.5 ran off portrait screens)
    return { rings, stars, motes, bugs, walls, labels };
  }

  // ---- build ------------------------------------------------------------------------------------------------------
  const pct = (p) => (p >= 100 ? '100%' : p.toFixed(2) + '%');
  function coverage(k) {
    const f = clamp(k / DOORS, 0, 1);
    const b0 = Math.round(BRANCH.from * BRANCH.of / 100), b1 = Math.round(BRANCH.to * BRANCH.of / 100);
    const l0 = Math.round(LINE.from * LINE.of / 100), l1 = Math.round(LINE.to * LINE.of / 100);
    const b = b0 + Math.round((b1 - b0) * f), l = l0 + Math.round((l1 - l0) * f);
    return { b, l, bp: k >= DOORS ? BRANCH.to : 100 * b / BRANCH.of, lp: k >= DOORS ? LINE.to : 100 * l / LINE.of };
  }

  function drawDisplay(B, k) {
    const g = B.dispCtx, W = 512, H = 256;
    const cv = coverage(k);
    g.fillStyle = '#1d1a18'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#ff8a3d'; g.lineWidth = 6; g.strokeRect(8, 8, W - 16, H - 16);
    g.fillStyle = '#ffb27a'; g.font = '700 30px "JetBrains Mono", monospace'; g.textBaseline = 'middle';
    g.fillText(k >= DOORS ? PASSED : 'test count ' + k, 28, 44);
    const bar = (y, label, p) => {
      g.fillStyle = '#f5f3ee'; g.font = '700 26px "JetBrains Mono", monospace';
      g.fillText(label, 28, y);
      g.fillStyle = '#3a1d1a'; g.fillRect(28, y + 22, W - 56, 20);
      g.fillStyle = p >= 100 ? '#9fd36a' : '#ff8a3d'; g.fillRect(28, y + 22, (W - 56) * p / 100, 20);
    };
    bar(100, 'branches ' + pct(cv.bp) + ' of ' + BRANCH.of, cv.bp);
    bar(176, 'lines ' + pct(cv.lp) + ' of ' + LINE.of, cv.lp);
    B.dispTex.needsUpdate = true;
  }

  function fetchNodes(B) {
    const h = B.toaster;
    const get = (n) => h.getObjectByName(n) || null;
    B.nodes = { lever: get('lever'), toastL: get('toast_l'), toastR: get('toast_r'), coils: get('glow_coils') };
    B.rest = {};
    for (const k of Object.keys(B.nodes)) if (B.nodes[k]) B.rest[k] = B.nodes[k].position.y;
    const c = B.nodes.coils;
    B.coilMat = c && c.material && 'emissiveIntensity' in c.material ? c.material : null;
    B.coilBase = B.coilMat ? B.coilMat.emissiveIntensity || 1 : 1;
  }

  function build(ctx) {
    const B = ctx.built;
    const root = ctx.root;
    const P = ctx.path;
    const v = ctx.slot.v;
    B.plan = plan(PF.rng(PF.seedFor(ctx.repo.name, 1)));
    B.fxRng = PF.rng(PF.seedFor(ctx.repo.name, 3));
    B.doorS = [];
    for (let n = 1; n <= DOORS; n++) B.doorS[n] = ctx.sAt(doorDs(n));
    const m4 = new THREE.Matrix4();
    const unit = new THREE.BoxGeometry(1, 1, 1);

    // door frames: 5 posts and 5 rails per door, chrome
    const chrome = bend(new THREE.MeshStandardMaterial({ color: PF.color('#d9dde0'), metalness: 0.5, roughness: 0.3 }));
    const bars = B.bars = new THREE.InstancedMesh(unit, chrome, DOORS * 10);
    let k = 0;
    for (let n = 1; n <= DOORS; n++) {
      const s = B.doorS[n];
      const open17 = n === DOORS;
      for (let c = 0; c <= COLS; c++) {
        if (open17 && c > 0 && c < COLS) continue;
        P.matrixAt(s, -8 + 4 * c, 5.65, m4, { scale: { x: 0.32, y: 11.3, z: 0.32 } });
        bars.setMatrixAt(k++, m4);
      }
      for (let rr = 0; rr <= ROWS; rr++) {
        if (open17 && rr > 0 && rr < ROWS) continue;
        P.matrixAt(s, 0, 1 + 2.5 * rr, m4, { scale: { x: 16.3, y: 0.3, z: 0.3 } });
        bars.setMatrixAt(k++, m4);
      }
    }
    bars.count = k;
    bars.instanceMatrix.needsUpdate = true;
    bars.frustumCulled = false;
    root.add(bars);

    // injected panels (red) and their X marks; panel[n][cell] -> instance index
    const panelMat = bend(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.74, depthWrite: false, side: THREE.DoubleSide }));
    const markMat = bend(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const maxPanels = (DOORS - 1) * MAX_BLOCKED;
    B.panels = new THREE.InstancedMesh(unit, panelMat, maxPanels);
    B.marks = new THREE.InstancedMesh(unit, markMat, maxPanels * 2);
    B.panelOf = [];
    B.panelM = [];
    B.markM = [];
    const red = PF.color('#e8402f'), pale = PF.color('#ffd9cf');
    let p = 0;
    for (let n = 1; n < DOORS; n++) {
      B.panelOf[n] = {};
      for (let rr = 0; rr < ROWS; rr++) for (let c = 0; c < COLS; c++) {
        if (B.plan.open[n] & bit(c, rr)) continue;
        const s = B.doorS[n];
        const pm = new THREE.Matrix4();
        P.matrixAt(s, cellX(c), cellY(rr), pm, { scale: { x: 3.7, y: 2.2, z: 0.1 } });
        B.panels.setMatrixAt(p, pm);
        B.panels.setColorAt(p, red);
        const ma = new THREE.Matrix4(), mb = new THREE.Matrix4();
        P.matrixAt(s - 0.08, cellX(c), cellY(rr), ma, { roll: 0.56, scale: { x: 0.22, y: 3.6, z: 0.08 } });
        P.matrixAt(s - 0.08, cellX(c), cellY(rr), mb, { roll: -0.56, scale: { x: 0.22, y: 3.6, z: 0.08 } });
        B.marks.setMatrixAt(2 * p, ma); B.marks.setMatrixAt(2 * p + 1, mb);
        B.marks.setColorAt(2 * p, pale); B.marks.setColorAt(2 * p + 1, pale);
        B.panelOf[n][rr * COLS + c] = p;
        B.panelM[p] = pm; B.markM[2 * p] = ma; B.markM[2 * p + 1] = mb;
        p++;
      }
    }
    B.panelCount = p;
    for (const im of [B.panels, B.marks]) {
      im.count = im === B.panels ? p : 2 * p;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.frustumCulled = false;
      root.add(im);
    }
    B.zero = new THREE.Matrix4().makeScale(0, 0, 0);

    // door 17: two leaves that swing fully open (hinged on the corridor edges)
    const leafMat = bend(new THREE.MeshStandardMaterial({ color: PF.color('#cfe8b8'), metalness: 0.3, roughness: 0.4, emissive: PF.color('#6ea83a'), emissiveIntensity: 0.35 }));
    B.leaves = [];
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.matrixAutoUpdate = false;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(8, 10, 0.25), leafMat);
      leaf.position.set(-side * 4, 0, 0);
      hinge.add(leaf);
      P.matrixAt(B.doorS[DOORS], side * 8, 6, hinge.matrix);
      hinge.userData.base = hinge.matrix.clone();
      hinge.userData.side = side;
      root.add(hinge);
      B.leaves.push(hinge);
    }
    B.rot = new THREE.Matrix4();
    B.gauntlet = [bars, B.panels, B.marks].concat(B.leaves);

    // the giant toaster, facing the oncoming player, yawed toward the road
    const holder = B.toaster = PF.assets.get('toaster');
    holder.matrixAutoUpdate = false;
    P.matrixAt(ctx.sAt(TOASTER.ds), TOASTER.x, TOASTER.y, holder.matrix, { facing: 'back', yaw: TOASTER.yaw, scale: TOASTER.scale });
    root.add(holder);
    holder.updateMatrixWorld(true);
    fetchNodes(B);
    B.offAsset = PF.bus.on('asset:ready', (e) => { if (e && e.id === 'toaster') { fetchNodes(B); pose(B, B.lastPose || null); } });

    // the coverage meter on its side panel (socket_display), a small canvas texture
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 256;
    B.dispCtx = cv.getContext('2d');
    B.dispTex = new THREE.CanvasTexture(cv);
    B.dispTex.encoding = THREE.sRGBEncoding;
    const disp = B.display = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), bend(new THREE.MeshBasicMaterial({ map: B.dispTex, toneMapped: false })));
    const sock = holder.getObjectByName('socket_display');
    const local = new THREE.Matrix4().makeTranslation(0, 2.95, -2.42);
    if (sock) { local.copy(sock.matrixWorld); local.premultiply(new THREE.Matrix4().copy(holder.matrixWorld).invert()); local.multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.04)); }
    disp.matrixAutoUpdate = false;
    disp.matrix.multiplyMatrices(holder.matrix, local);
    disp.matrix.multiply(new THREE.Matrix4().makeRotationY(Math.PI));   // the plane's front (+Z) to the socket's -Z, toward the viewer
    root.add(disp);
    B.shownK = -1;
    drawDisplay(B, 0);
  }

  // toaster pose: lever down while toasting; a toast hops at each door; coils heat up as coverage rises
  function pose(B, q) {
    B.lastPose = q;
    const N = B.nodes, R = B.rest;
    if (!q) return;
    if (N.lever) N.lever.position.y = R.lever - 1.2 * q.lever;
    if (N.toastL) N.toastL.position.y = R.toastL + 2.5 * q.toastL;
    if (N.toastR) N.toastR.position.y = R.toastR + 2.5 * q.toastR;
    if (B.coilMat) B.coilMat.emissiveIntensity = Math.min(1.2, B.coilBase * q.heat);
  }

  // ---- runtime ----------------------------------------------------------------------------------------------------
  function state(ctx) {
    const L = ctx.local;
    if (!L.ready) {
      Object.assign(L, { ready: true, k: 0, n0: -1, judged: false, hits: [], pops: [], shownB: '', shownL: '', burst: 0 });
      restore(ctx);
    }
    return L;
  }

  function restore(ctx) {
    const B = ctx.built;
    for (let p = 0; p < B.panelCount; p++) {
      B.panels.setMatrixAt(p, B.panelM[p]);
      B.marks.setMatrixAt(2 * p, B.markM[2 * p]);
      B.marks.setMatrixAt(2 * p + 1, B.markM[2 * p + 1]);
    }
    B.panels.instanceMatrix.needsUpdate = true;
    B.marks.instanceMatrix.needsUpdate = true;
    drawDisplay(B, 0);
    B.shownK = 0;
  }

  function burstPanel(ctx, n, cell) {
    const B = ctx.built;
    const p = B.panelOf[n] && B.panelOf[n][cell];
    if (p === undefined) return;
    B.panels.setMatrixAt(p, B.zero);
    B.marks.setMatrixAt(2 * p, B.zero);
    B.marks.setMatrixAt(2 * p + 1, B.zero);
    B.panels.instanceMatrix.needsUpdate = true;
    B.marks.instanceMatrix.needsUpdate = true;
    const w = ctx.path.toWorld(B.doorS[n], cellX(cell % COLS), cellY((cell / COLS) | 0), B.tmpV || (B.tmpV = new THREE.Vector3()));
    ctx.fx.burst(w, 'shard', 28, '#e8402f');
    ctx.audio.play('bugbreak', { gain: -5, rate: B.fxRng.range(0.92, 1.08) });
  }

  function update(ctx, dt) {
    const st = state(ctx);
    const B = ctx.built;
    const tau = ctx.time.tau;
    const p = ctx.player;
    if (st.n0 < 0 && tau >= 0) st.n0 = ctx.run.state.sorry.length;
    // doors passed
    let moved = st.shownB === '' && tau >= 0;
    while (st.k < DOORS && p.s >= B.doorS[st.k + 1]) {
      st.k++;
      moved = true;
      st.pops.push({ t: ctx.time.segT, side: st.k % 2 });
      ctx.audio.play('impact', { gain: -12, rate: 1.3 });
      ctx.audio.play('hop', { gain: -10, rate: 1.5 });
    }
    if (moved) {
      const cv = coverage(st.k);
      const tb = 'branches ' + pct(cv.bp) + ' of ' + BRANCH.of, tl = 'lines ' + pct(cv.lp) + ' of ' + LINE.of;
      if (tb !== st.shownB) { st.shownB = tb; ctx.ui.hud.readout(ctx.repo.name, tb); }
      if (tl !== st.shownL) { st.shownL = tl; ctx.ui.hud.readout(ctx.repo.name + ':2', tl); }
    }
    // a blocked slot: the panel bursts, a toast pops (the sorry itself comes from the wall)
    const walls = ctx.placed.walls;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      const h = w.hits | 0;
      if (h > (st.hits[i] | 0)) {
        st.hits[i] = h;
        const n = w.door || i + 1;
        const c = clamp(Math.floor((p.x - GRID.x0) / ((GRID.x1 - GRID.x0) / COLS)), 0, COLS - 1);
        const r = clamp(Math.floor((p.y - GRID.y0) / ((GRID.y1 - GRID.y0) / ROWS)), 0, ROWS - 1);
        burstPanel(ctx, n, r * COLS + c);
        st.pops.push({ t: ctx.time.segT, side: 1 - (n % 2) });
      }
    }
    if (!st.judged && st.k >= DOORS) {
      st.judged = true;
      const clean = st.n0 >= 0 && ctx.run.state.sorry.length === st.n0;
      ctx.hero.result(clean, clean ? '100% coverage' : null);
    }
  }

  function frame(ctx, dt) {
    const B = ctx.built;
    const st = ctx.local.ready ? ctx.local : null;
    const t = ctx.time.segT || 0;
    const k = st ? st.k : 0;
    if (B.shownK !== k) { B.shownK = k; drawDisplay(B, k); }
    // toast hops: up 2.5 m and back in 0.5 s
    let tl = 0, tr = 0;
    if (st) {
      for (let i = st.pops.length - 1; i >= 0; i--) {
        const a = t - st.pops[i].t;
        if (a > 0.6) { st.pops.splice(i, 1); continue; }
        const hgt = Math.max(0, 1 - Math.pow((a - 0.25) / 0.25, 2));
        if (st.pops[i].side) tr = Math.max(tr, hgt); else tl = Math.max(tl, hgt);
      }
    }
    // Medium and Low draw the door gauntlet (bars, panels, marks, door 17) once its first door is within reach
    const near = B.doorS[1] - ctx.player.s <= (PF.render.reach ? PF.render.reach() : Infinity);
    if (B.gauntlet) for (const o of B.gauntlet) o.visible = near;
    const heat = 0.55 + 0.45 * (k / DOORS) + 0.12 * Math.sin(t * 9);
    pose(B, { lever: st && k < DOORS ? 1 : 0, toastL: tl, toastR: tr, heat });
    // door 17 swings open as you near it
    const tau = ctx.time.tau;
    const open = clamp((tau - (doorDs(DOORS) - 1.1)) / 0.7, 0, 1);
    const ang = (1 - Math.pow(1 - open, 3)) * 1.75;
    for (const h of B.leaves) {
      h.matrix.copy(h.userData.base).multiply(B.rot.makeRotationY(-h.userData.side * ang));
    }
  }

  function release(ctx) {
    ctx.ui.hud.readout(ctx.repo.name, null);
    ctx.ui.hud.readout(ctx.repo.name + ':2', null);
  }
  function exit(ctx) { release(ctx); }
  function reset(ctx) { release(ctx); restore(ctx); }

  // ---- self-test --------------------------------------------------------------------------------------------------
  function popcount(m) { let n = 0; for (let i = 0; i < 16; i++) if (m & (1 << i)) n++; return n; }
  function selfTest(L) {
    const out = [];
    const add = (code, msg) => out.push({ code: 'toaster:' + code, msg });
    const r = L.repo;
    const pl = layout(L);
    if (pl.walls.length !== DOORS - 1) add('doors', pl.walls.length + ' walled doors, expected ' + (DOORS - 1) + ' (door 17 swings open)');
    let prevOpen = null;
    pl.walls.forEach((w, i) => {
      const n = i + 1;
      const blocked = 16 - popcount(w.cells.open & 0xffff);
      if (blocked !== Math.min(n, MAX_BLOCKED)) add('inject', 'door ' + n + ' blocks ' + blocked + ', expected ' + Math.min(n, MAX_BLOCKED));
      if (Math.abs(w.ds - doorDs(n)) > 1e-9) add('door', 'door ' + n + ' at +' + w.ds + ' s');
      if (prevOpen !== null) {
        if ((w.cells.open & ~prevOpen) & 0xffff) add('inject', 'door ' + n + ' reopens a slot (injection must be cumulative)');
        let ok = false;
        for (let a = 0; a < 16 && !ok; a++) if (w.cells.open & (1 << a)) for (let b = 0; b < 16 && !ok; b++) if (prevOpen & (1 << b)) {
          if (Math.max(Math.abs((a % 4) - (b % 4)), Math.abs(((a / 4) | 0) - ((b / 4) | 0))) <= 1) ok = true;
        }
        if (!ok) add('chebyshev', 'no open slot of door ' + n + ' is within one slot of an open slot of door ' + (n - 1));
      }
      prevOpen = w.cells.open;
    });
    if (pl.stars.length !== r.stars) add('stars', pl.stars.length + ' stars, data ' + r.stars);
    pl.walls.forEach((w, i) => {
      const st = pl.stars[i];
      const c = Math.floor((st.x - GRID.x0) / ((GRID.x1 - GRID.x0) / COLS)), rr = Math.floor((st.y - GRID.y0) / ((GRID.y1 - GRID.y0) / ROWS));
      if (Math.abs(st.ds - w.ds) > 1e-9 || !(w.cells.open & bit(c, rr))) add('star', 'door ' + (i + 1) + "'s star is not in one of its open slots");
    });
    if (pl.bugs.length !== r.bugs) add('bugs', pl.bugs.length + ' bugs, data ' + r.bugs);
    pl.bugs.forEach((g, i) => { if (Math.abs(g.ds - (doorDs(4 + i) + 0.45)) > 1e-9) add('bugs', 'bug ' + i + ' is not in the gap after door ' + (4 + i)); });
    const rings = pl.rings.filter((g) => g.commits !== false);
    if (rings.length !== r.rings.count) add('rings', rings.length + ' rings, data ' + r.rings.count);
    rings.forEach((g) => { if (g.ds < 16 - 1e-9 || g.ds > 17.5 + 1e-9) add('rings', 'a ring at +' + g.ds + ' s, outside +16.0..+17.5'); });
    if (pl.motes.length !== r.motes) add('motes', pl.motes.length + ' motes, data ' + r.motes);
    const c17 = coverage(DOORS);
    if (pct(c17.bp) !== '84.62%' || pct(c17.lp) !== '100%' || pct(coverage(0).bp) !== '50.00%' || pct(coverage(0).lp) !== '89.80%') add('coverage', 'the coverage meter does not run 50.00% to 84.62% and 89.80% to 100%');
    return out;
  }

  PF.register('hero', 'toaster', {
    repo: 'toaster', seconds: 18, prebuild: true,
    layout, build, update, frame, exit, reset, selfTest,
    enter(ctx) { state(ctx); },
  });
}());
