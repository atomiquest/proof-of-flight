# tools/blender: asset pipeline (Blender 4.0 → glTF → Three.js r128)

Hero assets are modelled by Python scripts run in headless Blender, exported as one
self-contained `.gltf` each into `models/`, and checked on a turntable sheet rendered
with the same Three.js r128 + GLTFLoader the game uses.

```
tools/blender/
  lib.py                     helper library imported by every model script
  models/<asset>.py          one script per asset -> models/<asset>.gltf
  build.sh                   build + turntable one, several or all assets
  turntable.js               Playwright: 2x2 check sheet PNG + stats JSON line
  viewer.html                the page turntable.js renders (also usable interactively)
  gltf-emissive-strength.js  GLTFLoader r128 plugin for KHR_materials_emissive_strength
  previews/<asset>.png|json  latest check sheet and stats per asset
```

## Quick start

```bash
cd /home/user/repo-game
# 1. build: runs the script, writes models/test_crystal.gltf, prints [lib] stats + warnings
blender -b --factory-startup --python-exit-code 1 \
    --python tools/blender/models/test_crystal.py            # optional: -- <out.gltf>
# 2. check: 2x2 sheet (front, right, top, 3/4) + one JSON line on stdout (and in --json)
node tools/blender/turntable.js models/test_crystal.gltf tools/blender/previews/test_crystal.png \
    --json tools/blender/previews/test_crystal.json
# or both steps, for one or more assets (writes previews/<asset>.png and .json):
tools/blender/build.sh test_crystal        # tools/blender/build.sh --all
```

Always pass `--factory-startup` (no user prefs/startup file leak into the build) and
`--python-exit-code 1` (otherwise Blender exits 0 when the script raises).
Building an asset takes under a second; a turntable takes about a second.

Setup this relies on (already done in this container):

* Blender 4.0.2 from Ubuntu uses the system Python 3.12; its glTF exporter needs numpy:
  `apt-get install -y python3-numpy` (without it export fails with `No module named 'numpy'`).
* Node + Playwright + Chromium (`require('playwright')`); WebGL runs on SwiftShader.
* A local `three@0.128.0` for the turntable: `$THREE_DIR`, else
  `/tmp/claude-0/s/146648185122/scratchpad/three/node_modules/three`, else `require.resolve('three')`.
  If it is gone: `npm install --prefix <dir> three@0.128.0` and `export THREE_DIR=<dir>/node_modules/three`.
* lib targets Blender 4.0 (auto smooth is still a mesh property there). It has a fallback for
  4.1+, but only 4.0.2 is tested.
* Harmless log noise: `ERROR: Draco mesh compression is not available ...` (Draco is not used)
  and Python `SyntaxWarning`s from the exporter add-on.

## Conventions (the contract between asset scripts and the game)

### Units, axes, origin

| | Blender (authoring) | glTF / Three.js (game) |
|---|---|---|
| unit | 1 = 1 meter | 1 = 1 meter |
| up | +Z | +Y |
| asset front (nose, face, muzzle) | **+Y** | **−Z** |
| asset right | +X | +X |

* Model at real-world scale in meters; never bake an arbitrary scale to "fit". The game
  scales uniformly if it must.
* The exporter does the axis conversion; do not rotate the model to compensate.
* **Origin** (Blender world origin = glTF scene origin):
  * things that stand on the ground: center of the base, lowest point at y = 0;
  * things that fly or float (drones, ships, projectiles, hovering pickups): center of mass.
  Say which one in the script docstring and in the asset table below.
* In the game, to face a horizontal direction `(dx, dz)`: `obj.rotation.y = Math.atan2(-dx, -dz)`.
  `Object3D.lookAt()` points **+Z** at the target, so for these −Z-front assets use
  `obj.lookAt(obj.position.clone().multiplyScalar(2).sub(target))` (look at the mirrored point)
  or wrap the asset in a parent rotated by π around Y.

### Budgets

| kind | triangles | materials | draw calls (mesh nodes × their materials) |
|---|---|---|---|
| hero (player, boss, vehicle, landmark) | 3,000 – 12,000 | ≤ 4 | aim ≤ 8 |
| prop (pickup, crate, tree, debris) | 300 – 2,000 | ≤ 4 | aim ≤ 4 |

Triangles are counted after modifiers, as the game draws them (`[lib] exported ...` line
and the turntable JSON agree). `export_gltf(path, budget='hero')` (or `'prop'`) prints warnings when
outside the range. Embedded files cost roughly 60 bytes per triangle (test_crystal: 1,680 tris
→ 104 KB).

### Node names and animatable parts

* Object names are node names: lowercase `snake_case`, `[a-z0-9_]` only, unique.
  Three.js r128 removes `[ ] . : /` and turns spaces into `_`, so `rotor.001` would arrive as
  `rotor001`; `lib` warns about such names at export.
* Static geometry is joined into as few objects as possible (usually one, `body` or `base`)
  with `L.join()`.
* Anything the game moves is a **separate object made with `L.part(obj, name, pivot)`**, so
  its origin is the pivot and it keeps that location through `apply_all_transforms()`.
  Parts may be children of other parts (`L.parent()`); the game looks them up by name
  (`gltf.scene.getObjectByName('rotor')`), never by index.
* A node with **one material arrives in Three.js r128 as a `Mesh`**; with several materials it
  arrives as a **`Group` of meshes `<name>_1`, `<name>_2`, ...** (one per material), so
  `getObjectByName('base').material` is `undefined`. Moving or rotating a Group is fine; for
  anything that touches `.material` (glows) give the part a single material (lib warns for
  `glow*`) or `traverse()` it.
* Reserved names (exact name, or the prefix followed by `_something`):

| name | what the game does | pivot / axis (Three.js local axes) |
|---|---|---|
| `rotor` | spins | rotation axis = local +Y (Blender local +Z) |
| `wheel` | rolls | axle = local +X |
| `hatch`, `door`, `lid` | opens on a hinge | hinge line through the origin along local +X |
| `turret` | yaws | local +Y; put the barrel inside it |
| `barrel`, `gun` | pitches, recoils along +Z | local +X through the trunnion; muzzle toward −Z |
| `glow` | pulses `material.emissiveIntensity` and/or scale | origin at the glow's center |
| `thruster`, `flame` | flickers / scales with throttle | origin at the nozzle, exhaust toward +Z (back) |
| `socket_<what>` | empty (no geometry) made with `L.socket()`, marking an attachment/FX point: `socket_muzzle`, `socket_exhaust`, `socket_hand` | read its world position/orientation; its local −Z (Blender local +Y) points "out" |

  Rotate parts in the game around those local axes (`rotor.rotation.y += w * dt`). Keep a part's
  rest pose axis-aligned; pass `keep_rotation=True` to `part()` only when its axis must be tilted.
* Emissive parts that the game should pulse go in `glow*` objects. Meshes that share a glTF
  material share one Three.js material instance, so pulsing it pulses all of them (clone the
  material for independent control).

### Materials

* PBR metallic-roughness only, made with `L.pbr_material()`; no textures by default (small,
  stylized files). For color variation inside one material use vertex colors:
  `pbr_material(..., vertex_colors=True)` + `L.paint_vertex_colors(obj, color_or_fn)`.
* **At most 4 materials per asset**; name them for what they are (`hull`, `trim`, `glass`, `glow`).
* Colors: a hex string (`'#33ccff'`) is sRGB as a color picker shows it; a tuple of floats is
  linear (Blender-native). Hex is preferred.
* Emissive: `emissive='#ffaa33', emissive_strength=k`. The exporter writes the color × k. If no
  channel of that exceeds 1 it is all in `emissiveFactor` (`emissiveIntensity` 1 in Three.js;
  e.g. `'#404040'` at k = 2); otherwise the factor is divided by its largest channel, which is
  written as `KHR_materials_emissive_strength` (k for a fully saturated color like `'#3cecff'`).
  GLTFLoader r128 ignores that extension unless the game registers
  `THREE.GLTFEmissiveStrengthPlugin` (see below), which turns it into `emissiveIntensity`. So in
  the game read the start value from the loaded material instead of hard-coding k.
* Glow brightness under r128's ACES tone mapping (it pre-multiplies by 1/0.6): k ≈ 0.5–1 keeps
  the authored hue; at 1.5 it is already pastel (orange `#ff9a2e` → `#f6c862`, cyan `#3cecff` →
  nearly white `#b6eaec`); 2 or more reads as a white-hot core. Cyan/white hues wash out first.
  Bloom, if any, is the game's choice.
* Metals: the turntable (and probably the game) lights with a hemisphere + one directional light
  and no environment map, so `metallic` above ~0.6 renders dark. Use 0.3–0.6 with a brighter
  base color unless the game adds an environment map.
* Transparency: `alpha < 1` makes the material `alphaMode: BLEND` (Three.js: transparent,
  no depth write). Only for glass, crystal, shields; put it in its own material and keep
  opaque parts out of it.
* Single-sided (back-face culled) by default; `double_sided=True` only for thin cards
  (leaves, flags, cloth), and lib warns about it at export.

### Determinism

Same script + same Blender = byte-identical `.gltf` (the `GLTF_EXPORT` line prints a sha256
prefix). `reset_scene(seed)` seeds `random`; use `random.Random(seed)` for anything random,
never unseeded randomness or time.

### What `export_gltf()` writes

One `.gltf` JSON text file with every buffer (and image) embedded as a base64 data URI
(Blender 4.0's exporter dropped the embedded mode, so lib exports to a temp dir and inlines),
`+Y` up, modifiers applied, **only visible objects** (hide helpers and boolean cutters with
`obj.hide_set(True)`), no cameras, lights, custom properties or animations (pass
`animations=True` to export actions), UVs only when a material uses an image texture,
glTF 2.0 that passes the Khronos validator with no errors or warnings (socket empties add a
`NODE_EMPTY` info, as intended). It prints a summary line
`[lib] exported ...`, warnings (`[lib] WARNING: ...`) and one `GLTF_EXPORT {json}` line with
tris, verts, draw calls, node and material names, bounds (glTF axes), sha256 and warnings.
Because a validator-clean file can still be broken, export also checks the written geometry and
warns about triangles that face against their own normals (render dark or vanish), closed parts
that are inside out, and duplicate triangles lying on top of others (a mirror onto itself).

## lib.py reference

Import with `sys.dont_write_bytecode = True` (keeps `__pycache__` out of the repo), then
`sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))` and
`import lib as L` (see the top of `models/test_crystal.py` or the smaller `models/hex_tile.py`).
Lengths in meters, angles in degrees, locations/points in Blender world space (Z up, front +Y).

| function | does |
|---|---|
| `reset_scene(seed=0)` | empty the file, metric units, seed `random` |
| `output_path(name)` / `script_args()` | first arg after `--`, else `models/<name>.gltf` / args after `--` |
| `pbr_material(name, base_color, metallic, roughness, emissive=None, emissive_strength=1, alpha=1, vertex_colors=False, double_sided=False)` | glTF-safe Principled material |
| `set_material(obj, *mats)`, `add_material(obj, mat)`, `assign_faces(obj, mat, pred(center, normal))` | material slots / per-face materials |
| `paint_vertex_colors(obj, color or fn(pos, normal))` | fill the `Col` color attribute (COLOR_0) |
| `mesh_object(name, verts, faces, material, location)` | mesh from python lists |
| `bevel_box(name, size, location, rotation, bevel_width, segments, material, angle, origin='center')` | bevelled box with weighted normals: `segments=1` crisp chamfers, 2+ round bevels; the bevel is capped at 45 % of the thinnest side; `origin='bottom'` puts its bottom on `location` |
| `cylinder(name, radius, depth, segments, location, rotation, material, bevel_width, bevel_segments=2, origin='bottom', smooth=None)` | flat caps; `smooth=None` = round smooth sides when segments > 8, else a **flat-sided prism** (hex tile, hex nut, octagonal post) whose side edges get bevelled too; force with `smooth=True/False`. Corners start at +X, so 6 segments put a flat side at the front (`origin='center'` also works) |
| `lathe(name, [(r, z), ...], segments, location, material, smooth, angle, phase, cap, column_scale)` | revolve a profile (bottom → top; r = 0 is a pole). 6–8 segments = faceted prisms/gems |
| `ico_sphere(...)`, `uv_sphere(...)` | spheres |
| `curve_to_mesh(name, points, radius, radii, resolution, bevel_resolution, cyclic, kind='BEZIER', material, caps, smooth, angle=None)` | tube along a curve (`kind='POLY'` for straight segments) (cables, horns, claws, pipes), tapered by `radii`; shaded round with hard end caps |
| `bevel(obj, width, segments, angle, profile, harden)` | bevel modifier on edges sharper than `angle`; with segments ≥ 2 use a `shade_smooth` angle above edge angle / segments (60 for box edges), or the bevel shows a crease |
| `array(obj, count, offset, relative=True, merge, apply)` | linear array modifier along the object's **local** axes |
| `radial_array(obj, count, axis='Z', center)` | bake rotated copies around a world axis (bolts, blades) |
| `mirror(obj, axis='X', bisect, merge, about=None)` | add the mirrored half **now** (baked): across the object's own origin and local axes, or `about=<object>`'s, or `about=(x, y, z)`, a world point with world axes. `about=(0, 0, 0)` = the asset's center plane: model the +X half anywhere, get both halves |
| `socket(name, location, direction=(0, 1, 0), up=(0, 0, 1), parent=None)` | empty for an attachment/FX point (`socket_muzzle`); its Three.js local −Z points along `direction` (Blender world axes) |
| `shade_smooth(obj, angle=30, weighted=False)`, `shade_flat(obj)` | auto smooth by angle; weighted normals for hard-surface bevels. Pick an angle that no edge of the mesh has (never exactly 360/segments): lib warns when edges are within 0.25° of it, because float noise then decides hard vs soft |
| `triangulate(obj=None)` | triangulate modifier (keeps custom normals) on obj or all meshes |
| `apply_modifiers(obj)`, `join(objs, name)` | bake modifiers; join keeping each part's shading (children of joined objects are re-parented to the result) |
| `part(obj, name, pivot=None, keep_rotation=False)` | name an animatable part and put its origin on the pivot |
| `parent(child, parent)`, `set_origin(obj, point)`, `rename(obj, name)`, `duplicate(obj, name)`, `delete(obj)` | object utilities (`rename` refuses clashes instead of adding `.001`; `set_origin` bakes Mirror/Array/... first so nothing moves) |
| `apply_all_transforms(objects=None)` | bake rotation/scale/location into meshes; parts keep their pivot location, empties and curves keep their transform, objects left out stay put |
| `stats(objects=None)` | `{tris, verts, materials, objects: [...], bounds: {min, max, size}}` after modifiers, glTF axes |
| `check_budget(stats, kind)` | list of budget warnings, kind = `'hero'` or `'prop'` |
| `export_gltf(path, budget=None, animations=False, texcoords=None)` | write the `.gltf`, return the summary dict |

Order inside a script: `reset_scene()` → materials → parts (helpers above) → `join()` static
parts → `part()` animated ones (+ `parent()`, `socket()`) → `triangulate()` →
`apply_all_transforms()` → `export_gltf()`.

Modifiers (mirror, array, bevel) work in the object's local frame. lib bakes them the moment that
frame changes (`set_origin()`/`part()`, `join()`, `apply_all_transforms()`), so the export always
matches the scene as it was modelled at that point; only Weighted Normal and Triangulate stay live
until export. Rotating or moving an object after `array()` moves the whole row with it.

## How to add an asset

1. Copy `models/test_crystal.py` (or the smaller `models/hex_tile.py`) to `models/<asset>.py` (lowercase snake_case). Rewrite the
   docstring: kind (hero/prop), origin (base center or center of mass), what faces front, every
   node the game may use and its pivot, the materials.
2. Model with the helpers. Front faces Blender +Y, ground at z = 0, at most 4 materials,
   animated parts via `part()`, static parts joined.
3. `tools/blender/build.sh <asset>`. Fix every `[lib] WARNING`.
4. Look at `tools/blender/previews/<asset>.png` yourself:
   * FRONT shows the asset's face; RIGHT shows it facing right; the amber arrow in TOP points
     at the front; nothing is mirrored or lying on its side;
   * the white dot (origin) is at the base center (or the center of mass for flying things),
     the floor line touches the base and nothing pokes below it;
   * silhouette reads at a glance in every view, no holes, inverted or black faces;
   * tris and draw calls are in budget, the JSON line has `"errors":[]`.
5. Add a row to the asset table below.

## Turntable

```
node tools/blender/turntable.js <model.gltf> <out.png> [--size 512] [--no-shadow] [--no-helpers]
                                [--exposure 1.0] [--tonemap aces|none] [--json out.json] [--timeout 90]
```

* Serves `/home/user/repo-game` with `python3 -I -m http.server` on a free port, opens
  `tools/blender/viewer.html` in headless Chromium (SwiftShader WebGL, deviceScaleFactor 1) and
  answers the three CDN URLs the game uses
  (`cdnjs .../three.js/r128/three.min.js`, `jsdelivr .../three@0.128.0/examples/js/loaders/GLTFLoader.js`,
  and `.../controls/OrbitControls.js`) from the local three@0.128.0. Any other external
  request is blocked and reported. Models outside the repo are served too (with sibling files).
* Sheet (2×cell square, default 1024×1024): FRONT (looking at the −Z face), RIGHT (+X side,
  front points right), TOP (front points up) – orthographic, framed to the model – and a 3/4
  perspective view from front-right-above.
* Lighting: one hemisphere light + one directional key light up-left of each view's camera,
  soft shadow on an invisible floor (4096² map fitted to the model, so thin ledges cast clean
  shadow lines), ACES tone mapping, sRGB output. No environment map.
* Helpers: floor grid (cell size printed, e.g. `grid 0.1 m`) at y = min(0, model bottom), red
  X and blue Z axis lines through the origin, amber arrow on the floor in front of the asset
  pointing −Z, and in the orthographic views an origin gizmo drawn on top (X red, Y green,
  Z blue, white dot = origin).
* stdout: one JSON line — `ok`, `file`, `triangles`, `vertices`, `drawCalls`, `nodes` (node
  names as Three.js sees them), `hierarchy` (`parent/child` paths), `parts` (per node: type,
  position relative to its parent node, tris, materials), `materials` (sRGB hex color/emissive, metalness, roughness,
  emissiveIntensity, opacity, transparent, side, vertexColors), `bounds` (min/max/size/center,
  meters, Three.js axes), `extensionsUsed`, `grid`, `png`, `errors`, `warnings`. Notes go to stderr.
* Errors = console errors, page errors, failed or blocked requests, HTTP ≥ 400, loader errors.
  Exit code 0 = clean, 2 = errors (PNG and JSON still written), 1 = could not run.
* Interactive: serve the repo and open
  `tools/blender/viewer.html?model=/models/<asset>.gltf&mode=orbit` (needs CDN access).

## Using the assets in the game (Three.js r128)

```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>
<script src="tools/blender/gltf-emissive-strength.js"></script>  <!-- or paste its 20 lines inline -->
<script>
renderer.outputEncoding = THREE.sRGBEncoding;          // what the turntable uses
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const loader = new THREE.GLTFLoader();
loader.register((parser) => new THREE.GLTFEmissiveStrengthPlugin(parser));
loader.load('models/test_crystal.gltf', (gltf) => {
  const pickup = gltf.scene;                           // Group; origin = asset origin
  const crystal = pickup.getObjectByName('crystal');   // spin/bob pivot (pedestal top)
  const glow = pickup.getObjectByName('glow');         // emissive core, child of crystal (a Mesh: one material)
  const glowBase = glow.material.emissiveIntensity;    // 2.5 from the file (1 if the plugin is missing)
  scene.add(pickup);
  // per frame: crystal.rotation.y += dt; glow.material.emissiveIntensity = glowBase * (0.8 + 0.2 * Math.sin(4 * t));
});
// A .gltf is plain JSON with embedded buffers, so a single-file build can inline it:
// loader.parse(JSON.stringify(inlinedGltfObject), '', onLoad, onError);
// More copies: pickup.clone() shares geometry and materials (clone a material to vary it).
</script>
```

## Assets

| asset | script | kind | tris | draws | origin | animatable nodes | notes |
|---|---|---|---|---|---|---|---|
| test_crystal | `models/test_crystal.py` | prop | 1,680 | 4 | base center, ground | `crystal` (pivot at pedestal top, spin/bob), `glow` (child of crystal, core center, pulse) | pipeline test: stone + gold pedestal with front plaque and claws, translucent shard cluster, emissive core |
| hex_tile | `models/hex_tile.py` | prop | 1,012 | 3 | base center, ground | `glow` (child of tile, rune plate center on the top face, pulse), `socket_top` (0.25 m above the rune, −Z up) | second pipeline test / small template: bevelled hex prism slab, metal rim with 6 bolts, mirrored side grips, front arrow, orange rune (emissive 1.5) |
| glider | `models/glider.py` | hero | 3,968 | 8 | center of mass | `flap_l`, `flap_r` (hinge pivots, local X), `tail` (hinge, local X), `glow_cursor` (blink), `thruster` (nozzle, scale with boost) | standard, clones (2); tint accent: gun; load core; sockets `socket_trail_r`, `socket_trail_l`, `socket_muzzle`, `socket_badge` |
| glider_compact | `models/glider_compact.py` | prop | 1,168 | 4 | center of mass | `glow_core` (pulse) | standard, instanced (32); tint glow: set; load I; sockets `socket_trail`; variant glass: paper glass, chip glass |
| bug | `models/bug.py` | prop | 1,480 | 6 | center of mass | `wing_l`, `wing_r` (spine hinge, local Z), `pupils` (look-at, local X/Y +-0.06 m) | lambert, instanced (96); tint shell: #ff3b5c; load core; sockets `socket_tether` |
| ring_gate | `models/ring_gate.py` | prop | 588 | 4 | center of mass | `glow` (instance colour), `notch` and `lock` (shown per instance) | standard, instanced (64); tint rim: set, notch: set, glow: set; load core; variant glass: rim glass, notch glass, hide ['glow'], maxInstances 32 |
| year_gate | `models/year_gate.py` | prop | 1,756 | 3 | base center, ground | `glow` (strip under the lintel) | standard, clones (8); tint frame: era; load core; sockets `socket_display`; variant word: frame paper |
| era_gate | `models/era_gate.py` | hero | 3,752 | 4 | base center, ground | `glow_l`, `glow_r` (pulse during the gate) | standard, clones (1); tint frame: era; load core; sockets `socket_banner` |
| vault_door | `models/vault_door.py` | hero | 3,720 | 5 | base center, ground | `swing` (left edge, local +Y, 0 to -100 deg), `spinner` (child of swing, local Z), `glow_seal` | standard, clones (1); tint glow: set; load IV; sockets `socket_print` |
| family_haskell | `models/family_haskell.py` | prop | 794 | 2 | base center, ground | none | lambert, instanced (8); tint body: language, glow: language; load I; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_scala | `models/family_scala.py` | prop | 1,113 | 2 | base center, ground | none | lambert, instanced (8); tint body: language, glow: language; load I; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_erlang | `models/family_erlang.py` | prop | 1,174 | 2 | base center, ground | `bubbles` (bob) | lambert, instanced (8); tint body: language, glow: language; load I; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_cfam | `models/family_cfam.py` | prop | 1,080 | 3 | base center, ground | `glow` (groove strips) | lambert, instanced (8); tint body: language, glow: language; load I; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_python | `models/family_python.py` | prop | 1,192 | 3 | base center, ground | `coil` (local +Y) | lambert, instanced (8); tint body: language, glow: language; load II; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_web | `models/family_web.py` | prop | 1,048 | 2 | base center, ground | `panels` (bob) | lambert, instanced (8); tint body: language, glow: language; load I; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_go | `models/family_go.py` | prop | 1,184 | 3 | base center, ground | `ring` (local Z), `glow` | lambert, instanced (8); tint body: language, glow: language; load II; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_rust | `models/family_rust.py` | prop | 1,126 | 4 | base center, ground | `gear` (hub, local Z), `glow` | lambert, instanced (8); tint body: language, glow: language; load II; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| family_cuda | `models/family_cuda.py` | prop | 1,168 | 2 | base center, ground | `glow` (instance colour) | lambert, instanced (8); tint body: language, glow: language; load III; sockets `socket_crest`, `socket_ring`; variant patched: badge true |
| family_tex | `models/family_tex.py` | prop | 1,040 | 3 | base center, ground | `page` (spine, local +Y flutter) | lambert, instanced (8); tint body: language, glow: language; load III; sockets `socket_crest`, `socket_ring`; variant patched: badge true |
| family_lean | `models/family_lean.py` | prop | 910 | 3 | base center, ground | `glow` (core pulse) | lambert, instanced (8); tint body: language; load IV; sockets `socket_crest`, `socket_ring`; variant mirror: body glass; variant patched: badge true |
| crest_lattice | `models/crest_lattice.py` | prop | 498 | 2 | base center, ground | `glow` (nodes) | lambert, instanced (8); tint body: crest; load I |
| crest_crystal | `models/crest_crystal.py` | prop | 338 | 2 | base center, ground | `glow` | lambert, instanced (8); tint body: crest; load I |
| crest_chip | `models/crest_chip.py` | prop | 392 | 2 | base center, ground | none | lambert, instanced (8); tint body: crest; load I |
| crest_paper | `models/crest_paper.py` | prop | 444 | 1 | base center, ground | none | lambert, instanced (8); tint body: crest; load I |
| crest_crate | `models/crest_crate.py` | prop | 452 | 2 | base center, ground | none | lambert, instanced (8); tint body: crest; load I |
| crest_rack | `models/crest_rack.py` | prop | 480 | 2 | base center, ground | `glow` (LED blink, instance colour) | lambert, instanced (8); tint body: crest, glow: set; load I |
| crest_lambda | `models/crest_lambda.py` | prop | 464 | 1 | base center, ground | none | lambert, instanced (8); tint body: crest; load I |
| crest_web | `models/crest_web.py` | prop | 436 | 2 | base center, ground | none | lambert, instanced (8); tint body: crest; load I |
| crest_neuron | `models/crest_neuron.py` | prop | 456 | 2 | base center, ground | `glow` | lambert, instanced (8); tint body: crest; load I |
| badge_plaque | `models/badge_plaque.py` | prop | 372 | 2 | base center, ground | none | lambert, instanced (8); tint none; load I; sockets `socket_display` |
| toaster | `models/toaster.py` | hero | 4,146 | 6 | base center, ground | `lever` (local Y slide), `toast_l`, `toast_r` (+Y pop), `glow_coils` | standard, clones (1); tint none; load II; sockets `socket_display`, `socket_crest` |
| loom_spool | `models/loom_spool.py` | prop | 1,674 | 3 | base center, ground | `rotor` (local +Y), `glow_thread` | lambert, instanced (40); tint none; load III; sockets `socket_thread` |
| crane | `models/crane.py` | hero | 3,272 | 6 | base center, ground | `turret` (local +Y), `trolley` (child, local Z), `hook` (child, local Y), `glow_lamp` | standard, clones (1); tint steel: era; load II; sockets `socket_banner`, `socket_hook` |
| turbine_leader | `models/turbine_leader.py` | hero | 3,780 | 3 | base center, ground | `rotor` (local +Y), `glow_core` | standard, clones (1); tint body: copper; load III; sockets `socket_emit`, `socket_crest` |
| bunker_mast | `models/bunker_mast.py` | hero | 3,719 | 4 | base center, ground | `rotor` (local +Y), `glow_beacon` (1 Hz blink) | standard, clones (1); tint none; load IV; sockets `socket_wave`, `socket_crest` |
| percolator_slab | `models/percolator_slab.py` | hero | 4,348 | 6 | base center, ground | `glow_knob` (pulse) | standard, clones (1); tint none; load IV; sockets `socket_face_tl`, `socket_face_br`, `socket_threads`, `socket_crest` |
| breadboard | `models/breadboard.py` | hero | 6,752 | 10 | base center, ground | `chip_cpu`, `chip_bank_a`, `chip_bank_b`, `chip_signer` (re-placed per tile), `glow_led` | standard, clones (3); tint none; load IV; sockets `socket_display` |
| keypad_gate | `models/keypad_gate.py` | prop | 898 | 3 | base center, ground | `glow_key` (moves to the lit key) | standard, clones (1); tint none; load IV; sockets `socket_key_00` to `socket_key_15` |
| vote_tower | `models/vote_tower.py` | prop | 352 | 4 | base center, ground | `block` (stretched in y), `glow` (seams, instance colour) | lambert, instanced (64); tint stone: set, glow: set; load III; sockets `socket_plate` |
| wall_a | `models/wall_a.py` | prop | 646 | 4 | base center, ground | `crack` (scaled in y 0 to 1), `glow_plaque` | standard, clones (1); tint none; load IV; sockets `socket_banner` |
| islet | `models/islet.py` | prop | 466 | 1 | top-surface center | none | lambert, instanced (12); tint rock: era; load core |
| dress_reef | `models/dress_reef.py` | prop | 586 | 2 | base center, ground | none | lambert, instanced (40); tint rock: era, coral: era; load I |
| dress_canyon | `models/dress_canyon.py` | prop | 666 | 2 | base center, ground | `glow` | lambert, instanced (30); tint rock: era; load II |
| dress_loom | `models/dress_loom.py` | prop | 590 | 3 | base center, ground | `glow_thread` (pulse) | lambert, instanced (40); tint none; load III |
| dress_coast | `models/dress_coast.py` | prop | 398 | 2 | base center, ground | `glow` (crystals) | lambert, instanced (30); tint rock: era; load IV |
