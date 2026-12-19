#!/usr/bin/env node
/* Proof of Flight · tools/test/run.js · owner CORE · Playwright runner for the acceptance checks (CommonJS) · public API: none (CLI) */
'use strict';

// node tools/test/run.js [--only <check>[,<check>...]] [--headed] [--rendered] [--viewport <name>[,<name>...]]
//
// Serves the repo root (serve.js), runs every check in tools/test/checks/ (one CommonJS module each),
// writes tools/test/out/<check>-<viewport>.png and tools/test/out/report.json, prints one JSON line per
// check and exits 0 when every check passes. A check module exports:
//   { name, viewports?: ['small', 'phone', 'pane', 'desktop'] | null (static, no browser),
//     url?: 'index.html?test=1', budgetMs?, context?: {...playwright context options},
//     initScript?: string | function, async run(t) }
// where t = { page, context, base, root, out, viewport, vpName, args, rec, fail(msg), note(key, value),
//             shot(suffix?), goto(url?), waitForTitle(ms?), evaluate(fn, arg) }.
// Capture rules (ARCHITECTURE 18): console errors, page errors, failed requests and HTTP >= 400 fail the
// check; warnings are recorded only. Network: same origin continues, fonts.googleapis.com gets an empty
// stylesheet and fonts.gstatic.com a 204, the two three.js CDN URLs index.html loads (lib.THREE_CDN) are answered from the local r128 byte copies in vendor/ (else $THREE_DIR) and are not
// failures, any other CDN request is answered from vendor/ when it names a three.js file but recorded as a
// failure, and every other host is aborted and recorded as a failure.
// t also has: newPage() (another page in the same context, with the same capture), cdp(page?) (a CDP session,
// for real touch input), wait(ms) and lib (tools/test/lib.js).

const fs = require('fs');
const path = require('path');
const serve = require('./serve');
const lib = require('./lib');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(__dirname, 'out');
const CHECKS_DIR = path.join(__dirname, 'checks');
const TOTAL_BUDGET_MS = 10 * 60 * 1000;
const ORDER = ['boot', 'sandbox', 'ship', 'screens', 'themes', 'autopilot', 'rendered', 'touch', 'keyboard', 'motion',
  'nostorage', 'hot', 'audio', 'rules', 'honesty', 'leak'];
const VIEWPORTS = {
  small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  pane: { viewport: { width: 720, height: 900 }, deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const CHROMIUM_ARGS = ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
const CDN_HOSTS = new Set(['cdnjs.cloudflare.com', 'cdn.jsdelivr.net']);
const VENDOR = { 'three.min.js': 'vendor/three.min.js', 'GLTFLoader.js': 'vendor/GLTFLoader.js' };

function parseArgs(argv) {
  const a = { only: null, headed: false, rendered: false, viewports: null };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--only') a.only = String(argv[++i] || '').split(',').filter(Boolean);
    else if (k === '--headed') a.headed = true;
    else if (k === '--rendered') a.rendered = true;
    else if (k === '--viewport') a.viewports = String(argv[++i] || '').split(',').filter(Boolean);
    else if (k === '-h' || k === '--help') { process.stdout.write('usage: node tools/test/run.js [--only <check>] [--headed] [--rendered] [--viewport <name>]\n'); process.exit(0); }
    else { process.stderr.write('run.js: unknown argument ' + k + '\n'); process.exit(2); }
  }
  return a;
}

function loadChecks(only) {
  const files = fs.existsSync(CHECKS_DIR) ? fs.readdirSync(CHECKS_DIR).filter((f) => f.endsWith('.js')) : [];
  const checks = files.map((f) => {
    const m = require(path.join(CHECKS_DIR, f));
    if (!m.name) m.name = path.basename(f, '.js');
    return m;
  });
  const rank = (n) => { const k = ORDER.indexOf(n); return k < 0 ? ORDER.length : k; };
  checks.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name));
  if (!only) return checks;
  const missing = only.filter((n) => !checks.some((c) => c.name === n));
  if (missing.length) { process.stderr.write('run.js: no check named ' + missing.join(', ') + '\n'); process.exit(2); }
  return checks.filter((c) => only.indexOf(c.name) >= 0);
}

function intercept(base, rec) {
  return async (route) => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    let host = '';
    try { host = new URL(url).hostname; } catch (e) { host = ''; }
    if (host === 'fonts.googleapis.com') return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    if (host === 'fonts.gstatic.com') return route.fulfill({ status: 204, body: '' });
    if (lib.THREE_CDN[url]) {   // index.html's three.js tags (crossorigin="anonymous", so the answer carries CORS)
      const file = lib.threeFile(url);
      if (file) {
        return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(file) });
      }
      rec.failures.push('no local copy for ' + url + ' (vendor/ fixture missing and $THREE_DIR unset)');
      rec.aborted.add(url);
      return route.abort();
    }
    if (CDN_HOSTS.has(host)) {
      rec.failures.push('CDN request (the game must not need a CDN): ' + url);
      const file = Object.keys(VENDOR).find((k) => url.endsWith('/' + k));
      if (file) return route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(path.join(ROOT, VENDOR[file])) });
      rec.aborted.add(url);
      return route.abort();
    }
    rec.failures.push('request to an outside host: ' + url);
    rec.aborted.add(url);
    return route.abort();
  };
}

async function pageSession(browser, base, check, vpName, args) {
  const rec = { errors: [], failures: [], warnings: [], fails: [], notes: {}, aborted: new Set(), navigating: false };
  const options = Object.assign({}, VIEWPORTS[vpName], check.context || {});
  const context = await browser.newContext(options);
  await context.route('**/*', intercept(base, rec));
  if (check.initScript) await context.addInitScript(check.initScript);
  let pageN = 0;
  const capture = (page) => {
    const tag = pageN++ ? '[page ' + pageN + '] ' : '';
    page.on('console', (msg) => {
      const type = msg.type();
      if (type === 'error') rec.errors.push(tag + 'console.error: ' + msg.text());
      else if (type === 'warning') rec.warnings.push(tag + msg.text());
    });
    page.on('pageerror', (err) => rec.errors.push(tag + 'pageerror: ' + ((err && (err.stack || err.message)) || err)));
    page.on('requestfailed', (req) => {
      if (rec.aborted.has(req.url())) return;
      const f = req.failure();
      // a navigation away (or a closed page) cancels requests in flight; that is not the game's failure
      if (f && /ERR_ABORTED|NS_BINDING_ABORTED/.test(f.errorText) && (page.isClosed() || rec.navigating)) return;
      rec.failures.push(tag + 'request failed: ' + req.url() + (f ? ' (' + f.errorText + ')' : ''));
    });
    page.on('response', (res) => { if (res.status() >= 400) rec.failures.push(tag + 'HTTP ' + res.status() + ': ' + res.url()); });
    page.setDefaultTimeout(20000);
    return page;
  };
  const page = capture(await context.newPage());
  let shots = 0;
  const t = {
    page, context, base, root: ROOT, out: OUT, viewport: VIEWPORTS[vpName], vpName, args, rec,
    fail(msg) { rec.fails.push(String(msg)); },
    note(key, value) { rec.notes[key] = value; },
    lib,
    async shot(suffix, onPage) {
      shots++;
      const file = path.join(OUT, check.name + '-' + vpName + (suffix ? '-' + suffix : '') + '.png');
      await (onPage || page).screenshot({ path: file });
      return file;
    },
    async goto(url, onPage) {
      rec.navigating = true;   // requests a navigation cancels are not failures
      try { return await (onPage || page).goto(base + (url || check.url || 'index.html?test=1'), { waitUntil: 'load', timeout: 30000 }); } finally { rec.navigating = false; }
    },
    async reload(onPage) {
      rec.navigating = true;
      try { return await (onPage || page).reload({ waitUntil: 'load', timeout: 30000 }); } finally { rec.navigating = false; }
    },
    async waitForTitle(ms, onPage) {
      await (onPage || page).waitForFunction(() => !!(window.PF && window.PF.boot && window.PF.boot.readyMs > 0 && window.PF.phase === 'title'),
        null, { timeout: ms || 20000, polling: 50 });
    },
    evaluate(fn, arg) { return page.evaluate(fn, arg); },
    async newPage() { return capture(await context.newPage()); },
    cdp(onPage) { return context.newCDPSession(onPage || page); },
    wait(ms) { return new Promise((r) => setTimeout(r, ms)); },
  };
  return { t, rec, context, shotsTaken: () => shots };
}

// Screenshots of an earlier run of this check at this viewport go first, so out/ never mixes runs.
function clearShots(prefix) {
  let files = [];
  try { files = fs.readdirSync(OUT); } catch (e) { return; }
  for (const f of files) {
    if (f.endsWith('.png') && (f === prefix + '.png' || f.startsWith(prefix + '-'))) {
      try { fs.unlinkSync(path.join(OUT, f)); } catch (e) { /* already gone */ }
    }
  }
}

function withTimeout(promise, ms, label) {
  let timer = null;
  const guard = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(label + ' timed out after ' + ms + ' ms')), ms); });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

async function runCheck(check, env) {
  const started = Date.now();
  const result = { check: check.name, ok: true, ms: 0, viewports: {}, failures: [], notes: {} };
  if (check.viewports === null || check.static) {
    try {
      const r = (await withTimeout(Promise.resolve(check.run({ root: ROOT, base: env.base, args: env.args, out: OUT })), check.budgetMs || 60000, check.name)) || {};
      result.failures = r.failures || [];
      result.notes = r.notes || {};
    } catch (e) {
      result.failures.push('threw: ' + ((e && (e.stack || e.message)) || e));
    }
    result.ok = result.failures.length === 0;
  } else {
    const names = (check.viewports || ['desktop']).filter((n) => !env.args.viewports || env.args.viewports.indexOf(n) >= 0);
    for (const vpName of names) {
      const vStart = Date.now();
      clearShots(check.name + '-' + vpName);
      const browser = await env.browser();
      const { t, rec, context, shotsTaken } = await pageSession(browser, env.base, check, vpName, env.args);
      let threw = null;
      try {
        await withTimeout(Promise.resolve(check.run(t)), check.budgetMs || 60000, check.name + '@' + vpName);
        if (!shotsTaken()) await t.shot();
      } catch (e) {
        threw = (e && (e.stack || e.message)) || String(e);
        try { await t.shot('error'); } catch (e2) { /* the page may be gone */ }
      }
      await context.close().catch(() => {});
      const failures = rec.errors.concat(rec.failures, rec.fails, threw ? ['threw: ' + threw] : []);
      result.viewports[vpName] = { ok: failures.length === 0, ms: Date.now() - vStart, failures, warnings: rec.warnings.length, notes: rec.notes };
      if (rec.warnings.length) result.viewports[vpName].warningSample = rec.warnings.slice(0, 5);
      if (failures.length) result.ok = false;
    }
  }
  result.ms = Date.now() - started;
  return result;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const checks = loadChecks(args.only);
  fs.mkdirSync(OUT, { recursive: true });
  const server = await serve.start({ root: ROOT });
  let browserP = null;
  const env = {
    base: server.base, args,
    browser() {
      if (!browserP) {
        const { chromium } = require('playwright');
        browserP = chromium.launch({ headless: !args.headed, args: CHROMIUM_ARGS });
      }
      return browserP;
    },
  };
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const results = [];
  for (const check of checks) {
    if (Date.now() > deadline) { results.push({ check: check.name, ok: false, ms: 0, failures: ['skipped: the 10-minute budget ran out'] }); continue; }
    const r = await runCheck(check, env);
    results.push(r);
    process.stdout.write(JSON.stringify(r) + '\n');
  }
  if (browserP) await (await browserP).close().catch(() => {});
  await server.close();
  const ok = results.every((r) => r.ok);
  const report = { date: new Date().toISOString(), ok, args: { only: args.only, rendered: args.rendered, viewports: args.viewports }, checks: results };
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1) + '\n');
  process.exit(ok ? 0 : 1);
}

main().catch((e) => {
  process.stderr.write('run.js: ' + ((e && (e.stack || e.message)) || e) + '\n');
  process.exit(1);
});
