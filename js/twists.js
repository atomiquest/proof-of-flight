/* Proof of Flight · js/twists.js · owner TWISTS · the six runtime primitives (wall, zone, companions, grant, prop, label) and the repo-to-twist binding · public API: PF.twists */
(function () {
  'use strict';

  // A twist is registered with PF.twists.define(id, spec) (twists/early.js and twists/late.js). define wraps the
  // spec's lifecycle so that everything a pass makes through the primitives (walls, zones, companions, labels,
  // props, bus handlers) is released on exit, on reset and on dispose, and so a pass arms itself exactly once:
  // on enter, or on its first update if the stream re-arms a reset slot without calling enter again.
  //
  //   spec = { path?, layout(L)?, build(ctx)?, enter(ctx)?, update(ctx, dt)?, frame(ctx, dt, alpha)?, exit(ctx)?,
  //            reset(ctx)?, dispose(ctx)?, selfTest(L)?, on: { 'ring:thread'(ctx, p), ... }?, phrases: [..]? }
  //
  // `phrases` are the set-piece words the twist writes on screen; each must occur verbatim in the repo's Table B
  // line (repo.inGame, ARCHITECTURE 1.6), and the twist's selfTest says so when one does not.

  const cfg = PF.cfg;
  const U = PF.util;
  const TAU = Math.PI * 2;

  // ---- shared geometry and materials: built once, shared by every twist, never disposed ----------------------
  const GEO = new Map();
  const MAT = new Map();
  function geo(key, make) {
    let g = GEO.get(key);
    if (!g) { g = make(); GEO.set(key, g); }
    return g;
  }
  function material(key, make) {
    let m = MAT.get(key);
    if (!m) { m = make(); if (PF.render && typeof PF.render.bend === 'function') m = PF.render.bend(m) || m; MAT.set(key, m); }
    return m;
  }
  // Lambert for solid shapes (flat colour fields), Basic for unlit glows and text plates, both bent.
  function lambert(hex, o) {
    const op = o || {};
    const key = 'L|' + hex + '|' + (op.emissive || '') + '|' + (op.opacity || 1) + '|' + (op.side || 0) + '|' + (op.flat ? 1 : 0) + '|' + (op.vc ? 1 : 0);
    return material(key, () => {
      const m = new THREE.MeshLambertMaterial({ color: PF.color(hex), vertexColors: !!op.vc });
      if (op.emissive) { m.emissive = PF.color(op.emissive); m.emissiveIntensity = op.k === undefined ? 0.6 : op.k; }
      if (op.opacity !== undefined && op.opacity < 1) { m.transparent = true; m.opacity = op.opacity; m.depthWrite = false; }
      if (op.side) m.side = THREE.DoubleSide;
      return m;
    });
  }
  function basic(hex, o) {
    const op = o || {};
    const key = 'B|' + hex + '|' + (op.opacity === undefined ? 1 : op.opacity) + '|' + (op.add ? 1 : 0) + '|' + (op.side ? 1 : 0) + '|' + (op.wire ? 1 : 0);
    return material(key, () => {
      const m = new THREE.MeshBasicMaterial({ color: PF.color(hex), wireframe: !!op.wire });
      if (op.opacity !== undefined && op.opacity < 1) { m.transparent = true; m.opacity = op.opacity; m.depthWrite = false; }
      if (op.add) { m.blending = THREE.AdditiveBlending; m.transparent = true; m.depthWrite = false; }
      if (op.side) m.side = THREE.DoubleSide;
      return m;
    });
  }
  function lineMat(hex, o) {
    const op = o || {};
    const key = 'Ln|' + hex + '|' + (op.opacity === undefined ? 1 : op.opacity) + '|' + (op.dashed ? op.dash + ':' + op.gap : '');
    return material(key, () => {
      const m = op.dashed
        ? new THREE.LineDashedMaterial({ color: PF.color(hex), dashSize: op.dash || 0.6, gapSize: op.gap || 0.4 })
        : new THREE.LineBasicMaterial({ color: PF.color(hex) });
      if (op.opacity !== undefined && op.opacity < 1) { m.transparent = true; m.opacity = op.opacity; m.depthWrite = false; }
      return m;
    });
  }
  const box = (w, h, d) => geo('box|' + w + '|' + h + '|' + d, () => new THREE.BoxGeometry(w, h, d));
  const cyl = (rt, rb, h, n) => geo('cyl|' + rt + '|' + rb + '|' + h + '|' + n, () => new THREE.CylinderGeometry(rt, rb, h, n || 8));
  const sphere = (r, d) => { const k = d === undefined || d === null ? 1 : d; return geo('sph|' + r + '|' + k, () => new THREE.IcosahedronGeometry(r, k)); };
  const torus = (r, t, n) => geo('tor|' + r + '|' + t + '|' + (n || 32), () => new THREE.TorusGeometry(r, t, 6, n || 32));
  const plane = (w, h, sx, sy) => geo('pl|' + w + '|' + h + '|' + (sx || 1) + '|' + (sy || 1), () => new THREE.PlaneGeometry(w, h, sx || 1, sy || 1));

  // A two-stop vertex gradient (dark base to light top), the look rule for every large shape (GAME_DESIGN 6).
  function gradient(g, darkHex, lightHex) {
    const pos = g.attributes.position;
    g.computeBoundingBox();
    const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
    const a = PF.color(darkHex), b = PF.color(lightHex);
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = y1 > y0 ? (pos.getY(i) - y0) / (y1 - y0) : 1;
      col[3 * i] = a.r + (b.r - a.r) * t; col[3 * i + 1] = a.g + (b.g - a.g) * t; col[3 * i + 2] = a.b + (b.b - a.b) * t;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }

  // Merges [{g: geometry, m: Matrix4?, color?: hex}] into one non-indexed geometry (one draw call per material).
  // With colors, every part gets a flat vertex colour (use with a white vertexColors material).
  function merge(parts, withColor) {
    let n = 0;
    const list = parts.map((p) => {
      const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
      if (p.m) g.applyMatrix4(p.m);
      n += g.attributes.position.count;
      return { g, c: p.color ? PF.color(p.color) : null };
    });
    const pos = new Float32Array(3 * n), nor = new Float32Array(3 * n), col = withColor ? new Float32Array(3 * n) : null;
    let o = 0;
    for (const { g, c } of list) {
      const a = g.attributes.position, b = g.attributes.normal;
      pos.set(a.array, 3 * o);
      if (b) nor.set(b.array, 3 * o);
      if (col) for (let i = 0; i < a.count; i++) { col[3 * (o + i)] = c ? c.r : 1; col[3 * (o + i) + 1] = c ? c.g : 1; col[3 * (o + i) + 2] = c ? c.b : 1; }
      o += a.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
  const M4 = (x, y, z, rx, ry, rz, sx, sy, sz) => {
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
      new THREE.Vector3(sx === undefined ? 1 : sx, sy === undefined ? (sx === undefined ? 1 : sx) : sy, sz === undefined ? (sx === undefined ? 1 : sx) : sz));
    return m;
  };

  // One static mesh for many parts placed in path space: [{g, s, x, y, opts?, m? (local Matrix4), color}] are merged in
  // world space with flat vertex colours (one draw call), added under ctx.root for the segment's life.
  function worldMesh(ctx, list, matOpts) {
    const parts = list.map((p) => {
      const m = new THREE.Matrix4();
      PF.path.matrixAt(p.s, p.x || 0, p.y || 0, m, p.opts || {});
      if (p.m) m.multiply(p.m);
      return { g: p.g, m, color: p.color || '#ffffff' };
    });
    const g = merge(parts, true);
    const mesh = new THREE.Mesh(g, lambert('#ffffff', Object.assign({ vc: true }, matOpts || {})));
    mesh.matrixAutoUpdate = false;
    addTo(ctx, mesh, true);
    own(ctx, () => g.dispose(), true);
    return mesh;
  }

  // Where a slot's landmark stands (GAME_DESIGN 7.1), in path space: WORLD's plan (PF.landmarks.plan(i): s, x, side,
  // k, hy) when offered, else the same rule (forks on their vine side, originals alternating) at 10 + 6k m.
  function anchor(ctx) {
    const i = ctx.slot.index;
    const p = PF.landmarks && typeof PF.landmarks.plan === 'function' ? PF.landmarks.plan(i) : null;
    if (p && Number.isFinite(p.s) && Number.isFinite(p.x)) return { side: p.side || (p.x < 0 ? -1 : 1), x: p.x, s: p.s, k: p.k || 1, hy: p.hy || 1 };
    const r = ctx.repo;
    const k = 1 + 0.18 * Math.log2(1 + r.stars);
    const c = r.moteCommits === null || r.moteCommits === undefined ? 1 : r.moteCommits;
    const side = r.vineSide === 'L' ? -1 : r.vineSide === 'R' ? 1 : (i % 2 ? 1 : -1);
    return { side, x: side * (10 + 6 * k), s: ctx.slot.sMid, k, hy: 0.8 + 0.06 * Math.log2(1 + c) };
  }
  // A twist that replaces the landmark (hollow, transmute, the keyhole outline) asks WORLD to hide it for good.
  function hideLandmark(ctx) {
    if (PF.landmarks && typeof PF.landmarks.setHidden === 'function') PF.landmarks.setHidden(ctx.slot.index, true);
  }

  // ---- path-space placement -------------------------------------------------------------------------------------
  // Scratch objects are made in init(), never at load time (no file may touch THREE while it loads).
  let tmpV = null, wallM4 = null, wallQ = null, wallP = null, wallS = null;
  let compM4 = null, compScale = null, compQ = null, compPos = null, hidden = null, compColor = null, tokenM4 = null;
  function makeScratch() {
    if (tmpV) return;
    tmpV = new THREE.Vector3();
    wallM4 = new THREE.Matrix4(); wallQ = new THREE.Quaternion(); wallP = new THREE.Vector3(); wallS = new THREE.Vector3();
    compM4 = new THREE.Matrix4(); compScale = new THREE.Vector3(); compQ = new THREE.Quaternion(); compPos = new THREE.Vector3();
    hidden = new THREE.Matrix4().makeScale(0, 0, 0); compColor = new THREE.Color(); tokenM4 = new THREE.Matrix4();
  }
  function absS(ctx, o) {
    if (o && Number.isFinite(o.s)) return o.s;
    return ctx.slot.s0 + (o && Number.isFinite(o.ds) ? o.ds : 0) * ctx.slot.v;
  }
  // Puts obj at (s, x, y), facing travel (or the approaching player with opts.facing 'back'); static from then on.
  function place(obj, s, x, y, opts) {
    obj.matrixAutoUpdate = false;
    PF.path.matrixAt(s, x || 0, y || 0, obj.matrix, opts);
    obj.matrixWorldNeedsUpdate = true;
    return obj;
  }
  function worldAt(s, x, y, out) { return PF.path.toWorld(s, x || 0, y || 0, out || tmpV); }

  // ---- per-ctx bookkeeping -------------------------------------------------------------------------------------
  const books = new WeakMap();   // ctx -> { pass: [release fns], keep: [release fns], armed, offs: [] }
  const armedList = [];          // the armed contexts, in arming order
  function book(ctx) {
    let b = books.get(ctx);
    if (!b) { b = { pass: [], keep: [], armed: false }; books.set(ctx, b); }
    return b;
  }
  // own(ctx, release, keep): release() runs on exit/reset (a pass item) or on dispose (keep, a build item).
  function own(ctx, release, keep) {
    if (!ctx || typeof release !== 'function') return;
    const b = book(ctx);
    (keep || b.building ? b.keep : b.pass).push(release);
  }
  function runAll(list) {
    for (let i = list.length - 1; i >= 0; i--) list[i]();
    list.length = 0;
  }
  function addTo(ctx, obj, keep) {
    const parent = ctx.root || (PF.render && PF.render.roots && PF.render.roots.world);
    if (!parent || !obj) return obj;
    parent.add(obj);
    own(ctx, () => { if (obj.parent) obj.parent.remove(obj); }, keep);
    return obj;
  }

  // ---- event routing: one bus subscription per event, delivered to armed passes of the event's repo --------------
  const ROUTED = ['ring:thread', 'ring:miss', 'star:catch', 'mote:catch', 'bug:pop', 'bug:escape', 'player:sorry',
    'grant', 'repo:enter', 'repo:exit', 'hero:result', 'gun:swap'];
  function deliver(name, p) {
    for (let i = 0; i < armedList.length; i++) {
      const ctx = armedList[i];
      const b = book(ctx);
      const fn = b.spec && b.spec.on && b.spec.on[name];
      if (!fn) continue;
      if (p && typeof p.repo === 'string' && p.repo !== ctx.repo.name && !b.spec.onAll) continue;
      fn(ctx, p);
    }
  }

  // ---- define: register a twist with the wrapped lifecycle ----------------------------------------------------------
  function arm(ctx, spec) {
    const b = book(ctx);
    if (b.armed) return;
    b.armed = true;
    b.spec = spec;
    armedList.push(ctx);
    if (spec.enter) spec.enter(ctx);
  }
  function disarm(ctx) {
    const b = book(ctx);
    runAll(b.pass);
    if (b.armed) {
      b.armed = false;
      const k = armedList.indexOf(ctx);
      if (k >= 0) armedList.splice(k, 1);
    }
  }

  function define(id, spec) {
    const sp = spec || {};
    const def = {
      layout(L) { return typeof sp.layout === 'function' ? sp.layout(L) : L.basic(); },
      build(ctx) {
        const b = book(ctx);
        b.spec = sp;
        b.building = true;
        if (sp.build) sp.build(ctx);
        b.building = false;
      },
      enter(ctx) { arm(ctx, sp); },
      update(ctx, dt) {
        const b = book(ctx);
        if (!b.armed) arm(ctx, sp);
        if (sp.update) sp.update(ctx, dt);
      },
      frame(ctx, dt, alpha) {
        // GAME_DESIGN 18: on Medium and Low a twist's set dressing waits until its slot is within PF.render.reach()
        // (plus 60 m for pieces placed just before s0): rings, stars, bugs and labels are PLAY's and stay up
        if (ctx.root && ctx.slot && PF.render.reach) ctx.root.visible = ctx.slot.s0 - PF.player.s <= PF.render.reach() + 60;
        if (sp.frame) sp.frame(ctx, dt, alpha);
      },
      exit(ctx) { if (sp.exit) sp.exit(ctx); disarm(ctx); },
      reset(ctx) { disarm(ctx); if (sp.reset) sp.reset(ctx); },
      dispose(ctx) {
        disarm(ctx);
        if (sp.dispose) sp.dispose(ctx);
        runAll(book(ctx).keep);
      },
      selfTest(L) {
        const out = [];
        const line = (L.repo && L.repo.inGame) || '';
        for (const ph of sp.phrases || []) {
          if (line.indexOf(ph) < 0) out.push({ code: 'twist:phrase', msg: 'twist "' + id + '" shows "' + ph + '", which is not in its Table B line' });
        }
        if (typeof sp.selfTest === 'function') for (const x of sp.selfTest(L) || []) out.push(x);
        return out;
      },
    };
    if (Array.isArray(sp.path)) def.path = sp.path;
    if (sp.landmark) def.landmark = sp.landmark;   // WORLD: 'hollow' or 'outline' means the twist draws the landmark
    return PF.register('twist', id, def);
  }

  // A phrase from the repo's Table B line, verbatim, or null (so nothing unverified reaches the screen).
  function phrase(repo, text) {
    return repo && typeof repo.inGame === 'string' && repo.inGame.indexOf(text) >= 0 ? text : null;
  }

  // ---- layout helpers: the PF.layout.shapes, with the basic placement as the count-keeping fallback ---------------
  // A shape that is not implemented yet (or returns the wrong count) falls back to basic's list for that key, so a
  // twist's slot always keeps its data counts (selfTest).
  function shaped(L, key, name, n, opts) {
    const fn = L.shapes && L.shapes[key];
    let out = null;
    if (typeof fn === 'function') out = fn(name, n, L, opts || {});
    if (Array.isArray(out) && out.length === n) return out;
    const b = L.basic();
    return (b[key] || []).slice(0, n);
  }
  function emptyLayout() { return { rings: [], stars: [], motes: [], bugs: [], walls: [], hazards: [], zones: [], wells: [], labels: [] }; }

  // ---- 1. wall: doors and walls in (x, y) at a ds --------------------------------------------------------------------
  // spec: { ds | s, cols = 1, rows = 1, x0 = -8, x1 = 8, y0 = 1, y1 = 11, open = 0 (bit row*cols+col), soft = 0,
  //         membrane = 0, thickness = 0.5, closeAt?, openAt?, color, membraneColor, collider = true }
  // -> { id, s, cells, group, hits, setOpen(mask), remove() }
  function wall(ctx, spec) {
    const o = spec || {};
    const s = absS(ctx, o);
    const cells = {
      cols: o.cols || 1, rows: o.rows || 1,
      x0: o.x0 !== undefined ? o.x0 : cfg.corridor.xMin, x1: o.x1 !== undefined ? o.x1 : cfg.corridor.xMax,
      y0: o.y0 !== undefined ? o.y0 : cfg.corridor.yMin, y1: o.y1 !== undefined ? o.y1 : cfg.corridor.yMax,
      open: o.open | 0, soft: o.soft | 0,
    };
    const h = { id: 0, s, cells, group: null, hits: 0, alive: true, membrane: o.membrane | 0, setOpen: null, remove: null };
    const register = () => {
      if (o.collider === false) return;
      const w = { s, thickness: o.thickness || 0.5, cells: Object.assign({}, cells), membrane: h.membrane, slot: ctx.slot.index, repo: ctx.repo.name, cause: o.cause || 'wall' };
      if (o.closeAt !== undefined) w.closeAt = o.closeAt;
      if (o.openAt !== undefined) w.openAt = o.openAt;
      h.id = PF.collide.addWall(w);
    };
    const unregister = () => { if (h.id) { PF.collide.remove(h.id); h.id = 0; } };
    register();
    // the visual: one InstancedMesh of panels (blocked cells), and one of membranes, under ctx.root
    const n = cells.cols * cells.rows;
    const g = new THREE.Group();
    g.name = 'twist:wall';
    place(g, s, 0, 0);
    const panels = new THREE.InstancedMesh(box(1, 1, 1), lambert(o.color || '#e9e2d2'), n);
    const films = new THREE.InstancedMesh(box(1, 1, 1), basic(o.membraneColor || '#7fe0d8', { opacity: 0.28 }), n);
    panels.frustumCulled = false; films.frustumCulled = false;
    g.add(panels); g.add(films);
    const cw = (cells.x1 - cells.x0) / cells.cols, ch = (cells.y1 - cells.y0) / cells.rows;
    const paint = () => {
      for (let r = 0; r < cells.rows; r++) {
        for (let c = 0; c < cells.cols; c++) {
          const k = r * cells.cols + c;
          const open = (cells.open >> k) & 1, film = (h.membrane >> k) & 1;
          wallP.set(cells.x0 + (c + 0.5) * cw, cells.y0 + (r + 0.5) * ch, 0);
          wallS.set(open ? 0.0001 : cw * 0.96, open ? 0.0001 : ch * 0.96, o.thickness || 0.5);
          panels.setMatrixAt(k, wallM4.compose(wallP, wallQ, wallS));
          wallS.set(film && open ? cw * 0.98 : 0.0001, film && open ? ch * 0.98 : 0.0001, 0.05);
          films.setMatrixAt(k, wallM4.compose(wallP, wallQ, wallS));
        }
      }
      panels.instanceMatrix.needsUpdate = true;
      films.instanceMatrix.needsUpdate = true;
    };
    paint();
    h.group = g;
    addTo(ctx, g);
    h.setOpen = (mask, membrane) => {
      cells.open = mask | 0;
      if (membrane !== undefined) h.membrane = membrane | 0;
      unregister(); register(); paint();
    };
    h.remove = () => { if (!h.alive) return; h.alive = false; unregister(); if (g.parent) g.parent.remove(g); };
    own(ctx, h.remove);
    return h;
  }

  // ---- 2. zone: a span of ds with modifiers ---------------------------------------------------------------------------
  // spec: { ds0, ds1 | s0, s1, mods: {speed, hitbox, fire, fogNear, fogFar, lowres, streakFrozen, lanes, quarantine},
  //         life: 'pass' (default, released on exit and reset) | 'run' (kept past the slot; cleared on rollback to before it) }
  const runZones = [];   // { id, s0 } kept for the run
  function zone(ctx, spec) {
    const o = spec || {};
    const s0 = Number.isFinite(o.s0) ? o.s0 : ctx.slot.s0 + (o.ds0 || 0) * ctx.slot.v;
    const s1 = Number.isFinite(o.s1) ? o.s1 : ctx.slot.s0 + (o.ds1 || 0) * ctx.slot.v;
    const run = o.life === 'run';
    const id = PF.collide.addZone({ s0, s1, mods: Object.assign({}, o.mods || {}), slot: run ? -1 : ctx.slot.index, repo: ctx.repo.name });
    const h = { id, s0, s1, alive: true, remove() { if (!h.alive) return; h.alive = false; PF.collide.remove(id); } };
    if (run) runZones.push({ h, s0 });
    else own(ctx, h.remove);
    return h;
  }

  // ---- 3. companions: wingmen and drones, simulated in path space in this module's step -----------------------------
  const COMP_MAX = 32;
  const comps = [];
  for (let i = 0; i < COMP_MAX; i++) comps.push({ i, on: false });
  let compMesh = null, ghostMesh = null;

  // spec: { count, behaviour: 'orbit'|'fly'|'rival'|'collector'|'keeper', life: sec | 'segment' | 'run', color, ghost,
  //         scale, radius, speed, fire: {every, range, damage}, collect: {radius}, tag }
  // -> array of handles { alive, s, x, y, kill() }
  function companions(ctx, spec) {
    const o = spec || {};
    const n = Math.max(0, Math.min(COMP_MAX, o.count | 0));
    const out = [];
    const p = PF.player;
    const t = PF.time.t;
    const slotEnd = ctx && ctx.slot ? ctx.slot.s1 : Infinity;
    for (let k = 0; k < n; k++) {
      const c = comps.find((x) => !x.on);
      if (!c) break;
      Object.assign(c, {
        on: true, ctx, k, n, behaviour: o.behaviour || 'fly', tag: o.tag || null,
        until: o.life === 'run' ? Infinity : o.life === 'segment' || o.life === undefined ? Infinity : t + Number(o.life),
        segment: o.life === 'segment' || o.life === undefined, slotEnd,
        s: p.s - 6, x: p.x, y: p.y, phase: TAU * k / Math.max(1, n), age: 0,
        color: o.color || '#f5f3ee', ghost: !!o.ghost, scale: o.scale || 1.2, radius: o.radius || 3,
        speed: o.speed || 1, fire: o.fire || null, cool: o.fire ? (o.fire.every || 0.5) * (k + 1) / n : 0,
        collect: o.collect || null, target: -1, data: o.data || null, spawnS: p.s, dive: 0, hidden: !!o.hidden, tint: null, os: -6,
      });
      c.kill = killComp.bind(null, c);
      c.alive = true;
      out.push(c);
    }
    if (ctx && o.life !== 'run') own(ctx, () => { for (const c of out) if (c.on && c.ctx === ctx && c.segment) c.kill(); });
    return out;
  }
  function killComp(c) { c.on = false; c.alive = false; c.ctx = null; c.data = null; }
  function clearComps(filter) { for (const c of comps) if (c.on && (!filter || filter(c))) killComp(c); }

  // nearest live bug ahead of (s, x, y) within range; PF.bugs owns the bugs, this only reads them
  let nb = null, nbD = 0, nbS = 0, nbX = 0, nbY = 0;
  function nearBugVisit(bug) {
    if (!bug || bug.alive === false || bug.kind === 'harmless') return;
    const bs = Number.isFinite(bug.s) ? bug.s : NaN;
    if (!Number.isFinite(bs) || bs < nbS - 2) return;
    const d = Math.abs(bs - nbS) + Math.abs((bug.x || 0) - nbX) + Math.abs((bug.y || 0) - nbY);
    if (!nb || d < nbD) { nb = bug; nbD = d; }
  }
  function nearestBug(s, x, y, range) {
    nb = null; nbD = 0; nbS = s; nbX = x; nbY = y;
    if (PF.bugs && typeof PF.bugs.forEachNear === 'function') PF.bugs.forEachNear(s + range * 0.5, range * 0.5, nearBugVisit);
    return nb;
  }

  // Collects the owner slot's live stars and motes within r of (s, x, y) through PF.pickups.collect (PLAY), if
  // offered. Positions come from the handle, or from the slot's static placements (same order as ctx.placed).
  function collectNear(ctx, s, x, y, r) {
    if (!PF.pickups || typeof PF.pickups.collect !== 'function' || !ctx.placed) return;
    const pl = (PF.layout.placements || [])[ctx.slot.index];
    for (const key of ['stars', 'motes']) {
      const hs = ctx.placed[key];
      if (!Array.isArray(hs)) continue;
      for (let k = 0; k < hs.length; k++) {
        const h = hs[k];
        if (!h || h.caught || h.alive === false) continue;
        const g = Number.isFinite(h.s) ? h : pl && pl[key][k];
        if (!g) continue;
        const ds = g.s - s, dx = g.x - x, dy = g.y - y;
        if (ds * ds + dx * dx + dy * dy <= r * r) PF.pickups.collect(h, 'companion');
      }
    }
  }

  function stepComp(c, dt) {
    const p = PF.player;
    c.age += dt;
    if (PF.time.t >= c.until || (c.segment && p.s > c.slotEnd + 40)) { killComp(c); return; }
    const C = cfg.corridor;
    let ts, tx, ty, rate = 6;
    switch (c.behaviour) {
      case 'orbit':
      case 'collector': {   // a loop in front of the glider (the chase camera sits 9.5 m behind it)
        c.phase += dt * (c.behaviour === 'collector' ? 2.2 : 1.6) * c.speed;
        ts = p.s + 5 + Math.sin(c.phase) * 2.5; tx = p.x + Math.cos(c.phase) * c.radius; ty = p.y + 0.8 + Math.sin(c.phase) * c.radius * 0.6;
        rate = 10;
        break;
      }
      case 'keeper': {   // a loose trailing arc behind the glider, inside the corridor
        const a = (c.k + 0.5) / Math.max(1, c.n) - 0.5;
        const aa = Math.abs(a), side = a < 0 ? -1 : 1;   // a wide escort arc that keeps the centre of view clear
        ts = p.s + 1 - 4 * aa; tx = p.x + side * (3 + 9 * aa); ty = p.y + 3.4 + 1.5 * aa + Math.sin(c.age * 1.7 + c.k) * 0.4;
        rate = 4;
        break;
      }
      case 'rival': {    // races its own line; speed from c.speed (its skill); steers to the data's target line
        c.s += p.vNominal * c.speed * dt;
        const d = c.data;
        tx = d && Number.isFinite(d.x) ? d.x : 0; ty = d && Number.isFinite(d.y) ? d.y : 6;
        if (d && typeof d.aim === 'function') d.aim(c);
        c.x = U.damp(c.x, d && Number.isFinite(d.x) ? d.x : tx, 3 * c.speed, dt);
        c.y = U.damp(c.y, d && Number.isFinite(d.y) ? d.y : ty, 3 * c.speed, dt);
        return;
      }
      default: {         // 'fly': wingmen beside and a little ahead of the glider, in view of the chase camera
        const side = c.k % 2 ? 1 : -1, row = 1 + (c.k >> 1);
        ts = p.s + 3 - 1.5 * row; tx = p.x + side * (3.4 + 1.6 * row); ty = p.y + 0.9 + 0.7 * row;
        rate = 5;
      }
    }
    if (c.data && typeof c.data.aim === 'function') {   // a task overrides the target (claiming a mote)
      const r = c.data.aim(c);
      if (r) { ts = r.s; tx = r.x; ty = r.y; rate = 7; }
    }
    // s is damped as an offset from the glider (a damped absolute s would trail by v / rate metres)
    c.os = U.damp(Number.isFinite(c.os) ? c.os : c.s - p.s, ts - p.s, rate, dt);
    c.s = p.s + c.os;
    c.x = U.clamp(U.damp(c.x, tx, rate, dt), C.xMin - 6, C.xMax + 6);
    c.y = U.clamp(U.damp(c.y, ty, rate, dt), C.yMin - 0.5, C.yMax + 4);
    if (c.collect && c.ctx) collectNear(c.ctx, c.s, c.x, c.y, c.collect.radius || 4);
    if (c.fire) {
      c.cool -= dt;
      if (c.cool <= 0) {
        c.cool += c.fire.every || 0.5;
        const bug = nearestBug(c.s, c.x, c.y, c.fire.range || 30);
        if (bug && typeof PF.bugs.damage === 'function') {
          PF.bugs.damage(bug, c.fire.damage || 1, 'companion');
          if (PF.fx && typeof PF.fx.burst === 'function') PF.fx.burst(worldAt(bug.s, bug.x || 0, bug.y || 0, compPos), 'spark', 6, c.color);
        }
      }
    }
  }

  // Companions are drawn as scaled glider_compact darts (ASSETS: an instanced set of up to 32, from era I on), solid or
  // in the shared glass material (ghosts and clones); procedural cones stand in if the instancing API is missing.
  let solidSet = null, glassSet = null;
  function ensureCompMeshes() {
    if (compMesh || solidSet || !PF.render || !PF.render.roots || !PF.render.roots.fx) return;
    if (PF.assets && typeof PF.assets.instanced === 'function') {
      solidSet = PF.assets.instanced('glider_compact', COMP_MAX, {});
      glassSet = PF.assets.instanced('glider_compact', COMP_MAX, { variant: 'glass' });
      for (const set of [solidSet, glassSet]) {
        for (let i = 0; i < COMP_MAX; i++) set.setAt(i, hidden);
        set.count = 0;
        set.group.name = 'twist:companions';
        PF.render.roots.fx.add(set.group);
      }
      return;
    }
    const dart = geo('dart', () => {
      const g = new THREE.ConeGeometry(0.55, 1.6, 3, 1);
      g.rotateX(-Math.PI / 2);
      g.scale(1, 0.35, 1);
      return g;
    });
    compMesh = new THREE.InstancedMesh(dart, lambert('#ffffff', { emissive: '#3a3632', k: 0.15 }), COMP_MAX);
    ghostMesh = new THREE.InstancedMesh(dart, basic('#ffffff', { opacity: 0.62 }), COMP_MAX);
    for (const m of [compMesh, ghostMesh]) {
      m.name = 'twist:companions';
      m.frustumCulled = false;
      for (let i = 0; i < COMP_MAX; i++) { m.setMatrixAt(i, hidden); m.setColorAt(i, compColor.setRGB(1, 1, 1)); }
      m.count = COMP_MAX;
      PF.render.roots.fx.add(m);
    }
  }
  // The solid companions draw as one call (PF.assets.bake): the dart merged, the stripe
  // ('glow', a `set` tint) normalised as the instanced set does and coloured per instance. The glass set (transparent)
  // stays the per-part set.
  const COMP_BAKE = { key: 'companions', flag: 'glow', tint: 'instance', normalize: true };
  const compBaked = { b: null, mesh: null };
  function compBakedSync() {
    const b = PF.assets && typeof PF.assets.bake === 'function' ? PF.assets.bake('glider_compact', COMP_BAKE) : null;
    if (b === compBaked.b) return !!b;
    if (compBaked.mesh) { compBaked.mesh.parent.remove(compBaked.mesh); compBaked.mesh.dispose(); compBaked.mesh = null; }
    compBaked.b = b;
    for (const c of comps) c.tint = undefined;      // colours go to the new mesh
    if (!b) return false;
    const m = new THREE.InstancedMesh(b.geometry, b.material, COMP_MAX);
    m.name = 'twist:companions:baked';
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(COMP_MAX * 3);
    for (let i = 0; i < COMP_MAX; i++) col.set(b.flagRef, 3 * i);   // untouched instances: the modelled hue
    m.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.visible = false;
    for (let i = 0; i < COMP_MAX; i++) m.setMatrixAt(i, hidden);
    PF.render.roots.fx.add(m);
    compBaked.mesh = m;
    solidSet.count = 0;
    solidSet.commit();
    return true;
  }
  let compsDrawn = false;
  function drawComps() {
    let any = false;
    for (const c of comps) if (c.on) { any = true; break; }
    if (!any && !compsDrawn) return;
    compsDrawn = any;
    ensureCompMeshes();
    const bm = solidSet && compBakedSync() ? compBaked.mesh : null;
    for (const c of comps) {
      const solid = c.on && !c.ghost && !c.hidden, ghost = c.on && c.ghost && !c.hidden;
      if (c.on) {
        PF.path.matrixAt(c.s, c.x, c.y, compM4, { roll: Math.sin(c.age * 3 + c.i) * 0.35 });
        compM4.decompose(compPos, compQ, compScale);
        compScale.setScalar(c.scale);
        compM4.compose(compPos, compQ, compScale);
      }
      if (solidSet) {
        if (bm) bm.setMatrixAt(c.i, solid ? compM4 : hidden); else solidSet.setAt(c.i, solid ? compM4 : hidden);
        glassSet.setAt(c.i, ghost ? compM4 : hidden);
        if (solid && c.tint !== c.color) {   // the stripe (WORLD: tint glow 'set')
          c.tint = c.color;
          if (bm) { PF.colorInto(c.color, compColor); bm.setColorAt(c.i, compColor); bm.instanceColor.needsUpdate = true; } else solidSet.setColorAt(c.i, 'glow', c.color);
        }
        continue;
      }
      if (!compMesh) continue;
      if (c.on) PF.colorInto(c.color, compColor);
      compMesh.setMatrixAt(c.i, solid ? compM4 : hidden);
      ghostMesh.setMatrixAt(c.i, ghost ? compM4 : hidden);
      if (c.on) (solid ? compMesh : ghostMesh).setColorAt(c.i, compColor);
    }
    if (solidSet) {   // an empty set costs no draw call (count 0 hides its meshes)
      // each set draws only up to its highest live slot (the slots below it that are off hold a hidden matrix)
      let topSolid = 0, topGlass = 0;
      for (const c of comps) {
        if (!c.on || c.hidden) continue;
        if (c.ghost) topGlass = Math.max(topGlass, c.i + 1); else topSolid = Math.max(topSolid, c.i + 1);
      }
      if (bm) {
        bm.count = Math.min(COMP_MAX, topSolid);
        bm.visible = bm.count > 0;
        bm.instanceMatrix.needsUpdate = true;
      } else { solidSet.count = Math.min(COMP_MAX, topSolid); solidSet.commit(); }
      glassSet.count = Math.min(COMP_MAX, topGlass);
      glassSet.commit();
      return;
    }
    if (!compMesh) return;
    compMesh.instanceMatrix.needsUpdate = true;
    ghostMesh.instanceMatrix.needsUpdate = true;
    if (compMesh.instanceColor) compMesh.instanceColor.needsUpdate = true;
    if (ghostMesh.instanceColor) ghostMesh.instanceColor.needsUpdate = true;
    compMesh.visible = ghostMesh.visible = any;
  }

  // ---- 4. grant: one-off perks ----------------------------------------------------------------------------------------
  // kinds: 'shield' (absorbs the next sorry within 30 s), 'revive' or 'fraudProof', 'gun' ({family, level, sec, trail}),
  // 'fire' ({rate, sec, shooters}), 'stunPass' ({ring: handle}), 'counter' ({text: () => string, ds, x, y}).
  let trailUntil = 0;
  function gunTrail(family) {
    const g = PF.data && PF.data.guns ? PF.data.guns[family] : null;
    return g ? g.color : null;
  }
  function grant(ctx, kind, opts) {
    const o = opts || {};
    switch (kind) {
      case 'shield': return PF.run.grant('shield');
      case 'revive':
      case 'fraudProof': return PF.run.grant('fraudProof');
      case 'gun': {
        const sec = o.sec || 6;
        if (PF.guns && typeof PF.guns.temp === 'function') PF.guns.temp(o.family, o.level || PF.run.state.gun.level || 1, sec);
        const hex = o.trail || gunTrail(o.family);
        if (hex && PF.fx && PF.fx.trail && typeof PF.fx.trail.color === 'function') { PF.fx.trail.color(hex); trailUntil = PF.time.t + sec; }
        return true;
      }
      case 'fire': {
        const sec = o.sec || 4;
        if (PF.guns && typeof PF.guns.rateMul === 'function' && o.rate) PF.guns.rateMul(o.rate, sec);
        if (PF.guns && typeof PF.guns.extraShooters === 'function' && o.shooters) PF.guns.extraShooters(o.shooters, sec);
        return true;
      }
      case 'stunPass': if (o.ring) { o.ring.stunPass = true; return true; } return false;
      case 'counter': return counter(ctx, o);
      default: return false;
    }
  }
  // a label whose text follows a getter; re-made only when the text changes
  function counter(ctx, o) {
    const h = { text: null, lab: null, alive: true };
    h.refresh = () => {
      if (!h.alive) return;
      const t = String(o.text());
      if (t === h.text) return;
      h.text = t;
      if (h.lab && h.lab.remove) h.lab.remove();
      h.lab = label(ctx, t, Object.assign({}, o, { keep: true, noOwn: true }));
    };
    h.remove = () => { h.alive = false; if (h.lab && h.lab.remove) h.lab.remove(); h.lab = null; };
    own(ctx, h.remove, o.keep);
    h.refresh();
    return h;
  }

  // ---- 5. prop: a model by manifest id, or a procedural landmark transform --------------------------------------------
  // prop(ctx, kind, opts): kind is a model id from data/models.json (crane, vault_door, loom_spool, ...) placed from
  // PF.assets.get(kind), or a name of PROPS below. opts: { ds | s, x, y, facing, yaw, pitch, roll, scale, keep }.
  // -> { group, kind, holder?, ...parts }
  const PROPS = {};
  function prop(ctx, kind, opts) {
    const o = opts || {};
    const s = absS(ctx, o);
    let h;
    if (PROPS[kind]) h = PROPS[kind](ctx, o);
    else {
      const holder = PF.assets && typeof PF.assets.get === 'function' ? PF.assets.get(kind) : new THREE.Group();
      h = { group: new THREE.Group(), holder };
      h.group.add(holder);
    }
    h.kind = kind;
    h.group.name = 'twist:prop:' + kind;
    place(h.group, s, o.x || 0, o.y || 0, { facing: o.facing, yaw: o.yaw, pitch: o.pitch, roll: o.roll, scale: o.scale });
    addTo(ctx, h.group, o.keep);
    return h;
  }

  // A hollow outline: the edges of a geometry as (optionally dashed) lines, the 'hollow' landmark transform.
  PROPS.hollow = function (ctx, o) {
    const src = o.geometry || cyl(2, 2, 10, 12);
    const edges = geo('edges|' + src.uuid + '|' + (o.angle || 12), () => new THREE.EdgesGeometry(src, o.angle || 12));
    const lines = new THREE.LineSegments(edges, lineMat(o.color || '#f6efe2', { dashed: !!o.dashed, dash: o.dash || 0.5, gap: o.gap || 0.35, opacity: o.opacity }));
    if (o.dashed) lines.computeLineDistances();
    const group = new THREE.Group();
    group.add(lines);
    return { group, lines };
  };

  // A floating text panel board: a backing plate (paper or dark) the label sits in front of.
  PROPS.panel = function (ctx, o) {
    const group = new THREE.Group();
    const w = o.w || 6, h = o.h || 2.2;
    const back = new THREE.Mesh(box(w, h, 0.25), lambert(o.color || '#f5f1e6'));
    group.add(back);
    if (o.bar) {
      const bar = new THREE.Mesh(box(w, 0.45, 0.3), lambert(o.bar));
      bar.position.y = h / 2 - 0.22;
      group.add(bar);
    }
    return { group, back };
  };

  // ---- 6. label: a floating text panel through the label atlas (PF.fx.label) --------------------------------------------
  // where: { ds | s, x, y | pos (a world Vector3), size (m), color (hex), source: 'description'|'quote'|'fact'|'label', keep }
  function label(ctx, text, where) {
    const w = where || {};
    if (text === null || text === undefined || text === '') return null;
    const s = absS(ctx, w);
    const x = w.x || 0, y = w.y || 0;
    const position = w.pos && w.pos.isVector3 ? w.pos.clone() : PF.path.toWorld(s, x, y, new THREE.Vector3());
    const h = PF.fx && typeof PF.fx.label === 'function'
      ? PF.fx.label(String(text), { pos: position, position, s, x, y, size: w.size || 1, color: w.color || '#fbf7ee', source: w.source || 'label', facing: w.facing || 'back' })
      : null;
    if (h && !w.noOwn) own(ctx, () => { if (typeof h.remove === 'function') h.remove(); }, w.keep);
    return h;
  }

  // ---- grant visuals: the put-spread shield bubble and the fraud-proof token (cosmetic) -----------------------------
  let bubble = null;
  let token = null;
  function drawGrants(dt) {
    const st = PF.run.state;
    const held = !!(st && st.active && st.grants && st.grants.fraudProof);
    if (!token && held && PF.render && PF.render.roots && PF.render.roots.fx) {
      // the held Fraud Proof: a small gold page that circles the glider until it is used
      token = new THREE.Mesh(box(0.7, 0.9, 0.05), lambert('#ffd24a', { emissive: '#ffd24a', k: 0.6 }));
      token.name = 'twist:fraudProof';
      token.matrixAutoUpdate = false;
      PF.render.roots.fx.add(token);
    }
    if (token) {
      token.visible = held;
      if (held) {
        const p = PF.player, a = PF.time.t * 2.1;
        PF.path.matrixAt(p.s + Math.sin(a) * 1.2, p.x + Math.cos(a) * 1.9, p.y + 0.9 + Math.sin(a * 2) * 0.25, tokenM4, { yaw: a, roll: 0.3 });
        token.matrix.copy(tokenM4);
        token.matrixWorldNeedsUpdate = true;
      }
    }
    const on = !!(st && st.active && st.grants && st.grants.shield > PF.time.t);
    if (!bubble && on && PF.render && PF.render.roots && PF.render.roots.fx) {
      bubble = new THREE.Mesh(geo('bubble', () => new THREE.IcosahedronGeometry(1.7, 2)), basic('#e9e2ff', { opacity: 0.2, side: true }));
      bubble.name = 'twist:shield';
      PF.render.roots.fx.add(bubble);
    }
    if (!bubble) return;
    bubble.visible = on;
    if (on) {
      bubble.position.copy(PF.player.worldPos);
      const left = st.grants.shield - PF.time.t;
      const pulse = 1 + 0.05 * Math.sin(PF.time.t * 6) + (left < 3 ? 0.1 * Math.sin(PF.time.t * 20) : 0);
      bubble.scale.setScalar(pulse);
      bubble.rotation.y += dt * 0.6;
    }
  }

  // ---- percolator-cli's keepers: PF.guns owns them (keepers(n), keeperIntercept, keeperCount()); this draws exactly
  // keeperCount() wingmen, so a used keeper dives away and a rollback restores the gate's count by itself.
  let keeperHue = '#4a8fd6';
  function syncKeepers() {
    const want = PF.guns && typeof PF.guns.keeperCount === 'function' ? Math.min(COMP_MAX - 4, PF.guns.keeperCount() | 0) : -1;
    if (want < 0) return;
    let have = 0;
    for (const c of comps) if (c.on && c.tag === 'keeper') have++;
    if (have === want) return;
    if (have < want) companions(null, { count: want - have, behaviour: 'keeper', life: 'run', color: keeperHue, tag: 'keeper', scale: 1 });
    for (let i = comps.length - 1; i >= 0 && have > want; i--) {
      const c = comps[i];
      if (!c.on || c.tag !== 'keeper') continue;
      if (PF.fx && typeof PF.fx.burst === 'function') PF.fx.burst(worldAt(c.s, c.x, c.y, compPos), 'spark', 10, c.color);
      killComp(c);
      have--;
    }
    let k = 0;   // re-spread the arc over the keepers left
    for (const c of comps) if (c.on && c.tag === 'keeper') { c.k = k++; c.n = want; }
  }

  // ---- the module ------------------------------------------------------------------------------------------------------
  function clearRunScoped(fromS) {
    for (let i = runZones.length - 1; i >= 0; i--) {
      if (fromS === undefined || runZones[i].s0 >= fromS - 1e-6) { runZones[i].h.remove(); runZones.splice(i, 1); }
    }
  }
  function restoreTrail() {
    trailUntil = 0;
    const hex = gunTrail(PF.run.state.gun && PF.run.state.gun.family);
    if (hex && PF.fx && PF.fx.trail && typeof PF.fx.trail.color === 'function') PF.fx.trail.color(hex);
  }

  PF.twists = {
    wall, zone, companions, grant, prop, label,
    // data.repos[i].twist -> its def, or null (then the basic twist is used and selfTest reports it)
    forRepo(repo) { return repo && repo.twist ? PF.get('twist', repo.twist) || null : null; },
    define,
    // the kit early.js and late.js build with (read-only helpers; nothing here holds state)
    kit: {
      geo, material, lambert, basic, lineMat, box, cyl, sphere, torus, plane, gradient, merge, M4, anchor, hideLandmark, worldMesh,
      place, worldAt, absS, addTo, own, phrase, shaped, emptyLayout, PROPS,
      companionsOf(tag) { return comps.filter((c) => c.on && c.tag === tag); },   // a new array: call it rarely
      companionsInto(tag, out) { out.length = 0; for (const c of comps) if (c.on && c.tag === tag) out.push(c); return out; },
      clearCompanions(tag) { clearComps((c) => c.tag === tag); },
    },
  };

  PF.register('module', 'twists', {
    order: 26,
    init() {
      makeScratch();
      for (const name of ROUTED) PF.bus.on(name, (p) => deliver(name, p));
      keeperHue = (PF.data.repos.find((r) => r.twist === 'keepers') || {}).languageColor || '#4a8fd6';
    },
    runStart() { clearComps(); clearRunScoped(); trailUntil = 0; },
    step(dt) {
      syncKeepers();
      for (const c of comps) if (c.on) stepComp(c, dt);
      if (trailUntil && PF.time.t >= trailUntil) restoreTrail();
    },
    frame(dt) {
      drawComps();
      drawGrants(dt);
    },
    reset(cp) {
      clearComps();
      clearRunScoped(cp && Number.isFinite(cp.s) ? cp.s : undefined);
      if (trailUntil) restoreTrail();
    },
    dispose() { clearComps(); clearRunScoped(); },
  });
}());
