/* Proof of Flight · tools/test/checks/autopilot.js · owner CORE · a full autopilot run: 420 to 540 s of game time, 63 repo:enter, each hero:start once, run:end once, 55+ committed, the console print (GAME_DESIGN 22 item 3) · public API: check module */
'use strict';

// Headless (default): index.html?test=1, a real click on #pf-btn-start, then PF.debug.headless(true) and
// PF.debug.autopilot(true), and page.evaluate(() => PF.debug.step(30)) in a loop until state().phase === 'end'
// or t > 600, within 180 s of wall-clock time.
// Rendered (--rendered): the same pilot with PF.debug.timeScale(16) at Low quality instead of headless steps;
// it must land in the same game-time window.
// Events are counted by a page-side bus tap installed before the run (PF.debug.events keeps only 5,000).
// The pilot itself must choose Admit on a 0-pip dialog: the check never admits for it.

const lib = require('../lib');

const T_MIN = 420, T_MAX = 540, T_GIVE_UP = 600;
const WALL_MS = 180000;
const RENDERED_WALL_MS = 240000;
const MIN_COMMITTED = 55;
const COUNTED = ['repo:enter', 'hero:start', 'run:end', 'ending:print', 'ring:thread', 'ring:miss', 'run:failed', 'run:admit', 'run:rollback', 'player:sorry'];

module.exports = {
  name: 'autopilot',
  viewports: ['pane'],
  url: 'index.html?test=1',
  budgetMs: 300000,

  async run(t) {
    const rendered = !!(t.args && t.args.rendered);
    t.note('variant', rendered ? 'rendered (timeScale 16, quality low)' : 'headless');
    await lib.boot(t, rendered ? 'index.html?test=1&quality=low' : 'index.html?test=1');
    const heroes = await t.evaluate(() => window.PF.data.repos.filter((r) => r.role === 'hero').map((r) => r.hero));
    await lib.tapBus(t, COUNTED, ['hero:start', 'ending:print', 'run:end', 'run:failed']);
    await lib.pressStart(t);

    const started = Date.now();
    let st = null;
    let reason = 'end';
    if (!rendered) {
      await t.evaluate(() => { window.PF.debug.headless(true); window.PF.debug.autopilot(true); });
      let lastT = -1, still = 0;
      for (;;) {
        st = await t.evaluate(() => window.PF.debug.step(30));
        if (st.phase === 'end') break;
        if (st.t > T_GIVE_UP) { reason = 't > ' + T_GIVE_UP; break; }
        if (Date.now() - started > WALL_MS) { reason = 'wall-clock budget'; break; }
        if (st.t <= lastT + 1e-6) { if (++still >= 2) { reason = 'stuck'; break; } } else still = 0;
        lastT = st.t;
      }
    } else {
      await t.evaluate(() => { window.PF.debug.autopilot(true); window.PF.debug.timeScale(16); });
      let lastT = -1, stillMs = 0;
      for (;;) {
        await t.wait(1000);
        st = await t.evaluate(() => window.PF.debug.state());
        if (st.phase === 'end') break;
        if (st.t > T_GIVE_UP) { reason = 't > ' + T_GIVE_UP; break; }
        if (Date.now() - started > RENDERED_WALL_MS) { reason = 'wall-clock budget'; break; }
        if (st.t <= lastT + 1e-6) { stillMs += 1000; if (stillMs >= 5000) { reason = 'stuck'; break; } } else stillMs = 0;
        lastT = st.t;
      }
    }
    const wall = Date.now() - started;
    const tap = await lib.readTap(t);
    const res = await t.evaluate(() => {
      const r = window.PF.run.result();
      return { committedCount: r.committedCount, axioms: r.axioms, sorry: r.sorry, admitted: r.admitted.length, stars: r.stars, score: r.score, grade: r.grade,
        rollbacks: r.rollbacks, failing: window.PF.run.state.failing, failedRepo: window.PF.run.state.failedRepo, pilot: !!(window.PF.autopilot && window.PF.autopilot.on) };
    });
    const n = tap.n;
    t.note('run', { t: st.t, phase: st.phase, wallMs: wall, committed: res.committedCount, sorry: res.sorry, admitted: res.admitted, stars: res.stars, score: res.score, grade: res.grade, events: n });

    if (st.phase !== 'end') {
      let why = 'the run did not reach phase end (' + reason + ', phase ' + st.phase + ' at t ' + st.t.toFixed(2) + ', s ' + st.s.toFixed(1) + ', ' + (st.repo || '-') + ')';
      if (st.phase === 'failed') why += ': the autopilot did not choose Admit on the 0-pip dialog (PILOT, js/autopilot.js; run:failed ' + n['run:failed'] + ', run:admit ' + n['run:admit'] + ')';
      else if (st.phase === 'ending') why += ': the ending never emitted ending:done (HEROES-B, js/ending.js)';
      else if (reason === 'wall-clock budget') why += ': over the ' + ((rendered ? RENDERED_WALL_MS : WALL_MS) / 1000) + ' s wall-clock budget' + (rendered ? ' (fps too low at timeScale 16?)' : ' (the simulation steps are too slow)');
      else if (reason === 'stuck') why += ': game time stopped advancing (phase ' + st.phase + ')';
      t.fail(why);
    }
    if (st.phase === 'end' && !(st.t >= T_MIN && st.t <= T_MAX)) t.fail('the run took ' + st.t.toFixed(2) + ' s of game time, outside ' + T_MIN + ' to ' + T_MAX + ' s (GAME_DESIGN 22.3; the pace is PILOT player.js speed, the road PATH layout, the tip and console timers HEROES-B ending.js)');
    if (n['repo:enter'] !== 63) t.fail(n['repo:enter'] + ' repo:enter events, expected 63 (PF.stream, PATH)');
    const starts = {};
    for (const e of tap.log) if (e.name === 'hero:start') starts[e.payload.hero] = (starts[e.payload.hero] || 0) + 1;
    const off = heroes.filter((h) => starts[h] !== 1).map((h) => h + ' x' + (starts[h] || 0));
    const stray = Object.keys(starts).filter((h) => heroes.indexOf(h) < 0);
    if (off.length || stray.length) t.fail('hero:start must fire exactly once per hero (PF.stream, PATH): ' + off.concat(stray.map((h) => 'unknown ' + h)).join(', '));
    if (n['run:end'] !== 1) t.fail(n['run:end'] + ' run:end events, expected 1 (CORE run.js on ending:done from HEROES-B js/ending.js)');
    if (n['ending:print'] < 1) t.fail('no ending:print event (HEROES-B, js/ending.js)');
    if (res.committedCount < MIN_COMMITTED) {
      const why = !n['ring:thread'] ? 'no ring:thread event at all (PF.rings, PLAY, never reports a thread)'
        : 'the autopilot (PILOT, js/autopilot.js) threaded ' + n['ring:thread'] + ' rings; ring:miss ' + n['ring:miss'] + '; axioms ' + res.axioms.slice(0, 8).join(', ') + (res.axioms.length > 8 ? ', ...' : '');
      t.fail('only ' + res.committedCount + ' of 63 repos committed, expected at least ' + MIN_COMMITTED + ': ' + why);
    }
    if (n['run:rollback']) t.fail('the autopilot run rolled back ' + n['run:rollback'] + ' time(s); the pilot must choose Admit (PILOT)');
    await t.shot();
  },
};
