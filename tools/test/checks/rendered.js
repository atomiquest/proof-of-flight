/* Proof of Flight · tools/test/checks/rendered.js · owner CORE · rendered play at timeScale 4 around loom-1 and percolator without errors, draw calls never above the tier's hard cap (GAME_DESIGN 18, 22 item 4) · public API: check module */
'use strict';

// At 720x900 (the pane), default quality (Auto: High on a desktop pointer; ?test=1 pins it, no governor), with the
// autopilot flying and the glider invulnerable: timeScale 4, jump to loom-1 and render 15 s; jump to percolator
// and render 15 s (ARCHITECTURE 18). GAME_DESIGN 22.4 asks for at least 60 s of game time around the two in all;
// on a slow machine the main loop's step cap drops time, so each stretch renders 15 s and then keeps going, up
// to 40 s, until it has 30 s of game time. PF.debug.peak() (debug.js) reads PF.render.info() every rendered frame:
// no frame may draw more calls than PF.render.tier().callsHard (GAME_DESIGN 18: 110 High, 90 Medium, 70 Low).
// Frames over the tier's triangle budget (300k, 180k, 100k) are noted (trisOver), not failed: the check is calls.
// PF_TEST_QUALITY=low|medium|high pins a tier for a manual run (e.g. PF_TEST_QUALITY=low node tools/test/run.js --only rendered).

const lib = require('../lib');

const STRETCHES = ['loom-1', 'percolator'];
const RENDER_MS = 15000;
const MAX_MS = 40000;
const WANT_GAME = 30;
const TIME_SCALE = 4;
const TIER = /^(low|medium|high)$/.test(process.env.PF_TEST_QUALITY || '') ? process.env.PF_TEST_QUALITY : null;

module.exports = {
  name: 'rendered',
  viewports: ['pane'],
  url: 'index.html?test=1',
  budgetMs: 150000,

  async run(t) {
    await lib.boot(t, 'index.html?test=1' + (TIER ? '&quality=' + TIER : ''));
    await lib.pressStart(t);
    await t.evaluate((k) => { const PF = window.PF; PF.debug.force('invulnerable', true); PF.debug.autopilot(true); PF.debug.timeScale(k); }, TIME_SCALE);
    let total = 0;
    const notes = {};
    for (const name of STRETCHES) {
      const t0 = await t.evaluate((name) => {
        const PF = window.PF;
        if (PF.phase === 'pause' || PF.phase === 'failed') PF.boot.resume();
        PF.debug.jump(name);
        PF.debug.peak(true);
        return PF.time.t;
      }, name);
      const started = Date.now();
      let game = 0;
      for (;;) {
        await t.wait(1000);
        const st = await t.evaluate(() => window.PF.debug.state());
        game = st.t - t0;
        const wall = Date.now() - started;
        if (st.phase === 'failed') await t.evaluate(() => window.PF.run.admit());
        if (st.phase !== 'play' && st.phase !== 'failed') { t.fail(name + ': play stopped in phase ' + st.phase + ' at t ' + st.t.toFixed(1) + ' (CORE run.js and boot.js phases; an ending here is HEROES-B ending.js)'); break; }
        if ((wall >= RENDER_MS && game >= WANT_GAME) || wall >= MAX_MS) break;
      }
      const pk = await t.evaluate(() => window.PF.debug.peak(true));
      const st = await t.evaluate(() => window.PF.debug.state());
      total += game;
      notes[name] = { game: Number(game.toFixed(1)), wallMs: Date.now() - started, frames: pk.frames, calls: pk.calls, cap: pk.cap, over: pk.over,
        triangles: pk.triangles, trisCap: pk.trisCap, trisOver: pk.trisOver, fpsMin: pk.fpsMin, at: pk.at, quality: st.quality, dpr: st.dpr };
      if (!pk.frames) t.fail(name + ': no rendered frame reported draw calls (PF.render.info(), LOOK)');
      if (pk.over) t.fail(name + ': ' + pk.over + ' frame(s) drew more than the ' + pk.quality + ' hard cap of ' + pk.cap + ' calls; the worst drew ' + pk.calls +
        ' at s ' + (pk.at && pk.at.s) + ' (' + (pk.at && pk.at.repo) + ') (GAME_DESIGN 18; LOOK js/render.js with WORLD and the set piece)');
      await t.shot(name);
    }
    t.note('stretches', notes);
    if (total < 60) t.fail('only ' + total.toFixed(1) + ' s of game time rendered around loom-1 and percolator (GAME_DESIGN 22.4 asks for 60): the main loop could not keep timeScale 4 (see fpsMin; LOOK render cost)');
  },
};
