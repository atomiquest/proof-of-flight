/* Proof of Flight · tools/test/checks/honesty.js · owner CORE · data text as text, the disclaimer on title, codex, credits and end, no prize text, no link targets (GAME_DESIGN 15.7, 21, 22 item 15) · public API: check module */
'use strict';

// 1. Title: the disclaimer; no prize text; no a[href^="http"] with a target.
// 2. Codex: PF.data.repos is swapped (the entries are frozen; the top level is not) for a copy whose first repo's
//    description is "fake <b>x</b>", the codex opens on that repo, and the description must appear as text: some
//    text node holds "<b>x</b>" literally, no <b> element holds "x", and #pf-codex's innerHTML has "&lt;b&gt;".
//    Then percolator-cli's entry: still no prize text anywhere. The disclaimer is in the codex.
// 3. Credits: the disclaimer; Kenney, Landeplage and CC0 credited (GAME_DESIGN 21); no prize text; no targets.
// 4. End panel (commitAll, jump to the tip, steps to phase end): the disclaimer; no prize text; no targets.
// The disclaimer is GAME_DESIGN 15.7's exact text in one element with a plain <a href="https://github.com/aeyakovenko">
// (no target, no inline handler) reading github.com/aeyakovenko, visible, at 12 px or more.

const lib = require('../lib');

// page-side: the disclaimer inside sel, prize text in the whole page, and outside links with a target
function audit([sel, disclaimer, prize]) {
  const root = document.querySelector(sel);
  const out = { panel: !!(root && window.__pfVisible(root)), disclaimer: null, prize: [], targets: [], handlers: [] };
  if (root) {
    let best = null;
    for (const el of root.querySelectorAll('*')) {
      if (window.__pfText(el) !== disclaimer) continue;
      if (!best || best.contains(el)) best = el;
    }
    if (best) {
      const a = best.querySelector('a');
      const cs = getComputedStyle(best);
      out.disclaimer = {
        visible: window.__pfVisible(best), size: parseFloat(cs.fontSize),
        href: a ? a.getAttribute('href') : null, text: a ? window.__pfText(a) : null,
        target: a ? a.hasAttribute('target') : null, inline: a ? Array.from(a.attributes).some((x) => /^on/i.test(x.name)) : null,
      };
    }
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (const p of prize) if (n.textContent.indexOf(p) >= 0) out.prize.push(p + ' in "' + n.textContent.trim().slice(0, 60) + '"');
  }
  for (const a of document.querySelectorAll('a[href^="http"]')) {
    if (a.hasAttribute('target')) out.targets.push(a.getAttribute('href') + ' target=' + a.getAttribute('target'));
    if (Array.from(a.attributes).some((x) => /^on/i.test(x.name))) out.handlers.push(a.getAttribute('href'));
  }
  return out;
}

function judge(t, where, r, owner) {
  if (!r.panel) { t.fail(where + ': the panel is not visible (' + owner + ')'); }
  else if (!r.disclaimer) t.fail(where + ': no element shows the exact disclaimer of GAME_DESIGN 15.7 (' + owner + ')');
  else {
    const d = r.disclaimer;
    if (!d.visible) t.fail(where + ': the disclaimer is not visible (' + owner + ')');
    if (!(d.size >= 12)) t.fail(where + ': the disclaimer is ' + d.size + ' px, under 12 px (GAME_DESIGN 15.7; UI css)');
    if (d.href !== 'https://github.com/aeyakovenko' || d.text !== 'github.com/aeyakovenko') t.fail(where + ': the disclaimer link is ' + JSON.stringify([d.href, d.text]) + ', expected a plain link to https://github.com/aeyakovenko (' + owner + ')');
    if (d.target || d.inline) t.fail(where + ': the disclaimer link has a target or an inline handler (' + owner + ')');
  }
  if (r.prize.length) t.fail(where + ': prize text on screen: ' + r.prize.slice(0, 4).join('; ') + ' (GAME_DESIGN 21; ' + owner + ', or PATH build-data.py if the text comes from data)');
  if (r.targets.length) t.fail(where + ': outside links with a target attribute: ' + r.targets.slice(0, 4).join(', ') + ' (ARCHITECTURE 1.7; ' + owner + ')');
  if (r.handlers.length) t.fail(where + ': outside links with inline handlers: ' + r.handlers.slice(0, 4).join(', ') + ' (ARCHITECTURE 1.7; ' + owner + ')');
}

module.exports = {
  name: 'honesty',
  viewports: ['desktop'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 120000,

  async run(t) {
    const args = (sel) => [sel, lib.DISCLAIMER, lib.PRIZE_TEXT];
    await lib.boot(t);
    await lib.installHelpers(t.page);

    // 1. title
    judge(t, 'title', await t.evaluate(audit, args('#pf-title')), 'index.html / UI');

    // 2. codex, with a fake description
    const fake = await t.evaluate(() => {
      const PF = window.PF;
      const orig = PF.data.repos;
      window.__pfRepos = orig;
      PF.data.repos = orig.map((r, i) => (i === 0 ? Object.assign({}, r, { description: 'fake <b>x</b>', descriptionTruncated: false }) : r));
      PF.ui.codex.open({ focus: orig[0].name });
      return orig[0].name;
    });
    await t.page.waitForFunction(() => window.__pfVisible(document.getElementById('pf-codex')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    const inj = await t.evaluate(() => {
      const box = document.getElementById('pf-codex');
      if (!box) return null;
      let asText = false;
      const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent.indexOf('<b>x</b>') >= 0) { asText = true; break; }
      const bold = Array.from(box.querySelectorAll('b')).filter((b) => b.textContent === 'x').length;
      return { asText, bold, escaped: box.innerHTML.indexOf('&lt;b&gt;') >= 0 };
    });
    t.note('injection', inj);
    if (!inj) t.fail('codex: PF.ui.codex.open() shows no #pf-codex (UI, js/ui/codex.js)');
    else {
      if (!inj.asText) t.fail('codex: the fake description "fake <b>x</b>" of ' + fake + ' does not appear as text (the codex must read PF.data.repos at open and set data with textContent; UI, js/ui/codex.js)');
      if (inj.bold) t.fail('codex: the fake description became a <b> element: data text reached innerHTML (UI, js/ui/codex.js)');
      if (!inj.escaped) t.fail('codex: #pf-codex innerHTML does not contain &lt;b&gt; (UI, js/ui/codex.js)');
    }
    await t.shot('codex');
    await t.evaluate(() => { window.PF.ui.codex.close(); window.PF.data.repos = window.__pfRepos; window.PF.ui.codex.open({ focus: 'percolator-cli' }); });
    await t.wait(300);
    judge(t, 'codex', await t.evaluate(audit, args('#pf-codex')), 'UI, js/ui/codex.js');
    await t.evaluate(() => window.PF.ui.codex.close());

    // 3. credits
    await t.evaluate(() => window.PF.ui.menus.credits());
    await t.page.waitForFunction(() => window.__pfVisible(document.getElementById('pf-credits')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    const cr = await t.evaluate(audit, args('#pf-credits'));
    judge(t, 'credits', cr, 'UI, js/ui/menus.js credits');
    const words = await t.evaluate(() => window.__pfText(document.getElementById('pf-credits')));
    for (const w of ['Kenney', 'Landeplage', 'CC0', 'Three.js']) if (words.indexOf(w) < 0) t.fail('credits: no "' + w + '" (GAME_DESIGN 15.6, 21; UI from data/credits.json)');
    await t.shot('credits');
    await t.evaluate(() => { const b = document.getElementById('pf-btn-close-credits'); if (b) b.click(); });

    // 4. the end panel
    await lib.pressStart(t).catch(async () => { await t.evaluate(() => window.PF.run.start({ mode: 'normal' })); });
    const phase = await t.evaluate(() => {
      const PF = window.PF;
      PF.debug.headless(true);
      PF.debug.force('commitAll', true);
      PF.debug.force('invulnerable', true);
      PF.debug.jump('tip');
      for (let k = 0; k < 60 && PF.phase !== 'end'; k++) PF.debug.step(0.5);
      PF.debug.headless(false);
      return PF.phase;
    });
    if (phase !== 'end') { t.fail('end: the run did not reach phase end (now ' + phase + ') (HEROES-B js/ending.js)'); return; }
    await t.page.waitForFunction(() => window.__pfVisible(document.getElementById('pf-end')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    judge(t, 'end', await t.evaluate(audit, args('#pf-end')), 'UI, js/ui/menus.js end');
    await t.shot('end');
  },
};
