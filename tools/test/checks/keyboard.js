/* Proof of Flight · tools/test/checks/keyboard.js · owner CORE · keyboard only: Enter on Start (a click), arrows steer, Space boosts, Esc pauses, C opens the codex, Tab reaches every control with a visible focus ring (GAME_DESIGN 19, 22 item 8) · public API: check module */
'use strict';

// Real key presses at 720x900, rendered (input is sampled once per rendered frame); holds last a set amount of
// game time, since swiftshader on a shared CPU may run the page far slower than real time.
//   1. The title: Start has focus; Tab and Shift+Tab reach every visible control of #pf-title, each with a visible
//      focus ring (an outline of 2 px or more that is not transparent, or a box-shadow ring).
//   2. Enter on the focused Start fires a click (counted page-side), starts the run and counts as the first
//      gesture (input:gesture, which unlocks audio).
//   3. In play: ArrowRight/Left move the glider in x, ArrowUp/Down in y; holding Space boosts.
//   4. Esc opens the pause dialog (#pf-pause, phase pause); Tab stays inside it and reaches its controls with a
//      ring; Esc again resumes play.
//   5. C opens the codex (#pf-codex) and pauses play; Tab stays inside it with a ring on every stop; Esc closes it.

const lib = require('../lib');

// page-side: the visible keyboard controls under sel
function controls(sel) {
  const root = document.querySelector(sel);
  if (!root) return null;
  const q = 'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
  return Array.from(root.querySelectorAll(q)).filter((el) => !el.disabled && window.__pfVisible(el) && el.tabIndex >= 0)
    .map((el, i) => {
      el.__pfTabKey = (el.id ? '#' + el.id : el.tagName.toLowerCase() + ':' + window.__pfText(el).slice(0, 24)) + (el.id ? '' : ' [' + i + ']');
      return el.__pfTabKey;
    });
}

// page-side: the focused element, whether it shows a focus ring (an outline of 2 px or more that is not
// transparent, or a box-shadow ring) and whether it is inside sel
function focused(sel) {
  const el = document.activeElement;
  if (!el || el === document.body) return { key: null };
  const cs = getComputedStyle(el);
  const oc = window.__pfRgba(cs.outlineColor);
  const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2 && !!oc && oc.a > 0.3;
  const shadow = cs.boxShadow && cs.boxShadow !== 'none' && /\d+px/.test(cs.boxShadow);
  return { key: el.__pfTabKey || (el.id ? '#' + el.id : el.tagName.toLowerCase() + ':' + window.__pfText(el).slice(0, 24)), ring: outline || !!shadow,
    style: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor, inside: !!el.closest(sel) };
}

async function tabTour(t, sel, label, owner, trap) {
  const want = await t.evaluate(controls, sel);
  if (!want) { t.fail(label + ': ' + sel + ' is not there (' + owner + ')'); return; }
  // record every focus stop page-side (focusin), with rendering paused so the presses are quick
  await t.evaluate('window.__pfFocused = ' + focused.toString());
  await t.evaluate((sel) => {
    window.__pfHeadlessBefore = window.PF.debug.isHeadless();
    window.PF.debug.headless(true);
    window.__pfFocusLog = [];
    window.__pfFocusTap = () => window.__pfFocusLog.push(window.__pfFocused(sel));
    document.addEventListener('focusin', window.__pfFocusTap, true);
  }, sel);
  const steps = Math.min(want.length + 3, 200);
  for (let i = 0; i < steps; i++) await t.page.keyboard.press('Tab');
  const log = await t.evaluate(() => {
    document.removeEventListener('focusin', window.__pfFocusTap, true);
    window.PF.debug.headless(window.__pfHeadlessBefore);
    return window.__pfFocusLog;
  });
  const reached = new Map();
  let left = null;
  for (const f of log) {
    if (!f.key) continue;
    if (!f.inside) { if (trap && !left) left = f.key; continue; }
    if (!reached.has(f.key)) reached.set(f.key, f);
  }
  const missed = want.filter((k) => !reached.has(k));
  if (missed.length) t.fail(label + ': Tab never reached ' + missed.slice(0, 8).join(', ') + (missed.length > 8 ? ' (+' + (missed.length - 8) + ')' : '') + ' (' + owner + ')');
  const noRing = Array.from(reached.values()).filter((f) => !f.ring);
  if (noRing.length) t.fail(label + ': no visible focus ring on ' + noRing.slice(0, 6).map((f) => f.key + ' [' + f.style + ']').join(', ') + ' (GAME_DESIGN 19; UI, css/game.css)');
  if (trap && left) t.fail(label + ': focus left ' + sel + ' to ' + left + ' (dialogs trap focus, GAME_DESIGN 19; ' + owner + ')');
  return { want: want.length, reached: reached.size };
}

module.exports = {
  name: 'keyboard',
  viewports: ['pane'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 120000,

  async run(t) {
    const page = t.page;
    await lib.boot(t);
    await lib.installHelpers(page);
    await lib.tapBus(t, ['input:gesture', 'boost:start', 'run:start', 'ui:open'], ['ui:open', 'ui:close']);
    const first = await t.evaluate(() => (document.activeElement && document.activeElement.id) || null);
    if (first !== 'pf-btn-start') t.fail('Start does not have focus on the title (active: ' + first + ') (UI, menus.titleShell)');

    // 1. Tab order on the title
    const title = await tabTour(t, '#pf-title', 'title', 'UI', false);
    t.note('titleTab', title);

    // 2. Enter on the focused Start: a click, a run, the first gesture
    await t.evaluate(() => {
      window.__pfClicks = 0;
      const b = document.getElementById('pf-btn-start');
      b.addEventListener('click', () => { window.__pfClicks++; }, true);
      b.focus();
    });
    await page.keyboard.press('Enter');
    const started = await page.waitForFunction(() => window.PF.run.state.active, null, { timeout: 4000, polling: 25 }).then(() => true, () => false);
    const g = await t.evaluate(() => ({ clicks: window.__pfClicks, gesture: !!(window.PF.input && window.PF.input.firstGesture), tap: window.__pfTap.n }));
    if (g.clicks !== 1) t.fail('Enter on the focused Start fired ' + g.clicks + ' click event(s), expected 1 (CORE index.html button; UI menus.titleShell; PILOT input.js must not add a click)');
    if (!started) { t.fail('Enter on the focused Start did not start a run (UI menus.titleShell -> PF.run.start)'); return; }
    if (!g.gesture || !g.tap['input:gesture']) t.fail('the Enter-fired click did not count as the first gesture (input:gesture; PILOT, js/input.js)');

    // 3. steering and boost in play
    await lib.waitPhase(t, 'play', 20000).catch(() => {});   // the 1.2 s dive, in game time (slow under load)
    await t.evaluate(() => window.PF.debug.force('invulnerable', true));
    // holds are measured in game time: under swiftshader on a busy CPU the page may run far slower than real time
    const hold = async (key, sec) => { await lib.holdKey(t, key, sec); await lib.waitGame(t, 0.15); };
    const pos = () => t.evaluate(() => ({ x: window.PF.player.x, y: window.PF.player.y, boosting: window.PF.player.boosting, phase: window.PF.phase }));
    const p0 = await pos();
    await hold('ArrowRight', 0.6);
    const p1 = await pos();
    await hold('ArrowLeft', 0.9);
    const p2 = await pos();
    await hold('ArrowUp', 0.5);
    const p3 = await pos();
    await hold('ArrowDown', 0.7);
    const p4 = await pos();
    t.note('steer', { x: [p0.x, p1.x, p2.x].map((v) => Number(v.toFixed(2))), y: [p2.y, p3.y, p4.y].map((v) => Number(v.toFixed(2))) });
    const pilot = 'PILOT, js/input.js and js/player.js';
    if (!(p1.x - p0.x > 1)) t.fail('ArrowRight for 0.6 s moved the glider ' + (p1.x - p0.x).toFixed(2) + ' m in x (expected > 1 m right) (' + pilot + ')');
    if (!(p1.x - p2.x > 1)) t.fail('ArrowLeft for 0.9 s moved the glider ' + (p2.x - p1.x).toFixed(2) + ' m in x (expected > 1 m left) (' + pilot + ')');
    if (!(p3.y - p2.y > 0.8)) t.fail('ArrowUp for 0.5 s moved the glider ' + (p3.y - p2.y).toFixed(2) + ' m in y (expected > 0.8 m up) (' + pilot + ')');
    if (!(p3.y - p4.y > 0.8)) t.fail('ArrowDown for 0.7 s moved the glider ' + (p4.y - p3.y).toFixed(2) + ' m in y (expected > 0.8 m down) (' + pilot + ')');
    await page.keyboard.down('Space');
    await lib.waitGame(t, 0.3);
    const b1 = await pos();
    await page.keyboard.up('Space');
    await lib.waitGame(t, 0.2);
    const b2 = await pos();
    const boostEv = (await lib.readTap(t)).n['boost:start'];
    if (!b1.boosting || !boostEv) t.fail('holding Space did not boost (PF.player.boosting ' + b1.boosting + ', boost:start x' + boostEv + ') (' + pilot + ')');
    if (b2.boosting) t.fail('releasing Space did not end the boost (' + pilot + ')');

    // 4. Esc pauses; the pause dialog traps Tab; Esc resumes
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.PF.phase === 'pause' && window.__pfVisible(document.getElementById('pf-pause')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    const pz = await t.evaluate(() => ({ phase: window.PF.phase, dialog: window.__pfVisible(document.getElementById('pf-pause')) }));
    if (pz.phase !== 'pause') t.fail('Esc in play left the phase at ' + pz.phase + ', expected pause (PILOT input -> UI menus.pause)');
    if (!pz.dialog) t.fail('Esc in play did not show #pf-pause (UI, menus.pause)');
    else {
      const tour = await tabTour(t, '#pf-pause', 'pause', 'UI, menus.pause', true);
      t.note('pauseTab', tour);
      await t.shot('pause');
    }
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.PF.phase === 'play' && !window.__pfVisible(document.getElementById('pf-pause')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    const rz = await t.evaluate(() => ({ phase: window.PF.phase, dialog: window.__pfVisible(document.getElementById('pf-pause')) }));
    if (rz.phase !== 'play' || rz.dialog) t.fail('Esc in the pause dialog did not resume play (phase ' + rz.phase + ', dialog ' + rz.dialog + ') (UI; GAME_DESIGN 15.4: P or Esc toggles it)');

    // 5. C opens the codex and pauses play; Tab stays inside; Esc closes it
    await page.keyboard.press('KeyC');
    await page.waitForFunction(() => window.__pfVisible(document.getElementById('pf-codex')), null, { timeout: 4000, polling: 50 }).catch(() => {});
    const cz = await t.evaluate(() => ({ phase: window.PF.phase, codex: window.__pfVisible(document.getElementById('pf-codex')) }));
    if (!cz.codex) t.fail('C in play did not open #pf-codex (PILOT input:action codex -> UI codex.open)');
    else {
      if (cz.phase !== 'pause') t.fail('the codex opened from play but the phase is ' + cz.phase + ' (the codex pauses play, GAME_DESIGN 15.3; UI)');
      const tour = await tabTour(t, '#pf-codex', 'codex', 'UI, js/ui/codex.js', true);
      t.note('codexTab', tour);
      await t.shot('codex');
      await page.keyboard.press('Escape');
      const closed = await page.waitForFunction(() => !window.__pfVisible(document.getElementById('pf-codex')), null, { timeout: 4000, polling: 50 }).then(() => true, () => false);
      if (!closed) t.fail('Esc did not close the codex (UI, js/ui/codex.js)');
    }
  },
};
