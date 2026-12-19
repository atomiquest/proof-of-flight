/* Proof of Flight · tools/test/checks/hot.js · owner CORE · claude.hot snapshot round trip resumes paused at the same slot (GAME_DESIGN 20, 22 item 11) · public API: check module */
'use strict';

// The shim is exactly ARCHITECTURE 18's: window.claude = {hot: {data, ready(fn){fn(this.data)}, snapshot(fn){this.fn = fn}}}.
// Page A boots with an end-phase snapshot ({v: 1, phase: 'end'}), which boot must ignore (title, no run), plays
// into a twist slot of era II (GAME_DESIGN 20 moves a restore inside a hero to 40 m before its s0, so the "same
// slot" case is a twist) and takes the snapshot. Page B boots with it and must come up paused in the
// same slot with the same run; its own snapshot must match the first. Page C boots with a snapshot taken inside a
// hero and must resume 40 m before that hero's s0.

const lib = require('../lib');

const FIELDS = ['v', 'phase', 's', 'x', 'y', 't', 'score', 'streak', 'pips', 'sorry', 'admitted', 'committed', 'axioms', 'stars',
  'boost', 'gun', 'flags', 'era', 'settings'];   // GAME_DESIGN 20
const SAME = ['v', 'mode', 's', 'x', 'y', 't', 'score', 'streak', 'pips', 'sorry', 'admitted', 'axioms', 'stars', 'boost', 'gun',
  'flags', 'era', 'motes', 'tokens', 'grants', 'heroResults'];

const shim = (data) => 'window.claude = { hot: { data: ' + JSON.stringify(data) +
  ', ready(fn) { fn(this.data); }, snapshot(fn) { this.fn = fn; } } };';

function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

async function bootWith(t, data) {
  const page = await t.newPage();
  await page.addInitScript(shim(data));
  await t.goto(null, page);
  // boot:ready; a restore (boot step 11) runs in the same synchronous stretch, so the phase is final by then
  await page.waitForFunction(() => !!(window.PF && window.PF.boot && window.PF.boot.readyMs > 0 && window.PF.phase !== 'boot'), null, { timeout: 20000, polling: 50 });
  await page.evaluate(() => window.PF.debug.headless(true));   // no rendering needed from here
  return page;
}

// in the page: the run as the restore sees it
function runView() {
  const PF = window.PF, r = PF.run.state;
  const slot = PF.layout.slotAt(PF.player.s);
  return { phase: PF.phase, active: r.active, s: PF.player.s, slot, repo: PF.layout.slots[slot].repo.name, t: PF.time.t,
    score: r.score, pips: r.pips, sorry: r.sorry.slice(), committed: Array.from(r.committed).sort(), era: r.era,
    pauseDialog: !!(document.getElementById('pf-pause') && window.__pfVisible && window.__pfVisible(document.getElementById('pf-pause'))) };
}

module.exports = {
  name: 'hot',
  viewports: ['desktop'],
  url: 'index.html?test=1&quality=low',   // nothing here needs rendering; Low keeps the four boots light
  budgetMs: 120000,

  async run(t) {
    // ---- page A: an end-phase snapshot is ignored; register, title snapshot, play, snapshot in a twist slot and in a hero ----
    await t.page.addInitScript(shim({ v: 1, phase: 'end' }));
    await lib.boot(t);
    await t.evaluate(() => window.PF.debug.headless(true));
    const ign = await t.evaluate(() => ({ phase: window.PF.phase, active: window.PF.run.state.active }));
    if (ign.phase !== 'title' || ign.active) t.fail('an end-phase snapshot was not ignored: phase ' + ign.phase + ', run active ' + ign.active + ' (CORE boot.js step 11)');
    const reg = await t.evaluate(() => ({ fn: typeof (window.claude && window.claude.hot && window.claude.hot.fn), title: window.claude.hot.fn ? window.claude.hot.fn() : null }));
    if (reg.fn !== 'function') { t.fail('boot did not register claude.hot.snapshot(fn) (CORE boot.js step 0)'); return; }
    if (!same(reg.title, { v: 1, phase: 'title' })) t.fail('the snapshot at the title is ' + JSON.stringify(reg.title) + ', expected {"v":1,"phase":"title"} (CORE run.js snapshot)');

    await lib.pressStart(t);
    const a = await t.evaluate(() => {
      const PF = window.PF;
      PF.debug.force('invulnerable', true);   // only the forced sorry below counts
      PF.debug.force('commitAll', true);      // earlier slots commit, so the run has a score to carry
      const L = PF.layout;
      const e2 = L.eras[1];
      const slot = L.slots.find((sl) => sl.era === e2.id && sl.repo.role === 'twist' && sl.index > e2.slot0 + 1);
      PF.debug.jump(slot.index, { offset: 0 });
      PF.debug.step(0.6);
      PF.debug.force('sorry');
      PF.debug.step(0.2);
      const fn = window.claude.hot.fn;
      const st0 = JSON.stringify([PF.debug.state(), PF.run.state.streak, PF.run.state.sorry, Array.from(PF.run.state.committed)]);
      const ev0 = PF.debug.events().length;
      const snap = fn();
      const N = 200;
      const t0 = performance.now();
      for (let i = 0; i < N; i++) fn();
      const ms = (performance.now() - t0) / N;
      const again = fn();
      const st1 = JSON.stringify([PF.debug.state(), PF.run.state.streak, PF.run.state.sorry, Array.from(PF.run.state.committed)]);
      const ev1 = PF.debug.events().length;
      const view = { slot: slot.index, repo: slot.repo.name, s0: slot.s0, s1: slot.s1, s: PF.player.s };
      // and one inside a hero: toaster, 100 m past its s0
      const hero = L.slotOf('toaster') && L.slotOf('toaster').index > slot.index ? 'toaster' : L.slots.filter((sl) => sl.repo.role === 'hero' && sl.index > slot.index)[0].repo.name;
      PF.debug.jump(hero, { offset: 100 });
      PF.debug.step(0.1);
      const heroSnap = fn();
      const hs = L.slotOf(hero);
      return { snap, again, ms, sideEffects: st0 !== st1 || ev0 !== ev1, view, hero: { name: hero, s0: hs.s0, s: PF.player.s, snap: heroSnap } };
    });
    t.note('snapshotMs', Math.round(a.ms * 1000) / 1000);
    t.note('slot', a.view);
    const snap = a.snap;
    const lost = FIELDS.filter((k) => !(k in snap));
    if (lost.length) t.fail('the snapshot lacks GAME_DESIGN 20 field(s) ' + lost.join(', ') + ' (CORE run.js snapshot)');
    if (!same(JSON.parse(JSON.stringify(snap)), snap)) t.fail('the snapshot is not plain JSON (CORE run.js snapshot)');
    if (!same(snap, a.again)) t.fail('two snapshots in a row differ (CORE run.js snapshot)');
    if (a.ms >= 1) t.fail('the snapshot takes ' + a.ms.toFixed(3) + ' ms, over the 1 ms budget (CORE run.js snapshot)');
    if (a.sideEffects) t.fail('taking snapshots changed the run or emitted events (CORE run.js snapshot)');
    if (snap.phase !== 'play') t.fail('the snapshot in play has phase ' + snap.phase + ' (CORE run.js snapshot)');
    if (!(snap.s > a.view.s0 && snap.s < a.view.s1)) t.fail('setup: the snapshot s ' + snap.s + ' is not inside ' + a.view.repo + ' (' + a.view.s0 + '..' + a.view.s1 + ')');

    // ---- page B: restore, compare, resume ----
    const pb = await bootWith(t, snap);
    await lib.installHelpers(pb);
    const b = await pb.evaluate(runView);
    t.note('restored', { phase: b.phase, repo: b.repo, s: b.s });
    if (!b.active) t.fail('the hot restore did not reopen the run (PF.run.restore, CORE)');
    if (b.phase !== 'pause') t.fail('the hot restore came up in phase ' + b.phase + ', expected pause (CORE boot.js step 11)');
    if (b.slot !== a.view.slot) t.fail('the restore resumed in slot ' + b.slot + ' (' + b.repo + '), expected ' + a.view.slot + ' (' + a.view.repo + ') (CORE run.js restore, PILOT player.teleport)');
    if (Math.abs(b.s - snap.s) > 0.01) t.fail('the restore put the glider at s ' + b.s + ', the snapshot says ' + snap.s + ' (CORE run.js restore; PILOT player.teleport and reset)');
    if (b.score !== snap.score || b.pips !== snap.pips || !same(b.sorry, snap.sorry) || !same(b.committed, snap.committed.slice().sort()) ||
        Math.abs(b.t - snap.t) > 1e-9 || b.era !== snap.era) {
      t.fail('the restored run differs: ' + JSON.stringify({ score: [b.score, snap.score], pips: [b.pips, snap.pips], sorry: [b.sorry.length, snap.sorry.length],
        committed: [b.committed.length, snap.committed.length], t: [b.t, snap.t], era: [b.era, snap.era] }) + ' (CORE run.js restore)');
    }
    if (!b.pauseDialog) t.note('pauseDialog', 'not shown (UI: PF.ui.menus.pause() opens #pf-pause when called in phase pause)');
    const b2 = await pb.evaluate(() => window.claude.hot.fn());
    const diff = SAME.filter((k) => k !== 'phase' && !same(b2[k], snap[k]));
    if (!same((b2.committed || []).slice().sort(), snap.committed.slice().sort())) diff.push('committed');
    if (diff.length) t.fail('the round trip changed ' + diff.map((k) => k + ' ' + JSON.stringify(snap[k]) + ' -> ' + JSON.stringify(b2[k])).join('; ').slice(0, 600) + ' (CORE run.js snapshot/restore)');
    if (!b2.checkpoint || !snap.checkpoint || b2.checkpoint.era !== snap.checkpoint.era || b2.checkpoint.s !== snap.checkpoint.s) {
      t.fail('the checkpoint did not survive the round trip (CORE run.js)');
    }
    const resumed = await pb.evaluate(() => {
      const PF = window.PF;
      PF.debug.headless(true);
      PF.boot.resume();
      const phase = PF.phase;
      const s0 = PF.player.s;
      const st = PF.debug.step(2);
      return { phase, ds: st.s - s0, after: st.phase };
    });
    if (resumed.phase !== 'play') t.fail('PF.boot.resume() after the restore went to ' + resumed.phase + ', expected play (CORE boot.js)');
    if (!(resumed.ds > 10)) t.fail('after resuming, 2 s of steps moved the glider ' + resumed.ds.toFixed(2) + ' m (CORE boot.js resume; PILOT player.js speed after reset)');
    await t.shot('restored', pb);
    await pb.close();

    // ---- page C: a snapshot inside a hero resumes 40 m before its s0 ----
    const pc = await bootWith(t, a.hero.snap);
    const c = await pc.evaluate(() => ({ phase: window.PF.phase, s: window.PF.player.s }));
    const want = a.hero.s0 - 40;
    if (c.phase !== 'pause') t.fail('a restore inside ' + a.hero.name + ' came up in phase ' + c.phase + ', expected pause (CORE boot.js step 11)');
    if (Math.abs(c.s - want) > 0.01) t.fail('a snapshot inside ' + a.hero.name + ' (s ' + a.hero.s.toFixed(1) + ') resumed at s ' + c.s.toFixed(2) + ', expected ' + want.toFixed(2) + ' (40 m before its s0, GAME_DESIGN 20; CORE run.js restore)');
    await pc.close();
  },
};
