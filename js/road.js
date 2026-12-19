/* Proof of Flight · js/road.js · owner WORLD · plank ribbon, hash tiles, re-weave, lazy tiles, tip · public API: PF.road */
(function () {
  'use strict';
  // The road under the corridor (GAME_DESIGN 6, 9.4, 9.12, 14). Planks (two boards a row, every 1.45 m) in the era's
  // plank colours until the hash-tile eras; from loom-1's genesis tile (its slot +1.0 s) the road is a honeycomb of
  // hex tiles in rows every 6 m, row k stamped with the first 8 hex characters of hashchain.hex[k] (one glyph atlas
  // of 128 slots for the nearest rows). Before loom-1 wakes the clock everything is planks; reweave() sends the
  // flip wave down the road (loom-1 calls it at tau 1.0; if nobody has by the time the player is past the genesis
  // tile, the road starts it itself). lazy() is lean-svm-jit's compile-ahead mode; the last rows before the end
  // of the road are still being laid. All of it is drawn from ring buffers of instances that follow the player;
  // nothing here touches the simulation.

  const PLANK_PITCH = 1.45, PLANK_W = 7.6, PLANK_D = 1.15, BOARD_X = 3.95;
  const ROW_M = 6, TILE_R = 2.0, TILE_GAP = 0.93;
  const SUB_A = [-6.928, -3.464, 0, 3.464, 6.928], SUB_B = [-5.196, -1.732, 1.732, 5.196];
  const RAIL_X = 8.45, RAIL_SEG = 6;
  const TILE_ERAS = { III: 1, IV: 1 };                     // GAME_DESIGN 6: hash tiles from The Loom on
  const SLATE = '#6f8fa8', COPPER = '#dea584', DASH = '#9a6a48';   // lean-svm-jit: sBPF slate, x86-64 copper
  const WINDOW = { high: [150, 900], medium: [120, 700], low: [100, 520] };
  const GLYPHS = 128, ATLAS_W = 1024, ATLAS_H = 512, SLOT_W = 128, SLOT_H = 32;
  const WEAVE_SEC = 2.5;

  const U = PF.util;
  // scratch objects, made in init() (nothing here touches THREE while the file loads: the no-engine path)
  let M = null, R = null, ZERO = null, C = null;
  function scratch() {
    if (M) return;
    M = new THREE.Matrix4(); R = new THREE.Matrix4(); ZERO = new THREE.Matrix4().makeScale(0, 0, 0); C = new THREE.Color();
  }
  const OPT = { facing: undefined, yaw: 0, pitch: 0, roll: 0, scale: { x: 1, y: 1, z: 1 } };

  let ready = false;
  const queue = [];
  let genesis = Infinity, endS = 0, tipS0 = Infinity;
  let plank = null, rail = null, tile = null, glyph = null;
  let weave = null;                // { s0, t0, speed }
  const lazyState = { on: false, aheadSec: 0.9, widthM: 4, compiled: null };
  let lastS = -1e9, lastTier = '', dirtyAll = true, frames = 0;
  let eraCol = null;               // per-era colour sets (linear THREE.Colors), from the palettes
  let lastPlankEra = 'I';

  const quality = () => (PF.render && WINDOW[PF.render.quality] ? PF.render.quality : 'high');
  const winCache = { tier: '', win: [150, 900] };
  // [behind, ahead] in metres from PF.render.tier() (it stores behind as a negative offset), else the table; per tier
  function windowOf(q) {
    if (winCache.tier !== q) {
      let w = WINDOW[q];
      try { const t = PF.render && typeof PF.render.tier === 'function' ? PF.render.tier() : null; if (t && Array.isArray(t.window)) w = [Math.abs(t.window[0]), Math.abs(t.window[1])]; } catch (e) { w = WINDOW[q]; }
      winCache.tier = q;
      winCache.win = w;
    }
    return winCache.win;
  }
  const playerS = () => (PF.player && Number.isFinite(PF.player.s) ? PF.player.s : 0);
  const playerX = () => (PF.player && Number.isFinite(PF.player.x) ? PF.player.x : 0);
  // a deterministic [0, 1) per integer (colour jitter, dashed tiles)
  const hash01 = (n) => { let h = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

  // ---- colours by s ------------------------------------------------------------------------------------------------
  function buildColours() {
    const out = {};
    for (const e of PF.data.eras) {
      const p = e.palette;
      out[e.id] = { a: PF.color(p.roadA), b: PF.color(p.roadB), rail: PF.color(p.rail || p.roadB), seam: PF.color(p.rail || p.roadB) };
      if (e.tipPalette) out.tip = { a: PF.color(e.tipPalette.roadA), b: PF.color(e.tipPalette.roadB), rail: PF.color(e.tipPalette.rail || e.tipPalette.roadB) };
    }
    out.IV.seam = PF.color(PF.data.eras[3].palette.roadA).multiplyScalar(0.62);
    if (out.tip) out.tip.seam = out.tip.a.clone().multiplyScalar(0.7);
    return out;
  }
  // era blend factor across each era gate span (the road changes colour through the 3 s gate)
  function eraMix(s) {
    const eras = PF.layout.eras;
    for (let k = eras.length - 1; k > 0; k--) {
      const g = eras[k].gate;
      if (g && s >= g.s0) return { from: eras[k - 1].id, to: eras[k].id, f: U.smoothstep(g.s0, g.s1, s) };
    }
    return { from: eras[0].id, to: eras[0].id, f: 1 };
  }
  // planks keep the last plank era's colours on into the hash-tile eras (until the weave replaces them)
  function plankSet(id) { return TILE_ERAS[id] ? eraCol[lastPlankEra] : eraCol[id]; }
  function plankColour(s, alt, jitter, out) {
    const m = eraMix(s);
    const A = plankSet(m.from), B = plankSet(m.to);
    out.copy(alt ? A.b : A.a).lerp(alt ? B.b : B.a, m.f).multiplyScalar(0.94 + 0.12 * jitter);
    return out;
  }
  function railColour(s, out) { const m = eraMix(s); return out.copy(plankSet(m.from).rail).lerp(plankSet(m.to).rail, m.f); }

  // ---- the state of a row -------------------------------------------------------------------------------------------
  // 0 plank, 1 tile; tiles only from the genesis row on, once the weave front has passed (or the player is beyond it)
  function weaveFront() {
    if (!weave) return -Infinity;
    return weave.s0 + weave.speed * Math.max(0, PF.time.t - weave.t0);
  }
  function tiled(s) { return s >= genesis - 1e-6 && s <= weaveFront(); }

  // ---- instanced pieces -------------------------------------------------------------------------------------------
  // the ring buffers hold the High window; a smaller tier uses (and draws) only the rows its window needs
  // Low draws lighter pieces: a hex tile's top only (4 of its 16 triangles; the substrate shows in the seams) and a
  // plank without its raised inset (12 of 24); High and Medium draw the full pieces
  const lite = { tile: null, plank: null, tileFull: null, plankFull: null };
  function liteGeometries() {
    const full = tile.im.geometry, pos = full.attributes.position;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos.array.slice(0, 36), 3));   // hexGeo writes the 4 top triangles first
    g.computeVertexNormals();
    lite.tile = g; lite.tileFull = full;
    const G = PF.procgen.geo;
    const pg = G.merge([G.box(1, 0.22, 1, 0, -0.11, 0)]);
    G.grad(pg, -0.22, 0.0, 0.7, 1);
    lite.plank = pg; lite.plankFull = plank.im.geometry;
  }
  function sizeRings(span) {
    const low = quality() === 'low';
    if (!lite.tile) liteGeometries();
    tile.im.geometry = low ? lite.tile : lite.tileFull;
    plank.im.geometry = low ? lite.plank : lite.plankFull;
    const fit = (pc, per, pitch) => {
      pc.rows = Math.min(pc.cap / per, Math.ceil(span / pitch) + 3);
      pc.im.count = pc.rows * per;
      pc.written.fill(-1 >>> 1);
      for (let i = 0; i < pc.cap; i++) pc.im.setMatrixAt(i, ZERO);
      pc.dirtyM = true;
    };
    fit(plank, 2, PLANK_PITCH);
    fit(rail, 2, RAIL_SEG);
    fit(tile, 9, ROW_M);
  }
  function instanced(geo, mat, cap, name) {
    const im = new THREE.InstancedMesh(geo, mat, cap);
    im.name = 'road:' + name;
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < cap; i++) im.setMatrixAt(i, ZERO);
    im.count = cap;
    PF.render.roots.world.add(im);
    return { im, cap, rows: cap, written: new Int32Array(cap).fill(-1 >>> 1), dirtyM: false, dirtyC: false };
  }
  const lambert = (hex, o) => PF.render.bend(new THREE.MeshLambertMaterial(Object.assign({ color: PF.color(hex) }, o || {})));

  function writePlankRow(k) {
    const slot = (k % plank.rows) * 2;
    const s = k * PLANK_PITCH;
    for (let b = 0; b < 2; b++) {
      const i = slot + b;
      const show = s >= 0 && s <= endS && !tiled(s);
      if (!show) { plank.im.setMatrixAt(i, ZERO); continue; }
      const j = hash01(k * 2 + b);
      OPT.facing = undefined; OPT.yaw = (j - 0.5) * 0.014; OPT.pitch = 0; OPT.roll = 0;
      OPT.scale.x = PLANK_W * (0.97 + 0.06 * hash01(k * 7 + b)); OPT.scale.y = 1; OPT.scale.z = PLANK_D;
      PF.path.matrixAt(s + (j - 0.5) * 0.08, (b ? 1 : -1) * BOARD_X, 0, M, OPT);
      plank.im.setMatrixAt(i, M);
      plankColour(s, (k + b) % 2 === 1, hash01(k * 13 + b * 5), C);
      plank.im.setColorAt(i, C);
    }
    plank.dirtyM = plank.dirtyC = true;
  }

  function writeRailRow(q) {
    const slot = (q % rail.rows) * 2;
    const s = q * RAIL_SEG + RAIL_SEG / 2;
    for (let b = 0; b < 2; b++) {
      const i = slot + b;
      if (s < 0 || s > endS) { rail.im.setMatrixAt(i, ZERO); continue; }
      OPT.facing = undefined; OPT.yaw = 0; OPT.pitch = 0; OPT.roll = 0;
      OPT.scale.x = 0.34; OPT.scale.y = 0.42; OPT.scale.z = RAIL_SEG + 0.08;
      PF.path.matrixAt(s, (b ? 1 : -1) * RAIL_X, 0.21, M, OPT);
      rail.im.setMatrixAt(i, M);
      rail.im.setColorAt(i, tiled(s) || s >= genesis && weave ? eraColAt(s, 'seam', C) : railColour(s, C));
    }
    rail.dirtyM = rail.dirtyC = true;
  }
  function eraColAt(s, key, out) {
    const id = PF.layout.eraAt(s);
    const set = s >= tipS0 && eraCol.tip ? eraCol.tip : eraCol[id];
    return out.copy(set[key] || set.a);
  }

  // tile row j: 9 tiles (5 at s, 4 offset half a tile at s + 3)
  function writeTileRow(j) {
    const slot = (j % tile.rows) * 9;
    const s0 = genesis + j * ROW_M;
    const s = playerS();
    const lz = lazyState.on;
    const ahead = lz ? lazyState.aheadSec * PF.layout.vNominalAt(s) : Infinity;
    for (let t = 0; t < 9; t++) {
      const i = slot + t;
      const sub = t < 5 ? 0 : 1;
      const ts = s0 + sub * 3;
      const tx = sub ? SUB_B[t - 5] : SUB_A[t];
      if (j < 0 || ts > endS + 2 || !tiled(ts) || (lz && ts > s + ahead)) { tile.im.setMatrixAt(i, ZERO); continue; }
      // the flip wave: tiles rise from flat behind the front; the tip: the last rows are still being laid
      let lift = 0, tilt = 0, sc = TILE_R * TILE_GAP;
      if (weave) {
        const behind = weaveFront() - ts;
        if (behind < 14) { const u = U.clamp(behind / 14, 0, 1); tilt = (1 - u) * Math.PI * 0.5; lift = 0.6 * Math.sin(u * Math.PI); }
      }
      if (ts > endS - 90) {
        const u = U.clamp((s + 70 - ts) / 55, 0, 1);
        const e = 1 - u;
        lift += 3.2 * e * e + 0.6 * e * hash01(j * 9 + t);
        tilt += 0.5 * e * (hash01(j * 31 + t) - 0.5);
      }
      OPT.facing = undefined; OPT.yaw = Math.PI / 6; OPT.pitch = tilt; OPT.roll = 0;
      OPT.scale.x = sc; OPT.scale.y = 1; OPT.scale.z = sc;
      PF.path.matrixAt(ts, tx, lift, M, OPT);
      tile.im.setMatrixAt(i, M);
      if (lz || (lazyState.compiled && lazyState.compiled[j * 9 + t])) {
        const id = j * 9 + t;
        if (lz && !lazyState.compiled[id] && ts - s < 6 && Math.abs(tx - playerX()) < lazyState.widthM) lazyState.compiled[id] = 1;
        PF.colorInto(lazyState.compiled[id] ? (hash01(id * 3) < 0.15 ? DASH : COPPER) : SLATE, C);
      } else {
        eraColAt(ts, 'a', C).multiplyScalar(0.95 + 0.08 * hash01(j * 9 + t));
      }
      tile.im.setColorAt(i, C);
    }
    tile.dirtyM = tile.dirtyC = true;
  }

  // ---- glyphs: 8 hex characters per row, from one canvas atlas of 128 slots ---------------------------------------
  function buildGlyphs() {
    let canvas = null;
    try { canvas = document.createElement('canvas'); canvas.width = ATLAS_W; canvas.height = ATLAS_H; } catch (e) { canvas = null; }
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(2.9, 2.9 * SLOT_H / SLOT_W);
    const aSlot = new THREE.InstancedBufferAttribute(new Float32Array(GLYPHS * 2), 2);
    geo.setAttribute('aSlot', aSlot);
    const mat = PF.render.bend(new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.45, toneMapped: false }));
    const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
    mat.onBeforeCompile = function (shader, renderer) {
      if (typeof prev === 'function') prev.call(this, shader, renderer);
      shader.vertexShader = 'attribute vec2 aSlot;\n' + shader.vertexShader.replace('#include <uv_vertex>',
        '#ifdef USE_UV\n\tvUv = aSlot + uv * vec2(' + (SLOT_W / ATLAS_W).toFixed(6) + ', ' + (SLOT_H / ATLAS_H).toFixed(6) + ');\n#endif');
    };
    mat.customProgramCacheKey = function () { return (typeof prevKey === 'function' ? prevKey.call(this) : '') + '|pf-glyph'; };
    const im = new THREE.InstancedMesh(geo, mat, GLYPHS);
    im.name = 'road:glyphs';
    im.frustumCulled = false;
    im.matrixAutoUpdate = false;
    for (let i = 0; i < GLYPHS; i++) im.setMatrixAt(i, ZERO);
    PF.render.roots.world.add(im);
    return { im, canvas, ctx: canvas.getContext('2d'), tex, aSlot, rows: new Int32Array(GLYPHS).fill(-1), state: new Int32Array(GLYPHS).fill(-1), pending: false, lastUpload: -1 };
  }
  function writeGlyph(j) {
    const g = glyph;
    const slot = ((j % GLYPHS) + GLYPHS) % GLYPHS;
    const s = genesis + j * ROW_M;
    const show = j >= 0 && s <= endS && tiled(s) && !(lazyState.on && s > playerS() + lazyState.aheadSec * PF.layout.vNominalAt(playerS()));
    const st = j * 2 + (show ? 1 : 0);
    if (g.state[slot] === st && !g.im.userData.dirty) return;
    g.state[slot] = st;
    if (!show) { g.im.setMatrixAt(slot, ZERO); g.im.instanceMatrix.needsUpdate = true; return; }
    if (g.rows[slot] !== j) {
      g.rows[slot] = j;
      const c = slot % 8, r = Math.floor(slot / 8);
      const x = c * SLOT_W, y = r * SLOT_H;
      const ctx = g.ctx;
      ctx.clearRect(x, y, SLOT_W, SLOT_H);
      ctx.fillStyle = PF.layout.eraAt(s) === 'III' ? PF.data.eras[2].palette.roadB : PF.data.eras[3].palette.roadB;
      ctx.font = '700 25px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(api.tileHex(j), x + SLOT_W / 2, y + SLOT_H / 2 + 1);
      g.aSlot.setXY(slot, c * SLOT_W / ATLAS_W, 1 - (r + 1) * SLOT_H / ATLAS_H);
      g.aSlot.needsUpdate = true;
      g.pending = true;
    }
    OPT.facing = undefined; OPT.yaw = 0; OPT.pitch = 0; OPT.roll = 0; OPT.scale.x = 1; OPT.scale.y = 1; OPT.scale.z = 1;
    PF.path.matrixAt(s, 0, 0.035, M, OPT);
    R.makeRotationX(-Math.PI / 2);
    M.multiply(R);
    g.im.setMatrixAt(slot, M);
    g.im.instanceMatrix.needsUpdate = true;
  }

  // ---- the substrate under the tiles: one ribbon in the seam colour along the whole hash road, drawn through a
  // draw range that follows the window and the weave front (one draw call, only the window's triangles)
  let substrate = null;
  const SUB_STEP = 3;
  function buildChunks() {
    if (!(genesis < endS)) return;
    const HALF = 9.0, a0 = genesis - 3, b0 = endS + 2;
    const mat = PF.render.bend(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }));
    const P = new THREE.Vector3(), Q = new THREE.Vector3();
    const n = Math.max(2, Math.ceil((b0 - a0) / SUB_STEP) + 1);
    const pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 3);
    const idx = new Uint32Array((n - 1) * 6);
    for (let k = 0; k < n; k++) {
      const sk = Math.min(b0, a0 + k * SUB_STEP);
      PF.path.toWorld(sk, -HALF, -0.16, P);
      PF.path.toWorld(sk, HALF, -0.16, Q);
      pos.set([P.x, P.y, P.z, Q.x, Q.y, Q.z], k * 6);
      eraColAt(sk, 'seam', C);
      col.set([C.r, C.g, C.b, C.r, C.g, C.b], k * 6);
      if (k) idx.set([2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1], (k - 1) * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    geo.setDrawRange(0, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'road:substrate';
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.visible = false;
    PF.render.roots.world.add(mesh);
    substrate = { mesh, a0, rows: n - 1 };
  }
  function rangeSubstrate(lo, hi) {
    if (!substrate) return;
    const top = Math.min(hi, weaveFront());
    const k0 = Math.max(0, Math.floor((lo - substrate.a0) / SUB_STEP));
    const k1 = Math.min(substrate.rows, Math.ceil((top - substrate.a0) / SUB_STEP));
    substrate.mesh.visible = k1 > k0;
    if (k1 > k0) substrate.mesh.geometry.setDrawRange(k0 * 6, (k1 - k0) * 6);
  }

  // ---- the overview ribbon: the whole road as one thin paper strip for the title, dive and finale shots -----------------
  let overview = null;
  const OVERVIEW_PHASES = { title: 1, dive: 1, ending: 1, end: 1, boot: 1 };
  // the title is a close shot on the percolator slab (PILOT camera.js, WORLD landmarks.js titleAnchor) and the dive
  // cuts from it to the start of the road: the ribbon is for the finale's pull-back then, never drawn on those
  const CLOSE_PHASES = { title: 1, boot: 1, dive: 1 };
  const closeTitle = () => !!(PF.landmarks && typeof PF.landmarks.titleAnchor === 'function' && PF.landmarks.titleAnchor());
  function buildOverview() {
    const STEP = 10, HALF = 8.5;
    const n = Math.floor(endS / STEP) + 2;
    const pos = new Float32Array(n * 6);
    const idx = [];
    const P = new THREE.Vector3(), Q = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const s = Math.min(endS, k * STEP);
      PF.path.toWorld(s, -HALF, -0.45, P);
      PF.path.toWorld(s, HALF, -0.45, Q);
      pos[6 * k] = P.x; pos[6 * k + 1] = P.y; pos[6 * k + 2] = P.z; pos[6 * k + 3] = Q.x; pos[6 * k + 4] = Q.y; pos[6 * k + 5] = Q.z;
      if (k) idx.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const paper = (PF.data.constants && PF.data.constants.gliderPaper) || '#f5f3ee';
    overview = new THREE.Mesh(geo, lambert(paper, { side: THREE.DoubleSide, emissive: PF.color(paper), emissiveIntensity: 0.35 }));
    overview.name = 'road:overview';
    overview.frustumCulled = false;
    overview.matrixAutoUpdate = false;
    PF.render.roots.world.add(overview);
  }

  // ---- per frame -----------------------------------------------------------------------------------------------------
  function refresh(force) {
    const s = playerS();
    const tier = quality();
    const [behind, ahead] = windowOf(tier);
    if (tier !== lastTier) { lastTier = tier; force = true; sizeRings(behind + ahead); }
    if (Math.abs(s - lastS) > 400) force = true;
    lastS = s;
    const lo = s - behind, hi = s + ahead;
    // whole meshes off when none of their rows can show: no draw call for thousands of zero-scaled instances
    const front = weaveFront();
    tile.im.visible = hi > genesis && front > Math.max(lo, genesis);
    plank.im.visible = lo < genesis || !(front >= hi);
    if (glyph) glyph.im.visible = tile.im.visible;
    // planks and rails: rows enter the ring buffers as the window moves; a forced pass rewrites the whole window
    const k0 = Math.max(0, Math.floor(lo / PLANK_PITCH)), k1 = Math.floor(hi / PLANK_PITCH);
    const half = plank.rows;
    for (let k = k0; k <= k1 && k - k0 < half; k++) {
      const slot = k % half;
      if (force || plank.written[slot] !== k) { plank.written[slot] = k; writePlankRow(k); }
    }
    const q0 = Math.max(0, Math.floor(lo / RAIL_SEG)), q1 = Math.floor(hi / RAIL_SEG);
    const rh = rail.rows;
    for (let q = q0; q <= q1 && q - q0 < rh; q++) {
      const slot = q % rh;
      if (force || rail.written[slot] !== q) { rail.written[slot] = q; writeRailRow(q); }
    }
    // tiles: whole rows of 9
    if (genesis < endS) {
      const j0 = Math.max(0, Math.floor((lo - genesis) / ROW_M)), j1 = Math.floor((hi - genesis) / ROW_M);
      const rows = tile.rows;
      for (let j = j0; j <= j1 && j - j0 < rows; j++) {
        const slot = j % rows;
        if (force || tile.written[slot] !== j) { tile.written[slot] = j; writeTileRow(j); }
      }
      if (glyph) {
        const g0 = Math.max(0, Math.floor((s - 30 - genesis) / ROW_M));
        for (let j = g0; j < g0 + GLYPHS; j++) {
          const slot = j % GLYPHS;
          if (force) glyph.state[slot] = -1;
          writeGlyph(j);
        }
        glyph.im.userData.dirty = false;
      }
    }
  }

  // rows that change state in place: the weave front, lazy tiles, the tip being laid
  function refreshDynamic() {
    const s = playerS();
    if (weave && !weave.settled) {
      // only rows inside the window: a row beyond it would evict a live row from its ring-buffer slot
      const [behind, ahead] = windowOf(quality());
      const lo = s - behind + 2, hi = s + ahead - 2;
      const f = weaveFront();
      const top = Math.min(f, hi);
      const a = Math.max(weave.last - 20, lo), b = Math.min(top + 6, hi);
      for (let k = Math.max(0, Math.floor((Math.max(weave.last - 6, lo, genesis - 1)) / PLANK_PITCH) + 1); k * PLANK_PITCH <= b; k++) writePlankRow(k);
      for (let j = Math.max(0, Math.floor((a - genesis) / ROW_M) + 1); genesis + j * ROW_M <= b; j++) writeTileRow(j);
      for (let q = Math.max(0, Math.floor(Math.max(weave.last - 6, lo) / RAIL_SEG) + 1); q * RAIL_SEG <= b; q++) writeRailRow(q);
      if (glyph) glyph.im.userData.dirty = true;
      weave.last = top;
      if (f > hi && PF.time.t - weave.t0 > WEAVE_SEC + 0.5) { weave.settled = true; refresh(true); }
    }
    if (lazyState.on && genesis < endS) {
      const j0 = Math.max(0, Math.floor((s - 20 - genesis) / ROW_M));
      const j1 = Math.floor((s + lazyState.aheadSec * PF.layout.vNominalAt(s) + 8 - genesis) / ROW_M);
      for (let j = j0; j <= j1; j++) writeTileRow(j);
      if (glyph) glyph.im.userData.dirty = true;
    }
    if (s > endS - 300 && genesis < endS) {
      const j0 = Math.max(0, Math.floor((endS - 95 - genesis) / ROW_M));
      for (let j = j0; genesis + j * ROW_M <= endS + 2; j++) writeTileRow(j);
    }
  }

  function upload(pc) {
    if (pc.dirtyM) { pc.im.instanceMatrix.needsUpdate = true; pc.dirtyM = false; }
    if (pc.dirtyC && pc.im.instanceColor) { pc.im.instanceColor.needsUpdate = true; pc.dirtyC = false; }
  }

  // nobody woke the clock: start the wave at the genesis tile, or, when the player is already far past it (a jump,
  // a restored run), lay the whole hash road at once
  function autoWeave() {
    const s = playerS();
    if (!(s > genesis + 2) || !(PF.run && PF.run.state && PF.run.state.active)) return;
    if (!weave || s > weaveFront() + 60) api.reweave(genesis, PF.settings.reduceMotion ? 200 : 400);
  }

  const api = PF.road = {
    // the flip wave from sFrom at speed m/s (loom-1 calls it at tau 1.0); a second call from the same s is ignored
    reweave(sFrom, speed) {
      const s0 = Math.max(genesis, Number(sFrom) || genesis);
      const ps = playerS();
      if (weave && Math.abs(weave.s0 - s0) < 1 && !(ps > weaveFront() + 60)) return;
      weave = { s0, t0: PF.time.t, speed: Math.max(20, Number(speed) || 400), last: s0, settled: false };
      if (ps > s0 + 60) { weave.t0 = PF.time.t - 1e6; weave.last = ps + 1000; weave.settled = true; dirtyAll = true; }   // a jump past it: woven at once
    },
    // lean-svm-jit: tiles exist only aheadSec of travel ahead and compile within widthM of the player's x
    lazy(on, opts) {
      const o = opts || {};
      lazyState.on = !!on;
      if (o.aheadSec !== undefined) lazyState.aheadSec = Math.max(0.1, Number(o.aheadSec) || 0.9);
      if (o.widthM !== undefined) lazyState.widthM = Math.max(0.5, Number(o.widthM) || 4);
      if (on && !lazyState.compiled) lazyState.compiled = new Uint8Array(Math.max(1, Math.ceil((endS - genesis) / ROW_M) + 2) * 9);
      dirtyAll = true;
    },
    // the unfinished tip: rows within 90 m of the road's end are still being laid and settle as you arrive
    tip() { return { s0: tipS0, s1: endS, laid: U.clamp((playerS() - (endS - 160)) / 160, 0, 1) }; },
    tileHex(k) {                       // row k's 8 hex characters (hashchain.hex[k])
      const hc = PF.data && PF.data.hashchain;
      return hc && hc.hex && hc.hex[k] ? hc.hex[k].slice(0, 8) : '';
    },
    // extras: the row under s (-1 on planks), its first n characters, and the genesis tile's s
    rowAt(s) { return Number.isFinite(genesis) && tiled(s) ? Math.floor((s - genesis) / ROW_M + 0.5) : -1; },
    rowHex(k, n) { const hc = PF.data && PF.data.hashchain; return hc && hc.hex && hc.hex[k] ? hc.hex[k].slice(0, n || 12) : ''; },
    get genesisS() { return genesis; },
    get woven() { return !!weave; },
  };

  function findGenesis() {
    const L = PF.layout;
    const e = L.eras.find((x) => TILE_ERAS[x.id]);
    const sl = e && e.slot0 >= 0 ? L.slots[e.slot0] : null;
    return sl ? sl.s0 + 1.0 * sl.v : Infinity;
  }

  function resetWeave(cp) {
    const s = cp && Number.isFinite(cp.s) ? cp.s : 0;
    if (weave && s < genesis) weave = null;
    if (lazyState.on) lazyState.on = false;
    if (lazyState.compiled) lazyState.compiled.fill(0);
    dirtyAll = true;
  }

  PF.register('module', 'road', {
    order: 65,
    init() {
      if (!PF.render.roots.world || !(PF.path.length > 0) || !PF.layout.slots.length) return;
      const t0 = performance.now();
      scratch();
      eraCol = buildColours();
      for (const e of PF.data.eras) if (!TILE_ERAS[e.id]) lastPlankEra = e.id;
      endS = PF.layout.length;
      tipS0 = PF.layout.tip.s0;
      genesis = findGenesis();
      const pl = PF.procgen.plank();
      plank = instanced(pl.geometry, pl.material, 2 * Math.ceil(1060 / PLANK_PITCH), 'planks');
      rail = instanced(new THREE.BoxGeometry(1, 1, 1), lambert('#ffffff'), 2 * Math.ceil(1060 / RAIL_SEG), 'rails');
      const hex = PF.procgen.hexTile();
      tile = instanced(hex.geometry, lambert('#ffffff'), 9 * Math.ceil(1060 / ROW_M), 'tiles');
      plank.rows = plank.cap / 2; rail.rows = rail.cap / 2; tile.rows = tile.cap / 9;   // sizeRings() fits them to the tier
      glyph = buildGlyphs();
      ready = true;
      queue.push(buildOverview, buildChunks);         // built over the first frames, after the title is up
      api.initMs = performance.now() - t0;
      PF.bus.on('run:start', () => resetWeave({ s: 0 }));
      PF.bus.on('run:rollback', (p) => resetWeave(p));
      PF.bus.on('phase:change', (p) => { if (p.to === 'title') resetWeave({ s: 0 }); });
    },
    runStart() {},
    step() {},
    frame() {
      if (!ready) return;
      if (queue.length) queue.shift()();
      frames++;
      if (overview) overview.visible = !!OVERVIEW_PHASES[PF.phase] && !(CLOSE_PHASES[PF.phase] && closeTitle());
      autoWeave();
      if (dirtyAll) { dirtyAll = false; refresh(true); } else refresh(false);
      refreshDynamic();
      { const w = windowOf(quality()), ps = playerS(); rangeSubstrate(ps - w[0], ps + w[1]); }
      upload(plank); upload(rail); upload(tile);
      if (glyph && glyph.pending) {
        const now = frames;
        if (glyph.lastUpload < 0 || now - glyph.lastUpload >= 6 || Math.abs(now - glyph.lastUpload) > 1000) { glyph.tex.needsUpdate = true; glyph.pending = false; glyph.lastUpload = now; }
      }
    },
    reset(cp) { resetWeave(cp); },
    dispose() {},
  });
}());
