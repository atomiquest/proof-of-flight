/* Proof of Flight · tools/test/checks/nostorage.js · owner CORE · localStorage that throws on every access: boot and 30 s of play without errors (GAME_DESIGN 22 item 10) · public API: check module */
'use strict';

// An init script makes every storage access throw a SecurityError (the window.localStorage getter, and Storage's
// methods in case anything kept a reference). The game must boot, play 30 s of game time and change a setting
// with zero console errors, report PF.save.available === false, and keep working from memory.

const lib = require('../lib');

const PLAY_SEC = 30;
const DENY = `(() => {
  window.__pfStorageHits = 0;
  const deny = function () { window.__pfStorageHits++; throw new DOMException('The operation is insecure.', 'SecurityError'); };
  for (const name of ['localStorage', 'sessionStorage']) {
    try { Object.defineProperty(window, name, { configurable: true, get: deny }); } catch (e) { /* keep going */ }
  }
  for (const k of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    try { Storage.prototype[k] = deny; } catch (e) { /* keep going */ }
  }
})();`;

module.exports = {
  name: 'nostorage',
  viewports: ['desktop'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 90000,
  initScript: DENY,

  async run(t) {
    await lib.boot(t);
    const b = await t.evaluate(() => ({ available: window.PF.save.available, hits: window.__pfStorageHits, phase: window.PF.phase }));
    t.note('bootStorageHits', b.hits);
    if (b.hits < 1) t.fail('the deny shim saw no storage access at boot: PF.save.load() never tried localStorage (CORE save.js)');
    if (b.available !== false) t.fail('PF.save.available is ' + b.available + ' although every localStorage access throws (CORE save.js)');

    await lib.pressStart(t);
    // a little real-time play (render paths included), then the rest of the 30 s in headless steps
    await t.evaluate(() => { window.PF.debug.autopilot(true); window.PF.debug.timeScale(4); });
    await t.wait(2500);
    await t.evaluate(() => { window.PF.debug.timeScale(1); window.PF.debug.headless(true); });
    const res = await lib.stepUntil(t, { phases: ['end'], maxT: PLAY_SEC, chunk: 5, wallMs: 60000 });
    const st = res.state;
    t.note('played', st.t);
    if (st.t < PLAY_SEC - 0.01) t.fail('the run played only ' + st.t.toFixed(2) + ' s of game time (stopped: ' + res.reason + ', phase ' + st.phase + ')');

    // writes still go through PF.save and land in memory only
    const w = await t.evaluate(() => {
      const S = window.PF.save;
      const before = window.__pfStorageHits;
      S.setSetting('volume', 55);
      S.codexBest('rbm', { seen: true });
      S.set('hello', (Number(S.get('hello')) || 0) + 1);
      const flushed = S.flush();
      return { flushed, volume: S.get('settings').volume, live: window.PF.settings.volume, seen: S.codexBest('rbm', null).seen,
        available: S.available, hitsAfter: window.__pfStorageHits - before };
    });
    t.note('writes', w);
    if (w.flushed !== false) t.fail('PF.save.flush() returned ' + w.flushed + ' with storage denied (expected false: nothing saved) (CORE save.js)');
    if (w.volume !== 55 || w.live !== 55) t.fail('a setting did not stick in memory (stored ' + w.volume + ', PF.settings ' + w.live + ') (CORE save.js)');
    if (!w.seen) t.fail('PF.save.codexBest did not keep the codex entry in memory (CORE save.js)');
    if (w.available !== false) t.fail('PF.save.available turned ' + w.available + ' during play (CORE save.js)');
    await t.shot();
  },
};
