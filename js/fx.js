/* Proof of Flight · js/fx.js · owner LOOK · particles, halos, trail, blob shadow, label atlas, screen effects · public API: PF.fx */
(function () {
  'use strict';

  // GAME_DESIGN 17.6 and 17.7. Everything here is render-only: it reads the simulation, never writes it,
  // except slowmo(), which scales PF.time.scale and ends on game time (in step, so it is deterministic).
  // Pools are allocated once at the High size; the current tier's budget caps what is live.

  const MAX_PARTICLES = 4096, MAX_HALOS = 256, MAX_LABELS = 64, TRAIL_SEG = 64;
  const TRAIL_STEP = 0.25;            // metres between stored trail samples
  const TRAIL_LEN = 7.5;             // metres of ribbon behind each wingtip (longer while boosting)
  const FLASH_MIN_GAP = 1 / 3;        // never more than 3 flashes a second (GAME_DESIGN 19)
  const ROLLBACK_FADE = 0.8;          // seconds (GAME_DESIGN 11)
  const CELL_W = 256, CELL_H = 64;    // label atlas cells

  // Particle kinds: count, speed (m/s), life (s), size (m), gravity (m/s^2, + up), drag (1/s), additive share,
  // shape (0 soft glow, 1 paper square, 2 four-point sparkle), growth over life.
  const KINDS = {
    pop: { n: 14, speed: [3, 8], life: [0.35, 0.65], size: [0.32, 0.62], g: -5, drag: 2.6, add: 0.7, shape: 0, grow: 0.4 },
    confetti: { n: 22, speed: [5, 11], life: [0.9, 1.5], size: [0.26, 0.42], g: -9, drag: 1.7, add: 0, shape: 1, grow: 0, multi: true },
    spark: { n: 10, speed: [8, 17], life: [0.18, 0.42], size: [0.16, 0.3], g: -10, drag: 1.2, add: 1, shape: 2, grow: -0.5 },
    shard: { n: 12, speed: [5, 12], life: [0.6, 1.1], size: [0.28, 0.55], g: -14, drag: 0.8, add: 0, shape: 1, grow: -0.3 },
    smoke: { n: 8, speed: [0.6, 2.0], life: [1.0, 1.9], size: [1.1, 2.4], g: 1.1, drag: 1.3, add: 0, shape: 0, grow: 1.6, alpha: 0.42 },
    seal: { n: 44, speed: [15, 19], life: [0.5, 0.75], size: [0.4, 0.75], g: 0, drag: 0.6, add: 1, shape: 0, grow: 0.6, ring: true },
    shower: { n: 30, speed: [3, 8], life: [1.6, 3.0], size: [0.3, 0.55], g: -7, drag: 0.4, add: 0.25, shape: 1, grow: 0, up: true },
  };

  let ready = false;
  let rng = null;
  let gradTex = null;
  const stateDom = { flash: null, bars: null, grainOn: false };

  // ---- shared GLSL ----------------------------------------------------------------------------------------
  const FOG_FADE = [
    '#ifdef USE_FOG',
    '  a *= 1.0 - smoothstep(fogNear, fogFar, fogDepth);',
    '#endif',
  ].join('\n');

  // ---- particles ------------------------------------------------------------------------------------------
  const P = { geo: null, mesh: null, mat: null, n: 0, pos: null, col: null, size: null, life: null, shape: null,
    vel: null, age: null, max: null, size0: null, grow: null, grav: null, drag: null, alpha: null, spin: null };

  const PART_VERT = [
    'attribute vec4 aColor; attribute float aSize; attribute float aLife; attribute float aShape;',
    'uniform float uBend; uniform float uScale;',
    'varying vec4 vColor; varying float vLife; varying float vShape;',
    '#include <fog_pars_vertex>',
    'void main() {',
    '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
    '  mvPosition.y -= uBend * mvPosition.z * mvPosition.z;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  gl_PointSize = clamp(aSize * uScale / max(0.2, -mvPosition.z), 1.0, 256.0);',
    '  vColor = aColor; vLife = aLife; vShape = aShape;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');

  const PART_FRAG = [
    'varying vec4 vColor; varying float vLife; varying float vShape;',
    '#include <fog_pars_fragment>',
    'void main() {',
    '  vec2 c = gl_PointCoord * 2.0 - 1.0;',
    '  float a;',
    '  if (vShape < 5.0) { float r2 = dot(c, c); if (r2 > 1.0) discard; a = (1.0 - r2) * (1.0 - r2); }',
    '  else if (vShape < 15.0) {',
    '    float sp = fract(vShape) * 6.2831853;',
    '    vec2 q = mat2(cos(sp), -sin(sp), sin(sp), cos(sp)) * c;',
    '    q.y *= 1.6;',
    '    if (max(abs(q.x), abs(q.y)) > 0.62) discard;',
    '    a = 1.0;',
    '  } else {',
    '    float k = abs(c.x) * abs(c.y);',
    '    float r = length(c);',
    '    a = max(0.0, 1.0 - r) * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.05, k)));',
    '    if (a < 0.01) discard;',
    '  }',
    '  a *= clamp(vLife * 3.5, 0.0, 1.0);',
    FOG_FADE,
    '  gl_FragColor = vec4(vColor.rgb, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '  float add = fract(vColor.a);',
    '  float op = vColor.a - add;',
    '  gl_FragColor = vec4(gl_FragColor.rgb * a * (op / 64.0), a * (op / 64.0) * (1.0 - add));',
    '}',
  ].join('\n');

  function buildParticles(root) {
    const n = MAX_PARTICLES;
    P.pos = new Float32Array(n * 3); P.col = new Float32Array(n * 4); P.size = new Float32Array(n);
    P.life = new Float32Array(n); P.shape = new Float32Array(n);
    P.vel = new Float32Array(n * 3); P.age = new Float32Array(n); P.max = new Float32Array(n); P.size0 = new Float32Array(n);
    P.grow = new Float32Array(n); P.grav = new Float32Array(n); P.drag = new Float32Array(n); P.spin = new Float32Array(n);
    const g = P.geo = new THREE.BufferGeometry();
    const attr = (arr, k) => { const a = new THREE.BufferAttribute(arr, k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', attr(P.pos, 3));
    g.setAttribute('aColor', attr(P.col, 4));
    g.setAttribute('aSize', attr(P.size, 1));
    g.setAttribute('aLife', attr(P.life, 1));
    g.setAttribute('aShape', attr(P.shape, 1));
    g.setDrawRange(0, 0);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    P.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 } }]),
      vertexShader: PART_VERT, fragmentShader: PART_FRAG, fog: true, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    P.mat.uniforms.uBend = PF.render.bendUniform;
    P.mesh = new THREE.Points(g, P.mat);
    P.mesh.name = 'fx:particles';
    P.mesh.frustumCulled = false;
    P.mesh.renderOrder = 20;
    root.add(P.mesh);
  }

  function budget(kind) { return PF.render.tier()[kind]; }

  const tmpCol = { r: 1, g: 1, b: 1 };
  function spawnParticle(x, y, z, vx, vy, vz, k, cr, cg, cb, opacity) {
    if (P.n >= Math.min(MAX_PARTICLES, budget('particles'))) return;
    const i = P.n++;
    P.pos[3 * i] = x; P.pos[3 * i + 1] = y; P.pos[3 * i + 2] = z;
    P.vel[3 * i] = vx; P.vel[3 * i + 1] = vy; P.vel[3 * i + 2] = vz;
    P.col[4 * i] = cr; P.col[4 * i + 1] = cg; P.col[4 * i + 2] = cb;
    // .a packs the opacity (x64, integer part) and the additive share (fraction)
    P.col[4 * i + 3] = Math.round(PF.util.clamp(opacity, 0, 1) * 64) + Math.min(0.999, k.add);
    P.age[i] = 0;
    P.max[i] = rng.range(k.life[0], k.life[1]);
    P.size0[i] = rng.range(k.size[0], k.size[1]);
    P.size[i] = P.size0[i];
    P.grow[i] = k.grow;
    P.grav[i] = k.g;
    P.drag[i] = k.drag;
    P.spin[i] = k.shape === 1 ? rng.range(-3, 3) : 0;
    P.shape[i] = k.shape === 1 ? 10 + rng.next() * 0.999 : k.shape * 10;   // 0 glow, 10.x paper (x = spin), 20 sparkle
    P.life[i] = 1;
  }

  function killParticle(i) {
    const j = --P.n;
    if (i === j) return;
    P.pos[3 * i] = P.pos[3 * j]; P.pos[3 * i + 1] = P.pos[3 * j + 1]; P.pos[3 * i + 2] = P.pos[3 * j + 2];
    P.vel[3 * i] = P.vel[3 * j]; P.vel[3 * i + 1] = P.vel[3 * j + 1]; P.vel[3 * i + 2] = P.vel[3 * j + 2];
    for (let c = 0; c < 4; c++) P.col[4 * i + c] = P.col[4 * j + c];
    P.age[i] = P.age[j]; P.max[i] = P.max[j]; P.size0[i] = P.size0[j]; P.size[i] = P.size[j]; P.grow[i] = P.grow[j];
    P.grav[i] = P.grav[j]; P.drag[i] = P.drag[j]; P.spin[i] = P.spin[j]; P.shape[i] = P.shape[j]; P.life[i] = P.life[j];
  }

  function updateParticles(dt) {
    for (let i = P.n - 1; i >= 0; i--) {
      P.age[i] += dt;
      const t = P.age[i] / P.max[i];
      if (t >= 1) { killParticle(i); continue; }
      const damp = Math.exp(-P.drag[i] * dt);
      P.vel[3 * i] *= damp; P.vel[3 * i + 1] = P.vel[3 * i + 1] * damp + P.grav[i] * dt; P.vel[3 * i + 2] *= damp;
      P.pos[3 * i] += P.vel[3 * i] * dt; P.pos[3 * i + 1] += P.vel[3 * i + 1] * dt; P.pos[3 * i + 2] += P.vel[3 * i + 2] * dt;
      P.size[i] = P.size0[i] * Math.max(0.05, 1 + P.grow[i] * t);
      P.life[i] = 1 - t;
      if (P.spin[i] !== 0) { const f = (((P.shape[i] - 10) + P.spin[i] * dt * 0.159) % 1 + 1) % 1; P.shape[i] = 10 + f * 0.999; }
    }
    const g = P.geo;
    g.setDrawRange(0, P.n);
    if (P.n > 0) {
      for (const name of ['position', 'aColor', 'aSize', 'aLife', 'aShape']) {
        const a = g.attributes[name];
        a.updateRange.offset = 0;
        a.updateRange.count = P.n * a.itemSize;
        a.needsUpdate = true;
      }
    }
  }

  let multiColors = null;
  function burst(worldPos, kind, n, colorHex) {
    if (!ready || !worldPos) return;
    const k = KINDS[kind] || KINDS.pop;
    const count = Math.max(0, Math.min(400, n === undefined || n === null ? k.n : n | 0));
    const base = PF.tmp.c[3];
    if (colorHex) PF.colorInto(colorHex, base);
    else if (kind === 'seal') PF.colorInto(PF.data.constants.seal, base);
    else if (kind === 'smoke') PF.colorInto('#d9d4cc', base);
    else if (kind === 'pop') PF.colorInto(PF.data.constants.bugShell, base);
    else PF.colorInto(PF.data.constants.star, base);
    const bright = k.add > 0.5 ? 1.6 : 1.0;
    for (let i = 0; i < count; i++) {
      let dx, dy, dz;
      if (k.ring) { const a = (i / Math.max(1, count)) * Math.PI * 2; dx = Math.cos(a); dy = rng.range(-0.15, 0.15); dz = Math.sin(a); } else {
        // uniform on the sphere, biased up for showers
        const u = rng.range(-1, 1), a = rng.range(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
        dx = r * Math.cos(a); dy = k.up ? Math.abs(u) * 0.8 + 0.4 : u; dz = r * Math.sin(a);
      }
      const sp = rng.range(k.speed[0], k.speed[1]);
      let cr = base.r, cg = base.g, cb = base.b;
      if (k.multi && multiColors) { const c = multiColors[rng.int(0, multiColors.length - 1)]; cr = c.r; cg = c.g; cb = c.b; }
      const j = 1 + rng.range(-0.08, 0.08);
      tmpCol.r = cr * j * bright; tmpCol.g = cg * j * bright; tmpCol.b = cb * j * bright;
      spawnParticle(worldPos.x, worldPos.y, worldPos.z, dx * sp, dy * sp, dz * sp, k, tmpCol.r, tmpCol.g, tmpCol.b, k.alpha || 1);
    }
  }

  // ---- halos: one instanced, camera-facing, additive quad set ---------------------------------------------
  const H = { mesh: null, mat: null, live: [] };
  const HALO_VERT = [
    'uniform float uBend;',
    'varying vec2 vUv; varying vec3 vCol;',
    '#include <fog_pars_vertex>',
    'void main() {',
    '  vUv = uv;',
    '  vCol = instanceColor;',
    '  vec4 mvPosition = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);',
    '  float size = length(instanceMatrix[0].xyz);',
    '  mvPosition.xy += position.xy * size * 2.0;',
    '  mvPosition.y -= uBend * mvPosition.z * mvPosition.z;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');
  const HALO_FRAG = [
    'uniform sampler2D uMap;',
    'varying vec2 vUv; varying vec3 vCol;',
    '#include <fog_pars_fragment>',
    'void main() {',
    '  float a = texture2D(uMap, vUv).a;',
    '  a = a * a;',
    FOG_FADE,
    '  gl_FragColor = vec4(vCol * a, 1.0);',
    '  #include <encodings_fragment>',
    '}',
  ].join('\n');

  function buildHalos(root) {
    H.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null } }]),
      vertexShader: HALO_VERT, fragmentShader: HALO_FRAG, fog: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    H.mat.uniforms.uMap.value = gradTex;
    H.mat.uniforms.uBend = PF.render.bendUniform;
    const geo = new THREE.PlaneGeometry(1, 1);
    H.mesh = new THREE.InstancedMesh(geo, H.mat, MAX_HALOS);
    H.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_HALOS * 3), 3);
    H.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    H.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    H.mesh.count = 0;
    H.mesh.visible = false;
    H.mesh.frustumCulled = false;
    H.mesh.renderOrder = 30;
    H.mesh.name = 'fx:halos';
    root.add(H.mesh);
  }

  const deadHandle = () => ({ remove() {}, set() { return this; }, follow() { return this; }, visible: false, alive: false });

  function halo(add, worldPos, size, colorHex) {
    if (!ready || H.live.length >= Math.min(MAX_HALOS, budget('halos'))) return deadHandle();
    const follow = add && add.isObject3D ? add : null;
    const h = {
      alive: true, visible: true, follow: null, pos: new THREE.Vector3(), size: Number(size) || 4,
      color: new THREE.Color(1, 1, 1), intensity: 1,
      set(o) {
        if (!o) return h;
        if (o.pos) h.pos.copy(o.pos);
        if (o.size !== undefined) h.size = Number(o.size) || h.size;
        if (o.color) PF.colorInto(o.color, h.color);
        if (o.intensity !== undefined) h.intensity = Math.max(0, Number(o.intensity) || 0);
        if (o.visible !== undefined) h.visible = !!o.visible;
        return h;
      },
      remove() {
        if (!h.alive) return;
        h.alive = false;
        const k = H.live.indexOf(h);
        if (k >= 0) H.live.splice(k, 1);
      },
    };
    h.follow = function (obj) { h.followObj = obj && obj.isObject3D ? obj : null; return h; };
    h.followObj = follow;
    if (worldPos) h.pos.copy(worldPos);
    PF.colorInto(colorHex || PF.data.constants.cursorGlow, h.color);
    H.live.push(h);
    return h;
  }

  function updateHalos() {
    let n = 0;
    const max = Math.min(MAX_HALOS, budget('halos'));
    const arr = H.mesh.instanceMatrix.array;
    const carr = H.mesh.instanceColor.array;
    const wp = PF.tmp.v3[6];
    for (let i = 0; i < H.live.length && n < max; i++) {
      const h = H.live[i];
      if (!h.visible || h.intensity <= 0) continue;
      if (h.followObj) { h.followObj.updateWorldMatrix(true, false); wp.copy(h.pos).applyMatrix4(h.followObj.matrixWorld); } else wp.copy(h.pos);
      const o = n * 16;
      arr[o] = h.size; arr[o + 1] = 0; arr[o + 2] = 0; arr[o + 3] = 0;
      arr[o + 4] = 0; arr[o + 5] = h.size; arr[o + 6] = 0; arr[o + 7] = 0;
      arr[o + 8] = 0; arr[o + 9] = 0; arr[o + 10] = h.size; arr[o + 11] = 0;
      arr[o + 12] = wp.x; arr[o + 13] = wp.y; arr[o + 14] = wp.z; arr[o + 15] = 1;
      carr[3 * n] = h.color.r * h.intensity; carr[3 * n + 1] = h.color.g * h.intensity; carr[3 * n + 2] = h.color.b * h.intensity;
      n++;
    }
    H.mesh.count = n;
    H.mesh.visible = n > 0;
    if (n > 0) { H.mesh.instanceMatrix.needsUpdate = true; H.mesh.instanceColor.needsUpdate = true; }
  }

  // ---- the trail: two 64-segment ribbons from the wingtip sockets --------------------------------------------
  const T = { mesh: null, mat: null, geo: null, pos: null, alpha: null, samples: [null, null], head: [0, 0], count: [0, 0],
    sockets: [null, null], model: null, color: null, boost: 0, on: false };
  const TRAIL_VERT = [
    'attribute float aAlpha;',
    'uniform float uBend;',
    'varying float vAlpha;',
    '#include <fog_pars_vertex>',
    'void main() {',
    '  vAlpha = aAlpha;',
    '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
    '  mvPosition.y -= uBend * mvPosition.z * mvPosition.z;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');
  const TRAIL_FRAG = [
    'uniform vec3 uColor; uniform float uAdd;',
    'varying float vAlpha;',
    '#include <fog_pars_fragment>',
    'void main() {',
    '  float a = vAlpha;',
    FOG_FADE,
    '  gl_FragColor = vec4(uColor, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - uAdd));',
    '}',
  ].join('\n');

  function buildTrail(root) {
    const verts = 2 * (TRAIL_SEG + 1) * 2;
    T.pos = new Float32Array(verts * 3);
    T.alpha = new Float32Array(verts);
    const idx = [];
    for (let side = 0; side < 2; side++) {
      const b = side * (TRAIL_SEG + 1) * 2;
      for (let i = 0; i < TRAIL_SEG; i++) {
        const a0 = b + 2 * i, a1 = a0 + 1, c0 = a0 + 2, c1 = a0 + 3;
        idx.push(a0, c0, a1, a1, c0, c1);
      }
    }
    const g = T.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(T.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(T.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    T.color = new THREE.Color(1, 1, 1);
    T.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: T.color }, uAdd: { value: 0.35 } }]),
      vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, fog: true, transparent: true, depthWrite: false,
      side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    T.mat.uniforms.uColor.value = T.color;
    T.mat.uniforms.uBend = PF.render.bendUniform;
    T.mesh = new THREE.Mesh(g, T.mat);
    T.mesh.name = 'fx:trail';
    T.mesh.frustumCulled = false;
    T.mesh.renderOrder = 25;
    T.mesh.visible = false;
    root.add(T.mesh);
    for (let s = 0; s < 2; s++) {
      T.samples[s] = [];
      for (let i = 0; i <= TRAIL_SEG; i++) T.samples[s].push(new THREE.Vector3());
    }
    setTrailColor(PF.data.guns && PF.data.guns.spec ? PF.data.guns.spec.color : PF.data.constants.gliderPaper);
  }

  function setTrailColor(hex) { if (T.color && hex) PF.colorInto(hex, T.color); }
  function resetTrail() { T.count[0] = T.count[1] = 0; }

  function socketPos(side, out) {
    const model = PF.player && PF.player.model;
    if (!model) return null;
    if (T.model !== model) { T.model = model; T.sockets[0] = T.sockets[1] = null; }
    const name = side ? 'socket_trail_r' : 'socket_trail_l';
    if (!T.sockets[side] || !T.sockets[side].parent) T.sockets[side] = model.getObjectByName(name) || null;
    model.updateWorldMatrix(true, true);
    if (T.sockets[side]) return T.sockets[side].getWorldPosition(out);
    // no socket (fallback glider): the wingtips are 0.75 m either side of the nose axis, a little aft
    out.set(side ? 0.75 : -0.75, 0, 0.25).applyMatrix4(model.matrixWorld);
    return out;
  }

  function updateTrail(dt, cam) {
    const ph = PF.phase;
    const show = PF.boot.isSimPhase(ph) || ph === 'pause' || ph === 'failed';
    if (!show || !PF.player || !PF.player.model) { T.mesh.visible = false; resetTrail(); return; }
    T.boost = PF.util.damp(T.boost, PF.player.boosting ? 1 : 0, 8, dt);
    const p = PF.tmp.v3[0], side = PF.tmp.v3[1], tan = PF.tmp.v3[2], toCam = PF.tmp.v3[3];
    let drew = false;
    for (let s = 0; s < 2; s++) {
      if (!socketPos(s, p)) continue;
      const S = T.samples[s];
      if (T.count[s] > 0 && S[T.head[s]].distanceToSquared(p) > 400) T.count[s] = 0;   // a teleport: start over
      if (T.count[s] === 0) { T.head[s] = 0; S[0].copy(p); T.count[s] = 1; }
      const prev = S[(T.head[s] + 1) % (TRAIL_SEG + 1)];
      if (T.count[s] === 1 || S[T.head[s]].distanceTo(T.count[s] > 1 ? prev : S[T.head[s]]) >= TRAIL_STEP) {
        T.head[s] = (T.head[s] + TRAIL_SEG) % (TRAIL_SEG + 1);   // push: the head moves back one slot
        T.count[s] = Math.min(TRAIL_SEG + 1, T.count[s] + 1);
      }
      S[T.head[s]].copy(p);
      // build the strip from the head backwards, resampled by arc length (so its length does not depend on the
      // frame rate) and camera facing
      const base = s * (TRAIL_SEG + 1) * 2;
      const n = T.count[s];
      const halfW = 0.06 * (1 + 0.8 * T.boost);
      const maxLen = TRAIL_LEN * (1 + 0.6 * T.boost);
      let seg = 0, segStart = 0;   // the polyline segment [seg, seg + 1] and the arc length at its start
      const at = (k) => S[(T.head[s] + Math.min(k, n - 1)) % (TRAIL_SEG + 1)];
      for (let i = 0; i <= TRAIL_SEG; i++) {
        const want = (i / TRAIL_SEG) * maxLen;
        let segLen = n > 1 ? at(seg).distanceTo(at(seg + 1)) : 0;
        while (seg < n - 2 && segStart + segLen < want) { segStart += segLen; seg++; segLen = at(seg).distanceTo(at(seg + 1)); }
        const f = segLen > 1e-6 ? PF.util.clamp((want - segStart) / segLen, 0, 1) : 0;
        p.copy(at(seg)).lerp(at(seg + 1), f);
        const reached = n > 1 && segStart + segLen >= want - 1e-6 ? 1 : 0;
        tan.subVectors(at(seg), at(seg + 1));
        if (tan.lengthSq() < 1e-8) tan.set(0, 0, 1);
        toCam.subVectors(cam.position, p);
        side.crossVectors(tan, toCam).normalize();
        const u = i / TRAIL_SEG;
        const w = halfW * (1 - u * 0.85);
        const v = base + 2 * i;
        T.pos[3 * v] = p.x + side.x * w; T.pos[3 * v + 1] = p.y + side.y * w; T.pos[3 * v + 2] = p.z + side.z * w;
        T.pos[3 * v + 3] = p.x - side.x * w; T.pos[3 * v + 4] = p.y - side.y * w; T.pos[3 * v + 5] = p.z - side.z * w;
        // fade out toward the lens so the ribbon never streaks across the bottom of the screen
        const near = PF.util.smoothstep(3.0, 7.0, Math.sqrt(toCam.lengthSq()));
        const a = reached * near * Math.pow(1 - u, 1.8) * (0.5 + 0.4 * T.boost) * Math.min(1, i / 2 + 0.25);
        T.alpha[v] = a; T.alpha[v + 1] = a;
      }
      drew = true;
    }
    T.mesh.visible = drew;
    if (drew) { T.geo.attributes.position.needsUpdate = true; T.geo.attributes.aAlpha.needsUpdate = true; }
  }

  // ---- the blob shadow ------------------------------------------------------------------------------------------
  const B = { mesh: null, mat: null };
  function buildShadow(root) {
    B.mat = PF.render.bend(new THREE.MeshBasicMaterial({
      map: gradTex, color: PF.color('#0b1416'), transparent: true, opacity: 0.4, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
    }));
    B.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), B.mat);
    B.mesh.name = 'fx:shadow';
    B.mesh.matrixAutoUpdate = false;
    B.mesh.visible = false;
    B.mesh.renderOrder = 5;
    root.add(B.mesh);
  }
  function updateShadow() {
    const ph = PF.phase;
    const pl = PF.player;
    const show = pl && (PF.boot.isSimPhase(ph) || ph === 'pause' || ph === 'failed');
    B.mesh.visible = !!show;
    if (!show) return;
    const y = Math.max(0, pl.y || 0);
    const size = 2.6 * (1 + y * 0.07);
    const x = PF.util.clamp(pl.x || 0, PF.cfg.corridor.xMin, PF.cfg.corridor.xMax);
    PF.path.matrixAt(pl.s, x, 0.06, B.mesh.matrix, { scale: PF.tmp.v3[4].set(size, 1, size * 1.25) });
    B.mesh.matrixWorldNeedsUpdate = true;
    B.mat.opacity = 0.42 * (1 - PF.util.smoothstep(2, 14, y)) + 0.08;
  }

  // ---- labels: one canvas atlas with LRU cells and instanced billboards ---------------------------------------
  const LB = { canvas: null, ctx: null, tex: null, cols: 0, rows: 0, cells: null, entries: new Map(), live: [], mesh: null,
    geo: null, aPos: null, aRect: null, aSize: null, aCol: null, dirty: false, lastUpload: 0, tick: 0, warned: false,
    gen: 0, misses: 0, liveCells: 0, peakCells: 0 };   // gen: bumped on every release (an entry-less label retries then)
  const LABEL_VERT = [
    'attribute vec3 aPos; attribute vec4 aRect; attribute vec3 aSize; attribute vec4 aCol;',
    'uniform float uBend;',
    'varying vec2 vUv; varying vec4 vCol;',
    '#include <fog_pars_vertex>',
    'void main() {',
    '  vUv = vec2(aRect.x + uv.x * aRect.z, aRect.y + uv.y * aRect.w);',
    '  vCol = aCol;',
    '  vec4 mvPosition = modelViewMatrix * vec4(aPos, 1.0);',
    '  mvPosition.y -= uBend * mvPosition.z * mvPosition.z;',
    // a label whose centre is on screen is slid in to stay whole (portrait phones cut off the roadside name tags);
    // past the edge it slides out with its centre, so nothing pops
    '  vec4 cc = projectionMatrix * mvPosition;',
    '  float pw = cc.w > 1e-3 ? projectionMatrix[0][0] / cc.w : 0.0;',
    // a label close to the camera never grows past about 7.5% of the screen height (solar's planet names
    // swung across the whole view as the glider passed them): far off it keeps its world size, close up it
    // is capped, so it reads at a distance and stays a tag up close
    '  float ph0 = cc.w > 1e-3 ? projectionMatrix[1][1] / cc.w : 0.0;',
    '  float hh0 = 0.5 * aSize.y * aSize.z * ph0;',
    '  float sz = aSize.z * (hh0 > 0.075 ? 0.075 / hh0 : 1.0);',
    '  float hw = 0.5 * aSize.x * sz * pw;',
    // (one wider than the screen keeps its first words in view)
    '  if (pw > 0.0) {',
    '    float cx = cc.x / cc.w, lo = hw - 0.97, hi = max(0.97 - hw, lo);',
    '    float k = 1.0 - clamp((abs(cx) - 1.0) / max(hw, 1e-3), 0.0, 1.0);',
    '    mvPosition.x += (clamp(cx, lo, hi) - cx) * k / pw;',
    // the same at the top: a tall label high above the road (lean-svm's section names) slides down to stay
    // whole and clear of the HUD's top band, then slides out with its centre once that leaves the screen
    '    float ph = ph0, hh = 0.5 * aSize.y * sz * ph;',
    '    float cy = cc.y / cc.w, top = 0.80 - hh;',
    '    float ky = 1.0 - clamp((cy - 1.0) / max(hh, 1e-3), 0.0, 1.0);',
    // only tag-sized labels: a big label you are about to fly under keeps leaving over the top as before
    '    ky *= 1.0 - clamp((hh0 - 0.08) / 0.08, 0.0, 1.0);',
    '    if (cy > top) mvPosition.y += (top - cy) * ky / ph;',
    '  }',
    '  mvPosition.xy += position.xy * aSize.xy * sz;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');
  const LABEL_FRAG = [
    'uniform sampler2D uMap;',
    'varying vec2 vUv; varying vec4 vCol;',
    '#include <fog_pars_fragment>',
    'void main() {',
    '  vec4 t = texture2D(uMap, vUv);',
    '  if (t.a < 0.5) discard;',
    '  gl_FragColor = vec4(mix(t.rgb, vCol.rgb * t.rgb, vCol.a), 1.0);',
    '  #include <fog_fragment>',
    '}',
  ].join('\n');

  function buildLabels(root) {
    const size = PF.render.tier().atlas || [2048, 1024];
    const c = LB.canvas = document.createElement('canvas');
    c.width = size[0]; c.height = size[1];
    LB.ctx = c.getContext('2d');
    LB.cols = Math.floor(c.width / CELL_W); LB.rows = Math.floor(c.height / CELL_H);
    LB.cells = new Array(LB.cols * LB.rows).fill(null);
    LB.tex = new THREE.CanvasTexture(c);
    LB.tex.encoding = THREE.sRGBEncoding;
    LB.tex.generateMipmaps = false;
    LB.tex.minFilter = THREE.LinearFilter;
    LB.tex.magFilter = THREE.LinearFilter;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = LB.geo = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    g.setAttribute('uv', base.attributes.uv);
    const inst = (k) => new THREE.InstancedBufferAttribute(new Float32Array(MAX_LABELS * k), k).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', LB.aPos = inst(3));
    g.setAttribute('aRect', LB.aRect = inst(4));
    g.setAttribute('aSize', LB.aSize = inst(3));
    g.setAttribute('aCol', LB.aCol = inst(4));
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null } }]),
      vertexShader: LABEL_VERT, fragmentShader: LABEL_FRAG, fog: true, transparent: false, side: THREE.DoubleSide,
    });
    mat.uniforms.uMap.value = LB.tex;
    mat.uniforms.uBend = PF.render.bendUniform;
    LB.mesh = new THREE.Mesh(g, mat);
    LB.mesh.name = 'fx:labels';
    LB.mesh.frustumCulled = false;
    LB.mesh.visible = false;
    LB.mesh.renderOrder = 15;
    root.add(LB.mesh);
  }

  const FONTS = {
    ui: '700 34px "Atkinson Hyperlegible", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    mono: '700 32px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace',
    title: '700 36px "Space Grotesk", system-ui, sans-serif',
  };

  // Finds k adjacent cells in one row. A free run anywhere wins; else the run whose cells are free or held only by
  // unreferenced entries (refs 0, cached text no label shows) is cleared, choosing the one whose most recently used
  // victim is oldest (then the fewest victims), so only what the new text needs is evicted. null only when every
  // run of k holds a referenced entry. (Evicting the oldest half of the cache and giving up after a second pass
  // left the atlas "full" with whole rows idle: the freed cells were scattered, and the second eviction was never
  // retried; GAME_DESIGN 17.7's Low atlas, 4 x 16 cells, filled within one run.)
  function allocCells(k) {
    const C = LB.cols;
    for (let r = 0; r < LB.rows; r++) {
      let run = 0;
      for (let c = 0; c < C; c++) {
        run = LB.cells[r * C + c] ? 0 : run + 1;
        if (run === k) return { r, c: c - k + 1 };
      }
    }
    let best = null, bestAge = Infinity, bestN = Infinity;
    const seen = [];
    for (let r = 0; r < LB.rows; r++) {
      for (let c = 0; c + k <= C; c++) {
        seen.length = 0;
        let age = -1, ok = true;
        for (let i = 0; i < k && ok; i++) {
          const e = LB.cells[r * C + c + i];
          if (!e) continue;
          if (e.refs > 0) ok = false;
          else if (seen.indexOf(e) < 0) { seen.push(e); if (e.used > age) age = e.used; }
        }
        if (ok && (age < bestAge || (age === bestAge && seen.length < bestN))) { best = { r, c, victims: seen.slice() }; bestAge = age; bestN = seen.length; }
      }
    }
    if (!best) return null;
    for (const e of best.victims) freeEntry(e);
    return { r: best.r, c: best.c };
  }
  function freeEntry(e) {
    for (let i = 0; i < e.k; i++) LB.cells[e.r * LB.cols + e.c + i] = null;
    LB.entries.delete(e.key);
  }

  function drawEntry(e, text, style, font) {
    const ctx = LB.ctx;
    const x0 = e.c * CELL_W, y0 = e.r * CELL_H, w = e.k * CELL_W;
    ctx.clearRect(x0, y0, w, CELL_H);
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const tw = Math.min(w - 28, ctx.measureText(text).width);
    const cx = x0 + w / 2, cy = y0 + CELL_H / 2 + 1;
    if (style === 'tag') {
      const pw = tw + 30, ph = CELL_H - 10, px = cx - pw / 2, py = y0 + 5, rr = 12;
      ctx.beginPath();
      ctx.moveTo(px + rr, py); ctx.arcTo(px + pw, py, px + pw, py + ph, rr); ctx.arcTo(px + pw, py + ph, px, py + ph, rr);
      ctx.arcTo(px, py + ph, px, py, rr); ctx.arcTo(px, py, px + pw, py, rr); ctx.closePath();
      ctx.fillStyle = '#fbf7ee'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#3a3632'; ctx.stroke();
      ctx.fillStyle = '#2b2826';
      ctx.fillText(text, cx, cy, w - 28);
      e.aspect = pw / ph; e.u0 = px; e.v0 = py; e.uw = pw; e.vh = ph;
    } else {
      ctx.lineJoin = 'round'; ctx.lineWidth = 7;
      ctx.strokeStyle = style === 'glow' ? '#1d1a18' : '#fbf7ee';
      ctx.strokeText(text, cx, cy, w - 28);
      ctx.fillStyle = style === 'glow' ? '#fff6d8' : '#2b2826';
      ctx.fillText(text, cx, cy, w - 28);
      const pw = tw + 16;
      e.aspect = pw / (CELL_H - 8); e.u0 = cx - pw / 2; e.v0 = y0 + 4; e.uw = pw; e.vh = CELL_H - 8;
    }
    LB.dirty = true;
  }

  function acquireEntry(text, style, fontKey) {
    const key = style + '|' + fontKey + '|' + text;
    let e = LB.entries.get(key);
    if (!e) {
      const font = FONTS[fontKey] || FONTS.ui;
      LB.ctx.font = font;
      const need = LB.ctx.measureText(text).width + (style === 'tag' ? 60 : 40);
      const k = Math.max(1, Math.min(LB.cols, Math.ceil(need / CELL_W)));
      const at = allocCells(k);
      if (!at) return null;
      e = { key, r: at.r, c: at.c, k, refs: 0, used: 0, aspect: 4, u0: 0, v0: 0, uw: 1, vh: 1 };
      for (let i = 0; i < k; i++) LB.cells[at.r * LB.cols + at.c + i] = e;
      LB.entries.set(key, e);
      drawEntry(e, text, style, font);
    }
    if (++e.refs === 1) { LB.liveCells += e.k; if (LB.liveCells > LB.peakCells) LB.peakCells = LB.liveCells; }
    e.used = ++LB.tick;
    return e;
  }
  // a handle's entry; when even eviction finds no room (every run holds text a live label shows), the label waits
  // and retries after the next release (updateLabels), and the warning is given once
  function acquire(h) {
    const e = acquireEntry(h.text, h.style, h.font);
    h.tryGen = LB.gen;
    if (!e) {
      LB.misses++;
      if (!LB.warned) { LB.warned = true; console.warn('PF.fx.label: the label atlas is full'); }
    }
    return e;
  }
  function releaseEntry(e) { if (e) { if (--e.refs === 0) LB.liveCells -= e.k; e.used = ++LB.tick; LB.gen++; } }

  // label(text, opts): opts { pos: Vector3 (copied) | s, x, y (path space), follow: Object3D (pos is then local),
  // size: height in metres (1.6), style: 'tag' (paper plate, default) | 'ink' | 'glow', font: 'ui' | 'mono' | 'title',
  // color: hex tint (multiplies the label), visible, life: seconds of game time (then it shrinks away and is
  // removed), rise: m/s upward drift }. Returns a handle { set(opts), remove(), visible, alive }; remove() is
  // harmless on a label that is already gone.
  function label(text, opts) {
    if (!ready) return deadHandle();
    const o = opts || {};
    const h = {
      alive: true, visible: o.visible !== false, text: String(text === undefined || text === null ? '' : text),
      style: o.style || 'tag', font: o.font || 'ui', size: Number(o.size) || 1.6, pos: new THREE.Vector3(), path: null,
      followObj: o.follow && o.follow.isObject3D ? o.follow : null, tint: null, entry: null, born: clockT,
      bornT: PF.time.t, life: Number(o.life) > 0 ? Number(o.life) : 0, rise: Number(o.rise) || 0,
      set(p) {
        if (!p) return h;
        if (p.text !== undefined && String(p.text) !== h.text) { h.text = String(p.text); releaseEntry(h.entry); h.entry = h.text && h.alive ? acquire(h) : null; }
        if (p.pos) { h.pos.copy(p.pos); h.path = null; }
        if (p.s !== undefined) h.path = { s: Number(p.s) || 0, x: Number(p.x) || 0, y: Number(p.y) || 0 };
        if (p.size !== undefined) h.size = Number(p.size) || h.size;
        if (p.visible !== undefined) { if (p.visible && !h.visible) h.born = clockT; h.visible = !!p.visible; }
        if (p.color !== undefined) h.tint = p.color ? PF.color(p.color) : null;
        return h;
      },
      remove() {
        if (!h.alive) return;
        h.alive = false;
        releaseEntry(h.entry);
        h.entry = null;
        const k = LB.live.indexOf(h);
        if (k >= 0) LB.live.splice(k, 1);
      },
    };
    if (o.pos) h.pos.copy(o.pos);
    else if (o.s !== undefined) h.path = { s: Number(o.s) || 0, x: Number(o.x) || 0, y: Number(o.y) || 0 };
    if (o.color) h.tint = PF.color(o.color);
    h.entry = h.text ? acquire(h) : null;
    LB.live.push(h);
    return h;
  }

  function updateLabels(cam) {
    let n = 0;
    const W = LB.canvas.width, Hh = LB.canvas.height;
    const wp = PF.tmp.v3[5];
    for (let i = 0; i < LB.live.length; i++) {
      const h = LB.live[i];
      // a timed label ends on time even while hidden, far away or past the draw cap (it held its cells for good)
      const age = PF.time.t - h.bornT;
      if (h.life > 0 && age >= h.life) { h.remove(); i--; continue; }
      if (!h.visible || n >= MAX_LABELS) continue;
      if (!h.entry) { if (!h.text || h.tryGen === LB.gen) continue; h.entry = acquire(h); if (!h.entry) continue; }
      if (h.followObj) { h.followObj.updateWorldMatrix(true, false); wp.copy(h.pos).applyMatrix4(h.followObj.matrixWorld); } else if (h.path) PF.path.toWorld(h.path.s, h.path.x, h.path.y, wp);
      else wp.copy(h.pos);
      if (wp.distanceToSquared(cam.position) > 2600 * 2600 && cam.far <= 3000) continue;
      const e = h.entry;
      e.used = ++LB.tick;
      if (h.rise) wp.y += h.rise * Math.max(0, age);
      const bloom = PF.util.smoothstep(0, 0.28, clockT - h.born);
      const fadeOut = h.life > 0 ? 1 - PF.util.smoothstep(h.life - 0.2, h.life, age) : 1;
      const s = h.size * (0.6 + 0.4 * bloom) * (bloom > 0 ? 1 : 0) * fadeOut;
      LB.aPos.array[3 * n] = wp.x; LB.aPos.array[3 * n + 1] = wp.y; LB.aPos.array[3 * n + 2] = wp.z;
      // the canvas is not flipped in the atlas texture lookups below: v grows downward in the canvas
      LB.aRect.array[4 * n] = e.u0 / W;
      LB.aRect.array[4 * n + 1] = 1 - (e.v0 + e.vh) / Hh;
      LB.aRect.array[4 * n + 2] = e.uw / W;
      LB.aRect.array[4 * n + 3] = e.vh / Hh;
      LB.aSize.array[3 * n] = e.aspect; LB.aSize.array[3 * n + 1] = 1; LB.aSize.array[3 * n + 2] = s;
      const t = h.tint;
      LB.aCol.array[4 * n] = t ? t.r : 1; LB.aCol.array[4 * n + 1] = t ? t.g : 1; LB.aCol.array[4 * n + 2] = t ? t.b : 1; LB.aCol.array[4 * n + 3] = t ? 1 : 0;
      n++;
    }
    LB.geo.instanceCount = n;
    LB.mesh.visible = n > 0;
    if (n > 0) for (const a of [LB.aPos, LB.aRect, LB.aSize, LB.aCol]) a.needsUpdate = true;
    // upload the atlas at most four times a second
    if (LB.dirty && clockT - LB.lastUpload > 0.25) { LB.tex.needsUpdate = true; LB.dirty = false; LB.lastUpload = clockT; }
  }

  // Timed labels (score pops) belong to a moment of the run: a restart sets PF.time.t back to 0, so their age would
  // go negative and they would ride the glider into the new run until its clock caught up. Labels with an owner
  // (segments, landmarks) are released by that owner's reset.
  function dropTimedLabels() {
    for (let i = LB.live.length - 1; i >= 0; i--) if (LB.live[i].life > 0) LB.live[i].remove();
  }

  // ---- DOM screen effects -------------------------------------------------------------------------------------
  const FX = { kind: null, t0: 0, dur: 0, peak: 0, color: '', lastFlash: -10, jitter: 0, fade: 0, fadeColor: '' };
  function domInit() {
    const ui = document.getElementById('pf-ui');
    if (!ui) return;
    const el = document.createElement('div');
    el.id = 'pf-fx-flash';
    el.setAttribute('aria-hidden', 'true');
    Object.assign(el.style, { position: 'fixed', left: '0', top: '0', right: '0', bottom: '0', pointerEvents: 'none', opacity: '0', zIndex: '0' });
    ui.insertBefore(el, ui.firstChild);
    stateDom.flash = el;
    const bars = document.createElement('div');
    bars.id = 'pf-fx-glitch';
    bars.setAttribute('aria-hidden', 'true');
    Object.assign(bars.style, { position: 'fixed', left: '0', top: '0', right: '0', bottom: '0', pointerEvents: 'none', opacity: '0', zIndex: '0',
      backgroundImage: 'repeating-linear-gradient(0deg, rgba(255,90,78,0.0) 0px, rgba(255,90,78,0.0) 9px, rgba(255,90,78,0.55) 10px, rgba(127,224,216,0.35) 12px, rgba(255,90,78,0.0) 13px)',
      mixBlendMode: 'screen' });
    ui.insertBefore(bars, el.nextSibling);
    stateDom.bars = bars;
  }

  const FLASH = {   // kind: colour, peak opacity, seconds, vignette (edges only)
    sorry: ['#ff5a4e', 0.42, 0.42, true],
    commit: ['#fff6d8', 0.14, 0.25, true],
    era: ['#fff3d6', 0.5, 0.7, false],
    qed: ['#ffd24a', 0.45, 0.9, true],
    seal: ['#7fe0d8', 0.32, 0.6, true],
    fail: ['#ff5a4e', 0.3, 1.0, true],
    hero: ['#fff6d8', 0.22, 0.4, true],
  };

  function flash(kind) {
    if (!stateDom.flash || PF.settings.reduceMotion) return;
    const f = FLASH[kind] || FLASH.commit;
    if (clockT - FX.lastFlash < FLASH_MIN_GAP) return;
    FX.lastFlash = clockT;
    FX.kind = kind; FX.t0 = clockT; FX.dur = f[2]; FX.peak = f[1];
    const el = stateDom.flash;
    el.style.background = f[3]
      ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 38%, ' + f[0] + ' 100%)'
      : f[0];
    if (kind === 'sorry') FX.jitter = 0.18;   // the sorry glitch: a short tear of the frame
  }

  function rollbackFade() {
    if (!stateDom.flash) return;
    const st = PF.sky && PF.sky.fog ? PF.sky.fog.color : null;
    FX.fade = ROLLBACK_FADE;
    FX.fadeColor = st ? '#' + st.getHexString() : '#eecba6';
    FX.kind = null;
  }

  function updateDom(dt) {
    const el = stateDom.flash;
    if (!el) return;
    let op = 0;
    if (FX.fade > 0) {
      FX.fade = Math.max(0, FX.fade - dt);
      el.style.background = FX.fadeColor;
      op = Math.pow(FX.fade / ROLLBACK_FADE, 0.7);
    } else if (FX.kind) {
      const t = (clockT - FX.t0) / FX.dur;
      if (t >= 1) FX.kind = null; else op = FX.peak * (1 - t) * (1 - t);
    }
    const o = op > 0.003 ? op.toFixed(3) : '0';
    if (o !== FX.lastOp) { el.style.opacity = o; FX.lastOp = o; }
    // the glitch: the canvas tears sideways for a few frames and scanlines flicker
    const canvas = PF.render.renderer ? PF.render.renderer.domElement : null;
    if (FX.jitter > 0) {
      FX.jitter = Math.max(0, FX.jitter - dt);
      const k = FX.jitter / 0.18;
      const dx = (rng.next() < 0.5 ? -1 : 1) * Math.round(3 + 7 * k * rng.next());
      if (canvas) canvas.style.transform = 'translate(' + dx + 'px, 0)';
      if (stateDom.bars) {
        stateDom.bars.style.opacity = (0.6 * k).toFixed(3);
        stateDom.bars.style.backgroundPosition = '0 ' + Math.round(rng.next() * 40) + 'px';
      }
      if (FX.jitter === 0) {
        if (canvas) canvas.style.transform = '';
        if (stateDom.bars) stateDom.bars.style.opacity = '0';
      }
    }
  }

  // The bunker static: UI styles #pf-grain (opacity 0.08, 12 fps, still with reduce motion); fx toggles it.
  function grain(on) {
    stateDom.grainOn = !!on;
    const g = document.getElementById('pf-grain');
    if (g) g.hidden = !on;
  }

  // ---- slow motion (game time; a no-op with reduce motion) ------------------------------------------------------
  const SLOW = { on: false, factor: 1, until: 0 };
  function endSlowmo() {
    if (!SLOW.on) return;
    SLOW.on = false;
    if (SLOW.factor > 0) PF.time.scale = PF.time.scale / SLOW.factor;
    SLOW.factor = 1;
  }
  function slowmo(scale, sec) {
    if (PF.settings.reduceMotion) return;
    const f = Number(scale), d = Number(sec);
    if (!(f > 0) || !(d > 0)) return;
    endSlowmo();
    SLOW.on = true; SLOW.factor = f; SLOW.until = PF.time.t + d;
    PF.time.scale = PF.time.scale * f;
  }

  // ---- shared textures -----------------------------------------------------------------------------------------
  function makeGradient() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.62)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.2)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.generateMipmaps = true;
    return t;
  }

  // live atlas use: atlasLive entries a label shows (refs > 0) holding atlasCells of atlasCap cells (atlasPeak: the most
  // ever held at once), labelsLive handles, atlasMisses acquisitions that found no room (0 in normal play); the
  // cached idle entries (atlasEntries - atlasLive) are evicted as text needs their cells
  function atlasStats() {
    let live = 0;
    for (const e of LB.entries.values()) if (e.refs > 0) live++;
    return { atlasLive: live, atlasCells: LB.liveCells, atlasPeak: LB.peakCells, atlasCap: LB.cells ? LB.cells.length : 0,
      labelsLive: LB.live.length, atlasMisses: LB.misses };
  }

  // ---- the module ---------------------------------------------------------------------------------------------
  let clockT = 0;
  const api = PF.fx = {
    burst,                                         // kinds: pop, confetti, spark, shard, smoke, seal, shower
    halo,                                          // halo(follow Object3D | true, worldPos, radius m, colorHex) -> handle
    trail: { color: setTrailColor, reset: resetTrail },
    label,                                         // a canvas-atlas billboard
    flash,                                         // DOM flash, suppressed with reduce motion
    grain,                                         // the bunker static
    slowmo,                                        // multiplies PF.time.scale for sec of game time; no-op with reduce motion
    rollbackFade,
    stats() { return Object.assign({ particles: P.n, halos: H.mesh ? H.mesh.count : 0, labels: LB.geo ? LB.geo.instanceCount : 0, atlasEntries: LB.entries.size }, atlasStats()); },
  };

  PF.register('module', 'fx', {
    order: 70,
    init() {
      if (!PF.render.scene || !PF.data) return;
      rng = PF.rng(PF.seedFor('fx', 3));
      gradTex = makeGradient();
      const root = PF.render.roots.fx;
      buildParticles(root);
      buildHalos(root);
      buildTrail(root);
      buildShadow(PF.render.roots.world);
      buildLabels(root);
      domInit();
      const c = PF.data.constants;
      multiColors = [c.star, c.mote, c.bugShell, c.seal, c.qedGold, '#8f7ad6', '#4a86c5', '#f34b7d', '#6ea83a'].map((h) => PF.color(h));
      ready = true;
      PF.bus.on('gun:swap', (p) => {
        const g = p && PF.data.guns[p.family];
        if (g && g.color) setTrailColor(g.color);
      });
      PF.bus.on('player:sorry', () => flash('sorry'));
      PF.bus.on('hero:start', () => slowmo(0.6, 0.35));   // GAME_DESIGN 9: every hero opens with 0.35 s at 0.6x
      PF.bus.on('run:rollback', () => { rollbackFade(); resetTrail(); });
      PF.bus.on('seal:sweep', () => {
        flash('seal');
        if (PF.player && PF.player.worldPos) burst(PF.player.worldPos, 'seal', 48);
      });
      PF.bus.on('phase:change', (p) => {
        if (p.to === 'title' || p.to === 'end' || p.to === 'failed') endSlowmo();
        if (p.to === 'title') { grain(false); resetTrail(); P.n = 0; dropTimedLabels(); }
      });
    },
    runStart() {
      dropTimedLabels();
      endSlowmo();
      resetTrail();
      P.n = 0;
      setTrailColor(PF.data.guns && PF.data.guns.spec ? PF.data.guns.spec.color : PF.data.constants.gliderPaper);
      grain(false);
    },
    step() { if (SLOW.on && PF.time.t >= SLOW.until - 1e-9) endSlowmo(); },
    frame(dt) {
      if (!ready) return;
      const d = Math.max(0, Math.min(0.1, Number(dt) || 0));
      clockT += d;
      const ph = PF.phase;
      const frozen = ph === 'pause' || ph === 'failed';
      const simDt = frozen ? 0 : d * (PF.boot.isSimPhase(ph) ? PF.time.scale : 1);
      const cam = PF.render.camera;
      const r = PF.render.renderer;
      P.mat.uniforms.uScale.value = (r.getContext().drawingBufferHeight || 600) / (2 * Math.tan((cam.fov * Math.PI) / 360));
      updateParticles(simDt);
      updateHalos();
      updateTrail(d, cam);
      updateShadow();
      updateLabels(cam);
      updateDom(d);
    },
    reset() { endSlowmo(); P.n = 0; resetTrail(); },
    dispose() {},
  });
}());
