# Proof of Flight: architecture and module contracts

This file cuts the code into modules with one owner role each, so parts can be built and changed without editing the same files. It sits beside two others:

| file | what it is for |
|---|---|
| `GAME_DESIGN.md` | what the game does; it wins on behaviour and numbers |
| `ARCHITECTURE.md` | how the code is cut up and how the parts talk; it wins on file layout and APIs |
| `ASSETS.md` | the Blender models |

Target: Three.js r128, plain scripts, no bundler, no minifying, no modules.

## 1. Ground rules

1. **One page, its own files.**
   - `index.html` loads only files of the artifact by relative path, and only these kinds: `js/**/*.js`, `css/*.css`, `data/*.json`, `sounds/*.mp3`, `models/*.gltf` and `vendor/*.js`. The model manifest is therefore `data/models.json` (not under `models/`).
   - The only outside hosts are fonts.googleapis.com and fonts.gstatic.com. (The host would also allow scripts from cdnjs.cloudflare.com and cdn.jsdelivr.net/npm/; we use neither.)
   - Three.js r128 and its GLTFLoader are shipped in `vendor/`. Nothing is loaded from a CDN at runtime.
   - Data files are fetched with `fetch()` by relative path at boot; there is no `file://` mode.
2. **One global, `window.PF`.**
   - Every file is an IIFE with `'use strict'` that reads and writes only `PF` (and reads `THREE`).
   - Each file's public API is `PF.<name>` and is assigned only in that file.
3. **One owner per file** (section 2). To change another owner's file, ask its owner. Modules talk through `PF.bus` events (section 13) and the public APIs (sections 5 to 12).
4. **Stubs first.**
   - Before anyone else starts, CORE commits every file in section 3 as a stub. Each stub registers its module with empty lifecycle hooks and its public API with no-op functions that return safe defaults.
   - The hero stubs register all 12 heroes as `{repo, seconds (from Table A), prebuild: true, layout: L => L.basic()}`, and the twist stubs in `twists/early.js` and `twists/late.js` register all 51 twist ids from Table B as `{layout: L => L.basic()}`. So the self-test's "12 heroes" and "51 twists" pass from M0, and every owner replaces a stub in place.
   - The page then boots with zero console errors at every stage.
   - Owners replace their stubs and must keep the API names.
5. **Determinism.** The simulation runs in fixed steps of 1/120 s and uses only `PF.rng` streams. Nothing in the simulation reads wall-clock time, `Math.random()` or frame timing. Render-only code may do as it likes but must not write to simulation state.
6. **Data comes from data.** Every fact shown comes from `data/game-data.json`, which `tools/build-data.py` builds from `data/repos.json` and the tables in `GAME_DESIGN.md`. JS never hard-codes a fact that game-data carries (names, URLs, stars, forks, dates, languages, descriptions, quotes, summaries, badges, ring, star, mote and bug counts); hero and twist code reads `ctx.repo`. The one exception: set-piece labels and constants that GAME_DESIGN section 9 or Table B spell out ("64 shreds, 33 to recover", "1,136 B to 352 B (3.23x smaller)") may be written in the segment file exactly as the design gives them, character for character, because the design already checked them against the research. Nothing else.
7. **Safety rules from the host:**
   - Never call alert, confirm, prompt or `window.open`, and never trigger a download or read the clipboard.
   - Audio and fullscreen start only inside a `click` or `touchend` handler (Enter or Space on a focused button fires `click`), wrapped in try/catch and `.catch()`. Never from keydown, pointerdown or a timer. Pointer lock is never used.
   - Outside links are plain `<a href="https://...">` with no `target` and no handler.
   - localStorage access is only through `PF.save`.
   - Data text reaches the DOM only through `textContent`.

## 2. Roles

| role | owns | depends on (reads) |
|---|---|---|
| **CORE** | `index.html`, `vendor/*`, `js/pf.js`, `js/save.js`, `js/run.js`, `js/boot.js`, `js/debug.js`, `tools/test/*` | everything (integration) |
| **PATH** | `tools/build-data.py`, `data/game-data.json`, `data/hashchain.json`, `js/path.js`, `js/layout.js`, `js/stream.js`, `js/collide.js` | `repos.json`, `GAME_DESIGN.md`, segment defs |
| **PILOT** | `js/input.js`, `js/player.js`, `js/camera.js`, `js/ghost.js`, `js/autopilot.js` | path, collide, run, rings, bugs |
| **PLAY** | `js/rings.js`, `js/pickups.js`, `js/bugs.js`, `js/guns.js` | path, collide, run, fx, assets |
| **WORLD** | `data/models.json` (the model manifest), `js/assets.js`, `js/procgen.js`, `js/landmarks.js`, `js/road.js`, the asset table in `tools/blender/README.md` | path, layout, render, ASSETS.md |
| **LOOK** | `js/render.js`, `js/sky.js`, `js/fx.js`, `js/audio.js`, the 15 sound copies in `sounds/` and their rows in `sounds/CREDITS.md` | path, layout, run |
| **HEROES-A** | `js/heroes/solar.js`, `rbm.js`, `toaster.js`, `loom1.js`, `turbine.js`, `tower_sim.js` | segment API, `PF.layout.shapes`, `PF.ui.hud.readout` |
| **HEROES-B** | `js/heroes/bunker_coin.js`, `percolator.js`, `dts02.js`, `threesat.js`, `lean_svm.js`, `lean_svm_jit.js`, and `js/ending.js` (first: it is part of M1) | segment API, `PF.layout.shapes`, ui |
| **TWISTS** | `js/twists.js`, `js/twists/early.js` (eras I and II, 22 twists), `js/twists/late.js` (eras III and IV, 29 twists) | segment API, `PF.layout.shapes` |
| **UI** | `css/game.css`, `js/ui/sevenseg.js`, `js/ui/hud.js`, `js/ui/card.js`, `js/ui/codex.js`, `js/ui/menus.js`, `tools/build-credits.py`, `data/credits.json` | run, save, data |
| **MODELS M1 to M8** | `tools/blender/models/<id>.py`, `models/<id>.gltf`, `tools/blender/previews/<id>.*` | ASSETS.md (they never edit README.md or `data/models.json`) |

Models are built in the batches of `ASSETS.md`, independently of the code.

CORE owns the three design files and records agreed API changes in them (section 20). A change to Table A or Table B must keep `tools/build-data.py` green.

Why the autopilot sits with PILOT: it is a steering source that writes `PF.input.intent`, exactly like the keyboard, and it needs the same reachability rules as the player. CORE's `PF.debug.autopilot(on)` only calls `PF.autopilot.enable(on)`.

## 3. Files

```
index.html                     CORE    static shell, meta tags, title markup, script tags (section 4)
css/game.css                   UI      every style; themes; HUD; panels; touch controls
vendor/three.min.js            CORE    three@0.128.0 build/three.min.js (byte copy, 603,445 B, sha256 9274bbce...a2c1ce2)
vendor/GLTFLoader.js           CORE    three@0.128.0 examples/js/loaders/GLTFLoader.js (byte copy, 96,550 B, sha256 5c15967b...ec06a3e6)
vendor/gltf-emissive-strength.js CORE  byte copy of tools/blender/gltf-emissive-strength.js
data/game-data.json            PATH    generated (section 13)
data/hashchain.json            PATH    generated: 2,600 SHA-256 chain entries (GAME_DESIGN 9.4)
data/credits.json              UI      generated from sounds/manifest.json + sounds/CREDITS.md
data/models.json               WORLD   the model manifest: ids -> files, shading, nodes, tint, fallback (section 16)
models/<id>.gltf               M1-M8   self-contained glTF per ASSETS.md
sounds/<name>.mp3              LOOK    12 existing + 15 copies (GAME_DESIGN 16)
js/pf.js                       CORE    namespace, registry, bus, rng, colour, cfg, utils
js/save.js                     CORE    storage wrapper, settings, bests, codex, sky bitset
js/run.js                      CORE    run state, scoring, streak, pips, sorry, grade, rollback, snapshot
js/boot.js                     CORE    boot sequence, phases, main loop, hot reload (loaded last)
js/debug.js                    CORE    PF.debug, selfTest, autopilot
js/path.js                     PATH    spline LUT with parallel transport
js/layout.js                   PATH    slots, gates, s mapping, static placements, placement shapes and `basic`, reachability and strand checks
js/stream.js                   PATH    slot lifecycle (build/enter/update/exit), repo/year/era events
js/collide.js                  PATH    path-space collision queries
js/input.js                    PILOT   keyboard, mouse, touch, gamepad -> intent; first-gesture hook
js/player.js                   PILOT   glider state, steering, boost, hitbox, stun, compact form
js/camera.js                   PILOT   chase, title, dive, finale shots; kicks; reduce motion
js/ghost.js                    PILOT   record and replay "your fork"
js/autopilot.js                PILOT   PF.autopilot: deterministic pilot that writes PF.input.intent (section 17)
js/rings.js                    PLAY    ring pool, pull, thread and miss detection, padlock
js/pickups.js                  PLAY    stars, motes, the persistent sky points
js/bugs.js                     PLAY    bugs, formations, pops, exploits, seal sweep
js/guns.js                     PLAY    six auto-fire families and projectiles
js/assets.js                   WORLD   manifest loading, GLTFLoader + plugin, instancing, tint, fallback swap
js/procgen.js                  WORLD   procedural fallback for every model id + procedural-only meshes
js/landmarks.js                WORLD   family landmarks, crests, mirror/patched, vines, badges, gates, dominoes, labels' anchors
js/road.js                     WORLD   plank ribbon, hash tiles, re-weave, lazy tiles, tip
js/render.js                   LOOK    renderer, scene graph roots, quality tiers, DPR governor, curved-world bend
js/sky.js                      LOOK    sky dome, sun and moon, lights, fog, ground, era blending, PMREM env
js/fx.js                       LOOK    particles, halos, trail, blob shadow, label atlas, screen effects
js/audio.js                    LOOK    WebAudio graph, unlock, sound map, loops, ducking
js/twists.js                   TWISTS  the six runtime primitives (wall, zone, companions, grant, prop, label) and the repo-to-twist binding; placement shapes come from PF.layout.shapes
js/twists/early.js             TWISTS  22 twists (eras I and II)
js/twists/late.js              TWISTS  29 twists (eras III and IV)
js/heroes/solar.js             HEROES-A
js/heroes/rbm.js               HEROES-A
js/heroes/toaster.js           HEROES-A
js/heroes/loom1.js             HEROES-A
js/heroes/turbine.js           HEROES-A
js/heroes/tower_sim.js         HEROES-A
js/heroes/bunker_coin.js       HEROES-B
js/heroes/percolator.js        HEROES-B
js/heroes/dts02.js             HEROES-B
js/heroes/threesat.js          HEROES-B
js/heroes/lean_svm.js          HEROES-B
js/heroes/lean_svm_jit.js      HEROES-B
js/ending.js                   HEROES-B  the tip, word gates, vault result, console print, pull-back
js/ui/sevenseg.js              UI      SVG seven-segment digits (HUD, title, end, canvas painter for 3D displays)
js/ui/hud.js                   UI
js/ui/card.js                  UI
js/ui/codex.js                 UI
js/ui/menus.js                 UI      title, pause, settings, credits, failed dialog, end panel, console overlay, toasts
tools/build-data.py            PATH    python3, stdlib only
tools/build-credits.py         UI      python3, stdlib only
tools/test/serve.js            CORE    static server (CommonJS)
tools/test/run.js              CORE    Playwright runner (CommonJS: require('playwright'))
tools/test/checks/*.js         CORE    one file per acceptance check (CommonJS modules)
```

**Shipped artifact:** exactly `index.html`, `css/game.css`, every `js/**/*.js` above, `vendor/*.js`, `data/game-data.json`, `data/hashchain.json`, `data/credits.json`, `data/models.json`, the 27 `sounds/*.mp3` and the `models/<id>.gltf` files named in `data/models.json`. Nothing else: not `tools/`, `design/`, `sounds/library/`, `sounds/manifest.json`, `sounds/CREDITS.md` (its content ships inside `data/credits.json`), `data/repos*.json`, `data/research/`, or the pipeline tests `models/test_crystal.gltf` and `models/hex_tile.gltf` (unless WORLD lists `hex_tile` in the manifest). The total stays under 12 MB: models about 3.7 MB, sounds about 1.3 MB, vendor about 0.7 MB.

**Vendor copies.** Copy from a local three@0.128.0 (`$THREE_DIR`, else `npm install --prefix <your scratch dir> three@0.128.0`; the npm registry is reachable) and check: `sha256sum vendor/three.min.js` = `9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2`, `vendor/GLTFLoader.js` = `5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6`. `vendor/gltf-emissive-strength.js` is `cp tools/blender/gltf-emissive-strength.js vendor/`.

## 4. index.html (CORE writes exactly this skeleton; UI styles it)

```html
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Proof of Flight</title>
<meta name="claude:search" content="Proof of Flight is an unofficial 3D flying game built from 63 public GitHub repositories, laid out in the order they were started from 2013 to 2026. Steer a paper glider down a sky road of landmarks, thread rings, catch the repositories' real star counts as pickups and pop googly-eyed bugs. Painted skies move from a reef afternoon through a copper-threaded night to sunrise. An arcade flyer with a codex of every repository.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=JetBrains+Mono:wght@400;700&family=Space+Grotesk:wght@500;700&display=swap">
<link rel="stylesheet" href="css/game.css">
</head>
<body>
<canvas id="pf-canvas" aria-hidden="true"></canvas>
<main id="pf-ui">
  <section id="pf-title" class="pf-screen" aria-labelledby="pf-title-h">
    <h1 id="pf-title-h">Proof of Flight</h1>
    <p id="pf-title-stats"><span class="pf-7seg" data-n="63">63</span> repos
      <span class="pf-7seg" data-n="1177">1,177</span> stars
      <span class="pf-7seg" data-n="522">522</span> forks
      <span class="pf-7seg" data-n="2013">2013</span> to <span class="pf-7seg" data-n="2026">2026</span></p>
    <nav class="pf-menu" aria-label="Main menu">
      <button id="pf-btn-start" type="button">Start</button>
      <button id="pf-btn-codex" type="button">Codex</button>
      <button id="pf-btn-settings" type="button">Settings</button>
      <button id="pf-btn-credits" type="button">Credits</button>
      <button id="pf-btn-eras" type="button" hidden>Era select</button>
      <button id="pf-btn-turbine" type="button" hidden>Turbine mode</button>
    </nav>
    <p id="pf-title-hint">Tap, click or press Enter to start</p>
    <p class="pf-disclaimer">Unofficial fan game built from the public repositories of
      <a href="https://github.com/aeyakovenko">github.com/aeyakovenko</a>.
      Not affiliated with or endorsed by their author.</p>
  </section>
  <div id="pf-hud" hidden></div>
  <div id="pf-card" hidden></div>
  <div id="pf-toasts"></div>
  <button id="pf-btn-pause" type="button" aria-label="Pause" hidden></button>
  <div id="pf-touch" hidden>
    <button id="pf-btn-boost" type="button" aria-label="Boost"></button>
  </div>
  <div id="pf-grain" hidden></div>
  <div id="pf-dialogs"></div>
  <div id="pf-live" class="pf-sr" aria-live="polite"></div>
</main>
<noscript><p class="pf-noscript">Proof of Flight needs JavaScript and WebGL.</p></noscript>
<!-- load order matters; all defer, so they run in this order after parsing -->
<script defer src="vendor/three.min.js"></script>
<script defer src="vendor/GLTFLoader.js"></script>
<script defer src="vendor/gltf-emissive-strength.js"></script>
<script defer src="js/pf.js"></script>
<script defer src="js/save.js"></script>
<script defer src="js/render.js"></script>
<script defer src="js/sky.js"></script>
<script defer src="js/fx.js"></script>
<script defer src="js/path.js"></script>
<script defer src="js/layout.js"></script>
<script defer src="js/collide.js"></script>
<script defer src="js/stream.js"></script>
<script defer src="js/assets.js"></script>
<script defer src="js/procgen.js"></script>
<script defer src="js/road.js"></script>
<script defer src="js/landmarks.js"></script>
<script defer src="js/input.js"></script>
<script defer src="js/player.js"></script>
<script defer src="js/camera.js"></script>
<script defer src="js/run.js"></script>
<script defer src="js/rings.js"></script>
<script defer src="js/pickups.js"></script>
<script defer src="js/bugs.js"></script>
<script defer src="js/guns.js"></script>
<script defer src="js/twists.js"></script>
<script defer src="js/twists/early.js"></script>
<script defer src="js/twists/late.js"></script>
<script defer src="js/heroes/solar.js"></script>
<script defer src="js/heroes/rbm.js"></script>
<script defer src="js/heroes/toaster.js"></script>
<script defer src="js/heroes/loom1.js"></script>
<script defer src="js/heroes/turbine.js"></script>
<script defer src="js/heroes/tower_sim.js"></script>
<script defer src="js/heroes/bunker_coin.js"></script>
<script defer src="js/heroes/percolator.js"></script>
<script defer src="js/heroes/dts02.js"></script>
<script defer src="js/heroes/threesat.js"></script>
<script defer src="js/heroes/lean_svm.js"></script>
<script defer src="js/heroes/lean_svm_jit.js"></script>
<script defer src="js/ending.js"></script>
<script defer src="js/ui/sevenseg.js"></script>
<script defer src="js/ui/hud.js"></script>
<script defer src="js/ui/card.js"></script>
<script defer src="js/ui/codex.js"></script>
<script defer src="js/ui/menus.js"></script>
<script defer src="js/audio.js"></script>
<script defer src="js/ghost.js"></script>
<script defer src="js/autopilot.js"></script>
<script defer src="js/debug.js"></script>
<script defer src="js/boot.js"></script>
</body>
</html>
```

**Rules for the skeleton:**
- Scripts register themselves and do no work at load time beyond defining things. All work starts in `boot.js`.
- `css/game.css` must set `html, body { height: 100%; margin: 0; overflow: hidden; background-color: #b9bfb6; background-image: linear-gradient(#78aecb, #f3c89a); }`, so the first paint is the Reef sky with the title on it.
- The canvas is `position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none`.
- `#pf-ui` is `position: fixed; inset: 0; pointer-events: none`, and its children re-enable pointer events.
- Every edge-anchored element (both HUD bands, `#pf-title`'s panel, `#pf-btn-pause`, `#pf-touch`, `#pf-card`, `#pf-toasts`, every dialog) adds `env(safe-area-inset-*)` to its own padding or offset. That is the condition for `viewport-fit=cover`.
- `#pf-title` is one opaque rounded theme panel (GAME_DESIGN 15.2), not text on the sky, so it reads in all three themes. Theme CSS keys off `html[data-theme="dark"]`, `html[data-theme="light"]` and, with no attribute, `@media (prefers-color-scheme: dark)`.
- `#pf-btn-pause` is shown in play on every device; `#pf-touch` (boost) only on touch (`matchMedia('(pointer: coarse)')` or the first touch event).
- Icons are inline SVG written in code; no emoji, no icon fonts.
- If `new THREE.WebGLRenderer()` throws or `getContext('webgl')` is null, boot shows a line in the title panel ("This game needs WebGL; the codex and credits still work"), keeps Codex and Credits working from data, and hides Start. No console error is logged for this case (a `console.warn` only).

**Stable DOM ids:**
- In the skeleton: `pf-canvas`, `pf-ui`, `pf-title`, `pf-hud`, `pf-card`, `pf-toasts`, `pf-touch`, `pf-btn-*`, `pf-grain`, `pf-dialogs` and `pf-live`.
- Built by UI inside `#pf-dialogs`: `pf-codex`, `pf-pause`, `pf-settings`, `pf-credits`, `pf-failed`, `pf-end` and `pf-console`.
- Buttons built by UI: `pf-btn-resume`, `pf-btn-restart`, `pf-btn-quit`, `pf-btn-rollback`, `pf-btn-admit`, `pf-btn-replay`, `pf-btn-to-title`, `pf-btn-fullscreen` and `pf-btn-close-<panel>`.
- Tests and the debug API use these ids. Never rename them.

## 5. PF core (`js/pf.js`, CORE)

```js
PF.version = '1.0.0';
PF.cfg = {                         // constants; values from GAME_DESIGN, owned by CORE
  STEP: 1/120, SEED: 20261219,
  corridor: { xMin: -8, xMax: 8, yMin: 1, yMax: 11 }, start: { x: 0, y: 6 },
  speed: { base: 40, top: 52, boost: 1.7, turbine: 1.35, assist: 0.85, cap: 90 },
  steer: { omega: 10, omegaWell: 4, zeta: 0.9, vxMax: 14, vyMax: 11, keyAccel: 60 },
  pull: { mouse: 1.3, touch: 1.5, assist: 1.7, range: 30, weight: 0.7 },
  hit: { r: 0.85, rCompact: 0.64, stun: 0.8, bugR: 0.8 },   // walls test the centre point; spheres, boxes and bugs test r (GAME_DESIGN 4.2)
  strand: { dxPerDs: 0.25, dyPerDs: 0.2, xMax: 7.5, yMin: 1.5, yMax: 10.5 },   // star rules (GAME_DESIGN 4.4)
  pickup: { star: 1.6, starTouch: 1.9, starAssist: 2.1, mote: 1.8 },
  tiers: [4, 12, 28, 60, 124],     // x2, x4, x8, x16, x32
  pips: 3,
  points: { star: 10, mote: 2, ring: 100, ringExtra: 25, bug: 25, exploit: 50, hero: 500 },
  boost: { drain: 0.25, mote: 0.02, star: 0.01, ring: 0.08, start: 0.30 },
};
PF.register(kind, id, def)   // kind: 'module' | 'hero' | 'twist' | 'procgen'; throws on duplicate id
PF.get(kind, id)             // def or undefined
PF.list(kind)                // array of defs in registration order
PF.bus.on(name, fn)          // returns an off() function; handlers run synchronously, in order
PF.bus.once(name, fn)
PF.bus.emit(name, payload)   // payloads are plain objects; never mutate them
PF.rng(seed)                 // mulberry32: { next() [0,1), int(a, b) inclusive, range(a, b), pick(arr), shuffle(arr), chance(p) }
PF.hash32(str)               // FNV-1a 32-bit
PF.seedFor(name, stream)     // (PF.hash32(name) ^ PF.cfg.SEED ^ stream) >>> 0; stream 1 = layout, 2 = runtime, 3 = fx
PF.color(hex)                // new THREE.Color(hex).convertSRGBToLinear()   (r128 Color.set is linear)
PF.colorInto(hex, color)     // same, into an existing Color
PF.util = { clamp, lerp, invLerp, smoothstep, damp(cur, target, lambda, dt), approach(cur, target, maxDelta),
            fmtInt(n) /* 1,177 */, fmtDate(iso), pad(n, w), base64FromBits(bits), bitsFromBase64(str, n) };
PF.tmp = { v3: [8 Vector3], q: [4 Quaternion], m4: [4 Matrix4], c: [4 Color] }   // scratch, never kept across calls
PF.time = { t: 0, scale: 1, frame: 0 };   // t = sim seconds since run start
PF.phase = 'boot';            // read-only outside boot.js; change with PF.boot.setPhase()
PF.data = null;               // game-data.json after boot
PF.settings = {};             // live settings (PF.save owns persistence)
```

**Module definition** (`kind = 'module'`), used for every system:

```js
PF.register('module', 'rings', {
  order: 40,                 // step and frame order, ascending (table below)
  init() {},                 // once, after data, path and layout are ready
  runStart(opts) {},         // a new run starts (opts: { mode: 'normal'|'turbine'|'era', era })
  step(dt) {},               // fixed simulation step, only in phases 'dive', 'play', 'ending'
  frame(dt, alpha) {},       // every rendered frame (visual only), all phases
  reset(checkpoint) {},      // rollback to an era checkpoint ({ era, s })
  dispose() {},
});
```

**Order numbers** (fixed):

| order | module |
|---|---|
| 9 | autopilot (writes `PF.input.intent` when on) |
| 10 | input |
| 20 | player |
| 25 | stream (segments step here) |
| 40 | rings |
| 41 | pickups |
| 42 | bugs |
| 43 | guns |
| 45 | collide |
| 50 | run |
| 55 | ghost |
| 60 | camera |
| 65 | landmarks and road |
| 70 | fx |
| 75 | sky |
| 80 | ui (hud, card) |
| 90 | audio |
| 99 | debug |

`step` runs in that order. `frame` runs in that order, and then `PF.render.draw()`.

## 6. Boot, phases, main loop, hot reload (`js/boot.js`, CORE)

**Boot entry** (the last lines of `boot.js`):

```js
const start = (hotData) => PF.boot.start(hotData || {});
window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
```

**`PF.boot.start(hot)`:**
0. First, synchronously: `window.claude?.hot?.snapshot?.(() => PF.run.snapshot())`. Until the run module is ready, `PF.run.snapshot()` returns `{v: 1, phase: PF.phase}`. Registering before any await means the host can always take a snapshot.
1. `PF.save.load()` reads settings, falling back to memory on any storage error.
2. `PF.render.init(document.getElementById('pf-canvas'))` creates the renderer, scene roots and camera. If it throws (no WebGL), show the no-WebGL line (section 4), keep Codex and Credits, and stop here after step 4's data fetch.
3. UI's `PF.ui.menus.titleShell()` wires the static title buttons.
4. Fetch `data/game-data.json` and `data/hashchain.json` in parallel, into `PF.data` and `PF.data.hashchain`.
5. `PF.layout.build(PF.data)` computes slots and gates. `PF.path.build(PF.layout.pathOps(), PF.layout.length)` builds the LUT. `PF.layout.place()` makes the static placements.
6. Call `init()` on every module in order.
7. `PF.assets.load('data/models.json')`, non-blocking; fallbacks are used until models arrive.
8. `PF.stream.prebuildHeroes()` builds every hero hidden.
9. `PF.camera.set('title')` and `PF.boot.setPhase('title')`. Emit `boot:ready`.
10. (The snapshot function was registered in step 0.)
11. If `hot.v === 1 && (hot.phase === 'play' || hot.phase === 'pause')`, then `PF.run.restore(hot)` and `setPhase('pause')`.
12. In `?test=1` or `?debug=1`, run `PF.debug.selfTest()` and log the result with `console.info`, or `console.error` per issue.

**Phases:**

| phase | entered by |
|---|---|
| `boot` | page load |
| `title` | boot, quit, end |
| `dive` | Start; lasts 1.2 s of game time, then `play` |
| `play` | the end of the dive, resume |
| `pause` | P, Esc, the button, blur, a hidden tab |
| `failed` | 0 pips (dialog) |
| `ending` | the tip (word gates, console, pull-back) |
| `end` | the end panel |

Every phase timer (dive, slow-motion, rollback fade, word gates, console, pull-back) runs on game time (`PF.time.t`), never on `setTimeout` or wall-clock time, so headless steps drive a whole run to `end`.

`PF.boot.setPhase(name)` is the only way to change phase. It emits `phase:change {from, to}`.

**Main loop:**

```js
function frame(nowMs) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (nowMs - last) / 1000); last = nowMs;
  if (PF.debug.isHeadless()) return;   // headless: only PF.debug.step() advances the sim
  if (!PF.autopilot.on) PF.input.sample();   // once per rendered frame; intent is constant within it
  if (SIM_PHASES.has(PF.phase)) {
    acc += dt * PF.time.scale;
    const max = Math.ceil(8 * Math.max(1, PF.time.scale));
    let n = 0;
    while (acc >= PF.cfg.STEP && n < max) { stepAll(PF.cfg.STEP); acc -= PF.cfg.STEP; n++; }
    if (n === max) acc = 0;          // drop time rather than spiral
  }
  frameAll(dt, acc / PF.cfg.STEP);
}
function stepAll(dt) { for (const m of byOrder) m.step && m.step(dt); PF.time.t += dt; }
PF.boot.stepAll = stepAll;           // PF.debug.step() calls it in a synchronous loop
```

- `PF.input.sample()` runs once per rendered frame before the steps. While `PF.autopilot.on`, it is skipped and the autopilot writes `PF.input.intent` in its own step (order 9), so headless runs steer too.
- Headless (`PF.debug.headless(true)`): the rAF loop neither steps nor renders. `PF.debug.step(sec)` runs `round(sec / STEP)` steps through `PF.boot.stepAll` and calls `PF.ui.hud.frame()` every 0.25 s of game time. Nothing else advances the simulation, so a headless run is deterministic.

## 7. Path space (`js/path.js`, `js/layout.js`, `js/stream.js`, `js/collide.js`; PATH)

### 7.1 Coordinates
- **World:** +Y up. The road starts at (0, 120, 0) heading -Z, which is "east" (toward the 2026 sunrise).
- **The sun direction:**

  ```
  az = 30° left of -Z
  sunDir = normalize(-sin30°·cos(e), sin(e), -cos30°·cos(e))
  ```

  where e is the era elevation from `PF.data.eras`.
- **Path space:** (s, x, y). s is metres along the road (0 to `PF.path.length`), x is right-positive lateral and y is height above the road surface. The world position is P(s) + x·B(s) + y·N(s). T is forward, N is up and B = T × N is right.

### 7.2 The LUT (`PF.path`)
`build(ops, length)` builds the path:
1. Integrate heading ψ and pitch at 1 m steps from s = 0.
2. ψ' = meander(s) + Σ ops' turn rates. The meander is `0.0006·sin(2πs/1800 + φ1) + 0.0004·sin(2πs/700 + φ2)` with φ from the `'path'` rng stream. The meander's own accumulated heading is clamped to ±25° around east by easing it; the ops are never clamped. Each segment's turn ops must sum to 0° or ±360° (solar turns -150° then +150°; percolator's helix is 360°), so the mean heading stays east; `selfTest` reports a segment whose turns do not.
3. Altitude follows the ops' climb and dip targets through a critically damped filter (τ = 0.6 s at the local nominal speed).
4. Sample positions P at every metre.
5. Build frames by parallel transport: T_i = normalize(P_(i+1) - P_(i-1)). N_0 is world up made orthogonal to T_0. Each N_(i+1) is N_i rotated by the minimal rotation taking T_i to T_(i+1) (a quaternion from unit vectors). Then correct toward world up, so roll never drifts on our near-level road:

   ```
   N = normalize(N + 0.05 · (up - (up·T)·T))
   B = T × N
   ```

6. Store Float32Arrays `P`, `T`, `N` and `B` (3 floats each per metre; about 1 MB for 20,963 m) and `heading` (1 float per metre).

The API:

| function | returns |
|---|---|
| `PF.path.length` | the road length in metres |
| `PF.path.frameAt(s, out)` | `{p, t, n, b}` Vector3s, interpolated between samples and renormalised; out is reused |
| `PF.path.toWorld(s, x, y, outV3)` | the world position |
| `PF.path.matrixAt(s, x, y, outM4, opts)` | a matrix whose basis faces travel: X = B, Y = N, Z = -T, so a -Z-front asset faces forward. `opts.facing: 'back'` gives X = -B, Z = T (it faces the approaching player); `opts.yaw`, `pitch` and `roll` are in radians, and `opts.scale` is a number or Vector3 |
| `PF.path.headingAt(s)` | radians |
| `PF.path.overview(step = 10)` | a Float32Array of positions for the title line |

**Path ops** (static data supplied by segment defs, gathered by `PF.layout.pathOps()`):

```js
{ s0, s1, turn: degrees /* + is right, - is left, spread evenly over [s0, s1] */,
  climb: metres /* + up, - down, eased in and out */, helix: { degrees, climb, radius? } /* turn + climb */ }
```

Segment defs write ops in slot seconds as `{at, len, turn | climb | helix}`; `PF.layout.pathOps()` converts them to `{s0, s1, ...}` with the slot's s0 and v before `PF.path.build` runs. Examples: solar `[{at: 0.3, len: 0.8, climb: -6}, {at: 0.6, len: 3.0, turn: -150}, {at: 4.0, len: 5.0, turn: 150}, {at: 9.5, len: 1.0, climb: 6}]`; percolator `[{at: 1.0, len: 14.0, helix: {degrees: 360, climb: 40}}]`; percolator-stress-test `[{at: 2.0, len: 1.0, climb: -30}, {at: 5.5, len: 1.5, climb: 30}]`.

### 7.3 Layout (`PF.layout`)
`build(data)`:
- Builds slots from `data.repos` (already in timeline order, with slot seconds, gaps and gates from the build script).
- `slots[index] = { index, n, repo, era, t0, seconds, v, s0, s1, sMid, gapBefore, yearGate: {year, s} | null, eraGate: {era, s0, s1, reprise} | null }`, with index 0 to 62.
- s0 accumulates seconds × v of each piece (intro, gaps, gates, slots), using the v of the slot that follows, with the GAME_DESIGN 5.4 rounding. build-data already wrote the full-precision `slot.s0Exact` and `slot.t0Exact` (before the display rounding of Table A) and every gate's s into game-data; layout copies them and never re-derives them, so there is one source of truth.
- Also `eras[]`, `years[]`, `tip = { s0, s1, wordGates: [8 s values] }` and `length`.

`place()` makes the static placements of every slot:
- For a hero, from `def.layout(L)`.
- For a twist, from `def.layout(L)` if present, else from the `basic` rules (GAME_DESIGN 4.3 to 4.5).
- Converts every `ds` (seconds) to absolute s.
- Stores `placements[i] = { rings: [], stars: [], motes: [], bugs: [], walls: [], hazards: [], zones: [], wells: [], labels: [] }`.

The other functions:

| function | does |
|---|---|
| `slotAt(s)` | the slot index |
| `slotOf(name)` | the slot of a repo |
| `eraAt(s)` | era id |
| `progressInEra(s)` | 0 to 1 |
| `dateAt(s)` | 'YYYY-MM-DD', interpolated (GAME_DESIGN 5.5) |
| `vNominalAt(s)` | the nominal speed |
| `nextRingAfter(s)` | `{slot, ring}` |
| `checkReachability()` | an issues list (GAME_DESIGN 4.3 formula, walls must have an opening reachable from the previous one, and every star passes `shapes.checkStrands`) |

**Layout context** L, passed to `def.layout`. It is pure, with no THREE objects:

```js
L = { repo, slot, rng /* stream 1 */, cfg: PF.cfg,
      ds(sec) /* -> metres from s0 */, sAt(sec) /* -> absolute s */,
      station(col, row) /* -> {x, y}: cols -1|0|1 -> x -5|0|5, rows 0|1|2 -> y 3|6|9 */,
      vineX /* -6.5 | +6.5 | null */, ringRadius: repo.rings.radius, ringCount: repo.rings.count,
      shapes: PF.layout.shapes, basic: () => PF.layout.basic(L) }
```

**Placement shapes** (`PF.layout.shapes`, PATH; pure; every function returns plain placement objects with `ds` in seconds, ready to return from `layout()`):

```js
stars(shape, n, L, opts)      // -> [{ds, x, y}] as ridable strands (GAME_DESIGN 4.4)
                              //    shape: line, lambda, helix, grid, coil, frames, ring, gearRing, lanes, lines, lattice, sparse, tree, wave, text
                              //    opts: { ds0, ds1, x0, y0, width, height, strands, text }  (defaults: the middle 60% of the slot, centred)
motes(path, n, L, opts)       // -> [{ds, x, y}]     path: line (the racing line), ladder, tree, graph, strip
bugs(formation, n, L, opts)   // -> [{ds, x, y, kind, motion}]  formation: drift, swarm, helix, grid, chase, split, boss, lanes, gearRing, coil, frames, lattice, lambda
rings(pattern, n, L, opts)    // -> [{ds, x, y, kind?, drift?, shrinkShut?, stunPass?}]  pattern: single, arc, stagger, drift, conveyor, keyhole, dashed, gear, lanes
basic(L)                      // -> the whole placement object of the `basic` twist (GAME_DESIGN 4.3 to 4.5 and 10)
checkStrands(stars, v)        // -> issues; selfTest runs it on every slot's stars
```

- `basic` honours `repo.rings.fixed` (`[{x, y}]` for the first rings, set by build-data for aeyakovenko.github.io `[{x: 0, y: 6}]` and aws `[{x: -6.5, y: 6}]`, GAME_DESIGN 3.2), and seeds everything else from `L.rng`.
- `twists.js` (TWISTS) builds on these and never re-implements them.

### 7.4 Stream (`PF.stream`)
- **Active window:** slot i is active while s0 - 900 ≤ player.s ≤ s1 + 150 (the window shrinks per quality tier, GAME_DESIGN 18). Twists build on entering the window and dispose on leaving. Heroes are prebuilt and toggled visible.
- **Calls:** `build(ctx)` once, `enter(ctx)` when s ≥ s0 - 60, `update(ctx, dt)` each step while s0 - 60 ≤ s ≤ s1 + 40, `exit(ctx)` after s1 + 40, `frame(ctx, dt, alpha)` while visible, and `reset(ctx)` on rollback for slots at or after the checkpoint.
- **Events:** `repo:approach` 2.0 s before the slot's first ring, `repo:enter` and `repo:exit`, `year:pass` and `gate:era`.
- **Hero lifecycle, automatic:** for a hero slot the stream emits `hero:start {hero}` when the player crosses s0 and `hero:end {hero}` when they pass s1. The hero calls `ctx.hero.result(success, label)` at most once; if it has not by s1, the stream emits `hero:result {hero, success: false}` itself. So each `hero:start` fires exactly once per pass, whatever the hero code does. Rollback re-arms the slots it resets.
- `prebuildHeroes()` and `jumpTo(s)` (rebuilds the window; slots before s count as passed and uncommitted, or committed when `PF.debug.force('commitAll')` is on).

### 7.5 Collisions (`PF.collide`)
Everything is checked in path space by sweeping the player from the previous step's (s, x, y) to this step's.
- **Static colliders** are registered per slot at stream-in:
  - Walls: `{ s, thickness, cells: {cols, rows, x0, x1, y0, y1, open: bitmask, soft: bitmask}, closeAt?, openAt?, membrane: bitmask }`.
  - Hazards: `{ shape: 'sphere'|'box'|'slab', s, x, y, r | hx, hy, hs, moving?: fn(tau, out) }`, where `moving` writes `{s, x, y}` into `out` from the slot's progress time τ (GAME_DESIGN 9).
  - Zones: `{ s0, s1, mods }`.
  - Wells: `{ s0, s1, x, y, k, cap }`; `wellAt(s, x, y, outV2)` returns the summed acceleration `{ax, ay}` (a = k / (d² + 25) toward the centre, capped at cap; ay at a quarter) and whether any well is active.
- **What tests what:** wall cells test the player's centre point at the crossing; hazards and movers test the hitbox sphere (`PF.player.hitR`); bugs test `hitR + cfg.hit.bugR` (GAME_DESIGN 4.2).
- **Dynamic colliders** ask each frame: `PF.bugs.forEachNear`, plus movers registered by segments (`addMover({id, getPos(out), r, onHit})`).
- **Per step:** colliders sit in an array sorted by s with a moving cursor (amortised O(1)). A wall is crossed when the swept segment passes its s; the crossing (x, y) is interpolated, and a blocked cell means `PF.run.sorry(cause, repo)`. Spheres use the closest approach in the step. Rings are handled by `PF.rings`, which uses the same crossing helper `PF.collide.crossing(sPrev, s, sAt) → t`.
- **API:**

  ```js
  addWall(o)        // returns id; also addHazard(o), addZone(o), addMover(o)
  remove(id)
  clearSlot(i)
  zoneMods(s)       // merged modifiers at s: {speed, hitbox, fire, fogNear, fogFar, lowres, streakFrozen, lanes}
  wellAt(s, x, y, out)
  query(s, x, y, r) // the colliders hit
  ```

- **Who applies each zone modifier** (each owner reads `PF.collide.zoneMods(PF.player.s)` once per step or frame): `speed` and `hitbox` player.js; `fire` guns.js; `fogNear` and `fogFar` sky.js (eased over 0.3 s); `lowres` render.js (`setLowres`); `streakFrozen` run.js; `lanes` collide.js itself (lane walls). Multipliers multiply; fog takes the nearest value. A segment never pokes another module's state directly.

## 8. Player, camera, input, ghost (PILOT)

`PF.input`:
- `sample()`
- `intent = { mode: 'absolute'|'velocity'|'relative', tx, ty, vx, vy, boost: bool, precision: bool }`
- `bindTouch()` uses `#pf-btn-boost`; `#pf-btn-pause` is bound for every device.
- `firstGesture` is a bool. On the first `click` or `touchend` anywhere on the page (capture phase) it emits `input:gesture` synchronously inside that handler, and audio unlocks in that call stack. Keydown and pointerdown never count (host rule); Enter or Space on a focused button fires `click`, which does.
- During play it calls `preventDefault` on arrows, WASD, Space, P, C and M. It never requests pointer lock; the relative mouse mode uses `movementX/Y` of ordinary pointer events.
- Emits `input:action {action}` for pause, codex, mute, fullscreen, confirm and back.
- Gamepad support reads `navigator.getGamepads()` inside `sample()` and is wrapped in try/catch.

`PF.player` (state read by everyone, written only by player.js):

```js
{ s, x, y, vx, vy, speed, vNominal, boosting, boostMeter /* 0..1 */, hitR, stunnedUntil, invulnUntil,
  compact: bool, speedMul /* product of zone, sling, turbine, assist and debug */,
  worldPos /* Vector3 for render, interpolated */, model /* Object3D */ }
```

- The run starts at `s 0, x cfg.start.x, y cfg.start.y` with the target there too.
- Each step: read `PF.input.intent` (or the autopilot's), apply the ring pull (`PF.rings.nextAhead`), run the damped spring toward the target, add `PF.collide.wellAt(...)` to the velocity and use `cfg.steer.omegaWell` while a well is active (eased over 0.3 s), clamp to the speed caps and the corridor, then advance s by `vNominal × speedMul × (boosting ? 1.7 : 1) × dt`.

| function | does |
|---|---|
| `impulse(mul, decaySec)` | a speed impulse (the solar sling) |
| `setCompact(on)` | the 352 B form |
| `stun()` | stun after a sorry |
| `isInvulnerable()` | read |
| `fillBoost(k)` | add to the boost meter |
| `teleport(s, x, y)` | used by debug and rollback |

Events: `boost:start`, `boost:end`, `player:stun`.

`PF.camera`:

| function | does |
|---|---|
| `set(mode, opts)` | mode is 'title', 'dive', 'chase' or 'finale'; it eases between shots. 'title' and 'finale' use near 2 m and far 60,000 m; 'chase' uses 0.3 and 2,600 (the dive eases between them in its last 0.3 s) |
| `kick(deg, sec)` | an FOV kick; a no-op with reduce motion |
| `shake(amp, sec)` | a no-op with reduce motion |
| `fovBase` | read |
| `three` | the `THREE.PerspectiveCamera` |

`PF.ghost`:
- `record()` runs in step.
- `saveIfBest(result)`, `load()`, `show(on)`.
- The ghost mesh is the glider model in translucent white with a "your fork" label.

## 9. Rings, pickups, bugs, guns (PLAY)

`PF.rings`:

```js
spawn({ slot, repo, s, x, y, r, kind: 'language'|'plain'|'glass'|'copper'|'checkpoint'|'bonus',
        gun?: {family, level}, drift?: {amp, hz}, shrinkShut?: {s, alignR}, path?: fn(tau, out) /* writes {x, y} */,
        stunPass?: bool /* bv-rs */, label?: string, commits: bool /* false for checkpoint and bonus */,
        onThread?: fn(handle) })
// -> handle { id, s, x, y, r, threaded, alive }
nextAhead(s)          // the pull target: {x, y, r, s} of the nearest live committing ring with 0 < Δs ≤ 30 m, or null
clearSlot(i)
```

- Every step it checks crossings and the ring pull (the pull shifts `PF.input` intent through `PF.player`).
- It emits `ring:thread {slot, repo, ring, kind, first, gun}`. The first commit of a repo calls `PF.run.commit(repo)`, and a language ring calls `PF.guns.set()`.
- When a repo's last committing ring passes without a commit, it emits `ring:miss {slot, repo}` and calls `PF.run.miss(repo)`.
- While the player is stunned, rings show the padlock child and do not commit, unless `stunPass` is set.
- For proof repos (`repo.proof`), a commit also calls `PF.bugs.sweep(repo)`.

`PF.pickups`:
- `star({id, slot, repo, s, x, y})`, `mote({slot, repo, s, x, y, kind?: 'mote'|'frame'|'shred'})` and `clearSlot(i)`.
- Events: `star:catch {repo, id}` and `mote:catch {repo, kind}`.
- `PF.pickups.sky`: `init(positions)`, `markCaught(id)`, `count()`, `bits()` and `setFromBits(b64)`. It holds the persistent 1,177-point Points object. `PF.save` stores its bits.

`PF.bugs`:

```js
spawn({ slot, repo, s, x, y, kind: 'normal'|'armoured'|'chaser'|'harmless'|'boss', hp,
        motion?: {bobAmp, bobHz, driftToPlayer, vs, path?: fn(t)}, formation?: string, tint?: hex })
damage(bug, n, by)
forEachNear(s, range, fn)
popAll(filter)
clearSlot(i)
latched()             // the latched exploits
sweep(repo)           // the seal: pops latched exploits and bugs within 40 m ahead; returns the count
```

- Events: `bug:pop`, `bug:escape`, `exploit:latch` and `seal:sweep`.
- Exploits are on only when `PF.layout.slotAt(s) >= slotOf('percolator')`.
- Before an escaping bug becomes an exploit, bugs.js calls `PF.guns.keeperIntercept(bug)`. If a percolator-cli keeper is left, both pop (`bug:pop` with `by: 'keeper'`) and the keeper is used up.
- Rendering uses one InstancedMesh per bug part (shell, belly, wings, eyes, pupils) from `PF.assets.instanced('bug', 96)`, with squash-and-stretch through per-instance scale.

`PF.guns`:
- `set(family, level)` (follows the level rules in GAME_DESIGN 4.5), `temp(family, level, sec)`, `rateMul(k, sec)` and `extraShooters(n, sec)` (distcc's 3 ghost gliders).
- `keepers(n)` starts percolator-cli's keepers (they fly to the tip); `keeperIntercept(bug)` returns true and uses one up if any are left.
- Until the six families land (cut item 4), `set()` keeps a single Bolt gun and only records the family for the HUD.
- Projectiles come from pools. Event: `gun:swap`.

## 10. World: assets, procgen, landmarks, road (WORLD)

`PF.assets`:
- `load(url)` (called with `'data/models.json'`) returns a Promise and resolves after the core and era I models (the rest keep loading). A failed or missing file is a `console.warn`, never an error: the fallback simply stays.
- `ready(id)` → bool.
- `get(id)` returns a **holder** `THREE.Group`. Its one child is the procedural fallback until the model arrives, then a clone of the loaded scene (sharing geometry and materials). On arrival the holder swaps its child and emits `asset:ready {id}`. Node names are identical in both, so `holder.getObjectByName('rotor')` always works, but a node reference cached before the swap goes stale: re-fetch on `asset:ready` (heroes are prebuilt at boot, so this happens to them).
- `instanced(id, max, opts)` is the instancing API that PLAY (rings, bugs) and WORLD (landmarks, crests, dressing) share:

  ```js
  const set = PF.assets.instanced(id, max, { variant: 'solid' | 'glass', tint: { materialName: hex } });
  // one THREE.InstancedMesh per (node, material) primitive, all inside set.group (add it to a root once)
  set.setAt(i, rootM4)                  // instance i's root transform, world space
  set.setNodeAt(i, nodeName, localM4)   // optional pose of an animated node relative to its rest pose (gear spin, wing flap, pupils)
  set.setColorAt(i, materialName, hex)  // per-instance colour of a tintable material (sRGB hex, converted with PF.color)
  set.setVisibleAt(i, nodeName, on)     // hide one node of one instance (a zero-scale matrix): ring notches, the padlock
  set.count = n                         // live instances, 0..max; at 0 every mesh of the set is visible = false
  set.commit()                          // upload what changed since the last commit; call once per frame
  set.dispose()
  ```

  An instance matrix is root × the node's rest matrix × its pose. When the real model replaces the fallback, the set rebuilds its meshes and replays every stored root, pose, colour and visibility, so callers never re-set anything. `variant: 'glass'` is a separate set that uses the shared glass material (mirror forks).
- `material(name)` returns the shared materials: `glass`, `copper`, `paper` and `seal`.
- Loading uses `new THREE.GLTFLoader()` with `loader.register(p => new THREE.GLTFEmissiveStrengthPlugin(p))`. After a load it checks the manifest's required nodes; if any is missing, it warns once (`console.warn`) and uses the fallback.
- Shading: models whose manifest `shading` is `lambert` have each material converted to `MeshLambertMaterial` on load (color, vertexColors, emissive, emissiveIntensity, opacity and transparent kept; metalness and roughness dropped). `standard` models keep the loader's `MeshStandardMaterial` with `envMapIntensity` from GAME_DESIGN 17.3. Fallbacks use the same shading as their id.
- Every loaded material, every instanced material and every fallback material gets the curved-world patch through `PF.render.bend(mat)`.

`PF.procgen`:
- `PF.register('procgen', id, () => Object3D)` must exist for **every** manifest id.
- A fallback has the same node names (all the animated ones), origin, axes, scale in metres and material colours as ASSETS.md.
- The file also exports procedural-only builders: `PF.procgen.star()`, `mote()`, `hexTile()` (16 triangles), `plank()`, `islet(era)`, `wireBox()`, `vine(points, radius, kind)`, `domino()`, `thread()`, `miniSlab()`, `tunnelRing()` and `ringDash()` (12 short arcs at radius 0.96, the dashed band that glass rings show instead of `glow`).

`PF.landmarks`:
- `buildSlot(i)` and `clearSlot(i)`: the family landmark, crest, islet, glass or solid variant, vine, badge plaque and name tag.
- `gates`: year gates, era gates and word gates.
- `dominoes`: the title and finale ripple.
- `labelsBloom()` for the pull-back. `live` sparks for LIVE repos.

`PF.road`:
- Planks until loom-1, then hash tiles.
- Hash tiles come in rows every 6 m of s, starting with row 0 at loom-1's genesis tile (loom-1 +1.0 s); about 2,455 rows reach the tip. Row k shows the first 8 hex characters of `hashchain.hex[k]`, and the HUD shows the first 12 of the row under the player.
- `reweave(sFrom, speed)`, `lazy(on, {aheadSec, widthM})`, `tip()` and `tileHex(k)` (row k's string).

## 11. Look and sound (LOOK)

`PF.render`:

| member | what it is |
|---|---|
| `init(canvas)`, `draw()` | set up and render |
| `scene` | the scene |
| `roots` | `{ world, sky, fx, hero, ui3d }` groups |
| `renderer` | the WebGLRenderer |
| `bend(material)` | the curved-world patch (GAME_DESIGN 17.5) |
| `bendUniform` | `{value}`, read by heroes such as the title and finale |
| `quality` | 'high', 'medium' or 'low'; `setQuality(tier)` |
| `dpr`, `setLowres(factor or null)` | for bunker_coin |
| `info()` | `{calls, triangles, dpr, fps}` |

The governor follows GAME_DESIGN 18. Event: `quality:change`.

`PF.sky`:
- `setEra(id, blendSec)` and `setProgress(f)` (the Proof Coast sunrise).
- `sunDir`, `fog` and `env` (rebuilds PMREM; `rebuildEnv()`).
- The ground plane follows the player at road altitude minus 60 m; it is 80 km square so the title and finale shots never see its edge.
- Fog follows the era (GAME_DESIGN 6) unless a zone sets `fogNear`/`fogFar` (lean-svm-jit); the title and finale ease fog far to 40,000 m.
- Horizon cards: `setHorizon(kind, opts)` for the percolator glow and Wall A.

`PF.fx`:

| function | does |
|---|---|
| `burst(worldPos, kind, n, colorHex)` | kinds: 'pop', 'confetti', 'spark', 'shard', 'smoke', 'seal', 'shower' |
| `halo(add, worldPos, size, colorHex)` | returns a handle; `.remove()` |
| `trail.color(hex)` | the trail colour |
| `label(text, opts)` | a canvas-atlas billboard; returns a handle |
| `flash(kind)` | DOM flash, suppressed with reduce motion |
| `grain(on)` | the bunker static |
| `slowmo(scale, sec)` | multiplies `PF.time.scale` for `sec` of game time; a no-op with reduce motion |

`PF.audio`:

| function | does |
|---|---|
| `unlock()` | called synchronously inside the first `click`/`touchend` (`input:gesture`); the AudioContext is created there and never earlier |
| `play(id, {gain, rate, detune, when, slice: [t0, dur]})` | one-shot |
| `loop(id, {gain, rate, loopStart, loopEnd})` | returns a handle with `set({gain, rate})` and `stop(fade)` |
| `duck(bus, dB, sec)` | buses: 'music', 'engine', 'sfx', 'all' |
| `setLowpass(hz, sec)`, `setBandpass(on)` | filters |
| `mute(on)`, `volume(v)` | master |

- The event map lives in `audio.js`, which subscribes to bus events itself (GAME_DESIGN 16). Other modules call `PF.audio.play` only for custom sounds in set pieces.
- Sound ids are file stems without `.mp3`: `pickup`, `gate`, `gate-b`, ..., `motor`.

### 11.1 UI (`PF.ui`, UI role)

| member | does |
|---|---|
| `PF.ui.hud.show(on)`, `PF.ui.hud.frame()` | the HUD; it reads `PF.run.state`, `PF.player` and `PF.layout.dateAt(s)` itself, every rendered frame (4 Hz when headless) |
| `PF.ui.hud.blank(sec)` | blanks the seven-segment digits (dts02's fault latch) |
| `PF.ui.hud.readout(key, text)` | shows or updates a one-line set-piece readout ("shreds 21/33"), at most two at a time; `readout(key, null)` removes it. The stream clears a segment's readouts when it exits. Text is set with textContent |
| `PF.ui.card.show(repo)`, `PF.ui.card.hide()` | the 2-line card; UI listens to `repo:approach` itself, so callers rarely need these |
| `PF.ui.codex.open({focus: repoName?})`, `close()` | the codex dialog; pauses play |
| `PF.ui.menus.titleShell()` | wires the static title buttons at boot |
| `PF.ui.menus.title()`, `pause()`, `settings()`, `credits()` | open those screens |
| `PF.ui.menus.failed(repo)` | the 0-pip dialog; its buttons call `PF.run.rollback()` or `PF.run.admit()` |
| `PF.ui.menus.end(result)` | the end panel |
| `PF.ui.menus.console(lines, {perfect})` | the typed console print; returns a Promise resolved when done or skipped. Typing is paced on game time; in `?test=1` or headless it prints at once and resolves on the next step |
| `PF.ui.toast(text, {ms})`, `PF.ui.live(text)` | a toast, and a polite screen-reader announcement |
| `PF.ui.sevenseg.render(el, value, {digits})`, `PF.ui.sevenseg.paint(ctx2d, value, rect, {lit, unlit})` | SVG digits in the DOM, and the canvas painter for 3D displays (year gates, the dts02 board) |

### 11.2 Save (`PF.save`, CORE)

| member | does |
|---|---|
| `load()`, `flush()` | read everything once at boot; write now (otherwise writes are throttled to 1/s) |
| `get(key)`, `set(key, value)` | top-level keys of GAME_DESIGN 20: `settings`, `bests`, `codex`, `sky`, `hello`, `rival`, `runs`, `unlocks`, `ghost` |
| `codexBest(repo, patch)` | merge a repo's codex best (seen, committed, starsBest, admittedEver) |
| `setting(name)`, `setSetting(name, value)` | live settings, mirrored into `PF.settings`; emits `settings:change` |
| `available` | false when storage is missing or throws; everything still works from memory |

## 12. The segment API: heroes, twists, ending

```js
PF.register('hero', 'solar', {           // or PF.register('twist', 'crane', {...})
  repo: 'solar',                         // heroes only: the repo name; a twist is bound by data (repo.twist)
  seconds: 15,                           // heroes: must equal data slot seconds (selfTest)
  path: [ { at: 0.3, len: 0.8, climb: -6 }, { at: 0.6, len: 3.0, turn: -150 },
          { at: 4.0, len: 5.0, turn: 150 }, { at: 9.5, len: 1.0, climb: 6 } ],
                                         // static path ops in this slot's seconds; PF.layout.pathOps() converts them to s at boot
  prebuild: true,                        // heroes: true (built at boot, hidden)
  layout(L) { return { rings: [...], stars: [...], motes: [...], bugs: [...], walls: [...], hazards: [...],
                       zones: [...], wells: [...], labels: [...] }; },   // pure; ds in seconds
  build(ctx) {}, enter(ctx) {}, update(ctx, dt) {}, frame(ctx, dt, alpha) {}, exit(ctx) {}, reset(ctx) {},
  selfTest(L) { return []; },            // extra checks: [{code, msg}]
});
```

**Placement objects** in `layout()`:
- `ds` is seconds from the slot start (`s = s0 + ds·v`); x and y are in metres; anything else is passed through to the system that spawns it.
- `rings: {ds, x, y, r?, kind?, gun?, commits?, label?, drift?, shrinkShut?, stunPass?}`. The default r is `repo.rings.radius`. The default kind is `language` for the first ring of an original, `plain` for its other rings, and `glass` or `copper` for forks.
- `stars: {ds, x, y}`. Ids are assigned in order: `repo.starBase + k`.
- `bugs: {ds, x, y, kind?, hp?, motion?}`.
- `walls: {ds, ...wall fields of 7.5}`.
- `hazards: {ds, ...}`, `zones: {ds0, ds1, mods}`, `wells: {ds0, ds1, x, y, k, cap}` and `labels: {ds, x, y, text, source}`.
- `motes` and `bugs` place exactly `repo.motes` and `repo.bugs` (set-piece tokens go in `motes` with `kind: 'frame'` or `'shred'` and are extra). Every star obeys the strand rules (GAME_DESIGN 4.4).
- The stream spawns all of this on enter (heroes: their meshes exist from boot) and clears it on exit or reset. **The counts must match the data:** stars = repo.stars and committing rings = repo.rings.count (selfTest). The exceptions are rings beyond the count marked `commits: false` (hoops), stars that a hero makes conditional (`conditional: true`, as for turbine's recovery burst), and tcp_metrics.

**`ctx`** (runtime, a fresh `local` per build and reset):

```js
ctx = {
  repo,                      // the data entry (frozen)
  slot,                      // layout slot {index, n, s0, s1, sMid, seconds, v, era}
  rng,                       // PF.rng(PF.seedFor(repo.name, 2)), recreated on reset
  root,                      // THREE.Group under PF.render.roots.hero (heroes) or roots.world (twists)
  built: {},                 // what build() made (meshes, materials); kept for the segment's whole life
  local: {},                 // per-pass state; a fresh object on every enter and every reset
  time: { segT, tau },       // segT: clock seconds since enter; tau: progress seconds (player.s - slot.s0) / slot.v.
                             // Drive everything gameplay-relevant that moves by tau, so boost and slings stay in sync.
  sAt(sec), ds(sec),         // seconds -> absolute s / metres
  player: PF.player, run: PF.run, path: PF.path, assets: PF.assets, fx: PF.fx, audio: PF.audio, camera: PF.camera,
  ui: PF.ui, bus: PF.bus, cfg: PF.cfg, reduceMotion: () => PF.settings.reduceMotion, quality: () => PF.render.quality,
  spawn: { ring, star, mote, bug, wall, hazard, zone, well, label, companion, prop, particles },
  hero: { result(success, label) },  // once per pass: emits hero:result and pays the bonus on success;
                                     // hero:start / hero:end are emitted by the stream (section 7.4)
  placed: { rings: [], stars: [], motes: [], bugs: [], walls: [], hazards: [], zones: [], wells: [], labels: [] },
                             // handles the stream spawned from layout(), in layout order. Every handle has
                             // { id, alive }; rings add threaded; stars and motes add caught; walls, hazards
                             // and bugs add hits (sorries they caused this pass)
};
```

- `ctx.spawn.*` takes the same objects as `layout()` (with `ds`, or with `s` absolute) and returns handles. Everything it spawns is released on exit and reset.
- `ctx.spawn.prop(id, {ds, x, y, facing, scale, tint})` places a model from `PF.assets.get(id)` under `ctx.root` and returns its holder group (section 10: re-fetch named nodes on `asset:ready`). Procedural pieces that have no model id are plain THREE meshes made in `build()`, with materials from `PF.color()` passed through `PF.render.bend()`.
- `ctx.spawn.companion({count, behaviour: 'orbit'|'fly'|'rival'|'collector'|'keeper', life: sec | 'run'})` gives wingmen, drones and keepers. Keepers last for the run and are owned by `PF.guns`.

**A complete minimal hero** (solar, trimmed; every call in it is defined above):

```js
/* Proof of Flight · js/heroes/solar.js · owner HEROES-A · the gravity sling (GAME_DESIGN 9.1) · public API: none */
(function () {
  'use strict';
  PF.register('hero', 'solar', {
    repo: 'solar', seconds: 15, prebuild: true,
    path: [{at: 0.3, len: 0.8, climb: -6}, {at: 0.6, len: 3.0, turn: -150},
           {at: 4.0, len: 5.0, turn: 150}, {at: 9.5, len: 1.0, climb: 6}],
    layout(L) {                                   // pure: plain objects, ds in slot seconds
      const r = L.repo;
      return {
        rings:   [{ds: 2.2, x: -5.5, y: 6}],      // an original's first ring defaults to its language ring
        stars:   [{ds: 2.6, x: -7, y: 8}],        // r.stars === 1
        motes:   L.shapes.motes('line', r.motes, L, {ds0: 4.0, ds1: 6.0, x0: -7.5, x1: -4, y0: 5, y1: 7}),
        bugs:    L.shapes.bugs('drift', r.bugs, L, {ds0: 8.5, ds1: 10.0, x0: -7, x1: -4, y0: 4, y1: 8}),
        wells:   [{ds0: 0.6, ds1: 3.6, x: -26, y: 6, k: 26000, cap: 30}],
        hazards: [{ds: 7.5, shape: 'sphere', x: 0, y: 6, r: 4,
                   moving: (tau, out) => { out.x = 14 * (tau - 7.5); out.y = 6; }}],   // jupiter
        labels:  [{ds: 0.5, x: -14, y: 10, text: r.quote, source: 'quote'}],           // from data, never typed in
      };
    },
    build(ctx) {                                  // once, at boot; the root stays hidden until enter
      const mat = PF.render.bend(new THREE.MeshBasicMaterial({color: PF.color('#fff3d6')}));
      const sun = ctx.built.sun = new THREE.Mesh(new THREE.IcosahedronGeometry(11, 2), mat);
      ctx.path.toWorld(ctx.sAt(2.1), -26, 6, sun.position);
      ctx.root.add(sun);
    },
    update(ctx) {                                 // each step while active; gameplay runs on tau, not the clock
      const tau = ctx.time.tau, L = ctx.local;
      if (!L.flung && tau >= 3.0) {
        L.flung = true;
        ctx.player.impulse(1.4, 2.5);
        ctx.camera.kick(10, 0.6);                 // a no-op with reduce motion
        ctx.audio.play('jump', {gain: -4});
      }
      if (!L.judged && tau >= 9.0) {
        L.judged = true;
        ctx.hero.result(ctx.placed.rings[0].threaded && ctx.placed.hazards[0].hits === 0, 'slingshot');
      }
    },
    frame(ctx, dt) { ctx.built.sun.rotation.y += 0.2 * dt; },   // cosmetic only: may use the clock
  });
}());
```

**The twist binding:** `data.repos[i].twist = 'crane'` → `PF.get('twist', 'crane')`. If the id is missing, the `basic` twist is used (`PF.layout.basic` for placement, no runtime code), and selfTest reports it as an issue (the stubs of section 1 register all 51, so this only catches a typo). A twist def has the same shape as a hero def minus `repo`, `seconds` and `prebuild`; it builds when its slot enters the stream window and disposes when it leaves.

**The ending** (`js/ending.js`) registers `PF.register('module', 'ending', {...})` and a segment `PF.register('hero', '__tip', {seconds: 8, ...})`. Layout places `__tip` after the last slot. It has no `repo`, so selfTest does not count it among the 12 heroes. It drives the word gates, emits `ending:print {lines}` (UI renders the console) and `ending:done`, runs the pull-back through `PF.camera.set('finale')`, and asks UI for the end panel.

**Determinism rule:** `layout()` must give the same output for the same repo every time. Runtime randomness uses only `ctx.rng`.

## 13. Event bus (exact names and payloads)

| event | payload | emitted by |
|---|---|---|
| `phase:change` | {from, to} | boot |
| `boot:ready` | {} | boot |
| `run:start` | {mode, era} | run |
| `run:end` | {result} | run |
| `run:pause`, `run:resume` | {} | boot |
| `readout:clear` | {key} | stream, for a segment's readouts at exit |
| `run:failed` | {repo} | run |
| `run:rollback` | {era, s} | run |
| `run:admit` | {repo} | run |
| `gate:era` | {era, index} | stream |
| `era:enter` | {era, index} | stream |
| `year:pass` | {year} | stream |
| `repo:approach` | {slot, repo} | stream |
| `repo:enter` | {slot, repo} | stream |
| `repo:exit` | {slot, repo, committed, sorry} | stream |
| `ring:thread` | {slot, repo, ring, kind, first, gun} | rings |
| `ring:miss` | {slot, repo} | rings |
| `star:catch` | {repo, id} | pickups |
| `mote:catch` | {repo, kind} | pickups |
| `bug:pop` | {repo, id, by} (by: a gun family, 'seal', 'keeper', 'companion') | bugs |
| `bug:escape` | {repo, id} | bugs |
| `exploit:latch` | {count} | bugs |
| `seal:sweep` | {repo, popped} | bugs |
| `player:sorry` | {repo, cause} | run |
| `player:stun` | {until} | player |
| `camera:kick`, `camera:shake` | {deg or amp, sec} | camera, emitted only when actually applied (never with reduce motion) |
| `pips:change` | {pips} | run |
| `streak:tier` | {tier, mult} | run |
| `streak:reset` | {cause} | run |
| `boost:start`, `boost:end` | {} | player |
| `gun:swap` | {family, level} | guns |
| `grant` | {kind} | run |
| `hero:start` | {hero} | stream, when the player crosses the hero's s0 |
| `hero:result` | {hero, success, label} | `ctx.hero.result()`, or the stream at s1 if it was never called |
| `hero:end` | {hero} | stream, at s1 |
| `ending:print` | {lines, perfect} | ending |
| `ending:done` | {} | ending |
| `ui:open`, `ui:close` | {panel} | ui |
| `settings:change` | {key, value} | save |
| `quality:change` | {tier, dpr} | render |
| `asset:ready` | {id} | assets |
| `audio:unlocked` | {} | audio |
| `input:gesture` | {} | input |
| `input:action` | {action} | input |

- Handlers must not throw. An exception in a handler is a bug and is allowed to reach the console, so tests catch it.
- `PF.debug.events()` keeps the last 5,000 events.

## 14. Run state (`js/run.js`, CORE)

`PF.run.state` is read-only outside run.js:

```js
{ phase, mode, t, score, streak, tier, mult, multCap, pips, sorry: [repoNames], admitted: [], committed: Set,
  axioms: [], starsRun: Uint8Array(1177), motes, heroResults: {}, gun: {family, level},
  grants: {shield: untilT|0, fraudProof: 0|1}, flags: {}, era, checkpoint }
```

| function | does |
|---|---|
| `award(kind, base?)` | applies the multiplier and boost; returns points |
| `commit(repo)` | a repo committed |
| `miss(repo)` | a repo passed without a commit |
| `sorry(cause, repo)` | respects stun, invulnerability, the shield and the quarantine zone |
| `streakAdd(n)` | adds to the streak |
| `grant(kind)` | 'shield' or 'fraudProof' |
| `checkpoint(era)` | taken at every era gate |
| `rollback()` | to the last checkpoint |
| `admit()` | admit with sorry |
| `grade()` | `{name, committedCount, qed}` |
| `result()` | for the end panel and the console |
| `snapshot()` | plain JSON (GAME_DESIGN 20) |
| `restore(json)` | the reverse |

## 15. Data contract: `data/game-data.json` (PATH builds, everyone reads)

`tools/build-data.py`:
- Python 3, stdlib only; run as `python3 tools/build-data.py`.
- Reads `data/repos.json` and the two marked tables in `design/GAME_DESIGN.md` (`<!-- table:repos:start -->` to `<!-- table:repos:end -->`, `<!-- table:twists:start -->` to `<!-- table:twists:end -->`).
- Recomputes every number with the formulas in GAME_DESIGN sections 4 and 5, using the exact rounding of GAME_DESIGN 5.4 (slot lengths and quiet stretches rounded half up to 0.01 s before accumulation; t0 compared at 0.1 s and s0 at 1 m as displayed; R at 0.01 m; sec as written, 4.4 equals 4.40), and **fails** (exit 1, after printing every mismatch as `repo column table=... computed=...`) if a recomputed value differs from the table, or if any of these are off:
  - 63 repos, 1,177 stars, 522 forks;
  - eras 13/12/20/18, LIVE 13, mirror 13, patched 17;
  - motes 498, bugs 464, rings 162;
  - tip t 441.7, s 20,547 (computed 441.67 and 20,546.8); road length 20,963.
- Round half up everywhere (`math.floor(x + 0.5)` or `decimal.ROUND_HALF_UP`); Python's own `round()` rounds half to even and must not be used.
- Applies the honesty overrides of GAME_DESIGN 8 and 5.7 while copying text (below), and fails if any written text field contains `$` followed by a digit, except options' summary and detail.
- Writes `data/game-data.json` (pretty, sorted keys) and `data/hashchain.json`:
  - `{seed, algo: "h0 = SHA-256(seed x2, 64 bytes); h[i+1] = SHA-256(raw 32 bytes of h[i])", note: "illustrative chain from loom-1's genesis seed", hex: [2600 strings of 16 hex chars]}`, where seed is `AnatolyYakovenko11/2/201712pmPST` (32 ASCII bytes, so seed x2 is 64 bytes) and each string is the first 16 hex characters of its hash. Python: `hashlib.sha256((seed * 2).encode("ascii")).digest()`, then `hashlib.sha256(prev).digest()`. Check value: `hex[0]` is `8aa42f67bbb975fb`.

The top level of `game-data.json`:

```json
{
  "version": 1,
  "listingDate": "2026-12-19",
  "source": "github.com/aeyakovenko?tab=repositories (pages 1-3), read 2026-12-19",
  "notes": ["stars/forks for forked repos may be unreliable (pending re-check)", "..."],
  "profile": { "login": "aeyakovenko", "url": "https://github.com/aeyakovenko", "bio": "Do not trust me, formally verify all code" },
  "totals": { "repos": 63, "stars": 1177, "forks": 522 },
  "seed": 20261219,
  "run": { "intro": 1.0, "yearGate": 1.2, "firstYearGate": 0.6, "eraGate": 3.0, "reprise": 6.0, "tip": 8.0,
           "tipT": 441.7, "endT": 449.7, "tipS": 20547, "length": 20963 },
  "eras": [ { "id": "I", "name": "Lambda Reef", "from": "2013-05-29", "to": "2016-08-31", "count": 13,
              "palette": { "skyTop": "#78aecb", "skyHorizon": "#f3c89a", "key": "#ffe4b0", "keyElevation": 34, "keyIntensity": 1.15,
                           "disc": "#fff3d6", "discDeg": 3, "hemiSky": "#d4e6ea", "hemiGround": "#8a6a52", "hemiIntensity": 0.55,
                           "fog": "#eecba6", "fogNear": 140, "fogFar": 560, "groundNear": "#2f8088", "groundFar": "#93cbbf",
                           "roadA": "#ead7b6", "roadB": "#dcc5a0", "rail": "#f6efe2", "dressA": "#c99a72", "dressB": "#7d5a45",
                           "horizon": "#a7c6c4", "exposure": 1.0, "lowpass": 2400 },
              "tipPalette": null } ],
  "languages": { "Rust": { "family": "rust", "gun": "bolt", "color": "#dea584", "lifted": "#dea584" } },
  "families": { "rust": { "model": "family_rust", "starShape": "gearRing", "formation": "gearRing" } },
  "crests": { "lattice": { "model": "crest_lattice", "color": "#3b2a22", "accent": "#f2c14e" } },
  "guns": { "bolt": { "color": "#dea584" } },
  "constants": { "star": "#ffd24a", "mote": "#fff3cf", "bugShell": "#ff3b5c" },
  "repos": [ "63 entries in timeline order (below)" ]
}
```

- Era IV carries `"tipPalette": {...}` with the tip values from GAME_DESIGN section 6.
- The none language maps to `"none"` with family `none`, gun `spec` and colour `#9aa3a8`.

**A repo entry** (rbm shown; every field is present on every entry, with `null` where it does not apply):

```json
{
  "n": 4, "index": 3, "name": "rbm", "url": "https://github.com/aeyakovenko/rbm",
  "fork": false, "forkedFrom": null, "forkUrl": null, "forkKind": "original",
  "hisCommits": null, "moteCommits": 248, "badge": null, "vineSide": null,
  "language": "Haskell", "languageColor": "#8f7ad6", "family": "haskell", "crest": "neuron",
  "stars": 54, "forks": 11, "live": false, "proof": false,
  "description": "restricted boltzmann machine", "descriptionTruncated": false,
  "quote": "for each digit run the network backward",
  "summary": "A Haskell library built on the Repa array package ...",
  "detail": "Data/Matrix.hs declares empty types I (input nodes) ...",
  "updated": "2016-01-27", "firstCommit": "2015-02-28", "lastCommit": "2016-01-27", "commitCount": 248,
  "timeline": { "date": "2015-02-28", "basis": "FC", "label": "first commit 2015-02-28" },
  "era": "I", "role": "hero", "hero": "rbm", "twist": null,
  "slot": { "seconds": 15, "t0": 23.3, "s0": 939, "t0Exact": 23.3, "s0Exact": 939.22, "v": 40.5806,
            "gapBefore": 0, "yearGateBefore": 1.2, "eraGateBefore": 0 },
  "rings": { "count": 5, "radius": 4.49, "fixed": null },
  "gun": { "family": "thunk", "level": 6 },
  "motes": 16, "bugs": 9, "starBase": 4,
  "card": { "line2": "restricted boltzmann machine", "line2Source": "description" },
  "inGame": "HERO 9.2: fly between the I and H layers, 54 stars spell 54; it learns your favourite cells and fires on them at the Reef gate."
}
```

Field rules:
- `n` is the 1-based timeline number (Table A's #); `index` is the 0-based slot index used everywhere in code (`PF.layout.slots[index]`).
- `forkKind`: 'original', 'mirror' or 'patched' (GAME_DESIGN 7.3).
- `hisCommits`: only what the research states: 218 for aeyakovenko.github.io, the badge count for patched forks (loom-1 409, whitepaper 218, solana-program-library 101, ...), null for mcp, every mirror and every other original (the research does not say who wrote their commits). The codex prints "N by him" only from this field.
- `moteCommits`: the c of the mote formula (GAME_DESIGN 4.4): commitCount for originals (218 for the homepage), his count for patched forks, 0 for mirrors, null for mcp (fixed 4 motes).
- `rings.fixed`: `[{x, y}]` for the first rings that GAME_DESIGN 3.2 fixes (aeyakovenko.github.io `[{x: 0, y: 6}]`, aws `[{x: -6.5, y: 6}]`), else null.
- `proof`: true for the seven proof repos of GAME_DESIGN 13 (3sat, percolator-lean, lean-svm, lean-svm-jit, open-math-agents, svm-antt, percolator-rattle).
- `badge`: the badge string, or null.
- `timeline.label`: the codex sentence (GAME_DESIGN 5.7); for OC repos it names the source from the 5.1 table, and loom-1 and whitepaper use their own sentences from that table.
- `starBase`: the global id of the repo's first star (cumulative stars in timeline order). Star ids run from 0 to 1,176.
- `gun`: null for forks and tcp_metrics.
- `card.line2Source`: 'description', 'quote' or 'fact'. The text is copied verbatim from the source field. A fact is `summary` up to and including its first ". " (period and space), or the whole summary; 13 repos get one by this rule (turbine, test_interface, tower_sim, token-omnibus, appendvec, aeyakovenko.github.io, options, tcp_metrics, dcos-erlang-bootstrap, erlang99, prep, scoogle, scala-99), and percolator-cli by the override below.
- **percolator-cli override** (GAME_DESIGN 8 and 21): its `summary` is written as the first clause of the research summary (up to the first ";", verbatim), its `quote` and `detail` are null, and its card is that clause with `line2Source: 'fact'`. No other copy of its research text ships.
- `inGame`: the Table B text.

`data/credits.json` (from `tools/build-credits.py`, UI):

```json
{ "sounds": [ { "file": "sounds/pickup.mp3", "copyOf": "library/platformer-coin.mp3", "use": "star pickup",
                "kit": "Starter Kit 3D Platformer", "kitUrl": "https://github.com/KenneyNL/Starter-Kit-3D-Platformer",
                "originalUrl": "https://github.com/KenneyNL/Starter-Kit-3D-Platformer/blob/3fa8a04.../sounds/coin.ogg",
                "author": "Kenney", "authorUrl": "https://www.kenney.nl", "license": "CC0 1.0",
                "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
                "evidence": { "quote": "Assets included in this package ... are [CC0 licensed](...)", "url": "..." } } ],
  "software": [ { "name": "Three.js r128", "license": "MIT", "url": "https://github.com/mrdoob/three.js" } ],
  "fonts": [ { "name": "Atkinson Hyperlegible", "license": "SIL Open Font License 1.1" }, "..." ],
  "models": "3D models made for this game in Blender 4.0.2.",
  "data": "Public repository listing of github.com/aeyakovenko read 2026-12-19, and facts from reading each repository's git history." }
```

It covers the 27 shipped sounds. `build-credits.py` reads the "Game sounds" table of `sounds/CREDITS.md` (one row per shipped file: game file, the library file it copies, the kit file link), then takes each library file's source URL, author and licence evidence from `sounds/manifest.json`. The skid's author is Landeplage. It fails if a `sounds/*.mp3` has no row, a row has no manifest entry, or a copy is not byte-identical to its library file.

## 16. Asset manifest (`data/models.json`, WORLD)

```json
{
  "version": 1,
  "base": "models/",
  "models": {
    "glider": {
      "file": "glider.gltf", "kind": "hero", "load": "core", "shading": "standard",
      "origin": "center", "front": "-Z", "scale": 1.0,
      "nodes": { "required": ["body", "glow_cursor", "flap_l", "flap_r", "tail", "accent"],
                 "optional": ["thruster", "socket_trail_l", "socket_trail_r", "socket_muzzle"] },
      "instanced": false, "maxInstances": 2,
      "tint": { "accent": "gun" },
      "fallback": "glider"
    },
    "family_rust": {
      "file": "family_rust.gltf", "kind": "prop", "load": "II", "shading": "lambert",
      "origin": "base", "front": "-Z", "scale": 1.0,
      "nodes": { "required": ["body", "socket_crest", "socket_ring"], "optional": ["gear", "glow"] },
      "instanced": true, "maxInstances": 8,
      "tint": { "body": "language", "glow": "language" },
      "variants": { "mirror": { "body": "glass" }, "patched": { "badge": true } },
      "fallback": "family_rust"
    }
  }
}
```

- **`load`:** 'core' loads before the title; then 'I', 'II', 'III' and 'IV' load in the background in that order.
- **`shading`:** `standard` or `lambert`, per ASSETS.md section 11 (section 10 says what each does).
- **`tint` keys are material names** (as the glTF names them, for example `accent`, `body`, `shell`, `rim`), never node names. Values: `language`, `crest`, `gun`, `era` (accent), `glass`, `copper`, `paper`, `none`, `set` (the caller sets it per instance with `setColorAt`), or a hex string. A tint multiplies the material colour, which the model authors as a light neutral (ASSETS.md), or sets the instance colour for InstancedMesh (r128 supports `instanceColor`, and it multiplies vertex colours). `glass` swaps the material for the shared glass material.
- **`file` is relative to `base`** (`models/`), and `base` is the only folder model files are fetched from.
- **`fallback`:** the procgen id. The build script and selfTest both check that every id has one.
- The full list of ids is in ASSETS.md section 11 (43 ids).

## 17. Debug API (`js/debug.js`, CORE)

| call | does |
|---|---|
| `PF.debug.jump(repoNameOrIndex, {offset = -60})` | Teleports to slot.s0 + offset in phase 'play'. Earlier slots count as passed and uncommitted (committed while `force('commitAll')` is on), later ones as fresh. Returns `state()`. Also `PF.debug.jump('tip')`. |
| `PF.debug.autopilot(on, {boost = false})` | Calls `PF.autopilot.enable(on, opts)` (js/autopilot.js, PILOT). The pilot runs at step order 9 and writes `PF.input.intent` in `absolute` mode: it aims at the reachable centre of the next committing ring (`PF.rings.nextAhead`, preferring a plain ring when the current gun is better), threads the open cell of the next wall (`PF.collide.query` ahead), dodges bugs and hazards within 25 m by a lateral repulsion, and leans toward stars within 6 m when that keeps the ring reachable. It never boosts unless `boost` is true. On a 0-pip dialog it chooses Admit. Same seed, same inputs, same run. |
| `PF.debug.setSpeed(x)` | Multiplier on nominal speed, 0.25 to 4. |
| `PF.debug.timeScale(x)` | Simulation time scale, 0.1 to 16 (fixed steps; more substeps per frame). |
| `PF.debug.step(seconds)` | Runs fixed steps synchronously without rendering. Returns `state()`. Used for headless runs. |
| `PF.debug.headless(on)`, `PF.debug.isHeadless()` | No rendering; UI updates at 4 Hz. |
| `PF.debug.state()` | Plain JSON: `{phase, t, s, slot, repo, era, score, mult, pips, sorry, committed, stars, fps, calls, triangles, dpr, quality}`. |
| `PF.debug.selfTest()` | `{ok, issues: [{code, msg, repo?}], counts}`. It checks GAME_DESIGN 22 item 2, plus every procgen fallback builds with its required nodes, and every sound in the audio map exists. |
| `PF.debug.events(n?)` | The last n bus events `[{t, name, payload}]`. |
| `PF.debug.force(kind, arg)` | Test hooks: 'pips' (sets pips, 0 triggers the failure flow), 'sorry' (logs a sorry), 'invulnerable' (true or false), 'commitAll' (auto-commit each repo as it passes, and as it is skipped by `jump`), 'grant' ('shield' or 'fraudProof'). |
| `PF.debug.frames(n)` | A Promise resolved after n rendered frames (for screenshots). |

URL parameters (development and tests only, never hash routing):
- `?test=1`: fixed DPR 1, no governor, no vibration, `navigator.hardwareConcurrency` read as 4 (rayoff), console print instant and pull-back skipped (GAME_DESIGN 14), deterministic, the selfTest run.
- `?debug=1`: the overlay with FPS, draw calls, triangles, DPR, s, repo.
- `?quality=low|medium|high` and `?seed=n`.

## 18. Test harness (`tools/test/`, CORE)

All harness files are **CommonJS** (`.js`, `'use strict'`, `require`). In this container Playwright resolves only through `NODE_PATH` (`/usr/local/lib/node_modules_global`), which `require` honours and ES-module `import` does not: an `.mjs` runner cannot load it.

- **`serve.js`:**
  - Node's http server serving the repo root on a free port.
  - MIME types: .html, .js, .css, .json, `.gltf model/gltf+json`, `.mp3 audio/mpeg`, .png, .svg.
  - `Cache-Control: no-store`. It prints `PORT n`.
- **`run.js`:**

  ```
  node tools/test/run.js [--only <check>] [--headed] [--rendered]
  ```

  - Exit 0 when every check passes.
  - It writes `tools/test/out/<check>-<viewport>.png` and `tools/test/out/report.json`, and prints one JSON line per check.
  - It uses `const { chromium } = require('playwright')`, as `tools/blender/turntable.js` does, with Chromium headless and `--use-gl=swiftshader --enable-webgl --ignore-gpu-blocklist`.
- **Network interception** (`context.route('**/*')`):
  - Same-origin requests continue.
  - `fonts.googleapis.com` gets `200 text/css ""` and `fonts.gstatic.com` gets 204, so fonts fall back.
  - `cdnjs.cloudflare.com` and `cdn.jsdelivr.net` are fulfilled from the repo's own `vendor/` copies (so a stray tag still runs), and any such request is recorded as a **failure**, because the game must not need a CDN.
  - Every other host is aborted and recorded as a failure.
- **Capture:** `console` messages of type error, `pageerror`, `requestfailed` and HTTP ≥ 400 all fail the check. Warnings are recorded but do not fail.
- **Viewports:**

| name | size | settings |
|---|---|---|
| small | 360×640 | deviceScaleFactor 2, isMobile, hasTouch |
| phone | 390×844 | deviceScaleFactor 2, isMobile, hasTouch |
| pane | 720×900 | dsf 1 |
| desktop | 1440×900 | dsf 1 |

- **Checks** (one file each in `checks/`; they map to GAME_DESIGN 22):

| check | what it does |
|---|---|
| `boot` | Title within 2 s; `selfTest().ok`; no errors. |
| `screens` | Title, toaster (`jump`), codex and end (`force('commitAll')` and `jump('tip')`, then `step`), at the 4 viewports. Asserts `document.scrollingElement.scrollWidth <= innerWidth`, the HUD rects outside the middle 40% band, and text not clipped (scrollWidth ≤ clientWidth on panel text). |
| `themes` | `data-theme` dark, light and none; screenshots, plus a contrast sample of the panel text. |
| `autopilot` | Opens `index.html?test=1`, clicks `#pf-btn-start` (a real gesture), then runs `PF.debug.headless(true); PF.debug.autopilot(true)` and loops `page.evaluate(() => PF.debug.step(30))` until `state().phase === 'end'` or t > 600. Asserts 420 ≤ t ≤ 540, 63 `repo:enter`, each `hero:start` once, `run:end` once, committed ≥ 55, and an `ending:print`. Wall-clock budget 180 s. A rendered variant (`--only autopilot --rendered`) runs the same pilot with `PF.debug.timeScale(16)` at Low quality instead of headless steps, and must give the same game-time window. |
| `rendered` | timeScale 4, jump to loom-1, render 15 s; jump to percolator, render 15 s; `PF.debug.state().calls` never above the tier's hard cap. |
| `touch` | Drag steers; the boost button is 64 px and pause 44 px; the pull factor is 1.5. |
| `keyboard` | Enter on the focused `#pf-btn-start` starts (a `click`), the arrows steer, Space boosts, Esc pauses, C opens the codex; the Tab order reaches every control with a visible focus ring. |
| `motion` | `emulateMedia({reducedMotion: 'reduce'})`; FOV constant through solar; no `camera:kick` or `camera:shake` events. |
| `nostorage` | An init script makes localStorage throw on every access; boot and 30 s of play without errors. |
| `hot` | An init script defines `window.claude = {hot: {data: snapshot, ready(fn){fn(this.data)}, snapshot(fn){this.fn = fn}}}`; the round trip resumes paused at the same slot. |
| `audio` | Stub the AudioContext constructor and count calls: 0 after load, still 0 after a keydown on the body, 1 after a tap on `#pf-btn-start`; the engine loop is playing after the tap; mute holds. |
| `rules` | Rollback and admit flows, and the perfect and imperfect console prints (`force` hooks). |
| `honesty` | A fake repo description containing `<b>x</b>` (set through `PF.data` before a codex open) appears as text, and the `pf-codex` innerHTML contains `&lt;b&gt;`; the disclaimer is present on title, codex, credits and end; no text node contains "$6,377", "$637" or "capture-the-flag"; every `a[href^="http"]` has no `target`. |
| `sandbox` | A static scan of `index.html` and `js/**`: no `alert(`, `confirm(`, `prompt(`, `window.open`, `navigator.clipboard`, `requestPointerLock`, `download=`, `target="_blank"` or `<script src="http`; `innerHTML` assignments only with string literals. |
| `ship` | Builds the shipped file list of section 3 and fails on any extra or missing file; checks both vendor sha256 values. |

Total wall-clock budget: 10 minutes. Run `node tools/test/run.js --only boot` before committing a change.

## 19. Coding conventions

- **File header:** every file starts with `/* Proof of Flight · <file> · owner <ROLE> · <purpose> · public API: PF.<name> */`.
- **Language:** ES2017 or later, no modules, no `eval`, no `with`.
- **DOM:** `innerHTML` only for static templates written in code that contain no data. All data text goes through `textContent`. A URL from data goes into `a.href` (never `innerHTML`, never `window.open`) and only if it starts with `https://github.com/`, `https://www.kenney.nl` or `https://creativecommons.org/`; anything else renders as plain text.
- **Units:** metres, seconds and radians in code. Degrees and hex are allowed in data.
- **Colours:** all colours go through `PF.color()`. Never call `new THREE.Color('#...')` directly for display.
- **Performance:**
  - Use InstancedMesh for anything with more than 8 copies, and share materials.
  - Set `matrixAutoUpdate = false` on static objects and `frustumCulled = false` only on InstancedMeshes whose instances spread wide (and give them a bounding sphere).
  - Never allocate in `step` or `frame`; use `PF.tmp` scratch objects. Pools are owned by the system that uses them.
- **Errors:**
  - No try/catch around simulation code.
  - try/catch around every outside API: `AudioContext`, `decodeAudioData`, `localStorage`, `requestFullscreen` (`.catch()`), `navigator.getGamepads`, `navigator.vibrate`, `navigator.hardwareConcurrency` (fall back to 4) and the GLTF loads.
- **Visibility:** `visibilitychange` (hidden) and window blur pause the game (boot listens).
- **Sizes** (rough budgets): pf 250, boot 300, run 450, save 200, debug 300, autopilot 250, path 350, layout 600, stream 300, collide 350, input 350, player 300, camera 250, ghost 150, rings 400, pickups 350, bugs 500, guns 450, assets 400, procgen 900, landmarks 600, road 450, render 350, sky 450, fx 600, audio 450, twists 700, twists/early 900, twists/late 1,100, each hero 250 to 450, ending 400, sevenseg 150, hud 350, card 150, codex 500, menus 700, css 900 (lines). About 17,000 lines in all.

## 20. Milestones and integration

| milestone | who | done when |
|---|---|---|
| M0 skeleton | CORE writes stubs, index.html and vendor; PATH runs build-data.py; LOOK makes the renderer and sky; PILOT a stub autopilot that flies the centre line | A cube glider flies the whole 20,963 m road through placeholder rings for all 63 slots. `--only boot` passes. |
| M1 shippable core | all code roles | The floor of GAME_DESIGN 2 minus the heroes: rings, stars (as strands), motes and bugs on `basic` for all 63 slots; one Bolt auto-fire; collisions; sorry, rollback, admit and QED; HUD, card, codex, pause, settings, credits and the disclaimer; audio basics; save that degrades; procedural landmarks for every family and crest; era palettes; the tip with the plain console ending (`ending.js`, HEROES-B, first task). The checks `boot`, `autopilot`, `screens`, `themes`, `touch`, `keyboard`, `motion`, `nostorage`, `hot`, `audio`, `honesty`, `sandbox` and `ship` pass. This build could be published as it stands, and CORE tags it. |
| M2 content | HEROES-A, HEROES-B, TWISTS, PLAY, models | Each role works down its own list, in GAME_DESIGN 2's reverse cut order. HEROES: the must-haves (solar, toaster, loom-1, percolator, lean-svm, turbine, rbm part A), then bunker_coin, tower_sim, 3sat, dts02-6502-signer, lean-svm-jit, rbm's reprise. TWISTS: the ten named gags, then the era III stretch (spools, gpu_lanes, satellite, thread_pool, bip_slivers, merkle_root; GAME_DESIGN 5.3 pacing), then the other 35. PLAY: the persistent sky, exploit tethers and seals, then the six gun families. WORLD: vines, hash glyphs and the dominoes. PILOT and HEROES-B: the finale pull-back. Models land one by one and the manifest swaps them in. Each merge keeps every M1 check green. |
| M3 ship | everyone | Perf governor, phone pass, `rendered` and `rules` green as well, the honesty checklist (GAME_DESIGN 21) signed off, the artifact published (section 3, shipped files). Anything not done by then is cut in GAME_DESIGN 2 order; its fallback is already in place. |

**Merge protocol:**
1. Work only in the files you own.
2. Need a change elsewhere? Message the owner with the exact API you need. Until it lands, code against the stub, which returns a safe default.
3. Never change an event name or payload without CORE updating this file.
4. Before committing, run `node tools/test/run.js --only boot` and `--only autopilot` once your files are in. Both must pass.
5. A stub must stay loadable at every merge: register the module, keep every API name, return safe defaults (`[]`, `null`, `0`, no-op functions). A half-built feature hides behind its fallback rather than throwing.
