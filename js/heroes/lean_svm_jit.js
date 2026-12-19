/* Proof of Flight · js/heroes/lean_svm_jit.js · owner HEROES-B · the lazy JIT (GAME_DESIGN 9.12) · public API: none */
(function () {
  'use strict';
  // lean-svm-jit: an sBPF v0 to v3 to native x86-64 JIT whose output a Lean translation validator checks; the
  // library is a 25 KB, zero DT_NEEDED, strict W^X ELF, and it lazily compiles only the blocks a program reaches,
  // with output that grows only linearly ("no JIT bomb"). From +0.5 to +12 s the world compiles only about 0.9 s
  // ahead of you: fog near 12 m and far 60 m, speed x1.2, and the road's tiles compile within 4 m of your x
  // (PF.road.lazy). Seven pages of three lanes: red W (writable) bars are walls, the one lit X (executable) lane
  // is a safe gate worth 2 motes; a bar is either, never both. A bomb bug at +7 s splits into at most one child
  // per pop, 6 pops at most. Success: no sorry in the lazy section.

  const ID = 'lean-svm-jit';
  const SEC = 14;
  const LAZY = { t0: 0.5, t1: 12.0, speed: 1.2, fogNear: 12, fogFar: 60, aheadSec: 0.9, widthM: 4 };
  const GATES = [1.5, 2.9, 4.3, 5.7, 8.0, 9.4, 10.8];
  const LANES = [-16 / 3, 0, 16 / 3];
  const GRID = { cols: 3, rows: 1, x0: -8, x1: 8, y0: 1, y1: 11 };
  const BOMB = { at: 7.0, pops: 6 };
  const RINGS = [12.5, 13.0, 13.5];
  const RING_XY = [[0, 6], [2, 6.5], [-1.5, 6]];
  const BANNER = '25 KB, zero DT_NEEDED, W^X';
  const SLATE = '#5c6670', COPPER = '#dea584', WRED = '#d9534f', XTEAL = '#7fe0d8';

  const r2 = (x) => Math.round(x * 100) / 100;
  const lanesOf = (repo) => {   // the executable lane of each page (seeded, pure)
    const rng = PF.rng(PF.seedFor(repo.name + ':wx', 1));
    let prev = 1;
    return GATES.map(() => { const k = rng.chance(0.3) ? prev : rng.int(0, 2); prev = k; return k; });
  };
  // the racing line through the X lanes (stars ride it)
  function line(lanes, tau, out) {
    let k = 0;
    while (k < GATES.length - 1 && tau > GATES[k + 1]) k++;
    const a = GATES[k], b = GATES[Math.min(k + 1, GATES.length - 1)];
    const u = b > a ? PF.util.smoothstep(a, b, tau) : 0;
    out.x = PF.util.lerp(LANES[lanes[k]], LANES[lanes[Math.min(k + 1, lanes.length - 1)]], tau < a ? 0 : u);
    out.y = 6 + 1.4 * Math.sin(tau * 2.1);
    return out;
  }

  function layout(L) {
    const r = L.repo, rng = L.rng;
    const lanes = lanesOf(r);
    const p = { x: 0, y: 0 };
    const walls = GATES.map((ds, k) => ({ ds, thickness: 0.5, cells: Object.assign({}, GRID, { open: 1 << lanes[k], soft: 0 }), membrane: 0, cause: 'W bar' }));
    const motes = [];
    GATES.forEach((ds, k) => { motes.push({ ds: r2(ds + 0.06), x: r2(LANES[lanes[k]]), y: 6 }, { ds: r2(ds + 0.14), x: r2(LANES[lanes[k]]), y: 6 }); });
    motes.length = Math.min(motes.length, r.motes);
    while (motes.length < r.motes) motes.push({ ds: r2(11.4 + 0.1 * motes.length), x: 0, y: 6 });
    const stars = [];
    for (let i = 0; i < r.stars; i++) {
      const tau = 1.05 + (11.6 - 1.05) * i / Math.max(1, r.stars - 1);
      line(lanes, tau, p);
      stars.push({ ds: r2(tau), x: r2(p.x), y: r2(p.y) });
    }
    const bugs = [{ ds: BOMB.at, x: 0, y: 6, kind: 'normal', hp: 1, tint: '#ff6a5a', bomb: true }];
    for (let j = 1; j < r.bugs; j++) {
      const k = (j - 1) % (GATES.length - 1);
      const ds = GATES[k] + 0.55 + 0.25 * Math.floor((j - 1) / (GATES.length - 1));
      line(lanes, ds, p);
      bugs.push({ ds: r2(ds), x: r2(PF.util.clamp(p.x + rng.range(-2.4, 2.4), -7, 7)), y: r2(rng.range(3.5, 8.5)) });
    }
    const rings = RINGS.map((ds, i) => ({ ds, x: RING_XY[i][0], y: RING_XY[i][1] }));
    return {
      rings, stars, motes, bugs, walls, hazards: [],
      zones: [{ ds0: LAZY.t0, ds1: LAZY.t1, mods: { speed: LAZY.speed, fogNear: LAZY.fogNear, fogFar: LAZY.fogFar } }],
      wells: [],
      labels: [{ ds: 0.25, x: 0, y: 12.4, text: BANNER, source: 'fact' }],
    };
  }

  // ---- build: the W and X pages (instanced; they compile into view lazily) ----------------------------------------
  function glyph(ch, fill, stroke) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 104px "JetBrains Mono", ui-monospace, monospace';
    g.lineWidth = 8; g.strokeStyle = stroke; g.strokeText(ch, 64, 68);
    g.fillStyle = fill; g.fillText(ch, 64, 68);
    const tex = new THREE.CanvasTexture(cv);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  let M = null, V = null, C = null, C2 = null;   // scratch, made in build() (no THREE at load time)

  function build(ctx) {
    if (!M) { M = new THREE.Matrix4(); V = new THREE.Vector3(); C = new THREE.Color(); C2 = new THREE.Color(); }
    const B = ctx.built;
    const lanes = B.lanes = lanesOf(ctx.repo);
    const cw = (GRID.x1 - GRID.x0) / GRID.cols, ch = GRID.y1 - GRID.y0;
    const bend = (m) => PF.render.bend(m);
    B.wPanels = new THREE.InstancedMesh(new THREE.BoxGeometry(cw - 0.3, ch - 0.2, 0.35), bend(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: PF.color('#3a0d0b'), emissiveIntensity: 1 })), GATES.length * 2);
    B.wGlyphs = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.6, 3.6), bend(new THREE.MeshBasicMaterial({ map: glyph('W', '#fff1c1', '#7a1d18'), transparent: true, depthWrite: false })), GATES.length * 2);
    B.xFrames = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.3), bend(new THREE.MeshBasicMaterial({ color: 0xffffff })), GATES.length * 4);
    B.xGlyphs = new THREE.InstancedMesh(new THREE.PlaneGeometry(4.2, 4.2), bend(new THREE.MeshBasicMaterial({ map: glyph('X', '#e9fffb', '#1f5b60'), transparent: true, depthWrite: false, opacity: 0.85 })), GATES.length);
    B.items = [];          // per page: its instance slots and rest transforms
    GATES.forEach((ds, k) => {
      const s = ctx.sAt(ds);
      const page = { s, w: [], x: [], f: [] };
      for (let lane = 0; lane < 3; lane++) {
        const x = GRID.x0 + (lane + 0.5) * cw, y = GRID.y0 + ch / 2;
        if (lane === lanes[k]) {
          page.x.push({ s: s - 0.05, x, y, sx: 1, sy: 1 });
          page.f.push({ s, x, y: GRID.y1 - 0.2, sx: cw - 0.4, sy: 0.4 }, { s, x, y: GRID.y0 + 0.2, sx: cw - 0.4, sy: 0.4 },
            { s, x: x - cw / 2 + 0.25, y, sx: 0.4, sy: ch }, { s, x: x + cw / 2 - 0.25, y, sx: 0.4, sy: ch });
        } else {
          page.w.push({ s, x, y, sx: 1, sy: 1 });
        }
      }
      B.items.push(page);
    });
    for (const m of [B.wPanels, B.wGlyphs, B.xFrames, B.xGlyphs]) { m.frustumCulled = false; ctx.root.add(m); }
    B.lastK = new Float32Array(GATES.length).fill(-1);
    poseAll(ctx, true);
  }

  // A page compiles into view over the last 6 m of the 0.9 s horizon ahead of you: scale 0 to 1, slate to its colour.
  function poseAll(ctx, force) {
    const B = ctx.built;
    const ahead = LAZY.aheadSec * ctx.slot.v;
    const s = ctx.player.s;
    let wi = 0, xi = 0, fi = 0;
    for (let k = 0; k < B.items.length; k++) {
      const page = B.items[k];
      const d = page.s - s;
      const kk = d < 0 ? 1 : PF.util.clamp((ahead - d) / 6, 0, 1);   // nothing ahead exists beyond 0.9 s
      const changed = force || Math.abs(B.lastK[k] - kk) > 1e-3;
      B.lastK[k] = kk;
      const sc = Math.max(1e-3, kk);
      for (const it of page.w) {
        if (changed) {
          ctx.path.matrixAt(it.s, it.x, it.y, M, { scale: V.set(sc, sc, 1) });
          B.wPanels.setMatrixAt(wi, M);
          ctx.path.matrixAt(it.s - 0.25, it.x, it.y, M, { scale: V.set(sc, sc, 1) });   // a plane faces the player as is
          B.wGlyphs.setMatrixAt(wi, M);
          B.wPanels.setColorAt(wi, PF.colorInto(SLATE, C).lerp(PF.colorInto(WRED, C2), kk));
        }
        wi++;
      }
      for (const it of page.x) {
        if (changed) { ctx.path.matrixAt(it.s, it.x, it.y, M, { scale: V.set(sc, sc, 1) }); B.xGlyphs.setMatrixAt(xi, M); }
        xi++;
      }
      for (const it of page.f) {
        if (changed) {
          ctx.path.matrixAt(it.s, it.x, it.y, M, { scale: V.set(it.sx * sc, it.sy * sc, 1) });
          B.xFrames.setMatrixAt(fi, M);
          B.xFrames.setColorAt(fi, PF.colorInto(SLATE, C).lerp(PF.colorInto(fi % 4 < 2 ? COPPER : XTEAL, C2), kk));
        }
        fi++;
      }
    }
    for (const m of [B.wPanels, B.wGlyphs, B.xFrames, B.xGlyphs]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  // ---- runtime ---------------------------------------------------------------------------------------------------
  function enter(ctx) {
    const l = ctx.local;
    l.base = PF.run.state.sorry.length;
    l.lazy = false;
    l.judged = false;
    l.pops = 0;
    l.bomb = null;
    l.bombS = 0;
  }

  function setLazy(ctx, on) {
    const l = ctx.local;
    if (l.lazy === on) return;
    l.lazy = on;
    const road = PF.road;
    if (road && typeof road.lazy === 'function') road.lazy(on, { aheadSec: LAZY.aheadSec, widthM: LAZY.widthM });
    ctx.ui.hud.readout(ID, on ? 'lazy JIT: compiling 0.9 s ahead' : null);
  }

  function update(ctx) {
    const l = ctx.local;
    if (l.base === undefined) enter(ctx);
    const tau = ctx.time.tau;
    if (tau >= LAZY.t0 && !l.lazy && !l.judged) { setLazy(ctx, true); l.base = PF.run.state.sorry.length; }
    // no JIT bomb: each pop of the bomb releases at most one child, 6 pops at most
    if (!l.bomb) {
      const b = ctx.placed.bugs[0];
      if (b && b.alive) { l.bomb = b; l.bombS = ctx.sAt(BOMB.at); }
    } else if (l.pops < BOMB.pops && !l.bomb.alive) {
      const popped = l.bomb.popped !== undefined ? l.bomb.popped : l.bombS > ctx.player.s - 5;
      if (popped) {
        l.pops++;
        if (l.pops < BOMB.pops && tau < LAZY.t1 - 1) {
          const ds = tau + 0.6;
          const x = PF.util.clamp(ctx.player.x + ctx.rng.range(-3, 3), -6.5, 6.5), y = PF.util.clamp(6 + ctx.rng.range(-2, 2), 3, 9);
          l.bomb = ctx.spawn.bug({ ds, x, y, kind: 'normal', hp: 1, tint: '#ff6a5a' });
          l.bombS = ctx.sAt(ds);
          ctx.ui.hud.readout(ID, 'JIT bomb pops ' + l.pops + '/' + BOMB.pops);
        }
      } else l.pops = BOMB.pops;   // it escaped: the chain ends
    }
    if (!l.judged && tau >= LAZY.t1) {
      l.judged = true;
      setLazy(ctx, false);
      const ok = PF.run.state.sorry.length === l.base;
      ctx.hero.result(ok, 'no JIT bomb');
      ctx.ui.hud.readout(ID, ok ? 'no JIT bomb' : null);
    }
  }

  function frame(ctx) { poseAll(ctx, false); }

  function exit(ctx) { setLazy(ctx, false); ctx.ui.hud.readout(ID, null); }
  function reset(ctx) { if (ctx.local.lazy) setLazy(ctx, false); enter(ctx); ctx.ui.hud.readout(ID, null); }

  function selfTest(L) {
    const out = [];
    const p = layout(L), r = L.repo;
    if (p.stars.length !== r.stars) out.push({ code: 'jit:stars', msg: p.stars.length + ' stars, data ' + r.stars });
    if (p.motes.length !== r.motes) out.push({ code: 'jit:motes', msg: p.motes.length + ' motes, data ' + r.motes });
    if (p.bugs.length !== r.bugs) out.push({ code: 'jit:bugs', msg: p.bugs.length + ' bugs, data ' + r.bugs });
    if (p.rings.length !== r.rings.count) out.push({ code: 'jit:rings', msg: p.rings.length + ' rings, data ' + r.rings.count });
    if (GATES.length * 2 !== r.motes) out.push({ code: 'jit:gates', msg: GATES.length + ' X gates of 2 motes do not make its ' + r.motes + ' motes' });
    return out;
  }

  PF.register('hero', ID, {
    repo: ID, seconds: SEC, prebuild: true,
    layout, build, enter, update, frame, exit, reset, selfTest,
  });
}());
