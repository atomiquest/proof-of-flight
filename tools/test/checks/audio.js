/* Proof of Flight · tools/test/checks/audio.js · owner CORE · no AudioContext before the first click or tap, one after a tap on Start, the engine loop playing, and mute holding (GAME_DESIGN 16, 22 item 12) · public API: check module */
'use strict';

// An init script wraps the AudioContext constructor (counting constructions) and records, page-side, every
// AudioBufferSourceNode start and stop, every node-to-node connect and disconnect, and which sounds/*.mp3 each
// decoded buffer came from (fetch -> arrayBuffer -> decodeAudioData). Then, at 390x844 with touch:
//   1. 0 contexts after load (and half a second of idling), still 0 after keydowns on the body;
//   2. exactly 1 after a tap on #pf-btn-start, running;
//   3. the flight bed plays: the wind loop (PF.audio.bedSource()), or a looping source on engine.mp3, not stopped, with a
//      non-zero gain on some path to the destination;
//   4. M mutes: every path from every playing source to the destination has gain ~0, it holds through a pause
//      and resume, and it is remembered (PF.save's stored settings carry mute: true).

const lib = require('../lib');

const ENGINE_LOOP_END = 7.982971;
const SILENT = 1e-3;

const SHIM = `(() => {
  const W = window;
  const A = W.__pfAudio = { created: 0, contexts: [], sources: [], edges: [] };
  const Orig = W.AudioContext || W.webkitAudioContext;
  if (!Orig) return;
  class Counted extends Orig {
    constructor(...args) { super(...args); A.created++; A.contexts.push(this); }
  }
  W.AudioContext = Counted;
  if (W.webkitAudioContext) W.webkitAudioContext = Counted;
  const abNames = new WeakMap(), bufNames = new WeakMap();
  const ofetch = W.fetch;
  W.fetch = function (input) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    return ofetch.apply(this, arguments).then((res) => {
      const oab = res.arrayBuffer.bind(res);
      res.arrayBuffer = () => oab().then((ab) => { abNames.set(ab, url); return ab; });
      return res;
    });
  };
  const BAC = W.BaseAudioContext || Orig;
  const odecode = BAC.prototype.decodeAudioData;
  BAC.prototype.decodeAudioData = function (ab, ok, bad) {
    const name = abNames.get(ab) || null;
    const tag = (buf) => { if (buf && name) bufNames.set(buf, name); return buf; };
    const p = odecode.call(this, ab, ok ? (buf) => ok(tag(buf)) : ok, bad);
    return p && typeof p.then === 'function' ? p.then(tag) : p;
  };
  const ostart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function () {
    const rec = { node: this, stopped: false, ended: false };
    this.addEventListener('ended', () => { rec.ended = true; });
    A.sources.push(rec);
    return ostart.apply(this, arguments);
  };
  const ostop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function () {
    for (const s of A.sources) if (s.node === this) s.stopped = true;
    return ostop.apply(this, arguments);
  };
  const oconnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest) {
    if (dest instanceof AudioNode) A.edges.push([this, dest]);
    return oconnect.apply(this, arguments);
  };
  const odis = AudioNode.prototype.disconnect;
  AudioNode.prototype.disconnect = function (dest) {
    A.edges = A.edges.filter((e) => !(e[0] === this && (!(dest instanceof AudioNode) || e[1] === dest)));
    return odis.apply(this, arguments);
  };
  A.nameOf = (buf) => (buf ? bufNames.get(buf) || null : null);
})();`;

// page-side: the playing sources and the gain of each of their paths to the destination
function audioState(loopEnd) {
  const A = window.__pfAudio;
  const dests = new Set(A.contexts.map((c) => c.destination));
  const gains = (node) => {
    const out = [];
    const walk = (n, g, seen) => {
      if (dests.has(n)) { out.push(g); return; }
      if (seen.has(n)) return;
      seen.add(n);
      const k = typeof GainNode !== 'undefined' && n instanceof GainNode ? n.gain.value : 1;
      for (const e of A.edges) if (e[0] === n) walk(e[1], g * k, seen);
      seen.delete(n);
    };
    walk(node, 1, new Set());
    return out;
  };
  const live = A.sources.filter((s) => !s.stopped && !s.ended);
  const bed = window.PF && window.PF.audio && window.PF.audio.bedSource ? window.PF.audio.bedSource() : null;
  const isEngine = (s) => s.node.loop && (s.node === bed || (A.nameOf(s.node.buffer) || '').endsWith('engine.mp3') || Math.abs(s.node.loopEnd - loopEnd) < 0.01);
  const engines = live.filter(isEngine).map((s) => ({ name: A.nameOf(s.node.buffer), loopEnd: s.node.loopEnd, gains: gains(s.node) }));
  const loud = live.map((s) => ({ name: A.nameOf(s.node.buffer), loop: s.node.loop, g: Math.max(0, ...gains(s.node)) }));
  return { created: A.created, state: A.contexts.length ? A.contexts[A.contexts.length - 1].state : 'none', engines, loud,
    mute: !!(window.PF && window.PF.settings && window.PF.settings.mute), phase: window.PF ? window.PF.phase : null };
}

const maxGain = (st) => Math.max(0, ...st.loud.map((s) => s.g));
const engineGain = (st) => Math.max(0, ...st.engines.map((e) => Math.max(0, ...e.gains)));

async function waitEngine(t, ms) {
  return t.page.waitForFunction((loopEnd) => {
    const A = window.__pfAudio;
    const bed = window.PF && window.PF.audio && window.PF.audio.bedSource ? window.PF.audio.bedSource() : null;
    return A.sources.some((s) => !s.stopped && !s.ended && s.node.loop &&
      (s.node === bed || (A.nameOf(s.node.buffer) || '').endsWith('engine.mp3') || Math.abs(s.node.loopEnd - loopEnd) < 0.01));
  }, ENGINE_LOOP_END, { timeout: ms, polling: 50 }).then(() => true, () => false);
}

module.exports = {
  name: 'audio',
  viewports: ['phone'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 120000,
  initScript: SHIM,

  async run(t) {
    const page = t.page;
    await lib.boot(t);
    await lib.installHelpers(page);
    await t.wait(500);
    let st = await t.evaluate(audioState, ENGINE_LOOP_END);
    if (st.created !== 0) t.fail(st.created + ' AudioContext(s) before any gesture (GAME_DESIGN 16: only inside the first click or touchend; LOOK js/audio.js, PILOT js/input.js)');

    // keydowns on the body never create one
    await t.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    for (const key of ['KeyA', 'Enter', 'ArrowLeft']) await page.keyboard.press(key);
    await t.wait(300);
    st = await t.evaluate(audioState, ENGINE_LOOP_END);
    if (st.created !== 0) t.fail(st.created + ' AudioContext(s) after keydowns on the body (a keydown is never a gesture; LOOK js/audio.js, PILOT js/input.js)');
    if (st.phase !== 'title') {
      t.note('keydownStartedRun', 'a keydown on the body left the title (phase ' + st.phase + ')');
      await t.evaluate(() => window.PF.run.quit());
    }

    // one tap on Start: exactly one context, running, and the engine bed
    await lib.pressStart(t, { tap: true });
    await page.waitForFunction(() => window.__pfAudio.created > 0, null, { timeout: 3000, polling: 25 }).catch(() => {});
    await t.wait(400);
    const engine = await waitEngine(t, 8000);
    st = await t.evaluate(audioState, ENGINE_LOOP_END);
    t.note('afterTap', { created: st.created, state: st.state, engines: st.engines.length, playing: st.loud.length });
    if (st.created !== 1) t.fail(st.created + ' AudioContext(s) after one tap on #pf-btn-start, expected exactly 1 (LOOK js/audio.js unlock)');
    if (st.created && st.state !== 'running') t.fail('the AudioContext is "' + st.state + '" after the tap, expected running (resume() inside the gesture; LOOK)');
    if (!engine) { t.fail('no engine loop playing after the tap: no looping source on sounds/engine.mp3 (LOOK js/audio.js; GAME_DESIGN 16 engine bed)'); return; }
    if (!(engineGain(st) > SILENT)) t.fail('the engine loop plays but no path to the destination is audible (gain ' + engineGain(st) + ') (LOOK)');

    // M mutes, and it holds
    await page.keyboard.press('KeyM');
    const muted = await page.waitForFunction(() => window.PF.settings.mute === true, null, { timeout: 3000, polling: 25 }).then(() => true, () => false);
    if (!muted) {
      t.fail('M did not mute (PF.settings.mute stays false; PILOT js/input.js input:action mute, handled by LOOK or UI)');
      await t.evaluate(() => window.PF.save.setSetting('mute', true));
    }
    await t.wait(500);
    st = await t.evaluate(audioState, ENGINE_LOOP_END);
    if (maxGain(st) > SILENT) t.fail('after muting, a source still reaches the destination at gain ' + maxGain(st).toFixed(4) + ' (' + st.loud.filter((s) => s.g > SILENT).map((s) => s.name).join(', ') + ') (LOOK js/audio.js master gain)');
    await page.keyboard.press('Escape');
    await t.wait(400);
    await page.keyboard.press('Escape');
    await lib.waitGame(t, 1.0, 10000);
    await waitEngine(t, 3000);
    st = await t.evaluate(audioState, ENGINE_LOOP_END);
    t.note('mutedAfterPause', { phase: st.phase, max: maxGain(st), engines: st.engines.length });
    if (maxGain(st) > SILENT) t.fail('mute did not hold through pause and resume: gain ' + maxGain(st).toFixed(4) + ' on ' + st.loud.filter((s) => s.g > SILENT).map((s) => s.name).join(', ') + ' (LOOK)');

    // remembered: the stored settings carry it (save.js writes settings at once on a change)
    const stored = await t.evaluate(() => window.PF.save.setting('mute'));
    if (stored !== true) t.fail('mute is not in the stored settings (PF.save.setting("mute") is ' + stored + '): it would not be remembered (the mute handler must call PF.save.setSetting; LOOK or UI)');
    await t.shot();
  },
};
