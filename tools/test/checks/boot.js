/* Proof of Flight · tools/test/checks/boot.js · owner CORE · title within 2 s, PF.debug.selfTest().ok, no errors (GAME_DESIGN 22 items 1 and 2) · public API: check module */
'use strict';

const TITLE_BUDGET_MS = 2000;
const MANIFEST_MS = 3000;

module.exports = {
  name: 'boot',
  viewports: ['small', 'desktop'],   // the narrowest and the widest; screens covers the title at all four
  url: 'index.html?test=1',
  budgetMs: 60000,

  async run(t) {
    await t.goto();
    await t.waitForTitle(20000);
    // The model checks of selfTest need PF.assets.manifest (WORLD loads data/models.json right after init);
    // give it a moment so they run every time instead of racing the fetch.
    const manifest = await t.page.waitForFunction(() => !!(window.PF.assets && window.PF.assets.manifest), null, { timeout: MANIFEST_MS, polling: 50 })
      .then(() => true, () => false);
    t.note('manifest', manifest ? 'loaded' : 'not loaded within ' + MANIFEST_MS + ' ms (PF.assets.manifest, WORLD): model checks pending');
    const r = await t.evaluate(() => {
      const el = document.getElementById('pf-title');
      const box = el ? el.getBoundingClientRect() : { width: 0, height: 0 };
      const st = window.PF.debug.selfTest();
      const h1 = el && el.querySelector('h1');
      return {
        readyMs: window.PF.boot.readyMs, webgl: window.PF.boot.webgl, phase: window.PF.phase,
        ok: st.ok, issues: st.issues.slice(0, 25), issueCount: st.issues.length, counts: st.counts,
        title: !!(el && !el.hidden && box.width > 0 && box.height > 0), titleText: h1 ? h1.textContent : '',
        scrollWidth: document.scrollingElement.scrollWidth, innerWidth: window.innerWidth,
      };
    });
    t.note('readyMs', Math.round(r.readyMs));
    t.note('counts', r.counts);
    if (!(r.readyMs > 0 && r.readyMs <= TITLE_BUDGET_MS)) t.fail('title after ' + Math.round(r.readyMs) + ' ms (budget ' + TITLE_BUDGET_MS + ' ms): the boot path is CORE boot.js steps 1 to 9, with the init() of every module (PF.debug.selfTest and a ?debug=1 profile show which)');
    if (!r.webgl) t.fail('WebGL did not start: PF.render.init threw or found no context (LOOK js/render.js; boot.js logs the reason as a warning)');
    if (r.phase !== 'title') t.fail('phase is ' + r.phase + ', expected title (CORE boot.js step 9)');
    if (!r.title || r.titleText !== 'Proof of Flight') t.fail('#pf-title is not visible with its heading (UI css/game.css and menus.titleShell; CORE index.html)');
    if (r.scrollWidth > r.innerWidth) t.fail('horizontal scroll: scrollWidth ' + r.scrollWidth + ' > innerWidth ' + r.innerWidth + ' (UI, css/game.css)');
    if (!r.ok) {
      t.fail('selfTest found ' + r.issueCount + ' issue(s) (each names its owner): ' +
        r.issues.map((i) => i.code + ' ' + i.msg + (i.repo ? ' [' + i.repo + ']' : '')).join('; '));
    }
    // let the 3D title fade in (0.4 s) before the screenshot
    await t.evaluate(() => window.PF.debug.frames(6));
    await t.page.waitForTimeout(450);
    await t.shot();
  },
};
