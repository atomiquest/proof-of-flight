/* Proof of Flight · tools/test/checks/rules.js · owner CORE · rollback, admit, fraud proof, and the perfect and imperfect console prints through the force hooks (GAME_DESIGN 11, 14, 22 items 13 and 14) · public API: check module */
'use strict';

// Headless and scripted with PF.debug.force; the autopilot stays off (it would admit on its own) and the glider
// is invulnerable, so only forced sorries count. The 0-pip choice goes through the failed dialog's buttons when
// UI has built them (#pf-btn-rollback, #pf-btn-admit), else through PF.run.rollback() / PF.run.admit(), which is
// what those buttons call (the dialog itself is checked by screens and keyboard).
//   A. Rollback: era II's gate checkpoint, score and two sorries in era II, 0 pips, Rollback -> back at the gate
//      with the checkpoint's score and pips, and era II's sorries erased (GAME_DESIGN 22.13).
//   B. Admit: 0 pips, Admit -> play continues, pips 3, the repo admitted (codex admittedEver), QED off.
//   C. Fraud proof: held at 0 pips -> 1 pip back, no dialog, the toast, grant {fraudProof, used}.
//   D. Two sorries in two repos -> two "warning: declaration uses 'sorry'" lines, "exit 0 · 2 holes · 0 axioms".
//   E. A perfect run -> "exit 0: every declaration admitted, no holes, no axioms", its source line and QED.

const lib = require('../lib');

const PERFECT = 'exit 0: every declaration admitted, no holes, no axioms';
const WARNING = "warning: declaration uses 'sorry'";

// page-side: step until one of phases (or n seconds), headless; returns the state
function stepTo([phases, maxSec]) {
  const PF = window.PF;
  let st = PF.debug.state();
  for (let k = 0; k < Math.ceil(maxSec / 0.5) && phases.indexOf(PF.phase) < 0; k++) st = PF.debug.step(0.5);
  return PF.debug.state();
}

// click a dialog button if UI built it and it is visible; else call the API it stands for
async function choose(t, id, api) {
  const shown = await t.evaluate((id) => window.__pfVisible(document.getElementById(id)), id);
  if (shown) { await t.page.click('#' + id); return 'button'; }
  await t.evaluate((api) => window.PF.run[api](), api);
  return 'api';
}

async function endRun(t) {
  // jump to the tip and step through the word gates, the print and ending:done
  await t.evaluate(() => { window.PF.debug.jump('tip', { offset: -30 }); });
  const st = await t.evaluate(stepTo, [['end'], 30]);
  const tap = await lib.readTap(t);
  const prints = tap.log.filter((e) => e.name === 'ending:print');
  const ends = tap.log.filter((e) => e.name === 'run:end');
  return { st, print: prints.length ? prints[prints.length - 1].payload : null, end: ends.length ? ends[ends.length - 1].payload : null };
}

module.exports = {
  name: 'rules',
  viewports: ['desktop'],
  url: 'index.html?test=1&quality=low',   // Low: the check reads input, DOM or rules, and frames come faster
  budgetMs: 120000,

  async run(t) {
    await lib.boot(t);
    await lib.installHelpers(t.page);
    await lib.tapBus(t, ['gate:era', 'run:failed', 'run:rollback', 'run:admit', 'grant', 'ending:print', 'run:end'],
      ['gate:era', 'run:failed', 'run:rollback', 'run:admit', 'grant', 'ending:print', 'run:end', 'player:sorry']);
    await lib.pressStart(t);
    await t.evaluate(() => {
      const PF = window.PF;
      PF.debug.headless(true);
      PF.debug.autopilot(false);
      PF.debug.force('invulnerable', true);
      PF.debug.force('commitAll', true);
    });

    // ---- A. rollback to the era II gate ----
    const a = await t.evaluate(() => {
      const PF = window.PF, L = PF.layout;
      const e2 = L.eras[1];
      const first = L.slots[e2.slot0];
      PF.debug.jump(e2.slot0, { offset: (e2.s0 - first.s0) - 25 });   // 25 m before the gate
      const before = PF.run.state.checkpoint ? PF.run.state.checkpoint.era : null;
      for (let k = 0; k < 20 && !(PF.run.state.checkpoint && PF.run.state.checkpoint.era === e2.id); k++) PF.debug.step(0.25);
      const cp = PF.run.state.checkpoint;   // the gate's snapshot is what Rollback restores (GAME_DESIGN 11)
      const sv = cp && cp.saved;
      const atGate = { era: cp && cp.era, s: cp && cp.s, score: sv ? sv.score : null, sorry: sv ? sv.sorry.length : null,
        pips: sv ? sv.pips : null, committed: sv ? sv.committed.size : null };
      PF.debug.step(8);
      PF.debug.force('sorry');
      PF.debug.step(1);
      PF.debug.force('sorry');
      const inEra = { score: PF.run.state.score, sorry: PF.run.state.sorry.length, pips: PF.run.state.pips, era: PF.run.state.era, s: PF.player.s };
      PF.debug.force('pips', 0);
      const failingAt = PF.phase;
      for (let k = 0; k < 8 && PF.phase !== 'failed'; k++) PF.debug.step(0.25);
      return { e2: e2.id, gateS: e2.s0, before, atGate, inEra, failingAt, phase: PF.phase, failedRepo: PF.run.state.failedRepo };
    });
    t.note('A', a);
    if (a.atGate.era !== a.e2) { t.fail('no checkpoint at the era II gate (gate:era from PF.stream, PATH; PF.run.checkpoint, CORE): checkpoint era ' + a.atGate.era); return; }
    if (a.atGate.pips !== 3) t.fail('pips at the era II gate are ' + a.atGate.pips + ', expected the refill to 3 (CORE run.js on gate:era from PATH stream.js)');
    if (!(a.inEra.score > a.atGate.score)) t.fail('setup: the score did not grow in era II (' + a.atGate.score + ' -> ' + a.inEra.score + ')');
    if (a.inEra.sorry !== a.atGate.sorry + 2 || a.inEra.pips !== 1) t.fail('two forced sorries gave ' + (a.inEra.sorry - a.atGate.sorry) + ' sorries and ' + a.inEra.pips + ' pips (expected 2 and 1) (CORE run.js sorry)');
    if (a.failingAt !== 'play') t.fail('0 pips changed the phase at once to ' + a.failingAt + ' (GAME_DESIGN 11: 0.2x for 0.6 s, then the dialog; CORE run.js)');
    if (a.phase !== 'failed') { t.fail('0 pips did not reach phase failed within 2 s of game time (now ' + a.phase + ') (CORE run.js)'); return; }
    const failedShown = await t.evaluate(() => window.__pfVisible(document.getElementById('pf-failed')));
    if (!failedShown) t.note('failedDialog', 'not visible (UI: PF.ui.menus.failed(repo) builds #pf-failed)');
    const howA = await choose(t, 'pf-btn-rollback', 'rollback');
    const ra = await t.evaluate(() => {
      const PF = window.PF, r = PF.run.state;
      return { phase: PF.phase, s: PF.player.s, score: r.score, sorry: r.sorry.length, pips: r.pips, committed: r.committed.size,
        cpS: r.checkpoint && r.checkpoint.s };
    });
    t.note('rollback', Object.assign({ via: howA }, ra));
    let tap = await lib.readTap(t);
    const rb = tap.log.filter((e) => e.name === 'run:rollback').pop();
    if (ra.phase !== 'play') t.fail('after Rollback the phase is ' + ra.phase + ', expected play (CORE run.js rollback)');
    if (!rb || rb.payload.era !== a.e2) t.fail('no run:rollback {era: "' + a.e2 + '"} event (got ' + JSON.stringify(rb && rb.payload) + ') (CORE run.js)');
    if (Math.abs(ra.s - a.atGate.s) > 1.0) t.fail('Rollback put the glider at s ' + ra.s.toFixed(2) + ', the era II gate checkpoint is at s ' + Number(a.atGate.s).toFixed(2) + ' (CORE run.js; PF.player.teleport, PILOT)');
    if (ra.score !== a.atGate.score) t.fail('Rollback restored score ' + ra.score + ', the gate snapshot is ' + a.atGate.score + ' (CORE run.js)');
    if (ra.sorry !== a.atGate.sorry) t.fail('Rollback left ' + ra.sorry + ' sorries, the gate snapshot had ' + a.atGate.sorry + ' (era II sorries must be erased) (CORE run.js)');
    if (ra.pips !== 3) t.fail('Rollback left ' + ra.pips + ' pips, expected 3 (CORE run.js)');
    if (ra.committed !== a.atGate.committed) t.fail('Rollback left ' + ra.committed + ' committed repos, the gate snapshot had ' + a.atGate.committed + ' (CORE run.js)');

    // ---- B. admit with sorry ----
    const b = await t.evaluate(() => {
      const PF = window.PF;
      PF.debug.step(3);
      PF.debug.force('sorry');
      PF.debug.force('pips', 0);
      for (let k = 0; k < 8 && PF.phase !== 'failed'; k++) PF.debug.step(0.25);
      return { phase: PF.phase, failedRepo: PF.run.state.failedRepo };
    });
    if (b.phase !== 'failed') { t.fail('the second 0 pips did not reach phase failed (now ' + b.phase + ') (CORE run.js)'); return; }
    const howB = await choose(t, 'pf-btn-admit', 'admit');
    const rb2 = await t.evaluate((name) => {
      const PF = window.PF, r = PF.run.state;
      const phase = PF.phase;
      const st = PF.debug.step(4);
      return { phase, pips: r.pips, admitted: r.admitted.slice(), codex: PF.save.codexBest(name, null), qed: PF.run.grade().qed,
        resultQed: PF.run.result().qed, after: st.phase, t: st.t };
    }, b.failedRepo);
    t.note('admit', Object.assign({ via: howB, repo: b.failedRepo }, rb2));
    tap = await lib.readTap(t);
    const ad = tap.log.filter((e) => e.name === 'run:admit').pop();
    if (rb2.phase !== 'play') t.fail('after Admit the phase is ' + rb2.phase + ', expected play (CORE run.js admit)');
    if (rb2.pips !== 3) t.fail('after Admit pips are ' + rb2.pips + ', expected 3 (CORE run.js admit)');
    if (rb2.admitted.indexOf(b.failedRepo) < 0) t.fail('the failed repo ' + b.failedRepo + ' is not in run.state.admitted (CORE run.js admit)');
    if (!rb2.codex || rb2.codex.admittedEver !== true) t.fail('the codex best of ' + b.failedRepo + ' is not marked admitted (PF.save.codexBest admittedEver, CORE)');
    if (rb2.qed !== false || rb2.resultQed !== false) t.fail('QED is still on after an admit (CORE run.js grade/result)');
    if (!ad || ad.payload.repo !== b.failedRepo) t.fail('no run:admit {repo: "' + b.failedRepo + '"} event (CORE run.js)');
    if (rb2.after !== 'play') t.fail('play did not continue after Admit (phase ' + rb2.after + '; CORE run.js admit, UI #pf-btn-admit)');

    // ---- C. a held fraud proof revives at once ----
    const c = await t.evaluate(() => {
      const PF = window.PF;
      PF.debug.force('grant', 'fraudProof');
      const held = PF.run.state.grants.fraudProof;
      PF.debug.force('pips', 0);
      const toasts = Array.from(document.querySelectorAll('#pf-toasts *')).map((e) => e.textContent).join(' | ');
      PF.debug.step(1.5);
      return { held, pips: PF.run.state.pips, phase: PF.phase, failing: PF.run.state.failing, toasts };
    });
    tap = await lib.readTap(t);
    const used = tap.log.filter((e) => e.name === 'grant' && e.payload && e.payload.kind === 'fraudProof' && e.payload.used);
    t.note('fraudProof', c);
    if (c.held !== 1) t.fail('force("grant", "fraudProof") did not grant it (CORE run.js grant)');
    if (c.pips !== 1 || c.phase !== 'play' || c.failing) t.fail('a held fraud proof at 0 pips gave pips ' + c.pips + ', phase ' + c.phase + ' (expected 1 pip back and no dialog) (CORE run.js)');
    if (!used.length) t.fail('no grant {kind: "fraudProof", used: true} event (CORE run.js)');
    if (c.toasts.indexOf('fraud proof: re-run and overturned') < 0) t.fail('no "fraud proof: re-run and overturned" toast in #pf-toasts (PF.ui.toast, UI)');

    // ---- D. two sorries in two repos -> two warning lines ----
    const d0 = await t.evaluate(() => {
      const PF = window.PF;
      PF.run.restart();
      PF.debug.headless(true);
      PF.debug.force('invulnerable', true);
      PF.debug.force('commitAll', true);
      const L = PF.layout;
      const pick = L.slots.filter((sl) => sl.repo.role === 'twist' && sl.repo.rings.count > 0);
      const A = pick[5].repo.name, B = pick[20].repo.name;
      PF.debug.jump(A, { offset: 20 });
      PF.debug.step(0.5);
      PF.debug.force('sorry', A);
      PF.debug.jump(B, { offset: 20 });
      PF.debug.step(0.5);
      PF.debug.force('sorry', B);
      return { A, B, sorry: PF.run.state.sorry.slice(), pips: PF.run.state.pips, phase: PF.phase };
    });
    const d = await endRun(t);
    t.note('imperfect', { repos: [d0.A, d0.B], phase: d.st.phase, t: d.st.t, lines: d.print && d.print.lines });
    if (d.st.phase !== 'end') t.fail('the imperfect run did not reach phase end after the tip (phase ' + d.st.phase + ' at t ' + d.st.t + ') (ending.js, HEROES-B)');
    if (!d.print || !Array.isArray(d.print.lines)) t.fail('no ending:print {lines} for the imperfect run (ending.js, HEROES-B)');
    else {
      const lines = d.print.lines.map((l) => String(l));
      const warn = lines.filter((l) => l.indexOf(WARNING) >= 0);
      if (warn.length !== 2) t.fail('the run with 2 sorries printed ' + warn.length + " \"warning: declaration uses 'sorry'\" line(s), expected 2 (HEROES-B ending.js lines): " + JSON.stringify(lines));
      for (const name of [d0.A, d0.B]) if (!warn.some((l) => l.indexOf('[' + name + ']') >= 0)) t.fail('no warning line names [' + name + '] (HEROES-B ending.js lines; CORE run.js result().sorryRepos): ' + JSON.stringify(warn));
      if (!lines.some((l) => l.trim() === 'exit 0 \u00b7 2 holes \u00b7 0 axioms')) t.fail('no "exit 0 \u00b7 2 holes \u00b7 0 axioms" line (HEROES-B ending.js lines; CORE run.js result().holes): ' + JSON.stringify(lines));
      if (lines.some((l) => l.trim() === 'QED' || l.indexOf(PERFECT) >= 0)) t.fail('the imperfect print claims QED or the perfect line (HEROES-B ending.js lines; CORE run.js result().perfect)');
      if (d.print.perfect !== false) t.fail('ending:print.perfect is ' + d.print.perfect + ' for a run with sorries (HEROES-B ending.js)');
    }
    if (!d.end || !d.end.result || d.end.result.qed !== false || d.end.result.holes !== 2) t.fail('run:end result for the imperfect run: ' + JSON.stringify(d.end && d.end.result && { qed: d.end.result.qed, holes: d.end.result.holes }) + ' (expected qed false, 2 holes) (CORE run.js)');
    await t.shot('imperfect');

    // ---- E. a perfect run ----
    await t.evaluate(() => {
      const PF = window.PF;
      PF.run.restart();
      PF.debug.headless(true);
      PF.debug.force('invulnerable', true);
      PF.debug.force('commitAll', true);
      window.__pfTap.log.length = 0;
    });
    const e = await endRun(t);
    t.note('perfect', { phase: e.st.phase, t: e.st.t, lines: e.print && e.print.lines, grade: e.end && e.end.result && e.end.result.grade });
    if (e.st.phase !== 'end') t.fail('the perfect run did not reach phase end (phase ' + e.st.phase + ' at t ' + e.st.t + ') (ending.js, HEROES-B)');
    if (!e.print || !Array.isArray(e.print.lines)) t.fail('no ending:print {lines} for the perfect run (ending.js, HEROES-B)');
    else {
      const lines = e.print.lines.map((l) => String(l).trim());
      if (lines.indexOf(PERFECT) < 0) t.fail('the perfect run did not print "' + PERFECT + '" (HEROES-B ending.js lines; CORE run.js result().perfect): ' + JSON.stringify(lines));
      if (lines.indexOf('(percolator-rattle README)') < 0) t.fail('the perfect line lacks its source "(percolator-rattle README)" (HEROES-B ending.js): ' + JSON.stringify(lines));
      if (lines.indexOf('QED') < 0) t.fail('the perfect run did not print QED (HEROES-B ending.js): ' + JSON.stringify(lines));
      if (lines.some((l) => l.indexOf(WARNING) >= 0 || /^axiom:/.test(l))) t.fail('the perfect print has warning or axiom lines (HEROES-B ending.js; CORE run.js result())');
      if (lines[0] !== '> verify flight 2013-05-29..2026-12-19') t.fail('the first console line is ' + JSON.stringify(lines[0]) + ' (GAME_DESIGN 14; HEROES-B ending.js)');
      if (lines.indexOf('63 declarations (1 vacuous: tcp_metrics)') < 0) t.fail('no "63 declarations (1 vacuous: tcp_metrics)" line (HEROES-B ending.js)');
      if (e.print.perfect !== true) t.fail('ending:print.perfect is ' + e.print.perfect + ' for a perfect run (HEROES-B ending.js)');
    }
    const res = e.end && e.end.result;
    if (!res || res.qed !== true || res.perfect !== true || res.grade !== 'Formally verified' || res.committedCount !== 63) {
      t.fail('run:end result for the perfect run: ' + JSON.stringify(res && { qed: res.qed, perfect: res.perfect, grade: res.grade, committed: res.committedCount }) + ' (expected QED, perfect, Formally verified, 63) (CORE run.js)');
    }
    const shown = await t.evaluate(() => ({ console: window.__pfText(document.getElementById('pf-console')), end: window.__pfVisible(document.getElementById('pf-end')) }));
    if (shown.console && shown.console.indexOf(PERFECT) < 0) t.fail('#pf-console is there but does not show the perfect line (UI menus.console)');
    if (!shown.console) t.note('console', '#pf-console not found or empty (UI: PF.ui.menus.console)');
    await t.shot('perfect');
  },
};
