/* Proof of Flight · js/ui/codex.js · owner UI · the codex dialog of every repo (pauses play) · public API: PF.ui.codex */
(function () {
  'use strict';

  // Every text shown here comes from data/game-data.json and is set with textContent (GAME_DESIGN 15.3, 21).
  // The labels say what each text is: the listing's description, a quote "quoted from the repo", the
  // research "notes", "started" (with its basis) versus "last updated (profile listing)". Commit counts
  // "by him" appear only where the data states them (hisCommits). The list is rebuilt on every open from
  // PF.data.repos, so a changed data object (tests) shows as it is.

  const ui = PF.ui = PF.ui || {};
  const view = { sort: 'timeline', era: 'all', kind: 'all', q: '' };
  const SORTS = [['timeline', 'Timeline'], ['stars', 'Stars'], ['forks', 'Forks'], ['language', 'Language']];
  const KINDS = [['all', 'All kinds'], ['original', 'Originals'], ['mirror', 'Mirrors'], ['patched', 'Patched forks']];
  const CAVEAT = 'Stars and forks of forked repos may be unreliable on the listing.';

  let entries = [];       // [{repo, el, text}] for the open codex (text: the lower-cased search haystack)
  let countEl = null;
  let listEl = null;
  let emptyEl = null;
  let searchEl = null;

  // ---- search: every term must appear in the entry's own shown text (name, language, era, kind, upstream,
  // description, quote, notes, the in-game line), case- and accent-insensitive --------------------------------------
  const fold = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function haystack(r) {
    const era = D().eraById(r.era);
    return fold([r.name, r.language, era && era.name, r.forkKind, r.fork ? 'fork' : 'original', r.forkedFrom,
      r.description, r.quote, r.summary, r.detail, stripHeroRef(r.inGame), r.role === 'hero' ? 'set piece' : '',
      r.live ? 'live' : '', r.timeline && r.timeline.date, r.updated].filter(Boolean).join(' \n '));
  }
  function terms() { return fold(view.q).split(/\s+/).filter(Boolean); }

  const D = () => ui.dom;
  const plural = (n, one, many) => PF.util.fmtInt(n) + ' ' + (n === 1 ? one : many);
  const isNull = (v) => v === null || v === undefined;

  // ---- the commit span (GAME_DESIGN 5.7): never a 0 for a count the research does not give -------------------
  // On a patched fork most of his commits sit on side branches (the notes name them), so his count is never
  // attached to the default branch's count: "1,279 commits on the fork's default branch; his commits in this fork: 1".
  // solana-program-library's badge is "3 PRs + 98" (3 merged PRs on master, 98 commits on other branches).
  function hisWork(r) {
    if (isNull(r.hisCommits)) return '';
    if (!r.fork) return PF.util.fmtInt(r.hisCommits) + ' by him';
    if (typeof r.badge === 'string' && /PR/.test(r.badge)) return 'his work in this fork: ' + r.badge + ' commits';
    return 'his commits in this fork: ' + PF.util.fmtInt(r.hisCommits);
  }

  function commitSpan(r) {
    const branch = r.fork ? 'the fork\u2019s default branch' : 'the default branch';
    const him = hisWork(r);
    if (!isNull(r.firstCommit) && !isNull(r.lastCommit) && !isNull(r.commitCount) && !(r.commitCount === 0 && isNull(r.firstCommit))) {
      return r.firstCommit + ' to ' + r.lastCommit + ', ' + plural(r.commitCount, 'commit', 'commits') + ' on ' + branch + (him ? (r.fork ? '; ' : ', ') + him : '');
    }
    const known = [];
    if (!isNull(r.firstCommit)) known.push('first commit ' + r.firstCommit);
    if (!isNull(r.lastCommit)) known.push('last commit ' + r.lastCommit);
    const lead = known.length ? known.join(', ') + '; the rest is ' : '';
    return lead + 'not counted in the research' + (him ? '; ' + him : '');
  }

  function languageColor(r) {
    const d = PF.data;
    const lang = d.languages && d.languages[r.language];
    return D().hex((lang && lang.lifted) || r.languageColor || (d.constants && d.constants.noneLanguage));
  }

  function stripHeroRef(text) { return String(text || '').replace(/^HERO \d+(\.\d+)?:\s*/, ''); }

  function row(label, kids, cls) {
    const { h } = D();
    return h('div', { class: 'pf-entry-row' + (cls ? ' ' + cls : '') }, [h('dt', { text: label }), h('dd', null, kids)]);
  }

  function bestFor(r) {
    const codex = (PF.save && PF.save.get('codex')) || {};
    const b = codex[r.name] || null;
    const st = PF.run && PF.run.state;
    const sorryRun = st ? st.sorry.filter((n) => n === r.name).length : 0;
    const admittedRun = st ? st.admitted.indexOf(r.name) >= 0 : false;
    return {
      seen: !!(b && b.seen), committed: !!(b && b.committed), starsBest: b ? Number(b.starsBest) || 0 : 0,
      admittedEver: !!(b && b.admittedEver), sorryRun, admittedRun,
    };
  }

  function bestLine(r) {
    const { h, icon } = D();
    const b = bestFor(r);
    const out = [];
    if (r.rings && r.rings.count === 0) out.push(h('span', { class: 'pf-best-item', text: 'no ring (vacuous)' }));
    else out.push(h('span', { class: 'pf-best-item' + (b.committed ? ' pf-best-yes' : ' pf-best-no') }, [
      'ring ', h('span', { 'aria-hidden': 'true', text: b.committed ? '\u2713' : '\u2717' }),
      h('span', { class: 'pf-sr', text: b.committed ? ' committed' : ' not committed yet' }),
    ]));
    out.push(h('span', { class: 'pf-best-item', text: 'stars ' + PF.util.fmtInt(b.starsBest) + ' / ' + PF.util.fmtInt(r.stars) }));
    if (b.sorryRun) out.push(h('span', { class: 'pf-best-item pf-warn' }, [icon('warn'), plural(b.sorryRun, 'sorry', 'sorries') + ' this run']));
    if (b.admittedRun) out.push(h('span', { class: 'pf-best-item pf-warn pf-warn-filled' }, [icon('warnFilled'), 'admitted this run']));
    else if (b.admittedEver) out.push(h('span', { class: 'pf-best-item pf-warn' }, [icon('warn'), 'admitted in an earlier run']));
    if (!b.seen) out.push(h('span', { class: 'pf-best-item pf-muted', text: 'not reached yet' }));
    return out;
  }

  function entry(r) {
    const { h, link, icon, eraById } = D();
    const d = PF.data;
    const era = eraById(r.era);
    const el = h('article', { class: 'pf-entry pf-entry-' + r.forkKind, id: 'pf-codex-' + r.index, 'aria-labelledby': 'pf-codex-name-' + r.index });

    const head = h('header', { class: 'pf-entry-head' });
    const name = h('h3', { class: 'pf-entry-name', id: 'pf-codex-name-' + r.index }, [link(r.url, r.name)]);
    head.appendChild(h('span', { class: 'pf-entry-n', 'aria-label': 'number ' + r.n + ' of ' + d.repos.length, text: String(r.n) }));
    head.appendChild(name);
    const tags = h('p', { class: 'pf-entry-tags' });
    if (r.forkKind === 'mirror') tags.appendChild(h('span', { class: 'pf-tag pf-tag-mirror', text: 'mirror' }));
    if (r.forkKind === 'patched') {
      tags.appendChild(h('span', { class: 'pf-tag pf-tag-patched', text: 'patched' }));
      if (!isNull(r.badge)) tags.appendChild(h('span', { class: 'pf-tag pf-tag-badge' }, [h('span', { class: 'pf-tag-k', text: 'commit badge ' }), h('b', { text: String(r.badge) })]));
    }
    if (r.role === 'hero') tags.appendChild(h('span', { class: 'pf-tag pf-tag-hero', text: 'set piece' }));
    if (r.live) tags.appendChild(h('span', { class: 'pf-tag pf-tag-live', title: 'updated within 30 days of the listing', text: 'LIVE' }));
    if (era) tags.appendChild(h('span', { class: 'pf-tag pf-tag-era', text: era.name }));
    head.appendChild(tags);
    el.appendChild(head);
    if (r.fork) el.appendChild(h('p', { class: 'pf-entry-fork' }, [icon('fork'), 'fork of ', link(r.forkUrl, r.forkedFrom || r.forkUrl || '')]));

    const meta = h('p', { class: 'pf-entry-meta' });
    meta.appendChild(h('span', { class: 'pf-lang' }, [h('i', { class: 'pf-dot', style: '--c:' + languageColor(r) }),
      r.language === 'none' ? 'no language on the listing' : r.language]));
    meta.appendChild(h('span', { class: 'pf-count', 'aria-label': plural(r.stars, 'star', 'stars') }, ['\u2605 ', PF.util.fmtInt(r.stars)]));
    meta.appendChild(h('span', { class: 'pf-count', 'aria-label': plural(r.forks, 'fork', 'forks') }, [icon('fork'), PF.util.fmtInt(r.forks)]));
    el.appendChild(meta);

    const dl = h('dl', { class: 'pf-entry-facts' });
    dl.appendChild(row('Started', [r.timeline && r.timeline.label ? r.timeline.label : r.timeline.date]));
    dl.appendChild(row('Last updated (profile listing, read ' + d.listingDate + ')', [r.updated || 'not on the listing']));
    dl.appendChild(row('Commits', [commitSpan(r)]));
    if (!isNull(r.description)) {
      dl.appendChild(row('Description', [h('span', { class: 'pf-desc', text: r.description }),
        r.descriptionTruncated ? h('span', { class: 'pf-note', text: ' (\u2026 the listing truncated it)' }) : null]));
    } else {
      dl.appendChild(row('Description', [h('span', { class: 'pf-muted', text: 'none on the listing' })]));
    }
    if (!isNull(r.quote)) dl.appendChild(row('Quoted from the repo', [h('q', { class: 'pf-quote', text: r.quote })], 'pf-row-quote'));
    const notes = [];
    if (!isNull(r.summary)) notes.push(h('span', { class: 'pf-notes-p', text: r.summary }));
    if (!isNull(r.detail)) notes.push(h('span', { class: 'pf-notes-p', text: r.detail }));
    if (notes.length) dl.appendChild(row('Notes from reading the repo on ' + d.listingDate + ':', notes, 'pf-row-notes'));
    if (!isNull(r.inGame)) dl.appendChild(row('In the game:', [stripHeroRef(r.inGame)]));
    dl.appendChild(row('Your best:', bestLine(r), 'pf-row-best'));
    el.appendChild(dl);
    return el;
  }

  // ---- sorting and filters ------------------------------------------------------------------------------------------
  function ordered() {
    const list = entries.slice();
    const byIndex = (a, b) => a.repo.index - b.repo.index;
    if (view.sort === 'stars') list.sort((a, b) => b.repo.stars - a.repo.stars || byIndex(a, b));
    else if (view.sort === 'forks') list.sort((a, b) => b.repo.forks - a.repo.forks || byIndex(a, b));
    else if (view.sort === 'language') {
      const key = (r) => (r.language === 'none' ? '\uffff' : r.language.toLowerCase());
      list.sort((a, b) => (key(a.repo) < key(b.repo) ? -1 : key(a.repo) > key(b.repo) ? 1 : byIndex(a, b)));
    } else list.sort(byIndex);
    return list;
  }

  function apply() {
    if (!listEl) return;
    let shown = 0;
    const want = terms();
    for (const e of ordered()) {
      const ok = (view.era === 'all' || e.repo.era === view.era) && (view.kind === 'all' || e.repo.forkKind === view.kind) &&
        want.every((w) => e.text.indexOf(w) >= 0);
      e.el.hidden = !ok;
      if (ok) shown++;
      listEl.appendChild(e.el);
    }
    if (countEl) {
      countEl.textContent = shown === entries.length ? 'Showing all ' + shown + ' repos'
        : 'Showing ' + shown + ' of ' + entries.length + ' repos' + (want.length ? ' matching \u201c' + view.q.trim() + '\u201d' : '');
    }
    if (emptyEl) emptyEl.hidden = shown > 0;
  }

  function searchField() {
    const { h } = D();
    const input = h('input', {
      type: 'search', id: 'pf-codex-search', class: 'pf-search', value: view.q, placeholder: 'Search name, language, notes\u2026',
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', 'aria-controls': 'pf-codex-list',
    });
    input.value = view.q;
    input.addEventListener('input', () => { view.q = input.value; apply(); });
    input.addEventListener('keydown', (e) => {
      if ((e.key === 'Escape' || e.key === 'Esc') && input.value) {   // the first Esc clears the search, the next closes
        e.preventDefault(); e.stopPropagation(); input.value = ''; view.q = ''; apply();
      } else if (e.key === 'Enter') { e.preventDefault(); input.blur(); }   // phones: hide the keyboard to read
    });
    searchEl = input;
    return h('label', { class: 'pf-field pf-field-search', for: 'pf-codex-search' }, [h('span', { class: 'pf-field-label', text: 'Search' }), input]);
  }

  function select(id, label, options, key) {
    const { h } = D();
    const sel = h('select', { id, class: 'pf-select' });
    for (const [v, text] of options) {
      const o = h('option', { value: v, text });
      if (view[key] === v) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => { view[key] = sel.value; apply(); });
    return h('label', { class: 'pf-field', for: id }, [h('span', { class: 'pf-field-label', text: label }), sel]);
  }

  // ---- open and close -----------------------------------------------------------------------------------------------
  function open(opts) {
    const dialogs = ui.dialogs;
    if (!PF.data || !dialogs) return;
    const o = opts || {};
    if (dialogs.isOpen('codex')) { dialogs.close('codex', true); }
    let resume = false;
    if (PF.boot.isSimPhase(PF.phase)) {      // the codex pauses play; closing it resumes
      PF.boot.pause();
      resume = PF.phase === 'pause';
    }
    const { h, link, disclaimer } = D();
    const d = PF.data;
    const p = dialogs.panel('codex', 'Codex');
    const prof = d.profile || {};

    const intro = h('div', { class: 'pf-codex-intro' });
    intro.appendChild(h('p', { class: 'pf-codex-profile' }, [link(prof.url, String(prof.url || '').replace(/^https:\/\//, ''))]));
    if (prof.bio) {
      intro.appendChild(h('figure', { class: 'pf-bio' }, [
        h('blockquote', null, [h('q', { text: prof.bio })]),
        h('figcaption', { text: 'bio' }),
      ]));
    }
    intro.appendChild(h('p', { class: 'pf-codex-totals', text: d.totals.repos + ' repos \u00b7 ' + PF.util.fmtInt(d.totals.stars) + ' stars \u00b7 ' +
      PF.util.fmtInt(d.totals.forks) + ' forks, from the profile listing on ' + d.listingDate }));
    intro.appendChild(h('p', { class: 'pf-codex-caveat', text: CAVEAT }));
    p.body.appendChild(intro);

    const eraOpts = [['all', 'All eras']].concat(d.eras.map((e) => [e.id, e.name]));
    const controls = h('div', { class: 'pf-codex-controls', role: 'group', 'aria-label': 'Sort and filter' }, [
      select('pf-codex-sort', 'Sort by', SORTS, 'sort'),
      select('pf-codex-era', 'Era', eraOpts, 'era'),
      select('pf-codex-kind', 'Kind', KINDS, 'kind'),
    ]);
    countEl = h('p', { class: 'pf-codex-count', 'aria-live': 'polite' });
    // the search, the filters and the count stay pinned at the top of the codex while it scrolls
    p.body.appendChild(h('div', { class: 'pf-codex-bar' }, [searchField(), controls, countEl]));

    listEl = h('div', { class: 'pf-codex-list', id: 'pf-codex-list' });
    entries = d.repos.map((r) => ({ repo: r, el: entry(r), text: haystack(r) }));
    p.body.appendChild(listEl);
    emptyEl = h('p', { class: 'pf-codex-empty', hidden: true }, [
      'No repo matches that search. ',
      h('button', { type: 'button', id: 'pf-btn-codex-clear', class: 'pf-btn pf-btn-small', text: 'Clear search and filters', on: { click: () => {
        view.q = ''; view.era = 'all'; view.kind = 'all';
        if (searchEl) { searchEl.value = ''; searchEl.focus(); }
        for (const [id, k] of [['pf-codex-era', 'era'], ['pf-codex-kind', 'kind']]) { const el = document.getElementById(id); if (el) el.value = view[k]; }
        apply();
      } } }),
    ]);
    p.body.appendChild(emptyEl);
    apply();

    const foot = h('footer', { class: 'pf-codex-foot' });
    foot.appendChild(disclaimer());
    foot.appendChild(h('button', { type: 'button', id: 'pf-btn-codex-credits', class: 'pf-btn', text: 'Credits', on: { click: () => ui.menus.credits() } }));
    p.body.appendChild(foot);

    dialogs.open('codex', p.el, {
      focus: 'pf-btn-close-codex',
      onClose: () => { if (resume && PF.phase === 'pause' && !dialogs.top()) PF.boot.resume(); },
    });

    const focusName = o.focus ? String(o.focus) : null;
    if (focusName) {
      const hit = entries.find((e) => e.repo.name === focusName);
      if (hit) {
        if (hit.el.hidden) {
          view.era = 'all'; view.kind = 'all'; view.q = '';
          if (searchEl) searchEl.value = '';
          for (const [id, k] of [['pf-codex-era', 'era'], ['pf-codex-kind', 'kind']]) { const el = document.getElementById(id); if (el) el.value = view[k]; }
          apply();
        }
        const a = hit.el.querySelector('h3 a, h3 span');
        const body = p.body;                      // scroll only the dialog body, never the page
        const bar = body.querySelector('.pf-codex-bar');   // land below the pinned search bar
        body.scrollTop += hit.el.getBoundingClientRect().top - body.getBoundingClientRect().top - 8 - (bar ? bar.offsetHeight : 0);
        if (a) { if (a.tagName !== 'A') a.setAttribute('tabindex', '-1'); try { a.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    }
  }

  function close() {
    if (ui.dialogs && ui.dialogs.isOpen('codex')) ui.dialogs.close('codex');
  }

  ui.codex = { open, close };

  PF.register('module', 'codex', { order: 80, init() {}, runStart() {}, step() {}, frame() {}, reset() {}, dispose() {} });
}());
