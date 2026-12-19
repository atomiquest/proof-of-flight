/* Proof of Flight · js/ui/sevenseg.js · owner UI · SVG seven-segment digits (HUD, title, end, canvas painter for 3D displays) · public API: PF.ui.sevenseg */
(function () {
  'use strict';

  // One digit cell is 12 x 20 units, slanted 6 degrees, 15 units apart. render() builds an SVG once per
  // element and afterwards only toggles segment classes, so the HUD score can update every frame without
  // allocating. Lit segments use currentColor; unlit ones are the same colour at low opacity (CSS), so the
  // display reads as a real LED window. A visually hidden text copy carries the value for screen readers.

  const ui = PF.ui = PF.ui || {};
  const NS = 'http://www.w3.org/2000/svg';
  const CELL_W = 12, CELL_H = 20, ADV = 15, SLANT = Math.tan(6 * Math.PI / 180), PAD = CELL_H * SLANT;

  // segment polygons a..g in cell units (hexagonal bars with bevelled ends)
  const SEG = {
    a: [[1.4, 1], [2.4, 0], [9.6, 0], [10.6, 1], [9.6, 2], [2.4, 2]],
    b: [[11, 1.4], [12, 2.4], [12, 8.6], [11, 9.6], [10, 8.6], [10, 2.4]],
    c: [[11, 10.4], [12, 11.4], [12, 17.6], [11, 18.6], [10, 17.6], [10, 11.4]],
    d: [[1.4, 19], [2.4, 18], [9.6, 18], [10.6, 19], [9.6, 20], [2.4, 20]],
    e: [[1, 10.4], [2, 11.4], [2, 17.6], [1, 18.6], [0, 17.6], [0, 11.4]],
    f: [[1, 1.4], [2, 2.4], [2, 8.6], [1, 9.6], [0, 8.6], [0, 2.4]],
    g: [[1.4, 10], [2.4, 9], [9.6, 9], [10.6, 10], [9.6, 11], [2.4, 11]],
  };
  const ORDER = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const DOT = [[12.7, 18.2], [14.3, 18.2], [14.3, 20], [12.7, 20]];
  const TAIL = [[13.5, 20], [14.3, 20], [13.2, 22.2], [12.4, 22.2]];   // turns the dot into a comma

  // glyph -> lit segments (digits, hex and the letters a few set pieces need)
  const GLYPH = {
    0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
    A: 'abcefg', B: 'cdefg', C: 'adef', D: 'bcdeg', E: 'adefg', F: 'aefg', G: 'acdef', H: 'bcefg', I: 'ef', J: 'bcde',
    L: 'def', N: 'ceg', O: 'cdeg', P: 'abefg', Q: 'abcfg', R: 'eg', S: 'acdfg', T: 'defg', U: 'bcdef', Y: 'bcdfg',
    '-': 'g', _: 'd', ' ': '', '=': 'dg',
  };

  function lit(ch) {
    const k = ch === undefined || ch === null ? ' ' : String(ch);
    const g = GLYPH[k] !== undefined ? GLYPH[k] : GLYPH[k.toUpperCase()];
    return g === undefined ? '' : g;
  }

  // "1,177" -> cells [{ch:'1', dp:','}, {ch:'1'}, {ch:'7'}, {ch:'7'}]; a separator attaches to the cell before it
  function cells(text) {
    const out = [];
    for (const ch of String(text)) {
      if ((ch === ',' || ch === '.' || ch === ':') && out.length) { out[out.length - 1].dp = ch; continue; }
      out.push({ ch, dp: null });
    }
    return out;
  }

  // value + {digits, pad} -> the string to show. Numbers are rounded and never negative; `digits` pads
  // on the left with blank (ghost) cells, or with zeros when pad is '0'. `group: true` adds thousands commas.
  function format(value, opts) {
    const o = opts || {};
    let s;
    if (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) {
      const n = Math.max(0, Math.round(Number(value) || 0));
      s = o.group ? PF.util.fmtInt(n) : String(n);
    } else {
      s = value === null || value === undefined ? '' : String(value);
    }
    const want = o.digits | 0;
    let count = cells(s).length;
    if (want && count > want && /^[\d,]+$/.test(s)) s = '9'.repeat(want);   // overflow: show the top value
    count = cells(s).length;
    if (want && count < want) s = (o.pad === '0' ? '0' : ' ').repeat(want - count) + s;
    return s;
  }

  function pts(poly, dx) {
    let out = '';
    for (let i = 0; i < poly.length; i++) out += (i ? ' ' : '') + (poly[i][0] + dx).toFixed(2) + ',' + poly[i][1];
    return out;
  }

  function buildSvg(n, comma) {
    const svg = document.createElementNS(NS, 'svg');
    const w = n * ADV - (ADV - CELL_W) + PAD + 2.4;
    svg.setAttribute('viewBox', '0 0 ' + w.toFixed(2) + ' ' + (comma ? 22.4 : CELL_H));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('class', 'pf-7seg-svg');
    const digits = [];
    for (let i = 0; i < n; i++) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('transform', 'translate(' + (i * ADV + PAD).toFixed(2) + ' 0) skewX(-6)');
      const segs = {};
      for (const k of ORDER) {
        const p = document.createElementNS(NS, 'polygon');
        p.setAttribute('points', pts(SEG[k], 0));
        p.setAttribute('class', 'pf-seg pf-seg-off');
        g.appendChild(p);
        segs[k] = p;
      }
      const dot = document.createElementNS(NS, 'polygon');
      dot.setAttribute('points', pts(DOT, 0));
      dot.setAttribute('class', 'pf-seg pf-seg-none');
      g.appendChild(dot);
      const tail = document.createElementNS(NS, 'polygon');
      tail.setAttribute('points', pts(TAIL, 0));
      tail.setAttribute('class', 'pf-seg pf-seg-none');
      g.appendChild(tail);
      svg.appendChild(g);
      digits.push({ segs, dot, tail, key: '' });
    }
    return { svg, digits };
  }

  // Draws value into el as SVG digits. opts: { digits, pad: ' ' | '0', group, blank, label }.
  function render(el, value, opts) {
    if (!el) return;
    const o = opts || {};
    const text = format(value, o);
    const list = cells(text);
    const comma = list.some((c) => c.dp === ',');
    let st = el.__pf7;
    if (!st || st.n !== list.length || st.comma !== comma) {
      const built = buildSvg(list.length, comma);
      const sr = document.createElement('span');
      sr.className = 'pf-sr';
      el.textContent = '';
      el.appendChild(built.svg);
      el.appendChild(sr);
      st = el.__pf7 = { n: list.length, comma, digits: built.digits, sr, text: null, blank: null };
      el.classList.add('pf-7seg-on');
    }
    const blank = !!o.blank;
    if (st.text === text && st.blank === blank) return;
    st.text = text;
    st.blank = blank;
    for (let i = 0; i < list.length; i++) {
      const c = list[i], d = st.digits[i];
      const on = blank ? '' : lit(c.ch);
      const key = on + '|' + (blank ? '' : c.dp || '');
      if (d.key === key) continue;
      d.key = key;
      for (const k of ORDER) d.segs[k].setAttribute('class', on.indexOf(k) >= 0 ? 'pf-seg pf-seg-on' : 'pf-seg pf-seg-off');
      const dp = blank ? null : c.dp;
      d.dot.setAttribute('class', dp ? 'pf-seg pf-seg-on' : 'pf-seg pf-seg-none');
      d.tail.setAttribute('class', dp === ',' ? 'pf-seg pf-seg-on' : 'pf-seg pf-seg-none');
    }
    st.sr.textContent = blank ? '' : (o.label !== undefined ? String(o.label) : text.trim());
  }

  // Canvas painter for 3D displays (year gates, the dts02 board). rect: {x, y, w, h} (or [x, y, w, h]);
  // opts: { lit: '#ff6a5a', unlit: '#3a1d1a', digits, pad, group, bg }. Digits are centred in rect.
  function paint(ctx2d, value, rect, opts) {
    if (!ctx2d) return;
    const o = opts || {};
    const r = Array.isArray(rect) ? { x: rect[0], y: rect[1], w: rect[2], h: rect[3] } : (rect || { x: 0, y: 0, w: 0, h: 0 });
    const list = cells(format(value, o));
    if (!list.length || !(r.w > 0) || !(r.h > 0)) return;
    const totalW = list.length * ADV - (ADV - CELL_W) + PAD + 2.4;
    const k = Math.min(r.w / totalW, r.h / CELL_H);
    const ox = r.x + (r.w - totalW * k) / 2, oy = r.y + (r.h - CELL_H * k) / 2;
    const litC = o.lit || '#ff6a5a', unlitC = o.unlit || '#3a1d1a';
    ctx2d.save();
    if (o.bg) { ctx2d.fillStyle = o.bg; ctx2d.fillRect(r.x, r.y, r.w, r.h); }
    ctx2d.restore();
    for (let i = 0; i < list.length; i++) {
      const on = lit(list[i].ch);
      ctx2d.save();                                   // keeps the caller's own transform
      ctx2d.translate(ox + (i * ADV + PAD) * k, oy);
      ctx2d.transform(1, 0, -SLANT, 1, 0, 0);
      ctx2d.scale(k, k);
      for (const s of ORDER) poly(ctx2d, SEG[s], on.indexOf(s) >= 0 ? litC : unlitC);
      if (list[i].dp) {
        poly(ctx2d, DOT, litC);
        if (list[i].dp === ',') poly(ctx2d, TAIL, litC);
      }
      ctx2d.restore();
    }
  }

  function poly(ctx, p, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(p[0][0], p[0][1]);
    for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]);
    ctx.closePath();
    ctx.fill();
  }

  ui.sevenseg = { render, paint, format };

  PF.register('module', 'sevenseg', { order: 80, init() {}, runStart() {}, step() {}, frame() {}, reset() {}, dispose() {} });
}());
