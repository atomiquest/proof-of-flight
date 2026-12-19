/* Proof of Flight · js/ui/hud.js · owner UI · the in-play HUD bands, readouts and seven-segment score · public API: PF.ui.hud */
(function () {
  'use strict';

  // Top band: score (8 seven-segment digits) with the lockout chip and tier bar, the gun chip; the date,
  // era name and (from loom-1's clock) the running hash; pips and "sorry n". Bottom band: the boost bar
  // (desktop) or arc (touch), the 63-tick hairline, "★ n / 1,177", the next 5 repos' language dots and
  // "rings n / 63". Text is #fbf7ee on rgba(29,26,24,0.65) chips (4.5:1 on the brightest sky). frame()
  // writes the DOM only when a value changed, so it can run every rendered frame.

  const ui = PF.ui = PF.ui || {};
  const $ = (id) => document.getElementById(id);
  const MAX_READOUTS = 2;
  const NEXT_DOTS = 5;
  const HASH_HERO = 'loom-1';     // the hero whose clock wakes (GAME_DESIGN 9.4)
  const WAKE_SEC = 1.0;           // the clock wakes 1.0 s into its slot
  const HASH_ROW_M = 6;           // one chain entry per 6 m row of hash tiles
  const HASH_CHARS = 12;
  const ARC_LEN = 2 * Math.PI * 29;
  const HINT_AT = 1.3;            // s of game time: over aeyakovenko.github.io, before its centre ring

  let root = null;
  let built = false;
  let shown = false;
  let blankUntil = -1;
  let ticksDirty = true;
  let touchOn = false;
  let hashS0 = null;
  let flashTimer = 0;
  let bumpTimer = 0;
  let hintAt = -1;
  const el = {};
  const last = {};
  const readouts = new Map();

  const fmt = (n) => PF.util.fmtInt(n);
  const isSim = (ph) => !!(PF.boot && PF.boot.isSimPhase(ph));

  function setText(node, key, text) {
    if (last[key] === text) return;
    last[key] = text;
    node.textContent = text;
  }

  function gunChip(cls) {
    const { h } = ui.dom;
    const chip = h('div', { class: 'pf-chip pf-gun ' + cls, 'aria-label': 'gun' });
    chip.appendChild(h('span', { class: 'pf-gun-icon' }));
    chip.appendChild(h('span', { class: 'pf-gun-level' }));
    return chip;
  }

  // ---- building ---------------------------------------------------------------------------------------------------
  function build() {
    if (built) return true;
    root = $('pf-hud');
    if (!root || !ui.dom || !PF.data) return false;
    built = true;
    const { h, icon } = ui.dom;
    root.textContent = '';
    root.setAttribute('aria-label', 'Flight status');

    // top band, left: score, lockout, tier bar; the gun chip
    el.digits = h('span', { class: 'pf-7seg pf-score-digits' });
    el.multVal = h('span', { class: 'pf-mult-val' });
    el.mult = h('span', { class: 'pf-mult' }, [h('span', { class: 'pf-mult-label', text: 'lockout ' }), el.multVal]);
    el.tier = h('span', { class: 'pf-tierbar', 'aria-hidden': 'true' });
    el.tierSegs = PF.cfg.tiers.map(() => {
      const fill = h('b');
      const seg = h('i', { class: 'pf-tier-seg' }, [fill]);
      el.tier.appendChild(seg);
      return { seg, fill };
    });
    const score = h('div', { class: 'pf-chip pf-score' }, [h('span', { class: 'pf-score-row' }, [el.digits, el.mult]), el.tier]);
    el.gunTop = gunChip('pf-gun-top');
    root.appendChild(h('div', { class: 'pf-hud-left' }, [score, el.gunTop]));

    // centre: date, era, running hash
    el.date = h('span', { class: 'pf-date' });
    el.era = h('span', { class: 'pf-era' });
    el.hash = h('span', { class: 'pf-hash', title: PF.data.hashchain && PF.data.hashchain.label ? PF.data.hashchain.label : null });
    el.hash.hidden = true;
    root.appendChild(h('div', { class: 'pf-chip pf-hud-mid' }, [el.date, el.era, el.hash]));

    // right: pips and sorry (the pause button sits to the right of this chip)
    el.pips = h('span', { class: 'pf-pips', role: 'img' });
    el.pipList = [];
    for (let i = 0; i < PF.cfg.pips; i++) {
      const pip = h('i', { class: 'pf-pip' }, [icon('glider')]);
      el.pips.appendChild(pip);
      el.pipList.push(pip);
    }
    el.sorry = h('span', { class: 'pf-sorry' });
    el.right = h('div', { class: 'pf-chip pf-hud-right' }, [el.pips, el.sorry]);
    root.appendChild(el.right);

    // readouts under the top band, left
    el.readouts = h('div', { class: 'pf-readouts', 'aria-live': 'off' });
    root.appendChild(el.readouts);

    // bottom band
    el.boostFill = h('i');
    el.boostBar = h('div', { class: 'pf-boostbar', 'aria-hidden': 'true' }, [icon('boost'), h('span', { class: 'pf-boostbar-track' }, [el.boostFill])]);
    el.ticks = h('div', { class: 'pf-ticks', 'aria-hidden': 'true' });
    el.tickList = PF.data.repos.map((r) => {
      const t = h('i', { class: 'pf-tick' + (r.forkKind === 'mirror' ? ' pf-tick-glass' : '') });
      el.ticks.appendChild(t);
      return t;
    });
    el.pos = h('b', { class: 'pf-tick-pos' });
    el.ticks.appendChild(el.pos);
    el.stars = h('span', { class: 'pf-chip pf-stars' });
    el.next = h('span', { class: 'pf-chip pf-next', 'aria-hidden': 'true' });
    el.gunBottom = gunChip('pf-gun-bottom');
    el.rings = h('span', { class: 'pf-chip pf-rings' });
    const row = h('div', { class: 'pf-hud-row' }, [el.stars, h('span', { class: 'pf-hud-row-mid' }, [el.next, el.gunBottom]), el.rings]);
    el.bottom = h('div', { class: 'pf-hud-bottom' }, [el.boostBar, el.ticks, row]);
    root.appendChild(el.bottom);

    // the touch boost button: an arc meter around the icon
    const boostBtn = $('pf-btn-boost');
    if (boostBtn && !boostBtn.querySelector('.pf-arc')) {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', '0 0 64 64');
      svg.setAttribute('class', 'pf-arc-svg');
      svg.setAttribute('aria-hidden', 'true');
      for (const cls of ['pf-arc-track', 'pf-arc']) {
        const c = document.createElementNS(NS, 'circle');
        c.setAttribute('cx', '32'); c.setAttribute('cy', '32'); c.setAttribute('r', '29');
        c.setAttribute('class', cls);
        if (cls === 'pf-arc') { c.setAttribute('stroke-dasharray', ARC_LEN.toFixed(2)); c.setAttribute('stroke-dashoffset', ARC_LEN.toFixed(2)); el.arc = c; }
        svg.appendChild(c);
      }
      boostBtn.appendChild(svg);
      boostBtn.appendChild(icon('boost', 'pf-boost-icon'));
    }

    // the hash row 0: loom-1 + 1.0 s (rows every 6 m to the end of the road)
    const hero = PF.data.repos.find((r) => r.hero === HASH_HERO);
    const slot = hero && PF.layout && PF.layout.slots ? PF.layout.slots[hero.index] : null;
    hashS0 = slot && PF.data.hashchain && Array.isArray(PF.data.hashchain.hex) ? slot.s0 + WAKE_SEC * slot.v : null;
    return true;
  }

  // ---- touch ------------------------------------------------------------------------------------------------------
  function coarse() {
    try { return !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); } catch (e) { return false; }
  }
  function syncTouch() {
    const t = $('pf-touch');
    document.documentElement.classList.toggle('pf-touch-on', touchOn);
    if (t) t.hidden = !(touchOn && shown && PF.phase !== 'failed' && PF.phase !== 'pause');
  }

  // ---- show and frame ---------------------------------------------------------------------------------------------
  function show(on) {
    if (!root) root = $('pf-hud');
    if (!root) return;
    if (on && !build()) return;
    shown = !!on;
    root.hidden = !shown;
    if (shown) { for (const k of Object.keys(last)) delete last[k]; ticksDirty = true; frame(); }
    syncTouch();
  }

  function tierView(st) {
    const tiers = PF.cfg.tiers;
    for (let k = 0; k < tiers.length; k++) {
      const lo = k ? tiers[k - 1] : 0, hi = tiers[k];
      const f = st.streak >= hi ? 1 : st.streak <= lo ? 0 : (st.streak - lo) / (hi - lo);
      const capped = (2 << k) > st.multCap;
      const s = el.tierSegs[k];
      const key = 'tier' + k;
      const v = (capped ? 'c' : '') + Math.round(f * 100);
      if (last[key] === v) continue;
      last[key] = v;
      s.fill.style.transform = 'scaleX(' + f.toFixed(3) + ')';
      s.seg.classList.toggle('pf-tier-capped', capped);
      s.seg.classList.toggle('pf-tier-full', f >= 1);
    }
  }

  function gunView(chip, st, key) {
    const g = st.gun || { family: 'spec', level: 1 };
    const v = g.family + ':' + g.level;
    if (last[key] === v) return;
    last[key] = v;
    const ico = chip.firstChild;
    ico.textContent = '';
    ico.appendChild(ui.dom.gunGlyph(g.family));
    const col = PF.data.guns && PF.data.guns[g.family] ? PF.data.guns[g.family].color : null;
    ico.style.color = ui.dom.hex(col, '#f5f3ee');
    chip.lastChild.textContent = String(g.level);
    chip.setAttribute('aria-label', 'gun ' + g.family + ' level ' + g.level);
  }

  function ticksView(st, cur) {
    const repos = PF.data.repos;
    for (let i = 0; i < repos.length; i++) {
      const name = repos[i].name;
      let cls = 'pf-tick';
      if (repos[i].forkKind === 'mirror') cls += ' pf-tick-glass';
      if (st.committed.has(name)) cls += ' pf-tick-done';
      else if (st.axioms.indexOf(name) >= 0) cls += ' pf-tick-missed';
      else if (i < cur) cls += ' pf-tick-passed';
      if (st.admitted.indexOf(name) >= 0) cls += ' pf-tick-admitted';
      else if (st.sorry.indexOf(name) >= 0) cls += ' pf-tick-sorry';
      if (i === cur) cls += ' pf-tick-now';
      const t = el.tickList[i];
      if (t.className !== cls) t.className = cls;
    }
  }

  function posFraction(s) {
    const L = PF.layout, sl = L.slots, n = sl.length;
    const i = L.slotAt(s);
    const a = sl[i];
    const bEnd = i + 1 < n ? sl[i + 1].s0 : L.tip.s0;
    if (s < a.s0) return 0.5 / n * Math.max(0, s / Math.max(1, a.s0));
    const f = PF.util.clamp((s - a.s0) / Math.max(1, bEnd - a.s0), 0, 1);
    return PF.util.clamp((i + 0.5 + f) / n, 0, 1);
  }

  function nextView(cur) {
    if (last.next === cur) return;
    last.next = cur;
    const { h, gunGlyph, hex } = ui.dom;
    const repos = PF.data.repos;
    el.next.textContent = '';
    for (let k = 0; k < NEXT_DOTS; k++) {
      const r = repos[cur + 1 + k];
      if (!r) break;
      const lang = PF.data.languages[r.language];
      const color = hex((lang && lang.lifted) || r.languageColor);
      const item = h('span', { class: 'pf-next-item' + (r.fork ? ' pf-next-fork' : ' pf-next-orig'), style: '--c:' + color });
      item.appendChild(h('i', { class: 'pf-dot' }));
      if (!r.fork && r.gun && r.gun.family) item.appendChild(gunGlyph(r.gun.family));
      el.next.appendChild(item);
    }
  }

  function frame() {
    if (!shown || !built || !PF.data || !PF.layout || !PF.layout.slots.length) return;
    const st = PF.run.state;
    const p = PF.player;
    const s = Math.max(0, Number(p.s) || 0);

    const blank = PF.time.t < blankUntil;
    const scoreKey = st.score + (blank ? 'b' : '');
    if (last.score !== scoreKey) {
      last.score = scoreKey;
      ui.sevenseg.render(el.digits, st.score, { digits: 8, blank, label: blank ? '' : 'score ' + fmt(st.score) });
    }
    if (last.mult !== st.mult) {
      last.mult = st.mult;
      el.multVal.textContent = '\u00d7' + st.mult;
      el.mult.classList.toggle('pf-mult-on', st.mult > 1);
    }
    tierView(st);
    gunView(el.gunTop, st, 'gunTop');
    gunView(el.gunBottom, st, 'gunBottom');

    setText(el.date, 'date', PF.layout.dateAt(s));
    const eraId = PF.layout.eraAt(s);
    if (last.eraId !== eraId) {
      last.eraId = eraId;
      const e = ui.dom.eraById(eraId);
      el.era.textContent = e ? e.name : '';
    }
    const chain = PF.data.hashchain;
    if (hashS0 !== null && s >= hashS0 && chain && chain.hex.length) {
      const row = Math.min(chain.hex.length - 1, Math.floor((s - hashS0) / HASH_ROW_M));
      if (last.hashRow !== row) { last.hashRow = row; el.hash.textContent = String(chain.hex[row]).slice(0, HASH_CHARS); }
      if (el.hash.hidden) el.hash.hidden = false;
    } else if (!el.hash.hidden) { el.hash.hidden = true; last.hashRow = -1; }

    if (last.pips !== st.pips) {
      last.pips = st.pips;
      el.pipList.forEach((pip, k) => pip.classList.toggle('pf-pip-lost', k >= st.pips));
      el.pips.setAttribute('aria-label', st.pips + ' of ' + PF.cfg.pips + ' pips');
    }
    setText(el.sorry, 'sorry', 'sorry ' + st.sorry.length);

    const cur = PF.layout.slotAt(s);
    if (ticksDirty || last.cur !== cur) { ticksDirty = false; last.cur = cur; ticksView(st, cur); }
    const pos = Math.round(posFraction(s) * 1000) / 10;
    if (last.pos !== pos) { last.pos = pos; el.pos.style.left = pos + '%'; }
    nextView(cur);

    setText(el.stars, 'stars', '\u2605 ' + fmt(st.stars) + ' / ' + fmt(PF.data.totals.stars));
    setText(el.rings, 'rings', 'rings ' + st.committed.size + ' / ' + PF.data.repos.length);

    const meter = PF.util.clamp(Number(p.boostMeter) || 0, 0, 1);
    const mKey = Math.round(meter * 200) + (p.boosting ? 'b' : '');
    if (last.meter !== mKey) {
      last.meter = mKey;
      el.boostFill.style.transform = 'scaleX(' + meter.toFixed(3) + ')';
      el.boostBar.classList.toggle('pf-boosting', !!p.boosting);
      if (el.arc) el.arc.setAttribute('stroke-dashoffset', (ARC_LEN * (1 - meter)).toFixed(2));
      const b = $('pf-btn-boost');
      if (b) b.classList.toggle('pf-boosting', !!p.boosting);
    }
  }

  // ---- readouts and the display blank -----------------------------------------------------------------------------
  function readout(key, text) {
    if (!build()) return;
    const k = String(key);
    let chip = readouts.get(k);
    if (text === null || text === undefined) {
      if (chip) { chip.remove(); readouts.delete(k); readoutSpace(); }
      return;
    }
    if (!chip) {
      if (readouts.size >= MAX_READOUTS) {
        const oldest = readouts.keys().next().value;
        readouts.get(oldest).remove();
        readouts.delete(oldest);
      }
      chip = ui.dom.h('div', { class: 'pf-chip pf-readout' });
      el.readouts.appendChild(chip);
      readouts.set(k, chip);
    }
    const s = String(text);
    if (chip.__pfText === s) return;            // set pieces may call this every step: only a change touches the DOM
    chip.__pfText = s;
    chip.textContent = s;
    readoutSpace();
  }
  function clearReadouts() { for (const c of readouts.values()) c.remove(); readouts.clear(); readoutSpace(); }
  // toasts sit under the readouts (css: --pf-readout-h)
  function readoutSpace() {
    const hgt = el.readouts && readouts.size ? el.readouts.offsetHeight + 6 : 0;
    document.documentElement.style.setProperty('--pf-readout-h', hgt + 'px');
  }

  function blank(sec) {
    blankUntil = PF.time.t + Math.max(0, Number(sec) || 0);
    last.score = null;
    frame();
  }

  function flash(node, cls, ms) {
    if (!node) return 0;
    node.classList.remove(cls);
    void node.offsetWidth;          // restart the animation
    node.classList.add(cls);
    return setTimeout(() => node.classList.remove(cls), ms);
  }

  ui.hud = { show, frame, blank, readout };

  PF.register('module', 'hud', {
    order: 80,
    init() {
      touchOn = coarse();
      build();
      const dirty = () => { ticksDirty = true; };
      const on = PF.bus.on;
      on('phase:change', (p) => {
        show(isSim(p.to) || p.to === 'pause' || p.to === 'failed');
        if (p.to === 'title') { clearReadouts(); blankUntil = -1; }
      });
      on('readout:clear', (p) => { if (p && p.key !== undefined) readout(p.key, null); });
      on('run:start', () => {
        clearReadouts();
        blankUntil = -1;
        dirty();
        hintAt = (PF.settings.hints !== false && !(Number(PF.save.get('runs')) > 0)) ? HINT_AT : -1;
      });
      on('run:rollback', () => { clearReadouts(); dirty(); });
      for (const name of ['ring:thread', 'ring:miss', 'repo:exit', 'repo:enter', 'run:admit', 'pips:change']) on(name, dirty);
      on('player:sorry', () => {
        dirty();
        clearTimeout(flashTimer);
        if (el.right) flashTimer = flash(el.right, 'pf-hit', 700);
      });
      on('streak:tier', () => {
        clearTimeout(bumpTimer);
        if (el.mult && !PF.settings.reduceMotion) bumpTimer = flash(el.mult, 'pf-bump', 500);
      });
      window.addEventListener('touchstart', () => { if (!touchOn) { touchOn = true; syncTouch(); } }, { passive: true, capture: true });
    },
    runStart() {},
    step() {
      if (hintAt >= 0 && PF.time.t >= hintAt) {      // the first-run steering hint (GAME_DESIGN 3.2), on game time
        hintAt = -1;
        ui.toast(touchOn ? 'Drag anywhere to steer; hold the boost button to boost' : 'Move the mouse, drag, or use the arrow keys',
          { kind: 'hint', ms: 4200 });
      }
    },
    frame() { frame(); },
    reset() {},
    dispose() {},
  });
}());
