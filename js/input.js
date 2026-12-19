/* Proof of Flight · js/input.js · owner PILOT · keyboard, mouse, touch, gamepad -> intent; first-gesture hook · public API: PF.input */
(function () {
  'use strict';

  // GAME_DESIGN 4.2 and 4.6, ARCHITECTURE 8. Every device writes one intent that player.js reads in its
  // fixed step:
  //   'absolute'  mouse: T is the corridor point under the pointer (PF.camera.pointerToCorridor)
  //   'relative'  touch drag (and the relative mouse setting): T moves by the drag, g m per px
  //   'velocity'  keys and gamepad: vx, vy in -1..1, player.js accelerates T at 60 m/s^2 to the caps
  // sample() runs once per rendered frame (boot skips it while PF.autopilot.on, which then writes the
  // intent in its own step). Audio and fullscreen are never started here except PF.audio.unlock() inside
  // a trusted click or touchend (the host rule); keydown and pointerdown never count as a gesture.

  const cfg = PF.cfg;
  const CORR = cfg.corridor;
  const clamp = PF.util.clamp;

  const STEER = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0],
    ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1],
  };
  const PREVENT = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
    'Space', 'KeyP', 'KeyC', 'KeyM']);
  const TOUCH_TAU = 0.06;            // drag smoothing (s)
  const PAD_DEAD = 0.15;             // radial deadzone
  const PAD_CURVE = 1.6;             // response curve x^1.6
  const PAD = { A: 0, B: 1, Y: 3, LB: 4, RT: 7, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const MOVE_ARM_PX = 3;             // a real pointer move after the start click (not a layout-shift event)

  const intent = { mode: 'absolute', tx: cfg.start.x, ty: cfg.start.y, vx: 0, vy: 0, boost: false, precision: false };

  // ---- device state --------------------------------------------------------------------------------
  const keys = new Set();            // held steering keys (codes)
  let shift = false;
  let space = false;
  let mouseBoost = false;
  let steerDevice = null;            // the device that last steered: 'mouse' | 'keys' | 'touch' | 'pad' | null
  const ptr = { x: 0, y: 0, ndcX: 0, ndcY: 0, armed: false, x0: 0, y0: 0 };
  const rel = { x: cfg.start.x, y: cfg.start.y, pendX: 0, pendY: 0, sync: -1 };
  let steerTouch = null;             // identifier of the steering finger
  const steerLast = { x: 0, y: 0 };
  const boostTouches = new Set();    // fingers that boost (the boost button, or a second finger)
  const ignoredTouches = new Set();  // fingers that started on the pause button or a control
  const pad = { index: -1, prev: [], vx: 0, vy: 0, boost: false, precision: false, active: false };
  let lastSampleMs = 0;
  let touchUi = false;               // #pf-touch shown (a coarse pointer or a touch was seen)
  const mapOut = { x: 0, y: 0 };

  const sim = () => PF.boot && PF.boot.isSimPhase(PF.phase);
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const $ = (id) => document.getElementById(id);

  // ---- first gesture: audio unlocks inside the trusted click or touchend itself ----------------------
  function onGesture(e) {
    if (e && e.isTrusted === false) return;
    try {
      if (PF.audio && PF.audio.unlocked !== true && typeof PF.audio.unlock === 'function') PF.audio.unlock();
    } catch (err) { console.warn('PF.input: audio unlock failed', err); }
    if (api.firstGesture) return;
    api.firstGesture = true;
    PF.bus.emit('input:gesture', {});
  }

  // ---- actions: UI handles input:action; when nobody listens, a minimal default keeps the game usable --
  function action(name) {
    PF.bus.emit('input:action', { action: name });
    if (PF.bus.has('input:action')) return;
    const ui = PF.ui || {};
    if (name === 'pause') {
      if (sim()) { if (ui.menus && ui.menus.pause) ui.menus.pause(); else PF.boot.pause(); } else if (PF.phase === 'pause') PF.boot.resume();
    } else if (name === 'back') {
      if (PF.phase === 'pause') PF.boot.resume();
    } else if (name === 'codex') {
      if (sim()) PF.boot.pause();
      if (ui.codex && ui.codex.open) ui.codex.open({});
    } else if (name === 'mute') {
      const on = !PF.settings.mute;
      if (PF.save && PF.save.setSetting) PF.save.setSetting('mute', on);
      if (PF.audio && PF.audio.mute) PF.audio.mute(on);
    }
  }

  function isFormField(el) {
    if (!el || !el.tagName) return false;
    const t = el.tagName;
    return t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA' || el.isContentEditable;
  }
  function onControl(el) {   // a button, link or form control (touches there never steer)
    return !!(el && el.closest && el.closest('button, a, input, select, textarea, label, [role="dialog"], dialog'));
  }

  // ---- keyboard ------------------------------------------------------------------------------------------
  function onKeyDown(e) {
    const code = e.code;
    if (code === 'ShiftLeft' || code === 'ShiftRight') shift = true;
    if (isFormField(e.target) && !sim()) return;
    const playing = sim();
    if (playing && PREVENT.has(code)) e.preventDefault();
    if (STEER[code]) {
      if (playing) { keys.add(code); steerDevice = 'keys'; }
      return;
    }
    if (code === 'Space') { if (playing) space = true; return; }
    if (e.repeat || (e.defaultPrevented && !playing)) return;   // a dialog already took it
    if (code === 'KeyP') { if (playing || PF.phase === 'pause') action('pause'); return; }
    if (code === 'Escape') { if (playing) action('pause'); else action('back'); return; }
    if (code === 'KeyC') { if (PF.phase !== 'boot') action('codex'); return; }
    if (code === 'KeyM') { action('mute'); return; }
    if ((code === 'Enter' || code === 'NumpadEnter') && PF.phase === 'title' && !onControl(e.target)) action('confirm');
  }
  function onKeyUp(e) {
    const code = e.code;
    if (code === 'ShiftLeft' || code === 'ShiftRight') shift = false;
    if (STEER[code]) keys.delete(code);
    if (code === 'Space') space = false;
  }

  // ---- mouse (pointer events of type mouse or pen; touch goes through touch events) ------------------------
  function onPointerMove(e) {
    if (e.pointerType === 'touch') return;
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const moved = Math.abs(e.clientX - ptr.x0) + Math.abs(e.clientY - ptr.y0);
    ptr.x = e.clientX; ptr.y = e.clientY;
    ptr.ndcX = (e.clientX / w) * 2 - 1;
    ptr.ndcY = 1 - (e.clientY / h) * 2;
    if (!sim()) { ptr.x0 = e.clientX; ptr.y0 = e.clientY; return; }
    if (!ptr.armed && moved >= MOVE_ARM_PX) ptr.armed = true;
    if (!ptr.armed) return;
    // a held steering key keeps control: the mouse takes over again on its next move once the keys are up
    if (keys.size) { ptr.x0 = e.clientX; ptr.y0 = e.clientY; return; }
    if (PF.settings.mouse === 'relative') {
      const g = gain();
      rel.pendX += (Number(e.movementX) || 0) * g;
      rel.pendY -= (Number(e.movementY) || 0) * g;
    }
    steerDevice = 'mouse';
  }
  function onPointerDown(e) {
    if (e.pointerType === 'touch') return;
    if (e.button === 0 && sim() && !onControl(e.target)) mouseBoost = true;
  }
  function onPointerUp(e) {
    if (e.pointerType === 'touch') return;
    if (e.button === 0 || e.buttons === 0) mouseBoost = false;
  }

  // ---- touch: a relative stick; the boost button and second fingers boost ------------------------------------
  function gain() { return 16 / (0.8 * Math.max(1, Math.min(window.innerWidth, window.innerHeight))); }

  function showTouchUi() {
    touchUi = true;
    const el = $('pf-touch');
    if (el) el.hidden = !(sim() || PF.phase === 'pause');
  }

  function onTouchStart(e) {
    if (!touchUi) showTouchUi();
    const playing = sim();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const target = t.target && t.target.nodeType === 1 ? t.target : e.target;
      const boostBtn = target && target.closest && target.closest('#pf-btn-boost');
      if (boostBtn) {
        boostTouches.add(t.identifier);
        if (e.cancelable) e.preventDefault();   // a held button: no long-press menu, no emulated mouse
        continue;
      }
      if (!playing || onControl(target)) { ignoredTouches.add(t.identifier); continue; }
      if (steerTouch === null) {
        steerTouch = t.identifier;
        steerLast.x = t.clientX; steerLast.y = t.clientY;
        steerDevice = 'touch';
      } else boostTouches.add(t.identifier);
    }
  }
  function onTouchMove(e) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.identifier !== steerTouch) continue;
      const g = gain();
      rel.pendX += (t.clientX - steerLast.x) * g;
      rel.pendY -= (t.clientY - steerLast.y) * g;
      steerLast.x = t.clientX; steerLast.y = t.clientY;
      steerDevice = 'touch';
    }
  }
  function onTouchEnd(e) {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const id = e.changedTouches[i].identifier;
      if (id === steerTouch) steerTouch = null;
      boostTouches.delete(id);
      ignoredTouches.delete(id);
    }
  }

  function releaseAll() {
    keys.clear();
    shift = space = mouseBoost = false;
    steerTouch = null;
    boostTouches.clear();
    ignoredTouches.clear();
    rel.pendX = rel.pendY = 0;
  }

  // ---- gamepad (optional; polled in sample(), wrapped: a sandboxed frame may refuse it) -----------------------
  function pressed(b) { return !!(b && (b.pressed || b.value > 0.5)); }

  function focusables() {
    const dialogs = document.querySelectorAll('#pf-dialogs [role="dialog"]:not([hidden]), #pf-dialogs dialog[open]');
    let scope = dialogs.length ? dialogs[dialogs.length - 1] : null;
    if (!scope) { const title = $('pf-title'); scope = title && !title.hidden ? title : document.body; }
    return Array.prototype.filter.call(scope.querySelectorAll('button, a[href], input, select, [tabindex]:not([tabindex="-1"])'),
      (el) => !el.disabled && !el.hidden && el.offsetParent !== null);
  }
  function moveFocus(dir) {
    const list = focusables();
    if (!list.length) return;
    const k = list.indexOf(document.activeElement);
    const next = list[(k < 0 ? 0 : k + dir + list.length) % list.length];
    try { next.focus(); } catch (e) { /* focus refused */ }
  }

  function pollPad() {
    let pads = null;
    try { pads = navigator.getGamepads ? navigator.getGamepads() : null; } catch (e) { pads = null; }
    let gp = null;
    if (pads) for (let i = 0; i < pads.length && !gp; i++) if (pads[i] && pads[i].connected !== false) gp = pads[i];
    if (!gp) { pad.active = false; pad.vx = pad.vy = 0; pad.boost = pad.precision = false; return; }
    if (gp.index !== pad.index) { pad.index = gp.index; pad.prev.length = 0; }
    const b = gp.buttons || [];
    const ax = Number(gp.axes && gp.axes[0]) || 0, ay = -(Number(gp.axes && gp.axes[1]) || 0);
    const mag = Math.hypot(ax, ay);
    if (mag > PAD_DEAD) {
      const k = Math.pow(Math.min(1, (mag - PAD_DEAD) / (1 - PAD_DEAD)), PAD_CURVE) / mag;
      pad.vx = clamp(ax * k, -1, 1); pad.vy = clamp(ay * k, -1, 1);
      if (sim()) steerDevice = 'pad';
    } else pad.vx = pad.vy = 0;
    pad.boost = pressed(b[PAD.A]) || pressed(b[PAD.RT]);
    pad.precision = pressed(b[PAD.LB]);
    const edge = (i) => pressed(b[i]) && !pad.prev[i];
    if (edge(PAD.START)) action('pause');
    if (edge(PAD.Y)) action('codex');
    if (!sim()) {
      if (edge(PAD.B)) action('back');
      if (edge(PAD.A)) {
        action('confirm');
        const el = document.activeElement;
        if (el && el !== document.body && typeof el.click === 'function') el.click();
      }
      if (edge(PAD.UP) || edge(PAD.LEFT)) moveFocus(-1);
      if (edge(PAD.DOWN) || edge(PAD.RIGHT)) moveFocus(1);
    }
    for (let i = 0; i < b.length; i++) pad.prev[i] = pressed(b[i]);
    pad.active = true;
  }

  // ---- once per rendered frame ------------------------------------------------------------------------------
  function syncRel() {
    const p = PF.player;
    if (p && p.syncId !== rel.sync) {
      rel.sync = p.syncId;
      rel.x = Number.isFinite(p.tx) ? p.tx : cfg.start.x;
      rel.y = Number.isFinite(p.ty) ? p.ty : cfg.start.y;
      rel.pendX = rel.pendY = 0;
    }
  }

  function sample() {
    const t = nowMs();
    const dt = lastSampleMs ? clamp((t - lastSampleMs) / 1000, 0, 0.1) : 1 / 60;
    lastSampleMs = t;
    pollPad();
    const playing = sim();

    let kx = 0, ky = 0;
    keys.forEach((code) => { kx += STEER[code][0]; ky += STEER[code][1]; });
    intent.vx = clamp(clamp(kx, -1, 1) + pad.vx, -1, 1);
    intent.vy = clamp(clamp(ky, -1, 1) + pad.vy, -1, 1);
    intent.boost = playing && (space || mouseBoost || boostTouches.size > 0 || pad.boost);
    intent.precision = shift || pad.precision;

    syncRel();
    const dev = steerDevice;
    if (dev === 'keys' || dev === 'pad') {
      intent.mode = 'velocity';
    } else if (dev === 'touch' || (dev === 'mouse' && PF.settings.mouse === 'relative')) {
      if (intent.mode !== 'relative') { rel.x = PF.player.tx; rel.y = PF.player.ty; }
      intent.mode = 'relative';
      const k = 1 - Math.exp(-dt / TOUCH_TAU);
      const mx = dev === 'touch' ? rel.pendX * k : rel.pendX;   // the mouse is already smooth
      const my = dev === 'touch' ? rel.pendY * k : rel.pendY;
      rel.pendX -= mx; rel.pendY -= my;
      rel.x = clamp(rel.x + mx, CORR.xMin, CORR.xMax);
      rel.y = clamp(rel.y + my, CORR.yMin, CORR.yMax);
      intent.tx = rel.x; intent.ty = rel.y;
    } else if (dev === 'mouse' && ptr.armed && PF.camera && PF.camera.pointerToCorridor) {
      intent.mode = 'absolute';
      if (PF.camera.pointerToCorridor(ptr.ndcX, ptr.ndcY, mapOut)) { intent.tx = mapOut.x; intent.ty = mapOut.y; }
    }
    if (!playing) intent.vx = intent.vy = 0;
  }

  function resetIntent(x, y) {
    intent.mode = 'absolute';
    intent.tx = x; intent.ty = y;
    intent.vx = intent.vy = 0;
    intent.boost = intent.precision = false;
    rel.x = x; rel.y = y; rel.pendX = rel.pendY = 0;
    steerDevice = null;
    ptr.armed = false;
    ptr.x0 = ptr.x; ptr.y0 = ptr.y;
  }

  // The ring pull factor of GAME_DESIGN 4.2: 1.7 with Assist, 1.5 on touch, else 1.3 (mouse, keys, pad).
  function pullFactor() {
    const assist = !!((PF.run && PF.run.state && PF.run.state.assist) || PF.settings.assist);
    if (assist) return cfg.pull.assist;
    if (PF.autopilot && PF.autopilot.on) return cfg.pull.mouse;
    return api.device === 'touch' ? cfg.pull.touch : cfg.pull.mouse;
  }

  function bindTouch() {
    const btn = $('pf-btn-boost');
    if (btn && !btn.dataset.pfBound) {
      btn.dataset.pfBound = '1';
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    let coarse = false;
    try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e) { coarse = false; }
    if (coarse) touchUi = true;
  }

  const api = PF.input = {
    intent,
    firstGesture: false,
    sample,
    bindTouch,
    pullFactor,
    get device() { return steerDevice || (touchUi ? 'touch' : 'mouse'); },
    get touch() { return (steerDevice || (touchUi ? 'touch' : 'mouse')) === 'touch'; },   // pickups: 1.9 m star radius
    get touchUi() { return touchUi; },
    release: releaseAll,
  };

  PF.register('module', 'input', {
    order: 10,
    init() {
      document.addEventListener('click', onGesture, true);
      document.addEventListener('touchend', onGesture, true);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('pointerdown', onPointerDown, { passive: true });
      window.addEventListener('pointerup', onPointerUp, { passive: true });
      window.addEventListener('touchstart', onTouchStart, { passive: false, capture: true });
      window.addEventListener('touchmove', onTouchMove, { passive: true, capture: true });
      window.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
      window.addEventListener('touchcancel', onTouchEnd, { passive: true, capture: true });
      window.addEventListener('blur', releaseAll);
      document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
      bindTouch();
      PF.bus.on('phase:change', (p) => {
        // while flying the glider is the pointer: hide the mouse pointer (css: html.pf-flying); menus, pause,
        // dialogs, the console and the end bring it back
        document.documentElement.classList.toggle('pf-flying', p.to === 'dive' || p.to === 'play');
        if (!PF.boot.isSimPhase(p.to)) { mouseBoost = false; space = false; keys.clear(); }
        // back from a dialog: the pointer rests where it clicked, so the mouse steers again only once it moves
        else if (!PF.boot.isSimPhase(p.from)) { ptr.armed = false; ptr.x0 = ptr.x; ptr.y0 = ptr.y; }
        const el = $('pf-touch');
        if (el && touchUi) el.hidden = !(PF.boot.isSimPhase(p.to) || p.to === 'pause');
      });
    },
    runStart() { resetIntent(cfg.start.x, cfg.start.y); },
    step() {}, frame() {},
    reset(cp) { if (cp) resetIntent(Number.isFinite(cp.x) ? cp.x : cfg.start.x, Number.isFinite(cp.y) ? cp.y : cfg.start.y); },
    dispose() {},
  });
}());
