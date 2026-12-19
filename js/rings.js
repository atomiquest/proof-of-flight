/* Proof of Flight · js/rings.js · owner PLAY · ring pool, pull, thread and miss detection, padlock · public API: PF.rings */
(function () {
  'use strict';

  // Rings live in path space (s, x, y). Every step the player's swept segment (last step's s, x, y to this
  // step's) is tested against each ring plane with PF.collide.crossing; a crossing within R + 0.35 m threads
  // it (GAME_DESIGN 4.3). The first committing ring threaded commits the repo; the last committing ring
  // passed without a commit is an axiom (ring:miss). While the player is stunned rings show their padlock
  // and do not commit, unless stunPass. Drawing goes through PF.assets.instanced('ring_gate', 64) and its
  // glass variant (32), through the PLAY instancing bridge below (PF.rings.kit), which draws local
  // InstancedMeshes with the same node and material names until WORLD's set has meshes.

  const cfg = PF.cfg;
  const THREAD_PAD = 0.35;        // threaded if d <= R + 0.35 m at the crossing
  const MAX_SOLID = 64;           // ASSETS 11: ring_gate 64, glass variant 32
  const MAX_GLASS = 32;
  const POP_SEC = 0.22;           // the threaded ring flares and folds away before the camera reaches its plane
  const SHUT_SEC = 0.3;           // shrinkShut closes over 0.3 s
  const DRAW_AHEAD = 1000;
  const DRAW_BEHIND = 45;
  const LABEL_AHEAD = 320;
  const TELEPORT = 30;            // a jump of more than 30 m in one step is a teleport, not a sweep
  const TAU2 = Math.PI * 2;

  // ---- small colour helpers (sRGB numbers 0xRRGGBB; no allocation) ----------------------------------------------
  function hexNum(hex, fallback) {
    if (typeof hex === 'number') return hex >>> 0;
    if (typeof hex === 'string' && /^#?[0-9a-fA-F]{6}$/.test(hex)) return parseInt(hex.replace('#', ''), 16);
    return fallback === undefined ? 0xffffff : fallback;
  }
  function scaleHex(n, k) {
    const f = k < 0 ? 0 : k;
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return (r << 16) | (g << 8) | b;
  }
  function mixHex(a, b, t) {
    const u = t < 0 ? 0 : t > 1 ? 1 : t;
    const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * u);
    const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * u);
    const c = Math.round((a & 255) + ((b & 255) - (a & 255)) * u);
    return (r << 16) | (g << 8) | c;
  }
  function hexStr(n) { return '#' + ('00000' + (n >>> 0).toString(16)).slice(-6); }
  // r128's InstancedMesh.setColorAt sizes instanceColor by the current count: make it for all max instances
  function instColor(im, max) {
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    return im.instanceColor;
  }
  function bendMat(mat, name) {
    if (name) mat.name = name;
    return PF.render && typeof PF.render.bend === 'function' ? PF.render.bend(mat) : mat;
  }

  // Merges BufferGeometries (position and normal only) into one non-indexed geometry.
  function mergeGeometries(list) {
    const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
    let n = 0;
    for (const g of parts) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    let o = 0;
    for (const g of parts) {
      if (!g.attributes.normal) g.computeVertexNormals();
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.computeBoundingSphere();
    return out;
  }
  function placed(geo, x, y, z, rx, ry, rz, sx, sy, sz) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)),
      new THREE.Vector3(sx || 1, sy === undefined ? (sx || 1) : sy, sz === undefined ? (sx || 1) : sz));
    geo.applyMatrix4(m);
    return geo;
  }

  // ---- the PLAY instancing bridge ---------------------------------------------------------------------------------------
  // makeSet(id, max, opts, spec) has the API of PF.assets.instanced (ARCHITECTURE 10). Every call goes to
  // WORLD's set; while that set's group has no meshes (the stub, or before it is built), a local set built
  // from spec.template() (the procgen fallback or PLAY's own pieces, same node and material names) draws
  // instead. As soon as WORLD's group has children the local set is dropped: WORLD's set got every call.
  // spec: { nodes: [node names], template: () => Object3D }
  function localSet(template, max, nodeNames) {
    const group = new THREE.Group();
    group.name = 'play:local:' + template.name;
    template.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(template.matrixWorld).invert();
    const parts = [];
    template.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      let node = o, nodeName = o.name;
      while (node && node !== template) { if (nodeNames.indexOf(node.name) >= 0) { nodeName = node.name; break; } node = node.parent; }
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const im = new THREE.InstancedMesh(o.geometry, mat, max);
      im.name = 'play:' + nodeName;
      im.count = 0;
      im.visible = false;
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instColor(im, max);                                      // instanceColor exists before the first draw
      group.add(im);
      parts.push({ node: nodeName, mat: (mat && mat.name) || '', rest: new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), im });
    });
    const roots = new Float32Array(max * 16);
    const poses = {};       // node -> { m: Float32Array(max*16), on: Uint8Array(max) }
    const colors = {};      // material -> Float32Array(max*3), linear
    const hidden = {};      // node -> Uint8Array(max)
    const M = new THREE.Matrix4();
    const R = new THREE.Matrix4();
    const P = new THREE.Matrix4();
    const C = new THREE.Color();
    let count = 0;
    return {
      group, max,
      get count() { return count; },
      set count(n) { count = Math.max(0, Math.min(max, n | 0)); },
      setAt(i, m) { if (i >= 0 && i < max) m.toArray(roots, i * 16); },
      setNodeAt(i, node, m) {
        if (i < 0 || i >= max) return;
        const p = poses[node] || (poses[node] = { m: new Float32Array(max * 16), on: new Uint8Array(max) });
        if (m) { m.toArray(p.m, i * 16); p.on[i] = 1; } else p.on[i] = 0;
      },
      setColorAt(i, mat, hex) {
        if (i < 0 || i >= max) return;
        const c = colors[mat] || (colors[mat] = new Float32Array(max * 3).fill(1));
        PF.colorInto(hex, C);
        c[i * 3] = C.r; c[i * 3 + 1] = C.g; c[i * 3 + 2] = C.b;
      },
      setVisibleAt(i, node, on) {
        if (i < 0 || i >= max) return;
        (hidden[node] || (hidden[node] = new Uint8Array(max)))[i] = on ? 0 : 1;
      },
      commit() {
        for (const part of parts) {
          const im = part.im;
          im.count = count;
          im.visible = count > 0;
          if (!count) continue;
          const arr = im.instanceMatrix.array;
          const pose = poses[part.node];
          const hid = hidden[part.node];
          const col = colors[part.mat];
          const carr = im.instanceColor.array;
          for (let i = 0; i < count; i++) {
            if (hid && hid[i]) { arr.fill(0, i * 16, i * 16 + 16); continue; }
            R.fromArray(roots, i * 16);
            M.multiplyMatrices(R, part.rest);
            if (pose && pose.on[i]) { P.fromArray(pose.m, i * 16); M.multiply(P); }
            M.toArray(arr, i * 16);
            if (col) { carr[i * 3] = col[i * 3]; carr[i * 3 + 1] = col[i * 3 + 1]; carr[i * 3 + 2] = col[i * 3 + 2]; }
          }
          im.instanceMatrix.needsUpdate = true;
          if (col) im.instanceColor.needsUpdate = true;
        }
      },
      dispose() {
        for (const part of parts) part.im.dispose();
        if (group.parent) group.parent.remove(group);
      },
    };
  }

  function makeSet(id, max, opts, spec) {
    const group = new THREE.Group();
    group.name = 'play:' + id + (opts && opts.variant ? ':' + opts.variant : '');
    const real = PF.assets.instanced(id, max, opts || {});
    if (real && real.group) group.add(real.group);
    const realHasMeshes = () => !!(real && real.group && real.group.children.length);
    let local = null;
    if (!realHasMeshes() && spec && typeof spec.template === 'function') {
      local = localSet(spec.template(), max, spec.nodes || []);
      group.add(local.group);
    }
    let count = 0;
    const api = {
      group, max,
      get count() { return count; },
      set count(n) {
        count = Math.max(0, Math.min(max, n | 0));
        if (real) real.count = count;
        if (local) local.count = count;
      },
      get local() { return !!local; },
      setAt(i, m) { if (real) real.setAt(i, m); if (local) local.setAt(i, m); },
      setNodeAt(i, node, m) { if (real) real.setNodeAt(i, node, m); if (local) local.setNodeAt(i, node, m); },
      setColorAt(i, mat, hex) { if (real) real.setColorAt(i, mat, hex); if (local) local.setColorAt(i, mat, hex); },
      setVisibleAt(i, node, on) { if (real) real.setVisibleAt(i, node, on); if (local) local.setVisibleAt(i, node, on); },
      commit() {
        if (local && realHasMeshes()) { local.dispose(); local = null; }
        if (real) real.commit();
        if (local) local.commit();
      },
      dispose() {
        if (real) real.dispose();
        if (local) local.dispose();
        if (group.parent) group.parent.remove(group);
      },
    };
    return api;
  }

  // ---- floating score text (shared by rings, pickups and bugs) -----------------------------------------------------------
  // A label rides with the glider (PF.fx.label's follow) a few metres ahead of it, rises at `rise` m/s and shrinks
  // away after `life` seconds (fx.js); at a world position when given one (pos). One list, checked in rings.frame().
  const popups = [];
  let popV = null;
  function score(text, hex, opts) {
    const o = opts || {};
    const glider = PF.player && PF.player.model && PF.player.model.isObject3D ? PF.player.model : null;
    if (!popV) popV = new THREE.Vector3();
    const local = !o.pos && glider;
    const bx = local ? (o.x || 0) : 0, by = local ? (o.y === undefined ? 2.0 : o.y) : 0, bz = local ? (o.z === undefined ? -5 : o.z) : 0;
    if (local) popV.set(bx, by, bz); else if (o.pos) popV.copy(o.pos); else return null;
    const life = o.life || 0.9;
    const h = PF.fx.label(text, { pos: popV, follow: local ? glider : undefined, size: o.size || 0.9, color: hexStr(hexNum(hex, 0xfbf7ee)),
      style: o.style || 'glow', life, rise: o.rise === undefined ? 1.6 : o.rise });
    if (!h) return null;
    while (popups.length >= 16) popups.shift().handle.remove();
    popups.push({ handle: h, until: PF.time.t + life + 0.6 });   // fx.js shrinks it away at `life`; this is a safety net
    return h;
  }
  function updatePopups() {
    const t = PF.time.t;
    for (let k = popups.length - 1; k >= 0; k--) {
      const q = popups[k];
      if (t >= q.until || PF.phase === 'title' || q.handle.alive === false) { q.handle.remove(); popups.splice(k, 1); }
    }
  }

  // ---- ring_gate pieces (ASSETS 5): used when no procgen fallback is registered yet --------------------------------------
  function ringTemplate(glass) {
    const g = new THREE.Group();
    g.name = 'ring_gate';
    const solid = (name, hex) => bendMat(new THREE.MeshStandardMaterial({ color: hex, metalness: 0.2, roughness: 0.35, envMapIntensity: 0.8 }), name);
    const glassMat = glass ? PF.assets.material('glass') : null;
    const rimMat = glassMat || solid('rim', 0xffffff);
    const notchMat = glassMat || solid('notch', 0xffffff);
    const lockMat = bendMat(new THREE.MeshStandardMaterial({ color: PF.color('#f5f3ee'), metalness: 0.1, roughness: 0.5 }), 'lock');
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.07, 10, 64), rimMat);
    rim.name = 'rim';
    g.add(rim);
    if (!glass) {
      const glowMat = bendMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 'glow');
      const glow = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.03, 6, 64), glowMat);
      glow.name = 'glow';
      g.add(glow);
    }
    const teeth = [];
    for (let k = 0; k < 8; k++) {
      const a = k * TAU2 / 8 + TAU2 / 16;
      teeth.push(placed(new THREE.BoxGeometry(0.11, 0.13, 0.12), Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0, 0, 0, a));
    }
    const notch = new THREE.Mesh(mergeGeometries(teeth), notchMat);
    notch.name = 'notch';
    g.add(notch);
    const lock = new THREE.Mesh(mergeGeometries([
      placed(new THREE.BoxGeometry(0.2, 0.15, 0.07), 0, 0, 0),
      placed(new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI), 0, 0.075, 0),
      placed(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 6), -0.06, 0.06, 0),
      placed(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 6), 0.06, 0.06, 0),
    ]), lockMat);
    lock.name = 'lock';
    lock.position.set(0, 0.74, 0);
    g.add(lock);
    return g;
  }
  function fallbackTemplate(id, build) {
    return () => {
      const fb = PF.get('procgen', id);
      if (typeof fb === 'function') {
        const o = fb();
        let meshes = 0;
        if (o && o.isObject3D) o.traverse((c) => { if (c.isMesh) meshes++; });
        if (meshes) return o;
      }
      return build();
    };
  }
  function dashGeometry() {
    try {
      const o = PF.procgen && typeof PF.procgen.ringDash === 'function' ? PF.procgen.ringDash() : null;
      let geo = null;
      if (o && o.isObject3D) o.traverse((c) => { if (!geo && c.isMesh && c.geometry) geo = c.geometry; });
      if (geo) return geo;
    } catch (e) { /* the stub or a half-built fallback: build our own */ }
    const arcs = [];
    for (let k = 0; k < 12; k++) {
      const arc = new THREE.TorusGeometry(0.96, 0.035, 4, 6, TAU2 / 12 * 0.55);
      arc.rotateZ(k * TAU2 / 12);
      arcs.push(arc);
    }
    return mergeGeometries(arcs);
  }

  // a soft additive band on the rim (dark inner edge, bright at r 0.95, dark outer edge): the ring's halo, so a
  // ring reads in every era's light; brighter while you line up with it (the pull), flashing as it threads
  function haloGeometry() {
    const seg = 64, radii = [0.72, 0.95, 1.24], lum = [0, 1, 0];
    const P = [], Cc = [];
    for (let k = 0; k < seg; k++) {
      const a0 = k * TAU2 / seg, a1 = (k + 1) * TAU2 / seg;
      for (let j = 0; j < 2; j++) {
        const r0 = radii[j], r1 = radii[j + 1], c0 = lum[j], c1 = lum[j + 1];
        const q = [[Math.cos(a0) * r0, Math.sin(a0) * r0, c0], [Math.cos(a1) * r0, Math.sin(a1) * r0, c0],
          [Math.cos(a1) * r1, Math.sin(a1) * r1, c1], [Math.cos(a0) * r1, Math.sin(a0) * r1, c1]];
        for (const v of [q[0], q[1], q[2], q[0], q[2], q[3]]) { P.push(v[0], v[1], 0); Cc.push(v[2], v[2], v[2]); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Cc), 3));
    g.computeBoundingSphere();
    return g;
  }

  // ---- state ----------------------------------------------------------------------------------------------------------------
  const live = [];                // ring handles in spawn order
  const slotRings = new Map();    // slot index -> spawned count (ring index in the slot)
  const missedSlots = new Set();
  let nextId = 1;
  let solidSet = null, glassSet = null, dash = null, halo = null, band = null, root = null;
  let prevS = 0, prevX = 0, prevY = 0, havePrev = false;
  const ahead = { x: 0, y: 0, r: 0, s: 0, kind: 'plain', id: 0 };
  const fxList = [];              // { t, handle } short-lived halos and labels to remove
  let M = null, V = null, DASH_WHITE = null;   // THREE scratch, made in init (nothing touches THREE at load)
  const pathOut = { x: 0, y: 0 };
  const mopts = { facing: 'back', scale: 1, roll: 0 };
  let byName = new Map();

  const KIND_RIM = {
    plain: 0xfbf7ee, copper: 0xc98d62, glass: 0xdfeef0, checkpoint: 0xffe4b0, bonus: 0xffd24a,
  };
  const KIND_GLOW = {
    plain: 0xfff3d6, copper: 0xffc59a, glass: 0xdff6ff, checkpoint: 0xfff0c0, bonus: 0xfff0a8,
  };
  const LOCK_GLOW = 0x8a4a46;
  const SHUT_GLOW = 0xff5a4e;
  const GOLD = 0xffd24a;

  function repoEntry(x) {
    if (!x) return null;
    if (typeof x === 'string') return byName.get(x) || null;
    if (typeof x === 'object' && x.name) return byName.get(x.name) || x;
    return null;
  }
  function slotOf(i) { const L = PF.layout; return L && L.slots && i >= 0 ? L.slots[i] || null : null; }
  function tauOf(h) {
    const sl = h.slotObj;
    return sl && sl.v > 0 ? (PF.player.s - sl.s0) / sl.v : PF.time.t;
  }
  function langColor(repo) {
    if (!repo) return KIND_RIM.plain;
    const L = PF.data && PF.data.languages && PF.data.languages[repo.language];
    return hexNum(L ? L.lifted : repo.languageColor, KIND_RIM.plain);
  }
  function pullK() {              // PILOT's live factor (1.3 mouse and keys, 1.5 touch, 1.7 Assist)
    const k = PF.player ? Number(PF.player.pullK) : 0;
    if (k > 0) return k;
    if (PF.settings && PF.settings.assist) return cfg.pull.assist;
    return PF.input && PF.input.touch ? cfg.pull.touch : cfg.pull.mouse;
  }
  function committed(name) { return !!(name && PF.run.state.committed && PF.run.state.committed.has(name)); }

  // ---- spawning and clearing ---------------------------------------------------------------------------------------------
  // o: { slot, repo, s, x, y, r, kind, gun?, drift?: {amp, hz}, shrinkShut?: {s | ds, alignR}, path?: fn(tau, out),
  //      stunPass?, label?, commits, onThread?(handle) }
  function spawn(o) {
    const spec = o || {};
    const repo = repoEntry(spec.repo);
    const slot = Number.isFinite(spec.slot) ? spec.slot : (repo ? repo.index : -1);
    const slotObj = slotOf(slot);
    const kind = KIND_RIM[spec.kind] !== undefined || spec.kind === 'language' ? spec.kind : 'plain';
    const r0 = Number(spec.r) > 0 ? Number(spec.r) : (repo && repo.rings ? repo.rings.radius : 1.6);
    const index = slotRings.get(slot) || 0;
    slotRings.set(slot, index + 1);
    const h = {
      id: nextId++, slot, slotObj, repo, repoName: repo ? repo.name : (typeof spec.repo === 'string' ? spec.repo : null), index,
      s: Number(spec.s) || 0, x: Number(spec.x) || 0, y: Number.isFinite(spec.y) ? spec.y : cfg.start.y, r: r0,
      x0: Number(spec.x) || 0, y0: Number.isFinite(spec.y) ? spec.y : cfg.start.y, r0,
      kind, gun: spec.gun && spec.gun.family ? { family: spec.gun.family, level: spec.gun.level | 0 || 1 } : null,
      commits: spec.commits !== undefined ? !!spec.commits : !(kind === 'checkpoint' || kind === 'bonus'),
      drift: spec.drift && Number(spec.drift.amp) ? { amp: Number(spec.drift.amp), hz: Number(spec.drift.hz) || 0.5 } : null,
      path: typeof spec.path === 'function' ? spec.path : null,
      shrink: null, shut: false, shutT: 0,
      stunPass: !!spec.stunPass, label: typeof spec.label === 'string' && spec.label ? spec.label : null,
      dashed: kind === 'glass' || !!spec.dashed, gearHz: spec.gear && Number(spec.gear.hz) ? Number(spec.gear.hz) : 0,
      onThread: typeof spec.onThread === 'function' ? spec.onThread : null,
      threaded: false, passed: false, alive: true, locked: false, popT: 0, lockT: -9, missT: -9, pull: 0, spin: 0,
      phase: (index * 1.7 + (slot >= 0 ? slot * 0.61 : 0)) % TAU2,
      rimHex: 0, glowHex: 0, labelHandle: null,
    };
    if (spec.shrinkShut) {
      const ss = spec.shrinkShut;
      let at = Number(ss.s);
      if (!Number.isFinite(at) && Number.isFinite(ss.ds) && slotObj) at = slotObj.s0 + ss.ds * slotObj.v;
      if (!Number.isFinite(at)) at = h.s - (slotObj ? slotObj.v : 45);   // default: 1 s before the ring
      h.shrink = { s: at, alignR: Number(ss.alignR) > 0 ? Number(ss.alignR) : r0, decided: false };
    }
    h.rimHex = kind === 'language' ? langColor(repo) : KIND_RIM[kind];
    h.glowHex = kind === 'language' ? mixHex(h.rimHex, 0xffffff, 0.35) : KIND_GLOW[kind];
    place(h);
    if (PF.player && h.s < PF.player.s - 1e-6) h.passed = true;   // spawned behind the player (a jump): never crossed
    live.push(h);
    return h;
  }

  function kill(h) {
    h.alive = false;
    if (h.labelHandle) { h.labelHandle.remove(); h.labelHandle = null; }
  }
  function clearSlot(i) {
    for (let k = live.length - 1; k >= 0; k--) if (live[k].slot === i) { kill(live[k]); live.splice(k, 1); }
    slotRings.delete(i);
    missedSlots.delete(i);
  }
  function clearAll() {
    for (const h of live) kill(h);
    live.length = 0;
    slotRings.clear();
    missedSlots.clear();
    for (const f of fxList) f.handle.remove();
    fxList.length = 0;
  }

  // ---- motion: drift, path and shrinkShut ----------------------------------------------------------------------------------
  function place(h) {
    if (h.path) {
      pathOut.x = h.x0; pathOut.y = h.y0;
      const res = h.path(tauOf(h), pathOut);
      const src = res && typeof res === 'object' ? res : pathOut;
      if (Number.isFinite(src.x)) h.x = src.x;
      if (Number.isFinite(src.y)) h.y = src.y;
    } else if (h.drift) {
      h.x = h.x0 + h.drift.amp * Math.sin(TAU2 * h.drift.hz * tauOf(h) + h.phase);
    }
    h.x = PF.util.clamp(h.x, cfg.corridor.xMin + 0.2, cfg.corridor.xMax - 0.2);
    h.y = PF.util.clamp(h.y, cfg.corridor.yMin + 0.2, cfg.corridor.yMax - 0.2);
  }
  function updateShrink(h, ps) {
    const sh = h.shrink;
    if (!sh || h.threaded) return;
    if (!sh.decided && ps >= sh.s) {
      sh.decided = true;
      const p = PF.player;
      if (Math.hypot(p.x - h.x, p.y - h.y) > sh.alignR) { h.shut = true; h.shutT = PF.time.t; }
    }
    if (h.shut) h.r = h.r0 * (1 - 0.8 * Math.min(1, (PF.time.t - h.shutT) / SHUT_SEC));
  }

  // ---- threading, misses and the feel of it --------------------------------------------------------------------------------
  function later(handle, sec) { if (handle) fxList.push({ t: PF.time.t + sec, handle }); }

  function effects(h, pts, first) {
    PF.path.toWorld(h.s, h.x, h.y, V);
    const pos = V.clone();
    const glow = hexStr(h.glowHex);
    PF.fx.burst(pos, 'spark', first ? 36 : 18, hexStr(h.kind === 'glass' ? KIND_GLOW.glass : h.rimHex));
    if (first) PF.fx.burst(pos, 'confetti', 14, glow);
    later(PF.fx.halo(true, pos, h.r * (first ? 1.3 : 1.0), glow), 0.16);   // gone before the camera reaches the ring
    if (pts > 0) score('+' + PF.util.fmtInt(pts), first ? GOLD : 0xfbf7ee, { size: first ? 1.05 : 0.8, y: 2.4, z: -6, life: 0.95, rise: 1.4 });
    if (h.kind === 'language' && h.gun) {
      const name = h.gun.family.charAt(0).toUpperCase() + h.gun.family.slice(1);
      const g = PF.data.guns && PF.data.guns[h.gun.family];
      const lv = PF.guns && PF.guns.gun && PF.guns.gun.family === h.gun.family ? PF.guns.gun.level : h.gun.level;
      score(name + ' ' + lv, hexNum(g && g.color, 0xfbf7ee), { size: 0.75, y: 1.3, z: -6, life: 1.2, rise: 0.6 });
    }
    if (first && PF.camera && typeof PF.camera.kick === 'function') PF.camera.kick(1.6, 0.22);
  }

  function thread(h) {
    h.threaded = true;
    h.popT = PF.time.t;
    const st = PF.run.state;
    const name = h.repoName;
    const first = h.commits && !!name && !committed(name);
    const before = st.score;
    PF.bus.emit('ring:thread', { slot: h.slot, repo: name, ring: h.index, kind: h.kind, first,
      gun: h.kind === 'language' && h.gun ? { family: h.gun.family, level: h.gun.level } : null });
    if (first && h.repo) PF.run.commit(h.repo);    // idempotent: run.js commits on the event already
    if (h.kind === 'language' && h.gun) PF.guns.set(h.gun.family, h.gun.level);
    if (first && h.repo && h.repo.proof) PF.bugs.sweep(name);
    if (h.onThread) h.onThread(h);
    effects(h, st.score - before, first);
  }

  function afterPass(h) {
    if (!h.commits || !h.repoName || committed(h.repoName) || missedSlots.has(h.slot)) return;
    for (const o of live) {
      if (o !== h && o.alive && o.commits && o.repoName === h.repoName && !o.passed && !o.threaded) return;
    }
    missedSlots.add(h.slot);
    h.missT = PF.time.t;
    PF.bus.emit('ring:miss', { slot: h.slot, repo: h.repoName });
    PF.run.miss(h.repo || h.repoName);
    score('axiom: ' + h.repoName, 0xd9d4cc, { size: 0.7, y: 1.4, z: -7, life: 1.2, rise: 0.5, style: 'tag' });
  }

  function step() {
    const p = PF.player;
    const s = p.s, x = p.x, y = p.y;
    if (Number.isFinite(p.prevS)) { prevS = p.prevS; prevX = p.prevX; prevY = p.prevY; havePrev = true; }   // PILOT's sweep start
    if (!havePrev || Math.abs(s - prevS) > TELEPORT) { prevS = s; prevX = x; prevY = y; havePrev = true; }
    const active = PF.run.state.active;
    const stunned = PF.time.t < (p.stunnedUntil || 0);
    for (let k = 0; k < live.length; k++) {
      const h = live[k];
      if (!h.alive) continue;
      if (h.threaded || h.passed) continue;
      place(h);
      updateShrink(h, s);
      const t = PF.collide.crossing(prevS, s, h.s);
      if (t < 0) { if (h.s < prevS) h.passed = true; continue; }
      h.passed = true;
      if (!active) continue;
      const cx = prevX + (x - prevX) * t, cy = prevY + (y - prevY) * t;
      const inside = !h.shut && Math.hypot(cx - h.x, cy - h.y) <= h.r + THREAD_PAD;
      if (inside && stunned && !h.stunPass) {        // padlocked: it does not commit
        h.locked = true;
        h.lockT = PF.time.t;
        score('locked', 0xff8a7a, { size: 0.75, y: 1.6, z: -6, life: 0.8, rise: 0.8 });
      } else if (inside) thread(h);
      if (!h.threaded) afterPass(h);
    }
    prevS = s; prevX = x; prevY = y;
  }

  // ---- queries for the player and the autopilot ---------------------------------------------------------------------------
  function candidate(h) { return h.alive && h.commits && !h.threaded && !h.passed && !h.shut; }
  function nextAhead(s) {
    let best = null;
    for (let k = 0; k < live.length; k++) {
      const h = live[k];
      const d = h.s - s;
      if (d > 0 && d <= cfg.pull.range && candidate(h) && (!best || h.s < best.s)) best = h;
    }
    if (!best) return null;
    ahead.x = best.x; ahead.y = best.y; ahead.r = best.r; ahead.s = best.s; ahead.kind = best.kind; ahead.id = best.id;
    return ahead;
  }
  // GAME_DESIGN 4.2: T' = lerp(T, C, 0.7 (1 - d / pullR)) for the next ring, pullR = k R (k 1.3, 1.5 or 1.7)
  function pullTarget(tx, ty, k, out) {
    const o = out || {};
    o.x = tx; o.y = ty; o.w = 0;
    const a = nextAhead(PF.player.s);
    if (!a) return 0;
    const pullR = (Number(k) > 0 ? Number(k) : cfg.pull.mouse) * a.r;
    const d = Math.hypot(tx - a.x, ty - a.y);
    if (d > pullR) return 0;
    o.w = cfg.pull.weight * (1 - d / pullR);
    o.x = tx + (a.x - tx) * o.w;
    o.y = ty + (a.y - ty) * o.w;
    return o.w;
  }
  function forEachAhead(s, range, fn) {
    for (let k = 0; k < live.length; k++) {
      const h = live[k];
      const d = h.s - s;
      if (d > 0 && d <= range && candidate(h)) fn(h);
    }
  }

  // ---- drawing --------------------------------------------------------------------------------------------------------------
  function init() {
    M = new THREE.Matrix4(); V = new THREE.Vector3(); DASH_WHITE = new THREE.Color();
    byName = new Map(PF.data.repos.map((r) => [r.name, r]));
    root = new THREE.Group();
    root.name = 'play:rings';
    PF.render.roots.world.add(root);
    const nodes = ['rim', 'glow', 'notch', 'lock'];
    solidSet = makeSet('ring_gate', MAX_SOLID, { variant: 'solid' }, { nodes, template: fallbackTemplate('ring_gate', () => ringTemplate(false)) });
    glassSet = makeSet('ring_gate', MAX_GLASS, { variant: 'glass' }, { nodes, template: () => ringTemplate(true) });
    root.add(solidSet.group, glassSet.group);
    const dashMat = bendMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 'dash');
    dash = new THREE.InstancedMesh(dashGeometry(), dashMat, MAX_GLASS);
    dash.name = 'play:ringDash';
    dash.count = 0;
    dash.visible = false;
    dash.frustumCulled = false;
    dash.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instColor(dash, MAX_GLASS);
    root.add(dash);
    const haloMat = bendMat(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), 'halo');
    halo = new THREE.InstancedMesh(haloGeometry(), haloMat, MAX_SOLID + MAX_GLASS);
    halo.name = 'play:ringHalo';
    halo.count = 0;
    halo.visible = false;
    halo.frustumCulled = false;
    halo.renderOrder = 2;
    halo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instColor(halo, MAX_SOLID + MAX_GLASS);
    root.add(halo);
    // an unlit band just inside the rim in the ring's colour: reads in the Loom night as well as at noon
    const bandMat = bendMat(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }), 'band');
    band = new THREE.InstancedMesh(new THREE.RingGeometry(0.78, 0.86, 64, 1), bandMat, MAX_SOLID);
    band.name = 'play:ringBand';
    band.count = 0;
    band.visible = false;
    band.frustumCulled = false;
    band.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    instColor(band, MAX_SOLID);
    root.add(band);
    PF.bus.on('phase:change', (p) => { if (p.to === 'title') clearAll(); });
  }

  // what each instance slot was last given, so unchanged colours and visibility are not re-sent every frame
  const cache = {
    solid: { rim: new Int32Array(MAX_SOLID).fill(-1), notch: new Int32Array(MAX_SOLID).fill(-1), glow: new Int32Array(MAX_SOLID).fill(-1),
      notchOn: new Int8Array(MAX_SOLID).fill(-1), lockOn: new Int8Array(MAX_SOLID).fill(-1) },
    glass: { lockOn: new Int8Array(MAX_GLASS).fill(-1) },
  };
  function setColor(set, c, i, mat, hex) { const a = c[mat]; if (a[i] !== hex) { a[i] = hex; set.setColorAt(i, mat, hex); } }
  function setVis(set, c, i, node, on) { const a = c[node + 'On'], v = on ? 1 : 0; if (a[i] !== v) { a[i] = v; set.setVisibleAt(i, node, on); } }

  function frame(dt) {
    if (!solidSet) return;
    const t = PF.time.t;
    const ps = PF.player.s;
    const stunned = t < (PF.player.stunnedUntil || 0);
    for (let k = fxList.length - 1; k >= 0; k--) {
      if (t >= fxList[k].t || PF.phase === 'title') { fxList[k].handle.remove(); fxList.splice(k, 1); }
    }
    updatePopups();
    const target = PF.phase === 'play' || PF.phase === 'dive' ? nextAhead(ps) : null;
    const kPull = pullK();
    const halos = PF.render.quality !== 'low';          // the additive halo band is a High and Medium extra (one draw call)
    let ns = 0, ng = 0, nh = 0;
    for (let k = 0; k < live.length; k++) {
      const h = live[k];
      if (!h.alive) continue;
      const dsA = h.s - ps;
      if (dsA > DRAW_AHEAD || dsA < -DRAW_BEHIND) { if (h.labelHandle && dsA < -DRAW_BEHIND) { h.labelHandle.remove(); h.labelHandle = null; } continue; }
      const popK = h.threaded ? (t - h.popT) / POP_SEC : 0;
      if (popK >= 1) continue;
      // the pull cue: the target ring brightens as you line up
      let pull = 0;
      if (target && target.id === h.id) {
        const d = Math.hypot(PF.player.x - h.x, PF.player.y - h.y);
        pull = Math.max(0, 1 - d / (kPull * h.r));
      }
      h.pull += (pull - h.pull) * 0.25;
      const breathe = 0.5 + 0.5 * Math.sin(t * 3.2 + h.phase);
      let scale = h.r, roll = 0;
      let glow = scaleHex(h.glowHex, 0.55 + 0.2 * breathe + 0.45 * h.pull);
      if (h.threaded) {                       // flare out, spin, fold away
        const e = 1 - Math.pow(1 - popK, 3);
        scale = h.r * (popK < 0.3 ? 1 + 0.14 * popK / 0.3 : 1.14 * (1 - (popK - 0.3) / 0.7));
        roll = 2.0 * e;
        glow = mixHex(0xffffff, h.glowHex, e);
      } else if (h.shut) {
        glow = scaleHex(SHUT_GLOW, 0.7);
      } else if (h.locked || (stunned && !h.stunPass && !h.passed)) {
        glow = LOCK_GLOW;
        if (t - h.lockT < 0.3) roll = 0.12 * Math.sin((t - h.lockT) * 60);
      } else if (h.passed) {
        glow = scaleHex(h.glowHex, h.missT > -9 && t - h.missT < 0.6 ? 0.2 + 0.8 * (1 - (t - h.missT) / 0.6) : 0.28);
      } else {
        scale *= 1 + 0.035 * h.pull;
      }
      const lockOn = !h.threaded && !h.shut && !h.stunPass && (stunned && !h.passed || (h.locked && t - h.lockT < 0.8));
      if (!lockOn && (h.kind === 'language' || h.gearHz)) h.spin += (dt || 0) * (h.gearHz ? TAU2 * h.gearHz / 8 : 0.35);   // notches turn
      mopts.scale = Math.max(0.001, scale);
      mopts.roll = roll + h.spin;
      PF.path.matrixAt(h.s, h.x, h.y, M, mopts);
      if (halos && nh < MAX_SOLID + MAX_GLASS) {
        const lum = h.threaded ? 1.0 - 0.6 * popK : h.shut ? 0.25 : h.passed ? 0.12 : 0.34 + 0.12 * breathe + 0.5 * h.pull;
        halo.setMatrixAt(nh, M);
        halo.setColorAt(nh, PF.colorInto(scaleHex(h.threaded ? mixHex(0xffffff, h.glowHex, popK) : glow === LOCK_GLOW ? LOCK_GLOW : h.glowHex, lum), DASH_WHITE));
        nh++;
      }
      if (h.dashed) {
        if (ng >= MAX_GLASS) continue;
        const i = ng++;
        glassSet.setAt(i, M);
        setVis(glassSet, cache.glass, i, 'lock', lockOn);
        dash.setMatrixAt(i, M);
        dash.setColorAt(i, PF.colorInto(glow, DASH_WHITE));
      } else {
        if (ns >= MAX_SOLID) continue;
        const i = ns++;
        const c = cache.solid;
        solidSet.setAt(i, M);
        setColor(solidSet, c, i, 'rim', h.rimHex);
        setColor(solidSet, c, i, 'notch', h.rimHex);
        setColor(solidSet, c, i, 'glow', glow);
        setVis(solidSet, c, i, 'notch', h.kind === 'language' || h.gearHz > 0);
        setVis(solidSet, c, i, 'lock', lockOn);
        const bandHex = lockOn ? LOCK_GLOW : h.shut ? SHUT_GLOW : h.threaded ? mixHex(0xffffff, h.rimHex, popK)
          : mixHex(h.rimHex, 0xffffff, 0.18 + 0.5 * h.pull);
        band.setMatrixAt(i, M);
        band.setColorAt(i, PF.colorInto(h.passed && !h.threaded ? scaleHex(bandHex, 0.45) : bandHex, DASH_WHITE));
      }
      // a set-piece label over the ring, while it is near
      if (h.label && !h.labelHandle && dsA < LABEL_AHEAD && dsA > 0 && !h.threaded) {
        PF.path.toWorld(h.s, h.x, h.y + h.r + 1.2, V);
        h.labelHandle = PF.fx.label(h.label, { pos: V, size: 0.9, style: 'tag' });
      }
    }
    solidSet.count = ns;
    glassSet.count = ng;
    solidSet.commit();
    glassSet.commit();
    dash.count = ng;
    dash.visible = ng > 0;
    if (ng) { dash.instanceMatrix.needsUpdate = true; dash.instanceColor.needsUpdate = true; }
    band.count = ns;
    band.visible = ns > 0;
    if (ns) { band.instanceMatrix.needsUpdate = true; band.instanceColor.needsUpdate = true; }
    halo.count = nh;
    halo.visible = nh > 0;
    if (nh) { halo.instanceMatrix.needsUpdate = true; halo.instanceColor.needsUpdate = true; }
  }

  PF.rings = {
    // -> handle { id, s, x, y, r, threaded, alive } (plus slot, repoName, kind, gun, commits, passed, shut, locked)
    spawn,
    nextAhead,            // the pull target {x, y, r, s} of the nearest live committing ring 0 < ds <= 30 m, or null
    clearSlot,
    pullTarget,           // (tx, ty, k, out) -> w; GAME_DESIGN 4.2's pull applied to a steering target
    forEachAhead,         // (s, range, fn(handle)) live committing rings ahead
    live() { return live; },
    kit: { makeSet, mergeGeometries, placed, bendMat, instColor, hexNum, hexStr, scaleHex, mixHex, fallbackTemplate, score },
  };

  PF.register('module', 'rings', {
    order: 40,
    init,
    runStart() { clearAll(); havePrev = false; nextId = 1; },
    step,
    frame,
    reset() { clearAll(); havePrev = false; },
    dispose() { clearAll(); if (solidSet) { solidSet.dispose(); glassSet.dispose(); } },
  });
}());
