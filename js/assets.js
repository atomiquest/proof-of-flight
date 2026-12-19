/* Proof of Flight · js/assets.js · owner WORLD · manifest loading, GLTFLoader + plugin, instancing, tint, fallback swap · public API: PF.assets */
(function () {
  'use strict';
  // The manifest (data/models.json) names every model id. Each id always has a template: first its procgen
  // fallback (PF.register('procgen', id, ...), js/procgen.js), then the loaded glTF scene once it arrives and
  // passes the manifest's node check. Everything handed out is built from the current template and rebuilt in
  // place when it changes: get() holders swap their one child, instanced() sets rebuild their meshes and replay
  // every stored root, pose, colour and visibility. asset:ready {id} follows each swap (render-only: loads finish
  // on wall-clock time, so nothing in the simulation may depend on them).

  const LOAD_ORDER = ['core', 'I', 'II', 'III', 'IV'];
  const DYNAMIC = { language: 1, crest: 1, gun: 1, era: 1, set: 1 };   // tints the caller sets per instance or holder

  let manifest = null;
  const templates = new Map();      // id -> { obj, real }
  const holders = new Map();        // id -> [holder Group]
  const sets = new Map();           // id -> [instanced set]
  const readyIds = new Set();
  const warned = new Set();
  const standardMats = new Set();   // MeshStandardMaterials of templates and holders
  const prepared = new WeakMap();   // source material -> prepared material (keeps shared materials shared)
  const shared = {};
  const envK = 0.8;                // GAME_DESIGN 17.3 (the Loom's 0.6 is baked into LOOK's env map: 0.8 in every era)

  // scratch objects, made on first use: nothing here touches THREE while the file loads (the no-engine path)
  let M = null, P = null, C = null, IDENTITY = null;
  const ZERO16 = new Float32Array(16);
  function scratch() {
    if (M) return;
    M = new THREE.Matrix4(); P = new THREE.Matrix4(); C = new THREE.Color();
    IDENTITY = new THREE.Matrix4().elements;
  }

  const entry = (id) => (manifest && manifest.models && manifest.models[id]) || null;
  function warnOnce(key, msg) { if (!warned.has(key)) { warned.add(key); console.warn('PF.assets: ' + msg); } }

  // ---- tints -------------------------------------------------------------------------------------------------------
  // A manifest tint value -> a fixed sRGB hex, or null (none, glass, or a colour the caller sets: language, crest,
  // gun, era, set). A tint multiplies the material colour, which the models author as a light neutral.
  function tintHex(value) {
    if (typeof value !== 'string' || value === 'none' || value === 'glass' || DYNAMIC[value]) return null;
    if (value[0] === '#') return value;
    const c = PF.data && PF.data.constants;
    if (value === 'copper') return (c && c.patchedCopper) || '#c98d62';
    if (value === 'paper') return (c && c.gliderPaper) || '#f5f3ee';
    return null;
  }
  // material name -> tint value for an id and optional manifest variant (variant keys that are flags are skipped)
  function tintTable(id, variant) {
    const e = entry(id);
    const out = Object.assign({}, (e && e.tint) || {});
    const v = variantDef(id, variant);
    if (v) for (const k of Object.keys(v)) if (k !== 'maxInstances' && k !== 'hide' && k !== 'badge') out[k] = v[k];
    if (variant === 'glass' && !(e && e.variants && e.variants.glass)) {
      for (const k of Object.keys(out)) if (DYNAMIC[out[k]]) out[k] = 'glass';   // a generic glass set: every tinted material
    }
    return out;
  }
  function variantDef(id, variant) {
    const e = entry(id);
    return variant && e && e.variants && e.variants[variant] ? e.variants[variant] : null;
  }

  // ---- materials ---------------------------------------------------------------------------------------------------
  // Curved-world bend (LOOK) plus one patch of ours: an instance colour also multiplies the emissive, so tinted glows
  // (ring glow, family accents, the rack LEDs) take their instance colour.
  function patch(mat) {
    if (!mat || mat.userData.pfPatched) return mat;
    mat.userData.pfPatched = true;
    const bent = PF.render && typeof PF.render.bend === 'function' ? PF.render.bend(mat) : mat;
    const m = bent || mat;
    const prev = m.onBeforeCompile;
    const prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = function (shader, renderer) {
      if (typeof prev === 'function') prev.call(this, shader, renderer);
      if (shader.instancingColor) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= vColor.rgb;');
      }
    };
    m.customProgramCacheKey = function () { return (typeof prevKey === 'function' ? prevKey.call(this) : '') + '|pf-inst'; };
    return m;
  }

  // the manifest's shading: lambert converts (colour, vertex colours, emissive and its strength, opacity kept)
  function convert(src, shading) {
    if (prepared.has(src)) return prepared.get(src);
    let out = src;
    if (shading === 'lambert' && !src.isMeshLambertMaterial && !src.isMeshBasicMaterial && src.isMaterial) {
      out = new THREE.MeshLambertMaterial({
        name: src.name, color: src.color, vertexColors: src.vertexColors, emissive: src.emissive,
        emissiveIntensity: src.emissiveIntensity, opacity: src.opacity, transparent: src.transparent,
        side: src.side, depthWrite: src.depthWrite, alphaTest: src.alphaTest,
      });
    }
    if (out.isMeshStandardMaterial) { out.envMapIntensity = out.userData.pfEnv || envK; standardMats.add(out); }
    patch(out);
    prepared.set(src, out);
    return out;
  }

  function prepare(obj, id) {
    const e = entry(id);
    const shading = e ? e.shading : null;
    obj.traverse((o) => {
      if (!o.material) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => convert(m, shading)) : convert(o.material, shading);
    });
    obj.name = id;
    obj.updateMatrixWorld(true);
    return obj;
  }

  function makeShared(name) {
    const c = (PF.data && PF.data.constants) || {};
    let m = null;
    if (name === 'glass') {
      m = new THREE.MeshStandardMaterial({ name: 'glass', color: PF.color(c.mirrorGlass || '#dfeef0'), transparent: true,
        opacity: c.mirrorGlassAlpha || 0.32, roughness: 0.08, metalness: 0, depthWrite: false });
      m.envMapIntensity = 1.2;
      m.userData.pfEnv = 1.2;
    } else if (name === 'copper') {
      m = new THREE.MeshStandardMaterial({ name: 'copper', color: PF.color(c.patchedCopper || '#c98d62'), roughness: 0.38, metalness: 0.55 });
      standardMats.add(m);
    } else if (name === 'paper') {
      m = new THREE.MeshLambertMaterial({ name: 'paper', color: PF.color(c.gliderPaper || '#f5f3ee') });
    } else if (name === 'seal') {
      m = new THREE.MeshBasicMaterial({ name: 'seal', color: PF.color(c.seal || '#7fe0d8'), transparent: true, opacity: 0.8, depthWrite: false });
    }
    if (m && m.isMeshStandardMaterial && !m.userData.pfEnv) m.envMapIntensity = envK;
    return m ? patch(m) : null;
  }
  function material(name) {
    scratch();
    if (!(name in shared)) shared[name] = makeShared(name);
    return shared[name];
  }

  // A `set` tint on a material the model authors in colour (a teal stripe, amber LEDs): the instanced set draws a
  // neutral copy (emissive grey at the authored peak, colour divided by the hue) and each instance colour supplies the
  // hue, so setColorAt(i, 'glow', hex) shows hex at the authored strength; the default instance colour is the
  // authored hue, so untouched instances look exactly as modelled. Neutral materials (white, grey) are left alone.
  const setNorm = new WeakMap();    // source material -> { mat, ref: [r, g, b] linear } or null (neutral)
  function normalizeSet(src) {
    if (!src || !src.isMaterial) return null;
    if (setNorm.has(src)) return setNorm.get(src);
    const e = src.emissive, c = src.color;
    const em = e ? Math.max(e.r, e.g, e.b) : 0;
    const cm = c ? Math.max(c.r, c.g, c.b) : 0;
    let ref = [1, 1, 1];
    if (em > 0.02) ref = [e.r / em, e.g / em, e.b / em];
    else if (cm > 0.02) ref = [c.r / cm, c.g / cm, c.b / cm];
    let out = null;
    if (Math.min(ref[0], ref[1], ref[2]) < 0.9) {
      const m = src.clone();                       // Material.copy drops onBeforeCompile: patch the copy again
      m.userData = Object.assign({}, src.userData, { pfPatched: false, pfBend: false });   // re-bend too (the copy has no bend)
      patch(m);
      if (c) m.color.setRGB(Math.min(1, c.r / Math.max(0.05, ref[0])), Math.min(1, c.g / Math.max(0.05, ref[1])), Math.min(1, c.b / Math.max(0.05, ref[2])));
      if (e && em > 0.02) m.emissive.setRGB(em, em, em);
      if (m.isMeshStandardMaterial) standardMats.add(m);
      out = { mat: m, ref };
    }
    setNorm.set(src, out);
    return out;
  }


  // ---- templates -----------------------------------------------------------------------------------------------------
  function fallback(id) {
    const e = entry(id);
    const fid = (e && e.fallback) || id;
    const build = PF.get('procgen', fid);
    let obj = null;
    if (typeof build === 'function') {
      try { obj = build(); } catch (err) { console.warn('PF.assets: the fallback of "' + id + '" threw', err); obj = null; }
    }
    if (!obj || !obj.isObject3D) { obj = new THREE.Group(); warnOnce('fb:' + id, 'no procgen fallback for "' + id + '"'); }
    return prepare(obj, id);
  }
  function template(id) {
    scratch();
    let t = templates.get(id);
    if (!t) { t = { obj: fallback(id), real: false }; templates.set(id, t); }
    return t.obj;
  }

  // a node's rest matrix relative to the template root (sockets, pivots); null when the node is missing
  function nodeMatrix(id, name, out) {
    const root = template(id);
    const node = root.getObjectByName(name);
    if (!node) return null;
    const m = out || new THREE.Matrix4();
    m.identity();
    for (let n = node; n && n !== root; n = n.parent) m.premultiply(n.matrix);
    return m;
  }

  // ---- holders: get(id) -----------------------------------------------------------------------------------------------
  function applyHolder(holder) {
    const st = holder.userData.pf;
    const child = st.child;
    const table = tintTable(st.id, st.variant);
    const tints = Object.assign({}, st.tints);
    for (const k of Object.keys(table)) if (!(k in tints)) { const hx = tintHex(table[k]); if (hx) tints[k] = hx; }
    const clones = new Map();
    const glass = material('glass');
    child.traverse((o) => {
      if (!o.material || Array.isArray(o.material)) return;
      const name = o.material.name;
      if (table[name] === 'glass' && glass) { o.material = glass; return; }
      const hex = tints[name];
      if (!hex) return;
      let m = clones.get(name);
      if (!m) {
        m = o.material.clone();                    // Material.copy drops onBeforeCompile: patch the clone again
        m.userData = Object.assign({}, o.material.userData, { pfPatched: false, pfBend: false });   // re-bend too
        patch(m);
        PF.colorInto(hex, C);
        m.color.multiply(C);
        if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0) m.emissive.multiply(C);
        if (m.isMeshStandardMaterial) standardMats.add(m);
        clones.set(name, m);
      }
      o.material = m;
    });
    const v = variantDef(st.id, st.variant);
    if (v && Array.isArray(v.hide)) for (const n of v.hide) { const node = child.getObjectByName(n); if (node) node.visible = false; }
  }

  function fillHolder(holder) {
    const st = holder.userData.pf;
    if (st.child) holder.remove(st.child);
    st.child = template(st.id).clone();
    holder.add(st.child);
    applyHolder(holder);
  }

  function get(id, opts) {
    scratch();
    const o = opts || {};
    const holder = new THREE.Group();
    holder.name = id;
    holder.userData.pf = { id, variant: o.variant || null, tints: Object.assign({}, o.tint || {}), child: null };
    fillHolder(holder);
    if (!holders.has(id)) holders.set(id, []);
    holders.get(id).push(holder);
    return holder;
  }

  // set or change a holder's tint by material name (sRGB hex; null restores the manifest tint); survives swaps
  // tint(holder, {material: hex | null, ...}) sets several at once
  function tint(holder, materialName, hex) {
    const st = holder && holder.userData && holder.userData.pf;
    if (!st) return;
    const map = materialName && typeof materialName === 'object' ? materialName : { [materialName]: hex };
    for (const k of Object.keys(map)) { if (map[k]) st.tints[k] = map[k]; else delete st.tints[k]; }
    fillHolder(holder);
  }
  function release(holder) {
    const st = holder && holder.userData && holder.userData.pf;
    if (!st) return;
    const list = holders.get(st.id);
    if (list) { const k = list.indexOf(holder); if (k >= 0) list.splice(k, 1); }
  }

  // ---- instanced sets (ARCHITECTURE 10; shared with PLAY) ----------------------------------------------------------
  function buildParts(set) {
    const root = template(set.id);
    root.updateMatrixWorld(true);
    const table = tintTable(set.id, set.variant);
    const v = variantDef(set.id, set.variant);
    const hide = new Set(v && Array.isArray(v.hide) ? v.hide : []);
    const glass = material('glass');
    const parts = [];
    root.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.geometry) return;
      const chain = [];
      for (let n = mesh; n && n !== root; n = n.parent) chain.unshift(n);
      if (chain.some((n) => hide.has(n.name))) return;
      const src = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      const matName = src ? src.name : '';
      const tv = table[matName];
      let mat = tv === 'glass' && glass ? glass : src;
      const norm = tv === 'set' && mat !== glass ? normalizeSet(src) : null;
      if (norm) mat = norm.mat;
      const im = new THREE.InstancedMesh(mesh.geometry, mat, set.max);
      im.name = set.id + ':' + mesh.name;
      im.frustumCulled = false;
      im.matrixAutoUpdate = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const coloured = mat !== glass && (DYNAMIC[tv] || !!tintHex(tv));
      if (coloured) {
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(set.max * 3), 3);
        im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        defaultColors(set, matName, set.initial[matName] ? null : norm ? norm.ref : null, set.initial[matName] || tintHex(tv) || '#ffffff');
      }
      parts.push({ im, links: chain.map((n) => ({ name: n.name, m: n.matrix.clone() })), matName, coloured });
      set.group.add(im);
    });
    set.parts = parts;
    applyCount(set);
  }
  function fillColor(n, hex) {
    PF.colorInto(hex, C);
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[3 * i] = C.r; a[3 * i + 1] = C.g; a[3 * i + 2] = C.b; }
    return a;
  }
  // a material's default instance colours (linear ref, else the hex); instances a caller coloured keep theirs, so a
  // swap from the fallback to the model (whose authored hue may differ) only refreshes the untouched ones
  function defaultColors(set, matName, ref, hex) {
    let c = set.colors.get(matName);
    if (!c) { c = new Float32Array(set.max * 3); set.colors.set(matName, c); }
    let ex = set.explicit.get(matName);
    if (!ex) { ex = new Uint8Array(set.max); set.explicit.set(matName, ex); }
    let r, g, b;
    if (ref) { r = ref[0]; g = ref[1]; b = ref[2]; } else { PF.colorInto(hex, C); r = C.r; g = C.g; b = C.b; }
    for (let i = 0; i < set.max; i++) if (!ex[i]) { c[3 * i] = r; c[3 * i + 1] = g; c[3 * i + 2] = b; }
  }
  function applyCount(set) {
    for (const p of set.parts) { p.im.count = set._count; p.im.visible = set._count > 0 && anyShown(set, p); }
  }
  function rebuild(set) {
    for (const p of set.parts) { set.group.remove(p.im); p.im.dispose(); }
    set.parts = [];
    buildParts(set);
    set.dirty.fill(1);
    set.anyDirty = true;
    set.colorDirty = true;
    commitSet(set);
  }

  // is any live instance of this part not hidden by setVisibleAt (on the part's node or an ancestor)?
  function anyShown(set, part) {
    const n = set._count;
    let maps = 0;
    for (let j = 0; j < part.links.length; j++) if (set.hidden.has(part.links[j].name)) maps++;
    if (!maps) return true;
    for (let i = 0; i < n; i++) {
      let hid = false;
      for (let j = 0; j < part.links.length && !hid; j++) { const h = set.hidden.get(part.links[j].name); if (h && h[i]) hid = true; }
      if (!hid) return true;
    }
    return false;
  }

  function commitSet(set) {
    if (set.disposed) return;
    const parts = set.parts;
    if (set.anyDirty) {
      const n = set.max;
      for (let i = 0; i < n; i++) {
        if (!set.dirty[i]) continue;
        set.dirty[i] = 0;
        for (let k = 0; k < parts.length; k++) {
          const part = parts[k];
          M.fromArray(set.roots, i * 16);
          let hidden = false;
          for (let j = 0; j < part.links.length; j++) {
            const link = part.links[j];
            M.multiply(link.m);
            const pose = set.poses.get(link.name);
            if (pose && pose.on[i]) { P.fromArray(pose.m, i * 16); M.multiply(P); }
            const h = set.hidden.get(link.name);
            if (h && h[i]) hidden = true;
          }
          if (hidden) part.im.instanceMatrix.array.set(ZERO16, i * 16);
          else M.toArray(part.im.instanceMatrix.array, i * 16);
        }
      }
      for (let k = 0; k < parts.length; k++) {
        const part = parts[k];
        part.im.instanceMatrix.needsUpdate = true;
        part.im.visible = set._count > 0 && anyShown(set, part);
      }
      set.anyDirty = false;
    }
    if (set.colorDirty) {
      for (let k = 0; k < parts.length; k++) {
        const part = parts[k];
        if (!part.coloured) continue;
        const c = set.colors.get(part.matName);
        if (c) { part.im.instanceColor.array.set(c); part.im.instanceColor.needsUpdate = true; }
      }
      set.colorDirty = false;
    }
  }

  function instanced(id, max, opts) {
    scratch();
    const o = opts || {};
    const n = Math.max(1, max | 0);
    const set = {
      id, max: n, variant: o.variant && o.variant !== 'solid' ? o.variant : null,
      group: new THREE.Group(), parts: [], _count: 0, disposed: false,
      roots: new Float32Array(n * 16), poses: new Map(), hidden: new Map(), colors: new Map(), explicit: new Map(),
      initial: Object.assign({}, o.tint || {}),
      dirty: new Uint8Array(n), anyDirty: false, colorDirty: false,
      setAt(i, rootM4) {
        if (i < 0 || i >= n) return;
        this.roots.set(rootM4.elements, i * 16);
        this.dirty[i] = 1; this.anyDirty = true;
      },
      // pose of a node relative to its rest pose (null clears it)
      setNodeAt(i, nodeName, localM4) {
        if (i < 0 || i >= n) return;
        let pose = this.poses.get(nodeName);
        if (!pose) { pose = { m: new Float32Array(n * 16), on: new Uint8Array(n) }; this.poses.set(nodeName, pose); }
        if (localM4) { pose.m.set(localM4.elements, i * 16); pose.on[i] = 1; } else pose.on[i] = 0;
        this.dirty[i] = 1; this.anyDirty = true;
      },
      setColorAt(i, materialName, hex) {
        PF.colorInto(hex, C);
        this.setColorRGB(i, materialName, C.r, C.g, C.b);
      },
      // the same in linear RGB (no Color conversion; for per-frame blinks)
      setColorRGB(i, materialName, r, g, b) {
        if (i < 0 || i >= n) return;
        let c = this.colors.get(materialName);
        if (!c) { c = fillColor(n, '#ffffff'); this.colors.set(materialName, c); }
        c[3 * i] = r; c[3 * i + 1] = g; c[3 * i + 2] = b;
        let ex = this.explicit.get(materialName);
        if (!ex) { ex = new Uint8Array(n); this.explicit.set(materialName, ex); }
        ex[i] = 1;
        this.colorDirty = true;
      },
      setVisibleAt(i, nodeName, on) {
        if (i < 0 || i >= n) return;
        let h = this.hidden.get(nodeName);
        if (!h) { h = new Uint8Array(n); this.hidden.set(nodeName, h); }
        const v = on ? 0 : 1;
        if (h[i] !== v) { h[i] = v; this.dirty[i] = 1; this.anyDirty = true; }
      },
      get count() { return this._count; },
      set count(v) { const c = Math.max(0, Math.min(n, v | 0)); if (c !== this._count) { this._count = c; applyCount(this); } },
      commit() { commitSet(this); },
      dispose() {
        if (this.disposed) return;
        this.disposed = true;
        for (const p of this.parts) { this.group.remove(p.im); p.im.dispose(); }
        this.parts = [];
        if (this.group.parent) this.group.parent.remove(this.group);
        const list = sets.get(id);
        if (list) { const k = list.indexOf(this); if (k >= 0) list.splice(k, 1); }
      },
    };
    for (let i = 0; i < n; i++) set.roots.set(IDENTITY, i * 16);
    set.group.name = 'instanced:' + id + (set.variant ? ':' + set.variant : '');
    set.group.matrixAutoUpdate = false;
    buildParts(set);
    if (!sets.has(id)) sets.set(id, []);
    sets.get(id).push(set);
    return set;
  }

  // ---- baked models: one draw call for a whole model -----------------------------------
  // bake(id, spec) merges every mesh of the current template into one geometry drawn by one material: each vertex
  // carries its material's colour (x the model's vertex colours and any fixed manifest tint), emissive, and on standard
  // models its roughness and metalness, so the merged model shades as its separate meshes did. Animated nodes keep
  // working: a mesh under spec.parts[k] (the nearest named ancestor) is moved in the vertex shader by mat4
  //   uPfRest[k] * (spec.parts[k].pose) * uPfRestInv[k]        (a GLSL expression: a pose relative to the node's rest)
  // or, with spec.conjugate === false, by the pose alone (the caller sets uPfPart[k] = current x rest^-1 itself).
  // Helpers for pose expressions: pfRotZ(a), pfMove(x, y); spec.instanced = max adds a per-instance vec4 aPfPose.
  // spec.flag names one material whose colour (and emissive) is multiplied by a tint: 'uniform' (uniforms.uPfTint) or
  // 'instance' (the InstancedMesh's instanceColor). Cached per template and spec.key: a new object (and the old one
  // disposed) once the template swaps, so callers compare what they hold with bake()'s answer each frame. Returns null
  // when the template cannot be baked (textures, transparency, mixed shading); callers keep their separate meshes.
  const bakes = new Map();          // id|key -> { tpl, out }
  const POSE_GLSL = 'mat4 pfRotZ(float a) { float c = cos(a), s = sin(a); return mat4(c, s, 0.0, 0.0, -s, c, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0); }\n' +
    'mat4 pfMove(float x, float y) { return mat4(1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, x, y, 0.0, 1.0); }\n';
  function unorm(attr) {
    if (!attr.normalized) return 1;
    const a = attr.array;
    return a instanceof Uint8Array || a instanceof Uint8ClampedArray ? 1 / 255 : a instanceof Uint16Array ? 1 / 65535 : 1;
  }
  function bakeGeometry(id, root, spec) {
    const partNames = (spec.parts || []).map((p) => p.node);
    const table = tintTable(id, null);
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const list = [];
    let kind = null, ok = true, side = THREE.FrontSide, env = envK, nv = 0, ni = 0, flagRef = [1, 1, 1];
    root.traverse((o) => {
      if (!ok || !o.isMesh || !o.geometry) return;
      for (let n = o; n && n !== root; n = n.parent) if (!n.visible) return;
      const g = o.geometry, mat = o.material;
      if (!mat || Array.isArray(mat) || o.isInstancedMesh || o.isSkinnedMesh || !g.attributes.position || g.groups.length > 1 ||
        mat.map || mat.emissiveMap || mat.transparent || mat.opacity < 1 || (g.morphAttributes && g.morphAttributes.position)) { ok = false; return; }
      const k = mat.isMeshStandardMaterial ? 'standard' : mat.isMeshLambertMaterial ? 'lambert' : null;
      if (!k || (kind && kind !== k)) { ok = false; return; }
      kind = k;
      if (mat.side === THREE.DoubleSide) side = THREE.DoubleSide;
      if (k === 'standard' && Number.isFinite(mat.envMapIntensity)) env = mat.envMapIntensity;
      let part = 0;
      for (let n = o; n && n !== root; n = n.parent) { const j = partNames.indexOf(n.name); if (j >= 0) { part = j + 1; break; } }
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      list.push({ g, mat, part, m, nm: new THREE.Matrix3().getNormalMatrix(m) });
      nv += g.attributes.position.count;
      ni += g.index ? g.index.count : g.attributes.position.count;
    });
    if (!ok || !list.length) return null;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), em = new Float32Array(nv * 3);
    const rm = kind === 'standard' ? new Float32Array(nv * 2) : null;
    const part = new Float32Array(nv), flag = new Float32Array(nv);
    const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const v = new THREE.Vector3(), c = new THREE.Color(), e = new THREE.Color(), t = new THREE.Color();
    let o = 0, oi = 0;
    for (const it of list) {
      const g = it.g, mat = it.mat, P = g.attributes.position, N = g.attributes.normal;
      const flagged = !!spec.flag && mat.name === spec.flag;
      const glows = !!spec.glow && mat.name === spec.glow;
      c.copy(mat.color);
      e.setRGB(0, 0, 0);
      if (mat.emissive) e.copy(mat.emissive).multiplyScalar(Number.isFinite(mat.emissiveIntensity) ? mat.emissiveIntensity : 1);
      const hex = !(flagged && spec.tint) ? tintHex(table[mat.name]) : null;
      if (hex) { PF.colorInto(hex, t); c.multiply(t); if (e.r + e.g + e.b > 0) e.multiply(t); }
      if (flagged && spec.normalize) {               // a `set` tint on a coloured material: as normalizeSet() does
        const em = Math.max(e.r, e.g, e.b), cm = Math.max(c.r, c.g, c.b);
        let ref = [1, 1, 1];
        if (em > 0.02) ref = [e.r / em, e.g / em, e.b / em]; else if (cm > 0.02) ref = [c.r / cm, c.g / cm, c.b / cm];
        if (Math.min(ref[0], ref[1], ref[2]) < 0.9) {
          c.setRGB(Math.min(1, c.r / Math.max(0.05, ref[0])), Math.min(1, c.g / Math.max(0.05, ref[1])), Math.min(1, c.b / Math.max(0.05, ref[2])));
          if (em > 0.02) e.setRGB(em, em, em);
          flagRef = ref;
        }
      }
      const VC = mat.vertexColors && g.attributes.color ? g.attributes.color : null;
      const vk = VC ? unorm(VC) : 1;
      for (let i = 0; i < P.count; i++) {
        const j = o + i;
        v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(it.m);
        pos[3 * j] = v.x; pos[3 * j + 1] = v.y; pos[3 * j + 2] = v.z;
        if (N) { v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(it.nm).normalize(); nor[3 * j] = v.x; nor[3 * j + 1] = v.y; nor[3 * j + 2] = v.z; }
        let r = c.r, gg = c.g, b = c.b;
        if (VC) { r *= VC.getX(i) * vk; gg *= VC.getY(i) * vk; b *= VC.getZ(i) * vk; }
        col[3 * j] = r; col[3 * j + 1] = gg; col[3 * j + 2] = b;
        em[3 * j] = e.r; em[3 * j + 1] = e.g; em[3 * j + 2] = e.b;
        if (rm) { rm[2 * j] = Number.isFinite(mat.roughness) ? mat.roughness : 1; rm[2 * j + 1] = Number.isFinite(mat.metalness) ? mat.metalness : 0; }
        part[j] = it.part;
        flag[j] = flagged ? 1 : glows ? 2 : 0;
      }
      if (g.index) { const I = g.index.array; for (let i = 0; i < g.index.count; i++) index[oi + i] = I[i] + o; oi += g.index.count; } else { for (let i = 0; i < P.count; i++) index[oi + i] = o + i; oi += P.count; }
      o += P.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.name = 'baked:' + id + ':' + (spec.key || '');
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aPfEm', new THREE.BufferAttribute(em, 3));
    if (rm) geo.setAttribute('aPfRM', new THREE.BufferAttribute(rm, 2));
    geo.setAttribute('aPfPart', new THREE.BufferAttribute(part, 1));
    geo.setAttribute('aPfFlag', new THREE.BufferAttribute(flag, 1));
    if (spec.instanced) {
      const pose = new THREE.InstancedBufferAttribute(new Float32Array(spec.instanced * 4), 4);
      pose.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aPfPose', pose);
    }
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    // each part's rest matrix in the template root's space (the node itself, not its mesh)
    const rest = partNames.map((name) => {
      const node = root.getObjectByName(name);
      return node ? new THREE.Matrix4().multiplyMatrices(inv, node.matrixWorld) : new THREE.Matrix4();
    });
    return { geo, kind, side, env, rest, flagRef };
  }
  function bakedMaterial(b, spec) {
    const n = (spec.parts || []).length;
    const mat = b.kind === 'standard'
      ? new THREE.MeshStandardMaterial({ name: 'baked', vertexColors: true, roughness: 1, metalness: 0, side: b.side })
      : new THREE.MeshLambertMaterial({ name: 'baked', vertexColors: true, side: b.side });
    if (mat.isMeshStandardMaterial) { mat.envMapIntensity = b.env; standardMats.add(mat); }
    const uniforms = {
      uPfTint: { value: new THREE.Color(1, 1, 1) }, uPfGlowK: spec.glowK || { value: 1 },
      uPfPart: { value: [] }, uPfRest: { value: b.rest }, uPfRestInv: { value: b.rest.map((m) => new THREE.Matrix4().copy(m).invert()) },
    };
    for (let k = 0; k < n; k++) uniforms.uPfPart.value.push(new THREE.Matrix4());
    const conj = spec.conjugate !== false;
    const std = b.kind === 'standard';
    let pose = 'mat4 pfM = mat4(1.0);\n';
    (spec.parts || []).forEach((p, k) => {
      const expr = conj ? 'uPfRest[' + k + '] * (' + (p.pose || 'mat4(1.0)') + ') * uPfRestInv[' + k + ']' : 'uPfPart[' + k + ']';
      pose += (k ? 'else ' : '') + 'if (aPfPart > ' + (k + 0.5) + ' && aPfPart < ' + (k + 1.5) + ') pfM = ' + expr + ';\n';
    });
    const tint = spec.tint === 'instance' ? '\n#ifdef USE_INSTANCING_COLOR\n\tvec3 pfTint = instanceColor.rgb;\n#else\n\tvec3 pfTint = vec3(1.0);\n#endif\n' : '\n\tvec3 pfTint = uPfTint;\n';
    const key = 'pf-baked|' + b.kind + '|' + (spec.key || '') + '|' + n + '|' + (spec.tint || '') + '|' + (spec.instanced ? 'i' : '') + '|' + pose;
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, uniforms);
      let vs = 'attribute vec3 aPfEm;\nattribute float aPfPart;\nattribute float aPfFlag;\nvarying vec3 vPfEm;\nuniform vec3 uPfTint;\nuniform float uPfGlowK;\n' +
        (n ? 'uniform mat4 uPfPart[' + n + '];\nuniform mat4 uPfRest[' + n + '];\nuniform mat4 uPfRestInv[' + n + '];\n' : '') +
        (spec.instanced ? 'attribute vec4 aPfPose;\n' : '') + (std ? 'attribute vec2 aPfRM;\nvarying vec2 vPfRM;\n' : '') + POSE_GLSL + shader.vertexShader;
      vs = vs.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + pose + '\tobjectNormal = mat3(pfM) * objectNormal;\n');
      vs = vs.replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed = (pfM * vec4(transformed, 1.0)).xyz;\n');
      vs = vs.replace('#include <color_vertex>', tint + '\tfloat pfT = 1.0 - step(0.5, abs(aPfFlag - 1.0));\n\tfloat pfG = step(1.5, aPfFlag);\n' +
        '\tvColor = color.rgb * mix(vec3(1.0), pfTint, pfT);\n\tvPfEm = aPfEm * mix(vec3(1.0), pfTint, pfT) * mix(1.0, uPfGlowK, pfG);\n' + (std ? '\tvPfRM = aPfRM;\n' : ''));
      shader.vertexShader = vs;
      let fs = 'varying vec3 vPfEm;\n' + (std ? 'varying vec2 vPfRM;\n' : '') + shader.fragmentShader;
      fs = fs.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vPfEm;');
      if (std) {
        fs = fs.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPfRM.x;');
        fs = fs.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPfRM.y;');
      }
      shader.fragmentShader = fs;
    };
    mat.customProgramCacheKey = function () { return key; };
    mat.userData.pfUniforms = uniforms;
    if (PF.render && typeof PF.render.bend === 'function') PF.render.bend(mat);
    return { mat, uniforms };
  }
  function bake(id, spec) {
    scratch();
    const sp = spec || {};
    const k = id + '|' + (sp.key || '');
    const tpl = template(id);
    const have = bakes.get(k);
    if (have && have.tpl === tpl) return have.out;
    if (have && have.out) { have.out.geometry.dispose(); have.out.material.dispose(); for (const m of have.out.extra) m.dispose(); }
    let out = null;
    try {
      const b = bakeGeometry(id, tpl, sp);
      if (b) {
        const m = bakedMaterial(b, sp);
        out = { id, geometry: b.geo, material: m.mat, uniforms: m.uniforms, parts: (sp.parts || []).map((p) => p.node), rest: b.rest, real: !!(templates.get(id) && templates.get(id).real),
          info: b, spec: sp, extra: [], flagRef: b.flagRef };
      }
    } catch (err) { warnOnce('bake:' + k, 'could not bake "' + id + '" (' + ((err && err.message) || err) + ')'); out = null; }
    bakes.set(k, { tpl, out });
    return out;
  }

  // bakeHolder(holder, spec, material?): the get() holder draws bake(id, spec) (with `material` in place of the baked
  // one when given, e.g. the ghost's) in place of its separate meshes, which stay in the tree (nodes, sockets, poses)
  // but on no camera layer. Call it each frame: it is a lookup unless the holder's child or the bake changed. Per-holder
  // tints (tint()) are not baked: use it on holders whose look is the manifest's. Returns { mesh, b, nodes } or null.
  function bakeHolder(holder, spec, mat) {
    const st = holder && holder.userData && holder.userData.pf;
    if (!st || !st.child) return null;
    const b = bake(st.id, spec);
    let bs = st.baked;
    if (bs && bs.child === st.child && bs.b === b && bs.mat === (mat || null)) return b ? bs : null;
    if (bs && bs.mesh && bs.mesh.parent) bs.mesh.parent.remove(bs.mesh);
    st.child.traverse((o) => { if (o.isMesh) o.layers.mask = b ? 0 : 1; });
    if (!b) { st.baked = { child: st.child, b: null, mat: mat || null, mesh: bs && bs.mesh, nodes: [] }; return null; }
    let own = mat || b.material;
    if (!mat && spec && spec.perHolder) {
      // the holder's own tint of spec.flag (tint(), else the manifest's for its variant) through its own material
      own = bs && bs.b === b && bs.own ? bs.own : null;
      if (!own) { own = bakedMaterial(b.info, b.spec).mat; b.extra.push(own); }
      const hex = st.tints[spec.flag] || tintHex(tintTable(st.id, st.variant)[spec.flag]);
      if (hex) PF.colorInto(hex, own.userData.pfUniforms.uPfTint.value); else own.userData.pfUniforms.uPfTint.value.setRGB(1, 1, 1);
    }
    const mesh = (bs && bs.mesh) || new THREE.Mesh(b.geometry, own);
    mesh.geometry = b.geometry;
    mesh.material = own;
    mesh.name = st.id + ':baked';
    mesh.layers.mask = 1;
    st.child.add(mesh);
    st.child.updateMatrixWorld(true);
    bs = st.baked = { child: st.child, b, mat: mat || null, own: own !== b.material && !mat ? own : null, mesh, nodes: b.parts.map((n) => st.child.getObjectByName(n)) };
    return bs;
  }

  // ---- the swap -----------------------------------------------------------------------------------------------------
  function refresh(id) {
    for (const h of holders.get(id) || []) fillHolder(h);
    for (const s of (sets.get(id) || []).slice()) rebuild(s);
  }

  function accept(id, scene) {
    const e = entry(id);
    const req = (e && e.nodes && e.nodes.required) || [];
    const lost = req.filter((n) => !scene.getObjectByName(n));
    if (lost.length) { warnOnce('nodes:' + id, '"' + id + '" lacks ' + lost.join(', ') + '; its fallback stays'); return false; }
    templates.set(id, { obj: prepare(scene, id), real: true });
    readyIds.add(id);
    refresh(id);
    PF.bus.emit('asset:ready', { id });
    return true;
  }

  function loadModel(id) {
    const e = entry(id);
    return new Promise((resolve) => {
      let loader = null;
      try {
        loader = new THREE.GLTFLoader();
        if (typeof THREE.GLTFEmissiveStrengthPlugin === 'function') loader.register((parser) => new THREE.GLTFEmissiveStrengthPlugin(parser));
        else warnOnce('plugin', 'GLTFEmissiveStrengthPlugin is missing; glows load at strength 1');
      } catch (err) { warnOnce('loader', 'GLTFLoader is not available; every model stays procedural'); resolve(false); return; }
      const url = (manifest.base || 'models/') + e.file;
      const fail = (err) => { warnOnce('load:' + id, url + ' did not load (' + ((err && err.message) || err) + '); its fallback stays'); resolve(false); };
      try {
        loader.load(url, (gltf) => {
          let ok = false;
          try { ok = accept(id, gltf.scene); } catch (err) { fail(err); return; }
          resolve(ok);
        }, undefined, fail);
      } catch (err) { fail(err); }
    });
  }

  async function load(url) {
    if (typeof THREE === 'undefined') { warnOnce('three', 'THREE is not loaded; no models'); return null; }
    scratch();
    let man = null;
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      man = await res.json();
    } catch (err) {
      warnOnce('manifest', url + ' did not load (' + ((err && err.message) || err) + '); every model stays procedural');
      return null;
    }
    if (!man || typeof man.models !== 'object') { warnOnce('manifest', url + ' has no models'); return null; }
    manifest = api.manifest = man;
    // templates, holders and sets made before the manifest arrived get its shading and tints now
    for (const id of Array.from(templates.keys())) if (!templates.get(id).real) templates.delete(id);
    for (const id of new Set(Array.from(holders.keys()).concat(Array.from(sets.keys())))) refresh(id);
    const groups = LOAD_ORDER.map((g) => Object.keys(man.models).filter((id) => man.models[id].load === g && man.models[id].file));
    const loadGroup = (ids) => Promise.all(ids.map(loadModel));
    await loadGroup(groups[0]);
    await loadGroup(groups[1]);
    (async () => { for (const ids of groups.slice(2)) await loadGroup(ids); })()
      .catch((err) => warnOnce('bg', 'background loading stopped (' + ((err && err.message) || err) + ')'));
    return man;
  }

  const api = PF.assets = {
    manifest: null,
    load,
    ready(id) { return readyIds.has(id); },
    get,
    instanced,
    material,
    // extras (WORLD; read-only helpers for other owners)
    entry,
    tint,
    release,
    template,
    nodeMatrix,
    tintHex,
    bake,             // (id, spec) -> { geometry, material, uniforms, parts, rest } | null: one draw call per model
    bakeHolder,       // (holder, spec, material?) -> { mesh, b, nodes } | null: a get() holder draws its bake
  };

  PF.register('module', 'assets', {
    order: 3,
    init() {
    },
    runStart() {},
    reset() {},
    dispose() {},
  });
}());
