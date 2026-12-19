/* Proof of Flight · js/heroes/threesat.js · owner HEROES-B · nine clause gates and Wall A (GAME_DESIGN 9.10) · public API: none */
(function () {
  'use strict';
  // 3sat: a research campaign to prove 3-SAT is not in DTIME_RAM(O(n)); the README marks the goal OPEN, and its
  // journal lays siege to "Wall A" in numbered cycles with "domino chains" of lemmas. Nine clause gates, each a
  // frame with 3 literal holes at 3 of the 6 stations; a hidden (seeded) assignment over 4 variables makes 1 or 2
  // literals of each clause true. True holes glow gold; false holes carry a hatched membrane; the frame and the
  // membranes are walls (a sorry). Satisfy all nine for SAT: a chain of 9 dominoes topples toward Wall A on the
  // horizon, which cracks and stays, still OPEN.

  const ID = '3sat';
  const SEC = 15;
  const CLAUSES = 9, FIRST = 1.0, STEP = 1.2;          // gates at +1.0 + 1.2 (k - 1) s; the last at +10.6 s
  const VARS = ['a', 'b', 'c', 'd'];
  const STATIONS = [[-5, 3.5], [0, 3.5], [5, 3.5], [-5, 8.5], [0, 8.5], [5, 8.5]];   // cell = row * 3 + col
  const HOLE_R = 1.8;
  const GRID = { cols: 3, rows: 2, x0: -8, x1: 8, y0: 1, y1: 11 };
  const RINGS = [12.5, 13.25, 14.0];
  const RING_XY = [[0, 6], [2, 6.5], [-1, 6]];
  const SAT_AT = 10.9;                                  // judged just after the ninth gate
  const OPEN = 'OPEN', CYCLE = 'Cycle #149';            // the README's OPEN goal and the journal's last cycle
  const GOLD = '#ffd24a', FRAME = '#e9e2d2', MEMBRANE = '#ff5a4e', SLATE = '#5c6670';
  const NOT = '\u00ac', OR = ' \u2228 ';

  const r2 = (x) => Math.round(x * 100) / 100;
  const reach = (a, b, dt) => Math.abs(b[0] - a[0]) / 14 + Math.abs(b[1] - a[1]) / 11 <= 0.8 * dt;

  // ---- the formula (pure, from L.rng): 9 clauses of 3 literals, each with 1 or 2 true under the assignment -------
  function formula(rng) {
    const assign = VARS.map(() => rng.chance(0.5));
    const clauses = [];
    let prevTrue = null;
    for (let k = 0; k < CLAUSES; k++) {
      let c = null;
      for (let tries = 0; tries < 400 && !c; tries++) {
        const vars = rng.shuffle([0, 1, 2, 3]).slice(0, 3);
        const want = rng.chance(0.55) ? 1 : 2;           // how many literals are true
        const trueIdx = rng.shuffle([0, 1, 2]).slice(0, want);
        const lits = vars.map((v, i) => {
          const isTrue = trueIdx.indexOf(i) >= 0;
          return { v, neg: assign[v] !== isTrue, truth: isTrue };   // neg chosen so the literal has the wanted truth
        });
        const cells = rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, 3);
        lits.forEach((l, i) => { l.cell = cells[i]; });
        lits.sort((a, b) => STATIONS[a.cell][0] - STATIONS[b.cell][0] || STATIONS[b.cell][1] - STATIONS[a.cell][1]);
        const trues = lits.filter((l) => l.truth).map((l) => STATIONS[l.cell]);
        // every true hole of the previous clause reaches a true hole of this one (GAME_DESIGN 9.10 self-test);
        // after 300 draws the rule relaxes so layout() always returns (selfTest would then report it)
        if (tries < 300 && prevTrue && !prevTrue.every((p) => trues.some((q) => reach(p, q, STEP)))) continue;
        c = { lits, text: lits.map((l) => (l.neg ? NOT : '') + VARS[l.v]).join(OR) };
        prevTrue = trues;
      }
      clauses.push(c);
    }
    return { assign, clauses };
  }

  const formulaOf = (repo) => formula(PF.rng(PF.seedFor(repo.name + ':formula', 1)));

  function wallOf(c) {
    let open = 0, membrane = 0;
    for (const l of c.lits) { if (l.truth) open |= 1 << l.cell; else membrane |= 1 << l.cell; }
    return { cells: Object.assign({}, GRID, { open, soft: 0 }), membrane, thickness: 0.4 };
  }

  function layout(L) {
    const r = L.repo;
    const F = formulaOf(r);
    const walls = [], stars = [], motes = [], labels = [];
    F.clauses.forEach((c, k) => {
      const ds = FIRST + STEP * k;
      walls.push(Object.assign({ ds }, wallOf(c)));
      const t = c.lits.find((l) => l.truth);
      const [x, y] = STATIONS[t.cell];
      stars.push({ ds, x, y, strand: '3sat:hole' + k });
      motes.push({ ds: r2(ds + 0.12), x, y }, { ds: r2(ds + 0.24), x, y });
      labels.push({ ds, x: 0, y: 12.2, text: c.text, source: 'fact' });
    });
    motes.length = Math.min(motes.length, r.motes - 1);
    while (motes.length < r.motes) motes.push({ ds: SAT_AT + 0.4 + 0.1 * (motes.length - 2 * CLAUSES), x: 0, y: 6 });
    const bugs = [];
    const rng = L.rng;
    for (let j = 0; j < r.bugs; j++) {
      const ds = j < CLAUSES - 1 ? FIRST + STEP * j + STEP / 2 : 11.3 + 0.5 * (j - CLAUSES + 1);
      bugs.push({ ds: r2(ds), x: r2(rng.range(-6, 6)), y: r2(rng.range(3, 9)) });
    }
    const rings = RINGS.map((ds, i) => ({ ds, x: RING_XY[i][0], y: RING_XY[i][1] }));
    labels.push({ ds: 0.3, x: 0, y: 12.4, text: r.quote, source: 'quote' });
    return { rings, stars, motes, bugs, walls, hazards: [], zones: [], wells: [], labels };
  }

  // ---- build: 9 clause frames (instanced), Wall A on the horizon with its plaque, the domino chain ----------------
  let M = null, M2 = null, V = null, Q = null, S = null, BASEQ = null, YUP = null, PIV = null;   // scratch, made in build()

  function hatchGeometry() {   // a disc of chords: the hatched membrane (a shape cue besides colour)
    const parts = [];
    for (let i = -3; i <= 3; i++) {
      const y = i * 0.45, half = Math.sqrt(Math.max(0, (HOLE_R - 0.05) * (HOLE_R - 0.05) - y * y));
      const g = new THREE.BoxGeometry(2 * half, 0.12, 0.06);
      g.rotateZ(Math.PI / 4);
      g.translate(y * Math.SQRT1_2 * -1, y * Math.SQRT1_2, 0);
      parts.push(g);
    }
    const pos = [], idx = [];
    let base = 0;
    for (const g of parts) {
      const a = g.attributes.position.array;
      for (let i = 0; i < a.length; i++) pos.push(a[i]);
      for (const k of g.index.array) idx.push(k + base);
      base += g.attributes.position.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // The plaque on Wall A's dark 30 x 12 m slab: OPEN and the journal's last cycle (the quote is a label).
  function plaqueTexture() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 410;
    const g = cv.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(255, 210, 74, 0.9)'; g.shadowBlur = 18;
    g.fillStyle = '#fff1c1';
    g.font = '700 210px "Space Grotesk", system-ui, sans-serif';
    g.fillText(OPEN, 512, 160);
    g.shadowBlur = 8;
    g.font = '700 76px "JetBrains Mono", ui-monospace, monospace';
    g.fillText(CYCLE, 512, 325);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // GAME_DESIGN 18: the 27 literal rings are 17k triangles at High's 8 x 40 torus; Medium and Low take 6 x 24
  // (the ring is 0.16 m thick: the difference is not visible at their pixel ratios)
  const HOLE_RES = { high: [8, 40], medium: [6, 24], low: [6, 20] };
  let holeRes = null;
  function holeGeometry() {
    holeRes = HOLE_RES[PF.render.quality] || HOLE_RES.high;
    return new THREE.TorusGeometry(HOLE_R, 0.16, holeRes[0], holeRes[1]);
  }

  function build(ctx) {
    if (!M) { M = new THREE.Matrix4(); M2 = new THREE.Matrix4(); V = new THREE.Vector3(); Q = new THREE.Quaternion(); S = new THREE.Vector3(); BASEQ = new THREE.Quaternion(); YUP = new THREE.Vector3(0, 1, 0); PIV = new THREE.Vector3(); }
    const B = ctx.built;
    const F = B.formula = formulaOf(ctx.repo);   // the same formula layout() placed (same seed)
    const col = new THREE.Color();
    const cw = (GRID.x1 - GRID.x0) / GRID.cols, ch = (GRID.y1 - GRID.y0) / GRID.rows;
    const closed = [], border = [], rings = [], hatch = [];
    F.clauses.forEach((c, k) => {
      const s = ctx.sAt(FIRST + STEP * k);
      const lit = new Map(c.lits.map((l) => [l.cell, l]));
      for (let cell = 0; cell < 6; cell++) {
        const cx = GRID.x0 + (cell % 3 + 0.5) * cw, cy = GRID.y0 + (Math.floor(cell / 3) + 0.5) * ch;
        const l = lit.get(cell);
        if (!l) { closed.push({ s, x: cx, y: cy }); continue; }
        border.push({ s, x: cx, y: cy + ch / 2 - 0.15, sx: cw, sy: 0.3 }, { s, x: cx, y: cy - ch / 2 + 0.15, sx: cw, sy: 0.3 },
          { s, x: cx - cw / 2 + 0.15, y: cy, sx: 0.3, sy: ch }, { s, x: cx + cw / 2 - 0.15, y: cy, sx: 0.3, sy: ch });
        rings.push({ s, x: cx, y: cy, truth: l.truth });
        if (!l.truth) hatch.push({ s, x: cx, y: cy });
      }
    });
    const bend = (m) => PF.render.bend(m);
    B.panels = new THREE.InstancedMesh(new THREE.BoxGeometry(cw - 0.1, ch - 0.1, 0.4), bend(new THREE.MeshStandardMaterial({ color: PF.color(FRAME), roughness: 0.6, metalness: 0.05 })), closed.length);
    closed.forEach((p, i) => { ctx.path.matrixAt(p.s, p.x, p.y, M); B.panels.setMatrixAt(i, M); });
    B.borders = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.4), bend(new THREE.MeshStandardMaterial({ color: PF.color(FRAME), roughness: 0.6 })), border.length);
    border.forEach((p, i) => { ctx.path.matrixAt(p.s, p.x, p.y, M, { scale: V.set(p.sx, p.sy, 1) }); B.borders.setMatrixAt(i, M); });
    B.holes = new THREE.InstancedMesh(holeGeometry(), bend(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: 0xffffff, emissiveIntensity: 0.0 })), rings.length);
    rings.forEach((p, i) => { ctx.path.matrixAt(p.s, p.x, p.y, M); B.holes.setMatrixAt(i, M); B.holes.setColorAt(i, PF.colorInto(p.truth ? GOLD : SLATE, col)); });
    B.holes.instanceColor.needsUpdate = true;
    B.glow = new THREE.InstancedMesh(new THREE.CircleGeometry(HOLE_R * 1.35, 32), bend(new THREE.MeshBasicMaterial({ color: PF.color(GOLD), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })), rings.filter((p) => p.truth).length);
    rings.filter((p) => p.truth).forEach((p, i) => { ctx.path.matrixAt(p.s + 0.25, p.x, p.y, M); B.glow.setMatrixAt(i, M); });
    B.membranes = new THREE.InstancedMesh(new THREE.CircleGeometry(HOLE_R - 0.05, 32), bend(new THREE.MeshBasicMaterial({ color: PF.color(MEMBRANE), transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })), Math.max(1, hatch.length));
    B.hatch = new THREE.InstancedMesh(hatchGeometry(), bend(new THREE.MeshBasicMaterial({ color: PF.color('#8a1f1a') })), Math.max(1, hatch.length));
    hatch.forEach((p, i) => { ctx.path.matrixAt(p.s, p.x, p.y, M); B.membranes.setMatrixAt(i, M); B.hatch.setMatrixAt(i, M); });
    B.membranes.count = B.hatch.count = hatch.length;
    for (const m of [B.panels, B.borders, B.holes, B.glow, B.membranes, B.hatch]) { m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; ctx.root.add(m); }
    PF.bus.on('quality:change', () => {
      if ((HOLE_RES[PF.render.quality] || HOLE_RES.high) === holeRes) return;
      const old = B.holes.geometry;
      B.holes.geometry = holeGeometry();
      old.dispose();
    });

    // Wall A on the horizon, ahead and to the right, with its plaque
    B.wallS = ctx.sAt(SEC) + 140;      // about 350 m ahead at the last clause: inside the coast fog, readable
    B.wall = ctx.assets.get('wall_a');
    B.wall.matrixAutoUpdate = false;
    ctx.path.matrixAt(Math.min(B.wallS, ctx.path.length - 1), 78, -14, B.wall.matrix, { facing: 'back', yaw: -0.45 });
    ctx.root.add(B.wall);
    B.plaque = new THREE.Mesh(new THREE.PlaneGeometry(29, 11.6), bend(new THREE.MeshBasicMaterial({ map: plaqueTexture(), transparent: true, depthWrite: false })));
    B.plaque.name = '3sat:plaque';
    B.plaque.matrixAutoUpdate = false;
    ctx.root.add(B.plaque);
    B.nodes = null;
    PF.bus.on('asset:ready', (p) => { if (p && p.id === 'wall_a') B.nodes = null; });
    // Wall A's far card (LOOK's sky) stands on the horizon from the repo before 3sat until 3sat is passed
    const idx = ctx.slot.index, pos = new THREE.Vector3().setFromMatrixPosition(B.wall.matrix);
    const card = (on) => {
      const sky = PF.sky;
      if (!sky || typeof sky.setHorizon !== 'function') return;
      sky.setHorizon('wallA', on ? { on: true, pos, width: 120, height: 50, color: PF.data.constants.wallA } : null);
    };
    PF.bus.on('repo:enter', (p) => { if (p && p.slot === idx - 1) card(true); });
    PF.bus.on('repo:exit', (p) => { if (p && p.slot === idx) card(false); });
    PF.bus.on('run:start', () => card(false));
    PF.bus.on('run:rollback', () => card(false));
    PF.bus.on('phase:change', (p) => { if (p && p.to === 'title') card(false); });

    // the domino chain: 9 dominoes (30 m) at 19.5 m spacing, leading up to the foot of Wall A
    const wallPos = new THREE.Vector3().setFromMatrixPosition(B.wall.matrix), road = new THREE.Vector3();
    ctx.path.toWorld(ctx.sAt(13), 12, -3, road);
    const dir = new THREE.Vector3(wallPos.x - road.x, 0, wallPos.z - road.z).normalize();
    B.dominoes = new THREE.InstancedMesh(new THREE.BoxGeometry(11, 30, 3), bend(new THREE.MeshStandardMaterial({ color: PF.color('#f5f1e6'), roughness: 0.55, emissive: PF.color('#4fb3bf'), emissiveIntensity: 0.18 })), CLAUSES);
    B.dominoes.frustumCulled = false;
    B.chain = [];
    for (let i = 0; i < CLAUSES; i++) B.chain.push(new THREE.Vector3().copy(wallPos).addScaledVector(dir, -(176 - 19.5 * i)));
    B.chainYaw = Math.atan2(dir.x, dir.z);
    B.chainAxis = new THREE.Vector3(dir.z, 0, -dir.x).normalize();   // up x dir: they fall along dir, into the wall
    ctx.root.add(B.dominoes);
    poseDominoes(B, -1);
  }

  // Domino i stands on its base and tips forward along the chain once the topple reaches it, pivoting on its
  // leading bottom edge (cosmetic).
  function poseDominoes(B, t) {
    BASEQ.setFromAxisAngle(YUP, B.chainYaw);
    for (let i = 0; i < CLAUSES; i++) {
      const k = t < 0 ? 0 : PF.util.clamp((t - i * 0.16) / 0.34, 0, 1);
      Q.setFromAxisAngle(B.chainAxis, k * k * 1.25).multiply(BASEQ);
      PIV.set(0, 0, 1.5).applyQuaternion(BASEQ).add(B.chain[i]);   // the leading bottom edge
      V.set(0, 15, -1.5).applyQuaternion(Q).add(PIV);               // the centre, about the pivot
      B.dominoes.setMatrixAt(i, M.compose(V, Q, S.set(1, 1, 1)));
    }
    B.dominoes.instanceMatrix.needsUpdate = true;
  }

  // ---- runtime ---------------------------------------------------------------------------------------------------
  function enter(ctx) {
    const l = ctx.local;
    l.k = 0;              // gates crossed
    l.sat = 0;            // clauses satisfied
    l.prevTau = -1;
    l.judged = false;
    l.satAt = -1;
    ctx.ui.hud.readout(ID, null);
  }

  function cellAt(x, y) {
    const col = Math.floor((x - GRID.x0) / ((GRID.x1 - GRID.x0) / GRID.cols));
    const row = Math.floor((y - GRID.y0) / ((GRID.y1 - GRID.y0) / GRID.rows));
    return col < 0 || col >= GRID.cols || row < 0 || row >= GRID.rows ? -1 : row * GRID.cols + col;
  }

  function update(ctx) {
    const l = ctx.local, B = ctx.built;
    if (l.k === undefined) enter(ctx);
    const tau = ctx.time.tau;
    while (l.k < CLAUSES && tau >= FIRST + STEP * l.k) {
      const c = B.formula.clauses[l.k];
      const cell = cellAt(ctx.player.x, ctx.player.y);
      const lit = c.lits.find((q) => q.cell === cell);
      if (lit && lit.truth) { l.sat++; ctx.audio.play('tick', { gain: -12, rate: 1.0 + 0.05 * l.sat }); }
      l.k++;
      ctx.ui.hud.readout(ID, 'clauses ' + l.sat + '/' + CLAUSES);
    }
    if (!l.judged && tau >= SAT_AT) {
      l.judged = true;
      const ok = l.sat === CLAUSES;
      if (ok) { l.satAt = PF.time.t; ctx.ui.hud.readout(ID, 'SAT'); }
      ctx.hero.result(ok, 'SAT');
    }
  }

  function frame(ctx) {
    const B = ctx.built, l = ctx.local;
    if (!B.nodes) {
      const crack = B.wall.getObjectByName('crack'), sock = B.wall.getObjectByName('socket_banner');
      B.nodes = { crack, sock };
      B.wall.updateMatrixWorld(true);
      if (sock) { sock.updateWorldMatrix(true, false); B.plaque.matrix.copy(sock.matrixWorld); }
      else B.plaque.matrix.copy(B.wall.matrix).multiply(M2.makeTranslation(0, 33, -3.5));
      B.plaque.matrix.multiply(M2.makeRotationY(Math.PI)).multiply(M2.makeTranslation(0, 0, 0.12));
      if (B.wall.parent) B.plaque.matrix.premultiply(M2.copy(B.wall.parent.matrixWorld).invert());
    }
    const t = l && l.satAt >= 0 ? PF.time.t - l.satAt : -1;
    poseDominoes(B, t);
    if (B.nodes.crack) B.nodes.crack.scale.y = t < 0 ? 0.001 : PF.util.clamp((t - CLAUSES * 0.16) / 0.9, 0.001, 1);
    // Medium and Low draw the clause frames once the first one is within PF.render.reach() (Wall A stays up)
    const near = ctx.sAt(FIRST) - ctx.player.s <= (PF.render.reach ? PF.render.reach() : Infinity);
    for (const m of [B.panels, B.borders, B.holes, B.glow, B.membranes, B.hatch]) m.visible = near;
    const pulse = 0.5 + 0.5 * Math.sin(PF.time.t * 3);
    B.holes.material.emissiveIntensity = 0.12 + 0.18 * pulse;
    B.glow.material.opacity = 0.14 + 0.14 * pulse;
  }

  function exit(ctx) { ctx.ui.hud.readout(ID, null); }
  function reset(ctx) { enter(ctx); }

  function selfTest(L) {
    const out = [];
    const p = layout(L), r = L.repo;
    if (p.stars.length !== r.stars) out.push({ code: '3sat:stars', msg: p.stars.length + ' stars, data ' + r.stars });
    if (p.motes.length !== r.motes) out.push({ code: '3sat:motes', msg: p.motes.length + ' motes, data ' + r.motes });
    if (p.bugs.length !== r.bugs) out.push({ code: '3sat:bugs', msg: p.bugs.length + ' bugs, data ' + r.bugs });
    if (p.rings.length !== r.rings.count) out.push({ code: '3sat:rings', msg: p.rings.length + ' rings, data ' + r.rings.count });
    const F = formulaOf(r);
    let prev = null;
    F.clauses.forEach((c, k) => {
      if (!c) { out.push({ code: '3sat:clause', msg: 'clause ' + (k + 1) + ' could not be drawn' }); return; }
      const n = c.lits.filter((q) => q.truth).length;
      const sat = c.lits.some((q) => (F.assign[q.v] !== q.neg) && q.truth);
      if (n < 1 || n > 2 || !sat) out.push({ code: '3sat:clause', msg: 'clause ' + (k + 1) + ' has ' + n + ' true literals' });
      const trues = c.lits.filter((q) => q.truth).map((q) => STATIONS[q.cell]);
      if (prev && !prev.every((a) => trues.some((b) => reach(a, b, STEP)))) out.push({ code: '3sat:reach', msg: 'clause ' + (k + 1) + ' has no true hole reachable from clause ' + k });
      prev = trues;
    });
    return out;
  }

  PF.register('hero', ID, {
    repo: ID, seconds: SEC, prebuild: true,
    layout, build, enter, update, frame, exit, reset, selfTest,
  });
}());
