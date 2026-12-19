/* Proof of Flight · js/ui/card.js · owner UI · the 2-line repo card on repo:approach · public API: PF.ui.card */
(function () {
  'use strict';

  // GAME_DESIGN 8 (card text) and 15.2. Line 1: name · "fork of owner/repo" · language dot and name ·
  // ★ stars · fork glyph forks · "started" date · LIVE chip. Line 2: the description verbatim, else the
  // quote labelled "from the repo", else a fact line labelled "notes" (data card.line2 / line2Source).
  // It shows 2.0 s before a repo's first ring (repo:approach; repo:enter if that never came) and stays
  // 2.5 s of game time. When line 1 would wrap it drops the started date, then the language name, and on the
  // narrowest phones a fork's "fork of" text (its landmark carries the same stamp; the codex shows it all).

  const ui = PF.ui = PF.ui || {};
  const SHOW_SEC = 2.5;
  const REPEAT_SEC = 5;       // approach and enter of the same pass show one card
  let el = null;
  let hideAt = -1;
  let shownName = null;
  let shownT = -Infinity;
  let shownIndex = -1;
  let fadeTimer = 0;

  function lineTwo(r) {
    const { h } = ui.dom;
    const c = r.card || {};
    const text = c.line2 === null || c.line2 === undefined ? '' : String(c.line2);
    const p = h('p', { class: 'pf-card-l2' });
    if (c.line2Source === 'quote') {
      p.appendChild(h('span', { class: 'pf-card-label', text: 'from the repo' }));
      p.appendChild(h('q', { text }));
    } else if (c.line2Source === 'fact') {
      p.appendChild(h('span', { class: 'pf-card-label', text: 'notes' }));
      p.appendChild(document.createTextNode(text));
    } else {
      p.appendChild(document.createTextNode(text));
    }
    return p;
  }

  function fill(r) {
    const { h, icon, hex, fmt } = ui.dom;
    const lang = PF.data.languages[r.language];
    const color = hex((lang && lang.lifted) || r.languageColor);
    el.textContent = '';
    el.className = 'pf-panel pf-card-' + r.forkKind + (r.role === 'hero' ? ' pf-card-hero' : '');
    // GAME_DESIGN 5.7: a fork-HEAD date is approximate, and a repo with no commits only has its listing date
    const basis = r.timeline.basis;
    const date = h('span', { class: 'pf-card-date', text: (basis === 'LU' ? 'listed ' : basis === 'FH' ? 'started about ' : 'started ') + r.timeline.date });
    const langName = h('span', { class: 'pf-card-langname', text: r.language === 'none' ? 'no language' : r.language });
    const fork = r.fork ? h('span', { class: 'pf-card-fork', text: 'fork of ' + (r.forkedFrom || '') }) : null;
    const l1 = h('p', { class: 'pf-card-l1' }, [
      h('b', { class: 'pf-card-name', text: r.name }),
      fork,
      h('span', { class: 'pf-card-lang' }, [h('i', { class: 'pf-dot', style: '--c:' + color }), langName]),
      h('span', { class: 'pf-card-count', text: '\u2605 ' + fmt(r.stars) }),
      h('span', { class: 'pf-card-count' }, [icon('fork'), fmt(r.forks)]),
      date,
      r.live ? h('span', { class: 'pf-tag pf-tag-live', text: 'LIVE' }) : null,
    ]);
    el.appendChild(l1);
    el.appendChild(lineTwo(r));
    return { l1, date, langName, fork };
  }

  function overflows(node) { return node.scrollHeight > node.clientHeight + 1; }

  function show(repo) {
    if (!el) el = document.getElementById('pf-card');
    if (!el || !PF.data || !ui.dom) return;
    const r = ui.dom.repoByName(repo);
    if (!r) return;
    clearTimeout(fadeTimer);
    const parts = fill(r);
    el.hidden = false;
    el.classList.remove('pf-card-out');
    void el.offsetWidth;
    el.classList.add('pf-card-in');
    if (overflows(parts.l1)) parts.date.hidden = true;
    if (overflows(parts.l1)) parts.langName.hidden = true;
    if (parts.fork && overflows(parts.l1)) parts.fork.hidden = true;   // the landmark carries its own "fork of" stamp
    shownName = r.name;
    shownIndex = typeof r.index === 'number' ? r.index : -1;
    shownT = PF.time.t;
    hideAt = PF.time.t + SHOW_SEC;
  }

  function hide(now) {
    hideAt = -1;
    if (!el || el.hidden) return;
    clearTimeout(fadeTimer);
    if (now) { el.hidden = true; el.classList.remove('pf-card-in', 'pf-card-out'); return; }
    el.classList.remove('pf-card-in');
    el.classList.add('pf-card-out');
    fadeTimer = setTimeout(() => { el.hidden = true; el.classList.remove('pf-card-out'); }, 200);
  }

  function onRepo(p) {
    if (!p || !p.repo || !PF.run.state.active) return;
    if (p.repo === shownName && PF.time.t - shownT < REPEAT_SEC && PF.time.t >= shownT) return;
    show(p.repo);
  }

  ui.card = { show, hide: () => hide(false) };

  PF.register('module', 'card', {
    order: 80,
    init() {
      el = document.getElementById('pf-card');
      PF.bus.on('repo:approach', onRepo);
      PF.bus.on('repo:enter', onRepo);
      PF.bus.on('run:start', () => { shownName = null; shownT = -Infinity; hide(true); });
      PF.bus.on('run:rollback', () => { shownName = null; shownT = -Infinity; hide(true); });
      PF.bus.on('phase:change', (p) => { if (p.to === 'title' || p.to === 'end' || p.to === 'ending') hide(true); });
    },
    runStart() {},
    step() {
      if (hideAt < 0) return;
      if (PF.time.t >= hideAt) { hide(false); return; }
      // a jump (debug, rollback, hot restore) past the card's repo retires it at once
      if (shownIndex >= 0 && PF.layout && PF.layout.slots && PF.layout.slots.length && PF.layout.slotAt(PF.player.s) > shownIndex + 1) hide(true);
    },
    frame() {},
    reset() {},
    dispose() {},
  });
}());
