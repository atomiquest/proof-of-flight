/* Proof of Flight · tools/test/checks/themes.js · owner CORE · the title and codex in data-theme dark, light and none: panel colours, a contrast sample of the panel text, screenshots (GAME_DESIGN 15.2, 19, 22 item 6) · public API: check module */
'use strict';

// Four looks per viewport: html[data-theme="dark"], html[data-theme="light"], and no attribute under
// prefers-color-scheme light and dark (which must follow the scheme). For the title panel and the codex:
//   - the panel behind the heading is the theme's opaque panel colour (GAME_DESIGN 15.2: light #f7f7f4 with
//     #1f2328 ink, dark #1b2024 with #ecebe7 text), within a few units per channel;
//   - every sampled text run in the panel (up to 40) has a contrast of 4.5:1 or more against what is behind it
//     (GAME_DESIGN 19).
// The 3D scene does not change with the theme; only the DOM is read.

const lib = require('../lib');

const LOOKS = [
  { name: 'dark', theme: 'dark', scheme: 'light', panel: [0x1b, 0x20, 0x24], ink: [0xec, 0xeb, 0xe7] },
  { name: 'light', theme: 'light', scheme: 'dark', panel: [0xf7, 0xf7, 0xf4], ink: [0x1f, 0x23, 0x28] },
  { name: 'none-light', theme: null, scheme: 'light', panel: [0xf7, 0xf7, 0xf4], ink: [0x1f, 0x23, 0x28] },
  { name: 'none-dark', theme: null, scheme: 'dark', panel: [0x1b, 0x20, 0x24], ink: [0xec, 0xeb, 0xe7] },
];
const TOL = 4;          // per channel
const MIN_RATIO = 4.5;

// page-side: the panel colour behind the heading and the contrast of sampled text runs
function sample(sel) {
  const root = document.querySelector(sel);
  if (!root || !window.__pfVisible(root)) return null;
  const head = root.querySelector('h1, h2, h3') || root;
  const panel = window.__pfBg(head);
  const ink = window.__pfRgba(getComputedStyle(head).color);
  const els = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n && els.length < 40; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!n.textContent.trim() || !el || els.indexOf(el) >= 0 || !window.__pfVisible(el)) continue;
    els.push(el);
  }
  const low = [];
  let min = Infinity;
  for (const el of els) {
    const c = window.__pfContrast(el);
    min = Math.min(min, c.ratio);
    if (c.ratio < 4.5) low.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' "' + window.__pfText(el).slice(0, 30) + '" ' + c.ratio.toFixed(2) + ':1 (' + c.fg.join(',') + ' on ' + c.bg.join(',') + ')');
  }
  return { panel: panel.rgb.map(Math.round), opaque: panel.opaque, ink: ink ? [ink.r, ink.g, ink.b] : null, n: els.length, min: Number.isFinite(min) ? min : null, low };
}

const near = (a, b) => !!a && a.every((v, i) => Math.abs(v - b[i]) <= TOL);
const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

async function setLook(t, look) {
  await t.page.emulateMedia({ colorScheme: look.scheme });
  await t.evaluate(async (theme) => {
    if (theme) document.documentElement.setAttribute('data-theme', theme);
    else document.documentElement.removeAttribute('data-theme');
    // let the theme's CSS transitions finish before reading computed colours (bounded: 1.5 s)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const running = document.getAnimations().filter((a) => typeof CSSTransition !== 'undefined' && a instanceof CSSTransition);
    await Promise.race([Promise.all(running.map((a) => a.finished.catch(() => null))), new Promise((r) => setTimeout(r, 1500))]);
  }, look.theme);
}

function judge(t, where, look, s, owner) {
  if (!s) { t.fail(where + ' [' + look.name + ']: the panel is not visible (' + owner + ')'); return; }
  if (!s.opaque) t.fail(where + ' [' + look.name + ']: the panel behind the heading is not opaque (' + owner + ', css/game.css)');
  if (!near(s.panel, look.panel)) t.fail(where + ' [' + look.name + ']: panel ' + hex(s.panel) + ', expected ' + hex(look.panel) + ' (GAME_DESIGN 15.2; UI, css/game.css)');
  if (!near(s.ink, look.ink)) t.fail(where + ' [' + look.name + ']: heading ink ' + (s.ink ? hex(s.ink) : 'none') + ', expected ' + hex(look.ink) + ' (GAME_DESIGN 15.2; UI, css/game.css)');
  if (s.low.length) t.fail(where + ' [' + look.name + ']: text under ' + MIN_RATIO + ':1 (UI, css/game.css): ' + s.low.slice(0, 5).join('; '));
}

module.exports = {
  name: 'themes',
  viewports: ['phone', 'desktop'],
  url: 'index.html?test=1',
  budgetMs: 90000,

  async run(t) {
    await lib.boot(t);
    await lib.installHelpers(t.page);
    // a few frames of the 3D title, then rendering pauses: the theme is DOM only, and the screenshots keep
    // the last frame behind the panels
    await t.evaluate(() => window.PF.debug.frames(4));
    await t.wait(450);
    await t.evaluate(() => window.PF.debug.headless(true));
    const notes = {};
    for (const look of LOOKS) {
      await setLook(t, look);
      const s = await t.evaluate(sample, '#pf-title');
      notes['title-' + look.name] = s && { panel: hex(s.panel), min: s.min && Number(s.min.toFixed(2)), n: s.n };
      judge(t, 'title', look, s, 'UI');
      await t.shot('title-' + look.name);
    }
    const opened = await t.evaluate(() => { window.PF.ui.codex.open(); return true; });
    await t.wait(300);
    if (opened) {
      for (const look of LOOKS) {
        await setLook(t, look);
        const s = await t.evaluate(sample, '#pf-codex');
        notes['codex-' + look.name] = s && { panel: hex(s.panel), min: s.min && Number(s.min.toFixed(2)), n: s.n };
        judge(t, 'codex', look, s, 'UI, js/ui/codex.js');
        await t.shot('codex-' + look.name);
      }
    }
    t.note('looks', notes);
  },
};
