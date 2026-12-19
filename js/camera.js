/* Proof of Flight · js/camera.js · owner PILOT · chase, title, dive, finale shots; kicks; reduce motion · public API: PF.camera */
(function () {
  'use strict';

  // GAME_DESIGN 3, 14 and 17.2. The camera object is PF.render.camera; only this file moves it. Everything
  // here is render-only (frame), except that kick() and shake() record their start on game time.
  //   title   close on the percolator slab at an Era IV dawn, the title set's paper gliders looping in front of
  //           it (WORLD landmarks.js); a slow drift (none with reduce motion). Without the slab's anchor, the old
  //           overview: 2,500 m up and behind the start, looking east along the road
  //   dive    1.2 s of game time: the title shot fades through the sky colour (0.35 s), cuts to a point high
  //           behind the start of the road and swoops down onto the chase rig as it fades back in (reduce
  //           motion: the same fade, no swoop); near/far ease to 0.3/2,600 in its last 0.3 s
  //   chase   9.5 m behind and 3.4 m above (portrait 11.0 and 4.2), looking 12 m ahead and 1 m up; it tracks
  //           the glider's x and y partially (so the glider moves on screen and sits under the mouse), with a
  //           0.12 s lag (0.2 s), roll 0.3 x bank (0), and a little extra distance while boosting or flung
  //   finale  the 8 s pull-back from the tip: a rising orbit that ends high east of the tip, looking back
  //           west over the whole road
  // PF.camera.blend is 0 on the wide shots (title, finale) and 1 in the chase (LOOK: bend and fog far).

  const clamp = PF.util.clamp;
  const smooth = PF.util.smoothstep;
  // THREE is missing when the engine did not load: boot then takes the no-WebGL path and nothing here runs,
  // but this file must still load without touching it.
  const T3 = typeof THREE !== 'undefined' ? THREE : null;
  const V3 = (x, y, z) => (T3 ? new T3.Vector3(x, y, z) : null);
  const Q4 = () => (T3 ? new T3.Quaternion() : null);
  const frame4 = () => ({ p: V3(), t: V3(), n: V3(), b: V3() });
  const DEG = Math.PI / 180;
  const NEAR_PLAY = 0.3, FAR_PLAY = 2600, NEAR_WIDE = 2, FAR_WIDE = 60000;
  const DIVE_SEC = 1.2, DIVE_FADE = 0.4;
  const FINALE_SEC = 8;
  const TITLE = { up: 2500, back: 2600, side: 1000, yawLeft: 28 * DEG, depression: 20 * DEG, driftDeg: 8, driftPeriod: 25 };
  // the close shot, in the slab's frame (metres from its base centre; z toward the camera, x to its right)
  // centred on screen at every aspect: the title poster sits above it and the menu below, so on landscape screens
  // (land 1) the eye pulls back and looks higher, which sets the slab a little lower and smaller, in the band between
  const CLOSE = { dist: 178, distTall: 215, distLand: 226, distXwide: 50, side: -30, up: 64, lookUp: 33, lookUpLand: 21, lookUpXwide: -16, lookSide: 0, driftDeg: 7, driftPeriod: 48, bob: 3, near: 1, far: 30000 };
  const CUT = { out: 0.35, back: 0.3, from: { back: 70, up: 26 } };   // the dive's fade-out, fade-in; the swoop's start
  const LOOK_AHEAD = 12, LOOK_UP = 1;
  const KICK_CAP = 10, SHAKE_CAP = 0.3;
  const LEAD = 0.6;                   // share of the chase lag taken back by leading the glider's velocity

  let mode = 'title';
  let cam = null;
  let clock = 0;                      // wall-clock seconds of rendered frames (cosmetic motion)
  let aspect = 1;
  const rig = { back: 9.5, up: 3.4, kx: 0.3, ky: 0.5, kyUp: 0.25, tanV: 0.6, tanH: 1, fov: 62 };
  const lag = { cx: 0, cy: 6, extra: 0, sync: -1, ready: false };
  const trans = { active: false, t0: 0, dur: 1, from: { p: V3(), q: Q4() }, wall: true, blend0: 0 };
  const dive = { t0: 0, close: false, from: { p: V3(), q: Q4() } };
  const finale = { t: 0, pivot: V3(), r0: 10, el0: 0.3, az0: Math.PI, look0: V3() };
  const kicks = [];
  const shakes = [];
  let speedFov = 0;
  let fadeEl = null;
  let closeShot = false;              // this frame used the close title shot (WORLD shows the title set)
  let cutT0 = -1;                     // wall clock of a cut back to the title (a fade in from the sky colour)

  // scratch
  const fr = frame4(), frX = frame4();
  const eye = V3(), look = V3(), up = V3();
  const v1 = V3(), v2 = V3(), v3 = V3();
  const qa = Q4(), qb = Q4();
  const m4 = T3 ? new T3.Matrix4() : null;
  const WORLD_UP = V3(0, 1, 0);
  const EAST = V3(0, 0, -1), SOUTH = V3(1, 0, 0);   // the road's mean heading and its right (updateRig)

  const rm = () => !!PF.settings.reduceMotion;
  const easeInOut = (u) => { const x = clamp(u, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
  const logLerp = (a, b, u) => a * Math.pow(b / a, u);

  // ---- lens --------------------------------------------------------------------------------------------
  function fovFor(a) { return a >= 1 ? 62 : 62 + 10 * clamp((1 - a) / 0.5, 0, 1); }

  function updateRig() {
    aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
    const portrait = aspect < 1;
    rig.back = portrait ? 11.0 : 9.5;
    rig.up = portrait ? 4.2 : 3.4;
    rig.fov = fovFor(aspect);
    rig.tanV = Math.tan(rig.fov * DEG / 2);
    rig.tanH = rig.tanV * aspect;
    // partial tracking: the corridor edges land at about 45% of the half-screen at the glider plane
    const halfW = rig.back * rig.tanH, halfH = rig.back * rig.tanV;
    rig.kx = clamp(1 - 0.45 * halfW / 8, 0.15, 0.85);
    // below the centre line: keep the glider above the HUD (portrait screens carry the card and boost button low)
    rig.ky = clamp(1 - 0.42 * halfH / 5, portrait ? 0.55 : 0.2, 0.8);
    rig.kyUp = Math.min(rig.ky, 0.25);                // above it: let the glider rise toward the horizon
    api.fovBase = rig.fov;
    const h = Number(PF.path.meanHeading) || 0;        // 0 = east = -Z
    EAST.set(Math.sin(h), 0, -Math.cos(h));
    SOUTH.set(Math.cos(h), 0, Math.sin(h));
  }

  function lens(fov, near, far) {
    if (cam.aspect !== aspect || Math.abs(cam.fov - fov) > 1e-4 || cam.near !== near || cam.far !== far) {
      cam.aspect = aspect; cam.fov = fov; cam.near = near; cam.far = far;
      cam.updateProjectionMatrix();
    }
  }

  // ---- the chase rig (path space) ---------------------------------------------------------------------------
  // PF.path covers 0..length; the rig sits 9.5 m behind s = 0 at the start, so extend along the end tangents.
  function toWorldExt(s, x, y, out) {
    const sc = clamp(s, 0, PF.path.length);
    PF.path.toWorld(sc, x, y, out);
    if (s !== sc) { PF.path.frameAt(sc, frX); out.addScaledVector(frX.t, s - sc); }
    return out;
  }

  const liveR = { s: 0, x: 0, y: 6 };
  function chaseTarget(dt, snap, live) {
    const p = PF.player;
    let r = p.render;
    if (live || !r) { liveR.s = p.s; liveR.x = p.x; liveR.y = p.y; r = liveR; }
    const tau = rm() ? 0.2 : 0.12;
    // a velocity lead takes back most of the steady lag offset (tau x v x k: 1.3 m at 14 m/s in portrait, which
    // put the wingtip off a phone's edge); the tau filter still smooths every change of speed
    const lx = r.x + LEAD * tau * (p.vx || 0), ly = r.y + LEAD * tau * (p.vy || 0);
    const tx = rig.kx * lx, ty = 6 + (ly > 6 ? rig.kyUp : rig.ky) * (ly - 6);
    const ratio = p.vNominal > 0 ? p.speed / p.vNominal : 1;
    const extraT = clamp((ratio - 1) / 0.7, 0, 1.2) * 3.0;
    if (snap || !lag.ready || p.teleports !== lag.sync) {     // a teleport (jump, rollback) cuts
      lag.cx = tx; lag.cy = ty; lag.extra = extraT; lag.sync = p.teleports; lag.ready = true;
    } else {
      const k = 1 - Math.exp(-dt / tau);
      lag.cx += (tx - lag.cx) * k;
      lag.cy += (ty - lag.cy) * k;
      lag.extra += (extraT - lag.extra) * (1 - Math.exp(-dt / 0.35));
    }
    const sCam = r.s - rig.back - lag.extra;
    toWorldExt(sCam, lag.cx, lag.cy + rig.up, eye);
    toWorldExt(r.s + LOOK_AHEAD, lag.cx, lag.cy + LOOK_UP, look);
    PF.path.frameAt(clamp(sCam, 0, PF.path.length), fr);
    up.copy(fr.n);
    poseLookAt(eye, look, up, qa);
    // roll 0.3 x the glider's bank (none with reduce motion); bank > 0 is a right turn
    const roll = rm() ? 0 : 0.3 * (p.bank || 0);
    if (roll) { qb.setFromAxisAngle(v1.set(0, 0, 1), -roll); qa.multiply(qb); }
  }

  function poseLookAt(from, to, upv, outQ) {
    m4.lookAt(from, to, upv);
    outQ.setFromRotationMatrix(m4);
    return outQ;
  }

  // The corridor point under the pointer (the mouse's absolute mode, GAME_DESIGN 4.2): the pointer's ray meets
  // the plane through the glider perpendicular to the road. The rig tracks the glider partially, so that point
  // is solved at its equilibrium (where the glider sits under the pointer) rather than chased frame by frame.
  function pointerToCorridor(ndcX, ndcY, out) {
    if (!cam) return false;
    const C = PF.cfg.corridor;
    const pitch = Math.atan2(rig.up - LOOK_UP, LOOK_AHEAD + rig.back);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const u = clamp(Number(ndcX) || 0, -1, 1), v = clamp(Number(ndcY) || 0, -1, 1);
    const df = cp + v * rig.tanV * sp;               // forward component of the ray
    if (df <= 1e-3) return false;
    const t = rig.back / df;
    const ox = t * u * rig.tanH;
    const oy = rig.up + t * (-sp + v * rig.tanV * cp);
    out.x = clamp(ox / (1 - rig.kx), C.xMin, C.xMax);
    out.y = clamp(6 + oy / (1 - (oy > 0 ? rig.kyUp : rig.ky)), C.yMin, C.yMax);
    return true;
  }

  // ---- the title shot ------------------------------------------------------------------------------------------
  function titleAnchor() {
    const L = PF.landmarks;
    return L && typeof L.titleAnchor === 'function' ? L.titleAnchor() : null;
  }
  // The free band on the title screen, between the stats strip (or the title plate) and the menu, in NDC y. The
  // close shot fits the slab into it, so the title's own layout decides the framing on every screen size (small
  // phones, phones held sideways). Measured from the DOM at most every 0.25 s of wall clock; null when it cannot be
  // measured or is too thin, and the fixed framing is used then. Render-only.
  const SLAB_H = 70, SLAB_MID = 33;                  // the slab with its knob, metres; its middle above the base
  const band = { at: -1, ok: false, top: 0, bot: 0, hc: 0 };   // hc: the free space's horizontal centre, NDC x
  function titleBand() {
    if (clock - band.at < 0.25 && band.at >= 0) return band.ok ? band : null;
    band.at = clock; band.ok = false;
    try {
      const vh = window.innerHeight || 0;
      const upper = document.getElementById('pf-title-stats') || document.querySelector('.pf-title-plate');
      const menu = document.querySelector('#pf-title .pf-menu');
      if (!vh || !upper || !menu) return null;
      const vw = window.innerWidth || 0;
      const mr = menu.getBoundingClientRect(), ur = upper.getBoundingClientRect();
      const colRight = Math.max(mr.right, ur.right);
      if (vw && colRight < 0.62 * vw) {
        // a side column (phones held sideways): the free space is right of it, the full height
        band.top = 0.8; band.bot = -0.8; band.hc = ((colRight + vw) / 2) / vw * 2 - 1; band.ok = true;
        return band;
      }
      const t = ur.bottom, m = mr.top;
      if (!(m - t > 0.12 * vh)) return null;         // no real gap: keep the fixed framing
      band.top = 1 - 2 * t / vh; band.bot = 1 - 2 * m / vh; band.hc = 0; band.ok = true;
    } catch (e) { return null; }
    return band;
  }
  function closePose(a, outP, outQ, drift) {
    const tall = clamp((1.15 - aspect) / 0.6, 0, 1);  // portrait: further back so the slab and the loops fit across
    const land = clamp((aspect - 1.0) / 0.5, 0, 1);  // landscape: the band between the title and the menu is shorter
    const xwide = clamp((aspect - 1.8) / 0.3, 0, 1); // short laptops (2:1 and wider): shorter still
    const dist = CLOSE.dist + (CLOSE.distTall - CLOSE.dist) * tall + (CLOSE.distLand - CLOSE.dist) * land + CLOSE.distXwide * xwide;
    const side = CLOSE.side * (1 - tall), lookSide = CLOSE.lookSide;
    let ang = 0, bob = 0;
    if (drift && !rm()) {
      const w = clock * 2 * Math.PI / CLOSE.driftPeriod;
      ang = CLOSE.driftDeg * DEG * Math.sin(w);
      bob = CLOSE.bob * Math.sin(w * 0.7 + 1.1);
    }
    const c = Math.cos(ang), s = Math.sin(ang);
    const B = titleBand();
    let aimSide = 0;
    let d = dist, eyeY = CLOSE.up + bob + 8 * tall, lookY = CLOSE.lookUp + 6 * tall + CLOSE.lookUpLand * land + CLOSE.lookUpXwide * xwide;
    if (B) {
      // fit: the slab fills about 80% of the band's height, and its middle sits on the band's middle
      const tanV = rig.tanV, bh = B.top - B.bot, bc = (B.top + B.bot) / 2;
      d = clamp(SLAB_H / (0.8 * bh * tanV), 150, 900);
      eyeY = SLAB_MID + 0.16 * d + bob;              // a little above the slab, the same gentle downward look at any size
      lookY = SLAB_MID - bc * d * tanV;              // aim off the middle so the slab lands on the band's centre
      // and sideways: a.right points to the screen's left from this eye, so aiming that way puts the slab right
      aimSide = B.hc * d * tanV * aspect;
    }
    const fx = side * c - d * s, fz = side * s + d * c;            // the eye, turned about the slab's axis
    outP.copy(a.centre).addScaledVector(a.right, fx).addScaledVector(a.face, fz);
    outP.y = a.centre.y + eyeY;
    v2.copy(a.centre).addScaledVector(a.right, lookSide + aimSide);
    v2.y = a.centre.y + lookY;
    poseLookAt(outP, v2, WORLD_UP, outQ);
  }
  // the swoop's first pose: high behind the start of the road, looking down it
  function startPose(outP, outQ) {
    toWorldExt(-CUT.from.back, 0, 6 + CUT.from.up, outP);
    toWorldExt(40, 0, 4, v2);
    poseLookAt(outP, v2, WORLD_UP, outQ);
  }
  function titlePose(outP, outQ, drift) {
    const a = titleAnchor();
    if (a) { closePose(a, outP, outQ, drift); return true; }
    const w = clamp((aspect - 0.8) / 0.6, 0, 1);      // portrait: straight down the road; wide: on a diagonal
    const start = PF.path.toWorld(0, 0, 0, v1);
    const yaw = TITLE.yawLeft * w;
    const side = TITLE.side * w;
    outP.copy(start).addScaledVector(EAST, -TITLE.back).addScaledVector(SOUTH, side);
    outP.y += TITLE.up;
    // the view direction: east, turned left by yaw, pitched down
    const dir = v2.copy(EAST).applyAxisAngle(WORLD_UP, yaw);
    const reach = (outP.y - start.y) / Math.tan(TITLE.depression);
    const pivot = v3.copy(outP).addScaledVector(dir, reach);
    pivot.y = start.y;
    if (drift) {
      const amp = (rm() ? 0.5 : 1) * TITLE.driftDeg * DEG;
      const a = amp * Math.sin(clock * 2 * Math.PI / TITLE.driftPeriod);
      outP.sub(pivot).applyAxisAngle(WORLD_UP, a).add(pivot);
    }
    poseLookAt(outP, pivot, WORLD_UP, outQ);
    return false;
  }

  // ---- the finale pull-back -------------------------------------------------------------------------------------
  function beginFinale() {
    finale.t = 0;
    const p = PF.player;
    PF.path.toWorld(p.s, p.x, p.y, finale.pivot);
    chaseTarget(0, true, true);                      // start from the live chase pose (headless runs render none)
    v1.copy(eye).sub(finale.pivot);
    finale.r0 = Math.max(4, v1.length());
    finale.el0 = Math.asin(clamp(v1.y / finale.r0, -0.95, 0.95));
    finale.az0 = Math.atan2(v1.dot(SOUTH), v1.dot(EAST));
    if (finale.az0 < 0) finale.az0 += 2 * Math.PI;   // behind the glider: about pi; the orbit runs via the south
    toWorldExt(p.s + LOOK_AHEAD, p.x, p.y + LOOK_UP, finale.look0);
  }

  function finalePose(u, outP, outQ) {
    const e = easeInOut(u);
    const r = logLerp(finale.r0, 3300, e);
    const el = finale.el0 + (44 * DEG - finale.el0) * e;
    const az = finale.az0 + (0 - finale.az0) * e;
    outP.copy(finale.pivot)
      .addScaledVector(EAST, r * Math.cos(el) * Math.cos(az))
      .addScaledVector(SOUTH, r * Math.cos(el) * Math.sin(az));
    outP.y += r * Math.sin(el);
    // look: from just ahead of the glider to the road 8 km back toward 2013
    const back = PF.path.toWorld(Math.max(0, PF.player.s - 8000), 0, 0, v2);
    look.copy(finale.look0).lerp(back, smooth(0.25, 1, u));
    poseLookAt(outP, look, WORLD_UP, outQ);
  }

  // ---- the reduce-motion dive: a 0.4 s fade through the sky colour ------------------------------------------------
  function fade(alpha) {
    if (!fadeEl) {
      if (alpha <= 0) return;
      const canvas = document.getElementById('pf-canvas');
      if (!canvas || !canvas.parentNode) return;
      fadeEl = document.createElement('div');
      fadeEl.setAttribute('aria-hidden', 'true');
      const st = fadeEl.style;
      st.position = 'fixed'; st.left = '0'; st.top = '0'; st.right = '0'; st.bottom = '0';
      st.pointerEvents = 'none'; st.opacity = '0';
      st.background = 'linear-gradient(#e9c9a6, #f6dcc0)';   // the Era IV dawn haze the title shot sits in
      canvas.parentNode.insertBefore(fadeEl, canvas.nextSibling);
    }
    const a = clamp(alpha, 0, 1);
    fadeEl.style.opacity = a.toFixed(3);
    fadeEl.style.display = a > 0 ? 'block' : 'none';
  }

  // ---- kicks and shakes (game time; never with reduce motion) ------------------------------------------------------
  function kick(deg, sec) {
    if (rm()) return;
    const d = clamp(Number(deg) || 0, -KICK_CAP, KICK_CAP), s = Math.max(0.05, Number(sec) || 0.5);
    if (!d) return;
    if (kicks.length >= 6) kicks.shift();
    kicks.push({ deg: d, sec: s, t0: PF.time.t });
    PF.bus.emit('camera:kick', { deg: d, sec: s });
  }
  function shake(amp, sec) {
    if (rm()) return;
    const a = clamp(Number(amp) || 0, 0, SHAKE_CAP), s = Math.max(0.05, Number(sec) || 0.3);
    if (!a) return;
    if (shakes.length >= 6) shakes.shift();
    shakes.push({ amp: a, sec: s, t0: PF.time.t });
    PF.bus.emit('camera:shake', { amp: a, sec: s });
  }
  function kickNow() {
    let sum = 0;
    for (let i = kicks.length - 1; i >= 0; i--) {
      const k = kicks[i], u = (PF.time.t - k.t0) / k.sec;
      if (u >= 1 || u < 0) { if (u >= 1) kicks.splice(i, 1); continue; }
      const rise = clamp(u / 0.12, 0, 1);
      sum += k.deg * rise * (1 - smooth(0.12, 1, u));
    }
    return clamp(sum, -KICK_CAP, KICK_CAP);
  }
  function shakeInto(out) {
    out.set(0, 0, 0);
    for (let i = shakes.length - 1; i >= 0; i--) {
      const s = shakes[i], u = (PF.time.t - s.t0) / s.sec;
      if (u >= 1 || u < 0) { if (u >= 1) shakes.splice(i, 1); continue; }
      const a = s.amp * (1 - u) * (1 - u), w = clock * 2 * Math.PI;
      out.x += a * (Math.sin(w * 23.1) * 0.6 + Math.sin(w * 37.3) * 0.4);
      out.y += a * (Math.sin(w * 29.7 + 1.3) * 0.6 + Math.sin(w * 41.9) * 0.4);
    }
    const len = out.length();
    if (len > SHAKE_CAP) out.multiplyScalar(SHAKE_CAP / len);
    return out;
  }

  // ---- set(mode, opts) ---------------------------------------------------------------------------------------------
  function startTransition(sec, wall) {
    if (!cam) return;
    trans.active = sec > 0;
    trans.from.p.copy(cam.position);
    trans.from.q.copy(cam.quaternion);
    trans.t0 = wall ? clock : PF.time.t;
    trans.dur = sec;
    trans.wall = wall;
    trans.blend0 = api.blend;
  }

  function set(m, opts) {
    const o = opts || {};
    const next = m === 'title' || m === 'dive' || m === 'chase' || m === 'finale' ? m : 'chase';
    const prev = mode;
    mode = next;
    if (!cam) return;
    if (next === 'dive') {
      if (prev !== 'title') dive.close = titlePose(dive.from.p, dive.from.q, false);
      else { dive.close = !!closeShot; dive.from.p.copy(cam.position); dive.from.q.copy(cam.quaternion); }
      dive.t0 = PF.time.t;
      trans.active = false;
    } else if (next === 'chase') {
      lag.ready = !o.snap && lag.ready;
      if (o.snap || prev === 'dive' || (prev === 'title' && closeShot)) trans.active = false;   // the close shot is far away: a cut
      else if (prev !== 'chase') startTransition(o.sec || 0.8, true);   // a repeated set('chase') keeps the ease
    } else if (next === 'finale') {
      beginFinale();
      trans.active = false;
      if (o.snap) finale.t = FINALE_SEC;
    } else if (next === 'title') {
      trans.active = false;
      // the close shot is far down the road: a cut, faded in from the sky colour (a repeated set('title') keeps it)
      if (!o.snap && prev !== 'title') cutT0 = clock;
    }
  }

  // ---- per frame ------------------------------------------------------------------------------------------------------
  function frame(dt) {
    cam = PF.render && PF.render.camera;
    if (!cam || !PF.path.length) return;
    const fdt = clamp(dt || 0, 0, 0.1);
    clock += fdt;
    updateRig();
    let near = NEAR_PLAY, far = FAR_PLAY, blend = 1;
    const tGame = PF.time.t;

    let close = false;
    if (mode === 'title') {
      close = titlePose(eye, qa, true);
      near = close ? CLOSE.near : NEAR_WIDE; far = close ? CLOSE.far : FAR_WIDE; blend = 0;
      fade(cutT0 >= 0 ? 1 - clamp((clock - cutT0) / 0.5, 0, 1) : 0);
      if (cutT0 >= 0 && clock - cutT0 > 0.5) cutT0 = -1;
    } else if (mode === 'dive') {
      const u = clamp((tGame - dive.t0) / DIVE_SEC, 0, 1);
      chaseTarget(fdt, false);                       // eye, qa = the live chase pose
      const td = tGame - dive.t0;
      if (dive.close) {                              // fade out on the slab, cut, swoop in from behind the start
        if (td < CUT.out) {
          fade(td / CUT.out);
          titlePose(eye, qa, true);
          close = true; blend = 0; near = CLOSE.near; far = CLOSE.far;
        } else {
          fade(rm() ? 1 - clamp((td - CUT.out) / CUT.back, 0, 1) : 1 - smooth(0, 1, (td - CUT.out) / CUT.back));
          if (!rm()) {
            const k = easeInOut(clamp((td - CUT.out) / (DIVE_SEC - CUT.out), 0, 1));
            startPose(v1, qb);
            eye.lerpVectors(v1, eye, k);
            qb.slerp(qa, k);
            qa.copy(qb);
          }
          blend = 1;
        }
      } else if (rm()) {                                    // a crossfade: hold, fade through the sky, cut, fade in
        const f = clamp((tGame - dive.t0) / DIVE_FADE, 0, 1);
        fade(f < 0.5 ? f * 2 : (1 - f) * 2);
        if (f < 0.5) { eye.copy(dive.from.p); qa.copy(dive.from.q); blend = 0; near = NEAR_WIDE; far = FAR_WIDE; }
      } else {
        fade(0);
        const e = easeInOut(u);
        // a swoop: height drops a little ahead of the approach, so the last stretch glides in level behind the
        // glider; the view turns down the road early and keeps the horizon in frame, then locks onto the rig
        const eh = easeInOut(Math.min(1, u / 0.82));
        v1.copy(dive.from.p).lerp(eye, e);
        v1.y = dive.from.p.y + (eye.y - dive.from.p.y) * eh;
        PF.path.frameAt(clamp(PF.player.render.s, 0, PF.path.length), frX);
        const dep = (TITLE.depression + (Math.atan2(rig.up - LOOK_UP, LOOK_AHEAD + rig.back) - TITLE.depression) * smooth(0.3, 0.95, u));
        v2.copy(frX.t); v2.y = 0; v2.normalize();
        v2.multiplyScalar(Math.cos(dep)); v2.y = -Math.sin(dep);
        v3.copy(v1).add(v2);
        poseLookAt(v1, v3, WORLD_UP, qb);            // down the road from the dive point
        qb.slerp(qa, smooth(0.62, 1, u));            // then onto the chase rig
        qa.copy(dive.from.q).slerp(qb, smooth(0, 0.4, u));
        eye.copy(v1);
        blend = e;
        const w = smooth(DIVE_SEC - 0.3, DIVE_SEC, tGame - dive.t0);
        near = logLerp(NEAR_WIDE, NEAR_PLAY, w);
        far = logLerp(FAR_WIDE, FAR_PLAY, w);
      }
      if (u >= 1 && PF.phase !== 'dive') { mode = 'chase'; fade(0); }
    } else if (mode === 'finale') {
      finale.t = Math.min(FINALE_SEC, finale.t + fdt);
      finalePose(finale.t / FINALE_SEC, eye, qa);
      near = NEAR_WIDE; far = FAR_WIDE; blend = 1 - smooth(0, 0.6, finale.t / FINALE_SEC);
      fade(0);
    } else {
      chaseTarget(fdt, false);
      fade(0);
    }

    // eased transitions between shots (quit to title, title to chase without a dive)
    if (trans.active) {
      const u = trans.wall ? (clock - trans.t0) / trans.dur : (tGame - trans.t0) / trans.dur;
      if (u >= 1) trans.active = false;
      else {
        const e = easeInOut(u);
        eye.lerpVectors(trans.from.p, eye, e);
        qb.copy(trans.from.q).slerp(qa, e);
        qa.copy(qb);
        if (mode === 'chase') { near = logLerp(NEAR_WIDE, NEAR_PLAY, smooth(0.6, 1, u)); far = logLerp(FAR_WIDE, FAR_PLAY, smooth(0.6, 1, u)); }
        blend = trans.blend0 + (blend - trans.blend0) * e;
      }
    }

    // FOV: base by aspect, plus kicks and a little speed (sling, boost), capped at +10 deg; none with reduce motion
    let fov = rig.fov;
    if (!rm() && (mode === 'chase' || mode === 'dive')) {
      const p = PF.player;
      const ratio = p.vNominal > 0 ? p.speed / p.vNominal : 1;
      const target = clamp((ratio - 1) / 0.7, 0, 1) * 6;
      speedFov += (target - speedFov) * (1 - Math.exp(-fdt / 0.25));
      fov += clamp(speedFov * blend + kickNow(), -KICK_CAP, KICK_CAP);
      shakeInto(v3);
      if (v3.lengthSq() > 0) { v3.applyQuaternion(qa); eye.add(v3); }
    } else { speedFov = 0; kicks.length = 0; shakes.length = 0; }

    closeShot = close;
    cam.position.copy(eye);
    cam.quaternion.copy(qa);
    cam.up.copy(WORLD_UP);
    lens(fov, near, far);
    cam.updateMatrixWorld(true);
    api.blend = blend;
  }

  const api = PF.camera = {
    set,
    kick,                 // an FOV kick, capped at +10 deg; a no-op with reduce motion
    shake,                // a positional shake, capped at 0.3 m; a no-op with reduce motion
    fovBase: 62,
    blend: 0,             // 0 on the wide shots (title, finale), 1 in the chase (read by LOOK for bend and fog)
    pointerToCorridor,
    get three() { return (PF.render && PF.render.camera) || null; },
    get mode() { return mode; },
    get closeTitle() { return closeShot; },   // the close title shot is on screen (WORLD shows its title set)
  };

  PF.register('module', 'camera', {
    order: 60,
    init() {
      cam = PF.render && PF.render.camera;
      updateRig();
      PF.bus.on('phase:change', (p) => {
        if (p.to === 'dive') set('dive');
        else if (p.to === 'play' && mode === 'dive') mode = 'chase';
        else if (p.to === 'title' && mode !== 'title') set('title');
        else if (p.to === 'end' && mode === 'chase') set('finale');
      });
      PF.bus.on('player:sorry', () => shake(0.22, 0.35));
    },
    runStart() { kicks.length = 0; shakes.length = 0; speedFov = 0; lag.ready = false; },
    step() {},
    frame,
    reset() { kicks.length = 0; shakes.length = 0; lag.ready = false; },
    dispose() {},
  });
}());
