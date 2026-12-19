/* Proof of Flight · tools/test/lib.js · owner CORE · shared constants and page helpers for the checks (CommonJS) · public API: module.exports */
'use strict';

// Everything here runs in Node. Page-side code is passed to page.evaluate as functions, so it must not
// close over Node variables (arguments go through the second parameter).

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

// index.html loads three.js r128 and its GLTFLoader from these two URLs (the CDN decision).
// The harness answers exactly these from the local byte copies in vendor/ (else $THREE_DIR) and does not
// count them as failures; any other CDN or outside request still fails the check.
const THREE_CDN = {
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': { vendor: 'vendor/three.min.js', dist: 'build/three.min.js' },
  'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js': { vendor: 'vendor/GLTFLoader.js', dist: 'examples/js/loaders/GLTFLoader.js' },
};
const THREE_CDN_URLS = Object.keys(THREE_CDN);
// vendor/ files that stay on disk only as local test fixtures for those URLs: never shipped, never loaded by index.html
const VENDOR_FIXTURES = THREE_CDN_URLS.map((u) => THREE_CDN[u].vendor);
const VENDOR_SHIPPED = ['vendor/gltf-emissive-strength.js'];

function threeFile(url) {
  const m = THREE_CDN[url];
  if (!m) return null;
  const local = path.join(ROOT, m.vendor);
  if (fs.existsSync(local)) return local;
  if (process.env.THREE_DIR) {
    const alt = path.join(process.env.THREE_DIR, m.dist);
    if (fs.existsSync(alt)) return alt;
  }
  return null;
}

// GAME_DESIGN 18: draw-call hard caps per tier
const HARD_CAP = { high: 110, medium: 90, low: 70 };

// The 25 shipped sounds (GAME_DESIGN 16, minus engine and motor: the flight bed is synthesised wind)
const SOUNDS = ['ambience', 'bugbreak', 'bugpop', 'era', 'fail', 'gate', 'hurt', 'impact', 'pickup', 'shoot', 'ui',
  'gate-b', 'gate-c', 'gate-d', 'miss', 'tick', 'rotate', 'tileland', 'swap', 'jump', 'hop', 'land', 'attack', 'repeater', 'skid'];

// GAME_DESIGN 15.7, exact text (whitespace collapsed)
const DISCLAIMER = 'Unofficial fan game built from the public repositories of github.com/aeyakovenko. Not affiliated with or endorsed by their author.';
const PRIZE_TEXT = ['$6,377', '$637', 'capture-the-flag'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- page helpers (t is the runner's check context) ------------------------------------------------------------

// Load the page and wait for the title (boot:ready in phase 'title').
async function boot(t, url, ms) {
  await t.goto(url);
  await t.waitForTitle(ms || 20000);
}

// Count bus events page-side (the debug ring keeps only the last 5,000): window.__pfTap = {n: {name: count}, log: [...]}
// names: the events to count; logged: the events whose payloads are kept in order.
function tapBus(t, names, logged, page) {
  return (page || t.page).evaluate(([names, logged]) => {
    const tap = window.__pfTap = { n: {}, log: [] };
    for (const name of names) tap.n[name] = 0;
    window.PF.bus.on('*', (name, payload) => {
      if (name in tap.n) tap.n[name]++;
      if (logged.indexOf(name) >= 0) {
        let p = null;
        try { p = JSON.parse(JSON.stringify(payload, (k, v) => (v && typeof v === 'object' && v.starBase !== undefined && v.slot ? v.name : v))); } catch (e) { p = String(e); }
        tap.log.push({ t: window.PF.time.t, name, payload: p });
      }
    });
    return true;
  }, [names, logged || []]);
}

function readTap(t, page) {
  return (page || t.page).evaluate(() => window.__pfTap || { n: {}, log: [] });
}

// Wait until PF.phase is one of phases (polling in the page).
function waitPhase(t, phases, ms, page) {
  const list = Array.isArray(phases) ? phases : [phases];
  return (page || t.page).waitForFunction((list) => !!(window.PF && list.indexOf(window.PF.phase) >= 0), list, { timeout: ms || 10000, polling: 50 });
}

// A real gesture on Start: a mouse click, or a tap on touch contexts. Waits for the run to begin.
async function pressStart(t, opts) {
  const o = opts || {};
  const page = o.page || t.page;
  const sel = '#pf-btn-start';
  const visible = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el || el.hidden) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }, sel);
  if (!visible) throw new Error('#pf-btn-start is not visible on the title (UI: menus.titleShell; boot hides it only without WebGL)');
  if (o.tap) await page.tap(sel); else await page.click(sel);
  await page.waitForFunction(() => !!(window.PF && window.PF.run && window.PF.run.state.active), null, { timeout: o.ms || 5000, polling: 25 })
    .catch(() => { throw new Error('a click on #pf-btn-start did not start a run (UI menus.titleShell -> PF.run.start)'); });
}

// Headless stepping in chunks until pred(state) is true in the page, PF.time.t passes maxT, or the wall budget ends.
// Returns { state, reason: 'done' | 'maxT' | 'wall' | 'stuck' }.
async function stepUntil(t, opts) {
  const page = opts.page || t.page;
  const chunk = opts.chunk || 5;
  const wallEnd = Date.now() + (opts.wallMs || 60000);
  let last = -1;
  let stuck = 0;
  for (;;) {
    const st = await page.evaluate(([chunk, phases]) => {
      const PF = window.PF;
      const before = PF.debug.state();
      if (phases.indexOf(before.phase) >= 0) return { st: before, done: true };
      if (PF.phase === 'failed' && PF.autopilot && PF.autopilot.on) PF.run.admit();   // the pilot admits; never stall here
      const st = PF.debug.step(chunk);
      return { st, done: phases.indexOf(st.phase) >= 0 };
    }, [chunk, opts.phases || ['end']]);
    if (st.done) return { state: st.st, reason: 'done' };
    if (st.st.t > (opts.maxT || 600)) return { state: st.st, reason: 'maxT' };
    if (Date.now() > wallEnd) return { state: st.st, reason: 'wall' };
    if (st.st.t <= last + 1e-9) { if (++stuck >= 3) return { state: st.st, reason: 'stuck' }; } else stuck = 0;
    last = st.st.t;
  }
}

// Wait until PF.time.t has advanced by sec of game time (the page may render far slower than real time under
// swiftshader on a shared CPU), or wallMs passes. Resolves with the game seconds that actually passed.
async function waitGame(t, sec, wallMs, page) {
  const p = page || t.page;
  const t0 = await p.evaluate(() => window.PF.time.t);
  await p.waitForFunction(([t0, sec]) => window.PF.time.t >= t0 + sec || !window.PF.boot.isSimPhase(window.PF.phase), [t0, sec],
    { timeout: wallMs || 15000, polling: 20 }).catch(() => {});
  return (await p.evaluate(() => window.PF.time.t)) - t0;
}

// Hold a key for sec of game time (at least one rendered frame samples it), then release it.
async function holdKey(t, key, sec, page) {
  const p = page || t.page;
  await p.keyboard.down(key);
  const dt = await waitGame(t, sec, 15000, p);
  await p.keyboard.up(key);
  return dt;
}

// Effective background of an element: the first ancestor (or itself) with an opaque-ish background colour.
// Page-side helper source, injected with addScriptTag-free evaluate (functions below are passed as strings).
const PAGE_HELPERS = `
window.__pfLum = function (rgb) {
  const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
window.__pfRgba = function (s) {
  const m = /rgba?\\(([^)]+)\\)/.exec(s || '');
  if (!m) return null;
  const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number);
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
};
window.__pfBg = function (el) {
  const layers = [];
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    const c = window.__pfRgba(getComputedStyle(e).backgroundColor);
    if (c && c.a > 0) { layers.push(c); if (c.a >= 0.99) break; }
  }
  let out = { r: 255, g: 255, b: 255 };
  for (let i = layers.length - 1; i >= 0; i--) {
    const c = layers[i];
    out = { r: c.r * c.a + out.r * (1 - c.a), g: c.g * c.a + out.g * (1 - c.a), b: c.b * c.a + out.b * (1 - c.a) };
  }
  return { rgb: [out.r, out.g, out.b], opaque: !!layers.length && layers[layers.length - 1].a >= 0.99 };
};
window.__pfContrast = function (el) {
  const fg = window.__pfRgba(getComputedStyle(el).color) || { r: 0, g: 0, b: 0, a: 1 };
  const bg = window.__pfBg(el);
  const f = [fg.r * fg.a + bg.rgb[0] * (1 - fg.a), fg.g * fg.a + bg.rgb[1] * (1 - fg.a), fg.b * fg.a + bg.rgb[2] * (1 - fg.a)];
  const L1 = window.__pfLum(f), L2 = window.__pfLum(bg.rgb);
  return { ratio: (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05), fg: f.map(Math.round), bg: bg.rgb.map(Math.round), opaque: bg.opaque };
};
window.__pfVisible = function (el) {
  if (!el) return false;
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (e.hidden) return false;
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
  }
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
window.__pfText = function (el) { return (el ? el.textContent : '').replace(/\\s+/g, ' ').trim(); };
true;
`;

function installHelpers(page) { return page.evaluate(PAGE_HELPERS); }

module.exports = {
  ROOT, THREE_CDN, THREE_CDN_URLS, VENDOR_FIXTURES, VENDOR_SHIPPED, threeFile, HARD_CAP, SOUNDS, DISCLAIMER, PRIZE_TEXT,
  sleep, boot, tapBus, readTap, waitPhase, pressStart, stepUntil, waitGame, holdKey, installHelpers, PAGE_HELPERS,
};
