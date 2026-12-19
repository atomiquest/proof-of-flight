/* Proof of Flight · js/procgen.js · owner WORLD · procedural fallback for every model id + procedural-only meshes · public API: PF.procgen */
(function () {
  'use strict';
  // Every manifest id registers a fallback: PF.register('procgen', id, () => Object3D) with the model's node names
  // (sockets and animated parts with their pivots), origin, axes (front -Z), size in metres, material names and
  // colours (ASSETS.md). Fallbacks build MeshLambertMaterial for the ids ASSETS 11 shades lambert and
  // MeshStandardMaterial otherwise; PF.assets adds the curved-world bend when it adopts them as templates.
  // Tintable materials are white with the two-stop vertex gradient (#b8b8b8 at the bottom to #ffffff at the top).
  //
  // Procedural-only builders (PF.procgen.star() ...) return ready meshes whose materials are shared and already
  // bent; use .geometry and .material for InstancedMeshes.

  const PI = Math.PI;
  const LAMBERT = new Set(['bug', 'family_haskell', 'family_scala', 'family_erlang', 'family_cfam', 'family_python',
    'family_web', 'family_go', 'family_rust', 'family_cuda', 'family_tex', 'family_lean', 'crest_lattice', 'crest_crystal',
    'crest_chip', 'crest_paper', 'crest_crate', 'crest_rack', 'crest_lambda', 'crest_web', 'crest_neuron', 'badge_plaque',
    'loom_spool', 'vote_tower', 'islet', 'dress_reef', 'dress_canyon', 'dress_loom', 'dress_coast']);
  const GRAD_LO = 0.479;     // #b8b8b8 in linear

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const V2 = (x, y) => new THREE.Vector2(x, y);
  // scratch objects, made on first use (nothing here touches THREE while the file loads: the no-engine path)
  let _m = null, _q = null, _e = null, _p = null, _s = null;
  function scratch() {
    if (_m) return;
    _m = new THREE.Matrix4(); _q = new THREE.Quaternion(); _e = new THREE.Euler(); _p = new THREE.Vector3(); _s = new THREE.Vector3();
  }

  // ---- geometry helpers ------------------------------------------------------------------------------------------
  // place(geo, x, y, z, rx, ry, rz, sx, sy, sz): rotate (XYZ), scale, then translate; one scale value is uniform
  function place(geo, x, y, z, rx, ry, rz, sx, sy, sz) {
    scratch();
    _e.set(rx || 0, ry || 0, rz || 0);
    _q.setFromEuler(_e);
    const u = sx === undefined ? 1 : sx;
    _s.set(u, sy === undefined ? u : sy, sz === undefined ? u : sz);
    geo.applyMatrix4(_m.compose(_p.set(x || 0, y || 0, z || 0), _q, _s));
    return geo;
  }
  const box = (w, h, d, x, y, z, rx, ry, rz) => place(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  const cyl = (rt, rb, h, seg, x, y, z, rx, ry, rz) => place(new THREE.CylinderGeometry(rt, rb, h, seg || 12), x, y, z, rx, ry, rz);
  const ico = (r, detail, x, y, z) => place(new THREE.IcosahedronGeometry(r, detail || 1), x, y, z);
  const torus = (R, r, rs, ts, x, y, z, rx, ry, rz, arc) => place(new THREE.TorusGeometry(R, r, rs || 8, ts || 32, arc || 2 * PI), x, y, z, rx, ry, rz);
  const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map((p) => V2(p[0], p[1])), seg || 8);
  function tube(points, r, seg, rad, closed) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : V(p[0], p[1], p[2]))), !!closed);
    return new THREE.TubeGeometry(curve, seg || 32, r, rad || 6, !!closed);
  }
  // a box from a to b (arrays or Vector3) with cross-section w x d
  function beam(a, b, w, d) {
    const A = a.isVector3 ? a : V(a[0], a[1], a[2]);
    const B = b.isVector3 ? b : V(b[0], b[1], b[2]);
    const dir = B.clone().sub(A);
    const g = new THREE.BoxGeometry(w, dir.length(), d === undefined ? w : d);
    scratch();
    _q.setFromUnitVectors(V(0, 1, 0), dir.normalize());
    g.applyMatrix4(_m.compose(A.clone().add(B).multiplyScalar(0.5), _q, _s.set(1, 1, 1)));
    return g;
  }
  // a flat prism from a 2D outline in the XY plane, depth along Z (centred on z0)
  function prism(outline, depth, z0, bevel) {
    const shape = new THREE.Shape(outline.map((p) => V2(p[0], p[1])));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: !!bevel, bevelThickness: bevel || 0, bevelSize: bevel || 0, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, (z0 || 0) - depth / 2);
    return g;
  }
  // one non-indexed geometry from many (flat normals unless smooth); uv dropped, missing colours become white
  function merge(list, smooth) {
    const parts = list.filter(Boolean).map((g) => {
      if (smooth && !g.attributes.normal) g.computeVertexNormals();
      const n = g.index ? g.toNonIndexed() : g;
      if (!smooth || !n.attributes.normal) n.computeVertexNormals();
      return n;
    });
    let count = 0;
    const withColor = parts.some((g) => g.attributes.color);
    for (const g of parts) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = withColor ? new Float32Array(count * 3) : null;
    let o = 0;
    for (const g of parts) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array.subarray(0, n * 3), o * 3);
      nor.set(g.attributes.normal.array.subarray(0, n * 3), o * 3);
      if (col) { if (g.attributes.color) col.set(g.attributes.color.array.subarray(0, n * 3), o * 3); else col.fill(1, o * 3, (o + n) * 3); }
      o += n;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
  // vertex colours: the two-stop gradient over y0..y1 (lo/hi are linear grey levels or sRGB hex strings)
  function grad(geo, y0, y1, lo, hi) {
    const a = typeof lo === 'string' ? PF.color(lo) : { r: lo === undefined ? GRAD_LO : lo, g: lo === undefined ? GRAD_LO : lo, b: lo === undefined ? GRAD_LO : lo };
    const b = typeof hi === 'string' ? PF.color(hi) : { r: hi === undefined ? 1 : hi, g: hi === undefined ? 1 : hi, b: hi === undefined ? 1 : hi };
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = PF.util.clamp((pos.getY(i) - y0) / ((y1 - y0) || 1), 0, 1);
      col[3 * i] = a.r + (b.r - a.r) * t; col[3 * i + 1] = a.g + (b.g - a.g) * t; col[3 * i + 2] = a.b + (b.b - a.b) * t;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }

  // ---- model kit: named materials in the id's shading, nodes, parts and sockets -----------------------------------
  function kit(id) {
    const lam = LAMBERT.has(id);
    const mats = {};
    const root = new THREE.Group();
    root.name = id;
    const K = {
      root,
      mat(name, hex, o) {
        if (mats[name]) return mats[name];
        const q = o || {};
        const p = { name, color: PF.color(hex), vertexColors: !!q.vc };
        if (q.emissive) { p.emissive = PF.color(q.emissive); p.emissiveIntensity = q.k === undefined ? 1 : q.k; }
        if (q.opacity !== undefined && q.opacity < 1) { p.transparent = true; p.opacity = q.opacity; p.depthWrite = false; }
        if (q.side) p.side = q.side;
        if (!lam) { p.roughness = q.rough === undefined ? 0.6 : q.rough; p.metalness = q.metal === undefined ? 0 : q.metal; }
        mats[name] = lam ? new THREE.MeshLambertMaterial(p) : new THREE.MeshStandardMaterial(p);
        return mats[name];
      },
      // white, vertex gradient, tinted by the game
      tint(name, o) { return K.mat(name, '#ffffff', Object.assign({ vc: true, rough: 0.65 }, o || {})); },
      glow(name, hex, k, o) { return K.mat(name, (o && o.base) || hex, Object.assign({ emissive: hex, k }, o || {})); },
      // a single-material node; pivot [x, y, z]: the node's origin (geometry authored in model space)
      mesh(name, geo, material, pivot, parent) {
        const m = new THREE.Mesh(geo, material);
        m.name = name;
        if (pivot) { geo.translate(-pivot[0], -pivot[1], -pivot[2]); m.position.set(pivot[0], pivot[1], pivot[2]); }
        (parent || root).add(m);
        return m;
      },
      // a multi-material node: a Group of meshes name_1, name_2, ... ([geo, material] pairs), as glTF delivers it
      group(name, pairs, pivot, parent) {
        const g = new THREE.Group();
        g.name = name;
        pairs.forEach((pr, k) => {
          if (pivot) pr[0].translate(-pivot[0], -pivot[1], -pivot[2]);
          const m = new THREE.Mesh(pr[0], pr[1]);
          m.name = name + '_' + (k + 1);
          g.add(m);
        });
        if (pivot) g.position.set(pivot[0], pivot[1], pivot[2]);
        (parent || root).add(g);
        return g;
      },
      socket(name, x, y, z, parent) {
        const s = new THREE.Object3D();
        s.name = name;
        s.position.set(x, y, z);
        (parent || root).add(s);
        return s;
      },
    };
    return K;
  }
  function reg(id, fn) { PF.register('procgen', id, () => { const K = kit(id); fn(K); K.root.updateMatrixWorld(true); return K.root; }); }

  // ---- M1: player and enemy ------------------------------------------------------------------------------------------
  reg('glider', (K) => {
    const paper = K.mat('paper', '#f5f3ee', { vc: true, rough: 0.55 });
    const trim = K.mat('trim', '#3a3632', { rough: 0.45, metal: 0.2 });
    const accent = K.mat('accent', '#ffffff', { rough: 0.4 });
    const glow = K.glow('glow', '#fff6d8', 0.9);
    const wingL = prism([[0, -1.15], [-1.3, 0.6], [-0.18, 0.5], [0, 0.95]], 0.035, 0);
    const wingR = prism([[0, -1.15], [0, 0.95], [0.18, 0.5], [1.3, 0.6]], 0.035, 0);
    [wingL, wingR].forEach((g) => place(g, 0, 0, 0, PI / 2, 0, 0));        // outline (x, z) -> horizontal plane
    const wings = merge([wingL, wingR]);
    wings.attributes.position.array.forEach((v, i, a) => { if (i % 3 === 1) a[i] = v + 0.21 * Math.abs(a[i - 1]); });   // dihedral
    wings.computeVertexNormals();
    grad(wings, -0.05, 0.3, '#e2ddd2', '#ffffff');
    const keel = merge([place(prism([[-1.1, 0], [0.9, 0], [0.7, -0.32]], 0.04, 0), 0, 0, 0, 0, -PI / 2, 0)]);
    grad(keel, -0.3, 0.05, '#e2ddd2', '#ffffff');
    K.group('body', [[merge([wings, keel]), paper], [merge([box(0.05, 0.05, 1.9, 0, 0.03, -0.05)]), trim]]);
    const edge = (sx) => beam([0, 0.035, -1.12], [1.28 * sx, 0.3, 0.58], 0.05, 0.03);
    K.mesh('accent', merge([edge(-1), edge(1)]), accent);
    const pg = (g) => grad(g, -0.05, 0.05, '#e2ddd2', '#ffffff');
    K.mesh('flap_l', pg(merge([box(0.5, 0.02, 0.18, -0.77, -0.018, 0.65)])), paper, [-0.77, -0.018, 0.558]);
    K.mesh('flap_r', pg(merge([box(0.5, 0.02, 0.18, 0.77, -0.018, 0.65)])), paper, [0.77, -0.018, 0.558]);
    K.mesh('tail', pg(merge([prism([[-0.3, 0], [0.3, 0], [0, 0.35]], 0.02, 0)]).rotateX(PI / 2).translate(0, -0.018, 0.56)), paper, [0, -0.018, 0.558]);
    K.mesh('glow_cursor', box(0.1, 0.22, 0.06, 0, 0.032, -1.111), glow, [0, 0.032, -1.111]);
    K.mesh('thruster', cyl(0.02, 0.05, 0.2, 8, 0, -0.152, 0.589, PI / 2, 0, 0), glow, [0, -0.152, 0.489]);
    K.socket('socket_trail_l', -1.284, 0.28, 0.614);
    K.socket('socket_trail_r', 1.284, 0.28, 0.614);
    K.socket('socket_muzzle', 0, 0.032, -1.201);
    K.socket('socket_badge', 0, 0.4, 0);
  });

  reg('glider_compact', (K) => {
    const paper = K.mat('paper', '#f5f3ee', { vc: true, rough: 0.55 });
    const chip = K.mat('chip', '#2f3437', { rough: 0.4, metal: 0.35 });
    const hull = merge([cyl(0.62, 0.66, 0.12, 6, 0, -0.06, 0, 0, PI / 6, 0)]);
    place(hull, 0, 0, 0, 0, 0, 0, 1.14, 1, 0.98);
    grad(hull, -0.12, 0.0, '#e2ddd2', '#ffffff');
    K.group('body', [[hull, paper], [merge([cyl(0.3, 0.34, 0.1, 6, 0, 0.03, 0.08, 0, PI / 6, 0)]), chip]]);
    K.mesh('glow_core', box(0.12, 0.05, 0.42, 0, 0.041, -0.091), K.glow('glow', '#4fb3bf', 0.8), [0, 0.041, -0.091]);
    K.socket('socket_trail', 0, 0.019, 0.266);
  });

  reg('bug', (K) => {
    const shell = K.tint('shell', { rough: 0.35 });
    const belly = K.mat('belly', '#9b2236', { rough: 0.6 });
    const dome = place(new THREE.SphereGeometry(0.5, 12, 6, 0, 2 * PI, 0, PI / 2), 0, -0.05, 0.02, 0, 0, 0, 1, 0.78, 1.15);
    grad(dome, -0.05, 0.35);
    const under = place(new THREE.SphereGeometry(0.44, 10, 5), 0, -0.1, 0.02, 0, 0, 0, 1, 0.55, 1.15);
    const legs = [];
    for (const sx of [-1, 1]) for (const z of [-0.25, 0.02, 0.29]) legs.push(beam([0.3 * sx, -0.2, z], [0.48 * sx, -0.42, z + 0.05], 0.06));
    legs.push(beam([-0.08, 0.15, -0.45], [-0.2, 0.37, -0.62], 0.03), beam([0.08, 0.15, -0.45], [0.2, 0.37, -0.62], 0.03));
    K.group('body', [[merge([dome]), shell], [merge([under].concat(legs)), belly]]);
    for (const sx of [-1, 1]) {
      const w = place(new THREE.SphereGeometry(0.42, 8, 4, 0, PI, 0, PI / 2), 0.2 * sx, 0.271, 0.23, 0, sx > 0 ? -PI / 2 : PI / 2, 0, 0.62, 0.42, 1.05);
      grad(w, 0.25, 0.45);
      K.mesh(sx < 0 ? 'wing_l' : 'wing_r', merge([w]), shell, [0, 0.269, 0.224]);
    }
    const eyes = K.mesh('eyes', merge([ico(0.18, 1, -0.17, 0.193, -0.428), ico(0.18, 1, 0.17, 0.193, -0.428)]), K.mat('eye', '#fbf7ee', { rough: 0.25 }), [0, 0.193, -0.428]);
    const pupils = K.mesh('pupils', merge([cyl(0.08, 0.08, 0.02, 10, -0.17, 0, 0, PI / 2, 0, 0), cyl(0.08, 0.08, 0.02, 10, 0.17, 0, 0, PI / 2, 0, 0)]),
      K.mat('pupil', '#1d1a18', { rough: 0.3 }), null, eyes);
    pupils.position.set(0, 0, -0.2);                   // a child of eyes, as in the model
    K.socket('socket_tether', 0, -0.127, 0.567);
  });

  // ---- M2: gates -------------------------------------------------------------------------------------------------
  reg('ring_gate', (K) => {
    const rim = K.tint('rim', { rough: 0.35, metal: 0.2 });
    const rimG = merge([torus(0.93, 0.07, 8, 48)], true);
    grad(rimG, -1, 1);
    K.mesh('rim', rimG, rim);
    K.mesh('glow', merge([torus(0.83, 0.022, 4, 48)], true), K.glow('glow', '#ffffff', 0.7));
    const teeth = [];
    for (let k = 0; k < 8; k++) { const a = k * PI / 4; teeth.push(box(0.14, 0.16, 0.1, 1.06 * Math.cos(a), 1.06 * Math.sin(a), 0, 0, 0, a + PI / 2)); }
    K.mesh('notch', grad(merge(teeth), -1.2, 1.2), K.tint('notch', { rough: 0.35, metal: 0.2 }));
    K.mesh('lock', merge([box(0.18, 0.13, 0.06, 0, 0.75, 0), torus(0.055, 0.016, 4, 12, 0, 0.83, 0, 0, 0, 0, PI)]), K.mat('lock', '#f5f3ee', { rough: 0.5 }), [0, 0.93, 0]);
  });

  reg('year_gate', (K) => {
    const frame = merge([box(2, 15, 1.6, -10, 7.5, 0), box(2, 15, 1.6, 10, 7.5, 0), box(22, 2.6, 1.6, 0, 13.7, 0),
      box(2.6, 0.6, 2.0, -10, 0.3, 0), box(2.6, 0.6, 2.0, 10, 0.3, 0)]);
    grad(frame, 0, 15);
    K.group('body', [[frame, K.tint('frame', { rough: 0.6 })], [merge([box(12.6, 2.4, 0.1, 0, 13.75, -0.82)]), K.mat('panel', '#2b2826', { vc: false, rough: 0.7 })]]);
    K.mesh('glow', box(17.6, 0.16, 0.3, 0, 12.4, -0.45), K.glow('glow', '#fff3cf', 0.6), [0, 12.4, -0.45]);
    K.socket('socket_display', 0, 13.75, -0.7);
  });

  reg('era_gate', (K) => {
    const frame = merge([box(5, 22, 4, -12.5, 11, 0), box(5, 22, 4, 12.5, 11, 0), box(30, 3, 4, 0, 20.5, 0),
      box(6, 1, 5, -12.5, 0.5, 0), box(6, 1, 5, 12.5, 0.5, 0)]);
    grad(frame, 0, 22);
    const beams = merge([box(24, 1.2, 1.2, 0, 14.6, -1.6), box(24, 1.2, 1.2, 0, 16.9, 1.6), box(1.2, 5.2, 1.2, -6, 16.9, -1.6), box(1.2, 5.2, 1.2, 6, 16.9, -1.6)]);
    K.group('body', [[frame, K.tint('frame', { rough: 0.6 })], [beams, K.mat('beam', '#6b4a35', { rough: 0.7 })]]);
    const glow = K.glow('glow', '#fff3cf', 0.8);
    K.mesh('glow_l', box(0.9, 11, 0.35, -10.58, 7.9, -1.325), glow, [-10.58, 7.9, -1.325]);
    K.mesh('glow_r', box(0.9, 11, 0.35, 10.58, 7.9, -1.325), glow, [10.58, 7.9, -1.325]);
    K.socket('socket_banner', 0, 17.0, -0.4);
  });

  reg('vault_door', (K) => {
    const frame = merge([box(4, 16, 3, -8, 8, 0), box(4, 16, 3, 8, 8, 0), box(12, 2, 3, 0, 15, 0), box(12, 1.2, 3, 0, 0.6, 0)]);
    grad(frame, 0, 16, 0.75, 1);
    K.group('body', [[frame, K.mat('frame', '#e9e2d2', { vc: true, rough: 0.6 })], [merge([torus(6.3, 0.35, 6, 40, 0, 8, -1.5)], true), K.mat('brass', '#c9a25a', { rough: 0.3, metal: 0.55 })]]);
    K.mesh('glow_seal', merge([torus(6.65, 0.14, 4, 48, 0, 8, -0.72)], true), K.glow('glow', '#ffd24a', 0.8), [0, 8, -0.72]);
    const swing = K.mesh('swing', merge([cyl(6, 6, 1, 32, 0, 8, 0.5, PI / 2, 0, 0)]), K.mat('steel', '#b9b2a6', { rough: 0.35, metal: 0.5 }), [-6, 8, 0.5]);
    const wheel = [torus(2, 0.25, 6, 24)];
    for (let k = 0; k < 4; k++) wheel.push(box(4, 0.3, 0.3, 0, 0, 0, 0, 0, k * PI / 4));
    K.mesh('spinner', merge(wheel), K.mat('brass', '#c9a25a'), null, swing).position.set(6, 0, -1.55);
    K.socket('socket_print', 0, 8, -4);
  });

  // ---- M3 and M4: language family landmarks (base origin, about 10 m tall) -------------------------------------
  function familyBase(K, crest, ring) { K.socket('socket_crest', crest[0], crest[1], crest[2]); K.socket('socket_ring', ring[0], ring[1], ring[2]); }

  reg('family_haskell', (K) => {
    const rock = lathe([[0, 0], [3.6, 0.2], [4.2, 1.1], [3.2, 1.7], [0, 1.8]], 7);
    const g = merge([rock, beam([-3.4, 1.4, 0], [1.7, 10.0, 0], 1.7, 1.9), beam([-0.85, 5.7, 0], [2.9, 1.4, 0], 1.5, 1.7),
      box(2.6, 0.8, 2.1, 1.7, 9.9, 0, 0, 0, -0.53)]);
    grad(g, 0, 10.2);
    K.mesh('body', g, K.tint('body'));
    familyBase(K, [1.7, 10.2, 0], [-0.18, 4.219, 0]);
  });

  reg('family_scala', (K) => {
    const parts = [cyl(1.1, 1.25, 9.2, 10, 0, 4.6, 0), cyl(1.9, 1.9, 0.35, 12, 0, 9.6, 0)];
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * 4 * PI, y = 0.5 + k * 0.37;
      parts.push(box(1.6, 0.3, 0.9, 2.15 * Math.cos(a), y, -2.15 * Math.sin(a), 0, a, 0));
    }
    const g = merge(parts);
    grad(g, 0, 9.94);
    K.group('body', [[g, K.tint('body')], [merge([cyl(3.4, 3.6, 0.5, 12, 0, 0.25, 0)]), K.mat('dark', '#2b2826', { rough: 0.8 })]]);
    familyBase(K, [0, 9.94, 0], [2.65, 8.95, 0]);
  });

  reg('family_erlang', (K) => {
    const stem = merge([tube([[0, 0, 0], [0.4, 2.5, 0], [-0.3, 5.0, 0], [0, 7.35, 0]], 0.45, 16, 6), cyl(1.8, 2.2, 0.6, 10, 0, 0.3, 0)]);
    K.mesh('body', stem, K.mat('dark', '#2b2826', { rough: 0.8 }));
    const b = merge([ico(2.6, 1, -1.9, 0.6, 0), ico(1.9, 1, 1.6, 1.4, 0.3), ico(1.4, 1, 0.3, 2.9, -0.4), ico(1.1, 1, 2.4, -0.9, -0.2), ico(0.8, 1, -0.2, -1.6, 0.9)]);
    grad(b, -2.5, 3.6);
    K.mesh('bubbles', b.translate(0, 7.35, 0), K.tint('body'), [0, 7.35, 0]);
    familyBase(K, [0, 10.3, 0], [2.7, 7.35, 0]);
  });

  reg('family_cfam', (K) => {
    const g = merge([box(4, 11.4, 2, 0, 5.7, 0), cyl(1.3, 2.0, 0.6, 4, 0, 11.7, 0, 0, PI / 4, 0), box(5.6, 0.8, 3.6, 0, 0.4, 0)]);
    grad(g, 0, 12);
    const grooves = [];
    for (let k = 0; k < 6; k++) grooves.push(box(3.4, 0.35, 2.06, 0, 2.6 + k * 1.45, 0));
    K.group('body', [[g, K.tint('body')], [merge(grooves), K.mat('dark', '#2b2826', { rough: 0.8 })]]);
    const strips = [];
    for (let k = 0; k < 6; k++) strips.push(box(3.2, 0.08, 2.1, 0, 2.6 + k * 1.45 - 0.13, 0));
    K.mesh('glow', merge(strips), K.glow('glow', '#ffffff', 0.5), [0, 6.1, 0]);
    familyBase(K, [0, 12, 0], [1.982, 6.1, 0]);
  });

  reg('family_python', (K) => {
    const base = merge([cyl(3.95, 3.95, 0.9, 16, 0, 0.45, 0)]);
    grad(base, 0, 10.05);
    K.group('body', [[base, K.tint('body')], [merge([torus(3.95, 0.12, 4, 32, 0, 0.75, 0, PI / 2, 0, 0)]), K.mat('dark', '#2b2826', { rough: 0.8 })]]);
    const pts = [];
    for (let k = 0; k <= 100; k++) { const a = k / 100 * 5 * 2 * PI; pts.push(V(3 * Math.cos(a), 0.4 + k / 100 * 8.3, -3 * Math.sin(a))); }
    const coil = tube(pts, 0.42, 200, 6);
    coil.translate(0, 0.9, 0);
    const cg = merge([coil], true);
    grad(cg, 0, 10.05);
    K.mesh('coil', cg, K.tint('body'), [0, 0.9, 0]);
    familyBase(K, [0, 10.05, 0], [4, 0.3, 0]);
  });

  reg('family_web', (K) => {
    K.mesh('body', merge([cyl(0.22, 0.3, 10.6, 8, 0, 5.3, 0), cyl(1.6, 2.0, 0.4, 8, 0, 0.2, 0)]), K.mat('dark', '#2b2826', { rough: 0.8 }));
    const panels = [];
    [[-1.0, 8.6, -1.3], [1.0, 5.9, -0.6], [-0.7, 3.2, 0.2]].forEach((p) => {
      panels.push(box(5.2, 3.2, 0.25, p[0], p[1], p[2]), box(5.2, 0.55, 0.35, p[0], p[1] + 1.4, p[2]));
      for (let d = 0; d < 3; d++) panels.push(box(0.28, 0.28, 0.12, p[0] - 2.2 + d * 0.45, p[1] + 1.4, p[2] - 0.22));
      panels.push(box(3.6, 1.4, 0.12, p[0] - 0.4, p[1] - 0.3, p[2] - 0.15));
    });
    const g = merge(panels);
    grad(g, 1.3, 10.4);
    K.mesh('panels', g, K.tint('body'), [0, 5.9, -0.6]);
    familyBase(K, [0, 10.6, 0.6], [2.05, 0.2, 0]);
  });

  reg('family_go', (K) => {
    const base = merge([box(6, 0.9, 3.2, 0, 0.45, 0), box(1.6, 1.4, 1.6, 0, 1.4, 0)]);
    grad(base, 0, 10.6);
    K.mesh('body', base, K.tint('body'));
    const ring = [torus(4.4, 0.62, 6, 40, 0, 5.6, 0)];
    for (let k = 0; k < 4; k++) { const a = PI / 4 + k * PI / 2; ring.push(box(1.1, 1.1, 1.6, 5.0 * Math.cos(a), 5.6 + 5.0 * Math.sin(a), 0, 0, 0, a)); }
    const rg = merge(ring);
    grad(rg, 0.5, 10.6);
    const ringNode = K.mesh('ring', rg, K.tint('body'), [0, 5.6, 0]);
    K.mesh('glow', merge([torus(3.72, 0.1, 4, 40, 0, 0, 0)], true), K.glow('glow', '#ffffff', 0.5), null, ringNode);   // under ring, as in the model
    familyBase(K, [0, 11.25, 0], [5.75, 5.6, 0]);
  });

  reg('family_rust', (K) => {
    const plinth = merge([box(6.4, 0.9, 3.6, 0, 0.45, 0), box(2.2, 0.8, 1.8, 0, 1.3, 0)]);
    grad(plinth, 0, 9.5);
    K.group('body', [[plinth, K.tint('body')], [merge([box(5.6, 0.3, 3.65, 0, 0.5, 0)]), K.mat('dark', '#2b2826', { rough: 0.8 })]]);
    const gear = [];
    const ringShape = new THREE.Shape();
    ringShape.absarc(0, 0, 3.75, 0, 2 * PI, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, 2.9, 0, 2 * PI, true);
    ringShape.holes.push(hole);
    gear.push(new THREE.ExtrudeGeometry(ringShape, { depth: 1.6, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, -0.8));
    for (let k = 0; k < 12; k++) { const a = k * PI / 6; gear.push(box(1.1, 1.0, 1.5, 4.15 * Math.cos(a), 4.15 * Math.sin(a), 0, 0, 0, a + PI / 2)); }
    for (let k = 0; k < 4; k++) gear.push(box(0.6, 5.8, 1.1, 0, 0, 0, 0, 0, k * PI / 4 + PI / 8));
    gear.push(cyl(0.95, 0.95, 1.8, 10, 0, 0, 0, PI / 2, 0, 0));
    const g = merge(gear);
    place(g, 0, 5.2, 0);
    grad(g, 0.5, 9.7);
    K.mesh('gear', g, K.tint('body'), [0, 5.2, 0]);
    K.mesh('glow', box(4.6, 0.12, 0.1, 0, 0.48, -1.82), K.glow('glow', '#ffffff', 0.5), [0, 0.48, 0.05]);
    familyBase(K, [0, 10, 0], [4.85, 5.2, 0]);
  });

  reg('family_cuda', (K) => {
    const parts = [box(7.9, 0.5, 7.9, 0, 0.25, 0)];
    const P = [-3, -1, 1, 3];
    for (const x of P) for (const z of P) parts.push(box(0.36, 10.6, 0.36, x, 5.6, z));
    for (const y of [3.2, 6.2, 9.2]) for (const q of P) { parts.push(box(6.4, 0.22, 0.22, 0, y, q), box(0.22, 0.22, 6.4, q, y, 0)); }
    const g = merge(parts);
    grad(g, 0, 11.1);
    K.mesh('body', g, K.tint('body'));
    const nodes = [];
    for (const y of [3.2, 6.2, 9.2]) for (const x of P) for (const z of P) if (Math.abs(x) === 3 || Math.abs(z) === 3) nodes.push(box(0.5, 0.5, 0.5, x, y, z));
    K.mesh('glow', merge(nodes), K.glow('glow', '#ffffff', 0.5), [0, 5.65, 0]);
    familyBase(K, [0, 11.6, 0], [3.6, 5.65, 0]);
  });

  reg('family_tex', (K) => {
    const stand = merge([beam([2.6, 0, 0.9], [2.6, 3.5, -0.3], 0.5), beam([-2.6, 0, 0.9], [-2.6, 3.5, -0.3], 0.5), box(7.0, 0.5, 3.0, 0, 0.25, 0.6)]);
    K.group('body', [[grad(merge([box(8, 0.3, 4.2, 0, 0.15, 0)]), 0, 10.6), K.tint('body')], [stand, K.mat('dark', '#2b2826', { rough: 0.8 })]]);
    const sheet = [box(6, 9, 0.16, -3, 4.5, 0)];
    for (let k = 0; k < 7; k++) sheet.push(box(4.6, 0.12, 0.22, -3, 2.0 + k * 0.95, 0));
    sheet.push(cyl(0.45, 0.45, 1.8, 8, -5.6, 8.6, 0.2, 0, 0, PI / 4));
    const g = merge(sheet);
    place(g, 0, 0, 0, 0.26, 0, 0);
    g.translate(3, 1, -0.85);
    grad(g, 1, 10.6);
    K.mesh('page', g, K.tint('body'), [3, 1, -0.85]);
    familyBase(K, [3.31, 10.6, 1.544], [3.91, 5.366, 0.239]);
  });

  reg('family_lean', (K) => {
    const rock = merge([lathe([[0, 0], [3.4, 0.1], [3.9, 1.0], [3.0, 2.1], [0, 2.3]], 7)]);
    const crystal = (h, r, x, z, tz, tx) => place(lathe([[0, 0], [r, 0.3], [r, h * 0.78], [0, h]], 6), x, 1.2, z, tx || 0, 0, tz || 0);
    const cr = merge([crystal(8.8, 1.25, -0.2, 0.2, 0.06, 0.08), crystal(6.2, 1.0, 1.9, -0.6, -0.28), crystal(4.4, 0.85, -2.1, -0.4, 0.33, -0.1)]);
    grad(cr, 1.2, 10);
    K.group('body', [[rock, K.mat('dark', '#2b2826', { rough: 0.8 })], [cr, K.tint('body')]]);
    K.mesh('glow', merge([lathe([[0, 0], [0.45, 0.6], [0.45, 3.4], [0, 4.2]], 6)]).translate(0, 1.6, -1.31), K.glow('glow', '#38838c', 1.0, { base: '#ffffff' }), [-0.004, 3.275, -1.308]);
    familyBase(K, [-0.176, 10.11, 1.545], [3.85, 1.7, -0.2]);
  });

  // ---- M5: crests (base origin, about 2 m) and the badge ------------------------------------------------------------
  reg('crest_lattice', (K) => {
    const struts = [box(1.5, 0.12, 1.5, 0, 0.06, 0)];
    const L = [-0.6, 0, 0.6];
    for (const a of L) for (const b of L) {
      struts.push(box(0.07, 1.2, 0.07, a, 1.02, b), box(1.2, 0.07, 0.07, 0, 1.02 + a, b), box(0.07, 0.07, 1.2, a, 1.02 + b, 0));
    }
    const g = merge(struts);
    grad(g, 0, 1.83);
    const body = K.mesh('body', g, K.tint('body'));
    const nodes = [];
    for (const a of L) for (const b of L) for (const c of L) nodes.push(ico(0.13, 0, a, b, c));
    K.mesh('glow', merge(nodes), K.glow('glow', '#f2c14e', 0.6, { base: '#a8741f' }), null, body).position.set(0, 1.02, 0);
  });

  reg('crest_crystal', (K) => {
    const g = merge([cyl(0.38, 0.32, 0.3, 8, 0, 0.15, 0), cyl(0.3, 0.38, 0.12, 8, 0, 0.36, 0)]);
    grad(g, 0, 1.82);
    const body = K.mesh('body', g, K.tint('body'));
    K.mesh('glow', merge([lathe([[0, -0.45], [0.36, -0.1], [0.3, 0.5], [0, 0.96]], 6)]), K.glow('glow', '#7cc9cc', 0.7, { base: '#4fb3bf' }), null, body).position.set(0, 0.86, 0);
  });

  reg('crest_chip', (K) => {
    const g = merge([box(1.8, 0.3, 1.0, 0, 0.24, 0), box(0.25, 0.06, 0.2, 0, 0.42, -0.42)]);
    grad(g, 0, 0.54);
    const pins = [];
    for (let k = 0; k < 8; k++) { const x = -0.77 + k * 0.22; pins.push(box(0.1, 0.36, 0.1, x, 0.16, -0.56), box(0.1, 0.36, 0.1, x, 0.16, 0.56)); }
    K.group('body', [[g, K.tint('body')], [merge(pins), K.mat('accent', '#d8c9a8', { metal: 0.5 })]]);
  });

  reg('crest_paper', (K) => {
    const g = merge([box(1.2, 1.7, 0.06, 0, 0.85, 0), cyl(0.12, 0.12, 1.2, 8, 0, 1.78, -0.08, 0, 0, PI / 2),
      box(0.9, 0.05, 0.09, 0, 0.6, -0.02), box(0.9, 0.05, 0.09, 0, 0.9, -0.02), box(0.9, 0.05, 0.09, 0, 1.2, -0.02), box(1.3, 0.1, 0.4, 0, 0.05, 0)]);
    grad(g, 0, 1.93);
    K.mesh('body', g, K.tint('body'));
  });

  reg('crest_crate', (K) => {
    const g = merge([box(1.6, 1.5, 1.5, 0, 0.83, 0)]);
    grad(g, 0, 1.66);
    K.group('body', [[g, K.tint('body')], [merge([box(1.66, 0.18, 1.56, 0, 0.45, 0), box(1.66, 0.18, 1.56, 0, 1.2, 0)]), K.mat('accent', '#6b4a35')]]);
  });

  reg('crest_rack', (K) => {
    const parts = [box(0.96, 1.7, 1.0, 0, 0.88, 0)];
    for (let k = 0; k < 4; k++) parts.push(box(0.84, 0.32, 0.06, 0, 0.32 + k * 0.4, -0.5));
    const g = merge(parts);
    grad(g, 0, 1.78);
    const body = K.mesh('body', g, K.tint('body'));
    const leds = [];
    for (let k = 0; k < 4; k++) leds.push(box(0.12, 0.08, 0.04, 0.3, -0.56 + k * 0.4, 0));
    K.mesh('glow', merge(leds), K.glow('glow', '#ffd24a', 0.8), null, body).position.set(0, 0.9, -0.52);
  });

  reg('crest_lambda', (K) => {
    const g = merge([box(1.5, 0.22, 0.8, 0, 0.11, 0), beam([-0.55, 0.2, 0], [0.4, 1.84, 0], 0.32, 0.5), beam([-0.05, 1.0, 0], [0.62, 0.2, 0], 0.28, 0.5)]);
    grad(g, 0, 1.84);
    K.mesh('body', g, K.tint('body'));
  });

  reg('crest_web', (K) => {
    const g = merge([box(1.9, 0.1, 0.5, 0, 0.05, 0), box(0.12, 1.3, 0.12, -0.89, 0.8, 0), box(0.12, 1.3, 0.12, 0.89, 0.8, 0),
      box(1.9, 0.3, 0.14, 0, 1.35, 0), box(1.9, 0.12, 0.12, 0, 0.21, 0), box(1.66, 1.0, 0.04, 0, 0.75, 0.04)]);
    grad(g, 0, 1.5);
    K.group('body', [[g, K.tint('body')], [merge([prism([[0, 0], [0.22, -0.55], [0.08, -0.5], [0.16, -0.75], [0.07, -0.78], [0, -0.55], [-0.12, -0.6]], 0.06, -0.06)]).translate(0.1, 1.05, 0), K.mat('accent', '#fbf7ee')]]);
  });

  reg('crest_neuron', (K) => {
    const g = merge([ico(0.42, 1, 0, 0.95, 0), tube([[0, 0.95, 0], [0.45, 1.5, 0.2], [0.8, 1.9, 0.5]], 0.07, 8, 5),
      tube([[0, 0.95, 0], [-0.5, 1.4, 0.3], [-0.82, 1.65, 0.9]], 0.07, 8, 5), tube([[0, 0.95, 0], [0.1, 0.45, 0.3], [0, 0.05, 0.5]], 0.08, 8, 5)]);
    grad(g, 0, 1.93);
    const body = K.mesh('body', g, K.tint('body'));
    K.mesh('glow', ico(0.2, 1), K.glow('glow', '#e2a8c8', 0.6), null, body).position.set(0, 0.92, 0);
  });

  reg('badge_plaque', (K) => {
    const copper = merge([box(3.2, 1.4, 0.25, 0, 0.7, 0)]);
    grad(copper, 0, 1.4, 0.75, 1);
    const body = K.group('body', [[copper, K.mat('copper', '#c98d62', { vc: true, metal: 0.55, rough: 0.35 })], [merge([box(2.9, 1.1, 0.06, 0, 0.7, -0.12)]), K.mat('face', '#3a2a20')]]);
    K.socket('socket_display', 0, 0.7, -0.025, body);
  });

  // ---- M6 and M7: hero set-piece props ---------------------------------------------------------------------------------
  reg('toaster', (K) => {
    const chrome = merge([box(9, 5.6, 4.6, 0, 3.4, 0), place(new THREE.CylinderGeometry(2.3, 2.3, 9, 16), 0, 6.2, 0, 0, 0, PI / 2, 0.45, 1, 1)]);
    grad(chrome, 0.6, 6.4, 0.8, 1);
    const bake = merge([box(1, 0.6, 1, -3.8, 0.3, -1.7), box(1, 0.6, 1, 3.8, 0.3, -1.7), box(1, 0.6, 1, -3.8, 0.3, 1.7), box(1, 0.6, 1, 3.8, 0.3, 1.7), cyl(0.5, 0.5, 0.3, 10, 2.5, 2.6, -2.35, PI / 2, 0, 0)]);
    K.group('body', [[chrome, K.mat('chrome', '#d9dde0', { vc: true, metal: 0.55, rough: 0.25 })], [bake, K.mat('bakelite', '#7a3b2e', { rough: 0.5 })]]);
    K.mesh('lever', box(0.7, 0.5, 1.2, 4.75, 5.2, 0), K.mat('bakelite', '#7a3b2e'), [4.55, 5.42, 0]);
    const toastMat = K.mat('toast', '#d9a05b', { vc: true, rough: 0.8 });
    for (const sx of [-1, 1]) {
      const t = merge([box(0.7, 3.0, 3.4, 1.82 * sx, 5.6, 0)]);
      grad(t, 4.1, 7.1, '#a8672f', '#ffffff');
      K.mesh(sx < 0 ? 'toast_l' : 'toast_r', t, toastMat, [1.82 * sx, 4.5, 0]);
    }
    K.mesh('glow_coils', merge([box(1.1, 0.2, 3.6, -1.82, 6.0, 0), box(1.1, 0.2, 3.6, 1.82, 6.0, 0)]), K.glow('glow', '#ff8a3d', 1.0, { base: '#4a1e0c' }), [0, 6.2, 0]);
    K.socket('socket_display', 0, 2.62, -2.385);
    K.socket('socket_crest', 0, 6.2, 0);
  });

  reg('loom_spool', (K) => {
    const wood = merge([cyl(3, 3, 0.7, 14, 0, 0.35, 0), cyl(3, 3, 0.7, 14, 0, 9.2, 0), cyl(0.8, 0.8, 9.5, 10, 0, 4.75, 0)]);
    K.group('body', [[wood, K.mat('wood', '#6b4a35', { rough: 0.7 })], [merge([torus(2.9, 0.08, 3, 24, 0, 0.75, 0, PI / 2, 0, 0)]), K.mat('thread', '#c98d62', { metal: 0.45, rough: 0.4 })]]);
    const barrel = merge([cyl(2.2, 2.2, 8.0, 14, 0, 4.85, 0)], true);
    grad(barrel, 1, 9, 0.7, 1);
    K.mesh('rotor', barrel, K.mat('thread', '#c98d62'), [0, 0.99, 0]);
    K.mesh('glow_thread', cyl(0.12, 0.12, 2.2, 5, 2.771, 8.9, -1.6), K.glow('glow', '#c47a45', 0.8, { base: '#dea584' }), [2.771, 10.0, -1.6]);   // origin = its top end
    K.socket('socket_thread', 2.771, 10.0, -1.6);
  });

  reg('crane', (K) => {
    const lat = [];
    const c = 1.2;
    for (const x of [-c, c]) for (const z of [-c, c]) lat.push(box(0.3, 19.6, 0.3, x, 9.8, z));
    for (let y = 1.5; y < 19.5; y += 3) {
      lat.push(beam([-c, y, -c], [c, y + 3, -c], 0.14), beam([c, y, c], [-c, y + 3, c], 0.14), beam([-c, y, c], [-c, y + 3, -c], 0.14), beam([c, y, -c], [c, y + 3, c], 0.14));
    }
    const steelG = merge(lat);
    grad(steelG, 0, 24);
    const steel = K.tint('steel', { rough: 0.6, metal: 0.2 });
    const dark = K.mat('dark', '#3a3632', { rough: 0.6 });
    K.group('base', [[merge([box(5, 1, 5, 0, 0.5, 0)]), dark], [steelG, steel]]);
    const jib = merge([box(1.2, 1.4, 18, 0, 0.6, -8.6), box(1.2, 1.0, 7.5, 0, 0.5, 4.6), box(2.4, 2.4, 2.4, 0, -0.4, 0.6), box(3.2, 2.4, 2.2, 0, 1.2, 7.4), beam([0, 0.6, -17], [0, 4.6, 0], 0.15), beam([0, 0.6, 7.8], [0, 4.6, 0], 0.15), box(0.4, 4.4, 0.4, 0, 2.4, 0)]);
    const turret = K.mesh('turret', jib.translate(0, 19.65, 0), steel, [0, 19.65, 0]);
    grad(turret.geometry, -1.6, 4.6);
    K.mesh('glow_lamp', ico(0.35, 1), K.glow('glow', '#ffd24a', 0.8, { base: '#7a5a14' }), null, turret).position.set(0, 4.9, 0);
    const trolley = K.mesh('trolley', box(1.4, 0.6, 1.4), dark, null, turret);
    trolley.position.set(0, -0.03, -3);
    const hook = K.mesh('hook', grad(merge([box(0.08, 1.8, 0.08, 0, -0.9, 0), box(0.8, 0.6, 0.6, 0, -2.0, -0.2)]), -2.4, 0), K.mat('steel', '#ffffff'), null, trolley);
    hook.position.set(0, -1, 0);
    K.socket('socket_hook', 0, -2.53, -0.42, hook);
    K.socket('socket_banner', 1.51, 1.4, -6.8, turret);
  });

  reg('turbine_leader', (K) => {
    const base = merge([cyl(1.6, 2.6, 2.6, 12, 0, 1.3, 0), cyl(1.3, 1.3, 2.6, 12, 0, 3.9, 0), cyl(0.8, 1.2, 2.4, 12, 0, 6.6, 0)]);
    grad(base, 0, 8);
    K.mesh('base', base, K.tint('body', { metal: 0.35, rough: 0.45 }));
    const blades = [cyl(1.7, 1.7, 0.5, 12)];
    for (let k = 0; k < 12; k++) blades.push(box(4.4, 0.16, 1.1, 3.6 * Math.cos(k * PI / 6), 0, -3.6 * Math.sin(k * PI / 6), 0.35, k * PI / 6, 0));
    K.mesh('rotor', merge(blades).translate(0, 3, 0), K.mat('blade', '#e9e2d2', { vc: false, rough: 0.45, metal: 0.1 }), [0, 3, 0]);
    K.mesh('glow_core', ico(1.0, 1, 0, 4.45, -0.7), K.glow('glow', '#fff3cf', 0.9, { base: '#3a342a' }), [0, 4.45, 0]);
    K.socket('socket_emit', 0, 4.45, -1.92);
    K.socket('socket_crest', 0, 8, 0);
  });

  reg('bunker_mast', (K) => {
    const dome = merge([place(new THREE.SphereGeometry(5, 14, 6, 0, 2 * PI, 0, PI / 2), 0, 0, 0), box(2.4, 2.6, 1.6, 0, 1.3, -4.6)]);
    grad(dome, 0, 5, 0.7, 1);
    const mast = [cyl(0.32, 0.5, 24, 6, 0, 17, 0)];
    for (let y = 7; y < 28; y += 4) mast.push(box(1.6, 0.12, 0.12, 0, y, 0, 0, y, 0));
    K.group('base', [[dome, K.mat('concrete', '#b9b2a6', { vc: true, rough: 0.85 })], [merge(mast), K.mat('steel', '#5c6670', { metal: 0.45, rough: 0.45 })]]);
    K.mesh('rotor', merge([box(7, 0.18, 0.18, 0, 0, 0), box(0.18, 0.18, 5, 0, 0.6, 0), box(5, 0.18, 0.18, 0, 1.2, 0)]).translate(0, 26.0, 0), K.mat('steel', '#5c6670'), [0, 26.0, 0]);
    K.mesh('glow_beacon', ico(0.4, 1, 0, 29.18, 0), K.glow('glow', '#ff6a5a', 1.0, { base: '#ff6a5a' }), [0, 29.18, 0]);
    K.socket('socket_wave', 0, 29.18, 0);
    K.socket('socket_crest', 0, 30, 0);
  });

  reg('percolator_slab', (K) => {
    const slab = merge([box(38, 70, 7.6, 0, 35, 0)]);
    grad(slab, 0, 70, '#2a1d17', '#4a3a30');
    const trimG = merge([box(40, 1.2, 8, 0, 0.6, 0), box(40, 1.2, 8, 0, 69.4, 0), box(1.2, 70, 8, -19.4, 35, 0), box(1.2, 70, 8, 19.4, 35, 0)]);
    const trim = K.mat('trim', '#c9a25a', { metal: 0.5, rough: 0.35 });
    K.group('body', [[slab, K.mat('slab', '#ffffff', { vc: true, rough: 0.55 })], [trimG, trim]]);
    K.group('crown', [[merge([cyl(6.2, 7.5, 1.4, 16, 0, 71.2, 0)]), K.glow('glow', '#ffd89a', 1.0, { base: '#ffd89a' })], [merge([cyl(5.5, 6.2, 2, 16, 0, 72.9, 0)]), trim],
      [merge([place(new THREE.SphereGeometry(4.2, 16, 10), 0, 75.4, 0)], true), K.mat('glass', '#d9c7a8', { opacity: 0.6, rough: 0.1 })]]);
    K.mesh('glow_knob', ico(2.3, 1, 0, 75.4, 0), K.glow('glow', '#ffd89a', 1.0), [0, 75.4, 0]);
    K.socket('socket_face_tl', 15.6, 58, -3.2);
    K.socket('socket_face_br', -15.6, 6, -3.2);
    K.socket('socket_threads', 0, 75.4, 0);
    K.socket('socket_crest', 0, 79, 0);
  });

  reg('breadboard', (K) => {
    const board = merge([box(18, 0.6, 26, 0, 0.3, 0)]);
    grad(board, 0, 0.6, '#cfc8b8', '#f1eee6');
    const wires = [[[-6, 0.65, 10], [-3, 1.6, 6], [0, 0.65, 3]], [[6, 0.65, 9], [3, 1.4, 2], [4, 0.65, -6]], [[-5, 0.65, -2], [-1, 1.8, -5], [2, 0.65, -11]]];
    const cols = ['#d9534f', '#3f7fbf', '#e7c34a'];
    const wg = wires.map((w, k) => { const t = tube(w, 0.12, 16, 5); grad(t, 0, 10, cols[k], cols[k]); return t; });
    K.mesh('board', merge([board].concat(wg)), K.mat('board', '#f1eee6', { vc: true, rough: 0.8 }));
    const chip = K.mat('chip', '#2f3437', { rough: 0.45 });
    const pins = K.mat('pins', '#d8c9a8', { metal: 0.5, rough: 0.35 });
    const pinRow = (len, w, n) => { const a = []; for (let k = 0; k < n; k++) { const z = -len / 2 + (k + 0.5) * len / n; a.push(box(0.25, 0.5, 0.18, -w / 2 - 0.12, 0.25, z), box(0.25, 0.5, 0.18, w / 2 + 0.12, 0.25, z)); } return merge(a); };
    K.group('chip_cpu', [[box(2.6, 2.6, 6.4, 0, 1.3, 0), chip], [pinRow(6.0, 2.6, 10), pins]]).position.set(0, 0.6, 3.75);
    for (const [name, x, z] of [['chip_bank_a', -5, 4.5], ['chip_bank_b', 5, -3]]) {
      const c = K.mesh(name, box(2.2, 2.0, 4.6, 0, 1.0, 0), K.mat('chip', '#2f3437'));
      c.position.set(x, 0.6, z);
      K.mesh(name + '_pins', pinRow(4.2, 2.2, 7), pins, null, c);
    }
    K.group('chip_signer', [[box(2.4, 2.2, 4.0, 0, 1.1, 0), chip], [pinRow(3.6, 2.4, 6), pins]]).position.set(0, 0.6, -8.25);
    K.mesh('glow_led', ico(0.3, 1, -7.615, 1.55, -7.875), K.glow('glow', '#ff6a5a', 1.0, { base: '#ff6a5a' }), [-7.615, 1.55, -7.875]);
    K.socket('socket_display', 7.85, 2.141, -10.278);
  });

  reg('keypad_gate', (K) => {
    K.mesh('body', merge([box(1.15, 12, 0.8, -8.425, 6, 0), box(1.15, 12, 0.8, 8.425, 6, 0), box(18, 0.5, 0.8, 0, 11.75, 0), box(18, 0.4, 0.8, 0, 0.2, 0)]), K.mat('frame', '#2f3437', { rough: 0.5 }));
    const keys = [];
    const xs = [6.45, 2.15, -2.15, -6.45], ys = [10.2, 7.4, 4.6, 1.8];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) keys.push(box(4, 2.5, 0.4, xs[c], ys[r], -0.1));
    const kg = merge(keys);
    grad(kg, 0, 12, 0.85, 1);
    K.mesh('keys', kg, K.mat('key', '#f1eee6', { vc: true, rough: 0.6 }));
    K.mesh('glow_key', box(3.8, 2.3, 0.06, 6.45, 10.2, -0.36), K.glow('glow', '#ffd24a', 0.8), [6.45, 10.2, -0.36]);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) K.socket('socket_key_' + PF.util.pad(r * 4 + c, 2), xs[c], ys[r], -0.36);
  });

  reg('vote_tower', (K) => {
    const stone = K.tint('stone', { rough: 0.6 });
    const b = merge([box(3, 1, 3, 0, 0.5, 0)]);
    grad(b, 0, 2.6);
    K.mesh('base', b, stone);
    const blk = merge([box(2.6, 1.6, 2.6, 0, 1.8, 0)]);
    grad(blk, 1, 2.6);
    K.group('block', [[blk, stone], [merge([box(1.8, 0.8, 0.06, 0, 1.8, -1.33)]), K.mat('plate', '#2b2826', { rough: 0.7 })]], [0, 1, 0]);
    K.mesh('glow', merge([box(2.7, 0.1, 2.7, 0, 1.16, 0)]), K.glow('glow', '#fff3cf', 0.6), [0, 1.16, 0]);
    K.socket('socket_plate', 0, 1.8, -1.37);
  });

  reg('wall_a', (K) => {
    const parts = [box(120, 44, 6, 0, 22, 0)];
    for (let k = 0; k < 15; k++) parts.push(box(5, 6, 6, -56 + k * 8, 47, 0));
    const g = merge(parts);
    grad(g, 0, 50, 0.7, 1);
    K.group('body', [[g, K.mat('stone', '#c9b8a8', { vc: true, rough: 0.85 })], [merge([box(16, 7, 0.2, 0, 31, -3.05)]), K.mat('crack', '#2b2826', { rough: 0.9 })]]);
    K.mesh('crack', merge([prism([[-1.5, 0], [1.2, 0], [0.4, 12], [2.2, 20], [0.2, 32], [1.4, 41], [-0.6, 41], [-1.6, 30], [0.2, 21], [-1.8, 12]], 0.3, 0)]).translate(-24.5, 0, -2.15), K.mat('crack', '#2b2826'), [-24.5, 0, -2.02]);
    K.mesh('glow_plaque', box(14, 5, 0.3, 0, 33, -3.2), K.glow('glow', '#ffd24a', 0.6, { base: '#ffd24a' }), [0, 33, -3.0]);
    K.socket('socket_banner', 0, 33, -3.52);
  });

  // ---- M8: islets and era dressing --------------------------------------------------------------------------------
  function isletGeo() {
    const g = merge([lathe([[0, -12], [2.2, -8.5], [4.8, -4.6], [6.4, -2.0], [7.1, -0.6], [6.9, 0], [0, 0]], 8)]);
    place(g, 0, 0, 0, 0, PI / 8, 0, 1, 1, 0.72);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {          // a few ledges: deterministic facet jitter below the top
      const y = pos.getY(i);
      if (y < -0.5) pos.setX(i, pos.getX(i) * (1 + 0.09 * Math.sin(3.1 * y + pos.getZ(i))));
    }
    g.computeVertexNormals();
    grad(g, -12, 0, 0.32, 1);
    return g;
  }
  reg('islet', (K) => { K.mesh('body', isletGeo(), K.tint('rock', { rough: 0.9 })); });

  reg('dress_reef', (K) => {
    const rock = merge([place(new THREE.IcosahedronGeometry(8, 1), -6, 4.5, 2, 0, 0, 0, 1, 0.62, 1), place(new THREE.IcosahedronGeometry(6, 1), 7, 4, -3, 0, 0, 0, 1, 0.7, 1),
      place(new THREE.IcosahedronGeometry(5, 1), 1, 9, 6, 0, 0, 0, 1, 0.9, 1)]);
    grad(rock, 0, 14);
    const coral = merge([place(new THREE.CylinderGeometry(4.5, 0.6, 7, 7), -4, 12, -6, 0.2, 0, 0.3, 1, 1, 0.25), place(new THREE.CylinderGeometry(3.5, 0.5, 6, 7), 8, 9.5, 4, -0.2, 0.9, -0.3, 1, 1, 0.25)]);
    grad(coral, 6, 16, 0.6, 1);
    K.group('body', [[rock, K.tint('rock', { rough: 0.9 })], [coral, K.tint('coral', { rough: 0.8 })]]);
  });

  reg('dress_canyon', (K) => {
    const parts = [place(new THREE.CylinderGeometry(7, 10, 60, 7), 0, 30, 0)];
    for (let k = 0; k < 8; k++) parts.push(box(15.5, 0.8, 15.5, 0, 6 + k * 6.5, 0, 0, k * 0.4, 0));
    const g = merge(parts);
    grad(g, 0, 60, 0.45, 1);
    K.mesh('body', g, K.tint('rock', { rough: 0.9 }));
    const leds = [];
    for (let k = 0; k < 14; k++) { const a = k * 2.4, y = 5 + k * 3.8; leds.push(box(0.6, 0.6, 0.6, 9.2 * Math.cos(a) * (1 - y / 140), y, 9.2 * Math.sin(a) * (1 - y / 140))); }
    K.mesh('glow', merge(leds), K.glow('glow', '#ffd24a', 0.5, { base: '#bc9a34' }));
  });

  reg('dress_loom', (K) => {
    const wood = merge([cyl(0.5, 0.7, 34, 8, 0, 17, 0), cyl(1.9, 1.9, 0.6, 10, 0, 34.3, 0), cyl(1.9, 1.9, 0.6, 10, 0, 37.0, 0), cyl(1.2, 1.2, 2.2, 10, 0, 35.65, 0), cyl(1.6, 1.9, 1, 8, 0, 0.5, 0)]);
    grad(wood, 0, 40, 0.6, 1);
    K.group('body', [[wood, K.mat('wood', '#6b4a35', { vc: true, rough: 0.7 })], [merge([cyl(1.25, 1.25, 1.8, 10, 0, 35.65, 0)]), K.mat('thread', '#c98d62')]]);
    // the glowing thread: from the winding's foot (origin) up past the cap toward the sky
    K.mesh('glow_thread', merge([cyl(0.09, 0.14, 21.3, 4, 1.05, 29.35, 0)]), K.glow('glow', '#c47a45', 1.0, { base: '#dea584' }), [1.05, 18.7, 0]);
  });

  reg('dress_coast', (K) => {
    const g = merge([lathe([[0, 0], [7.5, 0.4], [6.2, 12], [5.4, 26], [4.6, 38], [0, 39.5]], 7)]);
    grad(g, 0, 40, 0.45, 1);
    K.mesh('body', g, K.tint('rock', { rough: 0.9 }));
    const crystal = (h, r, x, z, t) => place(lathe([[0, 0], [r, 0.4], [r, h * 0.75], [0, h]], 6), x, 37.5, z, t, 0, -t);
    K.mesh('glow', merge([crystal(7.5, 1.4, -0.8, 0.4, 0.12), crystal(5.2, 1.0, 1.6, -0.6, -0.2)]), K.glow('crystal', '#3aa9b4', 0.5, { base: '#7cc9cc' }));
  });

  // ---- procedural-only meshes (ASSETS 10) --------------------------------------------------------------------------
  const shared = {};
  function sharedMat(key, make) {
    if (!shared[key]) { const m = make(); m.name = key; shared[key] = PF.render && PF.render.bend ? PF.render.bend(m) || m : m; }
    return shared[key];
  }
  const basic = (key, hex, o) => sharedMat(key, () => new THREE.MeshBasicMaterial(Object.assign({ color: PF.color(hex), side: THREE.DoubleSide }, o || {})));
  const lambert = (key, hex, o) => sharedMat(key, () => new THREE.MeshLambertMaterial(Object.assign({ color: PF.color(hex) }, o || {})));
  const constant = (k, dflt) => (PF.data && PF.data.constants && PF.data.constants[k]) || dflt;
  function named(obj, name) { obj.name = name; return obj; }

  // a 4-point star, 16 triangles, 1 m tip to tip, facing -Z
  function starGeo() {
    const pos = [];
    const pts = [];
    for (let k = 0; k < 8; k++) { const a = k * PI / 4 + PI / 2, r = k % 2 ? 0.17 : 0.5; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    for (let k = 0; k < 8; k++) {
      const a = pts[k], b = pts[(k + 1) % 8];
      pos.push(0, 0, -0.12, b[0], b[1], 0, a[0], a[1], 0);       // front (-Z) face, bulged
      pos.push(0, 0, 0.12, a[0], a[1], 0, b[0], b[1], 0);        // back face
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  // a hex prism tile, 16 triangles (top 4, sides 12), circumradius 1, top at y 0, 0.3 deep, flat side to -Z
  function hexGeo() {
    const pos = [];
    const c = [];
    for (let k = 0; k < 6; k++) { const a = k * PI / 3; c.push([Math.cos(a), Math.sin(a)]); }
    const T = (k) => [c[k][0], 0, c[k][1]];
    const B = (k) => [c[k][0], -0.3, c[k][1]];
    const tri = (p, q, r) => pos.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]);
    tri(T(0), T(2), T(1)); tri(T(0), T(3), T(2)); tri(T(0), T(4), T(3)); tri(T(0), T(5), T(4));
    for (let k = 0; k < 6; k++) { const n = (k + 1) % 6; tri(T(k), T(n), B(n)); tri(T(k), B(n), B(k)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  PF.procgen = {
    star() { return named(new THREE.Mesh(starGeo(), basic('pg:star', constant('star', '#ffd24a'))), 'star'); },
    mote() { return named(new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), basic('pg:mote', constant('mote', '#fff3cf'))), 'mote'); },
    hexTile() { return named(new THREE.Mesh(hexGeo(), lambert('pg:hex', '#eee3cc')), 'hexTile'); },
    // a unit plank (1 x 0.22 x 1, top at y 0) with a slight bevelled look from flat normals; vertex colours on
    plank() {
      const g = merge([box(1, 0.22, 1, 0, -0.11, 0), box(0.94, 0.05, 0.9, 0, 0.012, 0)]);
      grad(g, -0.22, 0.03, 0.7, 1);
      return named(new THREE.Mesh(g, lambert('pg:plank', '#ffffff', { vertexColors: true })), 'plank');
    },
    // the islet fallback in an era's rock colour (sRGB hex from the caller; default Reef rock)
    islet(hex) {
      const m = new THREE.Mesh(isletGeo(), lambert('pg:islet:' + (hex || '#c99a72'), hex || '#c99a72', { vertexColors: true }));
      return named(m, 'islet');
    },
    // family_none: an unlit wireframe box 6 x 9 x 4 m (base origin) with a cursor block (shown for tcp_metrics)
    wireBox() {
      const g = new THREE.Group();
      g.name = 'family_none';
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 9, 4).translate(0, 4.5, 0)),
        sharedMat('pg:wire', () => new THREE.LineBasicMaterial({ color: PF.color(constant('noneLanguage', '#9aa3a8')) })));
      lines.name = 'body';
      g.add(lines);
      const cursor = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.4, 0.3), basic('pg:cursor', constant('cursorGlow', '#fff6d8')));
      cursor.name = 'cursor';
      cursor.position.set(-1.4, 6.2, -1.5);
      cursor.visible = false;
      g.add(cursor);
      for (const [n, x, y, z] of [['socket_crest', 0, 9, 0], ['socket_ring', 3, 4.5, 0]]) { const s = new THREE.Object3D(); s.name = n; s.position.set(x, y, z); g.add(s); }
      return g;
    },
    // a tube through world points (Catmull-Rom); kind 'glass' (mirror vines) or 'copper' (patched vines)
    vine(points, radius, kind) {
      const mat = kind === 'glass' ? PF.assets.material('glass') : PF.assets.material('copper');
      const m = new THREE.Mesh(tube(points, radius || 0.3, Math.max(24, points.length * 12), 6), mat);
      m.name = 'vine';
      return m;
    },
    // a unit domino (1 x 1 x 1); origin at the bottom front (-Z) edge, so rotation.x from 0 to -PI/2 topples it forward
    domino() {
      const g = merge([box(1, 1, 1, 0, 0.5, 0.5)]);
      grad(g, 0, 1, 0.62, 1);
      return named(new THREE.Mesh(g, lambert('pg:domino', '#ffffff', { vertexColors: true })), 'domino');
    },
    // a unit thread (0.05 m radius, 1 m tall from its base); copper with its emissive glow
    thread() {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 5).translate(0, 0.5, 0),
        lambert('pg:thread', constant('threads', '#dea584'), { emissive: PF.color(constant('threadsEmissive', '#c47a45')), emissiveIntensity: constant('threadsEmissiveK', 0.8) }));
      return named(m, 'thread');
    },
    miniSlab() {
      const g = merge([box(2, 3.5, 0.4, 0, 1.75, 0), box(2.1, 0.2, 0.45, 0, 3.5, 0)]);
      grad(g, 0, 3.6, '#2a1d17', '#c9a25a');
      return named(new THREE.Mesh(g, lambert('pg:slab', '#ffffff', { vertexColors: true })), 'miniSlab');
    },
    // a tunnel section ring (radius 1, facing -Z) for lean-svm's compile tunnel
    tunnelRing() { return named(new THREE.Mesh(merge([torus(1, 0.045, 4, 36)]), lambert('pg:tunnel', '#7cc9cc')), 'tunnelRing'); },
    // 12 short arcs at radius 0.96: the dashed band glass rings show instead of glow
    ringDash() {
      const arcs = [];
      for (let k = 0; k < 12; k++) arcs.push(torus(0.96, 0.025, 4, 4, 0, 0, 0, 0, 0, k * PI / 6, PI / 12));
      return named(new THREE.Mesh(merge(arcs), basic('pg:dash', '#ffffff')), 'ring_dash');
    },
    // helpers for other WORLD files (pure geometry, no materials)
    geo: { place, box, cyl, ico, torus, lathe, tube, beam, prism, merge, grad },
  };

  PF.register('module', 'procgen', { order: 4, init() {}, runStart() {}, reset() {}, dispose() {} });
}());
