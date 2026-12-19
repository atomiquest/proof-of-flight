/* Proof of Flight · js/collide.js · owner PATH · path-space collision queries · public API: PF.collide */
(function () {
  'use strict';
  // Everything is tested in path space (s, x, y) by sweeping the player from the previous step's position to
  // this step's (ARCHITECTURE 7.5). Walls test the glider's centre point at the crossing against their cells;
  // hazards, movers and bugs test the hitbox sphere (PF.player.hitR, bugs + cfg.hit.bugR). A blocked cell, a
  // membrane, a hazard, a mover without its own onHit, a hard lane wall or a bug costs PF.run.sorry(cause, repo);
  // the collider's `hits` counts the sorries it caused (a stun, the shield or invulnerability absorb repeats).
  //
  // Records (what addX returns the id of; PF.collide.handle(id) gives the live record):
  //   wall   {s, thickness, cells: {cols, rows, x0, x1, y0, y1, open, soft}, membrane, closeAt?, openAt?, onCross?, onHit?}
  //          bit = row * cols + col (col 0 at x0, row 0 at y0); passes when (open | soft) and not membrane;
  //          outside x0..x1, y0..y1 is open air. closeAt / openAt (progress seconds tau of its slot): it blocks from
  //          closeAt and stops blocking at openAt (when closeAt > openAt: open between them).
  //   hazard {shape: 'sphere'|'box'|'slab', s, x, y, r | hx, hy, hs, moving?(tau, out), cause?, onHit?}
  //          moving writes {s?, x, y} into out from the slot's tau (out starts at the rest position);
  //          slab: a box whose hy defaults to the corridor's half height.
  //   zone   {s0, s1, mods, x0?, x1?, y0?, y1?}  mods: {speed, hitbox, fire, fogNear, fogFar, lowres, streakFrozen, lanes, quarantine}
  //          multipliers multiply, fog and lowres take the smallest (nearest) value, flags OR, lanes the last zone's.
  //          lanes: {walls: [x, ...], soft?: bool, cause?}: crossing a lane wall inside the zone is a sorry unless soft.
  //   well   {s0, s1, x, y, k, cap}: a = min(cap, k / (d^2 + 25)) toward the centre in x, a quarter of it in y.
  //   mover  {id?, getPos(out) -> {s, x, y}, r, onHit?(rec, info), cause?}
  // Bugs: bugs.js tests their contact itself when it offers PF.bugs.contact (it does); otherwise collide tests
  // PF.bugs.forEachNear's live bugs at hitR + cfg.hit.bugR x bug.size and calls PF.run.sorry.
  // Every record may carry `slot` (clearSlot(i) removes them; slot -1 or none lives until removed) and `repo`.

  const cfg = PF.cfg;
  const NEUTRAL = Object.freeze({
    speed: 1, hitbox: 1, fire: 1, fogNear: null, fogFar: null, lowres: null, streakFrozen: false, lanes: null, quarantine: false,
  });
  const TELEPORT = 12;      // a step longer than this (metres of s) is a teleport, not a sweep
  const BUG_RANGE = 6;

  let nextId = 1;
  const byId = new Map();
  const walls = [], hazards = [], zones = [], wells = [], movers = [];
  const prev = { s: 0, x: 0, y: 0, valid: false };
  const merged = { speed: 1, hitbox: 1, fire: 1, fogNear: null, fogFar: null, lowres: null, streakFrozen: false, lanes: null, quarantine: false };
  let mergedS = NaN, mergedX = NaN, mergedY = NaN, mergedGen = -1, gen = 0;
  const hitList = [];
  const posTmp = { s: 0, x: 0, y: 0 };
  const info = { kind: '', x: 0, y: 0, s: 0, cell: -1, result: '' };

  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

  function listOf(kind) { return kind === 'wall' ? walls : kind === 'hazard' ? hazards : kind === 'zone' ? zones : kind === 'well' ? wells : movers; }

  function insertSorted(list, rec, key) {
    let i = list.length;
    while (i > 0 && list[i - 1][key] > rec[key]) i--;
    list.splice(i, 0, rec);
  }

  function add(kind, o) {
    const rec = Object.assign({}, o || {});
    rec.id = nextId++;
    rec.kind = kind;
    rec.alive = true;
    rec.hits = 0;
    rec.slot = Number.isFinite(rec.slot) ? rec.slot : -1;
    if (kind === 'zone' || kind === 'well') {
      rec.s0 = num(rec.s0, 0); rec.s1 = num(rec.s1, rec.s0);
      if (rec.s1 < rec.s0) { const t = rec.s0; rec.s0 = rec.s1; rec.s1 = t; }
      if (kind === 'zone') rec.mods = Object.assign({}, rec.mods || {});
      insertSorted(listOf(kind), rec, 's0');
    } else if (kind === 'mover') {
      movers.push(rec);
    } else {
      rec.s = num(rec.s, 0);
      if (kind === 'wall') {
        const c = rec.cells = Object.assign({ cols: 1, rows: 1, open: 0, soft: 0 }, rec.cells || {});
        c.cols = Math.max(1, c.cols | 0); c.rows = Math.max(1, c.rows | 0);
        c.x0 = num(c.x0, cfg.corridor.xMin); c.x1 = num(c.x1, cfg.corridor.xMax);
        c.y0 = num(c.y0, cfg.corridor.yMin); c.y1 = num(c.y1, cfg.corridor.yMax);
        rec.membrane = (rec.membrane | 0) | (c.membrane | 0);
      } else {
        rec.shape = rec.shape || 'sphere';
        rec.x = num(rec.x, 0); rec.y = num(rec.y, cfg.start.y);
        if (rec.shape === 'sphere') rec.r = num(rec.r, 1);
        else {
          rec.hx = num(rec.hx, rec.shape === 'slab' ? 0.5 : 1);
          rec.hy = num(rec.hy, rec.shape === 'slab' ? (cfg.corridor.yMax - cfg.corridor.yMin) / 2 : 1);
          rec.hs = num(rec.hs, rec.shape === 'slab' ? 0.25 : 1);
          if (rec.shape === 'slab' && o && o.y === undefined) rec.y = (cfg.corridor.yMax + cfg.corridor.yMin) / 2;
        }
        rec.cur = { s: rec.s, x: rec.x, y: rec.y };
      }
      insertSorted(listOf(kind), rec, 's');
    }
    byId.set(rec.id, rec);
    gen++;
    return rec.id;
  }

  function removeRec(rec) {
    if (!rec || !rec.alive) return;
    rec.alive = false;
    const list = listOf(rec.kind);
    const k = list.indexOf(rec);
    if (k >= 0) list.splice(k, 1);
    byId.delete(rec.id);
    gen++;
  }

  // ---- helpers ---------------------------------------------------------------------------------------------
  function crossing(sPrev, s, sAt) { return sPrev < sAt && sAt <= s && s > sPrev ? (sAt - sPrev) / (s - sPrev) : -1; }

  function slotTau(rec) {
    const L = PF.layout;
    const sl = L && L.slots ? (rec.slot >= 0 && rec.slot < L.slots.length ? L.slots[rec.slot] : rec.slot === L.slots.length && L.tip ? L.tip.slot : null) : null;
    return sl ? (PF.player.s - sl.s0) / sl.v : 0;
  }

  function blocking(rec, tau) {
    const c = rec.closeAt, o = rec.openAt;
    const hasC = Number.isFinite(c), hasO = Number.isFinite(o);
    if (!hasC && !hasO) return true;
    if (hasC && hasO) return c <= o ? tau >= c && tau < o : tau < o || tau >= c;
    return hasC ? tau >= c : tau < o;
  }

  // the cell a point falls in: -1 outside the wall (open air)
  function cellAt(w, x, y) {
    const c = w.cells;
    if (x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1) return -1;
    const col = clamp(Math.floor((x - c.x0) / (c.x1 - c.x0) * c.cols), 0, c.cols - 1);
    const row = clamp(Math.floor((y - c.y0) / (c.y1 - c.y0) * c.rows), 0, c.rows - 1);
    return row * c.cols + col;
  }
  function cellResult(w, bit) {
    if (bit < 0) return 'air';
    if ((w.membrane >>> bit) & 1) return 'membrane';
    if ((w.cells.open >>> bit) & 1) return 'open';
    if ((w.cells.soft >>> bit) & 1) return 'soft';
    return 'blocked';
  }

  // the passable cell centres of a wall (for the autopilot and the reachability check)
  function openings(w) {
    const rec = typeof w === 'number' ? byId.get(w) : w;
    const out = [];
    if (!rec || !rec.cells) return out;
    const c = rec.cells;
    for (let row = 0; row < c.rows; row++) for (let col = 0; col < c.cols; col++) {
      const bit = row * c.cols + col;
      const r = cellResult(rec, bit);
      if (r === 'open' || r === 'soft') out.push({ x: c.x0 + (col + 0.5) * (c.x1 - c.x0) / c.cols, y: c.y0 + (row + 0.5) * (c.y1 - c.y0) / c.rows, soft: r === 'soft', bit });
    }
    return out;
  }

  // squared distance from the swept segment (prev -> cur, path space) to a point
  function segDist2(ax, ay, as, bx, by, bs, px, py, ps) {
    const dx = bx - ax, dy = by - ay, ds = bs - as;
    const len2 = dx * dx + dy * dy + ds * ds;
    let t = 0;
    if (len2 > 1e-12) t = clamp(((px - ax) * dx + (py - ay) * dy + (ps - as) * ds) / len2, 0, 1);
    const qx = ax + dx * t - px, qy = ay + dy * t - py, qs = as + ds * t - ps;
    return qx * qx + qy * qy + qs * qs;
  }
  // does the swept segment touch an axis-aligned box (half extents grown by r)?
  function segBox(ax, ay, as, bx, by, bs, cx, cy, cs, hx, hy, hs) {
    let t0 = 0, t1 = 1;
    const axes = [[ax, bx, cx, hx], [ay, by, cy, hy], [as, bs, cs, hs]];
    for (let k = 0; k < 3; k++) {
      const a = axes[k][0], b = axes[k][1], c = axes[k][2], h = axes[k][3];
      const d = b - a, lo = c - h, hi = c + h;
      if (Math.abs(d) < 1e-12) { if (a < lo || a > hi) return false; continue; }
      let u0 = (lo - a) / d, u1 = (hi - a) / d;
      if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
      if (u0 > t0) t0 = u0;
      if (u1 < t1) t1 = u1;
      if (t0 > t1) return false;
    }
    return true;
  }

  function hurt(rec, cause, at) {
    const ok = PF.run && typeof PF.run.sorry === 'function' ? PF.run.sorry(cause, rec.repo || null) : false;
    if (ok) {
      rec.hits++;
      if (typeof rec.onHit === 'function') rec.onHit(rec, at);
    }
    return ok;
  }

  // ---- the step: sweep prev -> cur against walls, hazards, lanes, movers and bugs ------------------------------
  function sweep() {
    const p = PF.player;
    if (!p) return;
    const s = p.s, x = p.x, y = p.y;
    // the step's motion: player.js keeps prevS/prevX/prevY (the start of this step; a teleport sets them to the
    // new position); without them, the position collide saw last step
    if (Number.isFinite(p.prevS) && Number.isFinite(p.prevX) && Number.isFinite(p.prevY)) { prev.s = p.prevS; prev.x = p.prevX; prev.y = p.prevY; prev.valid = true; }
    if (!prev.valid || Math.abs(s - prev.s) > TELEPORT || s < prev.s - 1e-9) { prev.s = s; prev.x = x; prev.y = y; prev.valid = true; return; }
    const ps = prev.s, px = prev.x, py = prev.y;
    const r = num(p.hitR, cfg.hit.r);
    // walls: the centre point at the crossing
    for (let k = 0; k < walls.length; k++) {
      const w = walls[k];
      if (w.s > s) break;
      const t = crossing(ps, s, w.s);
      if (t < 0) continue;
      const cx = px + (x - px) * t, cy = py + (y - py) * t;
      const bit = cellAt(w, cx, cy);
      let res = cellResult(w, bit);
      if (!blocking(w, slotTau(w)) && res === 'blocked') res = 'open';
      info.kind = 'wall'; info.s = w.s; info.x = cx; info.y = cy; info.cell = bit; info.result = res;
      const last = w.last || (w.last = { t: 0, x: 0, y: 0, cell: -1, result: '' });
      last.t = PF.time.t; last.x = cx; last.y = cy; last.cell = bit; last.result = res;
      if (typeof w.onCross === 'function') w.onCross(w, info);
      if (res === 'blocked') hurt(w, w.cause || 'wall', info);
      else if (res === 'membrane') hurt(w, 'membrane', info);
      if (!w.alive) k--;   // a callback removed it
    }
    // hazards: the hitbox sphere, closest approach over the step
    for (let k = 0; k < hazards.length; k++) {
      const h = hazards[k];
      const reachS = h.shape === 'sphere' ? h.r : h.hs;
      if (!h.moving && (h.s - reachS - r > s + 1 || h.s + reachS + r < ps - 1)) continue;
      const c = h.cur;
      c.s = h.s; c.x = h.x; c.y = h.y;
      if (typeof h.moving === 'function') {
        if (Math.abs(h.s - s) > 400) continue;
        h.moving(slotTau(h), c);
        c.s = num(c.s, h.s); c.x = num(c.x, h.x); c.y = num(c.y, h.y);
      }
      let touch;
      if (h.shape === 'sphere') {
        if (Math.abs(c.s - s) > h.r + r + Math.abs(s - ps) + 1) continue;
        const rr = h.r + r;
        touch = segDist2(px, py, ps, x, y, s, c.x, c.y, c.s) <= rr * rr;
      } else {
        if (Math.abs(c.s - s) > h.hs + r + Math.abs(s - ps) + 1) continue;
        touch = segBox(px, py, ps, x, y, s, c.x, c.y, c.s, h.hx + r, h.hy + r, h.hs + r);
      }
      if (!touch) continue;
      info.kind = 'hazard'; info.s = s; info.x = x; info.y = y; info.cell = -1; info.result = 'hit';
      h.touched = PF.time.t;
      hurt(h, h.cause || 'hazard', info);
      if (!h.alive) k--;
    }
    // lane walls of the zone under the player
    const z = zoneMods(s, x, y);
    if (z.lanes && Array.isArray(z.lanes.walls) && !z.lanes.soft) {
      for (const lx of z.lanes.walls) {
        if ((px - lx) * (x - lx) < 0) {
          info.kind = 'lane'; info.s = s; info.x = lx; info.y = y; info.cell = -1; info.result = 'hit';
          const zr = laneZone;
          if (zr) hurt(zr, z.lanes.cause || 'lane', info);
          break;
        }
      }
    }
    // movers: segment-owned dynamic colliders
    for (let k = 0; k < movers.length; k++) {
      const m = movers[k];
      if (typeof m.getPos !== 'function') continue;
      posTmp.s = s; posTmp.x = 0; posTmp.y = 0;
      const q = m.getPos(posTmp) || posTmp;
      const rr = num(m.r, 1) + r;
      if (Math.abs(q.s - s) > rr + 2) continue;
      if (segDist2(px, py, ps, x, y, s, q.x, q.y, q.s) > rr * rr) continue;
      info.kind = 'mover'; info.s = q.s; info.x = q.x; info.y = q.y; info.cell = -1; info.result = 'hit';
      if (typeof m.onHit === 'function') m.onHit(m, info); else hurt(m, m.cause || 'hazard', info);
      if (!m.alive) k--;
    }
    // bugs: hitR + bugR x size, unless bugs.js tests contact itself (it does when it offers contact(); set
    // PF.bugs.handlesContact = false to hand the test back to collide)
    const B = PF.bugs;
    const own = B && (B.handlesContact === true || (B.handlesContact !== false && typeof B.contact === 'function'));
    if (B && typeof B.forEachNear === 'function' && !own) {
      sw.ps = ps; sw.px = px; sw.py = py; sw.s = s; sw.x = x; sw.y = y; sw.r = r;
      B.forEachNear(s, BUG_RANGE, bugContact);
    }
    prev.s = s; prev.x = x; prev.y = y;
  }

  // the bug test, hoisted so the step allocates nothing (sw holds this step's sweep)
  const sw = { ps: 0, px: 0, py: 0, s: 0, x: 0, y: 0, r: 0 };
  function bugContact(bug) {
    if (!bug || bug.alive === false || bug.latched || bug.exploit || bug.kind === 'harmless') return;
    const bs = num(bug.s, NaN), bx = num(bug.x, NaN), by = num(bug.y, NaN);
    if (!Number.isFinite(bs) || !Number.isFinite(bx) || !Number.isFinite(by)) return;
    const rr = sw.r + cfg.hit.bugR * num(bug.size, 1);
    if (segDist2(sw.px, sw.py, sw.ps, sw.x, sw.y, sw.s, bx, by, bs) > rr * rr) return;
    const repo = bug.repo && bug.repo.name ? bug.repo.name : bug.repo || null;
    const ok = PF.run && typeof PF.run.sorry === 'function' ? PF.run.sorry('bug', repo) : false;
    if (ok) {
      bug.hits = (bug.hits | 0) + 1;
      if (PF.bugs && typeof PF.bugs.contact === 'function') PF.bugs.contact(bug);
    }
  }

  // ---- zones and wells -----------------------------------------------------------------------------------------
  let laneZone = null;
  function inBox(zr, x, y) {
    if (!Number.isFinite(zr.x0) && !Number.isFinite(zr.x1) && !Number.isFinite(zr.y0) && !Number.isFinite(zr.y1)) return true;
    return x >= num(zr.x0, -Infinity) && x <= num(zr.x1, Infinity) && y >= num(zr.y0, -Infinity) && y <= num(zr.y1, Infinity);
  }
  // merged modifiers at s (and at the player's x, y for zones with a box); the object is shared and reused
  function zoneMods(s, x, y) {
    const p = PF.player;
    const xx = x === undefined ? (p ? p.x : 0) : x, yy = y === undefined ? (p ? p.y : 0) : y;
    if (s === mergedS && xx === mergedX && yy === mergedY && gen === mergedGen) return mergedResult;
    mergedS = s; mergedX = xx; mergedY = yy; mergedGen = gen;
    let any = false;
    laneZone = null;
    for (let k = 0; k < zones.length; k++) {
      const zr = zones[k];
      if (zr.s0 > s) break;
      if (s > zr.s1 || !inBox(zr, xx, yy)) continue;
      const m = zr.mods;
      if (!any) { Object.assign(merged, NEUTRAL); any = true; }
      if (Number.isFinite(m.speed)) merged.speed *= m.speed;
      if (Number.isFinite(m.hitbox)) merged.hitbox *= m.hitbox;
      if (Number.isFinite(m.fire)) merged.fire *= m.fire;
      if (Number.isFinite(m.fogNear)) merged.fogNear = merged.fogNear === null ? m.fogNear : Math.min(merged.fogNear, m.fogNear);
      if (Number.isFinite(m.fogFar)) merged.fogFar = merged.fogFar === null ? m.fogFar : Math.min(merged.fogFar, m.fogFar);
      if (Number.isFinite(m.lowres)) merged.lowres = merged.lowres === null ? m.lowres : Math.min(merged.lowres, m.lowres);
      if (m.streakFrozen) merged.streakFrozen = true;
      if (m.quarantine) merged.quarantine = true;
      if (m.lanes) { merged.lanes = m.lanes; laneZone = zr; }
    }
    mergedResult = any ? merged : NEUTRAL;
    return mergedResult;
  }
  let mergedResult = NEUTRAL;

  // the summed well acceleration at (s, x, y) into out.ax, out.ay; true when any well is active at s
  function wellAt(s, x, y, out) {
    let ax = 0, ay = 0, on = false;
    for (let k = 0; k < wells.length; k++) {
      const w = wells[k];
      if (w.s0 > s) break;
      if (s > w.s1) continue;
      on = true;
      const dx = num(w.x, 0) - x, dy = num(w.y, 0) - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const a = Math.min(num(w.cap, 30), num(w.k, 0) / (d * d + 25));
      if (d > 1e-6) ax += a * dx / d;
      ay += 0.25 * a * clamp(dy / 1.5, -1, 1);
    }
    if (out) { out.ax = ax; out.ay = ay; }
    return on;
  }

  // ---- queries -------------------------------------------------------------------------------------------------
  // the colliders whose volume meets the sphere (s, x, y, r): walls within r of their plane whose cell at (x, y)
  // blocks, hazards it touches, zones and wells over s. The array is reused: copy what you keep.
  function query(s, x, y, r) {
    hitList.length = 0;
    const rr = num(r, 0);
    for (const w of walls) {
      if (w.s < s - rr - 1) continue;
      if (w.s > s + rr + 1) break;
      const res = cellResult(w, cellAt(w, x, y));
      if (res === 'blocked' || res === 'membrane') hitList.push(w);
    }
    for (const h of hazards) {
      const c = h.cur || h;
      if (h.shape === 'sphere') {
        const R = h.r + rr;
        const dx = c.x - x, dy = c.y - y, ds = c.s - s;
        if (dx * dx + dy * dy + ds * ds <= R * R) hitList.push(h);
      } else if (Math.abs(c.s - s) <= h.hs + rr && Math.abs(c.x - x) <= h.hx + rr && Math.abs(c.y - y) <= h.hy + rr) hitList.push(h);
    }
    for (const zr of zones) { if (zr.s0 > s) break; if (s <= zr.s1) hitList.push(zr); }
    for (const w of wells) { if (w.s0 > s) break; if (s <= w.s1) hitList.push(w); }
    return hitList;
  }

  // the first wall ahead of s within range (for the autopilot), or null
  function nextWall(s, range) {
    const lim = s + num(range, 200);
    for (const w of walls) { if (w.s > s && w.s <= lim) return w; if (w.s > lim) break; }
    return null;
  }

  // the autopilot's read-only look-ahead: fn(rec) for every live wall, hazard and mover whose s lies in
  // [s0, s1], in s order (hazards and movers by their current position)
  const aheadList = [];
  function ahead(s0, s1, fn) {
    if (typeof fn !== 'function') return;
    aheadList.length = 0;
    for (const w of walls) { if (w.s > s1) break; if (w.s >= s0) aheadList.push(w); }
    for (const h of hazards) { const c = h.cur || h; if (c.s >= s0 && c.s <= s1) aheadList.push(h); }
    for (const m of movers) {
      if (typeof m.getPos !== 'function') continue;
      const q = m.getPos(m.pos || (m.pos = { s: 0, x: 0, y: 0 })) || m.pos;
      m.s = q.s;
      if (q.s >= s0 && q.s <= s1) aheadList.push(m);
    }
    aheadList.sort(byS);
    for (let k = 0; k < aheadList.length; k++) fn(aheadList[k]);
  }
  function byS(a, b) { return (a.kind === 'hazard' ? a.cur.s : a.s) - (b.kind === 'hazard' ? b.cur.s : b.s); }

  // hazards within range metres of s (their current positions), fn(rec, pos)
  function forEachHazard(s, range, fn) {
    const rg = num(range, 30);
    for (const h of hazards) {
      const c = h.cur || h;
      if (Math.abs(c.s - s) <= rg) fn(h, c);
    }
  }

  function clearSlot(i) {
    for (const list of [walls, hazards, zones, wells, movers]) {
      for (let k = list.length - 1; k >= 0; k--) {
        const rec = list[k];
        if (rec.slot === i) { rec.alive = false; byId.delete(rec.id); list.splice(k, 1); gen++; }
      }
    }
  }

  function clearAll() {
    for (const list of [walls, hazards, zones, wells, movers]) { for (const rec of list) rec.alive = false; list.length = 0; }
    byId.clear();
    gen++;
    prev.valid = false;
  }

  PF.collide = {
    addWall(o) { return add('wall', o); },
    addHazard(o) { return add('hazard', o); },
    addZone(o) { return add('zone', o); },
    addWell(o) { return add('well', o); },
    addMover(o) { return add('mover', o); },
    remove(id) { removeRec(byId.get(id)); },
    handle(id) { return byId.get(id) || null; },
    // change a wall's cells at runtime: {open, soft, membrane}
    setWall(id, patch) {
      const w = byId.get(id);
      if (!w || w.kind !== 'wall' || !patch) return false;
      if (patch.open !== undefined) w.cells.open = patch.open | 0;
      if (patch.soft !== undefined) w.cells.soft = patch.soft | 0;
      if (patch.membrane !== undefined) w.membrane = patch.membrane | 0;
      return true;
    },
    clearSlot, clearAll,
    zoneMods, wellAt, query, nextWall, openings, forEachHazard, cellAt, ahead,
    crossing,
    count() { return { walls: walls.length, hazards: hazards.length, zones: zones.length, wells: wells.length, movers: movers.length }; },
  };

  PF.register('module', 'collide', {
    order: 45,
    init() {},
    runStart() { clearAll(); },
    step() { sweep(); },
    frame() {},
    reset() { prev.valid = false; },
    dispose() { clearAll(); },
  });
}());
