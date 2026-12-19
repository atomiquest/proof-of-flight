/* Proof of Flight · tools/test/checks/leak.js · owner CORE · no GPU resource or label-atlas growth per run (restart, quit and start) · public API: check module */
'use strict';

// A run that ends (restart, or quit to the title and start) must give back everything its segments built. The
// perf pass found twist builds whose geometries their dispose never freed, so renderer.info.memory.geometries grew
// by 1 to 3 per run: the dcos-erlang-bootstrap crane (its cable
// and procedural fallback), the rust-brotli bellows, the example-helloworld shrine and the percolator-lean
// evil_matcher beam. This check flies through those slots in each of 5 runs (the first, 3 restarts, 2 quit-to-title
// starts) and fails if PF.render's renderer.info.memory geometries or textures, the label atlas's live entries
// (PF.fx.stats().atlasLive, entries a label shows) or the live label handles (labelsLive) are higher after the
// last run than after the first, or if the atlas ever refused a label (atlasMisses, "the label atlas is full").
//
// Deterministic: headless steps of STEP s with the autopilot on and the glider invulnerable; after each step the
// game is paused (the sim is frozen) and one frame is rendered, so what the twists show gets uploaded and counted
// (three.js counts a geometry only once it has been drawn). The reading after a run is taken at the start of the
// next one, with the camera snapped (jump to s 0, paused, 4 frames): the old run's builds are gone by then, so only
// what was never freed is left over. Low quality at the pane viewport keeps the frames cheap.

const lib = require('../lib');

// [first slot, last slot]: jump 60 m before the first and fly to 20 m past the last
const SPANS = [
  ['dcos-erlang-bootstrap', 'tcp_metrics'],   // crane: its cable and fallback, and the frame it rides to in the next slot
  ['rust-brotli', 'rust-brotli'],             // the bellows folds (K.merge)
  ['example-helloworld', 'example-helloworld'],   // the shrine (K.merge)
  ['percolator-lean', 'percolator-lean'],     // evil_matcher's beam
];
const STEP = 1.5;   // game seconds of headless steps between rendered frames
const RUNS = ['start', 'restart', 'restart', 'restart', 'title', 'title'];   // how each run begins

// page-side: fly the spans, a rendered (paused) frame after every step s of steps; returns what was flown
async function fly([spans, step]) {
  const PF = window.PF, L = PF.layout;
  const out = [];
  for (const [a, b] of spans) {
    const sa = L.slotOf(a), sb = L.slotOf(b);
    if (!sa || !sb) { out.push({ span: a, missing: true }); continue; }
    PF.debug.force('invulnerable', true);
    PF.debug.autopilot(true);
    PF.debug.headless(true);
    PF.debug.jump(a, { offset: -60 });
    const s0 = PF.player.s;
    let frames = 0;
    for (let k = 0; k < 60 / step && PF.player.s < sb.s1 + 20; k++) {
      if (PF.phase === 'failed') PF.run.admit();
      PF.debug.headless(true);
      PF.debug.step(step);
      if (!PF.boot.isSimPhase(PF.phase)) break;
      PF.boot.pause();
      PF.debug.headless(false);
      await PF.debug.frames(1);
      frames++;
      PF.boot.resume();
    }
    out.push({ span: a, s0: Math.round(s0), s1: Math.round(PF.player.s), want: Math.round(sb.s1 + 20), frames, phase: PF.phase });
  }
  PF.debug.headless(true);
  return out;
}

// page-side: at the start of the new run, the camera snapped and the sim frozen, render a few frames and read
async function reading() {
  const PF = window.PF;
  PF.debug.headless(true);
  PF.debug.jump(0, { offset: -1e6 });   // s 0, chase camera snapped, phase play
  PF.boot.pause();
  PF.debug.headless(false);
  await PF.debug.frames(4);
  const m = PF.render.renderer.info.memory;
  const fx = PF.fx.stats();
  const r = { phase: PF.phase, s: PF.player.s, geometries: m.geometries, textures: m.textures, atlasLive: fx.atlasLive, atlasCells: fx.atlasCells,
    atlasPeak: fx.atlasPeak, atlasCap: fx.atlasCap, atlasMisses: fx.atlasMisses, labelsLive: fx.labelsLive };
  PF.boot.resume();
  PF.debug.headless(true);
  return r;
}

async function begin(t, how) {
  if (how === 'start') { await lib.pressStart(t); return; }
  if (how === 'restart') {
    await t.evaluate(() => { window.PF.run.restart(); });
  } else {
    await t.evaluate(async () => { const PF = window.PF; PF.run.quit(); PF.debug.headless(false); await PF.debug.frames(2); });
    await lib.waitPhase(t, 'title', 10000);
    await lib.pressStart(t);   // a real click on Start, as a player would
  }
  await t.page.waitForFunction(() => !!(window.PF.run.state.active), null, { timeout: 5000, polling: 25 });
}

module.exports = {
  name: 'leak',
  viewports: ['pane'],
  url: 'index.html?test=1&quality=low',
  budgetMs: 180000,

  async run(t) {
    await lib.boot(t);
    // glTF models swap in for their fallbacks on wall-clock time (asset:ready): wait for every one, so no swap
    // lands between two readings
    const models = await t.page.waitForFunction(() => {
      const A = window.PF.assets, ids = Object.keys((A.manifest && A.manifest.models) || {});
      return ids.length && ids.every((id) => A.ready(id)) ? ids.length : 0;
    }, null, { timeout: 30000, polling: 100 }).then((h) => h.jsonValue()).catch(() => null);
    if (!models) t.note('models', 'not every glTF model was ready after 30 s; the readings may include a late swap');
    const t0 = Date.now();
    const reads = [];
    const flown = [];
    for (let k = 0; k < RUNS.length; k++) {
      await begin(t, RUNS[k]);
      if (k > 0) reads.push(Object.assign({ after: k, how: RUNS[k] }, await t.evaluate(reading)));
      if (k === RUNS.length - 1) break;   // the last begin only takes the reading after run k
      const f = await t.evaluate(fly, [SPANS, STEP]);
      flown.push(f);
      for (const x of f) {
        if (x.missing) { t.fail('setup: no slot ' + x.span + ' in PF.layout (the check flies through it; update SPANS)'); return; }
        if (x.s1 < x.want) t.fail('setup: run ' + (k + 1) + ' stopped in ' + x.span + ' at s ' + x.s1 + ' (wanted ' + x.want + ', phase ' + x.phase + ')');
      }
    }
    t.note('readings', reads.map((r) => ({ after: r.after, how: r.how, geometries: r.geometries, textures: r.textures, atlasLive: r.atlasLive, atlasCells: r.atlasCells, labelsLive: r.labelsLive })));
    t.note('wallMs', Date.now() - t0);
    t.note('framesPerRun', flown[0] ? flown[0].reduce((a, x) => a + (x.frames || 0), 0) : 0);
    const first = reads[0], last = reads[reads.length - 1];
    t.note('atlas', { peak: last.atlasPeak, cap: last.atlasCap, misses: last.atlasMisses });
    await t.shot();
    if (!first || !last) { t.fail('setup: no readings'); return; }
    const runs = reads.length;
    const grew = (key, what, owner) => {
      if (last[key] > first[key]) {
        t.fail(what + ' grew from ' + first[key] + ' after the first run to ' + last[key] + ' after run ' + last.after + ' (+' + (last[key] - first[key]) +
          ' over ' + (runs - 1) + ' more runs; per run: ' + reads.map((r) => r[key]).join(' -> ') + '): ' + owner);
      }
    };
    grew('geometries', 'renderer.info.memory.geometries', 'a build makes a geometry its dispose never frees (twist builds: release it with K.own(ctx, () => g.dispose(), true); find it with a THREE.BufferGeometry dispose-tracking probe)');
    grew('textures', 'renderer.info.memory.textures', 'a build makes a texture (canvas, CanvasTexture, a cloned map) its dispose never frees');
    grew('atlasLive', 'the label atlas live entries (PF.fx.stats().atlasLive)', 'labels survive the run that made them: an owner never calls remove() on a PF.fx.label handle (LOOK fx.js; segments release theirs through PF.stream)');
    grew('labelsLive', 'the live PF.fx.label handles (PF.fx.stats().labelsLive)', 'labels survive the run that made them: an owner never calls remove() (LOOK fx.js drops timed labels at runStart)');
    if (last.atlasMisses > 0) t.fail('the label atlas refused ' + last.atlasMisses + ' label(s) (PF.fx.stats().atlasMisses; peak ' + last.atlasPeak + ' of ' + last.atlasCap + ' cells held): "PF.fx.label: the label atlas is full" (LOOK fx.js allocCells)');
  },
};
