/* Proof of Flight · tools/test/checks/screens.js · owner CORE · title, a run frame (toaster), the codex and the end panel at the 4 viewports: no sideways scroll, the HUD clear of the middle 40%, no clipped text (GAME_DESIGN 22 item 5) · public API: check module */
'use strict';

// At each viewport: the title; a run frame after PF.debug.jump('toaster'); the codex (PF.ui.codex.open()); and the
// end panel (force('commitAll'), jump('tip'), then headless steps to phase 'end'). Every screen asserts
// document.scrollingElement.scrollWidth <= innerWidth, and for its panel that no text is clipped: every visible
// block with text has scrollWidth <= clientWidth, and every text run lies inside the panel and inside its nearest
// clipping ancestor horizontally. The run frame asserts that nothing the HUD paints (#pf-hud, the pause and boost
// buttons) reaches into the middle 40% of the screen height (the ring zone, GAME_DESIGN 15.1).

const lib = require('../lib');

// page-side: issues for the panel at sel (null when it is not there)
function panelIssues(sel) {
  const root = document.querySelector(sel);
  if (!root || !window.__pfVisible(root)) return null;
  const out = [];
  const box = root.getBoundingClientRect();
  const left = Math.max(0, box.left), right = Math.min(innerWidth, box.right);
  const name = (el) => {
    const id = el.id ? '#' + el.id : '';
    const cls = el.classList && el.classList.length ? '.' + Array.from(el.classList).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + id + cls + ' "' + window.__pfText(el).slice(0, 40) + '"';
  };
  const srOnly = (el) => {
    for (let e = el; e && e !== root.parentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if ((cs.clip && cs.clip !== 'auto') || (cs.clipPath && cs.clipPath !== 'none') || e.classList.contains('pf-sr')) return true;
    }
    return false;
  };
  const clipper = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const ox = getComputedStyle(e).overflowX;
      if (ox === 'hidden' || ox === 'clip' || ox === 'auto' || ox === 'scroll') return e;
      if (e === root) return null;
    }
    return null;
  };
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!el || !window.__pfVisible(el) || srOnly(el)) continue;
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (!(r.width > 0)) continue;
    if (r.left < left - 1 || r.right > right + 1) out.push(name(el) + ' runs outside its panel (' + Math.round(r.left) + '..' + Math.round(r.right) + ' vs ' + Math.round(left) + '..' + Math.round(right) + ')');
    const c = clipper(el);
    if (c) {
      const cr = c.getBoundingClientRect();
      if (r.left < cr.left - 1 || r.right > cr.right + 1) out.push(name(el) + ' is clipped by ' + name(c));
    }
    // the block that holds the text: scrollWidth <= clientWidth
    let b = el;
    while (b && b !== root && getComputedStyle(b).display === 'inline') b = b.parentElement;
    if (b && !seen.has(b)) {
      seen.add(b);
      if (b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1) out.push(name(b) + ' scrollWidth ' + b.scrollWidth + ' > clientWidth ' + b.clientWidth);
    }
  }
  return out;
}

// page-side: the HUD boxes that paint inside the middle 40% band
function bandIssues() {
  const H = innerHeight, top = 0.3 * H, bottom = 0.7 * H;
  const els = Array.from(document.querySelectorAll('#pf-hud *'));
  for (const id of ['pf-btn-pause', 'pf-btn-boost']) { const e = document.getElementById(id); if (e) els.push(e); }
  const paints = (el) => {
    const cs = getComputedStyle(el);
    if (Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) return true;
    if (/^(svg|img|canvas|button|input|select|progress|meter)$/i.test(el.tagName)) return true;
    const bg = window.__pfRgba(cs.backgroundColor);
    if (bg && bg.a > 0.02) return true;
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    if (parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) > 0 && cs.borderStyle !== 'none') return true;
    return cs.boxShadow && cs.boxShadow !== 'none';
  };
  const out = [];
  for (const el of els) {
    if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;   // an svg counts as one box
    if (!window.__pfVisible(el) || !paints(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.bottom > top + 0.5 && r.top < bottom - 0.5) {
      out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')) +
        ' ' + Math.round(r.top) + '..' + Math.round(r.bottom) + ' px');
    }
  }
  return { out, band: [Math.round(top), Math.round(bottom)], hud: window.__pfVisible(document.getElementById('pf-hud')) };
}

function scroll() {
  return { sw: document.scrollingElement.scrollWidth, iw: innerWidth };
}

async function screen(t, label, sel, owner) {
  const sc = await t.evaluate(scroll);
  if (sc.sw > sc.iw) t.fail(label + ': horizontal scroll, scrollWidth ' + sc.sw + ' > innerWidth ' + sc.iw + ' (' + owner + ')');
  const issues = await t.evaluate(panelIssues, sel);
  if (issues === null) { t.fail(label + ': ' + sel + ' is not visible (' + owner + ')'); return false; }
  if (issues.length) t.fail(label + ': text clipped or outside ' + sel + ' (' + owner + '): ' + issues.slice(0, 6).join('; ') + (issues.length > 6 ? ' (+' + (issues.length - 6) + ')' : ''));
  return true;
}

module.exports = {
  name: 'screens',
  viewports: ['small', 'phone', 'pane', 'desktop'],
  url: 'index.html?test=1',
  budgetMs: 90000,

  async run(t) {
    const touch = !!(t.viewport && t.viewport.hasTouch);
    const ms = {};
    let mark = Date.now();
    const lap = (k) => { const n = Date.now(); ms[k] = n - mark; mark = n; };
    await lib.boot(t);
    lap('boot');
    await lib.installHelpers(t.page);
    await t.evaluate(() => window.PF.debug.frames(4));
    await t.wait(450);   // the title's 0.4 s fade-in
    await screen(t, 'title', '#pf-title', 'UI, css/game.css');
    await t.shot('title');
    lap('title');

    // a run frame at toaster
    await lib.pressStart(t, { tap: touch });
    await t.evaluate(() => { window.PF.debug.force('invulnerable', true); window.PF.debug.autopilot(true); window.PF.debug.jump('toaster'); });
    await t.evaluate(() => window.PF.debug.frames(5));
    await t.wait(200);
    const sc = await t.evaluate(scroll);
    if (sc.sw > sc.iw) t.fail('run: horizontal scroll, scrollWidth ' + sc.sw + ' > innerWidth ' + sc.iw + ' (UI, css/game.css)');
    const band = await t.evaluate(bandIssues);
    t.note('band', band.band);
    if (!band.hud) t.fail('run: #pf-hud is not visible in play (UI, js/ui/hud.js)');
    if (band.out.length) t.fail('run: the HUD reaches into the middle 40% band ' + band.band.join('..') + ' px (UI, css/game.css): ' + band.out.slice(0, 6).join('; '));
    for (const sel of ['#pf-hud', '#pf-card']) {
      const shown = await t.evaluate((sel) => window.__pfVisible(document.querySelector(sel)), sel);
      if (shown) {
        const issues = await t.evaluate(panelIssues, sel);
        if (issues && issues.length) t.fail('run: text clipped in ' + sel + ' (UI): ' + issues.slice(0, 4).join('; '));
      }
    }
    await t.shot('run');
    lap('run');

    // the codex (rendering paused: the dialog covers the scene and the CPU is better spent on layout)
    await t.evaluate(() => { window.PF.debug.headless(true); window.PF.ui.codex.open(); });
    await t.page.waitForFunction(() => window.__pfVisible(document.getElementById('pf-codex')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    await t.wait(150);
    if (await screen(t, 'codex', '#pf-codex', 'UI, js/ui/codex.js')) await t.shot('codex');
    await t.evaluate(() => { window.PF.ui.codex.close(); });
    lap('codex');

    // the end panel
    const end = await t.evaluate(() => {
      const PF = window.PF;
      if (PF.phase === 'pause') PF.boot.resume();
      PF.debug.headless(true);
      PF.debug.force('commitAll', true);
      PF.debug.jump('tip');
      for (let k = 0; k < 60 && PF.phase !== 'end'; k++) PF.debug.step(0.5);
      PF.debug.headless(false);
      return PF.phase;
    });
    if (end !== 'end') { t.fail('end: the run did not reach phase end after jump("tip") (now ' + end + ') (HEROES-B js/ending.js; CORE run.js)'); t.note('ms', ms); return; }
    await t.evaluate(() => window.PF.debug.frames(4));
    await t.page.waitForFunction(() => window.__pfVisible(document.getElementById('pf-end')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    await t.wait(250);
    if (await screen(t, 'end', '#pf-end', 'UI, js/ui/menus.js end()')) await t.shot('end');
    lap('end');
    t.note('ms', ms);
  },
};
