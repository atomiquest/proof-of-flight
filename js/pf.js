/* Proof of Flight · js/pf.js · owner CORE · namespace, registry, bus, rng, colour, cfg, utils · public API: PF */
(function () {
  'use strict';

  const PF = (window.PF = {});
  PF.version = '1.0.0';

  // ---- URL parameters (development and tests only, ARCHITECTURE 17; never hash routing) ----------
  PF.params = (function () {
    const out = { test: false, debug: false, quality: null, seed: null };
    try {
      const q = new URLSearchParams(window.location.search);
      out.test = q.get('test') === '1';
      out.debug = q.get('debug') === '1';
      const quality = q.get('quality');
      if (quality === 'low' || quality === 'medium' || quality === 'high') out.quality = quality;
      const seed = q.get('seed');
      if (seed !== null && /^\d+$/.test(seed)) out.seed = Number(seed) >>> 0;
    } catch (e) { /* no usable location: keep the defaults */ }
    return Object.freeze(out);
  }());

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      for (const k of Object.keys(o)) deepFreeze(o[k]);
    }
    return o;
  }

  // ---- constants (values from GAME_DESIGN; owned by CORE; frozen) ---------------------------------
  PF.cfg = deepFreeze({
    STEP: 1 / 120, SEED: PF.params.seed !== null ? PF.params.seed : 20261219,
    corridor: { xMin: -8, xMax: 8, yMin: 1, yMax: 11 }, start: { x: 0, y: 6 },
    speed: { base: 40, top: 52, boost: 1.7, turbine: 1.35, assist: 0.85, cap: 90 },
    steer: { omega: 10, omegaWell: 4, zeta: 0.9, vxMax: 14, vyMax: 11, keyAccel: 60 },
    pull: { mouse: 1.3, touch: 1.5, assist: 1.7, range: 30, weight: 0.7 },
    hit: { r: 0.85, rCompact: 0.64, stun: 0.8, bugR: 0.8 },   // walls test the centre point; spheres, boxes and bugs test r (GAME_DESIGN 4.2)
    strand: { dxPerDs: 0.25, dyPerDs: 0.2, xMax: 7.5, yMin: 1.5, yMax: 10.5 },   // star rules (GAME_DESIGN 4.4)
    pickup: { star: 1.6, starTouch: 1.9, starAssist: 2.1, mote: 1.8 },
    tiers: [4, 12, 28, 60, 124],     // x2, x4, x8, x16, x32
    pips: 3,
    points: { star: 10, mote: 2, ring: 100, ringExtra: 25, bug: 25, exploit: 50, hero: 500 },
    boost: { drain: 0.25, mote: 0.02, star: 0.01, ring: 0.08, start: 0.30 },
  });

  // ---- registry ------------------------------------------------------------------------------------
  // kind: 'module' | 'hero' | 'twist' | 'procgen'. Ids are unique per kind; a duplicate throws.
  const KINDS = ['module', 'hero', 'twist', 'procgen'];
  const registry = {};
  for (const k of KINDS) registry[k] = new Map();

  PF.register = function (kind, id, def) {
    const map = registry[kind];
    if (!map) throw new Error('PF.register: unknown kind "' + kind + '"');
    if (typeof id !== 'string' || !id) throw new Error('PF.register: ' + kind + ' needs a string id');
    if (def === null || def === undefined) throw new Error('PF.register: ' + kind + ' "' + id + '" has no definition');
    if (map.has(id)) throw new Error('PF.register: duplicate ' + kind + ' "' + id + '"');
    if (typeof def === 'object' && !Object.prototype.hasOwnProperty.call(def, 'id')) def.id = id;
    map.set(id, def);
    return def;
  };
  PF.get = function (kind, id) { const map = registry[kind]; return map ? map.get(id) : undefined; };
  PF.list = function (kind) { const map = registry[kind]; return map ? Array.from(map.values()) : []; };
  PF.ids = function (kind) { const map = registry[kind]; return map ? Array.from(map.keys()) : []; };
  PF.count = function (kind) { const map = registry[kind]; return map ? map.size : 0; };

  // ---- event bus -----------------------------------------------------------------------------------
  // Handlers run synchronously, in subscription order. Handler lists are copy-on-write, so emit()
  // never allocates and a handler may subscribe or unsubscribe while an event is being delivered.
  // PF.bus.on('*', fn) taps every event as fn(name, payload) (PF.debug.events uses it).
  const EMPTY = Object.freeze({});
  const handlers = new Map();
  let taps = [];

  function off(name, fn) {
    if (name === '*') { taps = taps.filter((f) => f !== fn); return; }
    const list = handlers.get(name);
    if (!list) return;
    const next = list.filter((f) => f !== fn);
    if (next.length) handlers.set(name, next); else handlers.delete(name);
  }

  PF.bus = {
    on(name, fn) {
      if (typeof fn !== 'function') throw new Error('PF.bus.on("' + name + '"): handler is not a function');
      if (name === '*') taps = taps.concat([fn]);
      else handlers.set(name, (handlers.get(name) || []).concat([fn]));
      return () => off(name, fn);
    },
    once(name, fn) {
      const stop = PF.bus.on(name, function onceHandler(payload) { stop(); fn(payload); });
      return stop;
    },
    off,
    emit(name, payload) {
      const p = payload === undefined || payload === null ? EMPTY : payload;
      const t = taps;
      for (let i = 0; i < t.length; i++) t[i](name, p);
      const list = handlers.get(name);
      if (list) for (let i = 0; i < list.length; i++) list[i](p);
    },
    has(name) { return handlers.has(name); },
  };

  // ---- deterministic random numbers: mulberry32 -----------------------------------------------------
  PF.rng = function (seed) {
    let a = seed >>> 0;
    function next() {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      next,
      int(lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },   // inclusive
      range(lo, hi) { return lo + next() * (hi - lo); },
      pick(arr) { return arr.length ? arr[Math.floor(next() * arr.length)] : undefined; },
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
        }
        return arr;
      },
      chance(p) { return next() < p; },
    };
  };

  // FNV-1a 32-bit over the UTF-8 bytes of str.
  PF.hash32 = function (str) {
    let h = 0x811c9dc5;
    const s = String(str);
    const byte = (b) => { h ^= b; h = Math.imul(h, 0x01000193); };
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
        const d = s.charCodeAt(i + 1);
        if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      }
      if (c < 0x80) byte(c);
      else if (c < 0x800) { byte(0xc0 | (c >> 6)); byte(0x80 | (c & 63)); }
      else if (c < 0x10000) { byte(0xe0 | (c >> 12)); byte(0x80 | ((c >> 6) & 63)); byte(0x80 | (c & 63)); }
      else { byte(0xf0 | (c >> 18)); byte(0x80 | ((c >> 12) & 63)); byte(0x80 | ((c >> 6) & 63)); byte(0x80 | (c & 63)); }
    }
    return h >>> 0;
  };

  // stream 1 = layout, 2 = runtime, 3 = fx
  PF.seedFor = function (name, stream) { return (PF.hash32(name) ^ PF.cfg.SEED ^ (stream >>> 0)) >>> 0; };

  // ---- colour: sRGB hex in data and code, linear in three.js r128 -----------------------------------
  PF.color = function (hex) { return new THREE.Color(hex).convertSRGBToLinear(); };
  PF.colorInto = function (hex, color) { return color.set(hex).convertSRGBToLinear(); };

  // ---- utilities -------------------------------------------------------------------------------------
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const DAY_MS = 86400000;

  PF.util = {
    clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; },
    lerp(a, b, t) { return a + (b - a) * t; },
    invLerp(a, b, x) { return a === b ? 0 : (x - a) / (b - a); },
    smoothstep(a, b, x) {
      const t = PF.util.clamp(a === b ? (x >= b ? 1 : 0) : (x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    },
    // frame-rate independent exponential approach
    damp(cur, target, lambda, dt) { return cur + (target - cur) * (1 - Math.exp(-lambda * dt)); },
    approach(cur, target, maxDelta) {
      return cur < target ? Math.min(target, cur + maxDelta) : Math.max(target, cur - maxDelta);
    },
    fmtInt(n) {   // 1177 -> "1,177"
      const v = Math.round(Number(n) || 0);
      const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      return v < 0 ? '-' + s : s;
    },
    fmtDate(iso) {   // -> "YYYY-MM-DD"
      if (iso instanceof Date) {
        return iso.getUTCFullYear() + '-' + PF.util.pad(iso.getUTCMonth() + 1, 2) + '-' + PF.util.pad(iso.getUTCDate(), 2);
      }
      return String(iso == null ? '' : iso).slice(0, 10);
    },
    pad(n, w) {
      const s = String(Math.abs(Math.trunc(Number(n) || 0)));
      const p = s.length >= w ? s : '0'.repeat(w - s.length) + s;
      return Number(n) < 0 ? '-' + p : p;
    },
    // days since 1970-01-01 (UTC) of an ISO date, and back; NaN for a bad date
    dayNumber(iso) {
      const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(iso || ''));
      return m ? Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS) : NaN;
    },
    isoFromDay(day) { return PF.util.fmtDate(new Date(Math.round(day) * DAY_MS)); },
    // bits: array-like of 0/1 (for example run.state.starsRun); packed MSB-first, standard base64
    base64FromBits(bits) {
      const n = bits ? bits.length : 0;
      const bytes = new Uint8Array((n + 7) >> 3);
      for (let i = 0; i < n; i++) if (bits[i]) bytes[i >> 3] |= 0x80 >> (i & 7);
      let out = '';
      for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i], b1 = i + 1 < bytes.length ? bytes[i + 1] : 0, b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
        const k = (b0 << 16) | (b1 << 8) | b2;
        out += B64[(k >> 18) & 63] + B64[(k >> 12) & 63] +
          (i + 1 < bytes.length ? B64[(k >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[k & 63] : '=');
      }
      return out;
    },
    bitsFromBase64(str, n) {
      const bits = new Uint8Array(Math.max(0, n | 0));
      const s = String(str || '').replace(/[^A-Za-z0-9+/]/g, '');
      let bit = 0;
      for (let i = 0; i < s.length && bit < bits.length; i++) {
        const v = B64.indexOf(s[i]);
        for (let k = 5; k >= 0 && bit < bits.length; k--, bit++) bits[bit] = (v >> k) & 1;
      }
      return bits;
    },
    // navigator.hardwareConcurrency, read as 4 in ?test=1 or when unavailable (ARCHITECTURE 17, 19)
    cores() {
      if (PF.params.test) return 4;
      try {
        const n = navigator.hardwareConcurrency;
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : 4;
      } catch (e) { return 4; }
    },
    deepFreeze,
  };

  // ---- scratch objects: borrow inside one call, never keep across calls ----------------------------
  const make = (n, C) => Array.from({ length: n }, () => new C());
  PF.tmp = typeof THREE !== 'undefined'
    ? { v3: make(8, THREE.Vector3), q: make(4, THREE.Quaternion), m4: make(4, THREE.Matrix4), c: make(4, THREE.Color) }
    : { v3: [], q: [], m4: [], c: [] };

  // ---- shared live state ----------------------------------------------------------------------------
  PF.time = { t: 0, scale: 1, frame: 0 };   // t = sim seconds since run start
  PF.phase = 'boot';                        // read-only outside boot.js; change with PF.boot.setPhase()
  PF.data = null;                           // game-data.json after boot
  PF.settings = {};                         // live settings (PF.save owns persistence)
}());
