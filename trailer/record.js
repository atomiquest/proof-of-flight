#!/usr/bin/env node
/* Proof of Flight · trailer/record.js · frame-by-frame footage recorder for the trailer (CommonJS, Playwright)
 *
 * Headless Chromium renders with SwiftShader at a few frames a second, so this recorder takes the page off the
 * wall clock: performance.now, requestAnimationFrame and setTimeout are replaced (before any game script runs)
 * by a virtual clock that only moves when the recorder ticks it. CSS animations and transitions are paused and
 * advanced by the same tick. Every tick is exactly 1/FPS s, so the frames are a constant-rate clip at true
 * game speed (PF.time.scale stays 1).
 *
 *   node trailer/record.js '<shot json>' [outDir]
 *   shot: { tag, mode: 'title' | 'jump' | 'ending' | 'probe', ... }
 *     title:  { secs, start: <secs after Start, 0 = do not press> }
 *     jump:   { repo, offset (m from the slot start, or from the tip with repo 'tip'), secs, commitAll, sorryAt }
 *     ending: { offset (default -80), secs (cap), hideSky } commitAll, then record through the print and pull-back
 *     probe:  prints the layout (slots, gates) as JSON
 *   env: PF_REPO (game tree, default the parent of this folder), FPS (default 30), W, H (1280x720), JPEG=1
 *
 * Writes <outDir>/<tag>/<tag>NNNNN.png and <outDir>/<tag>.json ({fps, frames, events}).
 */
'use strict';
const fs = require('fs'), path = require('path');
const REPO = process.env.PF_REPO || path.resolve(__dirname, '..');
const serve = require(path.join(REPO, 'tools/test/serve'));
const lib = require(path.join(REPO, 'tools/test/lib'));
const { chromium } = require('playwright');

const shot = JSON.parse(process.argv[2] || '{"mode":"probe"}');
const OUT = process.argv[3] || path.join(__dirname, 'frames');
const FPS = +(process.env.FPS || 30), W = +(process.env.W || 1280), H = +(process.env.H || 720);
const EXT = process.env.JPEG ? 'jpg' : 'png';

// Injected before the game: a virtual clock switched on by window.__vt.start().
function virtualClock() {
  const realNow = performance.now.bind(performance);
  const realRaf = window.requestAnimationFrame.bind(window);
  const realST = window.setTimeout.bind(window), realCT = window.clearTimeout.bind(window);
  const vt = window.__vt = { on: false, t: 0, raf: [], timers: new Map(), id: 1e6, seen: new WeakSet() };
  performance.now = () => (vt.on ? vt.t : realNow());
  window.requestAnimationFrame = (cb) => { if (!vt.on) return realRaf(cb); vt.raf.push(cb); return vt.raf.length; };
  window.setTimeout = (fn, ms, ...a) => {
    if (!vt.on) return realST(fn, ms, ...a);
    const id = ++vt.id; vt.timers.set(id, { due: vt.t + (+ms || 0), fn, a }); return id;
  };
  window.clearTimeout = (id) => { if (vt.timers.has(id)) vt.timers.delete(id); else realCT(id); };
  vt.start = () => { vt.t = realNow(); vt.on = true; };
  vt.tick = (ms) => {
    vt.t += ms;
    // CSS animations and transitions: pause them and move them on by the same step
    for (const an of document.getAnimations()) {
      if (!vt.seen.has(an)) { vt.seen.add(an); an.pause(); an.currentTime = ms; } else {
        if (an.playState !== 'paused') an.pause();
        an.currentTime = (an.currentTime || 0) + ms;
      }
    }
    for (const [id, tm] of [...vt.timers]) if (tm.due <= vt.t) { vt.timers.delete(id); try { tm.fn(...tm.a); } catch (e) { console.error(e); } }
    const q = vt.raf; vt.raf = [];
    for (const cb of q) { try { cb(vt.t); } catch (e) { console.error(e); } }
  };
}

(async () => {
  const srv = await serve.start({ root: REPO });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  // the two three.js CDN URLs come from vendor/ (tools/test/lib.js); any other outside URL (Google Fonts) is empty
  await ctx.route('**/*', async (r) => {
    const url = r.request().url();
    if (url.startsWith(srv.base)) return r.continue();
    const f = lib.threeFile(url);
    if (f) return r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fs.readFileSync(f) });
    return r.fulfill({ status: 200, contentType: 'text/css', body: '' });
  });
  await ctx.addInitScript(virtualClock);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  await page.goto(srv.base + 'index.html?quality=high', { waitUntil: 'load' });
  await page.waitForFunction(() => window.PF && window.PF.phase === 'title' && window.PF.boot.readyMs > 0, null, { timeout: 60000 });
  await page.waitForTimeout(6000);   // models in (real time)

  if (shot.mode === 'probe') {
    const info = await page.evaluate(() => {
      const L = window.PF.layout;
      return { slots: L.slots.map((s) => ({ i: s.index, name: s.repo.name, era: s.era, s0: Math.round(s.s0), s1: Math.round(s.s1), t0: +(+s.t0).toFixed(1), hero: !!s.hero || undefined, year: s.yearGate ? s.yearGate.year : undefined })),
        gates: L.gates.map((g) => ({ kind: g.kind, era: g.era, year: g.year, word: g.word, s: Math.round(g.s), slot: g.slot })), tip: { s0: L.tip.s0, s1: L.tip.s1 } };
    });
    console.log(JSON.stringify(info));
    await browser.close(); await srv.close(); return;
  }

  const dir = path.join(OUT, shot.tag); fs.mkdirSync(dir, { recursive: true });
  const frames = [], events = [];
  let n = 0;
  // shot.hideSky: keep the ending's sky words (the quoted bio line and its caption, the 'ending:sky' group of
  // js/ending.js) out of the footage; render-only, the run itself is unchanged
  const hideSky = () => page.evaluate(() => {
    const sc = window.PF && window.PF.render && window.PF.render.scene;
    const o = sc && sc.getObjectByName('ending:sky');
    if (o && !o.__pfHidden) { Object.defineProperty(o, 'visible', { get() { return false; }, set() {}, configurable: true }); o.__pfHidden = true; }
  });
  const tick = async (count) => {
    for (let k = 0; k < count; k++) {
      if (shot.hideSky) await hideSky();
      await page.evaluate((ms) => window.__vt.tick(ms), 1000 / FPS);
    }
  };
  const grab = async () => {
    const f = path.join(dir, shot.tag + String(n).padStart(5, '0') + '.' + EXT);
    await page.screenshot({ path: f, type: EXT === 'jpg' ? 'jpeg' : 'png', quality: EXT === 'jpg' ? 95 : undefined });
    const st = await page.evaluate(() => ({ t: window.PF.time.t, phase: window.PF.phase, s: window.PF.player ? window.PF.player.s : 0 }));
    frames.push({ i: n, file: path.basename(f), t: +st.t.toFixed(4), phase: st.phase, s: Math.round(st.s) }); n++;
    if (n % 30 === 0) console.log(shot.tag, n, st.phase, st.t.toFixed(2), 's', Math.round(st.s));
  };
  const record = async (secs, until) => {
    const total = Math.round(secs * FPS);
    for (let k = 0; k < total; k++) {
      // shot.sorryAt: seconds into the clip at which to log one sorry (the HUD's sorry flash), for the card
      if (shot.sorryAt !== undefined && k === Math.round(shot.sorryAt * FPS)) {
        await page.evaluate(() => window.PF.debug.force('sorry')); events.push({ at: n, name: 'sorry' });
      }
      await tick(1); await grab();
      if (until && await page.evaluate(until)) break;
    }
  };
  await page.evaluate(() => window.__vt.start());
  await tick(2);

  if (shot.mode === 'title') {
    await record(shot.secs || 6);
    if (shot.start) {
      events.push({ at: n, name: 'start' });
      await page.evaluate(() => document.getElementById('pf-btn-start').click());
      await tick(1);
      await page.evaluate(() => { const PF = window.PF; PF.debug.force('invulnerable', true); PF.debug.autopilot(true); });
      await record(shot.start);
    }
  } else {
    // no first-run steering hint on jumped clips (the Hints setting, off)
    await page.evaluate(() => { try { window.PF.settings.hints = false; } catch (e) { /* frozen */ } });
    await page.evaluate(() => document.getElementById('pf-btn-start').click());
    await tick(3);
    // run the first seconds of the run fast, so the opening era card ("Lambda Reef") is gone before the jump
    await page.evaluate(() => { window.PF.debug.force('invulnerable', true); window.PF.debug.autopilot(true); window.PF.debug.timeScale(16); });
    await tick(12);
    await page.evaluate(() => window.PF.debug.timeScale(1));
    await page.evaluate(([sh]) => {
      const PF = window.PF;
      PF.debug.force('invulnerable', true);
      if (sh.commitAll || sh.mode === 'ending') PF.debug.force('commitAll', true);
      PF.debug.autopilot(true);
      PF.debug.jump(sh.mode === 'ending' ? 'tip' : sh.repo, { offset: sh.offset !== undefined ? sh.offset : (sh.mode === 'ending' ? -80 : -60) });
    }, [shot]);
    await tick(shot.warm || 15);
    if (shot.mode === 'ending') await record(shot.secs || 40, () => window.PF.phase === 'end' && !!document.querySelector('.pf-end-top'));
    else await record(shot.secs || 5);
  }
  // the game's own event log (rings, pickups, gates, sounds) on game time, for syncing sound hits in the edit
  const gameEvents = await page.evaluate(() => window.PF.debug.events()).catch(() => []);
  fs.writeFileSync(path.join(OUT, shot.tag + '.json'), JSON.stringify({ fps: FPS, shot, frames, events, gameEvents }));
  console.log(shot.tag, 'done', n, 'frames');
  await browser.close(); await srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
