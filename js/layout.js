/* Proof of Flight · js/layout.js · owner PATH · slots, gates, s mapping, static placements, placement shapes and basic, reachability and strand checks · public API: PF.layout */
(function () {
  'use strict';
  // Slots, eras, years, the tip and the road length are copied from game-data (build-data.py wrote the exact
  // s0, t0 and gate spans; nothing here re-derives them). place() runs every segment's pure layout(L) (or
  // basic) once at boot and stores absolute placements. The placement shapes are pure functions of (L, opts):
  // stars come out as ridable strands (GAME_DESIGN 4.4), rings on stations and reachable from the previous
  // repo's rings (4.3), motes on the racing line and bugs in the family formation (4.5, 7.1).
  //
  // Conventions every caller can rely on:
  //  - a star may carry `strand` (number or string); checkStrands groups stars by it (stars without one form a
  //    single strand per slot), sorts each group by s and checks neighbours. Shapes number their strands from a
  //    counter in L, so several shape calls in one layout never share a strand.
  //  - wall cells: bit (row * cols + col), col 0 at x0 (left), row 0 at y0 (bottom); a cell passes when it is
  //    open or soft and not membrane; outside the wall's rectangle is open air.
  //  - L.prevRings: the committing rings of the closest earlier slot that has any, as [{s, x, y}] (absolute s;
  //    the run start {s 0, x 0, y 6} for the first slot). rings() and basic() keep every ring reachable from them.

  const cfg = PF.cfg;
  const C = cfg.corridor;
  const S = cfg.strand;
  const STATION_X = [-5, 0, 5];
  const STATION_Y = [3, 6, 9];
  const VINE_X = 6.5;
  const KEYS = ['rings', 'stars', 'motes', 'bugs', 'walls', 'hazards', 'zones', 'wells', 'labels'];
  const SX = S.dxPerDs * 0.9;          // shapes keep 10% inside the strand slope limits
  const SY = S.dyPerDs * 0.9;
  const GAP = 2.4;                     // preferred metres between neighbouring stars of a strand
  const RING_GAP = 30;                 // metres between a repo's rings, at most (GAME_DESIGN 4.3)
  const REACH = 0.8;                   // |dx| / vxMax + |dy| / vyMax <= 0.8 * ds / v
  const EPS = 1e-6;
  const TAU = 2 * Math.PI;

  let D = null;
  let byName = new Map();
  let ringList = [];                   // every placed ring, sorted by s: { s, slot, ring }
  const warned = new Set();

  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const emptyPlacement = () => ({ rings: [], stars: [], motes: [], bugs: [], walls: [], hazards: [], zones: [], wells: [], labels: [] });

  // notes: shape fallbacks. issue = true ones (unknown ids, broken strands) are reported by checkReachability
  // as layout:shape, so selfTest catches a typo in a segment's layout.
  function note(code, msg, issue) { if (!warned.has(code)) { warned.add(code); api.notes.push({ code, msg, issue: !!issue }); } }

  function defOf(repo) {
    if (!repo) return PF.get('hero', '__tip') || null;
    if (repo.role === 'hero') return PF.get('hero', repo.hero) || null;
    return repo.twist ? PF.get('twist', repo.twist) || null : null;
  }

  // ---- build: slots, eras, years, tip, length (from data) --------------------------------------------------
  function build(data) {
    D = data;
    const repos = data.repos;
    const run = data.run;
    api.slots = repos.map((r, i) => {
      const sl = r.slot;
      const yg = sl.yearGate, eg = sl.eraGate;
      return {
        index: i, n: r.n, repo: r, era: r.era, t0: sl.t0Exact, seconds: sl.seconds, v: sl.v,
        s0: sl.s0Exact, s1: 0, sMid: 0, gapBefore: sl.gapBefore,
        yearGate: yg ? { year: yg.year, s: (yg.s0 + yg.s1) / 2, s0: yg.s0, s1: yg.s1 } : null,
        eraGate: eg ? { era: eg.era, s0: eg.s0, s1: eg.s1, reprise: eg.reprise } : null,
      };
    });
    api.slots.forEach((sl, i) => {
      const next = api.slots[i + 1];
      const end = next ? next.s0 : run.tipSExact;
      sl.s1 = Math.min(sl.s0 + sl.seconds * sl.v, end);
      sl.sMid = (sl.s0 + sl.s1) / 2;
    });
    byName = new Map(api.slots.map((sl) => [sl.repo.name, sl]));
    const lastEra = data.eras[data.eras.length - 1].id;
    api.tip = {
      s0: run.tipSExact, s1: run.lengthExact, wordGates: run.wordGates.slice(), seconds: run.tip, v: run.tipV,
      // the '__tip' segment (ending.js) as a slot-like record: no repo, index 63, after the last slot
      slot: { index: repos.length, n: repos.length + 1, repo: null, era: lastEra, t0: run.tipTExact, seconds: run.tip,
        v: run.tipV, s0: run.tipSExact, s1: run.lengthExact, sMid: (run.tipSExact + run.lengthExact) / 2, gapBefore: 0,
        yearGate: null, eraGate: null, tip: true },
      placement: emptyPlacement(),
    };
    api.length = run.lengthExact;
    api.eras = data.eras.map((e, k) => {
      const first = api.slots.find((sl) => sl.era === e.id);
      const gate = first && first.eraGate ? { s0: first.eraGate.s0, s1: first.eraGate.s1, reprise: first.eraGate.reprise } : null;
      return { id: e.id, name: e.name, index: k, s0: gate ? gate.s0 : 0, s1: 0, gate, slot0: first ? first.index : -1 };
    });
    api.eras.forEach((e, k) => { e.s1 = k + 1 < api.eras.length ? api.eras[k + 1].s0 : api.tip.s0; });
    api.years = api.slots.filter((sl) => sl.yearGate).map((sl) => ({ year: sl.yearGate.year, s: sl.yearGate.s, s0: sl.yearGate.s0, s1: sl.yearGate.s1, slot: sl.index }));
    // the eight word gates of the tip: the bio's words, in order (GAME_DESIGN 14)
    const words = String((data.profile && data.profile.bio) || '').split(/\s+/).filter(Boolean);
    api.tip.words = words.length === api.tip.wordGates.length ? words : api.tip.wordGates.map(() => '');
    api.tip.gates = api.tip.wordGates.map((s, k) => ({ k, s, word: api.tip.words[k] }));
    // every gate along the road, in s order: year gates (s = midpoint), era gates (s0..s1), word gates
    api.gates = [];
    for (const sl of api.slots) {
      if (sl.eraGate) {
        // the Reef to Canyon gate holds rbm's reprise first (GAME_DESIGN 5.4): the gate itself is its last 3 s
        const g = sl.eraGate, rs = g.reprise ? Math.min(g.s1, g.s0 + g.reprise * sl.v) : g.s0;
        api.gates.push({ kind: 'era', era: g.era, s: g.s0, s0: g.s0, s1: g.s1, reprise: g.reprise, repriseSpan: g.reprise ? { s0: g.s0, s1: rs } : null, frame: rs, slot: sl.index });
      }
      if (sl.yearGate) api.gates.push({ kind: 'year', year: sl.yearGate.year, s: sl.yearGate.s, s0: sl.yearGate.s0, s1: sl.yearGate.s1, slot: sl.index });
    }
    for (const g of api.tip.gates) api.gates.push({ kind: 'word', k: g.k, word: g.word, s: g.s, s0: g.s, s1: g.s, slot: repos.length });
    api.gates.sort((a, b) => a.s - b.s);
    // s <-> nominal run time: knots at every slot start and end and at the tip (speed is constant between knots:
    // a slot's own v inside it, the next slot's v in the gates and quiet stretches before it, 52 m/s on the tip)
    const kn = [[0, 0]];
    for (const sl of api.slots) { kn.push([sl.s0, sl.t0]); kn.push([sl.s1, sl.t0 + (sl.s1 - sl.s0) / sl.v]); }
    kn.push([run.tipSExact, run.tipTExact], [run.lengthExact, run.tipTExact + run.tip]);
    knotS = Float64Array.from(kn.map((k) => k[0]));
    knotT = Float64Array.from(kn.map((k) => k[1]));
  }

  let knotS = new Float64Array([0, 1]), knotT = new Float64Array([0, 1 / cfg.speed.base]);
  function interp(xs, ys, x) {
    const n = xs.length;
    if (!(x > xs[0])) return ys[0] + (x - xs[0]) * (ys[1] - ys[0]) / ((xs[1] - xs[0]) || 1);
    if (x >= xs[n - 1]) return ys[n - 1] + (x - xs[n - 1]) * (ys[n - 1] - ys[n - 2]) / ((xs[n - 1] - xs[n - 2]) || 1);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    const d = xs[hi] - xs[lo];
    return d > 0 ? ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / d : ys[lo];
  }
  // nominal run seconds at s (Table A's clock) and back
  function tAt(s) { return interp(knotS, knotT, Number(s) || 0); }
  function sAtT(t) { return interp(knotT, knotS, Number(t) || 0); }

  // Segment path ops in slot seconds -> {s0, s1, turn | climb | helix} in metres (ARCHITECTURE 7.2).
  function pathOps() {
    const ops = [];
    const all = api.slots.concat(api.tip && api.tip.slot ? [api.tip.slot] : []);
    for (const sl of all) {
      const def = defOf(sl.repo);
      if (!def || !Array.isArray(def.path)) continue;
      for (const op of def.path) {
        if (!op || !(op.len > 0)) continue;
        const o = { s0: sl.s0 + op.at * sl.v, s1: sl.s0 + (op.at + op.len) * sl.v, slot: sl.index };
        if (op.turn !== undefined) o.turn = op.turn;
        if (op.climb !== undefined) o.climb = op.climb;
        if (op.helix) o.helix = Object.assign({}, op.helix);
        ops.push(o);
      }
    }
    return ops;
  }

  // ---- the layout context L (pure: no THREE objects) -------------------------------------------------------
  function prevRingsOf(i) {
    for (let k = i - 1; k >= 0; k--) {
      const pl = api.placements[k];
      if (!pl) break;
      const list = pl.rings.filter((g) => g.commits !== false).map((g) => ({ s: g.s, x: g.x, y: g.y }));
      if (list.length) return list;
    }
    return [{ s: 0, x: cfg.start.x, y: cfg.start.y }];
  }

  function context(i) {
    const tip = i === api.slots.length || i === 'tip';
    const slot = tip ? api.tip.slot : api.slots[i];
    if (!slot) return null;
    const r = slot.repo;
    const name = r ? r.name : '__tip';
    const L = {
      repo: r, slot, rng: PF.rng(PF.seedFor(name, 1)), cfg,
      ds: (sec) => sec * slot.v,
      sAt: (sec) => slot.s0 + sec * slot.v,
      station: (col, row) => ({ x: STATION_X[clamp(col | 0, -1, 1) + 1], y: STATION_Y[clamp(row | 0, 0, 2)] }),
      vineX: r && r.vineSide === 'L' ? -VINE_X : r && r.vineSide === 'R' ? VINE_X : null,
      ringRadius: r ? r.rings.radius : 1.6, ringCount: r ? r.rings.count : 0,
      family: r && D ? D.families[r.family] || null : null,
      prevRings: prevRingsOf(tip ? api.slots.length : i),
      shapes: api.shapes,
      basic: () => basic(L),
      _strand: 0,
    };
    return L;
  }

  // ---- shape frame: the window in local metres (from the slot's s0) and the box inside the star corridor ----
  function frameOf(L, opts, defaults) {
    const o = opts || {};
    const d = defaults || {};
    const sec = L.slot.seconds, v = L.slot.v;
    const ds0 = num(o.ds0, num(d.ds0, 0.2 * sec)), ds1 = num(o.ds1, num(d.ds1, 0.8 * sec));
    const m0 = ds0 * v, m1 = Math.max(ds0 * v + 1, ds1 * v);
    const x0 = num(o.x0, num(d.x0, 0)), y0 = num(o.y0, num(d.y0, 6));
    const w = Math.max(0, num(o.width, num(d.width, 12))), h = Math.max(0, num(o.height, num(d.height, 6)));
    const xm = d.xMax || S.xMax, ylo = d.yMin || S.yMin, yhi = d.yMax || S.yMax;
    const xLo = clamp(x0 - w / 2, -xm, xm), xHi = clamp(x0 + w / 2, -xm, xm);
    const yLo = clamp(y0 - h / 2, ylo, yhi), yHi = clamp(y0 + h / 2, ylo, yhi);
    return { v, sec, m0, m1, span: m1 - m0, cx: (xLo + xHi) / 2, cy: (yLo + yHi) / 2, hw: (xHi - xLo) / 2, hh: (yHi - yLo) / 2, xLo, xHi, yLo, yHi };
  }

  const need = (n, span) => Math.max(1, Math.ceil(n * GAP / Math.max(1, span)));

  // Shapes draw from their own streams, never from the layout's rng: a layout's own draws do not shift when a
  // shape changes, and rings() gives the same stations for every decorative pattern (single, dashed, keyhole,
  // gear, drift, conveyor), so a twist that re-places basic()'s rings with another pattern keeps its motes on
  // the line. Stars, motes and bugs number their calls per L, so two calls of one shape in a layout differ.
  function shapeRng(L, key, counted) {
    const name = L.repo ? L.repo.name : '__tip';
    let k = key;
    if (counted) { L._calls = L._calls || {}; const c = L._calls[key] = (L._calls[key] || 0) + 1; k += '|' + c; }
    return PF.rng(PF.seedFor(name + '|' + k, 1));
  }

  // ---- stars -------------------------------------------------------------------------------------------------
  // A strand: {m0, m1, at(m, out) -> writes out.x, out.y, w: weight, teeth?: bool, pieces?: [...]}.
  // Stars are spread over strands by weight (largest remainder), centred in equal steps of each strand.
  function apportion(n, weights) {
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    const raw = weights.map((w) => n * w / total);
    const out = raw.map(Math.floor);
    let left = n - out.reduce((a, b) => a + b, 0);
    const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (let k = 0; k < order.length && left > 0; k++, left--) out[order[k][1]]++;
    return out;
  }

  function sampleStrand(st, c, F, out, id) {
    if (c <= 0) return;
    const p = { x: 0, y: 0 };
    let cuts = null;
    if (st.teeth && c > 3) {   // gear teeth: groups of three, a wider gap between groups
      cuts = [0];
      for (let j = 1; j < c; j++) cuts.push(cuts[j - 1] + (j % 3 === 0 ? 2.4 : 1));
      const total = cuts[c - 1] + 1;
      cuts = cuts.map((u) => (u + 0.5) / total);
    }
    for (let j = 0; j < c; j++) {
      const u = cuts ? cuts[j] : st.skipStart ? (j + 1) / c : (j + 0.5) / c;
      const m = st.m0 + (st.m1 - st.m0) * u;
      st.at(m, p);
      out.push({ m, x: clamp(p.x, -S.xMax, S.xMax), y: clamp(p.y, S.yMin, S.yMax), strand: id });
    }
  }

  // a polyline strand with starred and bare pieces: pieces [{m0, m1, x0, x1, y0, y1, star}]
  function sampleStrandPieces(st, c, out, id) {
    const starred = st.pieces.filter((pc) => pc.star && pc.m1 > pc.m0);
    const counts = apportion(c, starred.map((pc) => pc.m1 - pc.m0));
    starred.forEach((pc, k) => {
      for (let j = 0; j < counts[k]; j++) {
        const u = (j + 0.5) / counts[k];
        out.push({ m: lerp(pc.m0, pc.m1, u), x: clamp(lerp(pc.x0, pc.x1, u), -S.xMax, S.xMax), y: clamp(lerp(pc.y0, pc.y1, u), S.yMin, S.yMax), strand: id });
      }
    });
  }

  function emitStars(strands, n, F, L) {
    const counts = apportion(n, strands.map((st) => st.w !== undefined ? st.w : st.m1 - st.m0));
    const pts = [];
    const base = L._strand || 0;
    strands.forEach((st, j) => {
      if (st.pieces) sampleStrandPieces(st, counts[j], pts, base + j);
      else sampleStrand(st, counts[j], F, pts, base + j);
    });
    L._strand = base + strands.length;
    pts.sort((a, b) => a.m - b.m || a.strand - b.strand);
    return pts.map((p) => ({ ds: p.m / F.v, x: round3(p.x), y: round3(p.y), strand: p.strand }));
  }

  const round3 = (x) => Math.round(x * 1000) / 1000;

  function helixStrands(F, k, r, ry, phase, teeth) {
    const w = Math.min(r > 0 ? SX / r : Infinity, ry > 0 ? SY / ry : Infinity, 0.5);
    const out = [];
    for (let j = 0; j < k; j++) {
      const th0 = phase + TAU * j / k;
      out.push({ m0: F.m0, m1: F.m1, teeth: !!teeth, at: (m, p) => { const th = th0 + w * (m - F.m0); p.x = F.cx + r * Math.cos(th); p.y = F.cy + ry * Math.sin(th); } });
    }
    return out;
  }

  function laneStrands(F, xs, ys) {
    const out = [];
    for (const y of ys) for (const x of xs) out.push({ m0: F.m0, m1: F.m1, at: (m, p) => { p.x = x; p.y = y; } });
    return out;
  }

  function spread(c, lo, hi) {   // c values evenly inside [lo, hi]
    if (c <= 1) return [(lo + hi) / 2];
    const a = [];
    for (let j = 0; j < c; j++) a.push(lo + (hi - lo) * j / (c - 1));
    return a;
  }

  const STAR_SHAPES = {
    line(F, n, o) {
      const k = Math.max(o.strands || 1, need(n, F.span));
      if (k === 1 && (o.x1 !== undefined || o.y1 !== undefined)) {
        const xa = F.cx, ya = F.cy;
        const xb = xa + clamp(num(o.x1, xa) - xa, -SX * F.span, SX * F.span), yb = ya + clamp(num(o.y1, ya) - ya, -SY * F.span, SY * F.span);
        return [{ m0: F.m0, m1: F.m1, at: (m, p) => { const u = (m - F.m0) / F.span; p.x = lerp(xa, xb, u); p.y = lerp(ya, yb, u); } }];
      }
      const ys = k === 1 ? [F.cy] : spread(k, F.cy - Math.min(F.hh, 1.2 * (k - 1)), F.cy + Math.min(F.hh, 1.2 * (k - 1)));
      return laneStrands(F, [F.cx], ys);
    },
    lambda(F, n, o) {   // the long stroke and the short stroke that joins it halfway
      const hwL = Math.min(F.hw, 0.5 * SX * F.span), a = Math.min(F.hh, 0.5 * SY * F.span, 1.5);
      const copies = Math.max(o.strands ? Math.ceil(o.strands / 2) : 1, need(n, 1.5 * F.span));
      const out = [];
      const offs = copies === 1 ? [0] : spread(copies, -Math.max(0, F.hh - a), Math.max(0, F.hh - a));
      for (const dy of offs) {
        out.push({ m0: F.m0, m1: F.m1, at: (m, p) => { const u = (m - F.m0) / F.span; p.x = F.cx + hwL - 2 * hwL * u; p.y = F.cy + dy + a - 2 * a * u; } });
        const mh = F.m0 + F.span / 2;
        out.push({ m0: F.m0, m1: mh, at: (m, p) => { const u = (m - F.m0) / (mh - F.m0); p.x = F.cx - hwL + hwL * u; p.y = F.cy + dy - a + a * u; } });
      }
      return out;
    },
    helix(F, n, o, L) { return helixStrands(F, Math.max(o.strands || 1, need(n, F.span)), Math.min(F.hw, 3.5), Math.min(F.hh, 3), o._rng.range(0, TAU), false); },
    ring(F, n, o, L) { return helixStrands(F, Math.max(o.strands || 1, need(n, F.span)), Math.min(F.hw, 4), Math.min(F.hh, 3.2), o._rng.range(0, TAU), false); },
    gearRing(F, n, o, L) { return helixStrands(F, Math.max(o.strands || 1, need(n * 1.5, F.span)), Math.min(F.hw, 3.2), Math.min(F.hh, 3), o._rng.range(0, TAU), true); },
    coil(F, n, o, L) { return helixStrands(F, Math.max(o.strands || 1, need(n, F.span)), Math.min(F.hw, 1.7), Math.min(F.hh, 1.7), o._rng.range(0, TAU), false); },
    cloud(F, n, o, L) {   // twin clusters: two tight coils side by side
      const dx = Math.max(0, Math.min(F.hw - 1.4, 3.5));
      const per = Math.max(o.strands ? Math.ceil(o.strands / 2) : 1, need(n / 2, F.span));
      const out = [];
      for (const sx of [-1, 1]) {
        const G = Object.assign({}, F, { cx: F.cx + sx * dx });
        for (const st of helixStrands(G, per, Math.min(1.4, F.hw), Math.min(1.4, F.hh), o._rng.range(0, TAU), false)) out.push(st);
      }
      return out;
    },
    grid(F, n, o) {
      let cols = n <= 2 ? 1 : n <= 8 ? 2 : 3;
      let rows = n > 9 && F.hh >= 1.5 ? 2 : 1;
      while (cols * rows < need(n, F.span) && (cols < 3 || rows < 3)) { if (cols <= rows && cols < 3) cols++; else rows++; }
      const xs = cols === 1 ? [F.cx] : spread(cols, F.cx - Math.min(F.hw, cols === 2 ? 3 : 4), F.cx + Math.min(F.hw, cols === 2 ? 3 : 4));
      const ys = rows === 1 ? [F.cy] : spread(rows, F.cy - Math.min(F.hh, 1.6 * (rows - 1)), F.cy + Math.min(F.hh, 1.6 * (rows - 1)));
      return laneStrands(F, xs, ys);
    },
    lanes(F, n, o) {
      let k = clamp(Math.max(o.strands || 0, Math.ceil(n / 3), need(n, F.span)), 1, 4);
      const step = Math.min(k > 1 ? 2 * F.hw / (k - 1) : 0, 4);
      const xs = [];
      for (let j = 0; j < k; j++) xs.push(F.cx + (j - (k - 1) / 2) * step);
      const extra = need(n, F.span * k) > 1 ? spread(2, F.cy - Math.min(F.hh, 1.5), F.cy + Math.min(F.hh, 1.5)) : [F.cy];
      return laneStrands(F, xs, extra);
    },
    frames(F, n, o) {   // browser-frame outlines traced along s: a rectangular spiral
      const a = Math.min(F.hw, 3.2), b = Math.min(F.hh, 2.2);
      const lh = 2 * a / SX, lv = 2 * b / SY, loop = 2 * (lh + lv);
      const k = Math.max(o.strands || 1, need(n, F.span));
      const out = [];
      for (let j = 0; j < k; j++) {
        const off = loop * j / k;
        out.push({ m0: F.m0, m1: F.m1, at: (m, p) => {
          let u = (m - F.m0 + off) % loop;
          if (u < lh) { p.x = F.cx - a + 2 * a * u / lh; p.y = F.cy - b; return; }
          u -= lh;
          if (u < lv) { p.x = F.cx + a; p.y = F.cy - b + 2 * b * u / lv; return; }
          u -= lv;
          if (u < lh) { p.x = F.cx + a - 2 * a * u / lh; p.y = F.cy + b; return; }
          u -= lh;
          p.x = F.cx - a; p.y = F.cy + b - 2 * b * u / lv;
        } });
      }
      return out;
    },
    lines(F, n, o, L) {   // lines of a page, top to bottom, each written left to right, ragged ends
      const k = clamp(Math.max(o.strands || 0, Math.ceil(n / 4), need(n, 0.8 * F.span)), 1, 5);
      const ys = k === 1 ? [F.cy + Math.min(F.hh, 1)] : spread(k, F.cy + Math.min(F.hh, 2.5), F.cy - Math.min(F.hh, 2.5));
      const st = Math.min(0.08 * F.span, 12);
      const out = [];
      ys.forEach((y, j) => {
        const a0 = F.m0 + j * st;
        const a1 = Math.max(a0 + 0.5 * F.span, F.m1 - o._rng.range(0, 0.2) * F.span);
        const dx = Math.min(1.2 * F.hw, SX * (a1 - a0));
        out.push({ m0: a0, m1: a1, at: (m, p) => { const u = (m - a0) / (a1 - a0); p.x = F.cx - dx / 2 + dx * u; p.y = y; } });
      });
      return out;
    },
    lattice(F, n, o) {   // two mirrored zigzags crossing in diamonds
      const A = Math.min(F.hw, 4), P = Math.max(8, 4 * A / SX);
      const pairs = Math.max(o.strands ? Math.ceil(o.strands / 2) : 1, need(n / 2, F.span));
      const ys = pairs === 1 ? [F.cy] : spread(pairs, F.cy - Math.min(F.hh - 1, 2.5), F.cy + Math.min(F.hh - 1, 2.5));
      const tri = (u) => { const f = ((u % 1) + 1) % 1; return f < 0.5 ? 4 * f - 1 : 3 - 4 * f; };
      const out = [];
      for (const y of ys) {
        const dy = Math.min(1, F.hh);
        out.push({ m0: F.m0, m1: F.m1, at: (m, p) => { p.x = F.cx + A * tri((m - F.m0) / P); p.y = y + dy; } });
        out.push({ m0: F.m0, m1: F.m1, at: (m, p) => { p.x = F.cx - A * tri((m - F.m0) / P); p.y = y - dy; } });
      }
      return out;
    },
    sparse(F, n, o, L) {
      const k = Math.max(o.strands || 1, need(n, F.span));
      const out = [];
      for (let j = 0; j < k; j++) {
        const ax = 0.6 * F.hw, ay = 0.5 * F.hh, ph = o._rng.range(0, TAU);
        const P = Math.max(TAU * ax / SX, TAU * ay / SY, 30);
        const yc = k === 1 ? F.cy : lerp(F.cy - F.hh * 0.5, F.cy + F.hh * 0.5, j / (k - 1));
        out.push({ m0: F.m0, m1: F.m1, at: (m, p) => { const th = ph + TAU * (m - F.m0) / P; p.x = F.cx + ax * Math.sin(th); p.y = yc + ay * Math.sin(1.7 * th) / 1.7; } });
      }
      return out;
    },
    tree(F, n) {   // a binary tree growing along s: a trunk, two branches, four twigs (one strand per edge)
      const mT = F.m0 + 0.2 * F.span, mA = F.m0 + 0.55 * F.span;
      const w1 = Math.min(F.hw / 2, SX * (mA - mT)), w2 = Math.min(F.hw / 4, SX * (F.m1 - mA));
      const dy = Math.min(F.hh * 0.6, SY * F.span / 2);
      const yAt = (m) => lerp(F.cy - dy, F.cy + dy, (m - F.m0) / F.span);
      // a branch starts where its parent ends: its first star waits one step so siblings never overlap
      const edge = (ma, mb, xa, xb, branch) => ({ m0: ma, m1: mb, skipStart: branch, at: (m, p) => { p.x = lerp(xa, xb, (m - ma) / (mb - ma)); p.y = yAt(m); } });
      const out = [edge(F.m0, mT, F.cx, F.cx, false)];
      for (const s1 of [-1, 1]) {
        const xa = F.cx + s1 * w1;
        out.push(edge(mT, mA, F.cx, xa, true));
        for (const s2 of [-1, 1]) out.push(edge(mA, F.m1, xa, xa + s2 * w2, true));
      }
      if (need(n, out.reduce((a, st) => a + st.m1 - st.m0, 0)) > 1) note('stars:tree', 'tree strands are dense');
      return out;
    },
    wave(F, n, o, L) {
      const A = Math.min(F.hw, 5), lam = Math.max(TAU * A / SX, 20);
      const k = Math.max(o.strands || 1, need(n, F.span));
      const ph = o._rng.range(0, TAU);
      const out = [];
      for (let j = 0; j < k; j++) {
        const y = k === 1 ? F.cy : lerp(F.cy - Math.min(F.hh, 2), F.cy + Math.min(F.hh, 2), j / (k - 1));
        const pj = ph + Math.PI * j / k;
        out.push({ m0: F.m0, m1: F.m1, at: (m, p) => { p.x = F.cx + A * Math.sin(TAU * (m - F.m0) / lam + pj); p.y = y; } });
      }
      return out;
    },
    text(F, n, o) { return textStrands(F, n, o); },
  };

  // Seven-segment glyphs as strands along s. Rows in s: a, upper verticals (f, b), g, lower verticals (e, c),
  // d; '~' is the g row passed through without stars. Horizontal strokes slant across the glyph (slope SX).
  // facing 'back' (default): the glyph's top comes first and its right side is at -x, so it reads from the
  // finale's pull-back looking back down the road; 'forward' reads from behind the start (the title shot).
  const GLYPHS = {
    '0': [['a+', 'bR', '~', 'cR', 'd-'], ['fL', '~', 'eL']],
    '1': [['bR', '~', 'cR']],
    '2': [['a+', 'bR', 'g-', 'eL', 'd+']],
    '3': [['a+', 'bR', '~', 'cR', 'd-'], ['g+']],
    '4': [['fL', 'g+', 'cR'], ['bR']],
    '5': [['a-', 'fL', 'g+', 'cR', 'd-']],
    '6': [['a-', 'fL', '~', 'eL', 'd+'], ['g+', 'cR']],
    '7': [['a+', 'bR', '~', 'cR']],
    '8': [['a+', 'bR', 'g-', 'eL', 'd+'], ['fL'], ['cR']],
    '9': [['a+', 'bR', '~', 'cR', 'd-'], ['fL', 'g+']],
    '-': [['g+']],
  };
  const ROW = { a: 0, f: 1, b: 1, g: 2, '~': 2, e: 3, c: 3, d: 4 };

  function textStrands(F, n, o) {
    const text = String(o.text === undefined || o.text === null ? '' : o.text);
    const glyphs = Array.from(text);
    if (!glyphs.some((g) => GLYPHS[g])) return null;
    let w = Math.min(5, 2 * F.hw), vl = num(o.stroke, 15), gap = num(o.gap, 15);
    const height = () => 3 * (w / SX) + 2 * vl;
    const total = () => glyphs.length * height() + (glyphs.length - 1) * gap;
    while (total() > F.span && vl > 4) vl -= 1;
    while (total() > F.span && gap > 4) gap -= 1;
    while (total() > F.span && w > 1.5) w -= 0.25;
    const hl = w / SX, H = height();
    const back = o.facing !== 'forward';
    const rows = [[0, hl], [hl, hl + vl], [hl + vl, 2 * hl + vl], [2 * hl + vl, 2 * hl + 2 * vl], [2 * hl + 2 * vl, 3 * hl + 2 * vl]];
    const y = num(o.y0, 4);
    const out = [];
    glyphs.forEach((g, gi) => {
      const def = GLYPHS[g];
      if (!def) return;
      const g0 = F.m0 + gi * (H + gap);
      const xL = back ? F.cx + w / 2 : F.cx - w / 2, xR = back ? F.cx - w / 2 : F.cx + w / 2;
      for (const tokens of def) {
        const pieces = [];
        for (const tk of tokens) {
          const row = rows[ROW[tk[0]]];
          let x0, x1;
          if (tk === '~') { const prev = pieces[pieces.length - 1]; x0 = x1 = prev ? prev.x1 : xL; }
          else if (tk[1] === '+') { x0 = xL; x1 = xR; } else if (tk[1] === '-') { x0 = xR; x1 = xL; }
          else { x0 = x1 = tk[1] === 'L' ? xL : xR; }
          pieces.push({ m0: g0 + row[0], m1: g0 + row[1], x0, x1, y0: y, y1: y, star: tk !== '~' });
        }
        let ma = pieces[0].m0, mb = pieces[pieces.length - 1].m1;
        if (!back) {   // reversed in s: the glyph's top is the far end
          for (const pc of pieces) { const a = 2 * g0 + H - pc.m1, b = 2 * g0 + H - pc.m0; pc.m0 = a; pc.m1 = b; const t = pc.x0; pc.x0 = pc.x1; pc.x1 = t; }
          pieces.reverse();
          ma = pieces[0].m0; mb = pieces[pieces.length - 1].m1;
        }
        out.push({ m0: ma, m1: mb, pieces, w: pieces.reduce((a, pc) => a + (pc.star ? pc.m1 - pc.m0 : 0), 0) });
      }
    });
    return out;
  }

  function stars(shape, n, L, opts) {
    const cnt = Math.max(0, Math.floor(num(n, 0)));
    if (!cnt) return [];
    const o = Object.assign({}, opts || {});
    o._rng = shapeRng(L, 'stars|' + shape, true);
    const F = frameOf(L, o, { x0: defaultStarX(L), y0: shape === 'text' ? 4 : 6 });
    let fn = STAR_SHAPES[shape];
    if (!fn) { note('stars:' + shape, 'unknown star shape "' + shape + '" (line used)', true); fn = STAR_SHAPES.line; }
    const save = L._strand || 0;
    let strands = fn(F, cnt, o, L);
    if (!strands || !strands.length) strands = STAR_SHAPES.line(F, cnt, o, L);
    let out = emitStars(strands, cnt, F, L);
    if (checkStrands(out, F.v).length) {   // never ship a broken strand: fall back to straight lines
      note('stars:fallback:' + shape, 'star shape "' + shape + '" broke the strand rule; line used', true);
      L._strand = save;
      out = emitStars(STAR_SHAPES.line(F, cnt, {}, L), cnt, F, L);
    }
    return out;
  }

  function defaultStarX(L) { return L.vineX !== null && L.vineX !== undefined ? L.vineX * 0.55 : 0; }

  // ---- motes -------------------------------------------------------------------------------------------------
  // path: line (the racing line; opts.through [{ds, x, y}] or x0..x1, y0..y1), ladder (doubling rungs),
  // tree (binary), graph (a seeded path through nodes), strip (n cells along s)
  function motes(path, n, L, opts) {
    const cnt = Math.max(0, Math.floor(num(n, 0)));
    if (!cnt) return [];
    const o = opts || {};
    const F = frameOf(L, o, { width: 12, height: 6 });
    const rng = shapeRng(L, 'motes|' + path, true);
    const pts = [];
    const kind = o.kind || null;
    const cx = (x) => clamp(x, -S.xMax, S.xMax), cy = (y) => clamp(y, S.yMin, S.yMax);
    const push = (m, x, y) => pts.push(kind ? { ds: m / F.v, x: round3(cx(x)), y: round3(cy(y)), kind } : { ds: m / F.v, x: round3(cx(x)), y: round3(cy(y)) });
    if (path === 'ladder') {
      let rungs = 1, have = 1;
      while (have < cnt) { rungs++; have += 1 << (rungs - 1); }
      let left = cnt;
      for (let r = 0; r < rungs && left > 0; r++) {
        const c = Math.min(left, 1 << r);
        const m = rungs === 1 ? (F.m0 + F.m1) / 2 : lerp(F.m0, F.m1, r / (rungs - 1));
        spread(c, F.cx - F.hw * Math.min(1, c / 8), F.cx + F.hw * Math.min(1, c / 8)).forEach((x, j) => push(m + (c > 1 ? (j % 2) * 1.5 : 0), x, F.cy));
        left -= c;
      }
    } else if (path === 'tree') {
      let level = 0, left = cnt;
      const levels = Math.ceil(Math.log2(cnt + 1));
      while (left > 0) {
        const c = Math.min(left, 1 << level);
        const m = levels <= 1 ? (F.m0 + F.m1) / 2 : lerp(F.m0, F.m1, level / (levels - 1));
        const wl = F.hw * (1 - 1 / (1 << (level + 1))) * (level ? 1 : 0);
        spread(c, F.cx - wl, F.cx + wl).forEach((x) => push(m, x, F.cy + F.hh * (0.5 - level / Math.max(1, levels))));
        left -= c;
        level++;
      }
    } else if (path === 'graph') {
      const k = clamp(Math.round(num(o.nodes, 6)), 2, 12);
      const nodes = [];
      for (let j = 0; j < k; j++) nodes.push({ m: lerp(F.m0, F.m1, j / (k - 1)), x: j === 0 ? F.cx : F.cx + rng.range(-F.hw, F.hw), y: j === 0 ? F.cy : F.cy + rng.range(-F.hh, F.hh) });
      for (let j = 0; j < cnt; j++) {
        const m = lerp(F.m0, F.m1, (j + 0.5) / cnt);
        const p = polyAt(nodes, m);
        push(m, p.x, p.y);
      }
    } else if (path === 'strip') {
      for (let j = 0; j < cnt; j++) push(lerp(F.m0, F.m1, (j + 0.5) / cnt), num(o.x0, F.cx), num(o.y0, F.cy));
    } else {
      if (path !== 'line') note('motes:' + path, 'unknown mote path "' + path + '" (line used)', true);
      let nodes;
      if (Array.isArray(o.through) && o.through.length) {
        nodes = o.through.map((p) => ({ m: num(p.m, num(p.ds, 0) * F.v), x: p.x, y: p.y })).sort((a, b) => a.m - b.m);
      } else {
        nodes = [{ m: F.m0, x: num(o.x0, F.cx), y: num(o.y0, F.cy) }, { m: F.m1, x: num(o.x1, num(o.x0, F.cx)), y: num(o.y1, num(o.y0, F.cy)) }];
      }
      const avoid = (o.avoid || []).map((p) => num(p.m, num(p.ds, 0) * F.v));
      for (let j = 0; j < cnt; j++) {
        let m = lerp(F.m0, F.m1, (j + 0.5) / cnt);
        for (const a of avoid) if (Math.abs(m - a) < 2.5) m = a + (m < a ? -2.5 : 2.5);
        const p = polyAt(nodes, m);
        push(m, p.x, p.y);
      }
    }
    pts.sort((a, b) => a.ds - b.ds);
    return pts;
  }

  function polyAt(nodes, m) {
    if (m <= nodes[0].m) return nodes[0];
    for (let j = 1; j < nodes.length; j++) {
      if (m <= nodes[j].m) {
        const a = nodes[j - 1], b = nodes[j];
        const u = b.m > a.m ? (m - a.m) / (b.m - a.m) : 1;
        return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) };
      }
    }
    return nodes[nodes.length - 1];
  }

  // ---- bugs --------------------------------------------------------------------------------------------------
  // formation: drift, swarm, helix, grid, chase, split, boss, lanes, gearRing, coil, frames, lattice, lambda,
  // ring, lines. Each bug: {ds, x, y, kind, hp, motion: {bobAmp, bobHz, driftToPlayer, vs}, formation, ...}.
  // Era rules (GAME_DESIGN 4.5): drift 2 m/s (x0.6 in era I); from era III one in four is a chaser (vs -10,
  // flying at you at 10 m/s relative); in era IV one in five of the rest is armoured (3 HP).
  function eraIndex(id) { return D ? Math.max(0, D.eras.findIndex((e) => e.id === id)) : 0; }

  function bugs(formation, n, L, opts) {
    const cnt = Math.max(0, Math.floor(num(n, 0)));
    if (!cnt) return [];
    const o = opts || {};
    const F = frameOf(L, o, { ds0: 0.15 * L.slot.seconds, ds1: 0.9 * L.slot.seconds, width: 13, height: 7, xMax: 6.8, yMin: 2, yMax: 10 });
    const rng = shapeRng(L, 'bugs|' + formation, true);
    const era = eraIndex(L.slot.era);
    const P = [];
    const at = (m, x, y) => P.push({ m, x, y });
    const mAt = (j, c) => lerp(F.m0, F.m1, c <= 1 ? 0.5 : j / (c - 1));
    const f = formation;
    if (f === 'swarm' || f === 'boss') {
      const mc = num(o.ds, NaN) * F.v || lerp(F.m0, F.m1, 0.5);
      for (let j = 0; j < cnt; j++) at(mc + rng.range(-8, 8), F.cx + rng.range(-3, 3), F.cy + rng.range(-2, 2));
    } else if (f === 'helix' || f === 'coil' || f === 'gearRing' || f === 'ring') {
      const r = f === 'coil' ? 2 : f === 'helix' ? 3.5 : Math.min(F.hw, 5), ry = f === 'coil' ? 2 : Math.min(F.hh, 3.2);
      const turns = f === 'gearRing' || f === 'ring' ? 1 : 1.5;
      const ph = rng.range(0, TAU);
      for (let j = 0; j < cnt; j++) { const th = ph + TAU * turns * j / cnt; at(mAt(j, cnt), F.cx + r * Math.cos(th), F.cy + ry * Math.sin(th)); }
    } else if (f === 'grid' || f === 'frames' || f === 'lattice') {
      const xs = f === 'frames' ? [-4, 4] : [-5, 0, 5], ys = f === 'frames' ? [3.5, 8.5] : [3.5, 6, 8.5];
      const cells = [];
      for (const y of ys) for (const x of xs) cells.push({ x, y });
      rng.shuffle(cells);
      for (let j = 0; j < cnt; j++) { const c = cells[j % cells.length]; at(mAt(j, cnt), c.x + (f === 'lattice' ? (j % 2 ? 1 : -1) : 0), c.y); }
    } else if (f === 'lanes' || f === 'lines') {
      const lanes = f === 'lanes' ? [-6, -2, 2, 6] : [8.5, 7, 5.5, 4];
      for (let j = 0; j < cnt; j++) {
        const k = j % lanes.length;
        if (f === 'lanes') at(mAt(j, cnt), lanes[k], F.cy + rng.range(-2, 2)); else at(mAt(j, cnt), rng.range(-5, 5), lanes[k]);
      }
    } else if (f === 'lambda') {
      for (let j = 0; j < cnt; j++) { const u = cnt <= 1 ? 0.5 : j / (cnt - 1); at(mAt(j, cnt), j % 3 === 2 ? F.cx - 3 + 3 * u : F.cx + 4 - 8 * u, F.cy + 2 - 4 * u); }
    } else {   // drift, chase, split and anything else: scattered over the window
      if (['drift', 'chase', 'split'].indexOf(f) < 0) note('bugs:' + f, 'unknown bug formation "' + f + '" (drift used)', true);
      for (let j = 0; j < cnt; j++) at(lerp(F.m0, F.m1, (j + rng.range(0.2, 0.8)) / cnt), rng.range(F.xLo, F.xHi), rng.range(F.yLo, F.yHi));
    }
    // keep clear of the slot's rings (the ring hole and 2 m around it, within 12 m in s)
    const avoid = (o.avoid || []).map((g) => ({ m: num(g.m, num(g.ds, 0) * F.v), x: g.x, y: g.y, r: num(g.r, L.ringRadius) + 2 }));
    for (const p of P) {
      for (const g of avoid) {
        if (Math.abs(p.m - g.m) > 12) continue;
        const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy);
        if (d < g.r) {
          const ux = d > 1e-6 ? dx / d : (g.x > 0 ? -1 : 1), uy = d > 1e-6 ? dy / d : 0;
          p.x = g.x + ux * g.r; p.y = g.y + uy * g.r;
          if (p.x < -6.8 || p.x > 6.8 || p.y < 2 || p.y > 10) { p.x = clamp(p.x, -6.8, 6.8); p.y = clamp(p.y, 2, 10); p.m = g.m + (p.m < g.m ? -13 : 13); }
        }
      }
    }
    const offC = rng.int(0, 3), offA = rng.int(0, 4);
    const drift = 2 * (era === 0 ? 0.6 : 1);
    const out = P.map((p, j) => {
      let kind = o.kind || 'normal';
      if (!o.kind) {
        if (f === 'chase' || (era >= 2 && (j + offC) % 4 === 0)) kind = 'chaser';
        else if (era >= 3 && (j + offA) % 5 === 0) kind = 'armoured';
      }
      const b = {
        ds: clamp(p.m, 0, F.sec * F.v) / F.v, x: round3(clamp(p.x, C.xMin + 0.5, C.xMax - 0.5)), y: round3(clamp(p.y, C.yMin + 0.5, C.yMax - 0.5)),
        kind, hp: kind === 'armoured' ? 3 : 1, formation: f,
        motion: { bobAmp: 0.6, bobHz: 1.3, driftToPlayer: drift, vs: kind === 'chaser' ? -10 : 0 },
      };
      if (f === 'split') b.split = true;
      if (f === 'lambda') b.assemble = true;
      return b;
    });
    if (f === 'boss' && out.length) { out[0].kind = 'boss'; out[0].hp = num(o.bossHp, 24); out[0].motion.driftToPlayer = 0; out[0].motion.vs = 0; }
    out.sort((a, b) => a.ds - b.ds);
    return out;
  }

  // ---- rings -------------------------------------------------------------------------------------------------
  // pattern: single, arc, stagger, drift, conveyor, keyhole, dashed, gear, lanes. Rings sit on stations (forks
  // on their vine column), spread over the middle 60% at most 30 m apart; the first is reachable from every
  // committing ring of the previous repo and each next one from the one before it (GAME_DESIGN 4.3).
  function reachable(p, q, v) {
    const dt = (q.m - p.m) / v;
    if (!(dt > 0)) return false;
    return Math.abs(q.x - p.x) / cfg.steer.vxMax + Math.abs(q.y - p.y) / cfg.steer.vyMax <= REACH * dt + EPS;
  }
  function cost(p, q, v) {
    const dt = Math.max(1e-3, (q.m - p.m) / v);
    return (Math.abs(q.x - p.x) / cfg.steer.vxMax + Math.abs(q.y - p.y) / cfg.steer.vyMax) / (REACH * dt);
  }

  const RING_PATTERNS = ['single', 'arc', 'stagger', 'drift', 'conveyor', 'keyhole', 'dashed', 'gear', 'lanes'];
  function ringSlots(n, F, rng, o) {
    if (Array.isArray(o.ds)) return o.ds.slice(0, n).map((d) => d * F.v);
    if (n === 1) return [F.m0 + F.span * num(o.at, rng.range(0.35, 0.65))];
    const gap = Math.min(RING_GAP, F.span / (n - 1));
    const total = gap * (n - 1);
    const start = F.m0 + (F.span - total) * num(o.at, rng.range(0.25, 0.75));
    const out = [];
    for (let k = 0; k < n; k++) out.push(start + k * gap);
    return out;
  }

  function rings(pattern, n, L, opts) {
    const cnt = Math.max(0, Math.floor(num(n, L.ringCount)));
    if (!cnt) return [];
    const o = opts || {};
    if (RING_PATTERNS.indexOf(pattern) < 0) note('rings:' + pattern, 'unknown ring pattern "' + pattern + '" (single used)', true);
    const F = frameOf(L, o, {});
    const rng = shapeRng(L, 'rings', false);
    const r = L.repo || {};
    const fixed = !o.ignoreFixed && r.rings && Array.isArray(r.rings.fixed) ? r.rings.fixed : null;
    const fork = L.vineX !== null && L.vineX !== undefined;
    const ms = ringSlots(cnt, F, rng, o);
    const rngDeco = shapeRng(L, 'rings|' + pattern, false);   // decoration draws never move the stations
    const prev = (o.prev || L.prevRings || []).map((p) => ({ m: p.s - L.slot.s0, x: p.x, y: p.y }));
    let cands;
    if (pattern === 'lanes') {
      const k = clamp(Math.round(num(o.lanes, 8)), 2, 8);
      cands = [];
      for (let j = 0; j < k; j++) cands.push({ x: round3(-7 + 14 * (j + 0.5) / k), y: 6 });
    } else if (fork) cands = STATION_Y.map((y) => ({ x: L.vineX, y }));
    else { cands = []; for (const y of STATION_Y) for (const x of STATION_X) cands.push({ x, y }); }
    const out = [];
    for (let k = 0; k < cnt; k++) {
      const m = ms[k];
      let pick = null;
      if (fixed && fixed[k]) pick = { x: fixed[k].x, y: fixed[k].y };
      else {
        let order;
        if (pattern === 'arc' && !fork) {
          const u = cnt <= 1 ? 0.5 : k / (cnt - 1);
          order = [{ x: round3(-5 + 10 * u), y: round3(6 + 3 * Math.sin(Math.PI * u)) }].concat(rng.shuffle(cands.slice()));
        } else if (pattern === 'stagger' && !fork) {
          const side = (k + (o.side === 'R' ? 1 : 0)) % 2 ? 5 : -5;
          order = rng.shuffle(cands.filter((c) => c.x === side)).concat(rng.shuffle(cands.filter((c) => c.x !== side)));
        } else order = rng.shuffle(cands.slice());
        const from = k === 0 ? prev : [out[k - 1]].map((g) => ({ m: g.m, x: g.x, y: g.y }));
        const q = (c) => ({ m, x: c.x, y: c.y });
        pick = order.find((c) => from.every((p) => reachable(p, q(c), F.v))) || null;
        if (!pick) {   // nothing passes: the station with the smallest worst cost
          let best = Infinity;
          for (const c of order) { const w = Math.max.apply(null, from.map((p) => cost(p, q(c), F.v)).concat([0])); if (w < best) { best = w; pick = c; } }
        }
      }
      const g = { m, ds: m / F.v, x: pick.x, y: pick.y };
      if (pattern === 'drift') g.drift = { amp: num(o.amp, 1.5), hz: num(o.hz, 0.4) };
      if (pattern === 'conveyor') {
        const hz = num(o.hz, 0.25), a = num(o.amp, 5.5), ph = rngDeco.range(0, 1);
        g.conveyor = { amp: a, hz };
        g.path = (tau, outp) => { const u = ((tau * hz + ph) % 1 + 1) % 1; outp.x = clamp(-a + 2 * a * u, C.xMin, C.xMax); outp.y = g.y; return outp; };
      }
      if (pattern === 'keyhole') g.shape = 'keyhole';
      if (pattern === 'dashed') g.dashed = true;
      if (pattern === 'gear') g.gear = { teeth: num(o.teeth, 12), hz: num(o.hz, 0.35) };
      if (pattern === 'lanes') g.lane = cands.findIndex((c) => c.x === pick.x);
      out.push(g);
    }
    return out.map((g) => { const c = Object.assign({}, g); delete c.m; return c; });
  }

  // ---- basic: the whole placement of the basic twist (GAME_DESIGN 4.3 to 4.5 and 10) -----------------------------
  function basic(L) {
    const r = L.repo;
    const out = emptyPlacement();
    if (!r) return out;
    const fam = L.family || (D && D.families[r.family]) || { starShape: 'line', formation: 'drift' };
    out.rings = rings('single', r.rings.count, L, {});
    out.stars = stars(fam.starShape, r.stars, L, {});
    const v = L.slot.v;
    const prev = (L.prevRings || []).filter((p) => p.s <= L.slot.s0 + 0.2 * L.slot.seconds * v);
    const last = prev.length ? prev[prev.length - 1] : { s: L.slot.s0, x: cfg.start.x, y: cfg.start.y };
    const through = [{ m: Math.min(0, last.s - L.slot.s0), x: last.x, y: last.y }]
      .concat(out.rings.map((g) => ({ m: g.ds * v, x: g.x, y: g.y })));
    const tail = out.rings.length ? out.rings[out.rings.length - 1] : { x: last.x, y: last.y };
    through.push({ m: L.slot.seconds * v, x: tail.x, y: tail.y });
    out.motes = motes('line', r.motes, L, { through, avoid: out.rings });
    // a fork's vine side is the riskier lane (GAME_DESIGN 1, graft 15): its bugs lean toward that side
    const fork = L.vineX !== null && L.vineX !== undefined;
    out.bugs = bugs(fam.formation, r.bugs, L, fork ? { avoid: out.rings, x0: L.vineX * 0.45, width: 10 } : { avoid: out.rings });
    return out;
  }

  // ---- checks ------------------------------------------------------------------------------------------------
  // Every star on a ridable strand: between neighbours of a strand (by s) |dx| <= 0.25 ds and |dy| <= 0.2 ds.
  function checkStrands(list, v) {
    const issues = [];
    if (!Array.isArray(list) || !list.length) return issues;
    const vv = num(v, cfg.speed.base);
    const groups = new Map();
    for (const st of list) {
      const s = Number.isFinite(st.s) ? st.s : num(st.ds, NaN) * vv;
      if (!Number.isFinite(s) || !Number.isFinite(st.x) || !Number.isFinite(st.y)) { issues.push({ code: 'place:strand', msg: 'a star has no finite s, x and y' }); continue; }
      const key = st.strand === undefined || st.strand === null ? '_' : String(st.strand);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ s, x: st.x, y: st.y });
    }
    for (const [key, g] of groups) {
      g.sort((a, b) => a.s - b.s);
      for (let k = 1; k < g.length; k++) {
        const a = g[k - 1], b = g[k], ds = b.s - a.s;
        if (Math.abs(b.x - a.x) > S.dxPerDs * ds + EPS || Math.abs(b.y - a.y) > S.dyPerDs * ds + EPS) {
          issues.push({ code: 'place:strand', msg: 'strand ' + key + ': stars at s ' + a.s.toFixed(1) + ' and ' + b.s.toFixed(1) +
            ' step ' + Math.abs(b.x - a.x).toFixed(2) + ' m in x and ' + Math.abs(b.y - a.y).toFixed(2) + ' m in y over ' + ds.toFixed(2) + ' m of s' });
          break;
        }
      }
    }
    return issues;
  }

  function wallCells(w) {
    const c = w.cells || {};
    const cols = Math.max(1, c.cols | 0), rows = Math.max(1, c.rows | 0);
    const x0 = num(c.x0, C.xMin), x1 = num(c.x1, C.xMax), y0 = num(c.y0, C.yMin), y1 = num(c.y1, C.yMax);
    const membrane = (w.membrane | 0) | (c.membrane | 0);
    const out = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const bit = row * cols + col;
        const pass = ((((c.open | 0) | (c.soft | 0)) >>> bit) & 1) && !((membrane >>> bit) & 1);
        if (pass) out.push({ x: x0 + (col + 0.5) * (x1 - x0) / cols, y: y0 + (row + 0.5) * (y1 - y0) / rows });
      }
    }
    // the air around a wall that does not span the corridor also passes
    if (x0 > C.xMin + 1) out.push({ x: (C.xMin + x0) / 2, y: (C.yMin + C.yMax) / 2 });
    if (x1 < C.xMax - 1) out.push({ x: (x1 + C.xMax) / 2, y: (C.yMin + C.yMax) / 2 });
    if (y0 > C.yMin + 1) out.push({ x: 0, y: (C.yMin + y0) / 2 });
    if (y1 < C.yMax - 1) out.push({ x: 0, y: (y1 + C.yMax) / 2 });
    return out;
  }

  // is every point of the corridor cross-section at s inside a static hazard (grown by the hitbox)?
  function blockedAt(list, s) {
    const r = cfg.hit.r;
    const near = list.filter((h) => typeof h.moving !== 'function' && Number.isFinite(h.s) &&
      Math.abs(h.s - s) <= (h.shape === 'sphere' ? num(h.r, 1) : num(h.hs, 1)) + r);
    if (!near.length) return false;
    for (let x = C.xMin + r; x <= C.xMax - r + 1e-9; x += 0.5) {
      for (let y = C.yMin + r; y <= C.yMax - r + 1e-9; y += 0.5) {
        const hit = near.some((h) => {
          const hx = num(h.x, 0), hy = num(h.y, 6);
          if (h.shape === 'sphere' || !h.shape) { const R = num(h.r, 1) + r; return (x - hx) * (x - hx) + (y - hy) * (y - hy) + (s - h.s) * (s - h.s) <= R * R; }
          return Math.abs(x - hx) <= num(h.hx, 1) + r && Math.abs(y - hy) <= num(h.hy, 1) + r;
        });
        if (!hit) return false;
      }
    }
    return true;
  }

  // GAME_DESIGN 4.3 and 22: from every committing ring of the previous repo, at least one ring of this repo is
  // reachable; every committing ring is reachable from a ring before it (the previous repo's or its own); each
  // slot's walls leave a passable route from one to the next.
  function checkReachability() {
    const issues = [];
    const P = api.placements;
    if (!Array.isArray(P) || P.length !== api.slots.length) return [{ code: 'reach:placements', msg: 'placements are not built' }];
    for (const n of api.notes) if (n.issue) issues.push({ code: 'layout:shape', msg: n.msg });
    let prev = [{ s: 0, x: cfg.start.x, y: cfg.start.y, start: true }];
    api.slots.forEach((sl, i) => {
      const repo = sl.repo.name;
      const v = sl.v;
      const own = (P[i].rings || []).filter((g) => g.commits !== false).map((g) => ({ m: g.s, x: g.x, y: g.y })).sort((a, b) => a.m - b.m);
      if (own.length) {
        const from = prev.map((p) => ({ m: p.s, x: p.x, y: p.y }));
        for (const p of from) {
          if (!own.some((q) => reachable(p, q, v))) {
            issues.push({ code: 'reach:ring', repo, msg: 'no ring is reachable from ' + (prev[0].start ? 'the start' : 'the ring at s ' + p.m.toFixed(1) + ' (x ' + p.x + ', y ' + p.y + ')') });
            break;
          }
        }
        own.forEach((q, k) => {
          const before = from.concat(own.slice(0, k));
          if (!before.some((p) => reachable(p, q, v))) issues.push({ code: 'reach:orphan', repo, msg: 'the ring at s ' + q.m.toFixed(1) + ' (x ' + q.x + ', y ' + q.y + ') is reachable from no ring before it' });
        });
        prev = own.map((q) => ({ s: q.m, x: q.x, y: q.y }));
      }
      // static hazards never close the whole corridor at any s (the hitbox must fit past them)
      for (const h of P[i].hazards || []) {
        if (typeof h.moving === 'function' || !Number.isFinite(h.s)) continue;
        if (blockedAt(P[i].hazards, h.s)) { issues.push({ code: 'reach:hazard', repo, msg: 'static hazards close the whole corridor at s ' + h.s.toFixed(1) }); break; }
      }
      const walls = (P[i].walls || []).slice().sort((a, b) => a.s - b.s);
      let open = null;
      walls.forEach((w, k) => {
        const cells = wallCells(w).map((c) => ({ m: w.s, x: c.x, y: c.y }));
        if (!cells.length) { issues.push({ code: 'reach:wall', repo, msg: 'the wall at s ' + w.s.toFixed(1) + ' has no opening' }); open = null; return; }
        if (open && open.length) {
          const next = cells.filter((c) => open.some((p) => reachable(p, c, v)));
          if (!next.length) { issues.push({ code: 'reach:wall', repo, msg: 'no opening of the wall at s ' + w.s.toFixed(1) + ' is reachable from an opening of the wall before it' }); open = cells; return; }
          open = next;
        } else open = cells;
      });
    });
    return issues;
  }

  // ---- place: every slot's static placements, in order (L.prevRings needs the slot before) --------------------------
  function absolute(out, slot, repo) {
    const res = emptyPlacement();
    const src = out || {};
    for (const key of KEYS) {
      const list = Array.isArray(src[key]) ? src[key] : [];
      res[key] = list.map((o, k) => {
        const c = Object.assign({}, o);
        if (key === 'zones' || key === 'wells') {
          if (c.s0 === undefined) c.s0 = slot.s0 + num(c.ds0, 0) * slot.v;
          if (c.s1 === undefined) c.s1 = slot.s0 + num(c.ds1, 0) * slot.v;
        } else if (c.s === undefined) c.s = slot.s0 + num(c.ds, 0) * slot.v;
        if (key === 'stars' && repo && c.id === undefined) c.id = repo.starBase + k;
        return c;
      });
    }
    return res;
  }

  function layoutOf(def, L) {
    if (def && typeof def.layout === 'function') return def.layout(L);
    return basic(L);
  }

  function place() {
    api.placements = [];
    for (let i = 0; i < api.slots.length; i++) {
      const sl = api.slots[i];
      const def = defOf(sl.repo);
      let out;
      try {
        out = layoutOf(def, context(i));
      } catch (e) {   // a broken segment layout must not take the road down: basic stands in, selfTest reports it
        console.error('PF.layout: layout() of ' + sl.repo.name + ' threw', e);
        out = basic(context(i));
      }
      api.placements.push(absolute(out, sl, sl.repo));
    }
    const tipDef = defOf(null);
    let tipOut = null;
    try { tipOut = tipDef && typeof tipDef.layout === 'function' ? tipDef.layout(context('tip')) : null; } catch (e) { console.error('PF.layout: layout() of __tip threw', e); }
    api.tip.placement = absolute(tipOut, api.tip.slot, null);
    ringList = [];
    api.placements.forEach((pl, i) => pl.rings.forEach((ring) => ringList.push({ s: ring.s, slot: i, ring })));
    ringList.sort((p, q) => p.s - q.s);
  }

  // ---- lookups --------------------------------------------------------------------------------------------
  function slotAt(s) {
    const a = api.slots;
    if (!a.length || !(s >= a[0].s0)) return 0;
    let lo = 0, hi = a.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (a[mid].s0 <= s) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function slotOf(name) { return byName.get(name) || null; }
  function eraAt(s) {
    for (let k = api.eras.length - 1; k >= 0; k--) if (s >= api.eras[k].s0) return api.eras[k].id;
    return api.eras.length ? api.eras[0].id : null;
  }
  function progressInEra(s) {
    const id = eraAt(s);
    const e = api.eras.find((x) => x.id === id);
    return e && e.s1 > e.s0 ? clamp((s - e.s0) / (e.s1 - e.s0), 0, 1) : 0;
  }
  function dateAt(s) {
    if (!api.slots.length) return '';
    const i = slotAt(s);
    const a = api.slots[i], next = api.slots[i + 1];
    if (s <= a.s0) return a.repo.timeline.date;
    const d0 = PF.util.dayNumber(a.repo.timeline.date);
    const sEnd = next ? next.s0 : api.tip.s0;
    const d1 = PF.util.dayNumber(next ? next.repo.timeline.date : D.listingDate);
    if (s >= sEnd) return PF.util.isoFromDay(d1);
    return PF.util.isoFromDay(Math.floor(d0 + (d1 - d0) * (s - a.s0) / (sEnd - a.s0)));
  }
  function vNominalAt(s) {
    const a = api.slots;
    if (!a.length) return cfg.speed.base;
    if (s >= api.tip.s0) return D.run.tipV;
    const i = slotAt(s);
    return s >= a[i].s1 && i + 1 < a.length ? a[i + 1].v : a[i].v;   // gates and quiet stretches use the next slot's speed
  }
  function nextRingAfter(s) {
    let lo = 0, hi = ringList.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ringList[mid].s <= s) lo = mid + 1; else hi = mid; }
    return lo < ringList.length ? { slot: ringList[lo].slot, ring: ringList[lo].ring } : null;
  }

  const api = PF.layout = {
    slots: [], eras: [], years: [], tip: { s0: 0, s1: 0, wordGates: [], words: [], gates: [], slot: null, placement: emptyPlacement() }, length: 0, placements: [],
    notes: [],   // shapes that fell back (unknown ids, broken strands); selfTest-visible, never thrown
    build, pathOps, place, context, basic,
    slotAt, slotOf, eraAt, progressInEra, dateAt, vNominalAt, nextRingAfter, tAt, sAtT,
    gates: [],   // year, era and word gates in s order: {kind, s, s0, s1, year | era | word, slot}
    checkReachability,
    stations: { x: STATION_X.slice(), y: STATION_Y.slice(), vine: VINE_X },
    shapes: {
      stars, motes, bugs, rings,
      basic: (L) => basic(L),
      checkStrands,
      checkReachability,
      reachable: (p, q, v) => reachable({ m: num(p.s, 0), x: p.x, y: p.y }, { m: num(q.s, 0), x: q.x, y: q.y }, num(v, cfg.speed.base)),
    },
  };

  PF.register('module', 'layout', { order: 2, init() {}, runStart() {}, reset() {}, dispose() {} });
}());
