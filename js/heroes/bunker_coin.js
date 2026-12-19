/* Proof of Flight · js/heroes/bunker_coin.js · owner HEROES-B · the low-bandwidth shortwave pass (GAME_DESIGN 9.7) · public API: none */
(function () {
  'use strict';
  // bunker_coin: one LaTeX file, "BunkerCoin: A Low Bandwidth, Shortwave Radio-Compatible Blockchain Protocol",
  // dated April 1st, 2024: a 300-byte MTU, each block sent as 32:96 erasure-coded frames over a fixed five-minute
  // interval, and a golden ticket tied to your key and how long you have held. Proof Coast opens on it.
  // +0.5 to +12 s the world goes low-bandwidth (a lowres zone at 0.35x, the static grain, the band-passed sfx).
  // 96 coded frames ride a shortwave sine from the mast; any 32 rebuild the block, and then a gold bonus ring
  // appears at +12 s: threading it is the golden ticket (the hero bonus). 58 stars sit on the wave crests.

  const ID = 'bunker_coin';
  const SEC = 14;
  const LOW = { t0: 0.5, t1: 12.0, factor: 0.35 };
  const WAVE = { t0: 1.0, t1: 11.0, amp: 5, period: 2.5, y: 6, yAmp: 2, yPeriod: 5.0 };
  const FRAMES = 96, NEED = 32;                        // 32:96 erasure-coded frames
  const TICKET_AT = 12.0;
  const RINGS = [12.5, 12.75, 13.0, 13.25, 13.5];
  const RING_XY = [[-4, 6], [-2, 6.5], [0, 7], [2, 6.5], [4, 6]];
  const TICKER = '300-byte MTU \u00b7 32:96 frames \u00b7 5-minute blocks';
  const TICKET_LABEL = 'golden ticket: your key and how long you have held';
  const NOTE = 'dated April 1st, 2024';
  const MAST = { at: 6, x: -20, y: -4 };               // 20 m left of the road at +6 s
  const BEACON = '#ff6a5a', GOLD = '#ffd24a';
  const TAU2 = Math.PI * 2;

  const r2 = (x) => Math.round(x * 100) / 100;
  // the shortwave sine the frames ride (path space, by progress seconds)
  function wave(tau, out, ampMul) {
    out.x = WAVE.amp * (ampMul || 1) * Math.sin(TAU2 * (tau - WAVE.t0) / WAVE.period);
    out.y = WAVE.y + WAVE.yAmp * Math.sin(TAU2 * (tau - WAVE.t0) / WAVE.yPeriod);
    return out;
  }

  function layout(L) {
    const r = L.repo, rng = L.rng;
    const p = { x: 0, y: 0 };
    const motes = [];
    for (let i = 0; i < FRAMES; i++) {               // set-piece tokens: extra to the repo's motes
      const tau = WAVE.t0 + (WAVE.t1 - WAVE.t0) * i / (FRAMES - 1);
      wave(tau, p);
      motes.push({ ds: r2(tau), x: r2(p.x), y: r2(p.y), kind: 'frame' });
    }
    for (let i = 0; i < r.motes; i++) motes.push({ ds: r2(11.35 + 0.18 * i), x: 0, y: 6 });
    // stars on the crests: one short strand riding just outside each crest of the wave, 7 or 8 each
    const crests = [];
    for (let k = 0; ; k++) {
      const tau = WAVE.t0 + WAVE.period * (0.25 + 0.5 * k);
      if (tau > WAVE.t1 - 0.2) break;
      if (tau > WAVE.t0 + 0.4) crests.push(tau);
    }
    const stars = [];
    const per = Math.floor(r.stars / crests.length), extra = r.stars - per * crests.length;
    crests.forEach((c, k) => {
      const n = per + (k < extra ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const tau = c + (i - (n - 1) / 2) * 0.05;
        wave(tau, p, 1.22);
        stars.push({ ds: r2(tau), x: r2(PF.util.clamp(p.x, -7.4, 7.4)), y: r2(PF.util.clamp(p.y + 1.1, 1.6, 10.4)), strand: 'bunker:crest' + k });
      }
    });
    const bugs = [];
    for (let j = 0; j < r.bugs; j++) {
      const tau = 1.6 + 9.6 * j / Math.max(1, r.bugs - 1);
      wave(tau, p);
      const off = (j % 2 ? 1 : -1) * rng.range(2.6, 4.2);   // interference beside the wave, never on it
      bugs.push({ ds: r2(tau), x: r2(PF.util.clamp(p.x + off, -7, 7)), y: r2(PF.util.clamp(p.y + rng.range(-2, 2), 2, 10)),
        motion: { bobAmp: 0.9, bobHz: 3.4, driftToPlayer: 1.0 } });
    }
    const rings = RINGS.map((tau, i) => ({ ds: tau, x: RING_XY[i][0], y: RING_XY[i][1] }));
    return {
      rings, stars, motes, bugs, walls: [], hazards: [],
      zones: [{ ds0: LOW.t0, ds1: LOW.t1, mods: { lowres: LOW.factor } }],
      wells: [],
      labels: [{ ds: 0.4, x: -13, y: 12.5, text: NOTE, source: 'fact' }],
    };
  }

  // ---- build: the mast, the visible wave and the radio rings (once, hidden) ------------------------------------------
  function build(ctx) {
    if (!M) { M = new THREE.Matrix4(); S = new THREE.Matrix4(); }
    const B = ctx.built;
    B.mast = ctx.assets.get('bunker_mast');
    B.mast.matrixAutoUpdate = false;
    ctx.path.matrixAt(ctx.sAt(MAST.at), MAST.x, MAST.y, B.mast.matrix, { facing: 'back', yaw: -0.5 });
    ctx.root.add(B.mast);
    B.nodes = null;
    PF.bus.on('asset:ready', (p) => { if (p && p.id === 'bunker_mast') B.nodes = null; });
    // the shortwave sine as a line through the corridor, so the frames' path reads at a glance
    const N = 420, pos = new Float32Array(N * 3), v = new THREE.Vector3(), p = { x: 0, y: 0 };
    for (let i = 0; i < N; i++) {
      const tau = WAVE.t0 - 0.2 + (WAVE.t1 - WAVE.t0 + 0.4) * i / (N - 1);
      wave(tau, p);
      ctx.path.toWorld(ctx.sAt(tau), p.x, p.y - 0.35, v);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    B.wave = new THREE.Line(geo, PF.render.bend(new THREE.LineBasicMaterial({ color: PF.color(BEACON), transparent: true, opacity: 0.7 })));
    B.wave.name = 'bunker:wave';
    B.wave.frustumCulled = false;
    ctx.root.add(B.wave);
    // radio rings leaving the antenna tip (cosmetic)
    B.radio = [];
    const rmat = PF.render.bend(new THREE.MeshBasicMaterial({ color: PF.color(BEACON), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    const rgeo = new THREE.TorusGeometry(1, 0.035, 4, 48);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(rgeo, rmat.clone());
      m.name = 'bunker:radio' + i;
      m.matrixAutoUpdate = false;
      ctx.root.add(m);
      B.radio.push(m);
    }
    B.tip = new THREE.Vector3();
    B.radioBase = new THREE.Matrix4();
    placeRadio(ctx);
  }

  function placeRadio(ctx) {
    const B = ctx.built;
    const sock = B.mast.getObjectByName('socket_wave');
    B.mast.updateMatrixWorld(true);
    if (sock) { sock.updateWorldMatrix(true, false); B.tip.setFromMatrixPosition(sock.matrixWorld); }
    else B.tip.set(0, 29.55, 0).applyMatrix4(B.mast.matrix);
    // the rings face the approaching player: the path frame at the mast, moved to the antenna tip
    ctx.path.matrixAt(ctx.sAt(MAST.at), 0, 0, B.radioBase);
    B.radioBase.setPosition(B.tip);
  }

  // ---- runtime ---------------------------------------------------------------------------------------------------
  function enter(ctx) {
    const l = ctx.local;
    l.frames = 0;
    l.shown = -1;
    l.low = false;
    l.ticket = null;
    l.judged = false;
  }

  function lowBand(ctx, on) {
    const l = ctx.local;
    if (l.low === on) return;
    l.low = on;
    ctx.fx.grain(on);
    ctx.audio.setBandpass(on);
    const eras = PF.data.eras;
    const lp = eras[eras.length - 1].palette.lowpass;
    ctx.audio.setLowpass(on ? 600 : lp, on ? 0.4 : 1.2);
    ctx.ui.hud.readout(ID + ':ticker', on ? TICKER : null);
  }

  function update(ctx) {
    const l = ctx.local;
    if (l.frames === undefined) enter(ctx);
    const tau = ctx.time.tau;
    lowBand(ctx, tau >= LOW.t0 && tau < LOW.t1);
    if (!l.judged && tau >= WAVE.t0 - 0.3) {
      let n = 0;
      const a = ctx.placed.motes;
      for (let i = 0; i < FRAMES && i < a.length; i++) if (a[i] && a[i].caught) n++;
      l.frames = n;
      if (n !== l.shown) { l.shown = n; ctx.ui.hud.readout(ID, 'frames ' + n + '/' + NEED); }
      if (n >= NEED && !l.ticket && tau < TICKET_AT - 0.05) {
        l.ticket = ctx.spawn.ring({ ds: TICKET_AT, x: 0, y: 6, r: 3.2, kind: 'bonus', commits: false, label: 'golden ticket' });
        ctx.audio.play('era', { gain: -8, rate: 1.5 });
      }
    }
    if (!l.judged) {
      if (l.ticket && l.ticket.threaded) {
        l.judged = true;
        ctx.hero.result(true, 'golden ticket');
        ctx.spawn.label({ ds: tau + 0.9, x: 0, y: 9.6, text: TICKET_LABEL, source: 'fact' });
      } else if (tau >= TICKET_AT + 0.25) {
        l.judged = true;
        ctx.hero.result(false, l.ticket ? 'golden ticket' : 'no ticket');
      }
    }
  }

  let M = null, S = null;   // scratch, made in build() (no THREE at load time)

  function frame(ctx) {
    const B = ctx.built, t = PF.time.t;
    if (!B.nodes) {
      const rotor = B.mast.getObjectByName('rotor'), beacon = B.mast.getObjectByName('glow_beacon');
      if (beacon && beacon.material && !Array.isArray(beacon.material)) beacon.material = beacon.material.clone();
      B.nodes = { rotor, beacon };
      placeRadio(ctx);
    }
    if (B.nodes.rotor) B.nodes.rotor.rotation.y = t * 1.3;
    if (B.nodes.beacon && B.nodes.beacon.material) B.nodes.beacon.visible = (t % 1) < 0.55;   // 1 Hz
    for (let i = 0; i < B.radio.length; i++) {
      const k = ((t * 0.42 + i / B.radio.length) % 1);
      const sc = 2 + 34 * k;
      B.radio[i].matrix.multiplyMatrices(B.radioBase, S.makeScale(sc, sc, sc));
      B.radio[i].material.opacity = 0.55 * (1 - k);
    }
    B.wave.material.opacity = 0.45 + 0.25 * Math.sin(t * 6);
  }

  function exit(ctx) {
    lowBand(ctx, false);
    ctx.ui.hud.readout(ID, null);
  }

  function reset(ctx) {
    if (ctx.local.low) lowBand(ctx, false);
    enter(ctx);
    ctx.ui.hud.readout(ID, null);
  }

  function selfTest(L) {
    const out = [];
    const p = layout(L), r = L.repo;
    const motes = p.motes.filter((m) => !m.kind || m.kind === 'mote');
    if (p.stars.length !== r.stars) out.push({ code: 'bunker:stars', msg: p.stars.length + ' stars, data ' + r.stars });
    if (motes.length !== r.motes) out.push({ code: 'bunker:motes', msg: motes.length + ' motes, data ' + r.motes });
    if (p.motes.length - motes.length !== FRAMES) out.push({ code: 'bunker:frames', msg: (p.motes.length - motes.length) + ' frames, expected ' + FRAMES });
    if (p.bugs.length !== r.bugs) out.push({ code: 'bunker:bugs', msg: p.bugs.length + ' bugs, data ' + r.bugs });
    if (p.rings.length !== r.rings.count) out.push({ code: 'bunker:rings', msg: p.rings.length + ' rings, data ' + r.rings.count });
    return out;
  }

  PF.register('hero', ID, {
    repo: ID, seconds: SEC, prebuild: true,
    layout, build, enter, update, frame, exit, reset, selfTest,
  });
}());
