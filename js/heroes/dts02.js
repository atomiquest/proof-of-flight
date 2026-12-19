/* Proof of Flight · js/heroes/dts02.js · owner HEROES-B · the breadboard signer (GAME_DESIGN 9.9) · public API: none */
(function () {
  'use strict';
  // dts02-6502-signer: DTS-02, a breadboard spec for a small W65C02S computer meant to be a third, offline Ed25519
  // signer in a 2-of-3 Squads multisig, with a 4x4 keypad and seven-segment digits; any write into a locked memory
  // bank trips the fault latch and cuts power to the display. The road becomes the breadboard (3 board tiles)
  // with DIP chips in the lower corridor: the W65C02S, two locked banks (their columns are write zones: a sorry,
  // and the HUD digits blank for 2 s) and the signer. The keypad gate has one lit key ("keyed" and 5 motes; the
  // other keys are soft). Three signature rings; 2 of 3 sign it.

  const ID = 'dts02-6502-signer';
  const SEC = 14;
  const BOARD = { t0: 1.3, t1: 6.9, tiles: 3, len: 26 };
  const CPU = { at: 2.0, x: 0, hx: 2.0, hy: 1.4, hs: 6.5, node: 'chip_cpu', label: 'W65C02S' };
  const BANKS = [{ at: 3.5, x: -5, node: 'chip_bank_a' }, { at: 4.5, x: 5, node: 'chip_bank_b' }];
  const BANK_ZONE = { hx: 1.3, y: 3.0, hy: 3.0, hs: 5.0 };     // the chip and the column above it, y up to 6
  const SIGNER = { at: 6.0, x: 0, hx: 1.3, hy: 1.35, hs: 2.6, node: 'chip_signer' };
  const KEYPAD = { at: 7.0, cols: 4, rows: 4, x0: -8.6, x1: 8.6, y0: 0.4, y1: 11.6 };
  const RINGS = [9.0, 10.5, 12.0];
  const RING_XY = [[0, 6], [-2.5, 7], [2.5, 6]];
  const BLANK_SEC = 2.0;
  const LOCKED = 'locked bank';
  const SIGNED_LABEL = '2-of-3 multisig; the signing flow takes about 2.0 h at 88 kHz (FINDINGS F11)';
  const WIRE_HEX = ['#d9534f', '#3f7fbf', '#e7c34a'];
  const LIT = '#ff6a5a', UNLIT = '#3a1d1a';

  const r2 = (x) => Math.round(x * 100) / 100;
  // keypad cell centres; bit = row * 4 + col with row 0 at the bottom (PF.layout's wall convention)
  const keyXY = (bit) => {
    const col = bit % KEYPAD.cols, row = Math.floor(bit / KEYPAD.cols);
    return [KEYPAD.x0 + (col + 0.5) * (KEYPAD.x1 - KEYPAD.x0) / KEYPAD.cols, KEYPAD.y0 + (row + 0.5) * (KEYPAD.y1 - KEYPAD.y0) / KEYPAD.rows];
  };
  const isCorner = (bit) => (bit % 4 === 0 || bit % 4 === 3) && (bit < 4 || bit >= 12);
  // the lit key: seeded, never a corner (every other key is in reach of the signer's line)
  function litKey(repo) {
    const rng = PF.rng(PF.seedFor(repo.name + ':keypad', 1));
    const keys = [];
    for (let b = 0; b < 16; b++) if (!isCorner(b)) keys.push(b);
    return keys[rng.int(0, keys.length - 1)];
  }
  // the star strand rides the blue wire: above the chips, clear of the write zones
  function wire(tau, out) {
    const u = (tau - BOARD.t0) / (BOARD.t1 - BOARD.t0);
    out.x = 2.0 * Math.sin(u * Math.PI * 3);
    out.y = 6.6 + 0.9 * Math.sin(u * Math.PI * 2 + 0.6);
    return out;
  }

  function layout(L) {
    const r = L.repo, rng = L.rng;
    const p = { x: 0, y: 0 };
    const lit = litKey(r);
    const [kx, ky] = keyXY(lit);
    const stars = [];
    for (let i = 0; i < r.stars; i++) {
      const tau = BOARD.t0 + 0.2 + (BOARD.t1 - BOARD.t0 - 0.4) * i / Math.max(1, r.stars - 1);
      wire(tau, p);
      stars.push({ ds: r2(tau), x: r2(p.x), y: r2(p.y) });
    }
    const motes = [];
    for (let i = 0; i < r.motes - 1; i++) motes.push({ ds: r2(KEYPAD.at + 0.06 + 0.05 * i), x: r2(kx), y: r2(ky) });
    motes.push({ ds: SIGNER.at, x: 0, y: 4.6 });        // the sixth sits on the signer chip
    const bugs = [];
    for (let j = 0; j < r.bugs; j++) {
      let ds = 1.5 + 10.8 * j / Math.max(1, r.bugs - 1);
      if (Math.abs(ds - KEYPAD.at) < 0.3) ds = KEYPAD.at + 0.35;
      for (const t of RINGS) if (Math.abs(ds - t) < 0.25) ds = t + 0.3;
      bugs.push({ ds: r2(ds), x: r2(rng.range(-5.5, 5.5)), y: r2(rng.range(6.6, 9.4)) });
    }
    const hazards = [
      { ds: CPU.at, shape: 'box', x: CPU.x, y: CPU.hy, hx: CPU.hx, hy: CPU.hy, hs: CPU.hs, cause: 'chip' },
      { ds: SIGNER.at, shape: 'box', x: SIGNER.x, y: SIGNER.hy, hx: SIGNER.hx, hy: SIGNER.hy, hs: SIGNER.hs, cause: 'chip' },
    ].concat(BANKS.map((b) => ({ ds: b.at, shape: 'box', x: b.x, y: BANK_ZONE.y, hx: BANK_ZONE.hx, hy: BANK_ZONE.hy, hs: BANK_ZONE.hs, cause: 'fault latch', writeZone: true })));
    let soft = 0;
    for (let b = 0; b < 16; b++) if (b !== lit) soft |= 1 << b;
    const walls = [{ ds: KEYPAD.at, thickness: 0.8, cells: { cols: KEYPAD.cols, rows: KEYPAD.rows, x0: KEYPAD.x0, x1: KEYPAD.x1, y0: KEYPAD.y0, y1: KEYPAD.y1, open: 1 << lit, soft }, membrane: 0 }];
    const rings = RINGS.map((ds, i) => ({ ds, x: RING_XY[i][0], y: RING_XY[i][1] }));
    const labels = [
      { ds: CPU.at, x: 0, y: 4.6, text: CPU.label, source: 'fact' },
      { ds: BANKS[0].at, x: BANKS[0].x, y: 7.0, text: LOCKED, source: 'fact' },
      { ds: BANKS[1].at, x: BANKS[1].x, y: 7.0, text: LOCKED, source: 'fact' },
    ];
    return { rings, stars, motes, bugs, walls, hazards, zones: [], wells: [], labels };
  }

  // ---- build: three board tiles, the chips (cloned from the board's nodes), wires, the keypad, the display ----------
  let M = null, V = null;   // scratch, made in build() (no THREE at load time)

  function chipClones(ctx) {
    const B = ctx.built;
    for (const g of B.chips) { while (g.children.length) g.remove(g.children[0]); }
    const src = B.tiles[0];
    const put = (k, name, tint) => {
      const node = src.getObjectByName(name);
      if (!node) return;
      const c = node.clone(true);
      c.position.set(0, 0.25, 0);
      c.visible = true;
      if (tint) {
        c.traverse((o) => {
          if (!o.isMesh || !o.material || Array.isArray(o.material) || o.material.name !== 'chip') return;
          o.material = o.material.clone();
          PF.colorInto('#7a2622', o.material.color);
          if (o.material.emissive) { PF.colorInto('#d9534f', o.material.emissive); o.material.emissiveIntensity = 0.35; }
        });
      }
      B.chips[k].add(c);
    };
    put(0, CPU.node, false);
    put(1, BANKS[0].node, true);
    put(2, BANKS[1].node, true);
    put(3, SIGNER.node, false);
    // the tiles are stretched along the road: their own chips, LED and display stay hidden (the chips above are
    // full-size clones; the display and LED are this file's)
    for (const t of B.tiles) for (const n of ['chip_cpu', 'chip_bank_a', 'chip_bank_b', 'chip_signer', 'glow_led']) { const o = t.getObjectByName(n); if (o) o.visible = false; }
  }

  function build(ctx) {
    if (!M) { M = new THREE.Matrix4(); V = new THREE.Vector3(); }
    const B = ctx.built;
    const v = ctx.slot.v;
    const tileLen = (BOARD.t1 - BOARD.t0) * v / BOARD.tiles;
    B.tiles = [];
    for (let k = 0; k < BOARD.tiles; k++) {
      const h = ctx.assets.get('breadboard');
      h.matrixAutoUpdate = false;
      ctx.path.matrixAt(ctx.sAt(BOARD.t0) + tileLen * (k + 0.5), 0, -0.6, h.matrix, { scale: V.set(1.12, 1, tileLen / BOARD.len) });
      ctx.root.add(h);
      B.tiles.push(h);
    }
    // the chips stand on the board at their own s, unstretched
    B.chips = [CPU, BANKS[0], BANKS[1], SIGNER].map((c) => {
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      ctx.path.matrixAt(ctx.sAt(c.at), c.x, 0, g.matrix);
      ctx.root.add(g);
      return g;
    });
    // red outlines round the locked banks' write zones (shape cue besides colour)
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(2 * BANK_ZONE.hx, 2 * BANK_ZONE.hy, 2 * BANK_ZONE.hs));
    B.outlines = BANKS.map((b) => {
      const line = new THREE.LineSegments(edges, PF.render.bend(new THREE.LineBasicMaterial({ color: PF.color('#ff3b30'), transparent: true, opacity: 0.85 })));
      line.matrixAutoUpdate = false;
      ctx.path.matrixAt(ctx.sAt(b.at), b.x, BANK_ZONE.y, line.matrix);
      ctx.root.add(line);
      return line;
    });
    // three wires along the board: red and yellow low, blue carrying the star strand
    const p = { x: 0, y: 0 };
    B.wires = WIRE_HEX.map((hex, w) => {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const tau = BOARD.t0 + (BOARD.t1 - BOARD.t0) * i / 40;
        let x, y;
        if (w === 1) { wire(tau, p); x = p.x; y = p.y - 0.7; } else { x = (w ? 3.4 : -3.2) + 0.6 * Math.sin(i * 0.9 + w); y = 0.35 + 1.1 * Math.abs(Math.sin(i * 0.55 + w)); }
        pts.push(ctx.path.toWorld(ctx.sAt(tau), x, y, new THREE.Vector3()));
      }
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, w === 1 ? 0.16 : 0.12, 6, false);
      const mesh = new THREE.Mesh(geo, PF.render.bend(new THREE.MeshStandardMaterial({ color: PF.color(hex), roughness: 0.45, metalness: 0.05 })));
      mesh.name = 'dts02:wire' + w;
      ctx.root.add(mesh);
      return mesh;
    });
    // the keypad gate, its lit key
    B.lit = litKey(ctx.repo);
    B.keypad = ctx.assets.get('keypad_gate');
    B.keypad.matrixAutoUpdate = false;
    ctx.path.matrixAt(ctx.sAt(KEYPAD.at), 0, 0, B.keypad.matrix, { facing: 'back' });
    ctx.root.add(B.keypad);
    // the board's seven-segment display (the live score) and its power LED, on the right edge by the CPU
    B.canvas = document.createElement('canvas');
    B.canvas.width = 512; B.canvas.height = 128;
    B.g2d = B.canvas.getContext('2d');
    B.tex = new THREE.CanvasTexture(B.canvas);
    B.tex.encoding = THREE.sRGBEncoding;
    B.display = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), PF.render.bend(new THREE.MeshBasicMaterial({ map: B.tex, toneMapped: false })));
    B.display.name = 'dts02:display';
    B.display.matrixAutoUpdate = false;
    ctx.path.matrixAt(ctx.sAt(CPU.at + 0.4), 9.6, 2.2, B.display.matrix);   // a plane faces the approaching player as is
    ctx.root.add(B.display);
    B.led = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), PF.render.bend(new THREE.MeshBasicMaterial({ color: PF.color(LIT), toneMapped: false })));
    B.led.matrixAutoUpdate = false;
    ctx.path.matrixAt(ctx.sAt(CPU.at + 0.4), 9.6, 3.6, B.led.matrix);
    ctx.root.add(B.led);
    // where each part starts (s), so Medium and Low draw it only once it is within PF.render.reach()
    B.reachList = [];
    B.tiles.forEach((h, k) => B.reachList.push({ o: h, s: ctx.sAt(BOARD.t0) + tileLen * k }));
    B.chips.forEach((g, k) => B.reachList.push({ o: g, s: ctx.sAt([CPU, BANKS[0], BANKS[1], SIGNER][k].at) }));
    B.outlines.forEach((o, k) => B.reachList.push({ o, s: ctx.sAt(BANKS[k].at) }));
    B.wires.forEach((o) => B.reachList.push({ o, s: ctx.sAt(BOARD.t0) }));
    B.reachList.push({ o: B.keypad, s: ctx.sAt(KEYPAD.at) }, { o: B.display, s: ctx.sAt(CPU.at + 0.4) });
    B.ledS = ctx.sAt(CPU.at + 0.4);
    B.shown = null;
    B.nodesFresh = false;
    PF.bus.on('asset:ready', (e) => { if (e && (e.id === 'breadboard' || e.id === 'keypad_gate')) B.nodesFresh = false; });
  }

  function paintDisplay(B, value, blank) {
    const key = blank ? 'blank' : value;
    if (B.shown === key) return;
    B.shown = key;
    const g = B.g2d;
    if (!g) return;
    g.fillStyle = '#1d1a18';
    g.fillRect(0, 0, 512, 128);
    const ss = PF.ui && PF.ui.sevenseg;
    if (ss && typeof ss.paint === 'function') ss.paint(g, blank ? 88888888 : value, { x: 16, y: 12, w: 480, h: 104 }, { digits: 8, lit: blank ? UNLIT : LIT, unlit: UNLIT });
    B.tex.needsUpdate = true;
  }

  function placeGlowKey(ctx) {
    const B = ctx.built;
    const glow = B.keypad.getObjectByName('glow_key');
    const col = B.lit % 4, rowBottom = Math.floor(B.lit / 4);
    const idx = (3 - rowBottom) * 4 + col;          // sockets are row-major from the top left as the gate faces you
    const sock = B.keypad.getObjectByName('socket_key_' + String(idx).padStart(2, '0'));
    if (glow && sock) glow.position.set(sock.position.x, sock.position.y, sock.position.z - 0.06);
  }

  // ---- runtime ---------------------------------------------------------------------------------------------------
  function enter(ctx) {
    const l = ctx.local;
    l.base = PF.run.state.sorry.length;
    l.blankUntil = -1;
    l.keyed = false;
    l.keyChecked = false;
    l.judged = false;
    l.signedAt = -1;
    l.zoneHits = 0;
  }

  function update(ctx) {
    const l = ctx.local;
    if (l.base === undefined) enter(ctx);
    const tau = ctx.time.tau, t = PF.time.t;
    // the fault latch: a sorry from a locked bank's write zone blanks the HUD digits and the board display
    let hits = 0;
    for (const h of ctx.placed.hazards) if (h && h.cause === 'fault latch') hits += h.hits | 0;
    if (hits > l.zoneHits) {
      l.zoneHits = hits;
      l.blankUntil = t + BLANK_SEC;
      ctx.ui.hud.blank(BLANK_SEC);
      if (typeof ctx.audio.cue === 'function') ctx.audio.cue('fault'); else ctx.audio.play('fail', { gain: -6, rate: 0.6 });
      ctx.ui.hud.readout(ID, 'fault latch: display power cut');
    }
    if (!l.keyChecked && tau >= KEYPAD.at) {
      l.keyChecked = true;
      const B = ctx.built;
      const col = Math.floor((ctx.player.x - KEYPAD.x0) / ((KEYPAD.x1 - KEYPAD.x0) / KEYPAD.cols));
      const row = Math.floor((ctx.player.y - KEYPAD.y0) / ((KEYPAD.y1 - KEYPAD.y0) / KEYPAD.rows));
      l.keyed = row * 4 + col === B.lit && col >= 0 && col < 4;
      if (typeof ctx.audio.cue === 'function') ctx.audio.cue('type'); else ctx.audio.play('tick', { gain: -12 });
      ctx.ui.hud.readout(ID, l.keyed ? 'keyed' : 'key missed');
    }
    if (!l.judged && tau >= RINGS[RINGS.length - 1] + 0.2) {
      l.judged = true;
      let n = 0;
      for (const h of ctx.placed.rings) if (h && h.threaded) n++;
      const ok = n >= 2;
      ctx.hero.result(ok, 'signed');
      if (ok) {
        l.signedAt = t;
        ctx.spawn.label({ ds: tau + 1.0, x: 0, y: 9.8, text: SIGNED_LABEL, source: 'fact' });
      } else ctx.ui.hud.readout(ID, 'signatures ' + n + '/3: not signed');
    }
    if (l.signedAt >= 0) {   // "SIGNED" with a 2 s signing bar
      const k = PF.util.clamp((t - l.signedAt) / 2, 0, 1), n = Math.round(k * 10);
      if (n !== l.barN) { l.barN = n; ctx.ui.hud.readout(ID, 'SIGNED ' + '\u25ae'.repeat(n) + '\u25af'.repeat(10 - n)); }
      if (k >= 1) l.signedAt = -2;
    }
  }

  function frame(ctx) {
    const B = ctx.built, l = ctx.local;
    if (!B.nodesFresh) { B.nodesFresh = true; chipClones(ctx); placeGlowKey(ctx); }
    const blank = !!(l && l.blankUntil > PF.time.t);
    paintDisplay(B, PF.run.state.score, blank);
    const reach = PF.render.reach ? PF.render.reach() : Infinity, ps = ctx.player.s;
    for (const it of B.reachList) it.o.visible = it.s - ps <= reach;
    B.led.visible = !blank && B.ledS - ps <= reach;
    const pulse = 0.55 + 0.45 * Math.sin(PF.time.t * 5);
    for (const o of B.outlines) o.material.opacity = 0.45 + 0.4 * pulse;
  }

  function exit(ctx) { ctx.ui.hud.readout(ID, null); }
  function reset(ctx) { enter(ctx); ctx.ui.hud.readout(ID, null); }

  function selfTest(L) {
    const out = [];
    const p = layout(L), r = L.repo;
    const motes = p.motes.filter((m) => !m.kind || m.kind === 'mote');
    if (p.stars.length !== r.stars) out.push({ code: 'dts02:stars', msg: p.stars.length + ' stars, data ' + r.stars });
    if (motes.length !== r.motes) out.push({ code: 'dts02:motes', msg: motes.length + ' motes, data ' + r.motes });
    if (p.bugs.length !== r.bugs) out.push({ code: 'dts02:bugs', msg: p.bugs.length + ' bugs, data ' + r.bugs });
    if (p.rings.length !== r.rings.count) out.push({ code: 'dts02:rings', msg: p.rings.length + ' rings, data ' + r.rings.count });
    for (const s of p.stars) {
      for (const b of BANKS) {
        const near = Math.abs((s.ds - b.at) * L.slot.v) < BANK_ZONE.hs + 1 && Math.abs(s.x - b.x) < BANK_ZONE.hx + 1 && s.y < BANK_ZONE.y + BANK_ZONE.hy + 1;
        if (near) out.push({ code: 'dts02:zone', msg: 'a star at ds ' + s.ds + ' sits in a locked bank\'s write zone' });
      }
    }
    return out;
  }

  PF.register('hero', ID, {
    repo: ID, seconds: SEC, prebuild: true,
    layout, build, enter, update, frame, exit, reset, selfTest,
  });
}());
