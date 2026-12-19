/* Proof of Flight · tools/test/checks/touch.js · owner CORE · touch at 390x844: drag steers, the boost button is 64 px and pause 44 px, the ring pull factor is 1.5 (GAME_DESIGN 4.2, 4.6, 22 item 7) · public API: check module */
'use strict';

// Real touch input through CDP (Input.dispatchTouchEvent: trusted touchstart/move/end and the pointer events they
// make), rendered. Waits are in game time, since the page may run slower than real time under swiftshader.
//   - A tap on Start starts the run; in play #pf-touch shows, #pf-btn-boost is 64 x 64 px and #pf-btn-pause 44 x 44.
//   - A drag of +100 px moves the glider right (GAME_DESIGN 4.2: g = 16 m / (0.8 * min(w, h)) per px, so about
//     5 m), and a drag of -200 px moves it left.
//   - PF.player.pullK, the live ring-pull factor, reads 1.5 after touch input.
//   - Holding the boost button boosts, and a touch that starts on it does not steer.

const lib = require('../lib');

const DRAG_Y = 560;

async function drag(t, cdp, x0, dx, y) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y, id: 1 }] });
  const n = 8;
  for (let i = 1; i <= n; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / n, y, id: 1 }] });
    await lib.waitGame(t, 0.02, 2000);
  }
  await lib.waitGame(t, 0.15, 5000);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const pos = (t) => t.evaluate(() => ({ x: window.PF.player.x, y: window.PF.player.y, tx: window.PF.input.intent.tx,
  boosting: window.PF.player.boosting, pullK: window.PF.player.pullK }));

module.exports = {
  name: 'touch',
  viewports: ['phone'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 120000,

  async run(t) {
    await lib.boot(t);
    await lib.installHelpers(t.page);
    await lib.pressStart(t, { tap: true });
    await lib.waitPhase(t, 'play', 15000).catch(() => {});
    await t.evaluate(() => window.PF.debug.force('invulnerable', true));
    await lib.waitGame(t, 0.2);

    const ui = await t.evaluate(() => {
      const box = (id) => { const el = document.getElementById(id); if (!el || !window.__pfVisible(el)) return null; const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
      return { touch: window.__pfVisible(document.getElementById('pf-touch')), boost: box('pf-btn-boost'), pause: box('pf-btn-pause'), w: innerWidth, h: innerHeight };
    });
    t.note('buttons', ui);
    if (!ui.touch) t.fail('#pf-touch is not shown on a touch device in play (UI, css/game.css; ARCHITECTURE 4)');
    if (!ui.boost) t.fail('#pf-btn-boost is not visible in play on touch (UI)');
    else if (Math.abs(ui.boost.w - 64) > 1 || Math.abs(ui.boost.h - 64) > 1) t.fail('#pf-btn-boost is ' + ui.boost.w + ' x ' + ui.boost.h + ' px, expected 64 x 64 (GAME_DESIGN 4.6; UI, css/game.css)');
    if (!ui.pause) t.fail('#pf-btn-pause is not visible in play (UI)');
    else if (Math.abs(ui.pause.w - 44) > 1 || Math.abs(ui.pause.h - 44) > 1) t.fail('#pf-btn-pause is ' + ui.pause.w + ' x ' + ui.pause.h + ' px, expected 44 x 44 (GAME_DESIGN 4.6; UI, css/game.css)');

    const cdp = await t.cdp();
    const g = 16 / (0.8 * Math.min(ui.w, ui.h));
    const p0 = await pos(t);
    await drag(t, cdp, ui.w / 2 - 60, 100, DRAG_Y);
    await lib.waitGame(t, 0.45, 8000);
    const p1 = await pos(t);
    await drag(t, cdp, ui.w / 2 + 60, -200, DRAG_Y);
    await lib.waitGame(t, 0.6, 8000);
    const p2 = await pos(t);
    t.note('drag', { g: Number(g.toFixed(4)), x: [p0.x, p1.x, p2.x].map((v) => Number(v.toFixed(2))), tx: [p0.tx, p1.tx, p2.tx].map((v) => Number(v.toFixed(2))) });
    const pilot = 'PILOT, js/input.js touch stick and js/player.js';
    if (!(p1.x - p0.x > 2)) t.fail('a +100 px drag moved the glider ' + (p1.x - p0.x).toFixed(2) + ' m (expected about ' + (100 * g).toFixed(1) + ' m right, at least 2) (' + pilot + ')');
    if (!(p1.x - p2.x > 3)) t.fail('a -200 px drag moved the glider ' + (p2.x - p1.x).toFixed(2) + ' m (expected several m left, at least 3) (' + pilot + ')');

    if (p2.pullK === undefined) t.fail('PF.player.pullK is not exposed, so the touch pull factor cannot be read (PILOT, js/player.js)');
    else if (Math.abs(p2.pullK - 1.5) > 1e-9) t.fail('the ring pull factor after touch input is ' + p2.pullK + ', expected 1.5 (GAME_DESIGN 4.2; PILOT)');

    if (ui.boost) {
      const before = await pos(t);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ui.boost.x, y: ui.boost.y, id: 2 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ui.boost.x - 40, y: ui.boost.y, id: 2 }] });
      await lib.waitGame(t, 0.3, 8000);
      const held = await pos(t);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await lib.waitGame(t, 0.3, 8000);
      const after = await pos(t);
      t.note('boost', { held: held.boosting, after: after.boosting, tx: [before.tx, held.tx] });
      if (!held.boosting) t.fail('holding #pf-btn-boost did not boost (' + pilot + ')');
      if (after.boosting) t.fail('releasing #pf-btn-boost did not end the boost (' + pilot + ')');
      if (Math.abs(held.tx - before.tx) > 0.25) t.fail('a touch that starts on the boost button steered (target x ' + before.tx.toFixed(2) + ' -> ' + held.tx.toFixed(2) + '; GAME_DESIGN 4.2) (' + pilot + ')');
    }
    await cdp.detach().catch(() => {});
    await t.shot();
  },
};
