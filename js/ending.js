/* Proof of Flight · js/ending.js · owner HEROES-B · the tip, word gates, vault result, console print, pull-back · public API: PF.ending */
(function () {
  'use strict';
  // GAME_DESIGN 14. The module 'ending' (order 27, after the stream) drives the last 8 s of road on game time:
  //   tip      the player crosses tip.s0: phase 'ending', PF.road.tip(); each of the 8 bio word gates lights
  //            its word in the sky as it is passed; after the 8th the line gets its quotation marks and
  //            "bio, github.com/aeyakovenko" under it.
  //   land     the end of the road (tip.s1): the land sound, then the console print (ending:print and
  //            PF.ui.menus.console), word for word from GAME_DESIGN 14.
  //   pullback 8 s through PF.camera.set('finale'), dominoes standing up and labels blooming (WORLD); tap,
  //            Enter or Esc skips it. In ?test=1 and headless runs the print is instant and the pull-back is
  //            skipped, so ending:done comes 1.0 s of game time after the tip ends.
  //   done     ending:done (run.js closes the run: phase 'end', run:end), then PF.ui.menus.end(result).
  // The '__tip' segment holds the tip's (empty) placements; layout places it after the last slot.
  // PF.ending.vault() is the vault result that percolator-rattle's door (TWISTS) shows: gold for a run with
  // no holes and no axioms, else its warm white warning light.

  const MAX_LINES = 5;
  const AFTER_PRINT_TEST = 1.0;   // test and headless: run:end 1.0 s of game time after the tip ends
  const BEAT = 0.9;               // a breath between the last console line and the pull-back
  const PULLBACK = 8.0;
  const TYPE_CPS = 40;            // the console types 40 characters a second (UI); a fallback deadline only
  const LIGHT_SEC = 0.45;         // a word's light-up
  const GOLD = '#ffd24a';         // QED gold (data constants.qedGold)
  const WARM = '#fff1c1';         // the vault's warm white warning light (ASSETS vault_door)

  // ---- state ------------------------------------------------------------------------------------------------
  const st = {
    stage: 'idle',      // idle | tip | print | beat | pullback | done
    lit: 0,             // word gates passed
    litAt: new Float64Array(8).fill(-1),
    quoteAt: -1,        // the full line (after the 8th gate)
    enterAt: -1,        // game time at tip.s0
    landAt: -1,         // game time at the end of the road
    printDone: false,
    printDeadline: 0,
    beatAt: -1,
    pullAt: -1,
    perfect: false,
    printToken: 0,      // guards a console Promise from an older run
  };
  let sky = null;       // the sky words (render-only)
  const rng = PF.rng(PF.seedFor('ending', 3));   // cosmetic: tick pitch variation

  const fast = () => !!(PF.params.test || (PF.debug && PF.debug.isHeadless && PF.debug.isHeadless()));
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  let WORDS = null;   // the bio's words, once (data is frozen)
  const words = () => WORDS || (PF.data ? (WORDS = String((PF.data.profile && PF.data.profile.bio) || '').split(/\s+/).filter(Boolean)) : []);

  // A GAME_DESIGN 16 row through LOOK's named cue when it has one, else the plain sound.
  function cue(name, id, opts) {
    const a = PF.audio;
    if (!a) return;
    if (typeof a.cue === 'function') a.cue(name); else if (typeof a.play === 'function') a.play(id, opts);
  }

  // Calls into other owners' APIs: the ending must reach the end panel even if one of them throws, and the
  // error still reaches the console (console.error, so the tests see it).
  function safe(fn) {
    try { return fn(); } catch (e) { console.error('PF.ending: a call into another module threw:', e); return undefined; }
  }

  // ---- the vault result and the console print (GAME_DESIGN 14, word for word) --------------------------------
  function vault() {
    const r = PF.run.state;
    const holes = new Set(r.sorry.filter(Boolean).concat(r.admitted)).size;
    const axioms = r.axioms.length;
    const gold = r.sorry.length === 0 && r.admitted.length === 0 && axioms === 0;   // = result().perfect
    return { gold, holes, axioms, color: gold ? GOLD : WARM };
  }

  // exit 0 with no holes and no axioms (run.js: perfect = qed && no axioms)
  const isPerfect = (res) => (res.perfect !== undefined ? !!res.perfect : res.holes === 0 && res.axioms.length === 0);

  function consoleLines(res) {
    const repos = PF.data.repos;
    const last = repos[repos.length - 1];
    const out = [
      '> verify flight ' + res.from + '..' + res.to,
      '  ' + res.total + ' declarations (' + res.vacuous.length + ' vacuous: ' + res.vacuous.join(', ') + ')',
    ];
    if (isPerfect(res)) {
      out.push('  ' + last.quote, '          (' + last.name + ' README)', '  QED');
      return out;
    }
    res.holeRepos.slice(0, MAX_LINES).forEach((n) => out.push("  warning: declaration uses 'sorry'   [" + n + ']'));
    if (res.holeRepos.length > MAX_LINES) out.push('  ... and ' + (res.holeRepos.length - MAX_LINES) + ' more');
    res.axioms.slice(0, MAX_LINES).forEach((n) => out.push('  axiom: ' + n + ' (no ring threaded)'));
    if (res.axioms.length > MAX_LINES) out.push('  ... and ' + (res.axioms.length - MAX_LINES) + ' more');
    out.push('  exit 0 \u00b7 ' + plural(res.holes, 'hole') + ' \u00b7 ' + plural(res.axioms.length, 'axiom'));
    return out;
  }

  // ---- the sky words: one small canvas atlas, one plane per piece, hung in the sunrise past the road's end ----
  // Render-only. Not bent (they are sky, like the dome) and not fogged.
  function buildSky() {
    const root = PF.render && PF.render.roots && PF.render.roots.fx;
    if (!root || !PF.data || typeof document === 'undefined') return null;
    const list = words();
    const url = String(PF.data.profile.url || '').replace(/^https?:\/\//, '');
    const pieces = list.map((w) => ({ text: w, size: 1 }))
      .concat([{ text: '\u201c', size: 1 }, { text: '\u201d', size: 1 }, { text: 'bio, ' + url, size: 0.5 }]);
    const canvas = document.createElement('canvas');
    canvas.width = 2048; canvas.height = 512;
    const g = canvas.getContext('2d');
    if (!g) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    const group = new THREE.Group();
    group.name = 'ending:sky';
    group.visible = false;
    root.add(group);
    const meshes = pieces.map((p) => {
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false, opacity: 0 });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 5;
      group.add(mesh);
      return mesh;
    });
    const sk = { group, canvas, g, tex, pieces, meshes, words: list.length, H: 92, base: new THREE.Vector3(), tint: new THREE.Color() };
    paintSky(sk);
    layoutSky(sk);
    try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { paintSky(sk); layoutSky(sk); }).catch(() => {}); } catch (e) { /* no font API */ }
    return sk;
  }

  // Draws every piece into the atlas (paper fill, gold glow, a thin warm keyline that reads on a bright dawn).
  function paintSky(sk) {
    const g = sk.g, W = sk.canvas.width, Hc = sk.canvas.height;
    const FONT = 84, PAD = 22, ROW = Math.ceil(FONT * 1.3) + 2 * PAD + 8, GAP = 8;
    g.clearRect(0, 0, W, Hc);
    let x = 0, y = 0;
    for (const p of sk.pieces) {
      const px = Math.round(FONT * p.size);
      g.font = (p.size < 1 ? '700 ' : '700 ') + px + 'px "Space Grotesk", "Atkinson Hyperlegible", system-ui, sans-serif';
      const w = Math.ceil(g.measureText(p.text).width) + 2 * PAD;
      const h = Math.ceil(px * 1.3) + 2 * PAD;
      if (x + w > W) { x = 0; y += ROW; }
      if (y + h > Hc) console.warn('PF.ending: the sky atlas is full');
      p.u0 = x / W; p.u1 = (x + w) / W; p.v0 = 1 - (y + h) / Hc; p.v1 = 1 - y / Hc;
      p.aspect = w / h;
      p.hRel = h / (Math.ceil(FONT * 1.3) + 2 * PAD);
      p.adv = (g.measureText(p.text).width + g.measureText(' ').width * 0.9) / h;   // advance per unit height
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      const cx = x + w / 2, cy = y + h / 2 + px * 0.04;
      g.lineJoin = 'round';
      g.shadowColor = 'rgba(255, 210, 74, 0.95)';
      g.shadowBlur = 18;
      g.lineWidth = Math.max(4, px * 0.1);
      g.strokeStyle = 'rgba(92, 54, 26, 0.92)';      // a warm dark keyline: the line reads on the bright dawn
      g.strokeText(p.text, cx, cy);
      g.shadowBlur = 0;
      g.fillStyle = '#fffaf0';
      g.fillText(p.text, cx, cy);
      x += w + GAP;
    }
    sk.tex.needsUpdate = true;
  }

  // Places the pieces: "Do not trust me," over "formally verify all code", the quotation marks around the
  // line and the attribution under it. Two lines, word gaps from the atlas widths.
  function layoutSky(sk) {
    const H = sk.H, n = sk.words;
    const geoFor = (mesh, p) => {
      const uv = mesh.geometry.attributes.uv;
      uv.setXY(0, p.u0, p.v1); uv.setXY(1, p.u1, p.v1); uv.setXY(2, p.u0, p.v0); uv.setXY(3, p.u1, p.v0);
      uv.needsUpdate = true;
      mesh.userData.w = H * p.hRel * p.aspect;
      mesh.userData.h = H * p.hRel;
      mesh.userData.adv = H * p.hRel * p.adv;
    };
    sk.pieces.forEach((p, i) => geoFor(sk.meshes[i], p));
    const split = Math.min(n, Math.max(1, Math.ceil(n / 2)));   // 4 + 4 words
    const lineW = (a, b) => { let w = 0; for (let i = a; i < b; i++) w += sk.meshes[i].userData.adv; return w; };
    const placeLine = (a, b, yy) => {
      let x = -lineW(a, b) / 2;
      for (let i = a; i < b; i++) {
        const m = sk.meshes[i], w = m.userData.adv;
        m.userData.x = x + w / 2; m.userData.y = yy;
        x += w;
      }
      return x;
    };
    const top = H * 0.62, bottom = -H * 0.62;
    placeLine(0, split, top);
    const endX = placeLine(split, n, bottom);
    const open = sk.meshes[n], close = sk.meshes[n + 1], attr = sk.meshes[n + 2];
    if (n) {
      const first = sk.meshes[0];
      open.userData.x = first.userData.x - first.userData.adv / 2 - open.userData.adv * 0.25; open.userData.y = top;
      close.userData.x = endX + close.userData.adv * 0.05; close.userData.y = bottom;
    }
    attr.userData.x = 0; attr.userData.y = bottom - H * 0.86;
    for (const m of sk.meshes) { m.position.set(m.userData.x || 0, m.userData.y || 0, 0); m.scale.set(m.userData.w || 1, m.userData.h || 1, 1); }
    // Hang the line in the sky 700 m past the end of the road, about 165 m up, facing back down the road.
    if (PF.path && PF.layout && PF.layout.tip) {
      const L = PF.layout.tip;
      const f = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() };
      PF.path.frameAt(Math.max(0, L.s1 - 1), f);
      const flat = new THREE.Vector3(f.t.x, 0, f.t.z);
      if (flat.lengthSq() < 1e-6) flat.set(0, 0, -1);
      flat.normalize();
      sk.base.copy(f.p).addScaledVector(flat, 700);
      sk.base.y += 165;
      sk.group.position.copy(sk.base);
      const viewer = new THREE.Vector3();
      PF.path.toWorld(L.s0, 0, 6, viewer);
      viewer.y = sk.base.y - 60;
      sk.group.lookAt(viewer);
      sk.group.updateMatrixWorld(true);
    }
  }

  // Word k lights over LIGHT_SEC: a gold flare settling to paper white (warm white on a run with holes).
  function frameSky() {
    const sk = sky;
    if (!sk) return;
    const on = st.stage !== 'idle' && (PF.phase === 'ending' || PF.phase === 'end' || PF.phase === 'pause');
    sk.group.visible = on;
    if (!on) return;
    const t = PF.time.t;
    const n = sk.words;
    const cam = PF.render.camera;
    const aspect = cam ? cam.aspect : 1.6;
    const fit = PF.util.clamp(aspect / 1.35, 0.66, 1);   // narrow screens: the line shrinks to stay in view
    sk.group.scale.setScalar(fit);
    const still = !!PF.settings.reduceMotion;
    if (sk.tintPerfect !== st.perfect) { sk.tintPerfect = st.perfect; PF.colorInto(st.perfect ? GOLD : WARM, sk.tint); }
    for (let i = 0; i < sk.meshes.length; i++) {
      const m = sk.meshes[i];
      const at = i < n ? st.litAt[i] : st.quoteAt >= 0 ? st.quoteAt + (i === n + 2 ? 0.35 : 0) : -1;
      const k = at < 0 ? -1 : PF.util.clamp((t - at) / LIGHT_SEC, 0, 1);
      m.visible = k >= 0;
      if (k < 0) continue;
      const e = 1 - Math.pow(1 - k, 3);
      m.material.opacity = e;
      const pop = still ? 1 : 1 + 0.35 * (1 - e);   // reduce motion: the words fade in without the pop
      m.scale.set((m.userData.w || 1) * pop, (m.userData.h || 1) * pop, 1);
      m.material.color.setRGB(1, 1, 1).lerp(sk.tint, 0.55 * (1 - e) + (st.perfect ? 0.18 : 0.08));
    }
  }

  // ---- the run of the ending ------------------------------------------------------------------------------------
  function clear() {
    st.stage = 'idle';
    st.lit = 0;
    st.litAt.fill(-1);
    st.quoteAt = st.enterAt = st.landAt = st.beatAt = st.pullAt = -1;
    st.printDone = false;
    st.printDeadline = 0;
    st.perfect = false;
    st.printToken++;
  }

  function enterTip() {
    st.stage = 'tip';
    st.enterAt = PF.time.t;
    st.perfect = vault().gold;
    if (PF.phase !== 'ending') PF.boot.setPhase('ending');
    safe(() => PF.road.tip());
    // resumed inside the tip (a hot restore): the gates already well behind light silently
    const gates = PF.layout.tip.wordGates || [];
    const n = Math.min(gates.length, words().length), s = PF.player.s;
    while (st.lit < n && s - gates[st.lit] > 1.0) lightWord(st.lit, true);
  }

  function lightWord(k, silent) {
    st.litAt[k] = PF.time.t;
    st.lit = k + 1;
    const G = PF.landmarks && PF.landmarks.gates;   // WORLD's word gate arch lights with its word
    if (G && typeof G.lightWord === 'function') safe(() => G.lightWord(k));
    if (!silent) safe(() => cue('type', 'tick', { gain: -12, rate: 0.97 + 0.06 * rng.next() }));
    if (st.lit === Math.min(8, words().length) && st.quoteAt < 0) {
      st.quoteAt = PF.time.t;
      if (!silent) safe(() => PF.ui.live('\u201c' + PF.data.profile.bio + '\u201d, bio'));
    }
  }

  function land() {
    st.stage = 'print';
    st.landAt = PF.time.t;
    safe(() => cue('land', 'land', { gain: -2 }));
    const res = PF.run.result();
    const lines = consoleLines(res);
    const perfect = isPerfect(res);
    st.perfect = perfect;
    PF.bus.emit('ending:print', { lines, perfect });
    const chars = lines.reduce((a, l) => a + l.length + 1, 0);
    st.printDeadline = PF.time.t + chars / TYPE_CPS + 4;
    const token = st.printToken;
    let p = null;
    p = safe(() => PF.ui.menus.console(lines, { perfect }));
    if (fast()) st.printDone = true;
    else if (p && typeof p.then === 'function') p.then(() => { if (token === st.printToken) st.printDone = true; }, () => { if (token === st.printToken) st.printDone = true; });
    else st.printDone = true;
  }

  function startPullback() {
    st.stage = 'pullback';
    st.pullAt = PF.time.t;
    safe(() => PF.camera.set('finale', { from: 'tip' }));
    const lm = PF.landmarks;
    if (lm) {
      safe(() => lm.dominoes && lm.dominoes.standUp && lm.dominoes.standUp());
      safe(() => lm.labelsBloom && lm.labelsBloom());
    }
  }

  function done() {
    if (st.stage === 'done') return;
    st.stage = 'done';
    PF.bus.emit('ending:done', {});          // run.js: bests, codex, phase 'end', run:end
    safe(() => PF.ui.menus.end(PF.run.result()));
  }

  function step() {
    const run = PF.run.state;
    if (!run.active || st.stage === 'done') return;
    const L = PF.layout;
    if (!L || !L.slots || !L.slots.length) return;
    const s = PF.player.s, t = PF.time.t;
    if (st.stage === 'idle') {
      if (PF.phase === 'play' && s >= L.tip.s0) enterTip(); else return;
    }
    if (PF.phase !== 'ending') return;
    const gates = L.tip.wordGates || [];
    const n = Math.min(gates.length, words().length);
    while (st.lit < n && s >= gates[st.lit]) lightWord(st.lit, false);
    if (st.stage === 'tip') {
      const tipSec = (L.tip.s1 - L.tip.s0) / ((PF.data.run && PF.data.run.tipV) || 52);
      if (s >= L.tip.s1 - 0.25 || t >= st.enterAt + tipSec + 2.0) {
        while (st.lit < n) lightWord(st.lit, true);
        land();
      }
      return;
    }
    if (st.stage === 'print') {
      if (fast()) { if (t >= st.landAt + AFTER_PRINT_TEST - 1e-9) done(); return; }
      if (st.printDone || t >= st.printDeadline) { st.stage = 'beat'; st.beatAt = t; }
      return;
    }
    if (st.stage === 'beat') { if (t >= st.beatAt + BEAT) startPullback(); return; }
    if (st.stage === 'pullback' && t >= st.pullAt + PULLBACK) done();
  }

  // A rollback or a hot restore starts the ending afresh; inside the tip, enterTip() relights the passed gates.
  function resync() { clear(); }

  function onAction(p) {   // tap, Enter or Esc skips the pull-back (the console skip is UI's)
    if (st.stage !== 'pullback' || !p) return;
    if (p.action === 'confirm' || p.action === 'back') done();
  }

  // ---- registration -------------------------------------------------------------------------------------------
  PF.ending = {
    vault,                                        // {gold, holes, axioms, color}: percolator-rattle's door reads the run
    lines: (res) => consoleLines(res || PF.run.result()),   // the console print for a result
    get stage() { return st.stage; },
    get lit() { return st.lit; },
  };

  // The tip as a segment: 8 s after the last slot, at 52 m/s; its word gates are not obstacles ("missing one
  // does nothing"), so it places nothing. The module above drives it.
  PF.register('hero', '__tip', {
    seconds: 8, prebuild: true,
    layout() { return { rings: [], stars: [], motes: [], bugs: [], walls: [], hazards: [], zones: [], wells: [], labels: [] }; },
    build() {}, enter() {}, update() {}, frame() {}, exit() {}, reset() {},
  });

  PF.register('module', 'ending', {
    order: 27,
    init() {
      sky = buildSky();
      PF.bus.on('input:action', onAction);
      PF.bus.on('phase:change', (p) => { if (p.to === 'title') clear(); });
    },
    runStart() { clear(); },
    step,
    frame() { frameSky(); },
    reset() { resync(); },
    dispose() {},
  });
}());
