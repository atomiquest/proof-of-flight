/* Proof of Flight · js/render.js · owner LOOK · renderer, scene graph roots, quality tiers, DPR governor, curved-world bend · public API: PF.render */
(function () {
  'use strict';

  // GAME_DESIGN 18: the three quality tiers. The DPR cap is also bounded by the device's own ratio.
  const TIERS = Object.freeze({
    high: Object.freeze({
      name: 'high', dprCap: 1.5, antialias: true, calls: 90, callsHard: 110, triangles: 300000,
      particles: 4096, halos: 256, dressing: 1.0, window: Object.freeze([-150, 900]), atlas: Object.freeze([2048, 1024]),
    }),
    medium: Object.freeze({
      name: 'medium', dprCap: 1.25, antialias: false, calls: 75, callsHard: 90, triangles: 180000,
      particles: 2048, halos: 160, dressing: 0.7, window: Object.freeze([-120, 700]), atlas: Object.freeze([2048, 1024]),
    }),
    low: Object.freeze({
      name: 'low', dprCap: 1.0, antialias: false, calls: 60, callsHard: 70, triangles: 100000,
      particles: 1024, halos: 96, dressing: 0.4, window: Object.freeze([-100, 520]), atlas: Object.freeze([1024, 1024]),
    }),
  });
  const ORDER = ['high', 'medium', 'low'];
  const REACH = { high: Infinity, medium: 340, low: 230 };
  const DPR_STEPS = [1.5, 1.25, 1.0, 0.75];   // the governor's notches, then the tier (GAME_DESIGN 18)
  const DPR_FLOOR = 0.75;
  const BEND_PLAY = 0.00028;                  // GAME_DESIGN 17.5: about 11 m of drop at 200 m
  const EMA_ALPHA = 0.1;
  const SLOW_MS = 20, FAST_MS = 12, SLOW_HOLD = 2, FAST_HOLD = 5, SETTLE_SEC = 2;

  // Appended right after #include <project_vertex> (GAME_DESIGN 17.5).
  const BEND_GLSL = '\nmvPosition.y -= uBend * mvPosition.z * mvPosition.z;\ngl_Position = projectionMatrix * mvPosition;\n';
  const bendUniform = { value: 0 };

  let canvasEl = null;
  let live = false;
  let mode = 'auto';            // the quality setting: 'auto' or a fixed tier
  let autoTop = 'high';         // auto never climbs above the tier it started on
  let lowresExplicit = null;    // setLowres() (bunker_coin)
  let lowresZone = null;        // the zone modifier `lowres` at the player's s
  let govDpr = 1;               // the governor's pixel ratio before the low-res factor
  let lastDraw = 0;
  let fps = 0;
  let emaMs = 16.7;
  let govClock = 0;             // wall-clock seconds since the last governor tick
  let settle = 0;               // seconds left before the governor reads again
  let slowSec = 0, fastSec = 0;
  let lastW = 0, lastH = 0;
  let noBendUntilPlay = true;

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const deviceDpr = () => { const d = Number(window.devicePixelRatio); return Number.isFinite(d) && d > 0 ? d : 1; };

  function isTouch() {
    try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
  }

  function settingMode() {
    if (PF.params.quality) return PF.params.quality;   // ?quality= pins a tier (tests, development)
    const q = PF.settings && PF.settings.quality;
    return q === 'high' || q === 'medium' || q === 'low' ? q : 'auto';
  }

  function autoTier() { return isTouch() ? 'medium' : 'high'; }

  // The highest pixel ratio a tier may use on this device.
  function capFor(tier) { return Math.min(TIERS[tier].dprCap, Math.max(DPR_FLOOR, deviceDpr())); }

  // The governor's ladder of (tier, dpr) notches, best first. Auto walks the DPR down to 0.75 and then the
  // tier; a fixed tier only walks its own DPR.
  function ladder() {
    const out = [];
    const tiers = mode === 'auto' ? ORDER.slice(ORDER.indexOf(autoTop)) : [mode];
    tiers.forEach((tier, k) => {
      const cap = capFor(tier);
      const steps = [cap].concat(DPR_STEPS.filter((d) => d < cap - 1e-6));
      // after the first tier, the lower tiers keep the floor pixel ratio (the DPR is already at 0.75)
      (k === 0 ? steps : [DPR_FLOOR]).forEach((d) => out.push({ tier, dpr: d }));
    });
    return out;
  }

  function notchIndex(list) {
    let best = 0, bestErr = Infinity;
    list.forEach((n, i) => {
      const err = (n.tier === api.quality ? 0 : 10) + Math.abs(n.dpr - govDpr);
      if (err < bestErr) { bestErr = err; best = i; }
    });
    return best;
  }

  function effectiveDpr() {
    const base = PF.params.test ? 1 : govDpr;
    const f = lowresExplicit !== null ? lowresExplicit : lowresZone;
    return f && f > 0 && f < 1 ? Math.max(0.25, base * f) : base;
  }

  function applySize(force) {
    const r = api.renderer;
    if (!r) return;
    const w = Math.max(1, window.innerWidth | 0), h = Math.max(1, window.innerHeight | 0);
    const dpr = effectiveDpr();
    if (!force && w === lastW && h === lastH && dpr === api.dpr) return;
    lastW = w; lastH = h;
    if (dpr !== api.dpr || force) { api.dpr = dpr; r.setPixelRatio(dpr); }
    r.setSize(w, h, false);
    if (canvasEl) canvasEl.classList.toggle('pf-lowres', dpr < 0.7 && !!(lowresExplicit || lowresZone));
  }

  function emitQuality() { PF.bus.emit('quality:change', { tier: api.quality, dpr: api.dpr }); }

  function setTier(tier, dpr) {
    const changed = tier !== api.quality;
    api.quality = tier;
    govDpr = dpr !== undefined ? dpr : capFor(tier);
    const before = api.dpr;
    applySize(true);
    settle = SETTLE_SEC; slowSec = 0; fastSec = 0;
    if (changed || before !== api.dpr) emitQuality();
  }

  function applyMode() {
    mode = settingMode();
    if (mode === 'auto') { autoTop = autoTier(); setTier(autoTop); } else setTier(mode);
  }

  // ---- the governor (GAME_DESIGN 18): one reading a second of the frame-time EMA -----------------------------
  let lastGov = 0;
  function govern() {
    const t = now();
    const dtSec = lastGov ? Math.min(1, Math.max(0, (t - lastGov) / 1000)) : 0;   // wall clock, not the capped frame dt
    lastGov = t;
    if (PF.params.test || !api.renderer) return;
    try { if (document.hidden) return; } catch (e) { /* no document state */ }
    govClock += dtSec;
    if (govClock < 1) return;
    const sec = govClock;
    govClock = 0;
    if (settle > 0) { settle -= sec; return; }
    if (emaMs > SLOW_MS) { slowSec += sec; fastSec = 0; } else if (emaMs < FAST_MS) { fastSec += sec; slowSec = 0; } else { slowSec = 0; fastSec = 0; }
    const list = ladder();
    const i = notchIndex(list);
    if (slowSec >= SLOW_HOLD && i < list.length - 1) setTier(list[i + 1].tier, list[i + 1].dpr);
    else if (fastSec >= FAST_HOLD && i > 0) setTier(list[i - 1].tier, list[i - 1].dpr);
    else if (slowSec >= SLOW_HOLD || fastSec >= FAST_HOLD) { slowSec = 0; fastSec = 0; }
  }

  // ---- the curved world (GAME_DESIGN 17.5) -----------------------------------------------------------------
  function bend(material) {
    if (!material) return material;
    if (Array.isArray(material)) { for (const m of material) bend(m); return material; }
    if (!material.isMaterial || material.isRawShaderMaterial || (material.userData && material.userData.pfBend)) return material;
    material.userData.pfBend = true;
    const protoCompile = THREE.Material.prototype.onBeforeCompile;
    const protoKey = THREE.Material.prototype.customProgramCacheKey;
    const prev = material.onBeforeCompile !== protoCompile ? material.onBeforeCompile : null;
    const prevKey = material.customProgramCacheKey !== protoKey ? material.customProgramCacheKey : null;
    const prevSrc = prev ? String(prev) : '';
    material.onBeforeCompile = function (shader, renderer) {
      if (prev) prev.call(this, shader, renderer);
      shader.uniforms.uBend = bendUniform;
      shader.vertexShader = 'uniform float uBend;\n' +
        shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + BEND_GLSL);
    };
    material.customProgramCacheKey = function () {
      return 'bend' + (prevKey ? '|' + prevKey.call(this) : prevSrc ? '|' + prevSrc : '');
    };
    material.needsUpdate = true;
    return material;
  }

  function bendTarget() {
    const ph = PF.phase;
    const cam = PF.camera ? PF.camera.mode : null;
    if (ph === 'boot' || ph === 'title') return 0;
    if (cam === 'finale' || cam === 'title' || ph === 'end') return 0;
    return BEND_PLAY;
  }

  function updateBend(dt) {
    const target = bendTarget();
    if (PF.phase === 'title' || PF.phase === 'boot') { bendUniform.value = 0; noBendUntilPlay = true; return; }
    if (PF.phase === 'dive') {                       // eases in with the dive (1.2 s of game time)
      bendUniform.value = BEND_PLAY * PF.util.smoothstep(0.15, PF.boot.DIVE_SEC || 1.2, PF.time.t);
      noBendUntilPlay = false;
      return;
    }
    if (noBendUntilPlay && target > 0) { bendUniform.value = target; noBendUntilPlay = false; return; }   // a jump from the title
    const lambda = target < bendUniform.value ? 0.7 : 4;   // the pull-back eases the bend out over its 8 s
    bendUniform.value = PF.util.damp(bendUniform.value, target, lambda, dt);
    if (Math.abs(bendUniform.value - target) < 1e-8) bendUniform.value = target;
  }

  // ---- init and draw -------------------------------------------------------------------------------------
  function init(canvas) {
    if (typeof THREE === 'undefined' || !THREE.WebGLRenderer) throw new Error('THREE is not loaded');
    if (!canvas) throw new Error('no #pf-canvas');
    canvasEl = canvas;
    mode = settingMode();
    autoTop = autoTier();
    const startTier = mode === 'auto' ? autoTop : mode;
    api.quality = startTier;
    // antialias is a context attribute: decided once, from the starting tier, and never changed (GAME_DESIGN 17.1)
    const attrs = { alpha: false, antialias: TIERS[startTier].antialias, depth: true, stencil: false, powerPreference: 'high-performance', premultipliedAlpha: true };
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
    } catch (e) { gl = null; }
    if (!gl) throw new Error('no WebGL context');
    const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: attrs.antialias, alpha: false, stencil: false, powerPreference: 'high-performance' });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.physicallyCorrectLights = false;
    renderer.shadowMap.enabled = false;
    renderer.sortObjects = true;
    api.renderer = renderer;
    api.antialias = attrs.antialias;

    const scene = api.scene = new THREE.Scene();
    scene.autoUpdate = true;
    for (const k of ['sky', 'world', 'hero', 'fx', 'ui3d']) {
      const g = new THREE.Group();
      g.name = 'root:' + k;
      api.roots[k] = g;
      scene.add(g);
    }
    api.camera = new THREE.PerspectiveCamera(62, Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight), 0.3, 2600);
    api.camera.name = 'camera';
    scene.add(api.camera);
    govDpr = capFor(startTier);
    applySize(true);
    window.addEventListener('resize', () => applySize(false));
    PF.bus.on('settings:change', (p) => { if (p && p.key === 'quality') applyMode(); });
    PF.bus.on('phase:change', (p) => {
      if (p.to === 'title') { bendUniform.value = 0; noBendUntilPlay = true; lowresZone = null; }
    });
  }

  function draw() {
    const r = api.renderer;
    const cam = (PF.camera && PF.camera.three) || api.camera;
    if (!r || !cam) return;
    const t = now();
    if (lastDraw) {
      const ms = t - lastDraw;
      if (ms > 0 && ms < 1000) {             // a hidden tab is not a frame time; a slow frame counts, clamped
        emaMs += EMA_ALPHA * (Math.min(ms, 250) - emaMs);
        fps = 1000 / Math.max(1, emaMs);
      }
    }
    lastDraw = t;
    applySize(false);
    r.render(api.scene, cam);
    if (!live) { live = true; canvasEl.classList.add('pf-live'); }
  }

  const api = PF.render = {
    init, draw,
    scene: null,
    roots: { world: null, sky: null, fx: null, hero: null, ui3d: null },
    renderer: null,
    camera: null,                     // the one PerspectiveCamera; PF.camera.three returns it (camera.js drives it)
    antialias: false,
    bend,
    bendUniform,
    BEND_PLAY,
    tiers: TIERS,
    tier() { return TIERS[api.quality] || TIERS.high; },   // the current tier's budget row (GAME_DESIGN 18)
    quality: 'high',
    setQuality(tier) {
      if (!TIERS[tier]) return;
      mode = tier;
      setTier(tier);
    },
    dpr: 1,
    // GAME_DESIGN 18: how far ahead (m) a set piece's heavy parts are drawn on this tier. High draws the whole
    // stream window; Medium and Low hold a part back until it is this near, so a hero far down the road does not
    // spend the budget of the stretch you are in. Drawing only: the simulation never reads it.
    reach() { return REACH[api.quality] || Infinity; },
    setLowres(factor) {
      const f = Number(factor);
      lowresExplicit = factor === null || factor === undefined || !(f > 0) ? null : Math.min(1, f);
      applySize(false);
    },
    info() {
      const ri = api.renderer ? api.renderer.info.render : null;
      return { calls: ri ? ri.calls : 0, triangles: ri ? ri.triangles : 0, dpr: api.dpr, fps: Math.round(fps * 10) / 10 };
    },
  };

  PF.register('module', 'render', {
    order: 85,
    init() {},
    runStart() { lowresZone = null; },
    step() {},
    frame(dt) {
      govern();
      updateBend(Math.max(0, Number(dt) || 0));
      let z = null;
      if (PF.boot.isSimPhase(PF.phase) || PF.phase === 'pause' || PF.phase === 'failed') {
        const m = PF.collide.zoneMods(PF.player.s);
        z = m && m.lowres > 0 && m.lowres < 1 ? m.lowres : null;
      }
      if (z !== lowresZone) { lowresZone = z; applySize(false); }
    },
    reset() { lowresZone = null; },
    dispose() {},
  });
}());
