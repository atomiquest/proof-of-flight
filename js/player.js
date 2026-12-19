/* Proof of Flight · js/player.js · owner PILOT · glider state, steering, boost, hitbox, stun, compact form · public API: PF.player */
(function () {
  'use strict';

  // GAME_DESIGN 4.2 and ARCHITECTURE 8. The simulation (step, 1/120 s) is deterministic: it reads only
  // PF.input.intent (or the autopilot's), the ring pull, the wells and zones of PF.collide, the layout and
  // PF.time.t. Everything in frame() is visual: interpolation, bank, pitch, the animated glider nodes.
  //
  // The target T: 'absolute' and 'relative' intents set it; 'velocity' intents accelerate it at 60 m/s^2 to
  // the 14 / 11 m/s caps (half with precision) and it stays where it is on release. The glider follows the
  // pulled target T' = lerp(T, C, 0.7(1 - d/pullR)) with a damped spring (omega 10, zeta 0.9; omega 4 inside
  // a well, eased over 0.3 s), plus the well's acceleration, capped at 14 / 11 m/s, clamped to the corridor.
  // s advances by vNominal x speedMul x boost; speedMul = zone x sling x turbine x assist x compact x debug.
  // Collisions are PF.collide's: it sweeps prevS/prevX/prevY -> s/x/y each step (order 45).

  const cfg = PF.cfg;
  const ST = cfg.steer;
  // THREE is missing when the engine did not load (boot's no-WebGL path): load without touching it.
  const V3 = () => (typeof THREE !== 'undefined' ? new THREE.Vector3() : null);
  const CORR = cfg.corridor;
  const clamp = PF.util.clamp;
  const DEG = Math.PI / 180;
  const BANK_MAX = 35 * DEG, BANK_RM = 12 * DEG, PITCH_MAX = 15 * DEG, YAW_MAX = 7 * DEG;
  const WELL_EASE = 0.3;            // s, omega 10 <-> 4
  const BOOST_EASE = 0.16;          // s, the x1.7 ramps in and out (scoring only reads boosting)
  const COMPACT_SPEED = 1.15;       // lean-svm "native" (GAME_DESIGN 9.11), for the rest of the run
  const COMPACT_FADE = 0.4;         // s, the scale crossfade
  const LAND_D = 90;                // m before the road's end: the glider flares and settles on the last tile
  const LAND_Y = 0.42;              // keel on the tile
  const LAND_DECEL = 16;            // m/s^2
  // Hand feel. The human modes add a velocity feed-forward to the spring,
  // so the glider follows a moving T without the 2zeta/omega x v lag of a bare spring (2.4 m at 14 m/s), and
  // coasts about 0.75 m (not 2.4) after a key release. The autopilot's 'absolute' mode keeps the bare spring.
  const FF_KEYS = 0.7;              // feed-forward of T's own velocity (keys, pad)
  const FF_REL = 0.9;               // feed-forward of T's smoothed velocity (touch drag, relative mouse)
  const FF_TAU = 0.025;             // s, smoothing of T's velocity in relative mode (it moves once per frame)
  const ZETA_HAND = 1.0;            // damping with the feed-forward (0.9 overshoots a release by ~8 cm)
  const KEY_V0 = 3;                 // m/s: T starts at this speed on a press, so a 0.1 s tap nudges ~0.55 m
  const PULL_IN = [30, 22];         // m ahead: the ring pull fades in over this ds (no step at 30 m)
  const PULL_TAU_IN = 0.06, PULL_TAU_OUT = 0.22;   // s, the pull offset eases on and (after the ring) off

  // ---- state (read by everyone, written only here) ----------------------------------------------------
  const api = PF.player = {
    s: 0, x: cfg.start.x, y: cfg.start.y, vx: 0, vy: 0, speed: 0, vNominal: cfg.speed.base,
    boosting: false, boostMeter: cfg.boost.start, hitR: cfg.hit.r, stunnedUntil: 0, invulnUntil: 0,
    compact: false, speedMul: 1, worldPos: V3(), model: null,
    // additions: the previous step for PF.collide's sweep, the target, accelerations, visuals
    prevS: 0, prevX: cfg.start.x, prevY: cfg.start.y,
    tx: cfg.start.x, ty: cfg.start.y,          // the steering target T (before the ring pull)
    ax: 0, ay: 0,                              // this step's lateral and vertical acceleration (m/s^2)
    inWell: false, landing: false, syncId: 0, teleports: 0,   // syncId: teleport and push; teleports: teleport only
    bank: 0, pitch: 0,                         // visual, radians (bank > 0: right wing down)
    render: { s: 0, x: cfg.start.x, y: cfg.start.y },   // the interpolated position of this frame
    sockets: { trailL: V3(), trailR: V3(), muzzle: V3() },   // world, per frame

    pullK: cfg.pull.mouse,                     // the live ring-pull factor: 1.3 mouse and keys, 1.5 touch, 1.7 Assist
    pullEx: cfg.start.x, pullEy: cfg.start.y,  // the pulled target T' the spring followed this step (read only)

    impulse, setCompact, stun, isInvulnerable, fillBoost, teleport, push,
  };

  // ---- simulation-private state --------------------------------------------------------------------------
  let tvx = 0, tvy = 0;              // T's own velocity (velocity intents)
  let ffx = 0, ffy = 0;              // T's smoothed velocity (relative intents)
  let pox = 0, poy = 0;              // the eased ring-pull offset of T (human modes)
  let wellBlend = 0;
  let boostK = 1;                    // eased boost factor 1 .. 1.7
  const sling = { mul: 1, t0: 0, sec: 0 };
  const shove = { x0: 0, x1: 0, t0: 0, sec: 0 };
  const pullOut = { x: 0, y: 0, w: 0 };
  let compactT0 = -10;
  const wellOut = { ax: 0, ay: 0 };
  let lastVx = 0, lastVy = 0;

  function isInvulnerable() { return PF.time.t < api.invulnUntil; }
  function fillBoost(k) { api.boostMeter = clamp(api.boostMeter + (Number(k) || 0), 0, 1); }

  // A speed impulse (the solar sling): x mul at once, easing back to x1 over decaySec of game time.
  function impulse(mul, decaySec) {
    const m = Number(mul) || 1, sec = Math.max(0.05, Number(decaySec) || 1);
    if (sling.sec > 0 && slingNow() > m) return;     // a stronger impulse is still running
    sling.mul = m; sling.t0 = PF.time.t; sling.sec = sec;
  }
  function slingNow() {
    if (sling.sec <= 0) return 1;
    const u = (PF.time.t - sling.t0) / sling.sec;
    if (u >= 1) { sling.sec = 0; return 1; }
    return 1 + (sling.mul - 1) * (1 - PF.util.smoothstep(0, 1, Math.max(0, u)));
  }

  // The 352 B form (lean-svm +15 s): hitbox x0.75 (0.64 m) and speed x1.15 for the rest of the run.
  function setCompact(on) {
    const v = !!on;
    if (v !== api.compact) compactT0 = PF.time.t;
    api.compact = v;
    api.hitR = (v ? cfg.hit.rCompact : cfg.hit.r) * zoneHitbox;
    if (PF.run && PF.run.state && PF.run.state.active && PF.run.setFlag) PF.run.setFlag('compact', v);
  }

  // An eased lateral move of position and target to x over sec of game time (tower_sim's prune wall).
  function push(x, sec) {
    const to = clamp(Number(x) || 0, CORR.xMin, CORR.xMax);
    shove.x0 = api.x; shove.x1 = to; shove.t0 = PF.time.t; shove.sec = Math.max(0.05, Number(sec) || 0.25);
    api.tx = to; tvx = 0; ffx = 0;
    if (PF.input.intent.mode !== 'velocity') api.syncId++;   // a relative stick restarts from the new target
  }

  function stun() {
    api.stunnedUntil = api.invulnUntil = PF.time.t + cfg.hit.stun;
    stunT0 = PF.time.t;
    PF.bus.emit('player:stun', { until: api.stunnedUntil });
  }

  function teleport(s, x, y) {
    const L = PF.path.length || Infinity;
    api.s = api.prevS = clamp(Number(s) || 0, 0, L);
    api.x = api.prevX = clamp(x === undefined || x === null ? cfg.start.x : Number(x), CORR.xMin, CORR.xMax);
    api.y = api.prevY = clamp(y === undefined || y === null ? cfg.start.y : Number(y), CORR.yMin, CORR.yMax);
    api.tx = api.x; api.ty = api.y;
    api.vx = api.vy = api.ax = api.ay = 0;
    tvx = tvy = 0;
    ffx = ffy = pox = poy = 0;
    lastVx = lastVy = 0;
    api.landing = false;
    shove.sec = 0;
    api.syncId++;
    api.teleports++;
    api.render.s = api.s; api.render.x = api.x; api.render.y = api.y;
    PF.path.toWorld(api.s, api.x, api.y, api.worldPos);
  }

  // ---- the fixed step ------------------------------------------------------------------------------------
  let zoneHitbox = 1;

  let lastMode = 'absolute';
  function stepTarget(it, dt) {
    // keys or pad taking over from the mouse (or touch): start T from where the glider is, so the first press
    // moves it the way the key says, instead of the glider still chasing the old pointer target
    if (it.mode === 'velocity' && lastMode !== 'velocity') { api.tx = api.x; api.ty = api.y; tvx = tvy = 0; }
    lastMode = it.mode;
    if (it.mode === 'velocity') {
      const k = it.precision ? 0.5 : 1;
      const wx = clamp(Number(it.vx) || 0, -1, 1) * ST.vxMax * k;
      const wy = clamp(Number(it.vy) || 0, -1, 1) * ST.vyMax * k;
      // release stops T at once; a reversal restarts from 0; otherwise accelerate at 60 m/s^2
      tvx = wx === 0 ? 0 : (tvx * wx < 0 ? 0 : PF.util.approach(tvx, wx, ST.keyAccel * dt));
      tvy = wy === 0 ? 0 : (tvy * wy < 0 ? 0 : PF.util.approach(tvy, wy, ST.keyAccel * dt));
      const v0 = KEY_V0 * k;   // a press starts T moving at once (a tap is a nudge, not nothing)
      if (wx !== 0 && Math.abs(tvx) < v0) tvx = Math.sign(wx) * v0;
      if (wy !== 0 && Math.abs(tvy) < v0) tvy = Math.sign(wy) * v0;
      api.tx += tvx * dt;
      api.ty += tvy * dt;
      ffx = ffy = 0;
    } else {
      tvx = tvy = 0;
      const ox = api.tx, oy = api.ty;
      if (Number.isFinite(it.tx)) api.tx = it.tx;
      if (Number.isFinite(it.ty)) api.ty = it.ty;
      if (it.mode === 'relative') {   // T moves once per rendered frame: smooth its velocity over FF_TAU
        const u = 1 - Math.exp(-dt / FF_TAU);
        ffx += (clamp((clamp(api.tx, CORR.xMin, CORR.xMax) - ox) / dt, -ST.vxMax, ST.vxMax) - ffx) * u;
        ffy += (clamp((clamp(api.ty, CORR.yMin, CORR.yMax) - oy) / dt, -ST.vyMax, ST.vyMax) - ffy) * u;
      } else ffx = ffy = 0;
    }
    if (api.tx <= CORR.xMin || api.tx >= CORR.xMax) tvx = 0;
    if (api.ty <= CORR.yMin || api.ty >= CORR.yMax) tvy = 0;
    api.tx = clamp(api.tx, CORR.xMin, CORR.xMax);
    api.ty = clamp(api.ty, CORR.yMin, CORR.yMax);
  }

  function step(dt) {
    api.prevS = api.s; api.prevX = api.x; api.prevY = api.y;
    const it = PF.input.intent;
    stepTarget(it, dt);

    // the ring pull (GAME_DESIGN 4.2): toward the nearest live committing ring 0 < ds <= 30 m
    api.pullK = PF.input.pullFactor();
    let ex = api.tx, ey = api.ty;
    const hand = !(PF.autopilot && PF.autopilot.on);   // the pilot inverts the plain pull (autopilot.js unpull)
    if (typeof PF.rings.pullTarget === 'function') {
      let w = PF.rings.pullTarget(api.tx, api.ty, api.pullK, pullOut);
      if (!hand) { if (w > 0) { ex = pullOut.x; ey = pullOut.y; } pox = poy = 0; } else {
        // by hand the pull is help, not a tug: it fades in over the first metres of its 30 m range, and its
        // offset of T eases on (60 ms) and off (0.22 s, after the ring), instead of stepping on and off
        let qx = 0, qy = 0;
        if (w > 0) {
          const ring = PF.rings.nextAhead(api.s);
          const f = ring ? PF.util.smoothstep(PULL_IN[0], PULL_IN[1], ring.s - api.s) : 1;
          qx = (pullOut.x - api.tx) * f; qy = (pullOut.y - api.ty) * f;
        }
        const on = qx * qx + qy * qy >= pox * pox + poy * poy;
        const u = 1 - Math.exp(-dt / (on ? PULL_TAU_IN : PULL_TAU_OUT));
        pox += (qx - pox) * u; poy += (qy - poy) * u;
        ex = api.tx + pox; ey = api.ty + poy;
      }
      api.pullEx = ex; api.pullEy = ey;
    } else {
      const ring = PF.rings.nextAhead(api.s);
      if (ring && ring.r > 0) {
        const pullR = api.pullK * ring.r;
        const d = Math.hypot(api.tx - ring.x, api.ty - ring.y);
        if (d < pullR) {
          const w = cfg.pull.weight * (1 - d / pullR);
          ex += (ring.x - ex) * w;
          ey += (ring.y - ey) * w;
        }
      }
    }

    // the landing at the road's end (phase 'ending'): settle on the last tile, centred
    const toEnd = PF.path.length - api.s;
    api.landing = PF.phase === 'ending' && toEnd < LAND_D;
    let yMin = CORR.yMin;
    if (api.landing) {
      const u = PF.util.smoothstep(LAND_D, 8, toEnd);
      ex += (0 - ex) * u;
      ey += (LAND_Y - ey) * u;
      yMin = LAND_Y + (CORR.yMin - LAND_Y) * (1 - u);
    }

    // wells soften the spring and add their pull
    const inWell = PF.collide.wellAt(api.s, api.x, api.y, wellOut) === true;
    api.inWell = inWell;
    wellBlend = PF.util.approach(wellBlend, inWell ? 1 : 0, dt / WELL_EASE);
    const omega = ST.omega + (ST.omegaWell - ST.omega) * wellBlend;
    // the human modes follow T's velocity too (feed-forward), slightly better damped; 'absolute' is the bare spring
    const kff = it.mode === 'velocity' ? FF_KEYS : it.mode === 'relative' ? FF_REL : 0;
    const fvx = it.mode === 'velocity' ? tvx : ffx, fvy = it.mode === 'velocity' ? tvy : ffy;
    const w2 = omega * omega, c = 2 * (kff ? ZETA_HAND : ST.zeta) * omega;
    const ax = w2 * (ex - api.x) + c * (kff * fvx - api.vx) + (inWell ? wellOut.ax || 0 : 0);
    const ay = w2 * (ey - api.y) + c * (kff * fvy - api.vy) + (inWell ? wellOut.ay || 0 : 0);
    api.vx = clamp(api.vx + ax * dt, -ST.vxMax, ST.vxMax);
    api.vy = clamp(api.vy + ay * dt, -ST.vyMax, ST.vyMax);
    api.x += api.vx * dt;
    api.y += api.vy * dt;
    if (shove.sec > 0) {                             // push(): an eased lateral move that overrides the spring
      const u = clamp((PF.time.t + dt - shove.t0) / shove.sec, 0, 1);
      const nx = shove.x0 + (shove.x1 - shove.x0) * PF.util.smoothstep(0, 1, u);
      api.vx = (nx - api.prevX) / dt;
      api.x = nx;
      if (u >= 1) shove.sec = 0;
    }
    if (api.x < CORR.xMin) { api.x = CORR.xMin; if (api.vx < 0) api.vx = 0; }
    if (api.x > CORR.xMax) { api.x = CORR.xMax; if (api.vx > 0) api.vx = 0; }
    if (api.y < yMin) { api.y = yMin; if (api.vy < 0) api.vy = 0; }
    if (api.y > CORR.yMax) { api.y = CORR.yMax; if (api.vy > 0) api.vy = 0; }
    api.ax = (api.vx - lastVx) / dt; api.ay = (api.vy - lastVy) / dt;
    lastVx = api.vx; lastVy = api.vy;

    // zones, hitbox, speed multipliers
    const z = PF.collide.zoneMods(api.s) || {};
    zoneHitbox = Number.isFinite(z.hitbox) ? z.hitbox : 1;
    api.hitR = (api.compact ? cfg.hit.rCompact : cfg.hit.r) * zoneHitbox;
    const rs = PF.run.state;
    api.vNominal = PF.layout.vNominalAt(api.s);
    api.speedMul = (Number.isFinite(z.speed) ? z.speed : 1) * slingNow() *
      (rs.mode === 'turbine' ? cfg.speed.turbine : 1) * (rs.assist ? cfg.speed.assist : 1) *
      (api.compact ? COMPACT_SPEED : 1) * (PF.debug.speedMul || 1);

    // boost: hold while the meter lasts, only in play
    const want = !!it.boost && PF.phase === 'play' && api.boostMeter > 0;
    if (want !== api.boosting) {
      api.boosting = want;
      PF.bus.emit(want ? 'boost:start' : 'boost:end', {});
    }
    if (api.boosting) {
      api.boostMeter = Math.max(0, api.boostMeter - cfg.boost.drain * dt);
      if (api.boostMeter <= 0) { api.boosting = false; PF.bus.emit('boost:end', {}); }
    }
    boostK = PF.util.approach(boostK, api.boosting ? cfg.speed.boost : 1, (cfg.speed.boost - 1) * dt / BOOST_EASE);

    let v = Math.min(cfg.speed.cap, api.vNominal * api.speedMul * boostK);
    if (api.landing) v = Math.min(v, Math.sqrt(2 * LAND_DECEL * Math.max(0, toEnd)) + 0.5);
    api.speed = v;
    api.s = Math.min(PF.path.length, api.s + v * dt);
  }

  // ---- the model: PF.assets holders (procgen fallback until the glTF lands), animated per ASSETS.md ------------
  let root = null;                         // positioned each frame from the interpolated path-space state
  let full = null, compactHolder = null;   // PF.assets holders
  let dart = null;                         // our own stand-in while a holder is still empty
  const nodes = { flapL: null, flapR: null, tail: null, cursor: null, thruster: null, sockL: null, sockR: null, muzzle: null, accent: [] };
  const rest = new Map();                  // node -> its rest rotation.x
  let cNodes = { glow: null, sock: null };
  let gunHex = null;
  const opts = { roll: 0, pitch: 0, yaw: 0 };
  let clock = 0;
  let stunT0 = -10;
  const vis = { bank: 0, bankV: 0, pitch: 0, pitchV: 0, yaw: 0, flap: 0, elev: 0, thrust: 1, lastBank: 0 };

  function hasMesh(holder) {
    let found = false;
    if (holder) holder.traverse((o) => { if (o.isMesh) found = true; });
    return found;
  }

  let fullReady = false, compactReady = false, fullKids = -1, compactKids = -1;
  function refreshReady() {   // the holders change when PF.assets swaps a fallback for the glTF
    const fk = full ? full.children.length : 0, ck = compactHolder ? compactHolder.children.length : 0;
    if (fk !== fullKids || ck !== compactKids) findNodes();
  }

  function findNodes() {
    fullKids = full ? full.children.length : 0;
    compactKids = compactHolder ? compactHolder.children.length : 0;
    fullReady = hasMesh(full);
    compactReady = hasMesh(compactHolder);
    const g = full;
    const get = (n) => (g ? g.getObjectByName(n) || null : null) || (dart ? dart.getObjectByName(n) : null);
    const pick = (n) => {
      const a = g ? g.getObjectByName(n) : null;
      if (a) return a;
      return dart && !fullReady ? dart.getObjectByName(n) : null;
    };
    nodes.flapL = pick('flap_l'); nodes.flapR = pick('flap_r'); nodes.tail = pick('tail');
    nodes.cursor = pick('glow_cursor'); nodes.thruster = pick('thruster');
    nodes.sockL = get('socket_trail_l'); nodes.sockR = get('socket_trail_r'); nodes.muzzle = get('socket_muzzle');
    for (const n of [nodes.flapL, nodes.flapR, nodes.tail]) if (n && !rest.has(n)) rest.set(n, n.rotation.x);
    nodes.accent.length = 0;
    const scan = fullReady ? full : dart;
    if (scan) {
      scan.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) if (m && m.name === 'accent' && nodes.accent.indexOf(m) < 0) nodes.accent.push(m);
      });
    }
    gunHex = null;   // re-tint on the next frame
    if (compactHolder) {
      cNodes.glow = compactHolder.getObjectByName('glow_core') || null;
      cNodes.sock = compactHolder.getObjectByName('socket_trail') || null;
    }
  }

  // A paper dart with the glider's node names (ASSETS.md fallback), shown only while PF.assets has nothing.
  function buildDart() {
    const C = PF.data.constants;
    const mk = (hex, o) => PF.render.bend(new THREE.MeshStandardMaterial(Object.assign({ color: PF.color(hex), roughness: 0.55, metalness: 0, side: THREE.DoubleSide }, o || {})));
    const paper = mk(C.gliderPaper);
    paper.name = 'paper';
    const trim = mk(C.gliderTrim, { roughness: 0.45, metalness: 0.2 });
    trim.name = 'trim';
    const accent = mk('#ffffff', { roughness: 0.4 });
    accent.name = 'accent';
    const glow = mk(C.cursorGlow, { emissive: PF.color(C.cursorGlow), emissiveIntensity: 0.9 });
    glow.name = 'glow';
    const g = new THREE.Group();
    g.name = 'glider:dart';
    const tri = (pts, mat, name) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      return m;
    };
    // wing sheet (two triangles each side), keel and the accent leading edges
    const body = new THREE.Group();
    body.name = 'body';
    body.add(tri([0, 0.04, -1.1, -1.3, 0.12, 0.55, 0, 0, 0.55, 0, 0.04, -1.1, 0, 0, 0.55, 1.3, 0.12, 0.55], paper, 'body_1'));
    body.add(tri([0, 0.02, -1.0, 0, -0.26, 0.45, 0, 0, 0.55], trim, 'body_2'));
    g.add(body);
    g.add(tri([0, 0.05, -1.12, -1.3, 0.13, 0.55, -1.2, 0.14, 0.42, 0, 0.05, -1.12, 1.2, 0.14, 0.42, 1.3, 0.13, 0.55], accent, 'accent'));
    const box = (w, h, d, mat, name, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.name = name;
      m.position.set(x, y, z);
      return m;
    };
    const flapGeo = (w) => { const geo = new THREE.BoxGeometry(w, 0.025, 0.3); geo.translate(0, 0, 0.15); return geo; };
    const fl = new THREE.Mesh(flapGeo(0.5), paper); fl.name = 'flap_l'; fl.position.set(-0.77, 0.06, 0.56);
    const fr = new THREE.Mesh(flapGeo(0.5), paper); fr.name = 'flap_r'; fr.position.set(0.77, 0.06, 0.56);
    const tl = new THREE.Mesh(flapGeo(0.45), paper); tl.name = 'tail'; tl.position.set(0, 0.03, 0.56);
    g.add(fl, fr, tl);
    g.add(box(0.1, 0.22, 0.06, glow, 'glow_cursor', 0, 0.08, -1.11));
    const thr = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8).rotateX(-Math.PI / 2).translate(0, 0, 0.15), glow);
    thr.name = 'thruster'; thr.position.set(0, -0.1, 0.49);
    g.add(thr);
    const sock = (name, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); g.add(o); };
    sock('socket_trail_l', -1.28, 0.28, 0.61); sock('socket_trail_r', 1.28, 0.28, 0.61); sock('socket_muzzle', 0, 0.03, -1.2);
    return g;
  }

  function buildModel() {
    if (!PF.render || !PF.render.roots || !PF.render.roots.world) return;
    root = new THREE.Group();
    root.name = 'player';
    root.matrixAutoUpdate = false;
    full = PF.assets.get('glider');
    compactHolder = PF.assets.get('glider_compact');
    if (compactHolder) compactHolder.visible = false;
    dart = buildDart();
    root.add(full, dart);
    if (compactHolder) root.add(compactHolder);
    PF.render.roots.world.add(root);
    api.model = root;
    findNodes();
    PF.bus.on('asset:ready', (p) => { if (p && (p.id === 'glider' || p.id === 'glider_compact')) findNodes(); });
  }

  function tintAccent() {
    const g = PF.run.state.gun;
    const fam = (g && g.family) || 'spec';
    const hex = PF.data.guns[fam] ? PF.data.guns[fam].color : PF.data.guns.spec.color;
    if (hex === gunHex) return;
    gunHex = hex;
    for (const m of nodes.accent) if (m.color) PF.colorInto(hex, m.color);
    if (baked) PF.colorInto(hex, baked.b.uniforms.uPfTint.value);
  }

  // The glider draws as one call (PF.assets.bake): its glTF nodes stay in the tree and
  // are animated as before, off every camera layer, and each frame the animated nodes' poses go to the baked mesh's
  // uniforms (uPfPart[k] = the node's matrix in the model root x its rest inverse; a hidden node is scaled to zero).
  const BAKE = { key: 'player', parts: ['flap_l', 'flap_r', 'tail', 'glow_cursor', 'thruster'].map((node) => ({ node })), conjugate: false, flag: 'accent', tint: 'uniform' };
  let baked = null;
  let bakedInv = null;
  const COMPACT_BAKE = { key: 'player' };
  function syncBaked() {
    const bs = fullReady && full && PF.assets.bakeHolder ? PF.assets.bakeHolder(full, BAKE) : null;
    if (bs !== baked) { baked = bs; gunHex = null; }
    if (!baked) return;
    const child = baked.child, U = baked.b.uniforms;
    if (!bakedInv) bakedInv = new THREE.Matrix4();
    bakedInv.copy(child.matrixWorld).invert();
    for (let k = 0; k < baked.nodes.length; k++) {
      const node = baked.nodes[k], out = U.uPfPart.value[k];
      if (!node) { out.identity(); continue; }
      let shown = true;
      for (let n = node; n && n !== child; n = n.parent) if (!n.visible) { shown = false; break; }
      if (!shown) { out.makeScale(0, 0, 0); continue; }
      out.multiplyMatrices(bakedInv, node.matrixWorld).multiply(U.uPfRestInv.value[k]);
    }
  }

  // critically damped follow (visual): x toward target with time constant tau
  function spring(state, key, velKey, target, tau, dt) {
    const w = 2 / tau;
    const k = w * w, c = 2 * w;
    state[velKey] += (k * (target - state[key]) - c * state[velKey]) * dt;
    state[key] += state[velKey] * dt;
  }

  function frame(dt, alpha) {
    api.pullK = PF.input.pullFactor();
    const a = PF.boot.isSimPhase(PF.phase) ? clamp(alpha || 0, 0, 1) : 1;
    const r = api.render;
    r.s = api.prevS + (api.s - api.prevS) * a;
    r.x = api.prevX + (api.x - api.prevX) * a;
    r.y = api.prevY + (api.y - api.prevY) * a;
    const fdt = clamp(dt || 0, 0, 0.05);
    clock += fdt;
    const rm = !!PF.settings.reduceMotion;

    // bank from lateral speed and acceleration, pitch from vertical speed; floaty critically damped follow
    const bankMax = rm ? BANK_RM : BANK_MAX;
    // the acceleration term leads a turn-in; braking (ax against vx) adds only a third, so a stop settles level
    // instead of flicking ~4 deg the other way
    const axB = api.ax * api.vx < 0 ? api.ax * 0.35 : api.ax;
    const bankT = clamp(0.85 * api.vx / ST.vxMax + 0.012 * axB, -1, 1) * bankMax;
    const pitchT = clamp(0.9 * api.vy / ST.vyMax + 0.006 * api.ay, -1, 1) * PITCH_MAX;
    spring(vis, 'bank', 'bankV', bankT, 0.16, fdt);
    spring(vis, 'pitch', 'pitchV', pitchT, 0.14, fdt);
    vis.bank = clamp(vis.bank, -bankMax, bankMax);   // the design's cap (35 deg, reduce motion 12)
    const bankRate = fdt > 0 ? (vis.bank - vis.lastBank) / fdt : 0;
    vis.lastBank = vis.bank;
    vis.yaw += (-clamp(api.vx / ST.vxMax, -1, 1) * YAW_MAX - vis.yaw) * (1 - Math.exp(-fdt / 0.2));
    api.bank = vis.bank;
    api.pitch = vis.pitch;

    // idle life: a slow bob and roll wobble (none with reduce motion), a stun wobble
    let bob = 0, wob = 0;
    if (!rm) {
      bob = 0.07 * Math.sin(clock * 2 * Math.PI * 0.55);
      wob = 1.4 * DEG * Math.sin(clock * 2 * Math.PI * 0.37 + 0.6);
      const st = PF.time.t - stunT0;
      if (st >= 0 && st < cfg.hit.stun) wob += 14 * DEG * Math.exp(-st * 5) * Math.sin(st * 38);
    }
    if (api.landing) bob *= clamp((PF.path.length - r.s) / LAND_D, 0, 1);

    PF.path.toWorld(r.s, r.x, r.y + bob, api.worldPos);
    if (!root) return;
    opts.roll = -(vis.bank + wob);
    opts.pitch = vis.pitch + (api.landing ? 6 * DEG * PF.util.smoothstep(LAND_D, 10, PF.path.length - r.s) : 0);
    opts.yaw = vis.yaw;
    PF.path.matrixAt(r.s, r.x, r.y + bob, root.matrix, opts);
    root.matrixWorldNeedsUpdate = true;

    // blink while stunned (2.5 Hz with reduce motion: never more than 3 flashes a second)
    const stunned = PF.time.t < api.stunnedUntil;
    root.visible = !stunned || (Math.floor((api.stunnedUntil - PF.time.t) * (rm ? 5 : 16)) % 2 === 0);

    // which body shows: the glTF / procgen holder, else our dart; the compact form crossfades in 0.4 s
    refreshReady();
    if (dart) dart.visible = !fullReady;
    const cu = api.compact ? clamp((PF.time.t - compactT0) / COMPACT_FADE, 0, 1) : 1 - clamp((PF.time.t - compactT0) / COMPACT_FADE, 0, 1);
    const showCompact = cu > 0 && compactReady;
    const bigScale = showCompact ? Math.max(0.001, 1 - PF.util.smoothstep(0, 1, cu)) : 1;
    if (full) { full.scale.setScalar(bigScale); full.visible = bigScale > 0.002; }
    if (dart) dart.scale.setScalar(bigScale);
    if (compactHolder) {
      compactHolder.visible = !!showCompact;
      compactHolder.scale.setScalar(Math.max(0.001, PF.util.smoothstep(0, 1, cu)));
    }

    // animated nodes (ASSETS.md): ailerons with the roll command, elevator with pitch, cursor blink, thruster
    const flapT = clamp(0.55 * bankRate / 2.5 + 0.35 * vis.bank / BANK_MAX, -1, 1) * 25 * DEG;
    vis.flap += (flapT - vis.flap) * (1 - Math.exp(-fdt / 0.06));
    const elevT = -clamp(0.8 * api.vy / ST.vyMax + 0.004 * api.ay, -1, 1) * 20 * DEG;
    vis.elev += (elevT - vis.elev) * (1 - Math.exp(-fdt / 0.08));
    if (nodes.flapR) nodes.flapR.rotation.x = (rest.get(nodes.flapR) || 0) - vis.flap;
    if (nodes.flapL) nodes.flapL.rotation.x = (rest.get(nodes.flapL) || 0) + vis.flap;
    if (nodes.tail) nodes.tail.rotation.x = (rest.get(nodes.tail) || 0) + vis.elev;
    if (nodes.cursor) nodes.cursor.visible = (clock * 1.6) % 1 < 0.5;
    vis.thrust += ((api.boosting ? 1.8 : 1) - vis.thrust) * (1 - Math.exp(-fdt / 0.12));
    if (nodes.thruster) nodes.thruster.scale.set(1 + (vis.thrust - 1) * 0.3, 1 + (vis.thrust - 1) * 0.3, vis.thrust);
    // sockets in world space (trail, muzzle), for fx and guns
    root.updateMatrixWorld(true);
    syncBaked();
    if (showCompact && PF.assets.bakeHolder) PF.assets.bakeHolder(compactHolder, COMPACT_BAKE);   // one call, not four
    tintAccent();
    const sk = api.sockets;
    const sockC = showCompact && cu > 0.5 ? cNodes.sock : null;
    if (sockC) { sockC.getWorldPosition(sk.trailL); sk.trailR.copy(sk.trailL); } else {
      if (nodes.sockL) nodes.sockL.getWorldPosition(sk.trailL); else sk.trailL.copy(api.worldPos);
      if (nodes.sockR) nodes.sockR.getWorldPosition(sk.trailR); else sk.trailR.copy(api.worldPos);
    }
    if (nodes.muzzle) nodes.muzzle.getWorldPosition(sk.muzzle); else sk.muzzle.copy(api.worldPos);
  }

  function startS(opts) {
    if (!opts || opts.mode !== 'era' || !opts.era) return 0;
    const e = PF.layout.eras.find((x) => x.id === opts.era);
    return e ? e.s0 : 0;
  }

  function resetCommon() {
    api.boosting = false;
    boostK = 1;
    api.stunnedUntil = api.invulnUntil = 0;
    stunT0 = -10;
    sling.sec = 0; sling.mul = 1;
    wellBlend = 0;
    api.inWell = false;
  }

  PF.register('module', 'player', {
    order: 20,
    init() {
      buildModel();
      teleport(0, cfg.start.x, cfg.start.y);
    },
    runStart(opts) {
      teleport(startS(opts), cfg.start.x, cfg.start.y);
      resetCommon();
      api.boostMeter = cfg.boost.start;
      api.compact = false;
      compactT0 = -10;
      api.hitR = cfg.hit.r;
      api.speedMul = 1;
      api.speed = PF.layout.vNominalAt(api.s);
    },
    step,
    frame,
    reset(cp) {
      if (!cp) return;
      teleport(cp.s, cp.x, cp.y);
      resetCommon();
      if (Number.isFinite(cp.boost)) api.boostMeter = clamp(cp.boost, 0, 1);
      const flags = PF.run.state && PF.run.state.flags;
      api.compact = !!(flags && flags.compact);
      compactT0 = -10;
      api.hitR = api.compact ? cfg.hit.rCompact : cfg.hit.r;
    },
    dispose() {},
  });
}());
