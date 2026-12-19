/* Proof of Flight · js/ui/menus.js · owner UI · title, pause, settings, credits, failed dialog, end panel, console overlay, toasts · public API: PF.ui.menus, PF.ui.toast, PF.ui.live */
(function () {
  'use strict';

  // Also defines the UI's shared helpers, used by hud.js, card.js and codex.js at runtime:
  //   PF.ui.dom     = { h, append, icon, link, safeUrl, disclaimer, fmt, repoByName, eraById, gunGlyph }
  //   PF.ui.dialogs = { open, close, closeAll, top, isOpen, panel }
  // Every text that comes from data is set with textContent; outside links are plain <a href> with no
  // target, and only to the hosts ARCHITECTURE 19 allows. Dialogs are modal: the rest of the UI is inert,
  // Tab is trapped in the top dialog and Esc closes it (except the failed dialog and the end panel).

  const ui = PF.ui = PF.ui || {};
  const $ = (id) => document.getElementById(id);
  const SVGNS = 'http://www.w3.org/2000/svg';
  const LINK_PREFIXES = ['https://github.com/', 'https://www.kenney.nl', 'https://creativecommons.org/'];
  const CONSOLE_CPS = 40;            // characters per second of game time (GAME_DESIGN 14)
  const TOAST_MS = 1200;
  const MAX_TOASTS = 2;
  const ADMIT_KEY_GUARD_MS = 400;    // a held A (steering left) must not admit the moment the dialog opens
  const KEY_GUARD_MS = 450;          // the same for a held Space or Enter on a dialog's focused button
  const isSim = (phase) => !!(PF.boot && PF.boot.isSimPhase(phase));

  // ---- DOM helpers --------------------------------------------------------------------------------------
  function append(el, kids) {
    const list = Array.isArray(kids) ? kids : [kids];
    for (const k of list) {
      if (k === null || k === undefined || k === false) continue;
      el.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k);
    }
    return el;
  }

  // h('p', {class, text, id, on: {click}, ...attributes}, children)
  function h(tag, props, kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'text') el.textContent = String(v);
        else if (k === 'class') el.className = v;
        else if (k === 'on') for (const ev of Object.keys(v)) el.addEventListener(ev, v[ev]);
        else if (k === 'href') { /* links only through link() */ }
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    if (kids !== undefined && kids !== null) append(el, kids);
    return el;
  }

  // Inline SVG icons written in code (no emoji, no icon fonts). [tag, attributes] per shape.
  const S = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const sk = (extra) => Object.assign({}, S, extra);
  const ICONS = {
    pause: [['rect', { x: 6, y: 5, width: 4.2, height: 14, rx: 1.3 }], ['rect', { x: 13.8, y: 5, width: 4.2, height: 14, rx: 1.3 }]],
    boost: [['path', sk({ d: 'M6 12.5 12 6.5l6 6', 'stroke-width': 2.8 })], ['path', sk({ d: 'M6 18.5 12 12.5l6 6', 'stroke-width': 2.8 })]],
    close: [['path', sk({ d: 'M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5', 'stroke-width': 2.4 })]],
    glider: [['path', { d: 'M12 2.5 20.5 20 12 15.6 3.5 20Z' }]],
    gliderOutline: [['path', sk({ d: 'M12 3.6 19.2 19 12 15.2 4.8 19Z', 'stroke-width': 1.8 })]],
    fork: [['circle', sk({ cx: 7, cy: 5.5, r: 2.3, 'stroke-width': 1.9 })], ['circle', sk({ cx: 17, cy: 5.5, r: 2.3, 'stroke-width': 1.9 })],
      ['circle', sk({ cx: 12, cy: 18.5, r: 2.3, 'stroke-width': 1.9 })],
      ['path', sk({ d: 'M7 7.8v1.7c0 1.5 1 2.5 2.5 2.5h5c1.5 0 2.5-1 2.5-2.5V7.8M12 12v4.2', 'stroke-width': 1.9 })]],
    check: [['path', sk({ d: 'M5 12.5 10 17.5 19 7', 'stroke-width': 2.6 })]],
    warn: [['path', sk({ d: 'M12 3.8 21 19.5H3Z', 'stroke-width': 2 })], ['path', sk({ d: 'M12 9.5v4.6', 'stroke-width': 2.2 })], ['circle', { cx: 12, cy: 16.9, r: 1.25 }]],
    warnFilled: [['path', { d: 'M12 2.8 22.2 20.5H1.8Z' }], ['path', { d: 'M10.9 9h2.2l-.3 5.6h-1.6Z', fill: 'var(--pf-warn-ink, #fff)' }], ['circle', { cx: 12, cy: 17.1, r: 1.3, fill: 'var(--pf-warn-ink, #fff)' }]],
    // the six gun families (GAME_DESIGN 4.5)
    bolt: [['path', sk({ d: 'M8.5 3 5 12h4l-2 9M17.5 3 14 12h4l-2 9', 'stroke-width': 2 })]],
    pulse: [['circle', { cx: 12, cy: 12, r: 2.6 }], ['circle', sk({ cx: 12, cy: 12, r: 6, 'stroke-width': 1.8 })],
      ['path', sk({ d: 'M3.6 8.5a9.5 9.5 0 0 0 0 7M20.4 8.5a9.5 9.5 0 0 1 0 7', 'stroke-width': 1.8 })]],
    thunk: [['path', sk({ d: 'M6 3.5h3.2l8.8 17M11.6 10.5 6 20.5', 'stroke-width': 2.4 })]],
    splash: [['path', sk({ d: 'M3 18c3-11 10-13 15-6', 'stroke-dasharray': '2.2 2.6', 'stroke-width': 2 })], ['circle', { cx: 19, cy: 15.5, r: 3 }]],
    proof: [['path', sk({ d: 'M3 12h10', 'stroke-width': 2.4 })], ['rect', { x: 14.5, y: 7.5, width: 7, height: 9, rx: 1 }]],
    spec: [['circle', { cx: 4.5, cy: 15, r: 1.9 }], ['circle', { cx: 8, cy: 8.5, r: 1.9 }], ['circle', { cx: 12, cy: 5, r: 1.9 }],
      ['circle', { cx: 16, cy: 8.5, r: 1.9 }], ['circle', { cx: 19.5, cy: 15, r: 1.9 }], ['circle', { cx: 12, cy: 19.5, r: 1.6 }]],
  };

  function icon(name, cls) {
    const spec = ICONS[name] || ICONS.glider;
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'pf-icon pf-icon-' + name + (cls ? ' ' + cls : ''));
    for (const [tag, attrs] of spec) {
      const e = document.createElementNS(SVGNS, tag);
      for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
      if (!('fill' in attrs)) e.setAttribute('fill', 'currentColor');
      svg.appendChild(e);
    }
    return svg;
  }
  function gunGlyph(family) { return icon(ICONS[family] ? family : 'spec', 'pf-gun-glyph'); }

  // A URL from data becomes a link only on the allowed hosts (ARCHITECTURE 19); anything else is plain text.
  function safeUrl(url) {
    const u = typeof url === 'string' ? url : '';
    for (const p of LINK_PREFIXES) {
      if (!u.startsWith(p)) continue;
      if (p.endsWith('/') || u.length === p.length || '/?#'.indexOf(u.charAt(p.length)) >= 0) return u;
    }
    return null;
  }
  function link(url, text, cls) {
    const ok = safeUrl(url);
    const el = document.createElement(ok ? 'a' : 'span');
    if (ok) el.setAttribute('href', ok);
    if (cls) el.className = cls;
    el.textContent = String(text === undefined || text === null ? (url || '') : text);
    return el;
  }

  // The disclaimer (GAME_DESIGN 15.7) from data, with its link; before data, a copy of the title's line.
  function disclaimer(source) {
    const d = source || (PF.data && PF.data.disclaimer);
    if (d && typeof d.text === 'string' && typeof d.linkText === 'string') {
      const p = h('p', { class: 'pf-disclaimer' });
      const i = d.text.indexOf(d.linkText);
      if (i < 0) p.textContent = d.text;
      else append(p, [d.text.slice(0, i), link(d.url, d.linkText), d.text.slice(i + d.linkText.length)]);
      return p;
    }
    const fallback = document.querySelector('#pf-title .pf-disclaimer');
    return fallback ? fallback.cloneNode(true) : h('p', { class: 'pf-disclaimer' });
  }

  const fmt = (n) => PF.util.fmtInt(n);
  // a colour from data goes into a style only as a plain hex value
  const hex = (c, fallback) => (typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : (fallback || '#9aa3a8'));
  function repoByName(name) {
    if (!PF.data || !name) return null;
    if (typeof name === 'object') return name;
    return PF.data.repos.find((r) => r.name === name) || null;
  }
  function eraById(id) { return PF.data ? PF.data.eras.find((e) => e.id === id) || null : null; }
  const year = (iso) => String(iso || '').slice(0, 4);
  function eraYears(e) { return e ? year(e.from) + '\u2013' + year(e.to) : ''; }

  ui.dom = { h, append, icon, gunGlyph, link, safeUrl, disclaimer, fmt, hex, repoByName, eraById, eraYears };

  // ---- the dialog stack -----------------------------------------------------------------------------------------
  const stack = [];          // { panel, wrap, el, opener, opts }
  const INERT_IDS = ['pf-title', 'pf-hud', 'pf-card', 'pf-btn-pause', 'pf-touch', 'pf-toasts'];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function setInert(el, on) {
    if (!el) return;
    if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert');
    try { el.inert = !!on; } catch (e) { /* older engines: the attribute and the trap cover it */ }
  }
  function syncInert() {
    const any = stack.length > 0;
    for (const id of INERT_IDS) setInert($(id), any);
    stack.forEach((d, k) => setInert(d.wrap, k < stack.length - 1));
    if (con.el) setInert(con.el, any);
    document.documentElement.classList.toggle('pf-modal', any);
  }
  function visible(el) { return !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'); }
  function focusables(root) { return Array.prototype.filter.call(root.querySelectorAll(FOCUSABLE), visible); }
  function focusEl(el) {
    if (!el) return false;
    try { el.focus({ preventScroll: true }); } catch (e) { return false; }
    return document.activeElement === el;
  }
  function focusIn(root, want) {
    if (want && focusEl(typeof want === 'string' ? $(want) : want)) return;
    const list = focusables(root);
    if (!focusEl(list[0])) focusEl(root);
  }

  function top() { return stack.length ? stack[stack.length - 1] : null; }
  function isOpen(panel) { return stack.some((d) => d.panel === panel); }

  // panel(id, title, {close}) -> {el, head, heading, body}: one themed dialog panel with a heading
  function panel(id, title, opts) {
    const o = opts || {};
    const el = h('section', { id: 'pf-' + id, class: 'pf-dialog pf-panel pf-dialog-' + id, 'aria-labelledby': 'pf-' + id + '-h' });
    const heading = h('h2', { id: 'pf-' + id + '-h', class: 'pf-dialog-title', text: title });
    const head = h('header', { class: 'pf-dialog-head' }, [heading]);
    if (o.close !== false) {
      const b = h('button', { type: 'button', id: 'pf-btn-close-' + id, class: 'pf-btn-icon pf-close', 'aria-label': 'Close' });
      b.appendChild(icon('close'));
      b.addEventListener('click', () => close(id));
      head.appendChild(b);
    }
    const body = h('div', { class: 'pf-dialog-body' });
    el.appendChild(head);
    el.appendChild(body);
    return { el, head, heading, body };
  }

  // open(panel, el, {focus, closable, role, onClose}); a panel already open comes back to the top
  function open(panelName, el, opts) {
    const o = opts || {};
    const k = stack.findIndex((d) => d.panel === panelName);
    if (k >= 0) closeAbove(k);
    if (k >= 0 && stack[k].el === el) { focusIn(el, o.focus); return stack[k]; }
    if (k >= 0) removeEntry(stack.splice(k, 1)[0], false);
    const wrap = h('div', { class: 'pf-dialog-wrap pf-wrap-' + panelName });
    el.setAttribute('role', o.role || 'dialog');
    el.setAttribute('aria-modal', 'true');
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    wrap.appendChild(el);
    const root = $('pf-dialogs') || document.body;
    root.appendChild(wrap);
    const entry = { panel: panelName, wrap, el, opener: document.activeElement, opts: o, openedAt: performance.now() };
    stack.push(entry);
    syncInert();
    focusIn(el, o.focus);
    PF.bus.emit('ui:open', { panel: panelName });
    return entry;
  }

  function removeEntry(d, user) {
    if (d.wrap.parentNode) d.wrap.parentNode.removeChild(d.wrap);
    PF.bus.emit('ui:close', { panel: d.panel });
    if (user && typeof d.opts.onClose === 'function') d.opts.onClose();
  }
  function closeAbove(k) { while (stack.length > k + 1) removeEntry(stack.pop(), false); }

  // close(panel): closes it and everything above it; focus returns to what opened it
  function close(panelName, quiet) {
    const k = stack.findIndex((d) => d.panel === panelName);
    if (k < 0) return false;
    closeAbove(k);
    const d = stack.pop();
    removeEntry(d, !quiet);
    syncInert();
    const next = top();
    if (d.opener && document.contains(d.opener) && visible(d.opener) && (!next || next.el.contains(d.opener)) && focusEl(d.opener)) return true;
    if (next) focusIn(next.el, next.opts.focus);
    else if (PF.phase === 'title') focusTitle();
    return true;
  }
  function closeAll() {
    while (stack.length) removeEntry(stack.pop(), false);
    syncInert();
  }

  ui.dialogs = { open, close, closeAll, top, isOpen, panel };

  // A key held through a dialog's opening (Space boosting, Enter) must not press its focused button on release:
  // keyboard clicks (trusted, detail 0) on the top dialog are ignored for a moment after it opens.
  function keyClickGuard(e) {
    const t = top();
    if (!t || !e.isTrusted || e.detail !== 0 || !t.el.contains(e.target)) return;
    if (performance.now() - t.openedAt < KEY_GUARD_MS) { e.preventDefault(); e.stopImmediatePropagation(); }
  }

  // Tab stays inside the top dialog.
  function trapTab(e, root) {
    const list = focusables(root);
    if (!list.length) { e.preventDefault(); focusEl(root); return; }
    const first = list[0], last = list[list.length - 1];
    const a = document.activeElement;
    if (!root.contains(a)) { e.preventDefault(); focusEl(e.shiftKey ? last : first); return; }
    if (e.shiftKey && (a === first || a === root)) { e.preventDefault(); focusEl(last); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); focusEl(first); }
  }

  // ---- actions: keys, input:action and buttons all end here -------------------------------------------------
  // One DOM event drives at most one action, whichever listener (ours or input.js's) sees it first.
  function claim(ev) {
    if (!ev || typeof ev !== 'object') return true;
    if (ev.__pfUi) return false;
    try { ev.__pfUi = true; } catch (e) { /* frozen event */ }
    return true;
  }

  function back() {
    const t = top();
    if (t) {
      if (t.opts.closable === false) return false;
      if (t.panel === 'pause') { resumeFromPause(); return true; }
      close(t.panel);
      return true;
    }
    if (isSim(PF.phase) || PF.phase === 'pause') { menus.pause(); return true; }
    return false;
  }

  function act(action, ev) {
    if (!claim(ev)) return false;
    switch (action) {
      case 'pause':
      case 'back':
        if (conActive()) { skipConsole(); return true; }
        return back();
      case 'codex': {
        const t = top();
        if (t && t.panel === 'codex') return close('codex');
        if (PF.phase === 'failed' || PF.phase === 'boot' || (t && t.opts.closable === false && t.panel !== 'end')) return false;
        if (ui.codex) ui.codex.open({ focus: hereName() });
        return true;
      }
      case 'mute': {
        const on = !PF.save.setting('mute');
        PF.save.setSetting('mute', on);
        ui.toast(on ? 'Sound off' : 'Sound on');
        return true;
      }
      case 'confirm':
        if (conActive()) { skipConsole(); return true; }
        return false;
      default:
        return false;   // fullscreen needs a click (host rule): the Settings button does it
    }
  }

  function currentEvent() {
    try { const e = window.event; return e && typeof e === 'object' ? e : null; } catch (x) { return null; }
  }

  function onKeydown(e) {
    if (e.defaultPrevented && e.__pfUi) return;
    const t = top();
    if (e.key === 'Tab' && t) { trapTab(e, t.el); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' || e.key === 'Esc') {
      if (act('back', e)) e.preventDefault();
      return;
    }
    if (conActive() && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); claim(e); skipConsole(); return; }
    const target = e.target;
    const tag = target && target.tagName;
    if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && /^(text|search|number|email)$/.test(target.type))) return;
    const k = e.key && e.key.length === 1 ? e.key.toLowerCase() : '';
    if (t && t.panel === 'failed') {
      if (k === 'a' && !e.repeat && performance.now() - failedAt > ADMIT_KEY_GUARD_MS && claim(e)) { e.preventDefault(); doAdmit(); }
      return;
    }
    if (k === 'p') { if (act('pause', e)) e.preventDefault(); }
    else if (k === 'c') { if (act('codex', e)) e.preventDefault(); }
    else if (k === 'm') { if (act('mute', e)) e.preventDefault(); }
  }

  // ---- toasts and the live region ----------------------------------------------------------------------------
  ui.toast = function (text, opts) {
    const box = $('pf-toasts');
    if (!box || text === null || text === undefined) return;
    const o = opts || {};
    const s = String(text);
    const ms = o.ms > 0 ? o.ms : TOAST_MS;
    for (const c of Array.from(box.children)) {
      if (c.__pfText === s) {                     // the same text twice: keep one, and keep it up a little longer
        if (box.lastChild !== c) box.appendChild(c);
        armToast(c, ms);
        return;
      }
    }
    const t = h('div', { class: 'pf-toast' + (o.kind ? ' pf-toast-' + o.kind : '') });
    if (o.title) { t.appendChild(h('span', { class: 'pf-toast-title', text: o.title })); t.appendChild(h('span', { class: 'pf-toast-sub', text: s })); }
    else t.textContent = s;
    t.__pfText = s;
    box.appendChild(t);
    while (box.children.length > MAX_TOASTS) box.removeChild(box.firstChild);
    armToast(t, ms);
  };
  function clearToasts() {
    const box = $('pf-toasts');
    if (!box) return;
    for (const c of Array.from(box.children)) { clearTimeout(c.__pfTimer); clearTimeout(c.__pfTimer2); box.removeChild(c); }
  }
  function armToast(t, ms) {
    clearTimeout(t.__pfTimer);
    clearTimeout(t.__pfTimer2);
    t.classList.remove('pf-toast-out');
    t.__pfTimer = setTimeout(() => {
      t.classList.add('pf-toast-out');
      t.__pfTimer2 = setTimeout(() => { if (t.parentNode) t.parentNode.removeChild(t); }, 240);
    }, ms);
  }

  let liveFlip = false;
  ui.live = function (text) {
    const el = $('pf-live');
    if (!el || text === null || text === undefined) return;
    liveFlip = !liveFlip;
    el.textContent = String(text) + (liveFlip ? '' : '\u00a0');   // a repeat still reads as a change
  };

  // ---- the title ---------------------------------------------------------------------------------------------------
  let wired = false;

  function focusTitle() {
    const start = $('pf-btn-start');
    if (start && !start.hidden && focusEl(start)) return;
    focusEl($('pf-btn-codex'));
  }

  function startRun(opts) {
    if ((PF.phase !== 'title' && PF.phase !== 'end') || !PF.boot.ready) return false;
    if (PF.phase === 'title' && stack.length) return false;
    return PF.run.start(opts || { mode: 'normal' });
  }

  function refreshUnlocks() {
    const u = (PF.save && PF.save.get('unlocks')) || {};
    const eras = $('pf-btn-eras'), turbine = $('pf-btn-turbine');
    const ready = !!(PF.boot && PF.boot.ready);
    if (eras) eras.hidden = !(u.eras && ready);
    if (turbine) turbine.hidden = !(u.turbine && ready);
  }

  // The title stats from data (the static HTML shows the same numbers before data arrives) and the
  // skyline: the 63 repos in timeline order, one bar each, in the language colour, height by stars.
  // Groups each number with its label ("1,177 stars", "2013 to 2026") so a pair never wraps apart.
  function groupStats(stats) {
    if (stats.classList.contains('pf-grouped')) return;
    const nodes = Array.from(stats.childNodes);
    const groups = [];
    let cur = null;
    for (const n of nodes) {
      const isNum = n.nodeType === 1 && n.classList.contains('pf-7seg');
      const joins = cur && isNum && cur.lastChild && cur.lastChild.nodeType === 3 && /^\s*to\s*$/.test(cur.lastChild.nodeValue);
      if (isNum && !joins) { cur = h('span', { class: 'pf-stat-group' }); groups.push(cur); }
      if (!cur) { if (n.nodeType === 3 && !n.nodeValue.trim()) continue; return; }   // unexpected markup: leave it as it is
      if (n.nodeType === 3) n.nodeValue = ' ' + n.nodeValue.trim().replace(/\s+/g, ' ') + ' ';
      cur.appendChild(n);
    }
    for (const g of groups) {
      const t = g.lastChild;
      if (t && t.nodeType === 3 && /^\s*to\s*$/.test(t.nodeValue)) t.nodeValue = ' to ';
      stats.appendChild(g);
    }
    stats.classList.add('pf-grouped');
  }

  function titleFromData() {
    const d = PF.data;
    const stats = $('pf-title-stats');
    if (stats) {
      groupStats(stats);
      const spans = stats.querySelectorAll('.pf-7seg');
      const values = d ? [d.totals.repos, d.totals.stars, d.totals.forks, year(d.repos[0].timeline.date), year(d.listingDate)] : null;
      spans.forEach((sp, k) => {
        const v = values && values[k] !== undefined ? values[k] : Number(sp.getAttribute('data-n'));
        ui.sevenseg.render(sp, v, { group: k === 1 || k === 2, label: typeof v === 'number' ? fmt(v) : String(v) });
      });
    }
    if (d && !document.querySelector('#pf-title .pf-skyline')) {
      const panelEl = $('pf-title'), h1 = $('pf-title-h');
      const wrap = panelEl && panelEl.querySelector('.pf-skyline-wrap');   // index.html reserves its space for the first paint
      if (wrap) wrap.appendChild(skyline(d).firstChild);
      else if (panelEl && h1) h1.parentNode.insertBefore(skyline(d), h1.nextSibling);
    }
  }

  function skyline(d) {
    const svg = document.createElementNS(SVGNS, 'svg');
    const n = d.repos.length;
    const W = n * 4;
    svg.setAttribute('viewBox', '0 0 ' + W + ' 40');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'pf-skyline');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const base = h('div', { class: 'pf-skyline-wrap', 'aria-hidden': 'true' });
    d.repos.forEach((r, i) => {
      const lang = d.languages[r.language] || null;
      const color = (lang && lang.lifted) || r.languageColor || (d.constants && d.constants.noneLanguage) || '#9aa3a8';
      const hgt = Math.min(38, 5 + 3.6 * Math.log2(1 + r.stars));
      const rect = document.createElementNS(SVGNS, 'rect');
      rect.setAttribute('x', String(i * 4 + 0.6));
      rect.setAttribute('y', String(40 - hgt));
      rect.setAttribute('width', '2.8');
      rect.setAttribute('height', String(hgt));
      rect.setAttribute('rx', '0.6');
      rect.setAttribute('fill', hex(color));
      if (r.forkKind === 'mirror') rect.setAttribute('fill-opacity', '0.45');
      svg.appendChild(rect);
    });
    base.appendChild(svg);
    return base;
  }

  function titleShell() {
    if (wired) return;
    wired = true;
    const panelEl = $('pf-title');
    const startBtn = $('pf-btn-start');
    // the poster mark: a paper glider on a dashed flight line (decorative)
    const h1 = $('pf-title-h');
    if (panelEl && h1 && !panelEl.querySelector('.pf-title-mark')) {
      const mark = h('div', { class: 'pf-title-mark', 'aria-hidden': 'true' });
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 160 44');
      svg.setAttribute('focusable', 'false');
      const part = (d, cls) => {
        const e = document.createElementNS(SVGNS, 'path');
        e.setAttribute('d', d);
        e.setAttribute('class', cls);
        svg.appendChild(e);
      };
      part('M4 39C30 41 52 33 76 25S110 14 121 15', 'pf-mark-trail');
      part('M157 7 133 15 125 31Z', 'pf-mark-keel');
      part('M157 7 116 3 133 15Z', 'pf-mark-wing');
      part('M157 7 133 15', 'pf-mark-fold');
      mark.appendChild(svg);
      h1.parentNode.insertBefore(mark, h1);
    }
    if (startBtn) startBtn.addEventListener('click', () => startRun({ mode: 'normal' }));
    const on = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', fn); };
    on('pf-btn-codex', () => { if (ui.codex) ui.codex.open({}); });
    on('pf-btn-settings', () => menus.settings());
    on('pf-btn-credits', () => menus.credits());
    on('pf-btn-trailer', () => menus.trailer());
    on('pf-btn-eras', () => menus.eras());
    on('pf-btn-turbine', () => startRun({ mode: 'turbine' }));
    if (panelEl) {
      panelEl.addEventListener('click', (e) => {   // a tap on the panel itself starts too (GAME_DESIGN 3.2)
        if (e.target && e.target.closest && e.target.closest('button, a, input, select, label, summary')) return;
        startRun({ mode: 'normal' });
      });
    }
    const pauseBtn = $('pf-btn-pause');
    if (pauseBtn) {
      if (!pauseBtn.querySelector('svg')) pauseBtn.appendChild(icon('pause'));
      pauseBtn.addEventListener('click', () => { if (PF.phase === 'pause') resumeFromPause(); else menus.pause(); });
    }
    focusTitle();
    titleFromData();
    document.addEventListener('keydown', onKeydown);
    document.addEventListener('click', keyClickGuard, true);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    PF.bus.on('input:action', (p) => act(p && p.action, currentEvent()));
    PF.bus.on('phase:change', onPhase);
    PF.bus.on('boot:ready', () => {
      titleFromData();
      refreshUnlocks();
      if (PF.phase === 'title' && !stack.length) focusTitle();
      loadCredits();               // small; ready before anyone opens Credits
    });
    PF.bus.on('settings:change', (p) => { syncSettings(p); syncMotion(); });
    syncMotion();
    PF.bus.on('ring:thread', (p) => {
      if (!p || !p.first || !PF.data) return;
      ui.toast('commit ' + PF.run.state.committed.size + '/' + PF.data.repos.length);
    });
    PF.bus.on('era:enter', (p) => {
      const e = eraById(p && p.era);
      if (!e) return;
      ui.toast(eraYears(e), { kind: 'era', title: e.name, ms: 2600 });
      ui.live(e.name + ', ' + eraYears(e).replace('\u2013', ' to '));
    });
    PF.bus.on('hero:result', (p) => {
      if (!p || !p.hero) return;
      if (p.success) ui.toast(p.label || 'set piece cleared', { kind: 'hero' });
      ui.live(p.hero + (p.success ? ': ' + (p.label || 'cleared') : ': not cleared'));
    });
    PF.bus.on('grant', (p) => { if (p && p.kind === 'fraudProof' && !p.used) ui.toast('Fraud Proof'); });
    refreshUnlocks();
  }

  function syncMotion() { document.documentElement.classList.toggle('pf-reduce-motion', !!PF.settings.reduceMotion); }

  function onPhase(p) {
    const to = p.to;
    const panelEl = $('pf-title');
    if (panelEl) panelEl.hidden = to !== 'title';
    const pauseBtn = $('pf-btn-pause');
    if (pauseBtn) pauseBtn.hidden = !isSim(to);
    document.documentElement.setAttribute('data-pf-phase', to);
    if (isSim(to) || to === 'title') {
      closeAll();
      if (to !== 'ending') hideConsole();
    }
    if (isSim(to)) {                 // in flight, keys belong to the game: no UI button keeps focus (Space would press it)
      const a = document.activeElement;
      const uiRoot = $('pf-ui');
      if (a && a !== document.body && uiRoot && uiRoot.contains(a) && typeof a.blur === 'function') a.blur();
    }
    if (to === 'end' || to === 'title') clearToasts();   // a hint or commit toast never sits over the end panel or the title
    if (to === 'title') {
      refreshUnlocks();
      focusTitle();
    }
  }

  // ---- pause ---------------------------------------------------------------------------------------------------------
  function resumeFromPause() {
    close('pause', true);
    if (PF.phase === 'pause') PF.boot.resume();
  }

  // the repo under the glider during a run (the codex opens on it), else null
  function hereName() {
    const L = PF.layout;
    if (!PF.run || !PF.run.state.active || !L || !L.slots || !L.slots.length || !PF.player) return null;
    const sl = L.slots[L.slotAt(PF.player.s)];
    return sl && sl.repo ? sl.repo.name : null;
  }

  function where() {
    const L = PF.layout;
    if (!PF.data || !L || !L.slots || !L.slots.length || !PF.player) return '';
    const s = PF.player.s;
    const sl = L.slots[L.slotAt(s)];
    const e = eraById(L.eraAt(s));
    return [sl && sl.repo ? sl.repo.name : null, L.dateAt(s), e ? e.name : null].filter(Boolean).join(' \u00b7 ');
  }

  function pause() {
    if (isSim(PF.phase)) PF.boot.pause();
    if (PF.phase !== 'pause') return;
    if (isOpen('pause')) { const t = top(); focusIn(t.el, t.opts.focus); return; }
    const p = panel('pause', 'Paused', { close: false });
    const st = PF.run.state;
    p.body.appendChild(h('p', { class: 'pf-where', text: where() }));
    const stats = h('p', { class: 'pf-pause-stats' });
    append(stats, ['Score ', h('b', { text: fmt(st.score) }), ' \u00b7 commits ', h('b', { text: st.committed.size + ' / ' + (PF.data ? PF.data.repos.length : 63) }),
      ' \u00b7 sorry ', h('b', { text: String(st.sorry.length) })]);
    p.body.appendChild(stats);
    const nav = h('nav', { class: 'pf-stack-menu', 'aria-label': 'Pause menu' });
    nav.appendChild(h('button', { type: 'button', id: 'pf-btn-resume', class: 'pf-btn pf-btn-primary', text: 'Resume', on: { click: resumeFromPause } }));
    const row = h('div', { class: 'pf-btn-row' });
    row.appendChild(h('button', { type: 'button', id: 'pf-btn-pause-codex', class: 'pf-btn', text: 'Codex', on: { click: () => ui.codex.open({ focus: hereName() }) } }));
    row.appendChild(h('button', { type: 'button', id: 'pf-btn-pause-settings', class: 'pf-btn', text: 'Settings', on: { click: () => menus.settings() } }));
    row.appendChild(h('button', { type: 'button', id: 'pf-btn-pause-credits', class: 'pf-btn', text: 'Credits', on: { click: () => menus.credits() } }));
    nav.appendChild(row);
    const row2 = h('div', { class: 'pf-btn-row' });
    row2.appendChild(h('button', { type: 'button', id: 'pf-btn-restart', class: 'pf-btn', text: 'Restart run', on: { click: () => PF.run.restart() } }));
    row2.appendChild(h('button', { type: 'button', id: 'pf-btn-quit', class: 'pf-btn', text: 'Quit to title', on: { click: () => PF.run.quit() } }));
    nav.appendChild(row2);
    p.body.appendChild(nav);
    p.body.appendChild(h('p', { class: 'pf-keys', text: 'P or Esc resumes \u00b7 C opens the codex \u00b7 M mutes' }));
    open('pause', p.el, { focus: 'pf-btn-resume' });
  }

  // ---- settings (persisted through PF.save) ---------------------------------------------------------------------
  const SETTINGS = [
    { key: 'quality', label: 'Quality', type: 'choice', options: [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] },
    { key: 'volume', label: 'Volume', type: 'range' },
    { key: 'mute', label: 'Mute', type: 'toggle' },
    { key: 'ambience', label: 'Ambience', type: 'toggle', note: 'The background sound bed' },
    { key: 'reduceMotion', label: 'Reduce motion', type: 'choice', options: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']], note: 'Auto follows your system setting' },
    { key: 'assist', label: 'Assist', type: 'toggle', note: 'Wider ring pull, speed 0.85x, bugs 0.6x; flagged on the end screen' },
    { key: 'ghost', label: 'Ghost', type: 'toggle', note: 'Your best run flies beside you as \u201cyour fork\u201d' },
    { key: 'hints', label: 'Hints', type: 'toggle' },
    { key: 'mouse', label: 'Mouse', type: 'choice', options: [['absolute', 'Absolute'], ['relative', 'Relative']], note: 'Relative steers by movement, without pointer lock' },
  ];
  let volumeTimer = 0;

  function control(s) {
    const cur = PF.save.setting(s.key);
    const id = 'pf-set-' + s.key;
    if (s.type === 'choice') {
      const fs = h('fieldset', { class: 'pf-set pf-set-choice', id });
      const legend = h('legend', { class: 'pf-set-label', text: s.label });
      fs.appendChild(legend);
      if (s.note) fs.appendChild(h('span', { class: 'pf-set-note', text: s.note }));
      const segs = h('div', { class: 'pf-segs' });
      for (const [v, label] of s.options) {
        const input = h('input', { type: 'radio', name: id, value: v, id: id + '-' + v });
        input.checked = cur === v;
        input.addEventListener('change', () => { if (input.checked) PF.save.setSetting(s.key, v); });
        segs.appendChild(h('label', { class: 'pf-seg-opt' }, [input, h('span', { text: label })]));
      }
      fs.appendChild(segs);
      return fs;
    }
    if (s.type === 'range') {
      const out = h('output', { class: 'pf-set-value', for: id, text: String(cur) });
      const input = h('input', { type: 'range', min: '0', max: '100', step: '1', id, 'aria-label': s.label });
      input.value = String(cur);
      const commit = () => { clearTimeout(volumeTimer); volumeTimer = 0; PF.save.setSetting('volume', Number(input.value)); };
      input.addEventListener('input', () => {
        out.textContent = input.value;
        if (!volumeTimer) volumeTimer = setTimeout(commit, 120);
      });
      input.addEventListener('change', commit);
      return h('div', { class: 'pf-set pf-set-range' }, [h('label', { class: 'pf-set-label', for: id, text: s.label }), input, out]);
    }
    const input = h('input', { type: 'checkbox', role: 'switch', id });
    input.checked = !!cur;
    input.addEventListener('change', () => PF.save.setSetting(s.key, input.checked));
    const text = h('span', { class: 'pf-set-text' }, [h('span', { class: 'pf-set-label', text: s.label })]);
    if (s.note) text.appendChild(h('span', { class: 'pf-set-note', text: s.note }));
    return h('label', { class: 'pf-set pf-set-toggle', for: id }, [text, input, h('span', { class: 'pf-switch', 'aria-hidden': 'true' })]);
  }

  function syncSettings(p) {
    if (!p || !isOpen('settings')) return;
    const key = p.key;
    const v = PF.save.setting(key);
    const el = $('pf-set-' + key);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'range') { if (document.activeElement !== el) el.value = String(v); }
    else if (el.tagName === 'FIELDSET') el.querySelectorAll('input').forEach((i) => { i.checked = i.value === v; });
  }

  function fullscreenOK() { try { return !!document.fullscreenEnabled; } catch (e) { return false; } }
  function toggleFullscreen() {
    try {
      const pr = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      if (pr && typeof pr.catch === 'function') pr.catch((e) => console.warn('Proof of Flight: fullscreen was refused', e && e.message));
    } catch (e) {
      console.warn('Proof of Flight: fullscreen is not available', e && e.message);
    }
  }

  function settings() {
    const p = panel('settings', 'Settings');
    const list = h('div', { class: 'pf-settings' });
    for (const s of SETTINGS) list.appendChild(control(s));
    p.body.appendChild(list);
    const actions = h('div', { class: 'pf-settings-actions' });
    const fs = h('button', { type: 'button', id: 'pf-btn-fullscreen', class: 'pf-btn', text: document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen' });
    fs.hidden = !fullscreenOK();
    fs.addEventListener('click', toggleFullscreen);
    actions.appendChild(fs);
    const note = h('p', { class: 'pf-set-note pf-reset-note', 'aria-live': 'polite' });
    const reset = h('button', { type: 'button', id: 'pf-btn-reset', class: 'pf-btn pf-btn-quiet', text: 'Reset progress' });
    let armed = 0;
    const disarm = () => { clearTimeout(armed); armed = 0; reset.textContent = 'Reset progress'; reset.classList.remove('pf-btn-danger'); note.textContent = ''; };
    reset.addEventListener('click', () => {
      if (!armed) {
        armed = setTimeout(disarm, 6000);
        reset.textContent = 'Really reset';
        reset.classList.add('pf-btn-danger');
        note.textContent = 'This forgets your bests, codex marks and sky. Settings stay.';
        return;
      }
      disarm();
      PF.save.reset();
      refreshUnlocks();
      note.textContent = 'Progress reset.';
      ui.toast('Progress reset');
    });
    actions.appendChild(reset);
    p.body.appendChild(actions);
    p.body.appendChild(note);
    open('settings', p.el, { focus: 'pf-btn-close-settings' });
  }
  function onFullscreenChange() {
    const b = $('pf-btn-fullscreen');
    if (b) b.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
  }

  // ---- credits (data/credits.json) -------------------------------------------------------------------------------
  let creditsData = null;
  let creditsLoad = null;
  function loadCredits() {
    if (creditsData) return Promise.resolve(creditsData);
    if (!creditsLoad) {
      creditsLoad = fetch('data/credits.json')
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then((j) => { creditsData = j; return j; })
        .catch((e) => { console.warn('Proof of Flight: could not load data/credits.json:', e && e.message); creditsLoad = null; return null; });
    }
    return creditsLoad;
  }

  const base = (path) => String(path || '').split('/').pop();

  function fillCredits(body, c) {
    body.textContent = '';
    if (!c) {
      body.appendChild(h('p', { text: 'The credits file could not be loaded. Close and open Credits to try again.' }));
      body.appendChild(disclaimer());
      return;
    }
    const sounds = Array.isArray(c.sounds) ? c.sounds : [];
    const sec = h('section', { class: 'pf-credits-sec', 'aria-labelledby': 'pf-credits-sounds' });
    sec.appendChild(h('h3', { id: 'pf-credits-sounds', text: 'Sounds (' + sounds.length + ')' }));
    const authors = Array.from(new Set(sounds.map((s) => s.author).filter(Boolean)));
    const licences = Array.from(new Set(sounds.map((s) => s.license).filter(Boolean)));
    if (sounds.length) {
      sec.appendChild(h('p', { class: 'pf-credits-intro', text: 'Every sound is a byte-for-byte copy of a file from a game kit by ' + authors.join(' and ') + ', released under ' + licences.join(', ') + '.' }));
    }
    const ul = h('ul', { class: 'pf-credit-list' });
    for (const s of sounds) {
      const li = h('li', { class: 'pf-credit' });
      li.appendChild(h('p', { class: 'pf-credit-head' }, [h('span', { class: 'pf-file', text: base(s.file) }), s.use ? h('span', { class: 'pf-credit-use', text: s.use }) : null]));
      const src = h('p', { class: 'pf-credit-src' });
      append(src, ['copy of ', link(s.originalUrl, s.originalPath || base(s.copyOf)), ' from ', link(s.kitUrl, s.kit), ' by ', link(s.authorUrl, s.author), ' \u00b7 ', link(s.licenseUrl, s.license)]);
      li.appendChild(src);
      ul.appendChild(li);
    }
    sec.appendChild(ul);
    body.appendChild(sec);

    const more = h('section', { class: 'pf-credits-sec', 'aria-labelledby': 'pf-credits-more' });
    more.appendChild(h('h3', { id: 'pf-credits-more', text: 'Models, code, fonts and data' }));
    if (c.models) more.appendChild(h('p', { text: c.models }));
    for (const sw of Array.isArray(c.software) ? c.software : []) {
      const p = h('p');
      append(p, [link(sw.url, sw.name), ' (', link(sw.licenseUrl, sw.license + ' License'), ')', sw.licenseLine ? ', ' + sw.licenseLine : '']);
      const hosts = Array.from(new Set((Array.isArray(sw.files) ? sw.files : []).map((f) => String(f).split('/')[0]).filter((x) => x.indexOf('.') > 0)));
      if (hosts.length) append(p, ['; loaded from ' + hosts.join(' and ')]);
      more.appendChild(p);
    }
    const fonts = Array.isArray(c.fonts) ? c.fonts : [];
    if (fonts.length) {
      const lic = Array.from(new Set(fonts.map((f) => f.license))).join(', ');
      const via = Array.from(new Set(fonts.map((f) => f.via).filter(Boolean))).join(', ');
      more.appendChild(h('p', { text: 'Fonts: ' + fonts.map((f) => f.name).join(', ') + ' (' + lic + ')' + (via ? ' via ' + via : '') }));
    }
    if (c.data) more.appendChild(h('p', { text: 'Data: ' + c.data }));
    body.appendChild(more);
    body.appendChild(disclaimer(c.disclaimer || null));
  }

  function credits() {
    const p = panel('credits', 'Credits');
    if (creditsData) fillCredits(p.body, creditsData);
    else {
      p.body.appendChild(h('p', { class: 'pf-loading', text: 'Loading the credits\u2026' }));
      p.body.appendChild(disclaimer());
    }
    open('credits', p.el, { focus: 'pf-btn-close-credits' });
    if (!creditsData) loadCredits().then((c) => { if (document.contains(p.body)) fillCredits(p.body, c); });
  }

  // ---- the trailer: the game's own 56 s trailer (trailer/trailer.mp4), played in a dialog ---------------------------
  function trailer() {
    const p = panel('trailer', 'Trailer');
    const video = h('video', { id: 'pf-trailer-video', class: 'pf-trailer', src: 'trailer/trailer.mp4', poster: 'trailer/poster.jpg',
      controls: true, playsinline: true, preload: 'metadata', 'aria-label': 'Proof of Flight trailer, 56 seconds, with sound' });
    p.body.appendChild(video);
    p.body.appendChild(h('p', { class: 'pf-trailer-note', text: 'Footage of the game itself, with its own sounds. 56 seconds.' }));
    open('trailer', p.el, {
      focus: 'pf-trailer-video',
      onClose: () => { try { video.pause(); } catch (e) { /* ignore */ } },
    });
  }

  // ---- era select -------------------------------------------------------------------------------------------------------
  function eras() {
    if (!PF.data) return;
    const p = panel('eras', 'Era select');
    p.body.appendChild(h('p', { class: 'pf-lede', text: 'Start at any era gate. The score does not count for the best run; stars and codex progress do.' }));
    const list = h('div', { class: 'pf-era-list' });
    PF.data.eras.forEach((e) => {
      const b = h('button', { type: 'button', id: 'pf-btn-era-' + e.id, class: 'pf-btn pf-era-btn' }, [
        h('span', { class: 'pf-era-name', text: e.name }),
        h('span', { class: 'pf-era-sub', text: e.from + ' to ' + e.to + ' \u00b7 ' + e.count + ' repos' }),
      ]);
      b.addEventListener('click', () => { close('eras', true); startRun({ mode: 'era', era: e.id }); });
      list.appendChild(b);
    });
    p.body.appendChild(list);
    open('eras', p.el, { focus: 'pf-btn-era-' + PF.data.eras[0].id });
  }

  // ---- the failed dialog (0 pips) -----------------------------------------------------------------------------------------
  let failedAt = 0;
  function doAdmit() { if (PF.phase === 'failed') PF.run.admit(); }

  function failed(repo) {
    closeAll();
    const r = repoByName(repo);
    const name = r ? r.name : (typeof repo === 'string' ? repo : '');
    const cp = PF.run.state.checkpoint;
    const era = cp ? eraById(cp.era) : null;
    const p = panel('failed', name ? 'Proof failed at ' + name : 'Proof failed', { close: false });
    p.body.appendChild(h('p', { class: 'pf-lede', text: 'No pips left. Choose how to go on.' }));
    const rb = h('button', { type: 'button', id: 'pf-btn-rollback', class: 'pf-btn pf-btn-primary pf-btn-big' }, [
      'Rollback to ' + (era ? era.name : 'the era gate'),
    ]);
    rb.addEventListener('click', () => { if (PF.phase === 'failed') PF.run.rollback(); });
    const ad = h('button', { type: 'button', id: 'pf-btn-admit', class: 'pf-btn pf-btn-big', 'aria-keyshortcuts': 'A' }, [
      'Admit with sorry', h('kbd', { class: 'pf-kbd', 'aria-hidden': 'true', text: 'A' }),
    ]);
    ad.addEventListener('click', doAdmit);
    p.body.appendChild(h('div', { class: 'pf-choice' }, [rb, h('p', { class: 'pf-choice-note', text: 'Back to the gate with the score you had there. This era\u2019s sorries are erased: you re-prove it.' })]));
    p.body.appendChild(h('div', { class: 'pf-choice' }, [ad, h('p', { class: 'pf-choice-note', text: 'Three pips back and fly on. ' + (name ? name + ' is' : 'This repo is') + ' marked admitted, and QED is gone for this run.' })]));
    failedAt = performance.now();
    open('failed', p.el, { focus: 'pf-btn-rollback', closable: false, role: 'alertdialog' });
    ui.live('Proof failed at ' + (name || 'this repo') + '. Rollback or admit with sorry.');
  }

  // ---- the console print (GAME_DESIGN 14) --------------------------------------------------------------------------------
  const con = { el: null, box: null, lines: [], rows: [], total: 0, shown: 0, drawn: -1, done: true, resolve: null, settleOnStep: false };

  function conActive() { return !!(con.el && !con.el.hidden && !con.done); }

  function buildConsole() {
    if (con.el) return;
    con.el = h('div', { id: 'pf-console', class: 'pf-console', role: 'log', 'aria-label': 'Console', tabindex: '-1' });
    con.box = h('div', { class: 'pf-console-text' });
    con.hint = h('p', { class: 'pf-console-hint', text: 'Tap or press Enter to skip' });
    con.el.appendChild(con.box);
    con.el.appendChild(con.hint);
    con.el.addEventListener('click', () => { if (!con.done) skipConsole(); });
    con.el.hidden = true;
    ($('pf-dialogs') || document.body).appendChild(con.el);
  }

  function lineClass(text) {
    if (/^\s*warning:/.test(text)) return 'pf-con-warn';
    if (/^\s*axiom:/.test(text)) return 'pf-con-axiom';
    if (/^\s*QED\s*$/.test(text)) return 'pf-con-qed';
    if (/^\s*exit 0/.test(text)) return 'pf-con-exit';
    if (/^>/.test(text)) return 'pf-con-cmd';
    return '';
  }

  function drawConsole() {
    const n = Math.floor(con.shown);
    if (n === con.drawn) return;
    con.drawn = n;
    let left = n;
    for (let i = 0; i < con.lines.length; i++) {
      const L = con.lines[i];
      const k = Math.max(0, Math.min(L.length, left));
      const row = con.rows[i];
      const want = L.slice(0, k);
      if (row.__pfShown !== want) { row.textContent = want; row.__pfShown = want; }
      row.hidden = left <= 0 && i > 0;
      row.classList.toggle('pf-con-typing', left > 0 && left <= L.length && !con.done);
      left -= L.length + 1;
    }
  }

  function settleConsole() {
    con.done = true;
    con.shown = con.total;
    drawConsole();
    if (con.el) con.el.classList.add('pf-console-done');
    const r = con.resolve;
    con.resolve = null;
    con.settleOnStep = false;
    if (r) r();
  }
  function skipConsole() { if (!con.done) settleConsole(); }
  function hideConsole() {
    if (!con.el) return;
    if (!con.done || con.resolve) settleConsole();
    con.el.hidden = true;
  }

  function consolePrint(lines, opts) {
    buildConsole();
    if (con.resolve) settleConsole();
    const list = (Array.isArray(lines) ? lines : [lines]).map((l) => String(l === null || l === undefined ? '' : l));
    con.lines = list;
    con.total = list.reduce((a, l) => a + l.length + 1, 0);
    con.shown = 0;
    con.drawn = -1;
    con.done = false;
    con.box.textContent = '';
    con.rows = list.map((l) => {
      const row = h('div', { class: 'pf-con-line ' + lineClass(l) });
      con.box.appendChild(row);
      return row;
    });
    con.el.classList.toggle('pf-console-perfect', !!(opts && opts.perfect));
    con.el.classList.remove('pf-console-done');
    con.el.hidden = false;
    const instant = PF.params.test || (PF.debug && PF.debug.isHeadless && PF.debug.isHeadless());
    return new Promise((resolve) => {
      con.resolve = resolve;
      if (instant) {                         // ?test=1 and headless: printed at once, resolved on the next step
        con.shown = con.total;
        con.done = true;
        drawConsole();
        con.el.classList.add('pf-console-done');
        con.settleOnStep = true;
        if (!isSim(PF.phase)) settleConsole();
      } else {
        drawConsole();
      }
    });
  }

  function consoleStep(dt) {
    if (con.settleOnStep) { settleConsole(); return; }
    if (con.done || !con.el || con.el.hidden) return;
    con.shown += CONSOLE_CPS * dt;
    if (con.shown >= con.total) settleConsole(); else drawConsole();
  }

  // ---- the end panel ----------------------------------------------------------------------------------------------------------
  function end(result) {
    hideConsole();
    closeAll();
    const r = result || PF.run.result();
    if (!r) return;
    const total = r.total || (PF.data ? PF.data.repos.length : 0);
    const starsTotal = r.starsTotal || (PF.data ? PF.data.totals.stars : 0);
    const p = panel('end', r.grade || 'Run complete', { close: false });
    p.el.classList.toggle('pf-end-qed', !!r.qed);
    const head = h('div', { class: 'pf-end-top' });
    const sub = h('p', { class: 'pf-end-sub', text: 'Flight log ' + (r.from || '') + ' to ' + (r.to || '') });
    p.head.insertBefore(sub, p.heading);
    if (r.qed) head.appendChild(h('div', { class: 'pf-qed', role: 'img', 'aria-label': 'QED: no sorries and no admits' }, [h('span', { text: 'QED' })]));
    const led = h('div', { class: 'pf-led pf-end-score' });
    const digits = h('span', { class: 'pf-7seg' });
    led.appendChild(h('span', { class: 'pf-led-top' }, [h('span', { class: 'pf-led-label', text: 'Score' }),
      r.newBest ? h('span', { class: 'pf-tag pf-tag-best', text: 'New best' }) : null]));
    led.appendChild(digits);
    head.appendChild(led);
    p.body.appendChild(head);
    ui.sevenseg.render(digits, r.score, { digits: 8, label: fmt(r.score) });

    const best = r.newBest ? r.score : r.best;
    const rows = [
      ['Rings', r.committedCount + ' / ' + total],
      ['Stars this run', fmt(r.stars) + ' / ' + fmt(starsTotal)],
      ['Your sky', fmt(r.sky) + ' / ' + fmt(starsTotal)],
      ['Sorry', String(r.sorry) + (r.admitted && r.admitted.length ? ' \u00b7 admitted ' + r.admitted.length : '')],
      ['Best score', r.eligible ? fmt(best) : fmt(r.best) + ' (not eligible)'],
    ];
    const dl = h('dl', { class: 'pf-end-stats' });
    for (const [k, v] of rows) dl.appendChild(h('div', { class: 'pf-stat' }, [h('dt', { text: k }), h('dd', { text: v })]));
    p.body.appendChild(dl);

    const flags = [];
    if (r.mode === 'turbine') flags.push('Turbine mode');
    if (r.mode === 'era') { const e = eraById(r.era); flags.push('Era select' + (e ? ' from ' + e.name : '') + ': not eligible for the best run'); }
    if (r.assist) flags.push('Assist on');
    if (r.rollbacks) flags.push(r.rollbacks + (r.rollbacks === 1 ? ' rollback' : ' rollbacks'));
    if (r.axioms && r.axioms.length) flags.push(r.axioms.length + (r.axioms.length === 1 ? ' axiom' : ' axioms'));
    if (flags.length) p.body.appendChild(h('p', { class: 'pf-end-flags' }, flags.map((f) => h('span', { class: 'pf-tag', text: f }))));

    const fresh = Array.isArray(r.newCodex) ? r.newCodex : [];
    if (fresh.length) {
      const shown = fresh.slice(0, 6);
      const more = fresh.length - shown.length;
      p.body.appendChild(h('p', { class: 'pf-end-codex' }, [
        h('b', { text: 'New in your codex: ' + fresh.length + (fresh.length === 1 ? ' repo' : ' repos') }),
        h('span', { text: ' (' + shown.join(', ') + (more > 0 ? ' and ' + more + ' more' : '') + ')' }),
      ]));
    }

    const u = PF.save.get('unlocks') || {};
    const nav = h('nav', { class: 'pf-stack-menu', 'aria-label': 'After the run' });
    nav.appendChild(h('button', { type: 'button', id: 'pf-btn-replay', class: 'pf-btn pf-btn-primary', text: 'Replay', on: { click: () => PF.run.restart() } }));
    const row = h('div', { class: 'pf-btn-row' });
    row.appendChild(h('button', { type: 'button', id: 'pf-btn-end-codex', class: 'pf-btn', text: 'Codex', on: { click: () => ui.codex.open({}) } }));
    row.appendChild(h('button', { type: 'button', id: 'pf-btn-to-title', class: 'pf-btn', text: 'Title', on: { click: () => PF.run.quit() } }));
    nav.appendChild(row);
    if (u.turbine || u.eras) {
      const row2 = h('div', { class: 'pf-btn-row' });
      if (u.turbine) row2.appendChild(h('button', { type: 'button', id: 'pf-btn-end-turbine', class: 'pf-btn', text: 'Turbine mode', on: { click: () => PF.run.start({ mode: 'turbine' }) } }));
      if (u.eras) row2.appendChild(h('button', { type: 'button', id: 'pf-btn-end-eras', class: 'pf-btn', text: 'Era select', on: { click: () => menus.eras() } }));
      nav.appendChild(row2);
    }
    p.body.appendChild(nav);
    p.body.appendChild(disclaimer());
    open('end', p.el, { focus: 'pf-btn-replay', closable: false });
    ui.live('Run complete. ' + (r.grade || '') + ': ' + r.committedCount + ' of ' + total + ' repos committed, score ' + fmt(r.score) +
      (r.qed ? ', QED.' : '.'));
  }

  // ---- the public API -----------------------------------------------------------------------------------------------------------
  function title() {
    closeAll();
    hideConsole();
    const panelEl = $('pf-title');
    if (panelEl) panelEl.hidden = PF.phase !== 'title';
    refreshUnlocks();
    focusTitle();
  }

  const menus = ui.menus = {
    titleShell, title, pause, settings, credits, trailer, failed, end, eras,
    console: consolePrint,
  };

  PF.register('module', 'menus', {
    order: 80,
    init() { titleShell(); },
    runStart() { hideConsole(); },
    step(dt) { consoleStep(dt); },
    frame() {},
    reset() {},
    dispose() {},
  });
}());
