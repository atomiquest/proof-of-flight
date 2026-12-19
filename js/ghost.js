/* Proof of Flight · js/ghost.js · owner PILOT · record and replay "your fork" · public API: PF.ghost */
(function () {
  'use strict';

  // GAME_DESIGN 12 (cut item 1). Every run records (s, x, y) at 10 Hz of game time: s as Uint16 in half metres,
  // x and y as Int16 in centimetres (6 bytes a sample, about 36 KB of base64 for a whole run). The best-scoring
  // complete normal run, flown by hand, is kept in PF.save ('ghost'). Later runs show it as a translucent paper
  // glider labelled "your fork", on the same game clock, with no collisions; settings.ghost toggles it.

  const HZ = 10;
  const STEP_N = Math.round(1 / (PF.cfg.STEP * HZ));   // fixed steps between samples (12)
  const MAX = 7200;                                    // 12 minutes of samples
  const JUMP = 200;                                    // m: a forward teleport in one step (debug jump) voids a run

  const rec = { s: new Uint16Array(MAX), x: new Int16Array(MAX), y: new Int16Array(MAX), n: 0, k: 0, valid: true, lastS: 0 };
  let best = null;                                     // { score, n, s, x, y } decoded from the save
  let shown = true;
  let root = null, holder = null, mat = null, tag = null;
  const ghostPos = { s: 0, x: 0, y: 0 };
  const m = { roll: 0, pitch: 0, yaw: 0 };

  const clamp = PF.util.clamp;

  function reset() {
    rec.n = 0; rec.k = 0; rec.valid = true; rec.lastS = PF.player ? PF.player.s : 0;
  }

  // ---- recording (in step: sim phases only) ----------------------------------------------------------------------
  function record() {
    const p = PF.player;
    if (!PF.run.state.active) return;
    if (p.s - rec.lastS > JUMP || (PF.autopilot && PF.autopilot.on) || (PF.debug && PF.debug.flags &&
      (PF.debug.flags.commitAll || PF.debug.flags.invulnerable)) || (PF.debug && PF.debug.speedMul !== 1)) rec.valid = false;
    rec.lastS = p.s;
    if (rec.k++ % STEP_N !== 0 || rec.n >= MAX) return;
    rec.s[rec.n] = clamp(Math.round(p.s * 2), 0, 65535);
    rec.x[rec.n] = clamp(Math.round(p.x * 100), -32768, 32767);
    rec.y[rec.n] = clamp(Math.round(p.y * 100), -32768, 32767);
    rec.n++;
  }

  // ---- packing --------------------------------------------------------------------------------------------------
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function pack(n) {
    const bytes = new Uint8Array(n * 6);
    for (let i = 0; i < n; i++) {
      const o = i * 6, x = rec.x[i] & 0xffff, y = rec.y[i] & 0xffff;
      bytes[o] = rec.s[i] >> 8; bytes[o + 1] = rec.s[i] & 255;
      bytes[o + 2] = x >> 8; bytes[o + 3] = x & 255;
      bytes[o + 4] = y >> 8; bytes[o + 5] = y & 255;
    }
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
      const k = (b0 << 16) | (b1 << 8) | b2;
      out += B64[(k >> 18) & 63] + B64[(k >> 12) & 63] + (i + 1 < bytes.length ? B64[(k >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[k & 63] : '=');
    }
    return out;
  }
  function unpack(str, n) {
    const clean = String(str || '').replace(/[^A-Za-z0-9+/]/g, '');
    const bytes = new Uint8Array(Math.floor(clean.length * 3 / 4));
    let b = 0;
    for (let i = 0; i + 1 < clean.length; i += 4) {
      const k = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) |
        ((i + 2 < clean.length ? B64.indexOf(clean[i + 2]) : 0) << 6) | (i + 3 < clean.length ? B64.indexOf(clean[i + 3]) : 0);
      if (b < bytes.length) bytes[b++] = (k >> 16) & 255;
      if (b < bytes.length) bytes[b++] = (k >> 8) & 255;
      if (b < bytes.length) bytes[b++] = k & 255;
    }
    const count = Math.min(n | 0, Math.floor(bytes.length / 6), MAX);
    const g = { n: count, s: new Float32Array(count), x: new Float32Array(count), y: new Float32Array(count) };
    for (let i = 0; i < count; i++) {
      const o = i * 6;
      const xs = (bytes[o + 2] << 8) | bytes[o + 3], ys = (bytes[o + 4] << 8) | bytes[o + 5];
      g.s[i] = ((bytes[o] << 8) | bytes[o + 1]) / 2;
      g.x[i] = (xs >= 32768 ? xs - 65536 : xs) / 100;
      g.y[i] = (ys >= 32768 ? ys - 65536 : ys) / 100;
    }
    return g;
  }

  function saveIfBest(result) {
    const r = result || (PF.run.result ? PF.run.result() : null);
    if (!r || !rec.valid || rec.n < HZ * 30 || r.mode !== 'normal' || !r.eligible) return false;
    const saved = PF.save.get('ghost');
    if (saved && Number(saved.score) >= r.score) return false;
    PF.save.set('ghost', { v: 1, score: r.score, n: rec.n, hz: HZ, data: pack(rec.n) });
    best = null;
    load();
    return true;
  }

  function load() {
    const g = PF.save.get('ghost');
    if (!g || g.v !== 1 || !(g.n > 0) || typeof g.data !== 'string') { best = null; return null; }
    try { best = unpack(g.data, g.n); best.score = Number(g.score) || 0; } catch (e) { best = null; }
    return best;
  }

  // ---- the ghost glider ---------------------------------------------------------------------------------------------
  function paint() {
    if (!holder || !mat) return;
    holder.traverse((o) => { if (o.isMesh) { o.material = mat; o.renderOrder = 2; } });
  }

  function build() {
    if (root || !PF.render || !PF.render.roots || !PF.render.roots.world) return;
    root = new THREE.Group();
    root.name = 'ghost';
    root.matrixAutoUpdate = false;
    root.visible = false;
    mat = PF.render.bend(new THREE.MeshLambertMaterial({ color: PF.color('#ffffff'), transparent: true, opacity: 0.35, depthWrite: false }));
    holder = PF.assets.get('glider');
    root.add(holder);
    paint();
    PF.render.roots.world.add(root);
    PF.bus.on('asset:ready', (p) => { if (p && p.id === 'glider') paint(); });
  }

  function sampleAt(t, out) {
    const g = best;
    const f = clamp(t * HZ, 0, g.n - 1);
    const i = Math.min(g.n - 2, Math.floor(f));
    if (i < 0) { out.s = g.s[0]; out.x = g.x[0]; out.y = g.y[0]; return out; }
    const u = f - i;
    // Catmull-Rom on s (smooths the half-metre steps), linear on x and y
    const i0 = Math.max(0, i - 1), i3 = Math.min(g.n - 1, i + 2);
    const p0 = g.s[i0], p1 = g.s[i], p2 = g.s[i + 1], p3 = g.s[i3];
    out.s = 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
    out.x = g.x[i] + (g.x[i + 1] - g.x[i]) * u;
    out.y = g.y[i] + (g.y[i + 1] - g.y[i]) * u;
    return out;
  }

  function frame() {
    if (!root) return;
    const on = shown && PF.settings.ghost !== false && !!best && PF.run.state.active &&
      (PF.boot.isSimPhase(PF.phase) || PF.phase === 'pause') && PF.run.state.mode === 'normal' && PF.time.t * HZ < best.n - 1;
    if (!on) { root.visible = false; if (tag) tag.set({ visible: false }); return; }
    sampleAt(PF.time.t, ghostPos);
    // hide it when it would sit inside the player
    const p = PF.player;
    const near = Math.abs(ghostPos.s - p.s) < 3 && Math.abs(ghostPos.x - p.x) < 1.6 && Math.abs(ghostPos.y - p.y) < 1;
    root.visible = !near;
    // one draw call (PF.assets.bake): the ghost needs no animated nodes
    const bs = PF.assets.bakeHolder ? PF.assets.bakeHolder(holder, GHOST_BAKE, mat) : null;
    if (bs) bs.mesh.renderOrder = 2;
    const dt = 1 / HZ;
    const ahead = sampleAt(PF.time.t + dt, tmp);
    m.roll = -clamp((ahead.x - ghostPos.x) / dt / PF.cfg.steer.vxMax, -1, 1) * 0.45;
    m.pitch = clamp((ahead.y - ghostPos.y) / dt / PF.cfg.steer.vyMax, -1, 1) * 0.2;
    PF.path.matrixAt(ghostPos.s, ghostPos.x, ghostPos.y, root.matrix, m);
    root.matrixWorldNeedsUpdate = true;
    if (!tag && PF.fx && PF.fx.label) tag = PF.fx.label('your fork', { follow: root, pos: new THREE.Vector3(0, 1.3, 0), size: 0.6, style: 'ink' });
    if (tag) tag.set({ visible: !near });
  }
  const tmp = { s: 0, x: 0, y: 0 };
  const GHOST_BAKE = { key: 'ghost' };

  PF.ghost = {
    record,                     // runs in step: (s, x, y) at 10 Hz
    saveIfBest,                 // (result) keeps this run when it beats the saved ghost; returns true if kept
    load,                       // decodes the saved ghost; returns it or null
    show(on) { shown = !!on; if (!shown && root) root.visible = false; return shown; },
    get recording() { return { n: rec.n, valid: rec.valid }; },
    get best() { return best ? { score: best.score, n: best.n } : null; },
  };

  PF.register('module', 'ghost', {
    order: 55,
    init() {
      build();
      load();
      PF.bus.on('run:end', (p) => saveIfBest(p && p.result));
    },
    runStart() { reset(); if (!best) load(); },
    step() { record(); },
    frame,
    reset() { /* a rollback keeps recording: the run is still one flight on one clock */ },
    dispose() {},
  });
}());
