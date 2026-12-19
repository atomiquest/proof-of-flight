/* Proof of Flight · js/autopilot.js · owner PILOT · PF.autopilot: deterministic pilot that writes PF.input.intent (ARCHITECTURE 17) · public API: PF.autopilot */
(function () {
  'use strict';

  // A steering source like the keyboard: while on, it writes PF.input.intent in 'absolute' mode in its own
  // step (order 9, before input and player), so headless runs steer too. Each step it plans one waypoint:
  //   1. the centre of the next committing ring (the live one within 30 m, else the layout's), skipping a
  //      language ring for a plain ring of the same repo when the current gun is better, and extra rings of a
  //      committed repo unless they are an easy reach;
  //   2. before that ring, the passable cell of the next wall (or the air beside it) nearest the line to it;
  //   3. a lean toward an unguarded star within 6 m of that line when the waypoint stays reachable from it;
  //   4. a dodge of bugs and hazards within 25 m: from the glider's predicted pass (and the bugs' drift), T
  //      moves just clear on the side the glider is on; the nearest threat decides; the ring wins in its last
  //      0.35 s and a wall cell in its last 0.4 s;
  //   5. the well's sag cancelled (a / omega^2), so it threads solar's apex ring;
  //   6. the ring pull inverted, so the target the player ends up following is the planned one.
  // It never boosts unless enable(true, {boost: true}). On the 0-pip dialog it chooses Admit. It reads only
  // simulation state and static layout data, so the same seed and inputs give the same run.

  const cfg = PF.cfg;
  const ST = cfg.steer;
  const CORR = cfg.corridor;
  const clamp = PF.util.clamp;
  const RING_SCAN = 12;              // rings looked at per step (hoops and skipped language rings included)
  const STAR_AHEAD = 1.0;            // s of travel within which a star may be leaned toward
  const STAR_SIDE = 6;               // m from the line toward the waypoint
  const DODGE_AHEAD = 25;            // m
  const HAZARD_REACH = 120;          // m: the longest hazard half-span looked for around s
  const DODGE_MARGIN = 1.3;          // m beyond the touching distance for bugs (they bob 0.6 m and drift)
  const HAZARD_MARGIN = 0.4;         // m for hazards (exact shapes; tower_sim's lanes are 3.6 m wide)
  const REACH = 0.7;                 // share of the GAME_DESIGN 4.3 reachability budget we allow ourselves

  const plan = { kind: 'free', s: 0, x: cfg.start.x, y: cfg.start.y, slot: -1, ringS: 0 };
  const wellOut = { ax: 0, ay: 0 };
  const hz = { s: 0, x: 0, y: 0 };
  const way = { s: 0, x: 0, y: 0, r: 0 };
  let starIdx = [];                  // per slot: star indices sorted by s (built lazily)

  const api = PF.autopilot = {
    on: false,
    opts: { boost: false },
    plan,
    enable(on, opts) {
      api.on = !!on;
      api.opts = Object.assign({ boost: false }, opts || {});
      return api.on;
    },
  };

  const reachable = (dx, dy, ds, v, k) => Math.abs(dx) / ST.vxMax + Math.abs(dy) / ST.vyMax <= k * ds / Math.max(1, v);

  function slotsOk() { return !!(PF.layout && PF.layout.slots && PF.layout.slots.length && PF.layout.placements); }

  function isHoop(g) { return g.commits === false || g.kind === 'checkpoint' || g.kind === 'bonus'; }

  // The language ring of an original gives its gun; skip it when the current gun is better and a plain ring
  // of the same repo follows.
  function skipLanguage(g, slot) {
    const sl = PF.layout.slots[slot];
    const pl = PF.layout.placements[slot];
    if (!sl || !pl) return false;
    const r = sl.repo;
    const k = pl.rings.indexOf(g);
    const kind = g.kind || (r.forkKind === 'mirror' ? 'glass' : r.forkKind === 'patched' ? 'copper' : k === 0 ? 'language' : 'plain');
    if (kind !== 'language') return false;
    const gun = g.gun || r.gun;
    const cur = PF.run.state.gun;
    if (!gun || !cur || cur.family === gun.family || !(cur.level > gun.level)) return false;
    for (let j = k + 1; j < pl.rings.length; j++) if (!isHoop(pl.rings[j]) && pl.rings[j].s > g.s) return true;
    return false;
  }

  // The next committing ring ahead: {s, x, y, r} in `way`, or false.
  function nextRing(s) {
    const L = PF.layout;
    let cursor = s;
    for (let n = 0; n < RING_SCAN; n++) {
      const hit = L.nextRingAfter(cursor);
      if (!hit) return false;
      const g = hit.ring;
      cursor = g.s + 1e-6;
      if (isHoop(g) || skipLanguage(g, hit.slot)) continue;
      const sl = L.slots[hit.slot];
      // an extra ring of a repo already committed (+25) is taken only when it is an easy reach from here
      if (sl && PF.run.state.committed.has(sl.repo.name) &&
        !reachable(g.x - PF.player.x, g.y - PF.player.y, g.s - s, Math.max(20, PF.player.speed || 40), REACH * 0.6)) continue;
      way.s = g.s; way.x = g.x; way.y = g.y;
      way.r = g.r || (sl ? sl.repo.rings.radius : 1.6);
      plan.slot = hit.slot;
      const live = PF.rings.nextAhead(s);            // within 30 m: the live ring (drift, conveyors)
      if (live && Math.abs(live.s - g.s) < 1.5) { way.x = live.x; way.y = live.y; way.r = live.r || way.r; }
      return true;
    }
    return false;
  }

  // ---- walls: thread the passable cell (or the open air beside the wall) nearest the line toward the waypoint ---
  // Cells as PF.collide reads them: bit = row * cols + col (row 0 at y0, col 0 at x0); a membrane bit blocks;
  // open passes; soft passes too (taken only when clearly better). Outside x0..x1, y0..y1 is open air.
  const AIR_GAP = 1.6;
  function consider(qx, qy, px, py, penalty, x0, x1, y0, y1) {
    const d = Math.hypot(qx - px, qy - py) + penalty;
    if (d >= pick.d) return;
    pick.d = d; pick.x = qx; pick.y = qy;
    cellRect.x0 = x0; cellRect.x1 = x1; cellRect.y0 = y0; cellRect.y1 = y1;
  }
  function wallTarget(w, px, py, out) {
    const c = w.cells;
    if (!c || !(c.cols > 0) || !(c.rows > 0)) return false;
    const mem = (Number(w.membrane) || 0) | (Number(c.membrane) || 0), open = Number(c.open) || 0, soft = Number(c.soft) || 0;
    const cw = (c.x1 - c.x0) / c.cols, ch = (c.y1 - c.y0) / c.rows;
    const mx = Math.max(0, cw / 2 - 0.6), my = Math.max(0, ch / 2 - 0.6);
    pick.d = Infinity;
    for (let r = 0; r < c.rows; r++) {
      for (let col = 0; col < c.cols; col++) {
        const k = r * c.cols + col;
        if ((mem >>> k) & 1) continue;
        const isOpen = (open >>> k) & 1;
        if (!isOpen && !((soft >>> k) & 1)) continue;
        const cx = c.x0 + (col + 0.5) * cw, cy = c.y0 + (r + 0.5) * ch;
        const x0 = cx - mx, x1 = cx + mx, y0 = cy - my, y1 = cy + my;
        consider(clamp(px, x0, x1), clamp(py, y0, y1), px, py, isOpen ? 0 : 3, x0, x1, y0, y1);
      }
    }
    // open air on any side the wall leaves free
    if (c.x0 - CORR.xMin >= AIR_GAP) consider(clamp(px, CORR.xMin + 0.4, c.x0 - 1.0), clamp(py, CORR.yMin, CORR.yMax), px, py, 0, CORR.xMin + 0.4, c.x0 - 1.0, CORR.yMin, CORR.yMax);
    if (CORR.xMax - c.x1 >= AIR_GAP) consider(clamp(px, c.x1 + 1.0, CORR.xMax - 0.4), clamp(py, CORR.yMin, CORR.yMax), px, py, 0, c.x1 + 1.0, CORR.xMax - 0.4, CORR.yMin, CORR.yMax);
    if (c.y0 - CORR.yMin >= AIR_GAP) consider(clamp(px, CORR.xMin, CORR.xMax), clamp(py, CORR.yMin + 0.3, c.y0 - 1.0), px, py, 0, CORR.xMin, CORR.xMax, CORR.yMin + 0.3, c.y0 - 1.0);
    if (CORR.yMax - c.y1 >= AIR_GAP) consider(clamp(px, CORR.xMin, CORR.xMax), clamp(py, c.y1 + 1.0, CORR.yMax - 0.3), px, py, 0, CORR.xMin, CORR.xMax, c.y1 + 1.0, CORR.yMax - 0.3);
    if (pick.d === Infinity) return false;
    out.x = pick.x; out.y = pick.y;
    return true;
  }
  const pick = { d: Infinity, x: 0, y: 0 };

  // Calls fn(obj, slot) for static walls or hazards of the slots around s (layout data), then live ones.
  function forStatic(key, s, s1, fn) {
    const L = PF.layout;
    const i0 = Math.max(0, L.slotAt(s) - 1), i1 = Math.min(L.slots.length - 1, L.slotAt(s1) + 1);
    for (let i = i0; i <= i1; i++) {
      const list = L.placements[i] && L.placements[i][key];
      if (!list) continue;
      for (let k = 0; k < list.length; k++) if (list[k].s > s && list[k].s <= s1) fn(list[k], i);
    }
  }

  let wallBest = null;
  function pickWall(c) { if (c && c.cells && (!wallBest || c.s < wallBest.s)) wallBest = c; }

  // ---- hazards: where a hazard will be when we cross its s ------------------------------------------------------
  function hazardAt(h, slot, sCross, out) {
    out.s = h.s; out.x = Number(h.x) || 0; out.y = Number(h.y) || 0;
    if (typeof h.moving === 'function') {
      const sl = PF.layout.slots[slot];
      if (sl && sl.v > 0) {
        const tau = (sCross - sl.s0) / sl.v;
        h.moving(tau, out);
      }
    }
    return out;
  }

  // ---- the step ---------------------------------------------------------------------------------------------------
  const tgt = { x: 0, y: 0 };
  const cellOut = { x: 0, y: 0 };
  const cellRect = { x0: 0, x1: 0, y0: 0, y1: 0 };
  const push = { x: 0, y: 0, tau: Infinity };

  function step() {
    if (!api.on) return;
    const it = PF.input.intent;
    it.mode = 'absolute';
    it.vx = it.vy = 0;
    it.boost = !!api.opts.boost;
    it.precision = false;
    if (!slotsOk()) { it.tx = cfg.start.x; it.ty = cfg.start.y; return; }

    const p = PF.player;
    const s = p.s;
    const v = Math.max(20, p.speed || p.vNominal || cfg.speed.base);

    // 1. the ring
    const hasRing = nextRing(s);
    let tx, ty, ws;
    if (hasRing) { tx = way.x; ty = way.y; ws = way.s; plan.kind = 'ring'; } else {
      tx = cfg.start.x; ty = cfg.start.y; ws = s + 3 * v; plan.kind = 'free';
    }
    plan.ringS = ws;

    // 2. a wall before the ring: its open cell nearest the straight line toward the ring
    wallBest = null;
    const wallHorizon = hasRing ? ws : s + 2.5 * v;
    if (typeof PF.collide.nextWall === 'function') wallBest = PF.collide.nextWall(s, wallHorizon - s);   // live walls
    else forStatic('walls', s, wallHorizon, pickWall);                                                  // layout data
    if (wallBest) {
      const f = clamp((wallBest.s - s) / Math.max(1, ws - s), 0, 1);
      const lx = p.x + (tx - p.x) * f, ly = p.y + (ty - p.y) * f;
      if (wallTarget(wallBest, lx, ly, cellOut)) { tx = cellOut.x; ty = cellOut.y; ws = wallBest.s; plan.kind = 'wall'; }
    }

    // 3. lean toward a star within 6 m of the line, if the waypoint stays reachable from it
    if (plan.kind !== 'free') leanStar(s, v, p, tx, ty, ws);
    else { tgt.x = tx; tgt.y = ty; }
    tx = tgt.x; ty = tgt.y;

    // 4. dodge bugs and hazards within 25 m: where will the glider be when it reaches them? (the ring wins in
    //    its last 0.35 s, an open wall cell in its last 0.4 s)
    push.x = 0; push.y = 0; push.tau = Infinity;
    dodge.tx = tx; dodge.ty = ty; dodge.s = s; dodge.v = v; dodge.r = p.hitR;
    if (PF.bugs && typeof PF.bugs.forEachNear === 'function') PF.bugs.forEachNear(s, DODGE_AHEAD, dodgeBug);
    // (wide query: a box's centre can sit tens of metres past its entry; dodgeHazard looks at its real extent)
    if (typeof PF.collide.forEachHazard === 'function') PF.collide.forEachHazard(s, DODGE_AHEAD + HAZARD_REACH, dodgeLive);
    else forStatic('hazards', s - HAZARD_REACH, s + DODGE_AHEAD + HAZARD_REACH, dodgeHazard);
    let px = tx + clamp(push.x, -9, 9), py = ty + clamp(push.y, -7, 7);
    if (hasRing && plan.kind === 'ring' && (way.s - s) / v < 0.35) {
      const keep = Math.max(0.3, way.r * 0.55);      // stay inside the ring near the crossing
      const dx = px - way.x, dy = py - way.y, d = Math.hypot(dx, dy);
      if (d > keep) { px = way.x + dx / d * keep; py = way.y + dy / d * keep; }
    }
    if (plan.kind === 'wall' && (ws - s) / v < 0.4) {
      px = clamp(px, cellRect.x0, cellRect.x1);
      py = clamp(py, cellRect.y0, cellRect.y1);
    }

    // 5. cancel a well's sag (steady state a / omega^2)
    if (PF.collide.wellAt(s, p.x, p.y, wellOut) === true) {
      const w2 = ST.omegaWell * ST.omegaWell;
      px -= (wellOut.ax || 0) / w2;
      py -= (wellOut.ay || 0) / w2;
    }

    // 6. the player pulls its target toward the next ring (GAME_DESIGN 4.2): aim so that the pulled target is ours
    px = clamp(px, CORR.xMin, CORR.xMax);
    py = clamp(py, CORR.yMin, CORR.yMax);
    unpull(s, px, py);
    it.tx = clamp(unp.x, CORR.xMin, CORR.xMax);
    it.ty = clamp(unp.y, CORR.yMin, CORR.yMax);
    plan.s = ws; plan.x = px; plan.y = py;
  }

  // T such that lerp(T, C, 0.7 (1 - d/pullR)) = E with d = |T - C|: along the ray from C, the distance t solves
  // e = t (0.3 + 0.7 t / pullR) when e < pullR (else no pull acts and t = e).
  const unp = { x: 0, y: 0 };
  function unpull(s, ex, ey) {
    unp.x = ex; unp.y = ey;
    const ring = PF.rings.nextAhead(s);
    if (!ring || !(ring.r > 0)) return;
    const pullR = PF.input.pullFactor() * ring.r;
    const dx = ex - ring.x, dy = ey - ring.y, e = Math.hypot(dx, dy);
    if (e < 1e-6 || e >= pullR) return;
    const a = cfg.pull.weight / pullR, b = 1 - cfg.pull.weight;
    const t = (-b + Math.sqrt(b * b + 4 * a * e)) / (2 * a);
    unp.x = ring.x + dx / e * t;
    unp.y = ring.y + dy / e * t;
  }

  // Where the glider will be in tau s if T stays put: a critically damped approach (omega 10) no faster than
  // the 14 / 11 m/s caps.
  const dodge = { tx: 0, ty: 0, s: 0, v: 40, r: 0.85 };
  const q = { x: 0, y: 0 };
  function predict(tau) {
    const p = PF.player, w = ST.omega, k = Math.exp(-w * tau);
    const ex = p.x - dodge.tx, ey = p.y - dodge.ty;
    const qx = dodge.tx + (ex + (p.vx + w * ex) * tau) * k;
    const qy = dodge.ty + (ey + (p.vy + w * ey) * tau) * k;
    q.x = p.x + clamp(qx - p.x, -ST.vxMax * tau, ST.vxMax * tau);
    q.y = p.y + clamp(qy - p.y, -ST.vyMax * tau, ST.vyMax * tau);
    return q;
  }

  // When the predicted pass would come within rad of an obstacle at (ox, oy), move T to the side the glider is
  // already on, just clear of it (it waits there, then goes on). The nearest threat in time decides.
  function addPush(px, py, tau) {                   // the most urgent obstacle decides
    if (tau >= push.tau) return;
    push.x = px; push.y = py; push.tau = tau;
  }
  // A few remembered escapes (by obstacle id) keep a dodge from flip-flopping between sides.
  const memo = [];
  for (let i = 0; i < 16; i++) memo.push({ id: null, kind: -1 });
  let memoNext = 0;
  function memoGet(id) { if (id === undefined || id === null) return null; for (const m of memo) if (m.id === id) return m; return null; }
  function memoSet(id, kind) {
    if (id === undefined || id === null) return;
    const m = memoGet(id) || memo[memoNext++ % memo.length];
    m.id = id; m.kind = kind;
  }

  function avoid(ox, oy, rad, tau, id) {
    predict(tau);
    let dx = q.x - ox, dy = q.y - oy;
    let d = Math.hypot(dx, dy);
    if (d >= rad) return;
    if (d < 1e-3) { dx = ox <= 0 ? 1 : -1; dy = 0; d = 1; }   // dead on: the roomier side
    const R = rad + 0.25;
    // escape points: straight out on the side the glider is on, else sideways or over / under, never across;
    // an obstacle keeps the kind of escape it got first
    const m = memoGet(id), pref = m ? m.kind : -1;
    const pen = (k, base) => (pref < 0 ? base : (k === pref ? 0 : base + 1.5));
    best.d = Infinity; best.k = -1;
    tryEscape(ox + dx / d * R, oy + dy / d * R, pen(0, 0), 0);
    tryEscape(ox + (dx >= 0 ? R : -R), q.y, pen(1, 0.5), 1);
    tryEscape(q.x, oy + (dy >= 0 ? R : -R), pen(2, 0.5), 2);
    if (best.d === Infinity) { tryEscape(ox - (dx >= 0 ? R : -R), q.y, 4, 3); tryEscape(q.x, oy - (dy >= 0 ? R : -R), 4, 4); }
    if (best.d === Infinity) return;
    memoSet(id, best.k);
    addPush(best.x - dodge.tx, best.y - dodge.ty, tau);
  }
  const best = { d: Infinity, x: 0, y: 0, k: -1 };
  function tryEscape(x, y, penalty, k) {
    if (x < CORR.xMin + 0.15 || x > CORR.xMax - 0.15 || y < CORR.yMin + 0.15 || y > CORR.yMax - 0.15) return;
    const d = Math.hypot(x - q.x, y - q.y) + penalty;
    if (d < best.d) { best.d = d; best.x = x; best.y = y; best.k = k; }
  }

  // Bugs drift toward the glider's x (2 m/s, 1.2 in era I; chasers close at 10 m/s and home at 3 m/s). Harmless
  // bugs are ignored.
  function dodgeBug(b) {
    if (!b || b.alive === false || b.kind === 'harmless') return;
    const ds = (Number(b.s) || 0) - dodge.s;
    if (ds < -1 || ds > DODGE_AHEAD) return;
    const chaser = b.kind === 'chaser';
    const tau = Math.max(0, ds) / (dodge.v + (chaser ? 10 : 0));
    const drift = chaser ? 3 : (PF.layout.eraAt(b.s) === PF.data.eras[0].id ? 1.2 : 2);
    const bx0 = Number(b.x) || 0, by0 = Number(b.y) || 0;
    predict(tau);
    const bx = bx0 + clamp(q.x - bx0, -drift * tau, drift * tau);
    const by = by0 + (chaser ? clamp(q.y - by0, -2 * tau, 2 * tau) : 0);
    avoid(bx, by, dodge.r + cfg.hit.bugR * (Number(b.size) || 1) + DODGE_MARGIN, tau, b.id);
  }

  function dodgeLive(rec) {
    if (rec && rec.alive !== false) dodgeHazard(rec, Number.isInteger(rec.slot) && rec.slot >= 0 ? rec.slot : PF.layout.slotAt(rec.s));
  }

  // Hazards at the tau of their crossing: a sphere as we enter, cross and leave it; a box or slab (they can be
  // long in s, like loom-1's spool lane) at five points along the part of its span still ahead.
  function dodgeHazard(h, slot) {
    if (!h || (h.shape && h.shape !== 'sphere' && h.shape !== 'box' && h.shape !== 'slab')) return;
    const sphere = !h.shape || h.shape === 'sphere';
    const half = sphere ? (Number(h.r) || 1) : (Number(h.hs) || 0.5);
    const a = Math.max(dodge.s + 0.05, h.s - half), b = Math.min(h.s + half, dodge.s + DODGE_AHEAD + half);
    if (b < a || h.s - half > dodge.s + DODGE_AHEAD) return;
    const n = sphere ? 2 : 4;
    for (let k = 0; k <= n; k++) {
      const sC = a + (b - a) * k / n;
      const tau = (sC - dodge.s) / dodge.v;
      hazardAt(h, slot, sC, hz);
      if (sphere) { avoid(hz.x, hz.y, (Number(h.r) || 1) + dodge.r + HAZARD_MARGIN, tau); continue; }
      predict(tau);
      const hx = (Number(h.hx) || 1) + dodge.r + HAZARD_MARGIN, hy = (Number(h.hy) || 1) + dodge.r + HAZARD_MARGIN;
      const dx = q.x - hz.x, dy = q.y - hz.y;
      if (Math.abs(dx) >= hx || Math.abs(dy) >= hy) continue;
      // leave by the shorter way out that the corridor allows
      const sx = dx >= 0 ? 1 : -1, sy = dy >= 0 ? 1 : -1;
      let ox = hz.x + sx * (hx + 0.25), oy = hz.y + sy * (hy + 0.25);
      if (ox < CORR.xMin || ox > CORR.xMax) ox = hz.x - sx * (hx + 0.25);
      if (oy < CORR.yMin || oy > CORR.yMax) oy = hz.y - sy * (hy + 0.25);
      const okX = ox >= CORR.xMin && ox <= CORR.xMax, okY = oy >= CORR.yMin && oy <= CORR.yMax;
      const exX = Math.abs(ox - q.x), exY = Math.abs(oy - q.y);
      if (okX && (!okY || exX <= exY)) addPush(ox - dodge.tx, 0, tau); else if (okY) addPush(0, oy - dodge.ty, tau);
      break;                                         // one push per hazard
    }
  }

  // ---- stars -------------------------------------------------------------------------------------------------------
  function sortedStars(slot) {
    let a = starIdx[slot];
    if (!a) {
      const list = PF.layout.placements[slot].stars || [];
      a = list.map((_, k) => k).filter((k) => !list[k].conditional).sort((i, j) => list[i].s - list[j].s);
      starIdx[slot] = a;
    }
    return a;
  }

  function leanStar(s, v, p, tx, ty, ws) {
    tgt.x = tx; tgt.y = ty;
    const L = PF.layout;
    const run = PF.run.state;
    const caught = run.starsRun;
    const sMax = Math.min(ws - 1, s + STAR_AHEAD * v);
    if (!(sMax > s)) return;
    const i0 = L.slotAt(s), i1 = L.slotAt(sMax);
    let best = null, bestS = Infinity;
    for (let i = i0; i <= i1; i++) {
      const sl = L.slots[i], list = L.placements[i] && L.placements[i].stars;
      if (!sl || !list || !list.length) continue;
      const idx = sortedStars(i);
      for (let n = 0; n < idx.length; n++) {
        const g = list[idx[n]];
        if (g.s <= s + 0.25 * v) continue;           // too close to turn toward
        if (g.s > sMax || g.s >= bestS) break;
        const id = sl.repo.starBase + idx[n];
        if (caught && caught[id]) continue;
        const f = clamp((g.s - s) / Math.max(1, ws - s), 0, 1);
        const lx = p.x + (tx - p.x) * f, ly = p.y + (ty - p.y) * f;
        if (Math.hypot(g.x - lx, g.y - ly) > STAR_SIDE) continue;
        if (!reachable(g.x - p.x, g.y - p.y, g.s - s, v, REACH)) continue;
        if (!reachable(tx - g.x, ty - g.y, ws - g.s, v, REACH)) continue;
        best = g; bestS = g.s;
      }
    }
    if (best && starSafe(best)) { tgt.x = best.x; tgt.y = best.y; plan.kind = 'star'; }
  }

  // A star guarded by a bug is not worth a sorry.
  const guard = { x: 0, y: 0, hit: false };
  function guardFn(b) {
    if (b && b.alive !== false && b.kind !== 'harmless' && Math.abs(b.x - guard.x) < 3.4 && Math.abs(b.y - guard.y) < 3.4) guard.hit = true;
  }
  function starSafe(g) {
    if (!PF.bugs || typeof PF.bugs.forEachNear !== 'function') return true;
    guard.x = g.x; guard.y = g.y; guard.hit = false;
    PF.bugs.forEachNear(g.s, 14, guardFn);
    return !guard.hit;
  }

  PF.register('module', 'autopilot', {
    order: 9,
    init() {
      PF.bus.on('run:failed', () => { if (api.on) PF.run.admit(); });
      starIdx = [];
    },
    runStart() { plan.kind = 'free'; plan.slot = -1; },
    step,
    frame() {},
    reset() { plan.kind = 'free'; },
    dispose() {},
  });
}());
