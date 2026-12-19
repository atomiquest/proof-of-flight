/* Proof of Flight · js/boot.js · owner CORE · boot sequence, phases, main loop, hot reload (loaded last) · public API: PF.boot */
(function () {
  'use strict';

  const SIM_PHASES = new Set(['dive', 'play', 'ending']);
  const PHASES = new Set(['boot', 'title', 'dive', 'play', 'pause', 'failed', 'ending', 'end']);
  const DIVE_SEC = 1.2;            // the dive lasts 1.2 s of game time, then 'play' (ARCHITECTURE 6)
  const NO_WEBGL = 'This game needs WebGL; the codex and credits still work';
  const NO_ENGINE = 'Could not load the 3D engine; the codex and credits still work.';   // three.js from the CDN did not load
  const NO_DATA = 'The game data could not be loaded. Reload the page to try again.';

  let byOrder = [];
  let moduleCount = -1;
  const failedModules = new Set();   // modules whose init threw: kept out of step and frame
  let booted = false;
  let acc = 0;
  let last = 0;
  let looping = false;
  let resumeTo = 'play';

  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const isSim = (phase) => SIM_PHASES.has(phase);

  // ---- modules in step and frame order (ascending order; equal orders keep registration order) ------
  function modules() {
    const n = PF.count('module');
    if (n !== moduleCount) {
      moduleCount = n;
      byOrder = PF.list('module')
        .filter((m) => !failedModules.has(m.id))
        .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    }
    return byOrder;
  }

  // Calls hook(arg) on every module that has it, in order (runStart and reset fan out through here).
  function callAll(hook, arg) {
    const list = modules();
    for (let i = 0; i < list.length; i++) {
      const fn = list[i][hook];
      if (typeof fn === 'function') fn.call(list[i], arg);
    }
  }

  function stepAll(dt) {
    const list = modules();
    for (let i = 0; i < list.length; i++) { const m = list[i]; if (m.step) m.step(dt); }
    PF.time.t += dt;
    if (PF.phase === 'dive' && PF.time.t >= DIVE_SEC - 1e-9) setPhase('play');
  }

  function frameAll(dt, alpha) {
    const list = modules();
    for (let i = 0; i < list.length; i++) { const m = list[i]; if (m.frame) m.frame(dt, alpha); }
    PF.render.draw();
    PF.time.frame++;
  }

  // ---- phases -------------------------------------------------------------------------------------------
  function setPhase(name) {
    if (!PHASES.has(name)) { console.warn('PF.boot.setPhase: unknown phase "' + name + '"'); return false; }
    const from = PF.phase;
    if (from === name) return false;
    PF.phase = name;
    if (!isSim(name)) acc = 0;
    if (name === 'pause' && isSim(from)) resumeTo = from;
    PF.bus.emit('phase:change', { from, to: name });
    if (name === 'pause') PF.bus.emit('run:pause', {});
    else if (from === 'pause' && isSim(name)) PF.bus.emit('run:resume', {});
    return true;
  }
  function pause() { return isSim(PF.phase) ? setPhase('pause') : false; }
  function resume() { return PF.phase === 'pause' ? setPhase(resumeTo || 'play') : false; }

  // ---- the main loop --------------------------------------------------------------------------------------
  function frame(nowMs) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (nowMs - last) / 1000));
    last = nowMs;
    if (PF.debug.isHeadless()) return;       // headless: only PF.debug.step() advances the sim
    if (!PF.autopilot.on) PF.input.sample(); // once per rendered frame; intent is constant within it
    const STEP = PF.cfg.STEP;
    if (isSim(PF.phase)) {
      acc += dt * PF.time.scale;
      const max = Math.ceil(8 * Math.max(1, PF.time.scale));
      let n = 0;
      while (acc >= STEP && n < max && isSim(PF.phase)) { stepAll(STEP); acc -= STEP; n++; }
      if (n === max) acc = 0;                // drop time rather than spiral
    }
    frameAll(dt, isSim(PF.phase) ? acc / STEP : 0);
  }

  function startLoop() {
    if (looping) return;
    looping = true;
    last = now();
    requestAnimationFrame(frame);
  }

  // ---- boot helpers ------------------------------------------------------------------------------------------
  function guard(label, fn) {
    try {
      return fn();
    } catch (e) {
      console.error('Proof of Flight: ' + label + ' failed:', e);
      return undefined;
    }
  }

  async function fetchJSON(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
    return res.json();
  }

  // PF.data is frozen below its top level: a module keeps derived data in its own state.
  function freezeData(data) {
    for (const k of Object.keys(data)) PF.util.deepFreeze(data[k]);
    return data;
  }

  function titleLine(text, cls) {
    const panel = document.getElementById('pf-title');
    if (!panel) return;
    const p = document.createElement('p');
    p.className = cls;
    p.setAttribute('role', 'status');
    p.textContent = text;
    const nav = panel.querySelector('.pf-menu');
    if (nav && nav.nextSibling) panel.insertBefore(p, nav.nextSibling); else panel.appendChild(p);
  }
  // index.html starts with html.pf-booting (the title buttons dimmed, "Loading the game..." in place of the hint)
  // so a slow connection never shows a Start that does nothing; it ends once the title is live, on every path.
  function endBooting() { document.documentElement.classList.remove('pf-booting'); }
  function hideStart() {
    for (const id of ['pf-btn-start', 'pf-title-hint']) {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    }
  }

  function autoPause() {
    if (!isSim(PF.phase) || PF.debug.isHeadless()) return;
    guard('ui.menus.pause', () => PF.ui.menus.pause());   // the pause dialog; it pauses through PF.boot.pause()
    pause();
  }

  const logIssue = (i) => console.error('self-test ' + i.code + ': ' + i.msg + (i.repo ? ' [' + i.repo + ']' : ''));
  // The models part of the self-test waits for the manifest (step 7 is non-blocking): when it was still pending at
  // boot, it runs again once PF.assets.load resolves and logs only the model issues.
  function runSelfTest(assetsP) {
    const r = guard('debug.selfTest', () => PF.debug.selfTest());
    if (!r) return;
    if (r.ok) console.info('Proof of Flight self-test ok ' + JSON.stringify(r.counts));
    else r.issues.forEach(logIssue);
    if (!assetsP || typeof r.counts.models === 'number') return;
    assetsP.then(() => {
      const m = guard('debug.selfTest', () => PF.debug.selfTest());
      if (!m || typeof m.counts.models !== 'number') return;
      const issues = m.issues.filter((i) => /^model:/.test(i.code));
      if (!issues.length) console.info('Proof of Flight self-test: models ok (' + m.counts.models + ' ids, ' + m.counts.fallbacks + ' fallbacks)');
      issues.forEach(logIssue);
    }, () => {});
  }

  // ---- PF.boot.start(hot): the boot sequence (ARCHITECTURE 6) --------------------------------------------------
  async function bootStart(hot) {
    if (booted) return;
    booted = true;
    const h = hot && typeof hot === 'object' ? hot : {};

    // 0. First, synchronously: the host can always take a snapshot.
    try { window.claude?.hot?.snapshot?.(() => PF.run.snapshot()); } catch (e) { console.warn('PF.boot: claude.hot.snapshot', e); }

    // 1. Settings (memory when storage is missing or throws).
    PF.save.load();

    // 2. Renderer, scene roots and camera. No WebGL, or no three.js (the CDN did not answer): a console.warn
    //    only (ARCHITECTURE 4).
    const engine = typeof THREE !== 'undefined' && !!THREE.WebGLRenderer;
    if (!engine) {
      api.webgl = false;
      console.warn('Proof of Flight: three.js did not load (the CDN is unreachable?)');
    } else {
      try {
        PF.render.init(document.getElementById('pf-canvas'));
        api.webgl = !!PF.render.renderer;
      } catch (e) {
        api.webgl = false;
        console.warn('Proof of Flight: WebGL is not available (' + ((e && e.message) || e) + ')');
      }
    }

    // 3. The static title buttons.
    guard('ui.menus.titleShell', () => PF.ui.menus.titleShell());

    // 4. Data, in parallel.
    let data = null;
    let chain = null;
    try {
      [data, chain] = await Promise.all([
        fetchJSON('data/game-data.json'),
        fetchJSON('data/hashchain.json').catch((e) => { console.warn('Proof of Flight: ' + e.message); return null; }),
      ]);
    } catch (e) {
      console.error('Proof of Flight: could not load data/game-data.json:', e);
      titleLine(NO_DATA, 'pf-boot-error');
      hideStart();
      endBooting();
      return;
    }
    PF.data = freezeData(data);
    PF.data.hashchain = chain ? PF.util.deepFreeze(chain) : null;

    if (!api.webgl) {   // stop here: Codex and Credits work from data; Start hides
      titleLine(engine ? NO_WEBGL : NO_ENGINE, 'pf-nowebgl');
      hideStart();
      endBooting();
      setPhase('title');
      api.readyMs = now();
      PF.bus.emit('boot:ready', { webgl: false });
      return;
    }

    // 5. Slots and gates, the path LUT, the static placements.
    guard('layout.build', () => PF.layout.build(PF.data));
    guard('path.build', () => PF.path.build(PF.layout.pathOps(), PF.layout.length));
    guard('layout.place', () => PF.layout.place());

    // 6. init() on every module, in order. A module whose init throws is kept out of step and frame.
    for (const m of modules()) {
      if (typeof m.init !== 'function') continue;
      try {
        m.init();
      } catch (e) {
        console.error('Proof of Flight: init of module "' + m.id + '" failed:', e);
        failedModules.add(m.id);
        moduleCount = -1;
      }
    }

    // 7. Models, non-blocking; the procedural fallbacks stand in until they arrive.
    const assetsP = guard('assets.load', () => {
      const p = PF.assets.load('data/models.json');
      if (p && typeof p.then === 'function') return p.catch((e) => { console.warn('PF.assets.load:', e); });
      return null;
    });

    // 8. Every hero is built, hidden.
    guard('stream.prebuildHeroes', () => PF.stream.prebuildHeroes());

    // 9. The title shot.
    guard('camera.set', () => PF.camera.set('title'));
    setPhase('title');
    endBooting();
    api.ready = true;
    api.readyMs = now();
    PF.bus.emit('boot:ready', {});
    startLoop();

    // Visibility and blur pause the game (ARCHITECTURE 19).
    document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
    window.addEventListener('blur', autoPause);

    // 10. (The snapshot function was registered in step 0.)
    // 11. Hot reload: a run in play reopens paused.
    if (h.v === 1 && (h.phase === 'play' || h.phase === 'pause')) {
      const ok = guard('run.restore', () => PF.run.restore(h));
      if (ok) {
        setPhase('pause');
        guard('ui.menus.pause', () => PF.ui.menus.pause());
      }
    }

    // 12. The self-test in ?test=1 and ?debug=1.
    if (PF.params.test || PF.params.debug) runSelfTest(assetsP);
  }

  const api = PF.boot = {
    start: bootStart,
    setPhase, pause, resume,
    stepAll, callAll, modules,
    isSimPhase: isSim,
    DIVE_SEC,
    ready: false,        // true once the title is up with WebGL (step 9)
    readyMs: 0,          // performance.now() at boot:ready
    webgl: false,
  };

  // ---- boot entry (the last lines of boot.js) ---------------------------------------------------------------------
  const start = (hotData) => PF.boot.start(hotData || {});
  window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}());
