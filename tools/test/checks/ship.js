/* Proof of Flight · tools/test/checks/ship.js · owner CORE · the shipped file set of ARCHITECTURE 3, script order and vendor hashes (GAME_DESIGN 22 item 17) · public API: check module */
'use strict';

// three.js r128 and its GLTFLoader load from the CDN (the CDN decision): index.html names the two
// URLs of lib.THREE_CDN, and vendor/three.min.js and vendor/GLTFLoader.js stay on disk only as the harness's local
// fixtures for them. They are not shipped, index.html must not reference them, and their sha256 is still checked.
// The shipped vendor file is our own vendor/gltf-emissive-strength.js.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const lib = require('../lib');

const VENDOR = lib.VENDOR_SHIPPED;
const FIXTURES = lib.VENDOR_FIXTURES;
const SHA256 = {
  'vendor/three.min.js': '9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2',
  'vendor/GLTFLoader.js': '5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6',
};
// ARCHITECTURE 4: every js file, in script order (ARCHITECTURE 3 lists the same set)
const JS = ['js/pf.js', 'js/save.js', 'js/render.js', 'js/sky.js', 'js/fx.js', 'js/path.js', 'js/layout.js', 'js/collide.js',
  'js/stream.js', 'js/assets.js', 'js/procgen.js', 'js/road.js', 'js/landmarks.js', 'js/input.js', 'js/player.js', 'js/camera.js',
  'js/run.js', 'js/rings.js', 'js/pickups.js', 'js/bugs.js', 'js/guns.js', 'js/twists.js', 'js/twists/early.js', 'js/twists/late.js',
  'js/heroes/solar.js', 'js/heroes/rbm.js', 'js/heroes/toaster.js', 'js/heroes/loom1.js', 'js/heroes/turbine.js',
  'js/heroes/tower_sim.js', 'js/heroes/bunker_coin.js', 'js/heroes/percolator.js', 'js/heroes/dts02.js', 'js/heroes/threesat.js',
  'js/heroes/lean_svm.js', 'js/heroes/lean_svm_jit.js', 'js/ending.js', 'js/ui/sevenseg.js', 'js/ui/hud.js', 'js/ui/card.js',
  'js/ui/codex.js', 'js/ui/menus.js', 'js/audio.js', 'js/ghost.js', 'js/autopilot.js', 'js/debug.js', 'js/boot.js'];
const DATA = ['data/game-data.json', 'data/hashchain.json', 'data/credits.json', 'data/models.json'];
const DATA_NOT_SHIPPED = ['data/repos.json', 'data/repos-listing.json', 'data/research'];
const SOUNDS = ['ambience', 'bugbreak', 'bugpop', 'era', 'fail', 'gate', 'hurt', 'impact', 'pickup', 'shoot', 'ui',
  'gate-b', 'gate-c', 'gate-d', 'miss', 'tick', 'rotate', 'tileland', 'swap', 'jump', 'hop', 'land', 'attack', 'repeater', 'skid']
  .map((s) => 'sounds/' + s + '.mp3');
const PIPELINE_MODELS = ['models/test_crystal.gltf', 'models/hex_tile.gltf'];
const MAX_BYTES = 12 * 1024 * 1024;

function list(root, dir, filter) {
  const out = [];
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return out;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(path.relative(root, p).split(path.sep).join('/'));
    }
  };
  walk(abs);
  return filter ? out.filter(filter) : out;
}

module.exports = {
  name: 'ship',
  viewports: null,
  run({ root }) {
    const failures = [];
    const exists = (f) => fs.existsSync(path.join(root, f));
    // models named in the manifest
    let models = [];
    if (exists('data/models.json')) {
      try {
        const man = JSON.parse(fs.readFileSync(path.join(root, 'data/models.json'), 'utf8'));
        const base = (man.base || 'models/').replace(/\/?$/, '/');
        if (base !== 'models/') failures.push('data/models.json base is ' + man.base + ', expected models/');
        // file: null means "fallback only, no model file yet"; such an id ships nothing
        models = Array.from(new Set(Object.values(man.models || {}).filter((m) => m && m.file).map((m) => base + m.file)));
      } catch (e) { failures.push('data/models.json does not parse: ' + e.message); }
    }
    const shipped = ['index.html', 'css/game.css', 'css/cursor.css'].concat(JS, VENDOR, DATA, SOUNDS, models, ['trailer/trailer.mp4', 'trailer/poster.jpg']);
    for (const f of shipped) if (!exists(f)) failures.push('missing: ' + f);
    for (const f of FIXTURES) if (!exists(f)) failures.push('missing test fixture (the harness answers the three.js CDN URLs from it): ' + f);
    // nothing extra in the shipped folders (the two fixtures sit in vendor/ but do not ship)
    const allowed = new Set(shipped.concat(FIXTURES));
    const extra = []
      .concat(list(root, 'js'), list(root, 'css'), list(root, 'vendor'))
      .concat(list(root, 'sounds', (f) => /^sounds\/[^/]+\.mp3$/.test(f)))
      .concat(list(root, 'models', (f) => /^models\/[^/]+\.gltf$/.test(f) && PIPELINE_MODELS.indexOf(f) < 0))
      .concat(list(root, 'data').filter((f) => !DATA_NOT_SHIPPED.some((d) => f === d || f.startsWith(d + '/'))))
      .filter((f) => !allowed.has(f));
    for (const f of extra) {
      failures.push(f.startsWith('models/') ? 'model file not named in data/models.json (it would not ship; set its file there or remove it): ' + f
        : 'extra file in a shipped folder: ' + f);
    }
    // index.html loads exactly the two three.js CDN URLs, our vendor file and the js files, in order
    if (exists('index.html')) {
      const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
      const tags = Array.from(html.matchAll(/<script\b[^>]*>/g)).map((m) => m[0]);
      const srcs = tags.map((tag) => (/\bsrc="([^"]+)"/.exec(tag) || [])[1]).filter(Boolean);
      const want = lib.THREE_CDN_URLS.concat(VENDOR, JS);
      if (srcs.join('\n') !== want.join('\n')) {
        const diff = [];
        for (let i = 0; i < Math.max(srcs.length, want.length); i++) if (srcs[i] !== want[i]) diff.push('#' + (i + 1) + ' ' + (srcs[i] || '(none)') + ' (expected ' + (want[i] || 'nothing') + ')');
        failures.push('index.html scripts differ from ARCHITECTURE 4 with the CDN decision: ' + diff.slice(0, 5).join('; '));
      }
      if (tags.some((tag) => /\bsrc=/.test(tag) && !/\bdefer\b/.test(tag))) failures.push('a script tag in index.html is not defer');
      for (const tag of tags) {
        const src = (/\bsrc="([^"]+)"/.exec(tag) || [])[1];
        if (src && lib.THREE_CDN[src] && !/\bcrossorigin="anonymous"/.test(tag)) failures.push('the CDN script tag for ' + src + ' lacks crossorigin="anonymous"');
      }
      for (const f of FIXTURES) if (html.indexOf(f) >= 0) failures.push('index.html references ' + f + ', a test fixture that does not ship (three.js loads from the CDN)');
    }
    for (const f of Object.keys(SHA256)) {
      if (!exists(f)) continue;
      const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex');
      if (h !== SHA256[f]) failures.push(f + ' sha256 ' + h + ', expected ' + SHA256[f]);
    }
    if (exists('vendor/gltf-emissive-strength.js') && exists('tools/blender/gltf-emissive-strength.js')) {
      const a = fs.readFileSync(path.join(root, 'vendor/gltf-emissive-strength.js'));
      const b = fs.readFileSync(path.join(root, 'tools/blender/gltf-emissive-strength.js'));
      if (!a.equals(b)) failures.push('vendor/gltf-emissive-strength.js is not a byte copy of tools/blender/gltf-emissive-strength.js');
    }
    // FIXTURES are hashed above through SHA256; they are not counted in the shipped bytes
    // the game stays within its 12 MB; the trailer (watched on request, never loaded by play) has its own 20 MB
    const isTrailer = (f) => f.startsWith('trailer/');
    const size = (f) => fs.statSync(path.join(root, f)).size;
    const bytes = shipped.filter((f) => exists(f) && !isTrailer(f)).reduce((n, f) => n + size(f), 0);
    const trailerBytes = shipped.filter((f) => exists(f) && isTrailer(f)).reduce((n, f) => n + size(f), 0);
    if (bytes > MAX_BYTES) failures.push('shipped game total ' + bytes + ' B is over 12 MB');
    if (trailerBytes > 20 * 1024 * 1024) failures.push('trailer files ' + trailerBytes + ' B are over 20 MB');
    return { failures, notes: { files: shipped.length, present: shipped.filter(exists).length, bytes, trailerBytes, models: models.length } };
  },
};
