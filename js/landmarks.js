/* Proof of Flight · js/landmarks.js · owner WORLD · family landmarks, crests, mirror/patched, vines, badges, gates, dominoes, labels' anchors · public API: PF.landmarks */
(function () {
  'use strict';
  // Every repo gets a landmark (GAME_DESIGN 7): its family model on an era-rock islet beside the road, the
  // function crest on socket_crest, glass (mirror forks, on a frosted plinth) or solid with a copper badge plaque
  // (patched forks), the fork vine arcing in from the horizon, a thin light tether to its rings, and a name tag.
  // Placement is static and computed once from data (no randomness); slots stream in and out with the quality
  // tier's window (GAME_DESIGN 18). Also here: the year, era and word gates through the gate models, the era
  // dressing (layer 3), the 63 title dominoes and the finale label bloom. Everything is visual: it runs in frame(),
  // reads the simulation and never writes it.

  const DEG = Math.PI / 180;
  const ROCK = { I: '#c99a72', II: '#a9573f', III: '#2b5049', IV: '#8d7a6c' };     // ASSETS 9: islet rock per era
  const FROST = '#e3eef0';                                                          // a mirror fork's frosted plinth
  const CORAL = ['#e8643c', '#d8434f'];                                             // ASSETS 9 reef coral
  const WINDOW = { high: [150, 900], medium: [120, 700], low: [100, 520] };          // behind, ahead (m)
  const DENSITY = { high: 1, medium: 0.7, low: 0.4 };                                // dressing density
  const CREST_SCALE = 1.5;
  const BASE_Y = -4;                                                                // islet top: 4 m below the road
  const GROUND_Y = -60;                                                             // the ground plane (sky.js)
  const ANIM = {                                                                    // ASSETS 6 animated nodes
    family_rust: { node: 'gear', kind: 'rotZ', rate: 12 * DEG },
    family_go: { node: 'ring', kind: 'rotZ', rate: 15 * DEG },
    family_python: { node: 'coil', kind: 'rotY', rate: 10 * DEG },
    family_erlang: { node: 'bubbles', kind: 'bob', amp: 0.3, hz: 0.35 },
    family_web: { node: 'panels', kind: 'bob', amp: 0.25, hz: 0.3 },
    family_tex: { node: 'page', kind: 'flutter', amp: 6 * DEG, hz: 0.45 },
  };
  const PULSE = { family_cfam: 0.22, family_cuda: 0.9, family_lean: 0.5, family_go: 0.3, family_rust: 0.3 };
  const DRESS = { I: [['dress_reef', 40]], II: [['dress_canyon', 30]], III: [['dress_loom', 40], ['loom_spool', 40]], IV: [['dress_coast', 30]] };

  const U = PF.util;
  // scratch objects, made in init() (nothing here touches THREE while the file loads: the no-engine path)
  let M = null, M2 = null, R = null, S = null, ZERO = null, V = null, V2 = null, C = null;
  function scratch() {
    if (M) return;
    M = new THREE.Matrix4(); M2 = new THREE.Matrix4(); R = new THREE.Matrix4(); S = new THREE.Matrix4();
    ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    V = new THREE.Vector3(); V2 = new THREE.Vector3(); C = new THREE.Color();
  }

  let plans = [];
  let ready = false;
  const queue = [];                // init work spread over the first frames
  let clock = 0;
  const liveSlots = new Map();     // slot index -> state
  const wanted = new Set();        // slots the stream has asked for (its visual window, ARCHITECTURE 7.4)
  const famPools = new Map();      // 'family_x' or 'family_x:glass' -> pool
  const crestPools = new Map();    // 'crest_x' -> pool
  let isletPool = null, badgePool = null;
  let tether = null;
  const wires = new Map();         // slot index -> family_none wire box
  const vines = new Map();         // slot index -> { kind, geo } (the tube, in world space)
  const vineOn = new Set();        // slots whose vine shows
  const vineMesh = {};             // kind ('glass' | 'copper') -> one merged mesh of the vines that show
  let vineDirty = false;
  const hiddenSlots = new Set();
  const attached = new Map();      // slot index -> object whose socket_crest carries the crest
  let lastTier = null;

  const quality = () => (PF.render && WINDOW[PF.render.quality] ? PF.render.quality : 'high');
  function tierRow() { try { return PF.render && typeof PF.render.tier === 'function' ? PF.render.tier() : null; } catch (e) { return null; } }
  const winCache = { tier: '', win: [150, 900] };
  // [behind, ahead] in metres (render.js stores behind as a negative offset); cached per tier
  function windowOf(q) {
    if (winCache.tier !== q) {
      const t = tierRow();
      winCache.tier = q;
      winCache.win = t && Array.isArray(t.window) ? [Math.abs(t.window[0]), Math.abs(t.window[1])] : WINDOW[q];
    }
    return winCache.win;
  }
  function densityOf(q) { const t = tierRow(); return t && Number.isFinite(t.dressing) ? (t.dressing > 1 ? t.dressing / 100 : t.dressing) : DENSITY[q] || 1; }
  const playerS = () => (PF.player && Number.isFinite(PF.player.s) ? PF.player.s : 0);
  const root = () => PF.render.roots.world;

  // ---- instance pools over PF.assets.instanced sets ----------------------------------------------------------
  function pool(id, max, opts) {
    const set = PF.assets.instanced(id, max, opts || {});
    root().add(set.group);
    return { id, set, used: new Uint8Array(set.max) };
  }
  function take(p) {
    for (let i = 0; i < p.set.max; i++) {
      if (p.used[i]) continue;
      p.used[i] = 1;
      if (i + 1 > p.set.count) p.set.count = i + 1;
      return i;
    }
    return -1;
  }
  function give(p, i) {
    if (!p || i < 0) return;
    p.used[i] = 0;
    p.set.setAt(i, ZERO);
    let c = p.set.count;
    while (c > 0 && !p.used[c - 1]) c--;
    p.set.count = c;
  }
  // pools hold at least ASSETS' 8 live instances, and every landmark of their kind for the finale (rust has 22)
  const need = new Map();          // pool key -> landmarks that use it
  function famPool(model, glass) {
    const key = model + (glass ? ':glass' : '');
    if (!famPools.has(key)) famPools.set(key, pool(model, Math.max(8, need.get(key) || 0), glass ? { variant: 'mirror' } : {}));
    return famPools.get(key);
  }
  function crestPool(model) {
    if (!crestPools.has(model)) crestPools.set(model, pool(model, Math.max(8, need.get(model) || 0)));
    return crestPools.get(model);
  }
  function countNeeds() {
    const add = (k) => need.set(k, (need.get(k) || 0) + 1);
    for (const p of plans) {
      if (p.replaced) continue;
      if (p.model) add(p.model + (p.glass ? ':glass' : ''));
      if (p.crestModel) add(p.crestModel);
      add('islet');
      if (p.patched) add('badge_plaque');
    }
  }

  // ---- static plans (data only, computed once) ------------------------------------------------------------
  function defOf(r) { return r.role === 'hero' ? PF.get('hero', r.hero) : r.twist ? PF.get('twist', r.twist) : null; }
  function langColor(r) {
    const l = PF.data.languages[r.language];
    return (l && l.lifted) || r.languageColor || PF.data.constants.noneLanguage;
  }

  function computePlans() {
    const D = PF.data, L = PF.layout;
    let prevSide = -1;
    plans = L.slots.map((sl, i) => {
      const r = sl.repo;
      const fork = r.forkKind === 'mirror' || r.forkKind === 'patched';
      const side = fork ? (r.vineSide === 'L' ? -1 : 1) : -prevSide;
      prevSide = side;
      const k = 1 + 0.18 * Math.log2(1 + (r.stars || 0));
      const c = r.moteCommits === null || r.moteCommits === undefined ? 1 : r.moteCommits;
      const fam = D.families[r.family] || null;
      const model = fam && typeof PF.get('procgen', fam.model) === 'function' ? fam.model : null;
      // GAME_DESIGN 7.1 height stretch, except for families that spin about local Z (a stretched gear turns as an ellipse)
      const hy = ANIM[model] && ANIM[model].kind === 'rotZ' ? 1 : 0.8 + 0.06 * Math.log2(1 + c);
      const crest = D.crests[r.crest] || null;
      const pl = L.placements && L.placements[i];
      const rings = pl ? pl.rings.filter((g) => g.commits !== false) : [];
      const lo = sl.s0 + 10, hi = Math.max(lo, sl.s1 - 10);
      const s = U.clamp(rings.length ? rings[0].s + 18 : sl.sMid, lo, hi);
      const def = defOf(r);
      // a hero whose repo name is itself a model id brings its own landmark (toaster, ASSETS 8); a def may also opt out
      const replaced = (def && def.landmark === false) || (r.role === 'hero' && typeof PF.get('procgen', r.hero) === 'function');
      const his = r.hisCommits === null || r.hisCommits === undefined ? 1 : r.hisCommits;
      return {
        i, repo: r, era: r.era, side, k, hy, s, x: side * Math.max(10 + 6 * k, 9 + 7.1 * k), model, replaced,
        glass: r.forkKind === 'mirror', patched: r.forkKind === 'patched', live: !!r.live,
        color: langColor(r), crestModel: crest ? crest.model : null, crestColor: crest ? crest.color : '#ffffff',
        vine: fork ? { kind: r.forkKind === 'mirror' ? 'glass' : 'copper', radius: r.forkKind === 'mirror' ? 0.3 : 0.3 + 0.25 * Math.log2(1 + his) } : null,
        rings: rings.map((g) => ({ s: g.s, x: g.x, y: g.y })),
        m: new THREE.Matrix4(), crestM: new THREE.Matrix4(), isletM: new THREE.Matrix4(), badgeM: new THREE.Matrix4(),
        anchor: new THREE.Vector3(), ringPoint: new THREE.Vector3(), basePoint: new THREE.Vector3(), top: 10,
      };
    });
  }

  // matrices from the current templates (re-run when a family or crest model arrives)
  function placePlan(p) {
    const yaw = -p.side * 15 * DEG;
    PF.path.matrixAt(p.s, p.x, BASE_Y, p.m, { facing: 'back', yaw, scale: { x: p.k, y: p.k * p.hy, z: p.k } });
    PF.path.matrixAt(p.s, p.x, BASE_Y, p.isletM, { facing: 'back', yaw, scale: { x: p.k, y: p.k * 0.8, z: p.k } });
    // crest on socket_crest, uniform scale k * CREST_SCALE (undo the landmark's height stretch)
    let sock = null;
    if (p.model && !p.replaced) { const nm = PF.assets.nodeMatrix(p.model, 'socket_crest', M2); if (nm) sock = V.setFromMatrixPosition(nm); }
    if (!sock) sock = V.set(0, 9.4, 0);
    p.top = sock.y;
    M.makeTranslation(sock.x, sock.y, sock.z);
    S.makeScale(CREST_SCALE, CREST_SCALE / p.hy, CREST_SCALE);
    p.crestM.multiplyMatrices(p.m, M).multiply(S);
    // the road-facing side for the ring tether and the badge (socket_ring mirrored for left-side landmarks)
    let ring = null;
    if (p.model && !p.replaced) { const nm = PF.assets.nodeMatrix(p.model, 'socket_ring', M2); if (nm) ring = V2.setFromMatrixPosition(nm); }
    if (!ring) ring = V2.set(3, 5, 0);
    ring.x = Math.abs(ring.x) * (p.side > 0 ? 1 : -1);
    p.ringPoint.copy(ring).applyMatrix4(p.m);
    PF.path.toWorld(p.s, p.x, BASE_Y, p.basePoint);
    // badge plaque: at the islet's road-side front corner, facing the player; 4.6 k in from the islet's centre keeps
    // its near edge (half-width 2.4 k at 25 degrees of yaw) outside x +-9 and clear of the rails at every k
    const bx = p.x - p.side * 4.6 * p.k;
    PF.path.matrixAt(p.s - 4.5 * p.k, bx, BASE_Y + 2.4, p.badgeM, { facing: 'back', yaw: -p.side * 25 * DEG, scale: 1.5 * p.k });
    // the name tag floats above the crest
    PF.path.toWorld(p.s, p.x, BASE_Y + sock.y * p.k * p.hy + (2.6 * CREST_SCALE + 2.2) * p.k, p.anchor);
  }

  // ---- slot build and clear -----------------------------------------------------------------------------------------
  const LABEL_STYLE = { name: 'tag', stamp: 'ink', badge: 'glow', bloom: 'tag' };
  function label(text, pos, opts) {
    const o = Object.assign({ pos: pos.clone(), world: true }, opts || {});
    if (!o.style) o.style = LABEL_STYLE[o.kind] || 'tag';
    try { return PF.fx.label(String(text), o); } catch (e) { return null; }
  }

  function buildSlot(i) {
    wanted.add(i);
    makeSlot(i, false);
  }
  // quiet: no labels (the finale's extra landmarks; their names come from the bloom)
  function makeSlot(i, quiet) {
    const p = plans[i];
    if (!ready || !p || liveSlots.has(i) || !nearEnough(p)) return;
    const st = { fp: null, fi: -1, cp: null, ci: -1, ii: -1, bi: -1, labels: [] };
    const hide = hiddenSlots.has(i);
    if (!hide && !p.replaced) {
      if (p.model) {
        const fp = famPool(p.model, p.glass);
        const idx = take(fp);
        if (idx >= 0) {
          st.fp = fp; st.fi = idx;
          fp.set.setAt(idx, p.m);
          fp.set.setColorAt(idx, 'body', p.color);
          fp.set.setColorAt(idx, 'glow', p.color);
          for (const n of ['gear', 'ring', 'coil', 'bubbles', 'panels', 'page']) fp.set.setNodeAt(idx, n, null);
        }
      } else {
        const w = wireFor(i);
        w.visible = true;
      }
    }
    if (!hide && p.crestModel && (!p.replaced || attached.has(i))) {
      const cp = crestPool(p.crestModel);
      const idx = take(cp);
      if (idx >= 0) {
        st.cp = cp; st.ci = idx;
        cp.set.setAt(idx, p.crestM);
        cp.set.setColorAt(idx, 'body', p.crestColor);
      }
    }
    if (!p.replaced) {
      st.ii = take(isletPool);
      if (st.ii >= 0) { isletPool.set.setAt(st.ii, p.isletM); isletPool.set.setColorAt(st.ii, 'rock', p.glass ? FROST : ROCK[p.era] || ROCK.I); }
    }
    if (p.patched && !p.replaced) {
      st.bi = take(badgePool);
      if (st.bi >= 0) badgePool.set.setAt(st.bi, p.badgeM);
    }
    showVine(i, quality() !== 'low');
    liveSlots.set(i, st);
    if (quiet) return;
    // labels: the name tag, the fork stamp and the badge text (LOOK's atlas; the texts come from data)
    const r = p.repo;
    st.labels.push(label(r.name, p.anchor, { kind: 'name', size: 1.3 + 0.35 * p.k, color: '#fbf7ee' }));
    if (r.forkedFrom) {                          // the stamp: at the islet's road-side front corner (under the badge plaque)
      PF.path.toWorld(p.s - 4.5 * p.k, p.x - p.side * 5.2 * p.k, BASE_Y + 1.1, V);
      st.labels.push(label('fork of ' + r.forkedFrom, V, { kind: 'stamp', size: 1.1, color: p.glass ? '#dfeef0' : '#f4e3d0' }));
    }
    if (p.patched && r.badge) {                  // in front of the plaque's face centre (0.7 m up at scale 1.5 k)
      const f = PF.path.frameAt(p.s - 4.5 * p.k);
      V.setFromMatrixPosition(p.badgeM).addScaledVector(f.n, 1.05 * p.k).addScaledVector(f.t, -0.45 * p.k);
      st.labels.push(label(r.badge, V, { kind: 'badge', size: 0.75 * p.k, color: '#f2c14e' }));
    }
    liveSlots.set(i, st);
  }

  function clearSlot(i) {
    wanted.delete(i);
    if (!finale.on) dropSlot(i);
  }
  function dropSlot(i) {
    const st = liveSlots.get(i);
    if (!st) return;
    give(st.fp, st.fi);
    give(st.cp, st.ci);
    give(isletPool, st.ii);
    give(badgePool, st.bi);
    const w = wires.get(i);
    if (w) w.visible = false;
    showVine(i, false);
    for (const h of st.labels) if (h && typeof h.remove === 'function') h.remove();
    liveSlots.delete(i);
  }

  // Inside the stream's window a landmark materialises only where it can be seen: within the fog's far distance
  // (beyond it everything is the sky's colour, so it would cost draw calls for nothing; the ending's pull-back opens
  // the fog and with it the whole window) and, on Low, within LOW_LOD m (GAME_DESIGN 18's Low draw-call cap).
  // A live slot keeps 40 m of slack, so a landmark at the edge does not flicker in and out.
  const LOW_LOD = 300;
  function fogReach() {
    const f = PF.render && PF.render.scene && PF.render.scene.fog;
    return f && Number.isFinite(f.far) && f.far > 0 ? f.far + 60 : Infinity;
  }
  function nearEnough(p, live) {
    if (finale.on) return true;
    const ahead = Math.min(quality() === 'low' ? LOW_LOD : Infinity, fogReach()) + (live ? 40 : 0);
    return p.s < playerS() + ahead;
  }
  function lodPass() {
    if (finale.on) { for (let i = 0; i < plans.length; i++) if (!liveSlots.has(i)) makeSlot(i, true); return; }
    if (finale.sweep) {             // back from the finale: drop what the stream's window does not hold
      finale.sweep = false;
      for (const i of Array.from(liveSlots.keys())) if (!wanted.has(i)) dropSlot(i);
    }
    wanted.forEach(lodSlot);
  }
  function lodSlot(i) {
    const p = plans[i];
    if (!p) return;
    const near = nearEnough(p, liveSlots.has(i));
    if (near && !liveSlots.has(i)) buildSlot(i);
    else if (!near && liveSlots.has(i)) dropSlot(i);
    showVine(i, liveSlots.has(i) && quality() !== 'low');   // no fork vines on Low (rings, plinth and badge still mark forks)
  }

  function wireFor(i) {
    let w = wires.get(i);
    if (!w) {
      w = PF.procgen.wireBox();
      const p = plans[i];
      w.matrixAutoUpdate = false;
      w.matrix.copy(p.m);
      w.matrixWorldNeedsUpdate = true;
      const cursor = w.getObjectByName('cursor');
      if (cursor) cursor.visible = p.repo.twist === 'vacuous' || p.repo.commitCount === 0;
      w.visible = false;
      root().add(w);
      wires.set(i, w);
    }
    return w;
  }

  // ---- vines and tethers (built once, toggled) -------------------------------------------------------------
  function buildVines() {
    for (const p of plans) {
      if (!p.vine) continue;
      const sd = p.side;
      // from the horizon ahead on its side, arcing down onto the back of the islet; it never crosses the corridor
      const pts = [
        PF.path.toWorld(p.s + 620, sd * 470, 120, new THREE.Vector3()),
        PF.path.toWorld(p.s + 330, sd * 250, 78, new THREE.Vector3()),
        PF.path.toWorld(p.s + 130, p.x + sd * 60, 34, new THREE.Vector3()),
        PF.path.toWorld(p.s + 30, p.x + sd * 9 * p.k, 8, new THREE.Vector3()),
        PF.path.toWorld(p.s + 3 * p.k, p.x + sd * 3 * p.k, BASE_Y + 0.5, new THREE.Vector3()),
      ];
      const tube = PF.procgen.vine(pts, p.vine.radius, p.vine.kind);
      vines.set(p.i, { kind: p.vine.kind, geo: tube.geometry, mat: tube.material });
      if (liveSlots.has(p.i)) showVine(p.i, quality() !== 'low');   // slots built before the vines were (the first frames)
    }
  }
  function showVine(i, on) {
    if (!vines.has(i) || on === vineOn.has(i)) return;
    if (on) vineOn.add(i); else vineOn.delete(i);
    vineDirty = true;
  }
  // all vines that show, merged into one mesh per kind: one draw call each, however many forks are in the window
  // (rebuilt only when a vine comes or goes, a few hundred vertices per vine)
  function mergeVines() {
    vineDirty = false;
    for (const kind of ['glass', 'copper']) {
      const list = [];
      let mat = null;
      vineOn.forEach((i) => { const v = vines.get(i); if (v && v.kind === kind) { list.push(v.geo); mat = v.mat; } });
      let mesh = vineMesh[kind];
      if (!list.length) { if (mesh) mesh.visible = false; continue; }
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
        mesh.name = 'landmarks:vines:' + kind;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = kind === 'glass' ? 2 : 0;
        root().add(mesh);
        vineMesh[kind] = mesh;
      }
      let nv = 0, ni = 0;
      for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let ov = 0, oi = 0;
      for (const g of list) {
        const n = g.attributes.position.count;
        pos.set(g.attributes.position.array, ov * 3);
        nor.set(g.attributes.normal.array, ov * 3);
        if (g.index) { const a = g.index.array; for (let k = 0; k < a.length; k++) idx[oi + k] = a[k] + ov; oi += a.length; }
        else { for (let k = 0; k < n; k++) idx[oi + k] = ov + k; oi += n; }
        ov += n;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      mesh.geometry.dispose();
      mesh.geometry = geo;
      mesh.visible = true;
    }
  }

  function buildTethers() {
    const pos = [];
    for (const p of plans) {
      if (p.replaced) continue;
      for (const g of p.rings) {
        PF.path.toWorld(g.s, g.x, g.y, V);
        pos.push(p.ringPoint.x, p.ringPoint.y, p.ringPoint.z, V.x, V.y, V.z);
      }
    }
    if (!tether) {
      const mat = PF.render.bend(new THREE.LineBasicMaterial({ color: PF.color('#fff3cf'), transparent: true, opacity: 0.42, depthWrite: false }));
      tether = new THREE.LineSegments(new THREE.BufferGeometry(), mat);
      tether.name = 'landmarks:tethers';
      tether.frustumCulled = false;
      tether.matrixAutoUpdate = false;
      root().add(tether);
    }
    tether.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  }

  // ---- dressing (layer 3): era props 200 to 600 m out, seeded once ------------------------------------------------
  const dress = { items: [], pools: new Map(), live: new Map() };
  function planDressing() {
    const L = PF.layout;
    for (const e of L.eras) {
      const kinds = DRESS[e.id] || [];
      if (!kinds.length) continue;
      const rng = PF.rng(PF.seedFor('dressing:' + e.id, 3));
      let s = e.s0 + rng.range(10, 40);
      let side = rng.chance(0.5) ? 1 : -1;
      while (s < e.s1) {
        const kind = kinds[kinds.length > 1 && rng.chance(0.4) ? 1 : 0][0];
        const lateral = rng.range(200, 560);
        const sc = kind === 'loom_spool' ? rng.range(0.45, 0.6) : rng.range(0.75, 1.35);
        dress.items.push({ s, era: e.id, kind, x: side * lateral, scale: sc, yaw: rng.range(0, 2 * Math.PI), keep: rng.next(), coral: rng.chance(0.5) ? 0 : 1, idx: -1 });
        side = rng.chance(0.7) ? -side : side;
        s += rng.range(26, 52);
      }
    }
    for (const kinds of Object.values(DRESS)) for (const [id, max] of kinds) dress.pools.set(id, pool(id, max));
  }
  function updateDressing(s, behind, ahead) {
    const dens = densityOf(quality());
    const reach = fogReach();
    for (let k = 0; k < dress.items.length; k++) {
      const it = dress.items[k];
      // within the window and inside the fog (its lateral offset counts: 200 to 560 m out); below High the warp
      // posts stay and the small spools go
      const r2 = reach * reach - it.x * it.x;
      const fwd = Math.min(ahead, r2 > 0 ? Math.sqrt(r2) : -1e9) + (it.idx >= 0 ? 30 : 0);
      const want = it.keep < dens && (dens === 1 || it.kind !== 'loom_spool') && it.s > s - behind - 200 && it.s < s + fwd;
      if (want && it.idx < 0) {
        const p = dress.pools.get(it.kind);
        it.idx = take(p);
        if (it.idx < 0) continue;
        PF.path.matrixAt(it.s, it.x, GROUND_Y, M, { yaw: it.yaw, scale: it.scale });
        p.set.setAt(it.idx, M);
        if (it.kind !== 'dress_loom' && it.kind !== 'loom_spool') p.set.setColorAt(it.idx, 'rock', ROCK[it.era]);
        if (it.kind === 'dress_reef') p.set.setColorAt(it.idx, 'coral', CORAL[it.coral]);
      } else if (!want && it.idx >= 0) {
        give(dress.pools.get(it.kind), it.idx);
        it.idx = -1;
      }
    }
  }

  // ---- gates: year gates, era gates, word gates --------------------------------------------------------------
  const DISPLAY_W = 512, DISPLAY_H = 128;
  let painterOk = null;
  const gatePool = [];             // 8 year_gate holders shared by year and word gates
  let eraGate = null;
  const gates = { year: [], era: [], word: [], lightWord, litCount: () => gates.word.filter((w) => w.lit).length };

  function railOf(eraId) {
    const e = PF.data.eras.find((x) => x.id === eraId) || PF.data.eras[0];
    return e.palette.rail || e.palette.roadA;
  }
  function makeDisplay(w, h) {
    let canvas = null;
    try { canvas = document.createElement('canvas'); canvas.width = DISPLAY_W; canvas.height = DISPLAY_H; } catch (e) { canvas = null; }
    const tex = canvas ? new THREE.CanvasTexture(canvas) : null;
    if (tex) tex.encoding = THREE.sRGBEncoding;
    const mat = PF.render.bend(new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(Math.PI), mat);
    mesh.name = 'display';
    mesh.renderOrder = 3;
    return { mesh, canvas, tex, key: '' };
  }
  function paintYear(d, year, lit) {
    if (!d.canvas) return;
    const g = d.canvas.getContext('2d');
    g.clearRect(0, 0, DISPLAY_W, DISPLAY_H);
    g.fillStyle = '#2b2826';
    g.fillRect(0, 0, DISPLAY_W, DISPLAY_H);
    const rect = { x: 56, y: 14, w: DISPLAY_W - 112, h: DISPLAY_H - 28 };
    let painted = false;
    try {
      if (painterOk !== false && PF.ui && PF.ui.sevenseg && typeof PF.ui.sevenseg.paint === 'function') {
        PF.ui.sevenseg.paint(g, year, rect, { lit: '#ff6a5a', unlit: '#3a1d1a', digits: 4 });
        // UI's painter returns nothing; it is trusted unless it throws (no pixel readback: that forces a GPU stall)
        painterOk = true;
        painted = true;
      }
    } catch (e) { painted = false; painterOk = false; }
    if (!painted) {                                     // no painter (or it threw): plain lit digits
      g.fillStyle = '#ff6a5a';
      g.font = 'bold 96px "JetBrains Mono", ui-monospace, monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(year), DISPLAY_W / 2, DISPLAY_H / 2 + 4);
    }
    d.tex.needsUpdate = true;
  }
  function paintText(d, text, color, bg) {
    if (!d.canvas) return;
    const g = d.canvas.getContext('2d');
    g.clearRect(0, 0, DISPLAY_W, DISPLAY_H);
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, DISPLAY_W, DISPLAY_H); }
    g.fillStyle = color;
    let size = 84;
    g.font = '700 ' + size + 'px "Atkinson Hyperlegible", system-ui, sans-serif';
    while (g.measureText(text).width > DISPLAY_W - 40 && size > 30) { size -= 6; g.font = '700 ' + size + 'px "Atkinson Hyperlegible", system-ui, sans-serif'; }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, DISPLAY_W / 2, DISPLAY_H / 2 + 4);
    d.tex.needsUpdate = true;
  }

  function placeDisplay(holder, d, id, socket) {
    const nm = PF.assets.nodeMatrix(id, socket, M2);
    if (nm) d.mesh.position.setFromMatrixPosition(nm); else d.mesh.position.set(0, 13.75, -0.9);
    d.mesh.position.z -= 0.06;
    if (d.mesh.parent !== holder) holder.add(d.mesh);
  }

  function buildGates() {
    const L = PF.layout, D = PF.data;
    for (const y of L.years) gates.year.push({ kind: 'year', year: y.year, s: y.s, era: PF.layout.eraAt(y.s), holder: null });
    const words = String((D.profile && D.profile.bio) || '').split(/\s+/).filter(Boolean);
    (L.tip.wordGates || []).forEach((s, k) => gates.word.push({ kind: 'word', k, word: words[k] || '', s, holder: null, lit: false }));
    for (const e of L.eras) {
      if (!e.gate) continue;
      const de = D.eras.find((x) => x.id === e.id);
      const years = de ? de.from.slice(0, 4) + '\u2013' + de.to.slice(0, 4) : '';
      gates.era.push({ kind: 'era', era: e.id, name: e.name, years, s: e.gate.s0 + 0.3 * (e.gate.s1 - e.gate.s0), s0: e.gate.s0, s1: e.gate.s1 });
    }
    for (let k = 0; k < 8; k++) {
      const h = PF.assets.get('year_gate');
      h.matrixAutoUpdate = false;
      h.visible = false;
      const d = makeDisplay(12, 3);
      placeDisplay(h, d, 'year_gate', 'socket_display');
      root().add(h);
      gatePool.push({ holder: h, display: d, item: null, variant: null });
    }
    eraGate = { holder: PF.assets.get('era_gate'), display: makeDisplay(16, 4), item: null };
    eraGate.holder.matrixAutoUpdate = false;
    eraGate.holder.visible = false;
    placeDisplay(eraGate.holder, eraGate.display, 'era_gate', 'socket_banner');
    root().add(eraGate.holder);
  }

  const GLOW_BARS = ['glow_l', 'glow_r'];
  let gateFlash = 0;
  // Each gate draws as one call plus its display (PF.assets.bakeHolder): the frame takes
  // the holder's tint through its own material, the glow strip's flash and the era bars' pulse are the shared uGlowK.
  const YEAR_GLOW = { value: 1 }, ERA_GLOW = { value: 1 };
  const YEAR_BAKE = { key: 'gate', flag: 'frame', tint: 'uniform', perHolder: true, glow: 'glow', glowK: YEAR_GLOW };
  const ERA_BAKE = { key: 'gate', flag: 'frame', tint: 'uniform', perHolder: true, glow: 'glow', glowK: ERA_GLOW };
  const bakeGate = (h, spec) => (PF.assets.bakeHolder ? PF.assets.bakeHolder(h, spec) : null);
  // the strip under the lintel flares as you pass under a year or word gate (shared by the 8 clones: at most 2 or 3 are up)
  function flashGates(dt) {
    if (gateFlash <= 0 && gateFlash !== -1) return;
    const o = PF.assets.template('year_gate').getObjectByName('glow');
    const m = o && o.material;
    if (!m || !m.emissive) return;
    gateFlash = Math.max(0, gateFlash - dt / 0.9);
    YEAR_GLOW.value = 1 + 2.2 * gateFlash * gateFlash;
    if (gatePool.some((g) => g.item && !g.holder.userData.pf.baked)) {   // a gate still drawn from its separate meshes
      if (m.userData.k0 === undefined) m.userData.k0 = m.emissiveIntensity;
      m.emissiveIntensity = m.userData.k0 * YEAR_GLOW.value;
    }
  }
  function paintGate(g) {
    const it = g.item;
    g.lit = !!it.lit;
    if (it.kind === 'year') paintYear(g.display, it.year, true);
    else paintText(g.display, it.word, it.lit ? '#ffd24a' : '#8a7f72', '#2b2826');
  }
  function assignGate(g, it) {
    g.item = it;
    it.holder = g.holder;
    const variant = it.kind === 'word' ? 'word' : null;
    if (g.variant !== variant || g.tint !== (variant ? 'paper' : it.era)) {
      // the word gates use the manifest's paper variant; year gates take their era's rail colour
      g.holder.userData.pf.variant = variant;
      PF.assets.tint(g.holder, 'frame', variant ? null : railOf(it.era));
      g.variant = variant;
      g.tint = variant ? 'paper' : it.era;
    }
    PF.path.matrixAt(it.s, 0, 0, g.holder.matrix, { facing: 'back' });
    g.holder.matrixWorldNeedsUpdate = true;
    g.holder.visible = true;
    paintGate(g);
  }
  // each gate costs about four draw calls: Low keeps at most four up at once (the word gates at the tip come
  // in a close row and, with the vault, pushed Low past its hard cap of 70 calls; Medium keeps five, which holds
  // the tip under its 75-call target)
  const GATES_UP = { low: 4, medium: 5, high: 8 };
  function freeGate() {
    const cap = GATES_UP[PF.render && PF.render.quality] || gatePool.length;
    let used = 0, free = null;
    for (let k = 0; k < gatePool.length; k++) { if (gatePool[k].item) used++; else if (!free) free = gatePool[k]; }
    return used < cap ? free : null;
  }
  function stealBehind(s) {
    let best = null;
    for (let k = 0; k < gatePool.length; k++) {
      const g = gatePool[k];
      if (g.item && g.item.s < s - 40 && (!best || g.item.s < best.item.s)) best = g;
    }
    if (!best) return null;
    best.item.holder = null; best.item = null; best.holder.visible = false;
    return best;
  }
  function claimGates(list, s, behind, ahead) {
    for (let k = 0; k < list.length; k++) {
      const it = list[k];
      if (it.holder || !(it.s > s - behind && it.s < s + ahead)) continue;
      let g = freeGate();
      if (!g && it.s > s) g = stealBehind(s);   // at the cap, a gate ahead takes the holder of one well behind
      if (!g) return;
      assignGate(g, it);
    }
  }
  function updateGates(s, behind, ahead) {
    for (let k = 0; k < gatePool.length; k++) {
      const g = gatePool[k];
      if (g.item && !(g.item.s > s - behind && g.item.s < s + ahead)) { g.item.holder = null; g.item = null; g.holder.visible = false; }
    }
    const gAhead = Math.min(ahead, fogReach());
    claimGates(gates.year, s, behind, gAhead);
    claimGates(gates.word, s, behind, gAhead);
    // word gates light as you pass them (ending.js may light them itself through gates.lightWord)
    const active = PF.run && PF.run.state && PF.run.state.active;
    for (let k = 0; k < gates.word.length; k++) { const w = gates.word[k]; if (!w.lit && active && s >= w.s) lightWord(w.k); }
    for (let k = 0; k < gatePool.length; k++) { const g = gatePool[k]; if (g.item && g.item.kind === 'word' && g.item.lit !== g.lit) { g.lit = g.item.lit; paintGate(g); } }
    // the era gate: one instance, moved to the nearest gate in the window
    let best = null;
    for (let k = 0; k < gates.era.length; k++) {
      const e = gates.era[k];
      const lim = e === eraGate.item ? gAhead + 40 : gAhead;
      if (e.s > s - behind && e.s < s + lim && (!best || Math.abs(e.s - s) < Math.abs(best.s - s))) best = e;
    }
    if (best !== eraGate.item) {
      eraGate.item = best;
      eraGate.holder.visible = !!best;
      if (best) {
        PF.assets.tint(eraGate.holder, 'frame', railOf(best.era));
        PF.path.matrixAt(best.s, 0, 0, eraGate.holder.matrix, { facing: 'back' });
        eraGate.holder.matrixWorldNeedsUpdate = true;
        paintText(eraGate.display, best.name + '  \u00b7  ' + best.years, '#fff3cf', null);
      }
    }
    for (let k = 0; k < gatePool.length; k++) if (gatePool[k].item) bakeGate(gatePool[k].holder, YEAR_BAKE);
    if (eraGate.item) {               // the light bars pulse during the 3 s gate
      const inGate = s >= eraGate.item.s0 && s <= eraGate.item.s1;
      const k = inGate ? 1.0 + 0.6 * Math.sin(clock * 6) : 0.8;
      ERA_GLOW.value = k;
      if (bakeGate(eraGate.holder, ERA_BAKE)) return;
      for (let q = 0; q < GLOW_BARS.length; q++) {
        const o = eraGate.holder.getObjectByName(GLOW_BARS[q]);
        if (o && o.material) { if (o.userData.k0 === undefined) o.userData.k0 = o.material.emissiveIntensity; o.material.emissiveIntensity = o.userData.k0 * k; }
      }
    }
  }
  function lightWord(k) {
    const w = gates.word[k];
    if (!w || w.lit) return;
    w.lit = true;
    gateFlash = 1;
    try { PF.fx.burst(PF.path.toWorld(w.s, 0, 13.5, V).clone(), 'spark', 24, '#ffd24a'); } catch (e) { /* fx is optional */ }
  }

  // ---- dominoes: the title and finale ripple (GAME_DESIGN 3.1, 3.2, 14) ----------------------------------------
  const dominoes = { mesh: null, list: [], mode: 'stand', t0: 0, standT0: 0, topple, standUp };
  function buildDominoes() {
    const proto = PF.procgen.domino();
    const n = plans.length;
    const mesh = new THREE.InstancedMesh(proto.geometry, proto.material, n);
    mesh.name = 'landmarks:dominoes';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const sLast = plans.length ? plans[plans.length - 1].repo.slot.s0Exact : 1;
    plans.forEach((p, i) => {
      const sl = PF.layout.slots[i];
      const h = 60 + 18 * Math.log2(1 + (p.repo.stars || 0));
      dominoes.list.push({ s: sl.s0 + 20, h, delay: 1.6 * (sl.s0 / (sLast || 1)), base: new THREE.Matrix4() });
      PF.path.matrixAt(sl.s0 + 20, -58, GROUND_Y, dominoes.list[i].base, {});
      PF.colorInto(p.color, C);
      mesh.instanceColor.setXYZ(i, C.r, C.g, C.b);
    });
    dominoes.mesh = mesh;
    poseDominoes((i) => 0);
    root().add(mesh);
  }
  function poseDominoes(angleOf) {
    const mesh = dominoes.mesh;
    if (!mesh) return;
    dominoes.list.forEach((d, i) => {
      R.makeRotationX(-angleOf(i, d));
      S.makeScale(30, d.h, 8);
      M.multiplyMatrices(d.base, R).multiply(S);
      mesh.setMatrixAt(i, M);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  let toppleT = 0;
  const toppleFn = (i, d) => { const u = U.clamp((toppleT - d.delay) / 0.55, 0, 1); return Math.PI / 2 * u * u; };
  function toppleAngle(t) { toppleT = t; return toppleFn; }
  function topple() { dominoes.mode = 'topple'; dominoes.t0 = PF.time.t; if (dominoes.mesh) dominoes.mesh.visible = true; }
  function standUp() { dominoes.mode = 'rise'; dominoes.standT0 = clock; if (dominoes.mesh) dominoes.mesh.visible = true; }
  function updateDominoes() {
    if (!dominoes.mesh || !dominoes.mesh.visible) return;
    const HALF = Math.PI / 2, FALL = 0.55;
    if (dominoes.mode === 'topple') {
      const t = PF.time.t - dominoes.t0;
      poseDominoes(toppleAngle(t));
      // the ripple is seen from the start line; a run that starts down the road (a jump, a restore) skips it
      if (t > 1.6 + FALL + 0.6 || t < 0 || playerS() > 400) { dominoes.mode = 'down'; dominoes.mesh.visible = false; }
    } else if (dominoes.mode === 'stand' && PF.phase !== 'title' && PF.phase !== 'end' && PF.phase !== 'ending' && PF.phase !== 'boot') {
      dominoes.mode = 'down';                         // a run that skipped the ripple (a jump, a restore): keep them out of play
      dominoes.mesh.visible = false;
    } else if (dominoes.mode === 'rise') {
      const t = clock - dominoes.standT0;
      poseDominoes((i, d) => { const u = U.clamp((t - d.delay * 0.8) / 0.9, 0, 1); return HALF * (1 - U.smoothstep(0, 1, u)); });
      if (t > 3) { dominoes.mode = 'stand'; poseDominoes(() => 0); }
    }
  }

  // ---- the finale label bloom (GAME_DESIGN 14: 63 labels, 30 ms apart) -----------------------------------------------
  const bloom = { t0: -1, next: 0, handles: [] };
  // The finale (GAME_DESIGN 14.4): the camera pulls back over the whole road, so every landmark stands at once
  // (High and Medium; the pools above hold them all), and the 63 name labels bloom over them.
  const finale = { on: false, sweep: false };
  function labelsBloom() {
    clearBloom();
    bloom.t0 = clock; bloom.next = 0; bloomEye.v = null;
    if (quality() !== 'low') finale.on = true;
  }
  function clearBloom() {
    for (const h of bloom.handles) if (h && h.remove) h.remove();
    bloom.handles = []; bloom.t0 = -1;
    if (finale.on) { finale.on = false; finale.sweep = true; }
  }
  // The pull-back ends about 3.3 km east of the tip, 44 degrees up (camera.js); a bloom label is sized by its distance
  // from there (about 14 px tall at 720 p), so the nearest names read and the far ones make a ripple of light
  const bloomEye = { v: null };
  function updateBloom() {
    if (bloom.t0 < 0) return;
    if (!bloomEye.v) {
      bloomEye.v = new THREE.Vector3();
      PF.path.toWorld(Math.min(playerS(), PF.layout.length), 0, 0, bloomEye.v).add(V.set(0, 3300 * Math.sin(44 * DEG), -3300 * Math.cos(44 * DEG)));
    }
    while (bloom.next < plans.length && clock - bloom.t0 >= bloom.next * 0.03) {
      const p = plans[bloom.next++];
      const size = U.clamp(0.022 * p.anchor.distanceTo(bloomEye.v), 6 + 2 * p.k, 160);
      bloom.handles.push(label(p.repo.name, p.anchor, { kind: 'bloom', size, color: '#fbf7ee' }));
    }
  }

  // ---- per-frame animation ---------------------------------------------------------------------------------------------
  let frameDt = 0;
  function animate(dt) { frameDt = dt; liveSlots.forEach(animSlot); }
  function animSlot(st, i) {
    const dt = frameDt;
    {
      const p = plans[i];
      if (st.fp && st.fi >= 0) {
        const a = ANIM[p.model];
        const ph = i * 1.7;
        if (a) {
          if (a.kind === 'rotZ') M.makeRotationZ((clock * a.rate + ph) % (2 * Math.PI) * (i % 2 ? 1 : -1));
          else if (a.kind === 'rotY') M.makeRotationY((clock * a.rate + ph) % (2 * Math.PI));
          else if (a.kind === 'bob') M.makeTranslation(0, a.amp * Math.sin(2 * Math.PI * a.hz * clock + ph), 0);
          else M.makeRotationY(a.amp * Math.sin(2 * Math.PI * a.hz * clock + ph));
          st.fp.set.setNodeAt(st.fi, a.node, M);
        }
        const hz = PULSE[p.model];
        if (hz) {
          PF.colorInto(p.color, C);
          const f = 0.75 + 0.45 * (0.5 + 0.5 * Math.sin(2 * Math.PI * hz * clock + ph));
          st.fp.set.setColorRGB(st.fi, 'glow', C.r * f, C.g * f, C.b * f);
        }
      }
      if (st.cp && st.ci >= 0) {
        const att = attached.get(i);
        if (att) {
          const sock = att.getObjectByName('socket_crest');
          if (sock) { sock.updateWorldMatrix(true, false); M2.copy(sock.matrixWorld); S.makeScale(CREST_SCALE, CREST_SCALE, CREST_SCALE); p.crestM.copy(M2).multiply(S); }
        }
        R.makeRotationY(clock * 0.5 + i);
        M.multiplyMatrices(p.crestM, R);
        st.cp.set.setAt(st.ci, M);
        if (p.crestModel === 'crest_rack') {              // per-unit blink through the instance colour
          const on = Math.sin(clock * 5.3 + i * 2.1) > -0.2 ? 1 : 0.15;
          st.cp.set.setColorRGB(st.ci, 'glow', on, on * 0.66, on * 0.07);
        }
      }
      if (p.live && PF.fx && typeof PF.fx.burst === 'function') {
        st.spark = (st.spark || 0) - dt;
        if (st.spark <= 0) {
          st.spark = 0.55 + 0.25 * Math.sin(i + clock);
          try { PF.fx.burst(PF.path.toWorld(p.s, p.x, BASE_Y + p.top * p.k * p.hy * 0.85, V).clone(), 'spark', 5, p.color); } catch (e) { /* optional */ }
        }
      }
    }
  }

  // Landmark bodies keep their language (or crest) colour on the side away from the sun: a small emissive lift,
  // per era (the Canyon's low sunset and the Loom's moonlight backlight the landmarks most). The instance colour
  // multiplies the emissive too (PF.assets), so the lift is the landmark's own colour, never grey.
  const LIFT = { I: 0.07, II: 0.16, III: 0.2, IV: 0.09 };
  let liftKey = '', liftGen = 0;
  function liftPools() {
    const era = PF.layout.eraAt(playerS());
    const key = era + ':' + famPools.size + ':' + crestPools.size + ':' + liftGen;
    if (key === liftKey) return;
    liftKey = key;
    const k = LIFT[era] === undefined ? 0.1 : LIFT[era];
    const glass = PF.assets.material('glass');
    const apply = (p) => {
      for (const part of p.set.parts) {
        const m = part.im.material;
        if (part.coloured && part.matName === 'body' && m && m !== glass && m.emissive) m.emissive.setScalar(k);
      }
    };
    famPools.forEach(apply);
    crestPools.forEach(apply);
  }

  // Shared glows breathe in sync (their modellers: pulse emissiveIntensity only, never scale): the crest lattice nodes,
  // the crystal gem and the neuron soma, and the dressing's LED dots, loom threads and sea-stack crystals
  const BREATHE = [['crest_lattice', 'glow', 0.45, 0.3], ['crest_crystal', 'glow', 0.35, 0.25], ['crest_neuron', 'glow', 0.6, 0.3],
    ['dress_canyon', 'glow', 0.25, 0.35], ['dress_loom', 'glow', 0.3, 0.3], ['dress_coast', 'crystal', 0.2, 0.3]];
  function breathe() {
    for (let k = 0; k < BREATHE.length; k++) {
      const b = BREATHE[k];
      const p = crestPools.get(b[0]) || dress.pools.get(b[0]);
      if (!p || !p.set.count) continue;
      const f = 1 + b[3] * Math.sin(2 * Math.PI * b[2] * clock + k);
      const parts = p.set.parts;
      for (let q = 0; q < parts.length; q++) {
        const part = parts[q], m = part.im.material;
        if (part.matName !== b[1] || part.coloured || !m || m.emissiveIntensity === undefined) continue;
        if (m.userData.k0 === undefined) m.userData.k0 = m.emissiveIntensity;
        m.emissiveIntensity = m.userData.k0 * f;
      }
    }
  }

  function commitPool(p) { p.set.commit(); }
  function commitAll() {
    famPools.forEach(commitPool);
    crestPools.forEach(commitPool);
    if (isletPool) isletPool.set.commit();
    if (badgePool) badgePool.set.commit();
    dress.pools.forEach(commitPool);
  }

  function updateWindow() {
    const tier = quality();
    const [behind, ahead] = windowOf(tier);
    const s = playerS();
    if (tier !== lastTier) {
      lastTier = tier;
      for (const it of dress.items) if (it.idx >= 0) { give(dress.pools.get(it.kind), it.idx); it.idx = -1; }
      if (tether) tether.visible = tier !== 'low';     // Low's draw-call cap: no ring tethers (like the fork vines)
    }
    updateDressing(s, behind, ahead);
    if (eraGate) updateGates(s, behind, ahead);
  }

  function rebuildAll() {
    const idx = Array.from(wanted);
    for (const i of idx) clearSlot(i);
    plans.forEach(placePlan);
    buildTethers();
    for (const i of idx) buildSlot(i);
  }

  // ---- the title set: paper planes in front of the percolator slab (GAME_DESIGN 3.1; render-only) --------------
  // The title shot (PILOT camera.js) frames the percolator set piece close up at an Era IV dawn: the hero's prebuilt
  // slab, cells, galaxy disc and fork threads are shown while the camera holds the shot, and a flight of paper
  // gliders (one baked InstancedMesh) loops in front of it with soft ribbon trails (one mesh). Nothing here reads
  // or writes simulation state; the set hides itself and hands the slab back to the stream when the shot ends.
  const TS = {
    planes: { high: 16, medium: 13, low: 10 },
    trailN: 22, trailDt: 0.075, trailW: 0.55,
    bake: { key: 'title', flag: 'accent', tint: 'instance', normalize: true },
    accents: ['#f2c14e', '#5fb3a8', '#e8643c', '#4fb3bf', '#ece4d2', '#d8434f', '#9fd3cc', '#ffd89a'],
  };
  const titleSet = {
    idx: -2, anchor: null, group: null, mesh: null, b: null, dart: null, trail: null, planes: [], shown: false,
    t: 0, discRate: 0, rootShown: false,
  };
  // one plane's loop in the shot's frame (x right, y up, z toward the camera; metres from the slab's base centre)
  function titlePlans() {
    const out = [];
    const n = TS.planes.high;
    for (let i = 0; i < n; i++) {
      const g = (i * 0.618034) % 1, h = (i * 0.414214 + 0.3) % 1, k = (i * 0.732051 + 0.6) % 1;
      const near = i % 5 === 2;                         // a few loops sweep close past the lens
      out.push({
        cx: (g - 0.5) * (near ? 40 : 110),
        cy: 30 + h * 46 + (near ? 22 : 0),
        cz: near ? 150 + k * 18 : 42 + k * 90,
        rx: near ? 26 + 10 * h : 20 + 34 * k,
        rz: near ? 26 + 12 * g : 14 + 30 * g,
        yaw: (i * 47) % 180 * DEG,
        ay: 3 + 7 * h, ph: i * 2.399963, dir: i % 3 === 1 ? -1 : 1,
        v: 13 + 11 * ((i * 0.381966 + 0.2) % 1),         // m/s along the loop
        scale: near ? 1.5 : 2.1 + 1.1 * k,
        accent: TS.accents[i % TS.accents.length],
      });
    }
    return out;
  }
  // the loop position at time t (shot frame), with the derivative for heading and the bank
  function titlePlaneAt(p, t, out) {
    const r = 0.5 * (p.rx + p.rz);
    const th = p.ph + p.dir * (p.v / r) * t;
    const x = p.rx * Math.cos(th), z = p.rz * Math.sin(th);
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw);
    out.x = p.cx + x * cy - z * sy;
    out.z = p.cz + x * sy + z * cy;
    out.y = p.cy + p.ay * Math.sin(2 * th + p.ph);
    return out;
  }
  function titleIndex() {
    if (titleSet.idx !== -2) return titleSet.idx;
    const sl = PF.layout && PF.layout.slots;
    titleSet.idx = sl ? sl.findIndex((x) => x.repo && x.repo.hero === 'percolator') : -1;
    return titleSet.idx;
  }
  // the shot's anchor: the slab's base centre, the face direction (toward the helix entry) and the right axis
  function titleAnchor() {
    if (titleSet.anchor && titleSet.anchor.built) return titleSet.anchor;
    const i = titleIndex();
    if (i < 0 || !(PF.path && PF.path.length > 0)) return null;
    scratch();
    const a = titleSet.anchor || (titleSet.anchor = { centre: new THREE.Vector3(), face: new THREE.Vector3(), right: new THREE.Vector3(), s: 0, built: false });
    const slot = PF.layout.slots[i];
    a.s = slot.s0 + 8 * (slot.v || 30);
    const ctx = PF.stream && typeof PF.stream.ctx === 'function' ? PF.stream.ctx(i) : null;
    const B = ctx && ctx.built;
    if (B && B.centre && B.frame) {
      a.centre.copy(B.centre);
      B.frame.updateWorldMatrix(true, false);
      B.frame.getWorldDirection(a.face).negate();     // the cell face is the frame's -Z
      a.built = true;
    } else {                                          // not built yet: the helix's middle and the road's heading
      PF.path.toWorld(slot.s0 + 8 * (slot.v || 30), 0, -22, a.centre);
      PF.path.toWorld(slot.s0, 0, 0, V);
      a.face.subVectors(V, a.centre);
    }
    a.face.y = 0;
    if (a.face.lengthSq() < 1e-6) a.face.set(0, 0, 1);
    a.face.normalize();
    a.right.set(-a.face.z, 0, a.face.x);              // face x up
    return a;
  }
  function titleDart() {
    if (titleSet.dart) return titleSet.dart;
    const g = new THREE.ConeGeometry(0.9, 2.2, 3, 1);
    g.rotateX(-Math.PI / 2);
    g.scale(1.3, 0.25, 1);
    titleSet.dart = new THREE.MeshLambertMaterial({ color: 0xf5f3ee, emissive: 0x3a3632, emissiveIntensity: 0.25 });
    titleSet.dart.userData.geo = g;
    return titleSet.dart;
  }
  function titleMeshSync(n) {
    const b = PF.assets && typeof PF.assets.bake === 'function' ? PF.assets.bake('glider', TS.bake) : null;
    if (titleSet.mesh && b === titleSet.b) return titleSet.mesh;
    if (titleSet.mesh && !b && !titleSet.b) return titleSet.mesh;
    if (titleSet.mesh) { titleSet.group.remove(titleSet.mesh); titleSet.mesh.dispose(); titleSet.mesh = null; }
    titleSet.b = b;
    const mat = b ? b.material : titleDart();
    const geo = b ? b.geometry : titleDart().userData.geo;
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.name = 'title:planes';
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(n * 3);
    titleSet.planes.forEach((p, i) => { PF.colorInto(p.accent, C); col.set([C.r, C.g, C.b], 3 * i); });
    m.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
    titleSet.group.add(m);
    titleSet.mesh = m;
    return m;
  }
  function buildTitleSet() {
    if (titleSet.group) return;
    scratch();
    titleSet.planes = titlePlans();
    const g = titleSet.group = new THREE.Group();
    g.name = 'title:set';
    g.visible = false;
    // the trails: a camera-facing ribbon per plane, fading toward its tail (vertex alpha)
    const n = titleSet.planes.length, k = TS.trailN;
    const pos = new Float32Array(n * k * 2 * 3), col = new Float32Array(n * k * 2 * 4), idx = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < k; j++) {
        const a = 1 - j / (k - 1), base = (i * k + j) * 2;
        for (let e = 0; e < 2; e++) col.set([1, 0.98, 0.94, 0.5 * a * a], (base + e) * 4);
        if (j) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(idx);
    const tm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    titleSet.trail = new THREE.Mesh(geo, tm);
    titleSet.trail.name = 'title:trails';
    titleSet.trail.frustumCulled = false;
    titleSet.trail.renderOrder = 5;
    g.add(titleSet.trail);
    PF.render.roots.fx.add(g);
  }
  const TP = { a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 }, c: { x: 0, y: 0, z: 0 } };
  function titleWorld(a, p, out) {        // shot frame -> world
    return out.copy(a.centre).addScaledVector(a.right, p.x).addScaledVector(a.face, p.z).setY(a.centre.y + p.y);
  }
  function updateTitleSet(dt) {
    const cam = PF.camera, on = !!(cam && cam.closeTitle);
    const a = on ? titleAnchor() : titleSet.anchor;
    const i = titleSet.idx;
    const ctx = i >= 0 && PF.stream && typeof PF.stream.ctx === 'function' ? PF.stream.ctx(i) : null;
    if (!on || !a) {
      if (titleSet.shown) {
        titleSet.shown = false;
        if (titleSet.group) titleSet.group.visible = false;
        // the slab goes back to the stream's own visibility; the dominoes to their mode
        if (ctx && titleSet.rootShown) { const st = PF.stream.state(i); ctx.root.visible = !!(st && st.visible); }
        titleSet.rootShown = false;
        if (dominoes.mesh) dominoes.mesh.visible = dominoes.mode !== 'down';
      }
      return;
    }
    buildTitleSet();
    const rm = !!PF.settings.reduceMotion;
    titleSet.t += Math.min(0.1, dt || 0) * (rm ? 0.2 : 1);
    if (!titleSet.shown) { titleSet.shown = true; titleSet.group.visible = true; }
    if (dominoes.mesh && dominoes.mesh.visible) dominoes.mesh.visible = false;
    if (ctx && ctx.root) {
      if (!ctx.root.visible) { ctx.root.visible = true; titleSet.rootShown = true; }
      const B = ctx.built;
      if (B && B.discPivot) B.discPivot.rotation.y -= (rm ? 0 : 3) * DEG * Math.min(0.1, dt || 0);
    }
    const q = PF.render.quality || 'high';
    const n = Math.min(titleSet.planes.length, TS.planes[q] || TS.planes.high);
    const mesh = titleMeshSync(titleSet.planes.length);
    mesh.count = n;
    const t = titleSet.t, h = 0.05;
    const tr = titleSet.trail.geometry, tp = tr.attributes.position.array;
    const camPos = PF.render.camera.position;
    const fwd = V, upv = V2, side = TV.side, p0 = TV.p0, p1 = TV.p1;
    for (let k = 0; k < titleSet.planes.length; k++) {
      const p = titleSet.planes[k];
      if (k >= n) { mesh.setMatrixAt(k, ZERO); continue; }
      titlePlaneAt(p, t - h, TP.a); titlePlaneAt(p, t, TP.b); titlePlaneAt(p, t + h, TP.c);
      titleWorld(a, TP.a, p0); titleWorld(a, TP.c, p1);
      fwd.subVectors(p1, p0).normalize();
      // the bank: the turn's sideways acceleration against gravity (at most 55 deg)
      titleWorld(a, TP.b, TV.pos);
      TV.acc.copy(p1).add(p0).addScaledVector(TV.pos, -2).multiplyScalar(1 / (h * h));
      TV.acc.addScaledVector(fwd, -TV.acc.dot(fwd));
      side.crossVectors(fwd, TV.up0).normalize();       // right of the heading
      const bank = U.clamp(Math.atan2(TV.acc.dot(side), 9.8), -0.95, 0.95);
      upv.copy(TV.up0).applyAxisAngle(fwd, bank);
      side.crossVectors(fwd, upv).normalize();
      upv.crossVectors(side, fwd).normalize();
      TV.z.copy(fwd).negate();                          // the model's nose is -Z
      M.makeBasis(side, upv, TV.z);
      S.makeScale(p.scale, p.scale, p.scale);
      M.multiply(S).setPosition(TV.pos);
      mesh.setMatrixAt(k, M);
      // its trail: past positions along the loop (analytic, so no history is kept)
      for (let j = 0; j < TS.trailN; j++) {
        titlePlaneAt(p, t - j * TS.trailDt - 0.04, TP.a);
        titleWorld(a, TP.a, p0);
        titlePlaneAt(p, t - j * TS.trailDt - 0.04 - 0.03, TP.c);
        titleWorld(a, TP.c, p1);
        TV.d.subVectors(p0, p1);
        TV.e.subVectors(camPos, p0);
        TV.w.crossVectors(TV.d, TV.e);
        const L = TV.w.length() || 1;
        const w = TS.trailW * p.scale * (1 - 0.6 * j / TS.trailN) / L;
        const o = ((k * TS.trailN + j) * 2) * 3;
        tp[o] = p0.x + TV.w.x * w; tp[o + 1] = p0.y + TV.w.y * w; tp[o + 2] = p0.z + TV.w.z * w;
        tp[o + 3] = p0.x - TV.w.x * w; tp[o + 4] = p0.y - TV.w.y * w; tp[o + 5] = p0.z - TV.w.z * w;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    tr.attributes.position.needsUpdate = true;
    tr.setDrawRange(0, n * (TS.trailN - 1) * 6);
  }
  let TV = null;
  function titleScratch() {
    if (TV) return;
    TV = { side: new THREE.Vector3(), p0: new THREE.Vector3(), p1: new THREE.Vector3(), pos: new THREE.Vector3(), acc: new THREE.Vector3(),
      up0: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Vector3(), w: new THREE.Vector3() };
  }

  PF.landmarks = {
    buildSlot,
    clearSlot,
    gates,
    dominoes,
    labelsBloom,
    live: { list: [] },                       // slot indices whose landmark throws sparks (LIVE repos)
    // extras for TWISTS and HEROES (read-only plans; the landmark stays WORLD's)
    plan(i) { return plans[i] || null; },
    anchor(i, out) { const p = plans[i]; return p ? (out || new THREE.Vector3()).copy(p.anchor) : null; },
    setHidden(i, on) {                        // a twist that replaces the landmark (hollow, transmute) hides it
      if (on) hiddenSlots.add(i); else hiddenSlots.delete(i);
      if (liveSlots.has(i)) { clearSlot(i); buildSlot(i); }
    },
    // the title shot's anchor (PILOT camera.js): { centre, face, right, s } of the percolator slab, or null
    titleAnchor() { if (typeof THREE === 'undefined') return null; titleScratch(); return titleAnchor(); },
    attachCrest(i, obj) {                     // a hero prop with socket_crest carries the repo's crest
      if (obj) attached.set(i, obj); else attached.delete(i);
      if (liveSlots.has(i)) { clearSlot(i); buildSlot(i); }
    },
  };

  PF.register('module', 'landmarks', {
    order: 65,
    init() {
      if (!PF.render.roots.world || !PF.layout.slots.length || !(PF.path.length > 0)) return;
      const t0 = performance.now();
      scratch();
      computePlans();
      PF.landmarks.live.list = plans.filter((p) => p.live).map((p) => p.i);
      // the rest is built over the first frames (about 6 ms a frame), so the title is up sooner
      countNeeds();
      queue.push(() => { isletPool = pool('islet', Math.max(12, need.get('islet') || 0)); badgePool = pool('badge_plaque', Math.max(8, need.get('badge_plaque') || 0)); },
        () => plans.forEach(placePlan),
        () => { ready = true; for (const i of Array.from(wanted)) buildSlot(i); },
        buildDominoes, buildGates, buildTethers, planDressing, buildVines);
      PF.landmarks.initMs = performance.now() - t0;
      PF.bus.on('asset:ready', (p) => {
        if (/^family_|^crest_/.test(p.id)) { rebuildAll(); liftGen++; }
        if (p.id === 'year_gate') for (const g of gatePool) { placeDisplay(g.holder, g.display, 'year_gate', 'socket_display'); g.variant = undefined; if (g.item) assignGate(g, g.item); }
        if (p.id === 'era_gate' && eraGate) { placeDisplay(eraGate.holder, eraGate.display, 'era_gate', 'socket_banner'); const it = eraGate.item; eraGate.item = null; if (it) updateGates(playerS(), 150, 900); }
      });
      PF.bus.on('run:start', () => { clearBloom(); for (const w of gates.word) w.lit = false; topple(); });
      PF.bus.on('year:pass', () => { gateFlash = 1; });
      PF.bus.on('phase:change', (p) => {
        if (p.to === 'title') { clearBloom(); dominoes.mode = 'stand'; poseDominoes(() => 0); if (dominoes.mesh) dominoes.mesh.visible = true; for (const w of gates.word) w.lit = false; }
      });
    },
    runStart() {},
    step() {},
    frame(dt) {
      if (typeof THREE !== 'undefined') { titleScratch(); updateTitleSet(dt); }
      if (queue.length) {
        const t0 = performance.now();
        while (queue.length && performance.now() - t0 < 6) queue.shift()();
        if (!ready || queue.length) return;
      }
      if (!ready) return;
      clock += Math.min(0.1, dt || 0);
      lodPass();
      updateWindow();
      animate(Math.min(0.1, dt || 0));
      updateDominoes();
      updateBloom();
      flashGates(Math.min(0.1, dt || 0));
      if (vineDirty) mergeVines();
      liftPools();
      breathe();
      commitAll();
    },
    reset(cp) { for (const w of gates.word) if (cp && w.s > cp.s) w.lit = false; },
    dispose() {},
  });
}());
