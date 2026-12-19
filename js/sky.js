/* Proof of Flight · js/sky.js · owner LOOK · sky dome, sun and moon, lights, fog, ground, era blending, PMREM env · public API: PF.sky */
(function () {
  'use strict';

  // GAME_DESIGN 6 and 17.3. Every palette colour comes from PF.data.eras (sRGB hex). The sky dome and the
  // ground are computed in linear light and pass through tonemapping_fragment and encodings_fragment; their
  // flat colour fields are fed through the exact inverse of r128's ACES curve so that they display as the
  // design's hex values, and so that they meet r128's fog (which three mixes after tone mapping and sRGB
  // encoding, in display space) without a seam. The PMREM environment gets the plain linear colours.

  const DEG = Math.PI / 180;
  const ERA_BLEND = 4.0;          // seconds (GAME_DESIGN 6, transitions)
  const DIVE_BLEND = 2.2;         // title shot to the first era, through the dive
  const TITLE_FOG_FAR = 40000;    // the title and finale shots (GAME_DESIGN 3.1, 14)
  const CLOSE_FOG = [260, 7000];  // the close title shot on the percolator slab: a soft dawn haze behind it
  const GROUND_DROP = 60;         // the ground plane sits 60 m below the road (ARCHITECTURE 11)
  const GROUND_R = 45000;         // the ground disc follows the camera; 45 km reaches past the 80 km square
  const ZONE_FOG_TAU = 0.3;       // zone fog eases over 0.3 s (ARCHITECTURE 7.5)
  const SNAP_DS = 250;            // a jump in s larger than this snaps the sky instead of blending
  const SKY_R = 1000;             // the dome radius: inside both the chase (0.3..2,600) and title (2..60,000) frusta
  const ENV_R = 50;               // inside PMREMGenerator.fromScene's 0.1..100 cube camera
  const ENV_SIGMA = 0.04;

  // Art direction per era index (the four moods of GAME_DESIGN 6). Not facts: look parameters only.
  // style: one-hot weights for the ground and the horizon line (reef sea, canyon floor, loom linen, coast sea).
  const LOOK = [
    { // I Lambda Reef: warm afternoon over a reef
      style: [1, 0, 0, 0], moon: 0, night: 0, grad: 0.5, glowK: 1.0, hazeK: 0.6, sunK: 1.55, envK: 1.0, threads: 0,
      cloud: [0.54, 0.16, 0.62, 1.25], cloud2: [0.92, 0.55, 0.010, 0.0], glit: 1.0,
    },
    { // II Cluster Canyon: sunset in a datacenter canyon
      style: [0, 1, 0, 0], moon: 0, night: 0.12, grad: 0.5, glowK: 1.55, hazeK: 0.75, sunK: 1.75, envK: 1.0, threads: 0,
      cloud: [0.47, 0.20, 0.42, 3.2], cloud2: [0.95, 1.0, 0.006, 0.0], glit: 0.6,
    },
    { // III The Loom: moonlit weave, quiet night shift, copper threads
      style: [0, 0, 1, 0], moon: 1, night: 1, grad: 0.3, glowK: 0.6, hazeK: 0.45, sunK: 1.25, envK: 0.75, threads: 1,
      cloud: [0.58, 0.18, 0.55, 1.6], cloud2: [0.62, 0.9, 0.004, 0.0], glit: 0.35,
    },
    { // IV Proof Coast: blue hour to sunrise
      style: [0, 0, 0, 1], moon: 0, night: 0.35, grad: 0.42, glowK: 1.35, hazeK: 0.7, sunK: 2.3, envK: 1.0, threads: 0,
      cloud: [0.52, 0.19, 0.48, 2.3], cloud2: [0.9, 1.0, 0.007, 0.0], glit: 1.0,
    },
  ];

  // ---- three's ACES (r128 tonemapping_pars_fragment), inverted in GLSL ----------------------------------------
  // The flat colour fields (gradient, haze, clouds, horizon line, ground) are composed in display sRGB and then
  // mapped through the exact inverse of r128's ACES at the current exposure, so that tone mapping and sRGB
  // encoding land them back on the palette's hex values, and on r128's fog, which three mixes in display space
  // after tone mapping. Highlights (sun, moon, glows, glitter) are added after that, in linear light, and roll
  // off through ACES. In the PMREM pass (no tone mapping) toScene() is a plain sRGB-to-linear conversion.
  const IN = [0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777];   // row-major
  const OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
  function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
      B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
      C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  const IN_INV = inv3(IN), OUT_INV = inv3(OUT);
  const mat3 = (rows) => new THREE.Matrix3().set(...rows);   // Matrix3.set takes row-major arguments

  const TONE_GLSL = [
    'uniform mat3 uInInv; uniform mat3 uOutInv;',
    'vec3 srgbToLin(vec3 c) { c = clamp(c, 0.0, 1.0);',
    '  return mix(c * 0.0773993808, pow(c * 0.9478672986 + 0.0521327014, vec3(2.4)), step(vec3(0.04045), c)); }',
    'vec3 fitInv(vec3 y) { vec3 t = clamp(y, 0.0, 0.98); vec3 A = 1.0 - 0.983729 * t; vec3 B = 0.0245786 - 0.4329510 * t;',
    '  vec3 C = -0.000090537 - 0.238081 * t; return (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A); }',
    'vec3 toScene(vec3 display) {',
    '  vec3 lin = srgbToLin(display);',
    '#ifdef TONE_MAPPING',
    '  return max(uInInv * fitInv(uOutInv * lin) * (0.6 / toneMappingExposure), vec3(0.0));',
    '#else',
    '  return lin;',
    '#endif',
    '}',
  ].join('\n');

  // ---- shaders ----------------------------------------------------------------------------------------
  const NOISE_GLSL = [
    'float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }',
    'float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'float n1(float x) { float i = floor(x); float f = fract(x); float u = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), u); }',
    'float vn(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y); }',
    'float fbm(vec2 p) { float a = 0.5; float s = 0.0;',
    '  for (int i = 0; i < OCTAVES; i++) { s += a * vn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }',
    '  return s; }',
  ].join('\n');

  const SKY_VERT = [
    'varying vec3 vDir;',
    'void main() {',
    '  vDir = position;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}',
  ].join('\n');

  const SKY_FRAG = [
    '#define PI 3.141592653589793',
    // display sRGB: the colour fields
    'uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uFog; uniform vec3 uBelow; uniform vec3 uGroundA; uniform vec3 uGroundB;',
    'uniform vec3 uBand; uniform vec3 uSilA; uniform vec3 uSilB; uniform vec3 uCloudLit; uniform vec3 uCloudShade;',
    'uniform vec3 uThreadD; uniform vec3 uCrystalD;',
    // linear: the light
    'uniform vec3 uDisc; uniform vec3 uGlow; uniform vec3 uThread; uniform vec3 uSunDir; uniform vec3 uCardAColor; uniform vec3 uCardBColor;',
    'uniform float uDiscRad; uniform float uSunK; uniform float uGlowK; uniform float uHazeK; uniform float uMoon; uniform float uTime;',
    'uniform float uEnv; uniform float uEnvK; uniform float uShift; uniform float uThreads; uniform float uGlit; uniform float uGrad;',
    'uniform vec4 uStyle; uniform vec4 uCloud; uniform vec4 uCloud2; uniform vec4 uCardA; uniform vec4 uCardB;',
    'varying vec3 vDir;',
    NOISE_GLSL,
    TONE_GLSL,
    // islands: one rounded shape per azimuth cell, with gaps of open water
    'float isles(float a, float cells, float seed, float hmax, float gap) {',
    '  float x = a * cells / (2.0 * PI); float c = floor(x); float h = 0.0;',
    '  for (int k = -1; k <= 1; k++) {',
    '    float ci = c + float(k);',
    '    if (h11(ci * 1.37 + seed) < gap) continue;',
    '    float cx = ci + 0.25 + 0.5 * h11(ci * 2.11 + seed);',
    '    float w = 0.18 + 0.42 * h11(ci * 3.07 + seed);',
    '    float hh = hmax * (0.35 + 0.65 * h11(ci * 5.31 + seed));',
    '    float t = (x - cx) / w;',
    '    float prof = pow(max(0.0, 1.0 - t * t), 0.55) * (0.86 + 0.14 * n1(x * 17.0 + ci));',
    '    h = max(h, hh * prof);',
    '  }',
    '  return h;',
    '}',
    // sea stacks: narrow columns with a crystal point
    'float stacks(float a, float cells, float seed, float hmax) {',
    '  float x = a * cells / (2.0 * PI); float c = floor(x); float h = 0.0;',
    '  for (int k = -1; k <= 1; k++) {',
    '    float ci = c + float(k);',
    '    if (h11(ci * 1.37 + seed) < 0.42) continue;',
    '    float cx = ci + 0.2 + 0.6 * h11(ci * 2.11 + seed);',
    '    float w = 0.014 + 0.02 * h11(ci * 3.07 + seed);',
    '    float hh = hmax * (0.45 + 0.55 * h11(ci * 5.31 + seed));',
    '    float t = abs(x - cx) / w;',
    '    if (t < 1.0) h = max(h, hh * (0.9 + 0.1 * (1.0 - t)) + hh * 0.45 * max(0.0, 1.0 - t / 0.45));',
    '  }',
    '  return h;',
    '}',
    // mesas: terraced noise, flat tops and steep cliffs
    'float mesas(float a, float seed, float hmax) {',
    '  float x = a * 6.0 + seed;',
    '  float n = n1(x) * 0.55 + n1(x * 2.3 + 1.7) * 0.3 + n1(x * 9.1) * 0.15;',
    '  float q = n * 3.2; float fl = floor(q); float fr = fract(q);',
    '  float terr = (fl + smoothstep(0.72, 0.92, fr)) / 3.2;',
    '  return max(0.0, terr - 0.22) * hmax * 1.4;',
    '}',
    // loom frames: posts, beams and warp threads; returns coverage, writes the thread mask
    'float looms(float a, float el, float cells, float seed, float hmax, float aaX, float aaE, out float warp) {',
    '  float x = a * cells / (2.0 * PI); float c = floor(x); float f = fract(x);',
    '  warp = 0.0;',
    '  if (h11(c * 1.91 + seed) < 0.28) return 0.0;',
    '  float w0 = 0.12 + 0.18 * h11(c * 2.71 + seed); float w1 = 0.88 - 0.18 * h11(c * 3.37 + seed);',
    '  float hh = hmax * (0.6 + 0.4 * h11(c * 4.93 + seed));',
    '  if (el > hh + aaE || el < -aaE) return 0.0;',
    '  float pw = 0.02;',
    '  float post = max(1.0 - smoothstep(pw - aaX, pw + aaX, abs(f - w0)), 1.0 - smoothstep(pw - aaX, pw + aaX, abs(f - w1)));',
    '  float inside = smoothstep(w0 - aaX, w0 + aaX, f) * (1.0 - smoothstep(w1 - aaX, w1 + aaX, f));',
    '  float bw = hh * 0.07;',
    '  float beam = inside * max(1.0 - smoothstep(bw - aaE, bw + aaE, abs(el - (hh - bw))), 1.0 - smoothstep(bw * 0.6 - aaE, bw * 0.6 + aaE, abs(el - hh * 0.45)));',
    '  float wl = abs(fract(f * 46.0) - 0.5) / 46.0;',
    '  warp = inside * (1.0 - smoothstep(0.0012, 0.0012 + aaX, wl)) * step(el, hh);',
    '  float topCut = 1.0 - smoothstep(hh - aaE, hh + aaE, el);',
    '  return max(max(post * topCut, beam), warp * 0.42);',
    '}',
    'void main() {',
    '  vec3 d = normalize(vDir);',
    '  float el = asin(clamp(d.y, -1.0, 1.0));',
    '  float az = atan(d.x, -d.z);',
    '  float mu = dot(d, uSunDir);',
    '  float m = max(mu, 0.0);',
    '  vec2 dh = normalize(d.xz + vec2(1e-5));',
    '  vec2 sh = normalize(uSunDir.xz + vec2(1e-5));',
    '  float muH = dot(dh, sh);',
    '  float above = max(d.y, 0.0);',
    '  float sunUp = smoothstep(-0.004, 0.012, uSunDir.y);',
    // 1. the colour fields, in display sRGB
    '  vec3 col = mix(uHor, uTop, pow(clamp(above, 0.0, 1.0), uGrad));',
    '  float band = exp(-above * 6.5) * pow(max(muH, 0.0), 2.0);',
    '  col = mix(col, uBand, band * 0.55);',
    '  col = mix(col, uFog, exp(-above * 30.0) * uHazeK);',
    // the Loom: a faint copper glow along the horizon behind the frames, warm against the spruce night
    '  if (uStyle.z > 0.001 && uEnv < 0.5) col = mix(col, uThreadD, exp(-above * 22.0) * 0.2 * uStyle.z * (0.55 + 0.45 * n1(az * 4.0 + 2.0)));',
    '  float occl = 0.0; float lining = 0.0; float tg = 0.0; float glit = 0.0; float cardG = 0.0; float slab = 0.0;',
    '  if (uEnv < 0.5) {',
    // clouds on a plane, shaded toward the light
    '    if (uCloud2.x > 0.001 && d.y > 0.0) {',
    '      vec2 uv = d.xz / (d.y + 0.075) * uCloud.z;',
    '      uv.x /= uCloud.w;',
    '      uv += vec2(uTime * uCloud2.z, uTime * uCloud2.z * 0.35) + vec2(uShift * 0.00002, 0.0);',
    '      float n0 = fbm(uv);',
    '      float nS = fbm(uv + sh * vec2(1.0 / uCloud.w, 1.0) * 0.16);',
    '      float dens = smoothstep(uCloud.x, uCloud.x + uCloud.y, n0);',
    '      float fade = smoothstep(0.012, 0.09, d.y) * (1.0 - 0.8 * smoothstep(0.4, 0.95, d.y));',
    '      float lit = clamp(0.5 + (n0 - nS) * 5.0, 0.0, 1.0);',
    '      lit = mix(lit, smoothstep(0.3, 0.7, lit), 0.6);',
    '      vec3 cc = mix(uCloudShade, uCloudLit, lit);',
    '      cc = mix(cc, uFog, exp(-above * 14.0) * 0.5);',
    '      float a = dens * fade * uCloud2.x;',
    '      col = mix(col, cc, a);',
    '      occl = max(occl, a);',
    '      lining = clamp(1.0 - dens, 0.0, 1.0) * dens * 4.0 * fade;',
    '    }',
    // the horizon line (layer 4): two silhouette layers, the near one drifting with s
    '    float aaE = max(fwidth(el), 1e-5);',
    '    float hFar = 0.0; float hNear = 0.0; float warp = 0.0; float covLoom = 0.0; float covLoomF = 0.0; float wf = 0.0;',
    '    float aN = az + uShift * 0.000018;',
    '    if (uStyle.x > 0.001) { hFar = max(hFar, isles(az, 22.0, 3.0, 0.016, 0.42) * uStyle.x); hNear = max(hNear, isles(aN, 13.0, 7.0, 0.024, 0.55) * uStyle.x); }',
    '    if (uStyle.y > 0.001) { hFar = max(hFar, mesas(az, 11.0, 0.03) * uStyle.y); hNear = max(hNear, mesas(aN * 1.7, 2.0, 0.042) * uStyle.y); }',
    '    if (uStyle.w > 0.001) { hFar = max(hFar, isles(az, 26.0, 13.0, 0.011, 0.5) * uStyle.w); hNear = max(hNear, stacks(aN, 24.0, 17.0, 0.04) * uStyle.w); }',
    '    if (uStyle.z > 0.001) {',
    '      float aaX = max(fwidth(aN * 14.0 / (2.0 * PI)), 1e-5);',
    '      covLoom = looms(aN, el, 14.0, 5.0, 0.07, aaX, aaE, warp) * uStyle.z;',
    '      float aaXf = max(fwidth(az * 23.0 / (2.0 * PI)), 1e-5);',
    '      covLoomF = looms(az, el, 23.0, 9.0, 0.035, aaXf, aaE, wf) * uStyle.z;',
    '      hFar = max(hFar, isles(az, 9.0, 21.0, 0.008, 0.3) * uStyle.z);',
    '    }',
    '    float covF = (1.0 - smoothstep(-aaE, aaE, el - hFar)) * step(0.0001, hFar);',
    '    float covN = (1.0 - smoothstep(-aaE, aaE, el - hNear)) * step(0.0001, hNear);',
    '    float baseHaze = exp(-max(el, 0.0) * 70.0);',
    '    vec3 silF = mix(uSilB, uFog, baseHaze * 0.35);',
    '    vec3 silN = mix(uSilA, uFog, baseHaze * 0.4);',
    '    silN = mix(silN, uBand, pow(max(muH, 0.0), 6.0) * 0.25 * sunUp);',
    '    col = mix(col, silF, max(covF, covLoomF * 0.85));',
    '    col = mix(col, silN, max(covN, covLoom));',
    '    occl = max(occl, max(max(covF, covN), max(covLoom, covLoomF)));',
    '    if (uStyle.w > 0.001) {',
    '      float tip = covN * smoothstep(hNear * 0.8, hNear * 0.97, el) * step(0.01, hNear);',
    '      col = mix(col, uCrystalD, tip * 0.8 * uStyle.w);',
    '    }',
    // the loom: thin copper threads rise from the frames into the night; glints travel up them
    '    if (uThreads > 0.001) {',
    '      float x = aN * 14.0 / (2.0 * PI); float c = floor(x); float fx = fract(x);',
    '      float live = step(0.28, h11(c * 1.91 + 5.0));',
    '      float hh = 0.07 * (0.6 + 0.4 * h11(c * 4.93 + 5.0));',
    '      float aaT = max(fwidth(x), 1e-5);',
    '      float len = 0.2 + 0.08 * h11(c * 6.1);',
    '      float th = 0.0; float gl = 0.0;',
    '      for (int k = 0; k < 2; k++) {',
    '        float px = 0.35 + 0.3 * float(k) + 0.04 * h11(c * 9.1 + float(k));',
    '        float dx = abs(fx - px - (el - hh) * (float(k) - 0.5) * 0.9);',
    '        float line = 1.0 - smoothstep(0.0, aaT * 1.2, dx);',
    '        th = max(th, line);',
    '        float gp = hh + fract(uTime * 0.07 + h11(c * 3.3 + float(k))) * len;',
    '        gl = max(gl, line * exp(-pow((el - gp) / 0.012, 2.0)));',
    '      }',
    '      float span = live * step(hh, el) * pow(1.0 - smoothstep(hh, hh + len, el), 1.5);',
    '      col = mix(col, uThreadD, th * span * 0.45 * uThreads);',
    '      col = mix(col, uThreadD, warp * 0.3 * uThreads);',
    '      tg = gl * span * uThreads;',
    '    }',
    // horizon cards (setHorizon): the percolator slab glow and Wall A
    '    if (uCardA.w > 0.0) {',
    '      float da = abs(atan(sin(az - uCardA.x), cos(az - uCardA.x)));',
    '      float aaA = max(fwidth(az), 1e-5);',
    '      slab = (1.0 - smoothstep(uCardA.z - aaA, uCardA.z + aaA, da)) * (1.0 - smoothstep(uCardA.y + uCardA.w - aaE, uCardA.y + uCardA.w + aaE, el)) * step(uCardA.y - 0.002, el);',
    '      cardG = exp(-pow(da / (uCardA.z * 6.0 + 0.004), 2.0)) * exp(-max(el - uCardA.y, 0.0) / (uCardA.w * 1.6 + 0.004));',
    '      col = mix(col, uSilA, slab * 0.9);',
    '    }',
    '    if (uCardB.w > 0.0) {',
    '      float db = abs(atan(sin(az - uCardB.x), cos(az - uCardB.x)));',
    '      float aaB = max(fwidth(az), 1e-5);',
    '      float wall = (1.0 - smoothstep(uCardB.z - aaB, uCardB.z + aaB, db)) * (1.0 - smoothstep(uCardB.y + uCardB.w - aaE, uCardB.y + uCardB.w + aaE, el)) * step(uCardB.y - 0.002, el);',
    '      col = mix(col, mix(uCardBColor, uFog, 0.25), wall);',
    '      occl = max(occl, wall);',
    '    }',
    '  }',
    // below the horizon: the far ground, a matte painting where the bent ground plane does not reach
    '  if (d.y < 0.0) {',
    '    float dep = -d.y;',
    '    if (uEnv > 0.5) col = mix(uFog, mix(uGroundB, uGroundA, smoothstep(0.0, 0.6, dep)), smoothstep(0.0, 0.08, dep));',
    '    else {',
    '      vec3 below = mix(uFog, uBelow, smoothstep(0.0, 0.2, dep));',
    '      vec2 gp = d.xz / max(dep, 0.004);',
    '      float sea = uStyle.x + uStyle.w;',
    '      if (sea > 0.001) {',
    '        float sw = vn(vec2(gp.x * 0.35, gp.y * 3.0 + uTime * 0.05));',
    '        below *= 1.0 + (sw - 0.5) * 0.04 * sea * smoothstep(0.0, 0.05, dep);',
    '        float sAz = atan(uSunDir.x, -uSunDir.z);',
    '        float colm = exp(-pow(abs(atan(sin(az - sAz), cos(az - sAz))) / (0.012 + dep * 0.7), 2.0));',
    '        float sp = smoothstep(0.5, 0.95, vn(vec2(gp.x * 2.5, gp.y * 9.0 + uTime * 0.6)));',
    '        float depth = exp(-abs(dep - max(uSunDir.y, 0.0)) * 14.0);',
    '        glit = colm * (0.2 + sp * 1.4) * depth * sea * uGlit * sunUp;',
    '      }',
    '      if (uStyle.z > 0.001) {',
    '        float st = abs(fract(gp.x * 0.25) - 0.5);',
    '        float aaS = max(fwidth(gp.x * 0.25), 1e-4);',
    '        below *= 1.0 - (1.0 - smoothstep(0.0, 0.04 + aaS, st)) * 0.05 * uStyle.z * smoothstep(0.0, 0.06, dep);',
    '      }',
    '      col = below;',
    '    }',
    '    occl = 1.0;',
    '  }',
    // 2. the light, in linear
    '  vec3 lin = toScene(col);',
    '  float clear = 1.0 - occl;',
    // a moon lights a ring around itself, not the whole night: its wide lobes are cut back
    '  lin += uGlow * (pow(m, 4.0) * 0.1 * (1.0 - 0.9 * uMoon) + pow(m, 32.0) * 0.2 * (1.0 - 0.5 * uMoon) + pow(m, 400.0) * 0.28) * uGlowK * (0.3 + 0.7 * clear);',
    '  float ang = acos(clamp(mu, -1.0, 1.0));',
    '  float aa = max(fwidth(ang), 1e-4);',
    '  float disc = (1.0 - smoothstep(uDiscRad - aa, uDiscRad + aa, ang)) * clear;',
    '  vec3 dc = uDisc * uSunK;',
    '  float limb = clamp(ang / max(uDiscRad, 1e-4), 0.0, 1.0);',
    // limb darkening, and a sun low on the horizon burns gold through the haze
    '  dc *= mix(1.0, 0.8, limb * limb) * mix(vec3(1.05, 0.38, 0.09), vec3(1.0), smoothstep(0.0, 0.17, uSunDir.y + 0.015));',
    '  if (uMoon > 0.5) {',
    '    vec3 e1 = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));',
    '    vec2 mp = vec2(dot(d, e1), dot(d, normalize(cross(e1, uSunDir)))) / max(uDiscRad, 1e-4);',
    '    float maria = vn(mp * 2.2 + 3.0) * 0.6 + vn(mp * 5.0) * 0.4;',
    '    dc *= 0.8 + 0.2 * smoothstep(0.62, 0.38, maria);',
    '  }',
    '  lin = mix(lin, dc, disc * mix(0.75, 1.0, sunUp));',
    '  lin += uGlow * lining * pow(m, 8.0) * uCloud2.y * uGlowK;',
    '  lin += uDisc * glit * 0.7;',
    '  lin += uThread * tg * 2.2;',
    '  lin += uCardAColor * (cardG * 0.55 + slab * 0.6);',
    '  gl_FragColor = vec4(lin * (uEnv > 0.5 ? uEnvK : 1.0), 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}',
  ].join('\n');

  const GROUND_VERT = [
    'uniform float uBend; uniform float uCamH;',
    'varying vec3 vWorld; varying float vEdge;',
    '#include <fog_pars_vertex>',
    'void main() {',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vWorld = wp.xyz;',
    '  vec4 mvPosition = viewMatrix * wp;',
    // vEdge reaches 1 where the bend has dropped the ground by the camera's height: the curved horizon
    '  vEdge = uBend * mvPosition.z * mvPosition.z / max(uCamH, 1.0);',
    '  mvPosition.y -= uBend * mvPosition.z * mvPosition.z;',
    '  gl_Position = projectionMatrix * mvPosition;',
    '  #include <fog_vertex>',
    '}',
  ].join('\n');

  const GROUND_FRAG = [
    'uniform vec3 uNear; uniform vec3 uFar; uniform vec3 uSkyRef; uniform vec3 uShade;',
    'uniform vec3 uSunCol; uniform vec3 uSunDir; uniform vec3 uCam;',
    'uniform float uRange; uniform float uTime; uniform float uGlit; uniform vec4 uStyle; uniform vec3 uBelowD;',
    'varying vec3 vWorld; varying float vEdge;',
    '#include <fog_pars_fragment>',
    NOISE_GLSL,
    TONE_GLSL,
    'vec2 wave(vec2 p, vec2 dir, float freq, float amp, float speed, float fw) {',
    '  float ph = dot(p, dir) * freq + uTime * speed;',
    '  float keep = 1.0 - smoothstep(0.6, 2.4, fw * freq);',   // fade a wave out before it aliases
    '  return dir * (cos(ph) * freq * amp * keep);',
    '}',
    'void main() {',
    '  vec2 rel = vWorld.xz - uCam.xz;',
    '  float dist = length(rel);',
    '  vec3 V = normalize(vWorld - uCam);',
    '  vec2 p = vWorld.xz;',
    '  float fw = max(length(fwidth(p)), 1e-3);',   // metres per pixel
    '  vec3 col = mix(uNear, uFar, smoothstep(0.0, uRange, dist));',
    '  float spec = 0.0;',
    '  float sea = uStyle.x + uStyle.w;',
    '  if (sea > 0.001) {',
    '    vec2 g = wave(p, vec2(0.8, 0.6), 0.21, 0.32, 1.1, fw) + wave(p, vec2(-0.45, 0.89), 0.37, 0.17, 1.7, fw)',
    '           + wave(p, vec2(0.97, -0.24), 0.83, 0.06, 2.6, fw) + wave(p, vec2(0.2, 0.98), 1.9, 0.022, 3.9, fw);',
    '    vec3 N = normalize(vec3(-g.x, 1.0, -g.y));',
    '    vec3 R = reflect(V, N);',
    '    float fres = pow(1.0 - max(dot(-V, N), 0.0), 4.0);',
    '    vec3 water = mix(col, uSkyRef, fres * 0.5);',
    '    float reef = smoothstep(0.42, 0.78, fbm(p * 0.006 + 7.0)) * uStyle.x;',
    '    water = mix(water, water * vec3(0.64, 0.86, 0.88), reef * 0.5 * (1.0 - smoothstep(200.0, 2400.0, dist)));',
    '    float crest = smoothstep(0.84, 0.98, vn(p * vec2(0.05, 0.11) + vec2(uTime * 0.09, 0.0))) * (1.0 - smoothstep(0.5, 3.0, fw));',
    '    water = mix(water, uSkyRef, crest * 0.18);',
    '    col = mix(col, water, clamp(sea, 0.0, 1.0));',
    '    float rough = mix(420.0, 90.0, smoothstep(0.3, 6.0, fw));',
    '    float spark = mix(0.4 + 1.5 * smoothstep(0.5, 0.9, vn(p * 0.9 + uTime * 0.7)), 0.8, smoothstep(0.5, 3.0, fw));',
    '    spec = pow(max(dot(R, uSunDir), 0.0), rough) * spark * uGlit * smoothstep(-0.03, 0.04, uSunDir.y) * sea;',
    '  }',
    '  if (uStyle.y > 0.001) {',
    '    float warpN = fbm(p * 0.012) * 6.0;',
    '    float ph = dot(p, vec2(0.93, 0.36)) * 0.55 + warpN;',
    '    float keep = 1.0 - smoothstep(1.0, 4.0, fw);',
    '    vec3 Nr = normalize(vec3(0.93 * cos(ph) * 0.35 * keep, 1.0, 0.36 * cos(ph) * 0.35 * keep));',
    '    float rake = clamp(dot(Nr, normalize(uSunDir + vec3(0.0, 0.15, 0.0))) * 1.6, 0.0, 1.6);',
    '    float patchy = smoothstep(0.35, 0.75, fbm(p * 0.0045 + 3.0));',
    '    vec3 floorC = col * (0.88 + 0.16 * rake);',
    '    floorC = mix(floorC, uShade, patchy * 0.35);',
    '    col = mix(col, floorC, uStyle.y);',
    '  }',
    '  if (uStyle.z > 0.001) {',
    '    float sx = abs(fract(p.x / 4.0) - 0.5) * 4.0;',
    '    float sz = abs(fract(p.y / 4.0) - 0.5) * 4.0;',
    '    float ax = max(fwidth(p.x), 1e-3); float az2 = max(fwidth(p.y), 1e-3);',
    '    float warpL = 1.0 - smoothstep(0.0, 0.16 + ax, abs(sx - 2.0));',
    '    float weft = 1.0 - smoothstep(0.0, 0.1 + az2, abs(sz - 2.0));',
    '    float lod = 1.0 - smoothstep(1.2, 3.5, max(ax, az2));',
    '    vec3 linen = col * (1.0 + (warpL * 0.12 - weft * 0.05) * lod);',
    '    linen *= 0.93 + 0.1 * vn(p * 0.02);',
    '    col = mix(col, linen, uStyle.z);',
    '    vec3 R = reflect(V, vec3(0.0, 1.0, 0.0));',
    '    spec += pow(max(dot(R, uSunDir), 0.0), 16.0) * 0.06 * uStyle.z;',
    '  }',
    // the curved horizon melts into the dome's far ground instead of cutting a hard line against the haze
    '  float edge = smoothstep(0.4, 1.0, vEdge);',
    '  col = mix(col, uBelowD, edge);',
    '  gl_FragColor = vec4(toScene(col) + uSunCol * spec * (1.0 - edge), 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '  #include <fog_fragment>',
    '}',
  ].join('\n');

  // ---- era states -------------------------------------------------------------------------------------
  const COLOR_KEYS = ['skyTop', 'skyHorizon', 'fog', 'groundNear', 'groundFar', 'silNear', 'silFar', 'key', 'disc', 'hemiSky',
    'hemiGround', 'glow', 'cloudLit', 'cloudShade', 'thread', 'crystal', 'shade'];
  const NUM_KEYS = ['keyElevation', 'keyIntensity', 'discDeg', 'hemiIntensity', 'fogNear', 'fogFar', 'exposure', 'lowpass',
    'moon', 'night', 'grad', 'glowK', 'hazeK', 'sunK', 'envK', 'threads', 'glit'];
  const VEC_KEYS = ['style', 'cloud', 'cloud2'];

  function makeState() {
    const s = {};
    for (const k of COLOR_KEYS) s[k] = new THREE.Color();
    for (const k of NUM_KEYS) s[k] = 0;
    for (const k of VEC_KEYS) s[k] = [0, 0, 0, 0];
    return s;
  }
  function copyState(src, dst) {
    for (const k of COLOR_KEYS) dst[k].copy(src[k]);
    for (const k of NUM_KEYS) dst[k] = src[k];
    for (const k of VEC_KEYS) for (let i = 0; i < 4; i++) dst[k][i] = src[k][i];
    return dst;
  }
  function lerpState(a, b, t, dst) {
    for (const k of COLOR_KEYS) dst[k].copy(a[k]).lerp(b[k], t);
    for (const k of NUM_KEYS) dst[k] = a[k] + (b[k] - a[k]) * t;
    for (const k of VEC_KEYS) for (let i = 0; i < 4; i++) dst[k][i] = a[k][i] + (b[k][i] - a[k][i]) * t;
    return dst;
  }

  const srgb = (hex, out) => out.copy(PF.color(hex)).convertLinearToSRGB();   // display sRGB numbers

  function fromPalette(p, look, out) {
    srgb(p.skyTop, out.skyTop); srgb(p.skyHorizon, out.skyHorizon); srgb(p.fog, out.fog);
    srgb(p.groundNear, out.groundNear); srgb(p.groundFar, out.groundFar);
    srgb(p.key, out.key); srgb(p.disc, out.disc); srgb(p.hemiSky, out.hemiSky); srgb(p.hemiGround, out.hemiGround);
    out.keyElevation = p.keyElevation; out.keyIntensity = p.keyIntensity; out.discDeg = p.discDeg;
    out.hemiIntensity = p.hemiIntensity; out.fogNear = p.fogNear; out.fogFar = p.fogFar;
    out.exposure = p.exposure; out.lowpass = p.lowpass;
    const sty = look.style;
    // the horizon line: the era's horizon colour, except Proof Coast, whose horizon entry is the slab glow
    // (a card of its own): its sea stacks take the dressing rock colour in the dawn haze
    if (sty[3] > 0.5) {
      srgb(p.dressB, out.silNear).lerp(out.skyHorizon, 0.4);
      srgb(p.dressA, out.crystal);
    } else {
      srgb(p.horizon, out.silNear);
      srgb(p.dressA, out.crystal);
    }
    out.silFar.copy(out.silNear).lerp(out.fog, 0.5);
    // glow: the light colour warmed by the horizon
    out.glow.copy(out.disc).lerp(out.skyHorizon, sty[2] > 0.5 ? 0.15 : 0.45);
    // clouds, derived from the palette so they always sit in it
    if (sty[2] > 0.5) {          // moonlit: dark spruce bodies, silvered toward the moon
      out.cloudLit.copy(out.skyTop).lerp(out.skyHorizon, 0.75).lerp(out.disc, 0.12);
      out.cloudShade.copy(out.skyTop).multiplyScalar(0.72);
    } else if (sty[1] > 0.5) {   // sunset: undersides lit hot, tops in violet shadow
      out.cloudLit.copy(out.key).lerp(out.disc, 0.35);
      out.cloudShade.copy(out.skyTop).lerp(out.hemiGround, 0.35);
    } else if (sty[3] > 0.5) {   // blue hour: pink-lit, lavender shadow
      out.cloudLit.copy(out.skyHorizon).lerp(out.disc, 0.4);
      out.cloudShade.copy(out.skyTop).lerp(out.skyHorizon, 0.35);
    } else {                     // afternoon: bright cream bodies, cool peach shadow
      out.cloudLit.copy(out.disc).lerp(out.hemiSky, 0.2).multiplyScalar(1.04);
      out.cloudShade.copy(out.skyTop).lerp(out.skyHorizon, 0.55).lerp(out.hemiSky, 0.25);
    }
    out.shade.copy(p.dressB ? srgb(p.dressB, PF.tmp.c[1]) : out.groundNear).lerp(out.groundNear, 0.4);
    srgb(PF.data.constants.threads, out.thread);
    for (let i = 0; i < 4; i++) { out.style[i] = sty[i]; out.cloud[i] = look.cloud[i]; out.cloud2[i] = look.cloud2[i]; }
    out.moon = look.moon; out.night = look.night; out.grad = look.grad; out.glowK = look.glowK; out.hazeK = look.hazeK; out.sunK = look.sunK;
    out.envK = look.envK; out.threads = look.threads; out.glit = look.glit;
    return out;
  }

  // ---- module state -----------------------------------------------------------------------------------
  let ready = false;
  let eraIds = [];
  const states = [];              // static states per era index (era IV: its start values)
  let coastTip = null;            // era IV at the tip
  let titleState = null;
  const cur = { state: null, from: null, target: null, scratch: null };
  let targetKind = 'title';       // 'title' or an era index
  let blendK = 1, blendSec = ERA_BLEND, blendMid = false;
  let lastAutoEra = null;
  let lastS = 0;
  let progressOverride = null;
  let zoneFogW = 0, zoneNear = 0, zoneFar = 0;
  let fogFarCur = TITLE_FOG_FAR;
  let fogSnap = true;
  let envDirty = true, envFrames = 0;
  let envRT = null, pmrem = null, envScene = null;
  let skyMesh = null, skyMat = null, envMat = null, groundMesh = null, groundMat = null;
  let hemi = null, key = null;
  let clock = 0;
  let coastMarks = [];            // s values where the Proof Coast env is rebuilt (percolator, lean-svm)
  let coastNext = 0;
  const cards = { percolator: null, wallA: null };
  let defaultPercolator = null;   // the default anchor of the percolator glow card
  let v3a = null, v3b = null, tmpC = null;     // made in init: THREE may be missing at load (no-WebGL path)

  function eraIndex(id) { const i = eraIds.indexOf(id); return i < 0 ? 0 : i; }
  function coastF(s) {
    if (progressOverride !== null) return progressOverride;
    const L = PF.layout;
    const e = L && L.eras ? L.eras[3] : null;
    if (!e || !L.tip) return 0;
    return PF.util.clamp((s - e.s0) / Math.max(1, L.tip.s0 - e.s0), 0, 1);
  }

  // The resolved target state for an era index at the player's s.
  function targetFor(kind, s, out) {
    if (kind === 'title') return copyState(titleState, out);
    if (kind !== 3 || !coastTip) return copyState(states[kind] || states[0], out);
    const f = coastF(s);
    const a = states[3], b = coastTip;
    lerpState(a, b, f, out);
    out.keyIntensity = a.keyIntensity + (b.keyIntensity - a.keyIntensity) * f * f;   // by f squared
    out.keyElevation = a.keyElevation + (b.keyElevation - a.keyElevation) * Math.pow(f, 2.9);   // -4 + 13 f^2.9
    out.night = a.night * (1 - f) + 0.08 * f;
    // the low-pass stays shut until the last stretch and opens to the tip value at the tip
    out.lowpass = a.lowpass * Math.pow(b.lowpass / a.lowpass, PF.util.smoothstep(0.86, 1.0, f));
    return out;
  }

  function startBlend(kind, sec) {
    copyState(cur.state, cur.from);
    targetKind = kind;
    blendK = 0;
    blendSec = Math.max(0.01, sec);
    blendMid = false;
  }
  function snapTo(kind, s) {
    targetKind = kind;
    fogSnap = true;
    targetFor(kind, s, cur.target);
    copyState(cur.target, cur.state);
    copyState(cur.target, cur.from);
    blendK = 1;
    envDirty = true;
  }

  function autoKind(s) {
    if (PF.phase === 'title' || PF.phase === 'boot' || !PF.layout || !PF.layout.slots) return 'title';
    return eraIndex(PF.layout.eraAt(s));
  }

  // ---- PMREM environment --------------------------------------------------------------------------------
  function rebuildEnv() {
    const r = PF.render.renderer;
    if (!r || !envScene || !ready) return null;
    pushUniforms(envMat.uniforms, cur.state, true);
    try {
      if (!pmrem) pmrem = new THREE.PMREMGenerator(r);
      const rt = pmrem.fromScene(envScene, ENV_SIGMA);
      const old = envRT;
      envRT = rt;
      PF.render.scene.environment = rt.texture;
      api.env = rt.texture;
      if (old) old.dispose();
    } catch (e) {
      console.warn('PF.sky: the PMREM environment could not be built', e);
    }
    envDirty = false;
    return api.env;
  }

  // ---- uniforms ----------------------------------------------------------------------------------------
  function U(v) { return { value: v }; }
  let IN_INV_M = null, OUT_INV_M = null;    // THREE.Matrix3, made in init
  function skyUniforms() {
    const C = () => U(new THREE.Color());
    return {
      uTop: C(), uHor: C(), uFog: C(), uBelow: C(), uGroundA: C(), uGroundB: C(), uBand: C(), uSilA: C(), uSilB: C(),
      uCloudLit: C(), uCloudShade: C(), uThreadD: C(), uCrystalD: C(),
      uDisc: C(), uGlow: C(), uThread: C(), uCardAColor: C(), uCardBColor: C(), uSunDir: U(new THREE.Vector3(0, 1, 0)),
      uDiscRad: U(0.03), uSunK: U(1.5), uGlowK: U(1), uHazeK: U(0.6), uMoon: U(0), uTime: U(0), uEnv: U(0), uEnvK: U(1), uShift: U(0),
      uThreads: U(0), uGlit: U(1), uGrad: U(0.5), uStyle: U(new THREE.Vector4(1, 0, 0, 0)), uCloud: U(new THREE.Vector4(0.5, 0.2, 0.5, 1)),
      uCloud2: U(new THREE.Vector4(0, 0, 0, 0)), uCardA: U(new THREE.Vector4(0, 0, 0, 0)), uCardB: U(new THREE.Vector4(0, 0, 0, 0)),
      uInInv: U(IN_INV_M), uOutInv: U(OUT_INV_M),
    };
  }

  // Colour fields go in as display sRGB (the shader maps them through the inverse of ACES); light goes in linear.
  function pushUniforms(u, st, env) {
    u.uTop.value.copy(st.skyTop);
    u.uHor.value.copy(st.skyHorizon);
    u.uFog.value.copy(st.fog);
    u.uBelow.value.copy(st.groundFar).lerp(st.fog, 0.82);
    u.uGroundA.value.copy(st.groundNear);
    u.uGroundB.value.copy(st.groundFar);
    saturate(u.uBand.value.copy(st.glow).lerp(st.skyHorizon, 0.35), 1.45, 0.96);
    u.uSilA.value.copy(st.silNear);
    u.uSilB.value.copy(st.silFar);
    u.uCloudLit.value.copy(st.cloudLit);
    u.uCloudShade.value.copy(st.cloudShade);
    u.uThreadD.value.copy(st.thread);
    u.uCrystalD.value.copy(st.crystal);
    u.uDisc.value.copy(st.disc).convertSRGBToLinear();
    saturate(u.uGlow.value.copy(st.glow), 1.3, 1.0).convertSRGBToLinear();
    u.uThread.value.copy(st.thread).convertSRGBToLinear();
    u.uSunDir.value.copy(api.sunDir);
    u.uDiscRad.value = (env ? Math.max(st.discDeg * 2.2, 7) : st.discDeg) * 0.5 * DEG;
    u.uSunK.value = env ? 3.0 : st.sunK;
    u.uGlowK.value = st.glowK * (env ? 0.8 : breath);
    u.uHazeK.value = st.hazeK;
    u.uGrad.value = Math.max(0.15, st.grad || 0.5);
    u.uMoon.value = st.moon > 0.5 ? 1 : 0;
    u.uEnv.value = env ? 1 : 0;
    u.uEnvK.value = st.envK;   // the env map carries the era's envMapIntensity ratio (0.6 / 0.8 in the Loom)
    u.uThreads.value = st.threads;
    u.uGlit.value = st.glit;
    u.uStyle.value.fromArray(st.style);
    u.uCloud.value.fromArray(st.cloud);
    u.uCloud2.value.fromArray(st.cloud2);
    if (env) u.uCloud2.value.x = 0;
  }
  let breath = 1;
  const hsl = { h: 0, s: 0, l: 0 };
  function saturate(c, ks, kl) {   // a richer glow: more saturation, a touch darker
    c.getHSL(hsl);
    return c.setHSL(hsl.h, Math.min(1, hsl.s * ks), Math.min(1, hsl.l * kl));
  }

  function pushGround(st) {
    const u = groundMat.uniforms;
    u.uNear.value.copy(st.groundNear);
    u.uFar.value.copy(st.groundFar);
    u.uSkyRef.value.copy(st.skyHorizon).lerp(st.fog, 0.3);
    u.uShade.value.copy(st.shade);
    u.uBelowD.value.copy(st.groundFar).lerp(st.fog, 0.82);
    u.uSunCol.value.copy(st.disc).convertSRGBToLinear().multiplyScalar(st.moon > 0.5 ? 0.6 : 2.2);
    u.uSunDir.value.copy(api.sunDir);
    u.uStyle.value.fromArray(st.style);
    u.uGlit.value = st.glit;
  }

  function setSunDir(elevationDeg, out) {
    const e = elevationDeg * DEG;
    return out.set(-Math.sin(30 * DEG) * Math.cos(e), Math.sin(e), -Math.cos(30 * DEG) * Math.cos(e)).normalize();
  }

  // ---- geometry -----------------------------------------------------------------------------------------
  function polarDisc(rMin, rMax, rings, segs) {
    const pos = [0, 0, 0];
    for (let i = 0; i < rings; i++) {
      const r = rMin * Math.pow(rMax / rMin, i / (rings - 1));
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      }
    }
    const idx = [];
    for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = 1 + i * segs + j, b = 1 + i * segs + ((j + 1) % segs);
        const c = a + segs, d = b + segs;
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), rMax);
    return g;
  }

  // GAME_DESIGN 18: the ground disc is about 10k triangles on High (64 rings by 80); Medium and Low take a far
  // lighter one (its colour is per pixel; the rings only carry the bend, which stays smooth at this spacing)
  const GROUND_RES = { high: [64, 80], medium: [40, 48], low: [30, 36] };
  let groundRes = null;
  function groundGeometry() {
    const res = GROUND_RES[PF.render.quality] || GROUND_RES.high;
    groundRes = res;
    return polarDisc(6, GROUND_R, res[0], res[1]);
  }
  function refreshGround() {
    if (!groundMesh || (GROUND_RES[PF.render.quality] || GROUND_RES.high) === groundRes) return;
    const old = groundMesh.geometry;
    groundMesh.geometry = groundGeometry();
    old.dispose();
  }

  function octaves() { const q = PF.render.quality; return q === 'low' ? 3 : q === 'medium' ? 4 : 5; }

  function build() {
    const scene = PF.render.scene;
    const root = PF.render.roots.sky;
    // the dome: drawn first, no depth, centred on the camera every frame
    skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms(), vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      defines: { OCTAVES: octaves() }, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
      extensions: { derivatives: true },
    });
    skyMesh = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 48, 24), skyMat);
    skyMesh.name = 'sky:dome';
    skyMesh.renderOrder = -1000;
    skyMesh.frustumCulled = false;
    skyMesh.onBeforeRender = function (renderer, sc, camera) {
      this.position.copy(camera.position);
      this.updateMatrixWorld(true);
    };
    root.add(skyMesh);

    // the environment scene for PMREM
    envMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms(), vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
      defines: { OCTAVES: 2 }, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
      extensions: { derivatives: true },
    });
    envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(ENV_R, 32, 16), envMat));

    // the ground disc 60 m below the road, bent like the world
    groundMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uNear: U(new THREE.Color()), uFar: U(new THREE.Color()), uSkyRef: U(new THREE.Color()), uSunCol: U(new THREE.Color()),
        uShade: U(new THREE.Color()), uSunDir: U(new THREE.Vector3(0, 1, 0)), uCam: U(new THREE.Vector3()), uRange: U(450),
        uTime: U(0), uGlit: U(1), uStyle: U(new THREE.Vector4(1, 0, 0, 0)), uCamH: U(70), uBelowD: U(new THREE.Color()),
      }]),
      vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, defines: { OCTAVES: 3 }, fog: true,
      extensions: { derivatives: true },
    });
    groundMat.uniforms.uBend = PF.render.bendUniform;   // the one shared bend uniform
    groundMat.uniforms.uInInv = { value: IN_INV_M };
    groundMat.uniforms.uOutInv = { value: OUT_INV_M };
    groundMesh = new THREE.Mesh(groundGeometry(), groundMat);
    groundMesh.name = 'sky:ground';
    groundMesh.frustumCulled = false;
    groundMesh.renderOrder = 10;    // after the world: what landmarks cover is rejected by depth
    root.add(groundMesh);

    // the light rig: one key, one hemisphere fill (GAME_DESIGN 17.3)
    hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.5);
    hemi.name = 'sky:hemi';
    key = new THREE.DirectionalLight(0xffffff, 1);
    key.name = 'sky:key';
    root.add(hemi, key, key.target);
    scene.fog = new THREE.Fog(0xffffff, 140, 560);
    api.fog = scene.fog;
  }

  function buildStates() {
    const eras = PF.data.eras;
    eraIds = eras.map((e) => e.id);
    for (let i = 0; i < eras.length; i++) states[i] = fromPalette(eras[i].palette, LOOK[Math.min(i, LOOK.length - 1)], makeState());
    const iv = eras[3];
    coastTip = iv && iv.tipPalette ? fromPalette(iv.tipPalette, LOOK[3], makeState()) : null;
    // the title: the close shot on the percolator slab, at a Proof Coast dawn (era IV well on toward its tip),
    // the sun just up behind the haze
    const dawn = states[3] || states[0];
    titleState = coastTip ? lerpState(dawn, coastTip, 0.62, makeState()) : copyState(dawn, makeState());
    titleState.keyElevation = 6;
    titleState.keyIntensity = Math.max(titleState.keyIntensity, 1.15);
    titleState.night = coastTip ? 0.05 : titleState.night;
    titleState.discDeg = Math.max(titleState.discDeg, 3.4);
    titleState.glowK = 1.15;
    titleState.sunK = 2.2;
    titleState.hazeK = 0.75;
    if (coastTip) titleState.lowpass = coastTip.lowpass;
    titleState.glow.copy(titleState.disc).lerp(titleState.skyHorizon, 0.35);
    // (the title's 40 km fog far is applied by the frame for the title and finale shots, not stored here)
    titleState.cloud[0] = 0.58;
    cur.state = copyState(titleState, makeState());
    cur.from = copyState(titleState, makeState());
    cur.target = copyState(titleState, makeState());
    cur.scratch = makeState();
    // Proof Coast env rebuilds (GAME_DESIGN 17.3): at percolator and at lean-svm
    coastMarks = [];
    const sOf = (name) => { const sl = PF.layout.slotOf(name); return sl ? sl.s0 : null; };
    for (const r of PF.data.repos) {
      if (r.era === eraIds[3] && (r.hero === 'percolator' || r.hero === 'lean-svm')) {
        const s = sOf(r.name);
        if (s !== null) coastMarks.push(s);
      }
    }
    coastMarks.sort((a, b) => a - b);
    const perc = PF.data.repos.find((r) => r.hero === 'percolator');
    if (perc) {
      const sl = PF.layout.slotOf(perc.name);
      if (sl) defaultPercolator = { s: sl.sMid, x: 0, y: 35, sFrom: PF.layout.eras[3] ? PF.layout.eras[3].s0 : sl.s0, sTo: sl.s0 };
    }
  }

  // ---- horizon cards ------------------------------------------------------------------------------------
  function cardUniform(card, cam, u, uc, fallbackHex) {
    if (!card || card.alpha <= 0.001) { u.set(0, 0, 0, 0); return; }
    const p = card.pos ? v3a.copy(card.pos) : PF.path.toWorld(card.s, card.x || 0, card.y || 0, v3a);
    v3b.subVectors(p, cam);
    const dist = Math.max(1, Math.hypot(v3b.x, v3b.z));
    const az = Math.atan2(v3b.x, -v3b.z);
    // a far card stands in for an object beyond the fog, and reads larger than it on the horizon line
    const far = PF.render.scene.fog ? PF.render.scene.fog.far : 600;
    const away = PF.util.smoothstep(far * 0.9, far * 1.7, Math.hypot(v3b.x, v3b.y, v3b.z));
    if (away <= 0.001) { u.set(0, 0, 0, 0); return; }
    const halfW = Math.max(0.006, 2 * Math.atan((card.width || 40) * 0.5 / dist));
    const h = Math.max(0.03, 2 * Math.atan((card.height || 70) / dist)) * card.alpha * away;
    u.set(az, -0.004, halfW, h);
    PF.colorInto(card.color || fallbackHex, uc).multiplyScalar(card.alpha * away);
  }

  // The percolator slab glows on the horizon from the era IV gate (GAME_DESIGN 6) until the real slab takes
  // over near its slot; setHorizon('percolator', opts) takes the card over by hand.
  function updateCards(cam, dt) {
    const ap = defaultPercolator;
    if (ap && (!cards.percolator || cards.percolator.auto)) {
      if (!cards.percolator) cards.percolator = { auto: true, on: false, s: ap.s, x: ap.x, y: ap.y, width: 40, height: 70, alpha: 0, color: null };
      const s = PF.player ? PF.player.s : 0;
      const on = PF.phase !== 'title' && s >= ap.sFrom - 300 && s < ap.sTo - 900;
      cards.percolator.on = on;
      const want = on ? PF.util.smoothstep(ap.sTo - 900, ap.sTo - 2200, s) : 0;
      cards.percolator.alpha = PF.util.damp(cards.percolator.alpha, want, 2, dt);
    }
    for (const k of ['percolator', 'wallA']) {
      const c = cards[k];
      if (c && !c.auto) c.alpha = PF.util.damp(c.alpha, c.on ? 1 : 0, 3, dt);
    }
    const u = skyMat.uniforms;
    cardUniform(cards.percolator, cam, u.uCardA.value, u.uCardAColor.value, PF.data.eras[3] ? PF.data.eras[3].palette.horizon : '#ffd89a');
    cardUniform(cards.wallA, cam, u.uCardB.value, u.uCardBColor.value, PF.data.constants.wallA);
  }

  // ---- the frame ----------------------------------------------------------------------------------------
  function frame(dt) {
    if (!ready) return;
    const cam = PF.render.camera;
    const scene = PF.render.scene;
    const ph = PF.phase;
    const s = PF.player ? PF.player.s : 0;
    const sim = PF.boot.isSimPhase(ph);
    const frozen = ph === 'pause' || ph === 'failed';
    const tdt = frozen ? 0 : dt * (sim ? PF.time.scale : 1);
    clock += frozen ? 0 : dt;

    // which era: follows the player's s; a jump or a rollback snaps, a gate crossing blends over 4 s
    const kind = autoKind(s);
    if (kind !== lastAutoEra) {
      const jumped = Math.abs(s - lastS) > SNAP_DS;
      if (lastAutoEra === null) snapTo(kind, s);
      else if (kind === 'title') snapTo('title', s);
      else if (lastAutoEra === 'title') { if (ph === 'dive') startBlend(kind, DIVE_BLEND); else snapTo(kind, s); }
      else if (jumped) snapTo(kind, s);
      else startBlend(kind, ERA_BLEND);
      lastAutoEra = kind;
      api.era = kind === 'title' ? 'title' : eraIds[kind];
    } else if (kind !== 'title' && Math.abs(s - lastS) > SNAP_DS && targetKind === kind && kind === 3) {
      envDirty = true;   // a jump inside Proof Coast: the sunrise moved
    }
    lastS = s;

    // blend
    targetFor(targetKind, s, cur.target);
    if (blendK < 1) {
      blendK = Math.min(1, blendK + tdt / blendSec);
      const k = PF.util.smoothstep(0, 1, blendK);
      lerpState(cur.from, cur.target, k, cur.state);
      if (!blendMid && blendK >= 0.5) { blendMid = true; envDirty = true; }
      if (blendK >= 1) envDirty = true;
    } else copyState(cur.target, cur.state);
    const st = cur.state;

    // Proof Coast: rebuild the env at percolator and at lean-svm
    if (targetKind === 3 && coastMarks.length) {
      while (coastNext < coastMarks.length && s >= coastMarks[coastNext]) { coastNext++; envDirty = true; }
      while (coastNext > 0 && s < coastMarks[coastNext - 1]) coastNext--;
    }

    // the sun and the lights
    setSunDir(st.keyElevation, api.sunDir);
    const lightDir = setSunDir(Math.max(st.keyElevation, 2.5), v3a);
    key.position.copy(lightDir).multiplyScalar(1000).add(cam.position);
    key.target.position.copy(cam.position);
    key.target.updateMatrixWorld();
    key.color.copy(st.key).convertSRGBToLinear();
    key.intensity = st.keyIntensity;
    hemi.color.copy(st.hemiSky).convertSRGBToLinear();
    hemi.groundColor.copy(st.hemiGround).convertSRGBToLinear();
    hemi.intensity = st.hemiIntensity;
    api.night = st.night;
    api.exposure = st.exposure;
    api.lowpass = st.lowpass;
    api.eraIndex = typeof targetKind === 'number' ? targetKind : -1;
    PF.render.renderer.toneMappingExposure = st.exposure;

    // fog: era values, the zone override (eased over 0.3 s), and 40 km on the title and in the finale
    const camMode = PF.camera ? PF.camera.mode : null;
    let wide = ph === 'title' || ph === 'boot' || camMode === 'title' || camMode === 'finale' || ph === 'end';
    let farTarget = wide ? TITLE_FOG_FAR : st.fogFar;
    let nearTarget = st.fogNear;
    if (ph !== 'dive' && PF.camera && PF.camera.closeTitle) { farTarget = CLOSE_FOG[1]; nearTarget = CLOSE_FOG[0]; }   // the close title shot
    if (ph === 'dive') {
      const k = PF.util.smoothstep(0.2, PF.boot.DIVE_SEC || 1.2, PF.time.t);
      farTarget = Math.exp(Math.log(TITLE_FOG_FAR) + (Math.log(st.fogFar) - Math.log(TITLE_FOG_FAR)) * k);
      fogFarCur = farTarget;
    } else if (ph === 'title' || ph === 'boot' || fogSnap) fogFarCur = farTarget;
    else if (lastAutoEra !== 'title' && Math.abs(fogFarCur - farTarget) > 1) {
      const lambda = wide ? 0.5 : 3;
      fogFarCur = Math.exp(PF.util.damp(Math.log(fogFarCur), Math.log(farTarget), lambda, dt));
    } else fogFarCur = farTarget;
    let zmNear = null, zmFar = null;
    if (sim || frozen) {
      const zm = PF.collide.zoneMods(s);
      if (zm) { zmNear = zm.fogNear; zmFar = zm.fogFar; }
    }
    const zoneOn = zmNear !== null && zmNear !== undefined || zmFar !== null && zmFar !== undefined;
    if (zoneOn) { zoneNear = zmNear !== null && zmNear !== undefined ? zmNear : nearTarget; zoneFar = zmFar !== null && zmFar !== undefined ? zmFar : farTarget; }
    zoneFogW = PF.util.damp(zoneFogW, zoneOn ? 1 : 0, 1 / ZONE_FOG_TAU, tdt || dt);
    const fog = scene.fog;
    fog.near = nearTarget + (zoneNear - nearTarget) * zoneFogW;
    fog.far = Math.max(fog.near + 10, fogFarCur + (zoneFar - fogFarCur) * zoneFogW);
    fog.color.copy(st.fog);   // r128 mixes fog after tone mapping and sRGB encoding: the display value
    fogSnap = false;

    // the dome
    breath = ph === 'title' ? 1 + 0.1 * Math.sin(clock * 1.25) + 0.04 * Math.sin(clock * 0.53) : 1;
    pushUniforms(skyMat.uniforms, st, false);
    skyMat.uniforms.uTime.value = clock;
    skyMat.uniforms.uShift.value = sim || frozen ? s : 0;
    updateCards(cam.position, dt);

    // the ground follows the camera, at the road's altitude under the player minus 60 m (on the close title
    // shot: under the percolator slab it frames)
    const ta = PF.camera && PF.camera.closeTitle && PF.landmarks && typeof PF.landmarks.titleAnchor === 'function' ? PF.landmarks.titleAnchor() : null;
    PF.path.toWorld(Math.max(0, ta ? ta.s : s), 0, 0, v3b);
    groundMesh.position.set(cam.position.x, v3b.y - GROUND_DROP, cam.position.z);
    pushGround(st);
    const gu = groundMat.uniforms;
    gu.uCam.value.copy(cam.position);
    gu.uTime.value = clock;
    gu.uCamH.value = Math.max(1, cam.position.y - groundMesh.position.y);
    gu.uRange.value = Math.max(450, Math.min(9000, gu.uCamH.value * 3.2));

    // the environment: first build on the second frame (out of the boot path), then on demand
    envFrames++;
    if (envDirty && envFrames > 1) rebuildEnv();
  }

  const api = PF.sky = {
    era: null,
    eraIndex: -1,
    sunDir: typeof THREE !== 'undefined' ? new THREE.Vector3(0, 1, 0) : null,
    fog: null,
    env: null,
    night: 0,          // 0 by day to 1 in the Loom night (for the persistent star points)
    exposure: 1,
    lowpass: 2400,     // the era's ambience low-pass in Hz (audio reads it)
    // Snap or blend to an era (id from data). The sky follows the player's era by itself; this holds until
    // the player's era next changes.
    setEra(id, blendSec) {
      if (!ready) return;
      const k = id === 'title' ? 'title' : eraIndex(id);
      api.era = id;
      if (!(blendSec > 0)) snapTo(k, PF.player ? PF.player.s : 0); else startBlend(k, blendSec);
    },
    // The Proof Coast sunrise progress f (0 at the era IV gate, 1 at the tip). It follows the player's s by
    // itself; a number overrides that, null returns to it.
    setProgress(f) { progressOverride = f === null || f === undefined ? null : PF.util.clamp(Number(f) || 0, 0, 1); envDirty = true; },
    rebuildEnv() { envDirty = true; return api.env; },
    // Horizon cards (layer 4): kind 'percolator' (the slab glow) or 'wallA'; opts {on, pos (Vector3) | s, x, y,
    // width, height (metres), color (hex)}; the percolator card defaults to the slab's slot. ('wallA', null) fades
    // Wall A out, ('percolator', null) returns the slab glow to automatic, setHorizon('none') fades every card.
    setHorizon(kind, opts) {
      if (kind !== 'percolator' && kind !== 'wallA') {
        if (kind === null || kind === 'none') { for (const k of Object.keys(cards)) if (cards[k]) cards[k].on = false; }
        return;
      }
      if (opts === null || opts === undefined) {
        if (kind === 'percolator') cards.percolator = null;   // back to the automatic glow
        else if (cards.wallA) cards.wallA.on = false;
        return;
      }
      const prev = cards[kind];
      const anchor = kind === 'percolator' && defaultPercolator && !opts.pos && opts.s === undefined ? { s: defaultPercolator.s, x: 0, y: 35 } : { s: 0, x: 0, y: 0 };
      cards[kind] = Object.assign({ on: true, width: kind === 'wallA' ? 120 : 40, height: kind === 'wallA' ? 50 : 70, alpha: prev ? prev.alpha : 0, color: null }, anchor, opts, { auto: false });
    },
  };

  PF.register('module', 'sky', {
    order: 75,
    init() {
      if (!PF.render.scene || !PF.data) return;
      v3a = new THREE.Vector3(); v3b = new THREE.Vector3(); tmpC = new THREE.Color();
      IN_INV_M = mat3(IN_INV); OUT_INV_M = mat3(OUT_INV);
      build();
      buildStates();
      ready = true;
      snapTo('title', 0);
      lastAutoEra = 'title';
      api.era = 'title';
      PF.bus.on('run:rollback', () => { lastS = -1e9; });    // the next frame snaps to the checkpoint's era
      PF.bus.on('quality:change', () => {
        const n = octaves();
        if (skyMat && skyMat.defines.OCTAVES !== n) { skyMat.defines.OCTAVES = n; skyMat.needsUpdate = true; }
        refreshGround();
      });
    },
    runStart() { progressOverride = null; coastNext = 0; zoneFogW = 0; },
    step() {},
    frame(dt) { frame(Math.max(0, Math.min(0.1, Number(dt) || 0))); },
    reset() { lastS = -1e9; zoneFogW = 0; },
    dispose() {},
  });
}());
