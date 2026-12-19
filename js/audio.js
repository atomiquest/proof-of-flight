/* Proof of Flight · js/audio.js · owner LOOK · WebAudio graph, unlock, sound map, loops, ducking · public API: PF.audio */
(function () {
  'use strict';

  // GAME_DESIGN 16. The AudioContext is created only inside a click or touchend (PF.input calls unlock() there,
  // and input:gesture is a second chance), never at load, on keydown, on pointerdown or from a timer. The small
  // files are fetched at boot and decoded right after the unlock; the ambience is fetched after the first tap.
  // Every outside call is wrapped: a sound that fails to load or decode is skipped with a console.warn, and if
  // audio stays locked the game plays silently and tries again on the next click.

  const SOUNDS = ['gate', 'gate-b', 'gate-c', 'gate-d', 'ui', 'miss', 'pickup', 'tileland', 'shoot', 'impact',
    'swap', 'hop', 'tick', 'repeater', 'bugpop', 'bugbreak', 'hurt', 'fail', 'era', 'jump', 'land', 'skid', 'attack', 'rotate'];
  const LATE = ['ambience'];                     // fetched only after the first tap (884 KB)
  const LOOPS = {                                // loop points from sounds/manifest.json (GAME_DESIGN 16)
    ambience: [0.020408, 62.999728],
  };
  const MAX_VOICES = 4;
  const GATES = ['gate', 'gate-b', 'gate-c', 'gate-d'];
  const SEMI = Math.pow(2, 1 / 12);

  let ctx = null;
  let G = null;                                  // the graph: master, buses, ducks, filters
  const raw = new Map();                         // id -> ArrayBuffer (fetched, not decoded)
  const buffers = new Map();                     // id -> AudioBuffer
  const decoding = new Set();
  const voices = new Map();                      // id -> [{src, end}]
  const lastAt = new Map();                      // rate-limit key -> ctx time
  const loops = new Map();                       // id -> handle (wind, ambience)
  const ducks = { music: new Map(), engine: new Map(), sfx: new Map(), all: new Map() };
  let duckSeq = 0;
  let muted = false;
  let vol = 0.8;
  let lowOverride = null;                        // {hz}: setLowpass() until released
  let bandOn = false;
  let gateRR = 0;
  let starRun = 0, starLast = -10;
  let motorMix = 0, motorTarget = 0, windBoost = 0, windHz = 700;
  let lateFetched = false;
  let rng = null;
  let warned = new Set();

  const now = () => (ctx ? ctx.currentTime : 0);
  const dbToGain = (db) => Math.pow(10, (Number(db) || 0) / 20);
  const vary = (r) => 1 + (rng ? rng.range(-r, r) : 0);

  function warnOnce(key, msg, e) {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn('PF.audio: ' + msg, e || '');
  }

  // ---- loading ------------------------------------------------------------------------------------------------
  // Sounds ask for low fetch priority (ignored where unsupported): on a slow connection the 26 boot sounds and the
  // 884 KB ambience otherwise queue ahead of data/models.json and the core models, which the title and run need first.
  const FETCH_LOW = { priority: 'low' };
  function fetchOne(id) {
    if (raw.has(id) || buffers.has(id)) return;
    raw.set(id, null);
    try {
      fetch('sounds/' + id + '.mp3', FETCH_LOW)
        .then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.arrayBuffer(); })
        .then((ab) => { raw.set(id, ab); if (ctx) decodeOne(id); })
        .catch((e) => { raw.delete(id); warnOnce('fetch:' + id, 'could not load sounds/' + id + '.mp3', e); });
    } catch (e) { raw.delete(id); warnOnce('fetch:' + id, 'could not load sounds/' + id + '.mp3', e); }
  }

  function decodeOne(id) {
    const ab = raw.get(id);
    if (!ctx || !ab || decoding.has(id) || buffers.has(id)) return;
    decoding.add(id);
    raw.set(id, null);
    const ok = (buf) => { decoding.delete(id); buffers.set(id, buf); raw.delete(id); onDecoded(id); };
    const bad = (e) => { decoding.delete(id); raw.delete(id); warnOnce('decode:' + id, 'could not decode sounds/' + id + '.mp3', e); };
    try {
      const p = ctx.decodeAudioData(ab, ok, bad);     // the callback form, for old Safari
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { bad(e); }
  }

  function onDecoded(id) {
    const h = loops.get(id);
    if (h && h.pending) h.begin();
  }

  // ---- the graph (GAME_DESIGN 16): master, buses for music, engine and sfx -----------------------------------
  function gainNode(v) { const g = ctx.createGain(); g.gain.value = v; return g; }
  function buildGraph() {
    const g = {};
    g.master = gainNode(muted ? 0 : volumeGain());
    g.master.connect(ctx.destination);
    g.all = gainNode(1);                               // the 'all' duck sits in front of the master
    g.all.connect(g.master);
    g.music = gainNode(1);
    g.musicLP = ctx.createBiquadFilter();
    g.musicLP.type = 'lowpass';
    g.musicLP.frequency.value = lowpassTarget();
    g.musicLP.Q.value = 0.5;
    g.music.connect(g.musicLP);
    g.musicLP.connect(g.all);
    g.engine = gainNode(1);
    g.engine.connect(g.all);
    // the flight bed is wind, not a motor: one noise loop through a band-pass (the rush, which rises with speed
    // and boost) and a low-pass (the soft body of the air), both into the engine bus
    g.windBP = ctx.createBiquadFilter();
    g.windBP.type = 'bandpass';
    g.windBP.frequency.value = 700;
    g.windBP.Q.value = 0.6;
    g.windBP.connect(g.engine);
    g.windLP = ctx.createBiquadFilter();
    g.windLP.type = 'lowpass';
    g.windLP.frequency.value = 380;
    g.windLP.Q.value = 0.3;
    g.windBody = gainNode(0.8);
    g.windLP.connect(g.windBody);
    g.windBody.connect(g.engine);
    g.sfx = gainNode(1);
    g.sfxDry = gainNode(1);
    g.sfxWet = gainNode(0);
    g.sfxBP = ctx.createBiquadFilter();
    g.sfxBP.type = 'bandpass';
    g.sfxBP.frequency.value = 1800;
    g.sfxBP.Q.value = 0.7;
    g.sfx.connect(g.sfxDry);
    g.sfx.connect(g.sfxBP);
    g.sfxBP.connect(g.sfxWet);
    g.sfxDry.connect(g.all);
    g.sfxWet.connect(g.all);
    g.hp = ctx.createBiquadFilter();                   // compile_farm's repeater: through a 25 Hz high-pass
    g.hp.type = 'highpass';
    g.hp.frequency.value = 25;
    g.hp.connect(g.sfx);
    return g;
  }

  function volumeGain() { return Math.pow(PF.util.clamp(vol, 0, 1), 1.6); }

  function busNode(bus) {
    if (!G) return null;
    if (bus === 'music') return G.music;
    if (bus === 'engine') return G.engine;
    return G.sfx;
  }

  // ---- unlock -------------------------------------------------------------------------------------------------
  function unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) { warnOnce('noac', 'WebAudio is not available; the game plays silently'); return false; }
        ctx = new AC({ latencyHint: 'interactive' });
        G = buildGraph();
        // prime with a 1-sample silent buffer inside the gesture
        try {
          const b = ctx.createBuffer(1, 1, 22050);
          const s = ctx.createBufferSource();
          s.buffer = b;
          s.connect(ctx.destination);
          s.start(0);
        } catch (e) { /* priming is best effort */ }
        for (const id of SOUNDS) { if (raw.get(id)) decodeOne(id); else fetchOne(id); }
        if (!lateFetched) { lateFetched = true; for (const id of LATE) fetchOne(id); }
        if (PF.settings.ambience !== false) startAmbience();
        if (PF.boot.isSimPhase(PF.phase)) startEngine();
      }
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        const p = ctx.resume();
        if (p && typeof p.then === 'function') p.then(markRunning).catch((e) => warnOnce('resume', 'the audio context stayed locked', e));
      }
      markRunning();
    } catch (e) {
      warnOnce('unlock', 'could not start audio', e);
      return false;
    }
    return api.unlocked;
  }

  function markRunning() {
    if (!ctx || api.unlocked || ctx.state !== 'running') return;
    api.unlocked = true;
    PF.bus.emit('audio:unlocked', {});
  }

  // ---- one-shots ----------------------------------------------------------------------------------------------
  // play(id, {gain (dB), rate, detune (cents), when (s from now), slice: [t0, dur], fade (s), bus, highpass, key, max})
  function play(id, opts) {
    if (!ctx || !G) return null;
    const buf = buffers.get(id);
    if (!buf) return null;
    const o = opts || {};
    const t = now() + Math.max(0, Number(o.when) || 0);
    if (o.max > 0) {                                   // a rate limit, max n per second
      const key = o.key || id;
      const last = lastAt.has(key) ? lastAt.get(key) : -10;
      if (t - last < 1 / o.max) return null;
      lastAt.set(key, t);
    }
    let list = voices.get(id);
    if (!list) { list = []; voices.set(id, list); }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].end <= now()) list.splice(i, 1);
    if (list.length >= MAX_VOICES) {                   // steal the oldest voice
      const old = list.shift();
      try { old.g.gain.setTargetAtTime(0, now(), 0.01); old.src.stop(now() + 0.05); } catch (e) { /* already stopped */ }
    }
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const rate = PF.util.clamp(Number(o.rate) || 1, 0.25, 4);
      src.playbackRate.value = rate;
      if (o.detune && src.detune) src.detune.value = Number(o.detune) || 0;
      const g = gainNode(dbToGain(o.gain));
      src.connect(g);
      g.connect(o.highpass ? G.hp : busNode(o.bus || 'sfx'));
      let off = 0, dur = buf.duration;
      if (o.slice) { off = Math.max(0, Number(o.slice[0]) || 0); dur = Math.max(0.01, Math.min(buf.duration - off, Number(o.slice[1]) || dur)); }
      const fade = Number(o.fade) || (o.slice ? 0.02 : 0);
      if (fade > 0) {
        const endT = t + dur / rate;
        g.gain.setValueAtTime(dbToGain(o.gain), Math.max(t, endT - fade));
        g.gain.linearRampToValueAtTime(0.0001, endT);
      }
      if (o.rateTo) {                                  // a pitch ramp over the sound (rollback)
        src.playbackRate.setValueAtTime(rate, t);
        src.playbackRate.linearRampToValueAtTime(o.rateTo, t + (Number(o.rampSec) || dur));
      }
      src.start(t, off, dur);
      const v = { src, g, end: t + dur / Math.max(0.25, Math.min(rate, o.rateTo || rate)) + 0.05 };
      list.push(v);
      src.onended = () => { try { g.disconnect(); } catch (e) { /* gone */ } };
      return src;
    } catch (e) {
      warnOnce('play:' + id, 'could not play ' + id, e);
      return null;
    }
  }

  // ---- loops --------------------------------------------------------------------------------------------------
  // loop(id, {gain (dB), rate, loopStart, loopEnd, bus, fadeIn}) -> handle {set({gain, rate}), stop(fade), playing}
  function loop(id, opts) {
    const o = Object.assign({ gain: 0, rate: 1, bus: 'sfx', fadeIn: 0.25 }, opts || {});
    const lp = LOOPS[id];
    const h = {
      id, playing: false, pending: true, stopped: false, src: null, g: null, gainDb: o.gain, rate: o.rate,
      begin() {
        if (h.stopped || !ctx || !G) return;
        const buf = buffers.get(id);
        if (!buf) { h.pending = true; return; }
        try {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          src.loopStart = o.loopStart !== undefined ? o.loopStart : lp ? lp[0] : 0;
          src.loopEnd = o.loopEnd !== undefined ? o.loopEnd : lp ? lp[1] : buf.duration;
          src.playbackRate.value = h.rate;
          const g = gainNode(0.0001);
          src.connect(g);
          (o.through || [busNode(o.bus)]).forEach((n) => g.connect(n));
          const t = now();
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(dbToGain(h.gainDb), t + Math.max(0.02, o.fadeIn));
          src.start(t, src.loopStart);
          h.src = src; h.g = g; h.pending = false; h.playing = true;
        } catch (e) { warnOnce('loop:' + id, 'could not start the ' + id + ' loop', e); }
      },
      set(p) {
        if (!p) return h;
        if (p.gain !== undefined) h.setGain(p.gain, p.tau);
        if (p.rate !== undefined) h.setRate(p.rate, p.tau);
        return h;
      },
      setGain(db, tau) {
        const v = Number(db) || 0;
        if (Math.abs(v - h.gainDb) <= 0.05) return;
        h.gainDb = v;
        if (h.g) h.g.gain.setTargetAtTime(dbToGain(v), now(), tau || 0.08);
      },
      setRate(rate, tau) {
        const r = PF.util.clamp(Number(rate) || 1, 0.25, 4);
        if (Math.abs(r - h.rate) <= 0.002) return;
        h.rate = r;
        if (h.src) h.src.playbackRate.setTargetAtTime(r, now(), tau || 0.08);
      },
      stop(fade) {
        if (h.stopped) return;
        h.stopped = true; h.pending = false;
        if (loops.get(id) === h) loops.delete(id);
        if (!h.src) return;
        try {
          const t = now(), f = Math.max(0.02, Number(fade) || 0.2);
          h.g.gain.cancelScheduledValues(t);
          h.g.gain.setValueAtTime(Math.max(0.0001, h.g.gain.value), t);
          h.g.gain.linearRampToValueAtTime(0.0001, t + f);
          h.src.stop(t + f + 0.02);
        } catch (e) { /* already stopped */ }
        h.playing = false;
      },
    };
    const prev = loops.get(id);
    if (prev) prev.stop(0.1);
    loops.set(id, h);
    h.begin();
    return h;
  }

  // Wind noise, made here: 6 s of soft pink noise (a fixed-seed LCG, so no Math.random) whose ends are cross-faded
  // so the loop has no seam. No sound file fitted (the free kits have no wind), so this one is synthesised.
  function makeWind() {
    if (buffers.has('wind')) return;
    const sr = ctx.sampleRate, n = Math.floor(sr * 6), fade = Math.floor(sr * 0.5);
    const buf = ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    let seed = 0x9e3779b9 >>> 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    const tmp = new Float32Array(n + fade);
    for (let i = 0; i < n + fade; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const w = seed / 2147483648 - 1;               // white in [-1, 1)
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      tmp[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;   // Paul Kellet's pink filter
      b6 = w * 0.115926;
    }
    for (let i = 0; i < n; i++) d[i] = tmp[i];
    for (let i = 0; i < fade; i++) {                 // equal-power cross-fade of the tail into the head
      const k = i / fade;
      d[i] = tmp[i] * Math.sin(k * Math.PI / 2) + tmp[n + i] * Math.cos(k * Math.PI / 2);
    }
    buffers.set('wind', buf);
  }
  function startEngine() {
    if (!ctx || !G) return;
    try { makeWind(); } catch (e) { warnOnce('wind', 'could not make the wind', e); return; }
    const w = loops.get('wind');
    if (!w || w.stopped) loop('wind', { gain: -16, rate: 1, bus: 'engine', through: [G.windBP, G.windLP], fadeIn: 1.2 });
  }
  function stopEngine(fade) {
    const h = loops.get('wind'); if (h) h.stop(fade || 0.4);
  }
  function startAmbience() {
    const a = loops.get('ambience');
    if (!a || a.stopped) loop('ambience', { gain: -10, rate: 1, bus: 'music', fadeIn: 2.5 });
  }

  // ---- ducking (dB per bus; timed or held by key) ----------------------------------------------------------------
  // duck(bus, dB, sec): sec > 0 is timed; sec 0, Infinity or omitted holds until duck(bus, 0)
  function duck(bus, dB, sec) {
    const map = ducks[bus];
    if (!map) return;
    const db = Math.min(0, Number(dB) || 0);
    if (db === 0) { for (const [k, d] of map) if (d.until === Infinity && !d.named) map.delete(k); return; }
    const s = Number(sec);
    map.set('d' + (++duckSeq), { db, until: s > 0 && Number.isFinite(s) ? now() + s : Infinity, named: false });
  }
  function hold(bus, name, dB) { const m = ducks[bus]; if (m) m.set(name, { db: Math.min(0, dB), until: Infinity, named: true }); }
  function release(bus, name) { const m = ducks[bus]; if (m) m.delete(name); }

  function applyDucks() {
    const t = now();
    for (const bus of Object.keys(ducks)) {
      let db = 0;
      for (const [k, d] of ducks[bus]) { if (d.until <= t) { ducks[bus].delete(k); continue; } db = Math.min(db, d.db); }
      const node = bus === 'all' ? G.all : busNode(bus);
      let target = dbToGain(db);
      if (bus === 'engine' && (PF.phase === 'pause' || PF.phase === 'failed')) target = 0;   // off when paused
      if (node && Math.abs(node.gain.value - target) > 0.002) node.gain.setTargetAtTime(target, t, db < -0.1 && node.gain.value > target ? 0.02 : 0.12);
    }
  }

  // ---- filters ---------------------------------------------------------------------------------------------------
  function lowpassTarget() {
    if (lowOverride) return lowOverride.hz;
    const lp = PF.sky && PF.sky.lowpass ? PF.sky.lowpass : 2400;   // the sky's era blend (4 s glides, the dawn opening)
    return PF.util.clamp(lp, 200, 18000);
  }
  function setLowpass(hz, sec) {
    if (hz === null || hz === undefined) { lowOverride = null; return; }
    const v = Number(hz);
    if (!(v > 0)) { lowOverride = null; return; }
    // handing back the era's own value releases the override (so the tip can still open to 8,000 Hz)
    const base = PF.sky && PF.sky.lowpass ? PF.sky.lowpass : 0;
    if (base && Math.abs(v - base) / base < 0.05) { lowOverride = null; return; }
    lowOverride = { hz: PF.util.clamp(v, 100, 18000), sec: Number(sec) || 0.3 };
    if (G) G.musicLP.frequency.setTargetAtTime(lowOverride.hz, now(), Math.max(0.02, lowOverride.sec / 3));
  }
  function setBandpass(on) {
    bandOn = !!on;
    if (!G) return;
    const t = now();
    G.sfxDry.gain.setTargetAtTime(bandOn ? 0 : 1, t, 0.05);
    G.sfxWet.gain.setTargetAtTime(bandOn ? 1.6 : 0, t, 0.05);
  }

  function setMute(on) {
    muted = !!on;
    if (!G) return;
    const g = G.master.gain, t = now();
    try { g.cancelScheduledValues(t); } catch (e) { /* nothing scheduled */ }
    if (muted) { g.value = 0; g.setValueAtTime(0, t); } else { g.setValueAtTime(0, t); g.linearRampToValueAtTime(volumeGain(), t + 0.08); }
  }
  function setVolume(v) {
    const x = Number(v);
    vol = PF.util.clamp(x > 1 ? x / 100 : x, 0, 1);
    if (G && !muted) G.master.gain.setTargetAtTime(volumeGain(), now(), 0.05);
  }

  // ---- the event map (GAME_DESIGN 16) ------------------------------------------------------------------------------
  function tier() { return (PF.run && PF.run.state && PF.run.state.tier) || 0; }

  function triad(gainDb) {
    [1.0, 1.26, 1.5].forEach((r, i) => play('era', { gain: gainDb, rate: r, when: i * 0.09 }));
  }

  const CUES = {   // named cues for set pieces (PF.audio.cue(name, opts))
    triad: () => triad(-3),
    sling: () => play('jump', { gain: -4 }),
    land: () => play('land', { gain: -2 }),
    lane: () => play('skid', { gain: -8, rate: vary(0.05), slice: [0.05, 0.4], fade: 0.08 }),
    prune: () => play('miss', { gain: -7, rate: 0.7 }),
    tile: () => play('tileland', { gain: -18, rate: vary(0.06), max: 15, key: 'tile' }),
    toaster: () => play('impact', { gain: -12, rate: 1.3, slice: [0, 0.15] }),
    toast: () => play('hop', { gain: -10, rate: 1.5 }),
    burst: () => play('bugbreak', { gain: -5, rate: vary(0.08) }),
    type: () => play('tick', { gain: -12, rate: vary(0.03), max: 15, key: 'type' }),
    fault: () => play('fail', { gain: -6, rate: 0.6 }),
    compile: () => play('repeater', { gain: -12, rate: vary(0.03), max: 10, key: 'repeater', highpass: true }),
    forkShower: () => {
      for (let i = 0; i < 3; i++) play('bugbreak', { gain: -6, when: i * 0.12, rate: vary(0.08) });
      for (let i = 0; i < 8; i++) play('pickup', { gain: -12, when: 0.05 + i * 0.07, rate: 1 + i / 7 });
    },
  };
  // reweave(k, n): the loom-1 re-weave, one swap per tile row, rising 1.0 to 1.5 across the wave
  function reweave(k, n) { play('swap', { gain: -18, rate: 1 + 0.5 * PF.util.clamp(k / Math.max(1, n - 1), 0, 1), max: 20, key: 'reweave' }); }

  function wire() {
    const on = (name, fn) => PF.bus.on(name, fn);
    on('ring:thread', (p) => {
      if (p.first) {
        const id = GATES[gateRR++ % GATES.length];
        play(id, { gain: -3, rate: Math.pow(SEMI, tier()) * vary(0.02), max: 6, key: 'commit' });
        if (p.kind === 'language') play('ui', { gain: -5, rate: vary(0.03), when: 0.04 });
      } else play('gate', { gain: -9, rate: 1.5, max: 6, key: 'extra' });
    });
    on('ring:miss', () => play('miss', { gain: -6 }));
    on('star:catch', () => {
      const t = now();
      starRun = t - starLast > 0.6 ? 0 : Math.min(12, starRun + 1);
      starLast = t;
      play('pickup', { gain: -8, rate: Math.pow(SEMI, starRun + tier()), max: 12, key: 'star' });
    });
    on('mote:catch', () => play('tileland', { gain: -16, rate: 1.6 * vary(0.05), max: 8, key: 'mote' }));
    on('bug:pop', (p) => play('bugpop', { gain: -7, rate: rng ? rng.range(0.9, 1.15) : 1, max: 6, key: 'pop' }));
    on('bug:hit', (p) => { if (p && p.hp > 0) play('bugbreak', { gain: -5, rate: vary(0.08), max: 8, key: 'hit' }); });
    on('player:sorry', (p) => {
      play('hurt', { gain: -1, rate: vary(0.05) });
      const c = String((p && p.cause) || '');
      if (/wall|planet|hazard|door|slab|membrane|curtain/.test(c)) play('impact', { gain: -8, slice: [0, 0.4], fade: 0.1 });
      duck('all', -4, 0.3);
      if (!PF.params.test && !PF.settings.reduceMotion && matchMediaCoarse()) {
        try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) { /* refused */ }
      }
    });
    on('run:failed', () => { play('fail', { gain: -1 }); hold('music', 'failed', -12); });
    on('run:rollback', () => { release('music', 'failed'); play('swap', { gain: -4, rate: 1.0, rateTo: 0.5, rampSec: 0.8 }); });
    on('run:admit', () => { release('music', 'failed'); play('ui', { gain: -5, rate: 0.8 }); });
    on('streak:tier', (p) => play('era', { gain: -10, rate: 1 + 0.12 * ((p && p.tier) || 0) }));
    on('year:pass', () => play('era', { gain: -8, rate: 0.75 }));
    on('gate:era', () => { play('era', { gain: -2, rate: 1.0 }); play('impact', { gain: -10, rate: 0.6 }); lowOverride = null; });
    on('hero:start', (p) => {
      play('impact', { gain: -7, rate: 0.7 });
      hold('music', 'hero', -6);   // bunker_coin's band-pass and 600 Hz pass are driven by the hero itself
    });
    on('hero:end', (p) => {
      release('music', 'hero');
      if (bandOn) setBandpass(false);
      lowOverride = null;
    });
    on('hero:result', (p) => { if (p && p.success) triad(-3); });
    on('exploit:latch', () => play('attack', { gain: -8, rate: vary(0.05) }));
    on('seal:sweep', (p) => {
      play('era', { gain: -4, rate: 1.5 });
      const n = Math.min(12, (p && p.popped) || 0);
      for (let i = 0; i < n; i++) play('bugpop', { gain: -7, when: 0.03 * (i + 1), rate: 0.95 + 0.05 * i });
    });
    on('boost:start', () => play('jump', { gain: -12, rate: 1.2, max: 4, key: 'boost' }));
    on('ui:open', (p) => { if (p && p.panel === 'codex') play('rotate', { gain: -8, rate: 1.0 }); });
    on('ui:close', (p) => { if (p && p.panel === 'codex') play('rotate', { gain: -8, rate: 0.8 }); if (p && p.panel === 'failed') release('music', 'failed'); });
    on('ending:print', () => hold('music', 'console', -6));
    on('run:start', () => { release('music', 'console'); release('music', 'failed'); release('music', 'hero'); lowOverride = null; if (ctx) startEngine(); });
    on('phase:change', (p) => {
      if (p.to === 'title' || p.to === 'end') { stopEngine(0.6); release('music', 'hero'); release('music', 'failed'); setBandpass(false); lowOverride = null; }
      if (p.to === 'title') release('music', 'console');
      if (p.to === 'pause') hold('music', 'pause', -6); else release('music', 'pause');
      if (ctx && (p.to === 'dive' || p.to === 'play') && !(loops.get('wind') && !loops.get('wind').stopped)) startEngine();
      if (p.from === 'failed') release('music', 'failed');
    });
    on('settings:change', (p) => {
      if (!p) return;
      if (p.key === 'mute') setMute(!!p.value);
      else if (p.key === 'volume') setVolume(p.value);
      else if (p.key === 'ambience') { if (p.value === false) { const a = loops.get('ambience'); if (a) a.stop(1.0); } else if (ctx) startAmbience(); }
    });
    on('input:gesture', () => { if (!api.unlocked) unlock(); });
    // UI: a confirm on any button, a tick on focus moves (rate-limited)
    const ui = document.getElementById('pf-ui');
    if (ui) {
      const control = (t) => t && t.closest && t.closest('button, a') && t.closest('#pf-dialogs, #pf-title') ? t.closest('button, a') : null;
      ui.addEventListener('click', (e) => {
        if (!api.unlocked) unlock();
        if (control(e.target)) play('ui', { gain: -6, max: 8, key: 'confirm' });
      });
      ui.addEventListener('focusin', (e) => {
        if (control(e.target)) play('tick', { gain: -14, max: 15, key: 'focus' });
      });
    }
    // a second chance: any later click or touchend retries a locked context
    const retry = () => { if (!api.unlocked && (!ctx || ctx.state !== 'running')) unlock(); };
    document.addEventListener('click', retry, true);
    document.addEventListener('touchend', retry, true);
  }

  function matchMediaCoarse() {
    try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
  }

  // ---- per frame: the engine bed, the motor crossfade, the low-pass, ducks --------------------------------------------
  let lpLast = 0;
  function frame(dt) {
    if (!ctx || !G) return;
    applyDucks();
    const lp = lowpassTarget();
    if (Math.abs(lp - lpLast) / Math.max(1, lpLast) > 0.01) {
      G.musicLP.frequency.setTargetAtTime(lp, now(), lowOverride ? Math.max(0.02, lowOverride.sec / 3) : 0.25);
      lpLast = lp;
    }
    const w = loops.get('wind');
    if (w) {
      // the air past the glider: brighter and louder with speed, a whoosh on boost, a rush in the sprint zone
      // (setMotor), and slow gusts. Render-side only (ctx time), nothing here touches the simulation.
      const pl = PF.player || {};
      const sp = PF.util.clamp(((Number(pl.speed) || 40) - 40) / 12, 0, 1.5);
      const boost = pl.boosting ? 1 : 0;
      motorMix = PF.util.damp(motorMix, motorTarget, 4, dt);
      windBoost = PF.util.damp(windBoost, boost, boost ? 6 : 2.5, dt);
      const t = now();
      const gust = 0.5 + 0.5 * Math.sin(t * 0.53) * Math.sin(t * 0.21 + 1.3);
      const hz = PF.util.clamp((620 + 520 * sp) * (1 + 0.45 * windBoost + 0.3 * motorMix) * (0.92 + 0.16 * gust), 400, 2600);
      if (Math.abs(hz - windHz) / windHz > 0.01) { G.windBP.frequency.setTargetAtTime(hz, t, 0.12); windHz = hz; }
      w.setGain(-17 + 3 * sp + 4.5 * gust + 5 * windBoost + 4 * motorMix, 0.15);
      w.setRate(1 + 0.12 * sp + 0.1 * windBoost);
    }
  }

  const api = PF.audio = {
    unlocked: false,
    unlock,                                          // synchronously inside a click or touchend (input:gesture)
    play,                                            // opts: { gain (dB), rate, detune, when, slice: [t0, dur], fade, bus, max, key }
    loop,                                            // opts: { gain (dB), rate, loopStart, loopEnd, bus, fadeIn }
    duck,                                            // buses: 'music', 'engine', 'sfx', 'all'
    bedSource() { const w = loops.get('wind'); return w ? w.src : null; },   // the playing wind loop (tests)
    setLowpass,                                      // (hz, sec); null (or the era's own value) returns to the era
    setBandpass,
    mute: setMute,
    volume: setVolume,
    soundIds() { return SOUNDS.concat(LATE); },
    // extras: named set-piece cues, the loom re-weave, the sprint rush (0 .. 1; the wind brightens and swells)
    cue(name) { const f = CUES[name]; if (f && ctx) f(); },
    reweave,
    setMotor(mix) { motorTarget = PF.util.clamp(Number(mix) || 0, 0, 1); },
    state() {
      const l = {};
      for (const id of Object.keys(LOOPS)) { const h = loops.get(id); l[id] = !h ? 'off' : h.playing ? 'playing' : h.pending ? 'pending' : 'stopped'; }
      return { created: !!ctx, unlocked: api.unlocked, context: ctx ? ctx.state : 'none', muted, volume: vol,
        decoded: buffers.size, loops: l, lowpass: G ? Math.round(G.musicLP.frequency.value) : 0, bandpass: bandOn,
        master: G ? G.master.gain.value : 0 };
    },
  };

  PF.register('module', 'audio', {
    order: 90,
    init() {
      rng = PF.rng(PF.seedFor('audio', 3));
      muted = !!PF.settings.mute;
      setVolume(PF.settings.volume === undefined ? 80 : PF.settings.volume);
      for (const id of SOUNDS) fetchOne(id);         // fetched at boot, decoded after the unlock
      wire();
    },
    runStart() { motorTarget = 0; starRun = 0; },
    step() {},
    frame(dt) { frame(Math.max(0, Math.min(0.1, Number(dt) || 0))); },
    reset() { motorTarget = 0; },
    dispose() {},
  });
}());
