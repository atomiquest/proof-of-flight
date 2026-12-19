/* Proof of Flight · tools/test/checks/motion.js · owner CORE · reduce motion: the FOV stays constant through solar's sling and no camera:kick or camera:shake fires (GAME_DESIGN 19, 22 item 9) · public API: check module */
'use strict';

// page.emulateMedia({reducedMotion: 'reduce'}) before the page loads (the setting stays on Auto, so the game
// must follow the system preference).
// The autopilot flies from 60 m before solar to 20 m past its end, rendered at timeScale 4, while a page-side
// requestAnimationFrame sampler records PF.camera.three.fov every frame. With reduce motion the FOV must not
// move (no kicks), and no camera:kick or camera:shake event may fire at all.

const lib = require('../lib');

module.exports = {
  name: 'motion',
  viewports: ['pane'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 120000,

  async run(t) {
    await t.page.emulateMedia({ reducedMotion: 'reduce' });
    await lib.boot(t);
    await lib.installHelpers(t.page);
    const rm = await t.evaluate(() => ({ eff: window.PF.settings.reduceMotion, mode: window.PF.settings.reduceMotionMode }));
    if (rm.eff !== true) t.fail('PF.settings.reduceMotion is ' + rm.eff + ' with prefers-reduced-motion: reduce and the setting on ' + rm.mode + ' (CORE save.js)');
    await lib.tapBus(t, ['camera:kick', 'camera:shake', 'hero:start', 'hero:end'], ['camera:kick', 'camera:shake', 'hero:start', 'hero:end']);
    await lib.pressStart(t);
    const solar = await t.evaluate(() => {
      const PF = window.PF;
      PF.debug.force('invulnerable', true);
      PF.debug.autopilot(true);
      PF.debug.jump('solar', { offset: -60 });
      const sl = PF.layout.slotOf('solar');
      // the sampler: the FOV of every rendered frame while the glider is within solar's stretch
      const rec = window.__pfFov = { n: 0, min: Infinity, max: -Infinity, scaleMin: Infinity };
      const tick = () => {
        const cam = PF.camera && PF.camera.three;
        if (cam && PF.phase === 'play' && PF.player.s >= sl.s0 - 60 && PF.player.s <= sl.s1 + 20) {
          rec.n++;
          rec.min = Math.min(rec.min, cam.fov);
          rec.max = Math.max(rec.max, cam.fov);
          rec.scaleMin = Math.min(rec.scaleMin, PF.time.scale);
        }
        if (!rec.stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      PF.debug.timeScale(4);
      return { s0: sl.s0, s1: sl.s1 };
    });
    // wait for the glider to pass solar's end (+20 m); generous wall-clock cap for slow swiftshader frames
    const passed = await t.page.waitForFunction((end) => window.PF.player.s > end || window.PF.phase !== 'play', solar.s1 + 20, { timeout: 90000, polling: 100 })
      .then(() => true, () => false);
    const r = await t.evaluate(() => { window.__pfFov.stop = true; window.PF.debug.timeScale(1); return Object.assign({ s: window.PF.player.s, phase: window.PF.phase }, window.__pfFov); });
    const tap = await lib.readTap(t);
    t.note('fov', { frames: r.n, min: r.min, max: r.max, s: Math.round(r.s), heroStart: tap.n['hero:start'] });
    if (!passed) t.fail('the glider did not get through solar in time (s ' + r.s.toFixed(1) + ', phase ' + r.phase + '; PILOT autopilot and player.js, or LOOK render cost at timeScale 4)');
    if (r.n < 10) t.fail('only ' + r.n + ' rendered frames were sampled through solar (LOOK render cost)');
    else if (r.max - r.min > 0.01) t.fail('the camera FOV moved through solar with reduce motion: ' + r.min.toFixed(3) + ' to ' + r.max.toFixed(3) + ' deg (no FOV kicks, GAME_DESIGN 19; PILOT js/camera.js, HEROES-A solar)');
    const kicks = tap.n['camera:kick'], shakes = tap.n['camera:shake'];
    if (kicks || shakes) t.fail('camera events fired with reduce motion: camera:kick x' + kicks + ', camera:shake x' + shakes + ' (they are no-ops with reduce motion, ARCHITECTURE 8; PILOT js/camera.js)');
    if (r.scaleMin < 1) t.fail('PF.time.scale dropped to ' + r.scaleMin + ' through solar with reduce motion (no slow motion, GAME_DESIGN 19; LOOK js/fx.js slowmo)');
    await t.shot();
  },
};
