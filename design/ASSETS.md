# Proof of Flight: Blender asset list

Every model is built by a Python script, `tools/blender/models/<id>.py`, run in headless Blender 4.0.2 with `tools/blender/lib.py`. Each one exports a self-contained `models/<id>.gltf` and gets a turntable check sheet, as described in `tools/blender/README.md`. Read that README first. This file adds the game's own rules and the list of models.

Where the model is used is described in `GAME_DESIGN.md` (sections 6 to 9) and `ARCHITECTURE.md` (sections 10 and 16).

## 1. Rules every model follows

- **Scale, axes and origin:** use the README conventions without exception.
  - 1 unit = 1 m.
  - Authoring: Blender +Z is up and the front faces Blender +Y. That arrives in the game as front = -Z.
  - Origin at the base centre for anything that stands, and at the centre of mass for anything that flies or floats.
  - Model at the size given below. The game scales uniformly.
- **Budgets:** triangles stay inside the range given for each model. The whole set is about 59k triangles at the planned midpoints, roughly 3.7 MB of `.gltf`, at about 62 bytes per triangle. At most 4 materials per model. Aim for 8 draw calls or fewer per hero model and 4 or fewer per prop.
- **Materials:** PBR metallic-roughness from `L.pbr_material()`, and no textures.
  - **Metalness at most 0.55.** The game builds a PMREM environment on every quality tier, but the first frames render before it exists, and the turntable has none.
  - **Shading in the game** (column `shading` in section 11): `standard` models keep your PBR material. `lambert` models (families, crests, badge, islets, dressing, bug, loom_spool, vote_tower) are converted to MeshLambertMaterial on load, which keeps base colour, vertex colours, emissive and emissive strength and drops metalness and roughness. So for those, carry the look in colour and the vertex gradient, not in shine.
  - **Emissive:** `emissive_strength` k of 1.2 or less, and 0.9 or less for cyan or white hues. ACES tone mapping washes anything above about 2 toward white.
  - **The emissive plugin is required:** the game registers `THREE.GLTFEmissiveStrengthPlugin`, so k arrives as `emissiveIntensity`.
- **Tintable materials:** where a model is tinted by the game (language, crest, era), author that material with `base_color '#ffffff'` and `vertex_colors=True`. Paint the vertex colours as a two-stop vertical gradient from `#b8b8b8` at the lowest point to `#ffffff` at the top, with `L.paint_vertex_colors(obj, fn)`. The game sets the instance colour, which multiplies the base colour, so the gradient gives every landmark its two-stop shading.
- **Nodes:**
  - Lowercase `snake_case`.
  - Animated parts are made with `L.part()`, with the pivot as listed below.
  - **Every animated node, and every node whose material the game edits (glows, the breadboard's chip banks), carries exactly one material**, so it arrives as a `Mesh` and not a `Group`. Tints are applied per material name (section 11), so a static multi-material node such as the bug's `body` (shell plus belly) is fine.
  - Join the static geometry into `body` or `base`.
  - Use reserved names where they fit (`rotor` spins about local +Y, `glow*` pulses). For other moving parts, use the custom names and axes given below. Nothing in this list uses `door` or `hatch`.
- **Sockets:** an empty made with `L.socket()` marks where the game attaches something: `socket_crest` (where the function crest sits, always on top), `socket_ring` (where the ring tether starts), `socket_display` (where the game draws a canvas texture or seven-segment digits; its -Z faces the viewer) and `socket_banner` (a text label).
- **Logos:** never model a logo or brand mark. That rules out the Rust "R" gear, the Haskell bind bars, Scala's three red curls, the Python snakes, the Go gopher, the Lean lettering, the Solana bars or gradient, and the GitHub octocat. The shapes below are generic on purpose.
- **Painterly look:** few confident shapes, flat or bevelled large planes, chunky silhouettes that read at 50 m. No greebles under 0.2 m except on hero props seen up close (the breadboard and toaster).
- **QA:** call `L.export_gltf(path, budget=<kind>)` with the kind of section 11 (`'hero'` is 3,000 to 12,000 triangles, `'prop'` 300 to 2,000; every range below sits inside its kind), run `tools/blender/build.sh <id>` and look at `previews/<id>.png` against the README checklist. There must be no `[lib] WARNING` lines, `"errors": []`, and triangles in budget. Do not edit `tools/blender/README.md` or `data/models.json` (WORLD owns both). Put everything the WORLD owner needs in the script docstring: kind, origin, front, nodes with pivots and axes, materials, and the triangle count.

## 2. Palette for modellers (sRGB hex)

| use | hex |
|---|---|
| glider paper / trim / cursor glow | `#f5f3ee` / `#3a3632` / `#fff6d8` |
| bug shell (tinted by the game; author white) / belly / eye white / pupil | `#ff3b5c` / `#9b2236` / `#fbf7ee` / `#1d1a18` |
| star gold, QED gold | `#ffd24a` |
| copper (patched forks, threads, Rust) / walnut | `#c98d62`, `#dea584` / `#6b4a35` |
| mirror glass (the game swaps it in) | `#dfeef0` at α 0.32 |
| proof teal / seal cyan | `#4fb3bf` / `#7fe0d8` |
| percolator slab body / crown glass / Aristotle / Kani / local rule / open | `#3b2a22` / `#d9c7a8` / `#f2c14e` / `#5fb3a8` / `#ece4d2` / `#4a3a30` |
| breadboard white / board shadow / chip black / pins / wire red, blue, yellow | `#f1eee6` / `#cfc8b8` / `#2f3437` / `#d8c9a8` / `#d9534f`, `#3f7fbf`, `#e7c34a` |
| seven-segment lit / unlit | `#ff6a5a` / `#3a1d1a` |
| Reef rock / Canyon rock / Loom spruce / Coast rock | `#c99a72` to `#7d5a45` / `#a9573f` to `#5e2d24` / `#2b5049` / `#8d7a6c` |
| toaster chrome / bakelite / coil glow / toast | `#d9dde0` / `#7a3b2e` / `#ff8a3d` / `#d9a05b` |

## 3. Batches

| batch | models | kind of work | needed by |
|---|---|---|---|
| **M1 player and enemy** | glider, glider_compact, bug | organic-ish hero and prop with animated parts | M1 milestone (core) |
| **M2 gates** | ring_gate, year_gate, era_gate, vault_door | hard-surface arches and frames with sockets and glow strips | core |
| **M3 families I** | family_haskell, family_scala, family_erlang, family_cfam, family_python, family_web | stylised landmark props, tintable | era I |
| **M4 families II** | family_go, family_rust, family_cuda, family_tex, family_lean | stylised landmark props, tintable | eras II to IV |
| **M5 crests and badge** | crest_lattice, crest_crystal, crest_chip, crest_paper, crest_crate, crest_rack, crest_lambda, crest_web, crest_neuron, badge_plaque | small emblems of 300 to 500 tris each | era I |
| **M6 early hero props** | toaster, loom_spool, crane, turbine_leader | hero props, mechanical, animated | eras II and III |
| **M7 late hero props** | bunker_mast, percolator_slab, breadboard, keypad_gate, vote_tower, wall_a | hero props, large and readable | eras III and IV |
| **M8 dressing** | islet, dress_reef, dress_canyon, dress_loom, dress_coast | low-poly instanced scenery, tintable | era I first |

Each batch can be modelled independently of the others, in the order listed inside it.

## 4. M1: player and enemy

Every file is `models/<id>.gltf`, built by `tools/blender/models/<id>.py`. The tables below give the id in their heading.

### glider (hero)
| field | value |
|---|---|
| file | `models/glider.gltf` |
| purpose | The player: a paper-white glider whose nose is a blinking text cursor, the player as a commit moving down history. |
| inspiration | A paper plane folded from a page (aeyakovenko.github.io's notes and the TeX papers), nosed with a terminal cursor. The tribute is to the repos' work, not a brand. |
| size | wingspan 2.6 m (X), height 0.55 m (Y), length 2.1 m (Z) |
| origin / front | centre of mass / nose to -Z |
| triangles | 3,500 to 5,000 |
| materials | `paper` `#f5f3ee`, metal 0, rough 0.55, vertex colours `#e2ddd2` underside to `#ffffff` top. `trim` `#3a3632`, metal 0.2, rough 0.45 (fold lines and spar). `accent` `#ffffff`, rough 0.4, tinted by the game to the gun family colour (a stripe along each wing's leading edge). `glow` `#fff6d8` emissive `#fff6d8`, k 0.9. |
| nodes | `body` (paper and trim, static). `glow_cursor`: a 0.10 × 0.22 × 0.06 m block at the nose tip, one material, blinks at 1.6 Hz. `flap_l`, `flap_r`: ailerons, pivot at each hinge, rotate about local X ±25°. `tail`: elevator, pivot at the hinge, local X ±20°. `thruster`: a faint glow at the tail, origin at the nozzle, scaled 1 to 1.8 with boost (`glow` material). `accent`: one material, tinted. `socket_trail_l` and `socket_trail_r` at the wingtips. `socket_muzzle` at the nose. `socket_badge` on top, for the compact counter label. |
| game use | One instance, plus a ghost clone made translucent (`opacity 0.35`). Bank and pitch rotate the root. Not instanced. |
| fallback | A procgen dart: 6 triangles of paper, a box cursor, two thin flap boxes and a tail box, with the same node names. |

### glider_compact (prop)
| field | value |
|---|---|
| file | `models/glider_compact.gltf` |
| purpose | The glider after lean-svm compiles it to "352 B": smaller and denser. |
| inspiration | lean-svm's Noop program, 352 bytes against 1,136 bytes of Rust: a chip-like dart with a bytecode stripe. |
| size | span 1.5 m, height 0.35 m, length 1.3 m |
| origin / front | centre of mass / -Z |
| triangles | 600 to 1,200 |
| materials | `paper` as the glider. `chip` `#2f3437`, metal 0.35, rough 0.4. `glow` proof teal `#4fb3bf` emissive k 0.8 (the stripe). |
| nodes | `body`, `glow_core` (the stripe, pulses), `socket_trail`. |
| game use | Swapped in at lean-svm +15 s (a 0.4 s scale crossfade), one clone. Companions (distcc's ghost gliders, the whitepaper's Spools, mcp's proposers, percolator-cli's 23 keepers) are an instanced set of up to 32 scaled copies from era I on, which is why it loads with era I. |
| fallback | A procgen flat hexagonal dart with a teal stripe box. |

### bug (prop): the enemy
| field | value |
|---|---|
| file | `models/bug.gltf` |
| purpose | The software bug: a googly-eyed beetle built for squash and stretch. Hundreds per run, about 40 on screen. |
| inspiration | A literal bug: shell, wing cases and big googly eyes. Friendly and readable, never gross. |
| size | 1.2 m long (Z), 1.0 m wide, 0.8 m tall (round, chunky) |
| origin / front | centre of mass / eyes to -Z |
| triangles | 900 to 1,500 |
| materials | `shell` `#ffffff`, vertex gradient `#b8b8b8` to `#ffffff`, rough 0.35 (the game tints it `#ff3b5c`, or `#c2183a` for exploits). `belly` `#9b2236`, rough 0.6. `eye` `#fbf7ee`, rough 0.25. `pupil` `#1d1a18`, rough 0.3. |
| nodes | `body` (shell dome, belly, short legs and antennae joined; static; 2 materials, so it arrives as a group of 2 meshes). `wing_l` and `wing_r`: the wing-case halves, `shell` material, pivot at the hinge on the spine, flap about local Z ±35° at 8 Hz when flying. `eyes`: both eyeballs, one `eye` material, static, big (0.36 m each), on the front top. `pupils`: both pupils as one mesh, one `pupil` material, 0.02 m in front of the eye surface. The game moves this node within ±0.06 m in local X and Y to look at the player. `socket_tether` at the tail. |
| game use | Instanced: one InstancedMesh per primitive (body ×2, wing_l, wing_r, eyes, pupils), 6 draw calls for up to 96 bugs. Squash and stretch through per-instance scale: y 0.6 to 1.3, with x and z at 1/√y. Armoured bugs scale 1.25 with a darker tint `#d0304e`. EvilMatcher scales 2.4 with 8 glow plates added by procgen. |
| fallback | A procgen icosphere shell (subdivision 1), two flattened half-sphere wings, two white spheres and two dark discs, with the same node names. |

## 5. M2: gates

### ring_gate (prop)
| field | value |
|---|---|
| file | `models/ring_gate.gltf` |
| purpose | The commit ring that every repo has. The game scales it uniformly to the ring radius R (1.6 to 4.5 m). |
| inspiration | A commit as a hoop you pass through. The notched variant is the language ring that changes your gun. |
| size | outer radius 1.0 m, tube 0.07 m, facing ±Z (the ring plane is XY) |
| origin / front | centre / ring plane faces -Z |
| triangles | 300 to 600 |
| materials | `rim` `#ffffff`, metal 0.2, rough 0.35 (tinted to the language colour, copper, white or glass). `glow` `#ffffff`, emissive `#ffffff` k 0.7 (the inner thin band; the game sets its colour). `notch` same as `rim`. `lock` `#f5f3ee`, rough 0.5. |
| nodes | `rim`. `glow`: the inner band, 0.03 m inside the rim. `notch`: 8 small teeth on the outer edge, toggled visible for language rings. `lock`: a padlock 0.25 m tall at the top inside, shown while stunned. |
| game use | Instanced per primitive, up to 64 rings. Scale = R. Language rings show `notch`; plain, copper and glass rings hide it per instance. Glass rings are a separate `variant: 'glass'` set (the shared glass material on `rim`) that hides `glow` and shows procgen `ringDash()` (12 short arcs) in its place, so "dashed" is a shape cue and not only a colour. No extra model. |
| fallback | `THREE.TorusGeometry(1, 0.07, 8, 48)` with 8 box notches, a torus glow at radius 0.96, and a box padlock. |

### year_gate (prop)
| field | value |
|---|---|
| file | `models/year_gate.gltf` |
| purpose | The arch over the road at every new year, showing the year in seven-segment digits. It is reused, tinted paper, for the 8 bio word gates at the tip. |
| inspiration | dts02-6502-signer's seven-segment display, scaled up to a gantry. |
| size | 22 m wide (X), 15 m tall (Y), 1.6 m deep. The opening is 18 × 12.5 m, clearing the corridor (x ±8, y 1 to 11). |
| origin / front | base centre on the road / -Z |
| triangles | 1,000 to 1,800 |
| materials | `frame` `#ffffff`, vertex gradient, rough 0.6 (tinted to the era road rail colour, or paper for word gates). `panel` `#2b2826`, rough 0.7 (the display backing on the lintel). `glow` `#fff3cf` emissive k 0.6 (a thin strip under the lintel). |
| nodes | `body` (frame and panel), `glow`, and `socket_display` (the lintel face centre; the game draws 4 digits or a word there, 12 m × 3 m). |
| game use | A pool of 8 clones sharing geometry: year gates need 2 at a time, but the 8 bio word gates at the tip stand 47 m apart and are on screen together. Word gates use the same model with `frame` tinted `#f5f3ee` and a word label. |
| fallback | A box-arch from 3 bevelled boxes and a dark panel box. |

### era_gate (hero)
| field | value |
|---|---|
| file | `models/era_gate.gltf` |
| purpose | The checkpoint between eras, where pips refill and the era name shows. |
| inspiration | A loom's breast beam and warp frame, so the gates read as one structure across eras. Tinted per era. |
| size | 30 m wide, 22 m tall, 4 m deep. The opening is 20 × 14 m. |
| origin / front | base centre / -Z |
| triangles | 3,000 to 4,000 |
| materials | `frame` `#ffffff`, vertex gradient (tinted to the incoming era's rail colour). `beam` `#6b4a35`, rough 0.7 (the walnut crossbeams). `glow` `#fff3cf` emissive k 0.8 (two vertical light bars). |
| nodes | `body`. `glow_l` and `glow_r`: the bars, one material each, pulsing during the 3 s gate. `socket_banner`: the top centre, where the era name and years go (16 m wide). |
| game use | One instance, moved to each gate. |
| fallback | A bevelled box-arch with two emissive bars. |

### vault_door (hero)
| field | value |
|---|---|
| file | `models/vault_door.gltf` |
| purpose | percolator-rattle's final vault, flanked by 13 pods the game places. It opens gold for a clean run, or on a warm warning light otherwise. |
| inspiration | percolator-rattle's proved withdrawal queue that "pays only the receipt's owner, never twice". A round bank-vault door in proof-paper and brass. |
| size | frame 20 m wide × 16 m tall × 3 m deep; door diameter 12 m |
| origin / front | base centre / -Z |
| triangles | 3,000 to 4,000 |
| materials | `frame` `#e9e2d2`, rough 0.6. `steel` `#b9b2a6`, metal 0.5, rough 0.35. `brass` `#c9a25a`, metal 0.55, rough 0.3. `glow` `#ffd24a` emissive k 0.8; the game recolours it to `#fff1c1` when the run has warnings. |
| nodes | `body` (frame). `swing`: the door leaf, pivot on its left vertical edge, rotates about local +Y from 0 to -100°. `spinner`: the vault wheel, a child of `swing`, rotates about local Z. `glow_seal`: a ring light around the opening. `socket_print`: in front of the door at eye height. |
| game use | One instance at percolator-rattle's slot. The 13 pods are procgen capsules (`#e9e2d2`, mirrored 6 + 7). |
| fallback | A box frame, a cylinder door on a pivot group, a torus wheel and a torus glow. |

## 6. M3 and M4: language family landmarks (props, tintable, instanced)

**Common to all families:**

| field | value |
|---|---|
| size | about 10 m tall, footprint at most 12 × 8 m |
| origin / front | base centre / its best face to -Z (the game turns it to face the approaching player) |
| triangles | 500 to 1,200 |
| materials | `body` `#ffffff` with the vertex gradient, rough 0.65; the game sets the instance colour to the lifted language colour, or swaps in glass for mirror forks. Optionally `glow` `#ffffff` emissive k 0.5 (accent lights, also tinted). Optionally `dark` `#2b2826`, rough 0.8 (recesses). At most 3. |
| sockets | `socket_crest` (top) and `socket_ring` (the side facing the road) |
| game use | One InstancedMesh per primitive. Max 8 live instances of each family. The game scales by 1 + 0.18·log2(1 + stars) uniformly, then y by 0.8 + 0.06·log2(1 + c), where c is the repo's `moteCommits` (its default-branch commits for originals, his for patched forks, 0 for mirrors). Each stands on an `islet`, 16 to 24 m from the road centre (GAME_DESIGN 7.1). |
| fallback | A procgen shape of the same silhouette, built from primitives (given per family below). |

| id (batch) | shape | inspiration | animated nodes (axis) | fallback |
|---|---|---|---|---|
| `family_haskell` (M3) | A rock islet top with a tall λ glyph whose long stroke arches over, so the ring hangs inside the arch. The λ is a plain Greek letter, with no Haskell bind bars. | Haskell is lambda calculus. aws, rbm, haste-compiler, options, corrode. | none | Two bevelled boxes in a λ, on a cone |
| `family_scala` (M3) | A slim column wrapped by a spiral stair ramp (two turns), with a small landing on top. | "scala" means staircase in Italian. Not Scala's stacked-curl logo. | none | A cylinder plus a helix of 24 box steps |
| `family_erlang` (M3) | Five spheres of graded sizes (0.8 to 2.6 m) clustered on a curved stem, like processes budding off a supervisor. | Erlang's actor processes. erlang99, gen_socket. | `bubbles` (all spheres in one mesh) bob up and down 0.3 m | Icospheres on a cylinder |
| `family_cfam` (M3) | A tall monolith slab (4 × 12 × 2 m) with 6 deep horizontal grooves and a bevelled top. | C as bedrock: prep, distcc, toaster, mesos (C++), dcos-erlang-bootstrap (Makefile). | `glow`: groove light strips pulse slowly | A box with inset dark boxes |
| `family_python` (M3) | A standing coil spring (5 turns, 3 m radius) on a round base. Not snakes. | A coil (Python). dcos, weight-loss, keras-rl, bips, dts02-6502-signer, percolator-rattle. | `coil` spins about local +Y at 10°/s (use `L.part` with keep_rotation off; the game rotates `.rotation.y`) | A tube along a helix |
| `family_web` (M3) | Three floating browser-window panels (title bar with 3 dots, a content block), staggered in depth on a thin mast. | Web front ends: solar, slack-invite-automation, demo-dapp, example-helloworld, percolator-cli (TS), aeyakovenko.github.io (HTML). | `panels` bob ±0.25 m | Thin boxes on a cylinder mast |
| `family_go` (M4) | A thick ring portal (outer diameter 10 m), standing, with 4 small relay pods on its rim. | A tunnel, or channel, for websocket's relay hub. | `ring` (the ring with its pods) rotates about local Z at 15°/s | A torus with 4 boxes |
| `family_rust` (M4) | A chunky gear (12 rounded teeth, 4 open spokes, 9 m diameter, 1.6 m thick) standing on edge on a low plinth, its face toward -Z. No letter in the hub. | Oxidised copper, rust, for systems code. The 22 Rust repos, told apart by their crests. | `gear` rotates about local Z at 12°/s (pivot at the hub) | A cylinder with 12 box teeth |
| `family_cuda` (M4) | A thread-grid tower: a 4 × 4 grid of thin pillars, 11 m tall, with 3 levels of cross-bars, lit nodes at the crossings. | CUDA thread grids (solana-perf-libs: up to 8 GPUs, 64 threads per block). loom-1, solana-perf-libs. | `glow`: the crossing nodes pulse in a wave (instance colour on one material) | 16 box pillars and bars |
| `family_tex` (M4) | A giant page (6 × 9 m) on a slanted stand, its top corner curled, with ruled lines as grooves. | LaTeX pages: whitepaper, bunker_coin. | `page`: the sheet, pivot at the spine (left edge), flutters about local +Y ±6° | A thin box on a box stand |
| `family_lean` (M4) | Three faceted hexagonal crystals (heights 10, 7, 5 m) from a rock base, with a soft inner core. | Proofs crystallising: 3sat, open-math-agents, percolator-lean, lean-svm. | `glow`: the inner core, one material, pulses (use proof teal by default) | Three `lathe` hexagonal prisms with points |

`family_none` (svm-antt, solana-improvement-documents, tcp_metrics) stays **procedural**: an unlit wireframe box (EdgesGeometry, 6 × 9 × 4 m) in `#9aa3a8`, with a blinking cursor block inside for tcp_metrics.

## 7. M5: function crests and the commit badge (props, instanced)

**Common to all crests:**

| field | value |
|---|---|
| size | about 2.0 m (they sit on `socket_crest`, scaled with the landmark) |
| origin / front | base centre (the mount point) / -Z |
| triangles | 300 to 500 |
| materials | `body` `#ffffff` with the vertex gradient, tinted per instance to the crest colour (GAME_DESIGN 7.2). Optionally `accent` (a fixed colour as listed). Optionally `glow`. At most 3. |
| game use | One InstancedMesh per crest per primitive. Max 8 live each. |
| fallback | The primitive version described per crest. |

| id | shape | stands for | accent / glow | animated |
|---|---|---|---|---|
| `crest_lattice` | A 3 × 3 × 3 node lattice cube (spheres joined by struts), 1.6 m | the percolator cluster: risk-engine lattice and slab cells | nodes `#f2c14e` (accent) | `glow`: the node spheres, k 0.6 |
| `crest_crystal` | One faceted gem on a short collar | proofs (lean-svm, svm-antt, open-math-agents, 3sat) | glow `#7cc9cc` k 0.7 | `glow` pulses |
| `crest_chip` | A DIP chip (1.8 × 0.3 × 1.0 m) with 8 pins a side, notch at the front | VMs, JITs, GPUs (sbpf, lean-svm-jit, sputnikvm, solana-perf-libs, loom-1, solana) | pins `#d8c9a8` | none |
| `crest_paper` | A curled sheet with 3 ruled lines, standing | papers, specs, proposals, the homepage | none | none |
| `crest_crate` | A bevelled crate with two bands | serialisers, stores, memory (bincode, recycler, bv-rs, appendvec, rust-brotli, token-omnibus) | bands `#6b4a35` | none |
| `crest_rack` | A mini server rack, 4 units, with an LED strip | clusters, consensus, build and test (mesos, dcos, toaster, tower_sim, turbine, mcp, rayoff and more) | LED glow `#ffd24a` k 0.8 | `glow` blinks per unit (the game uses instance colour) |
| `crest_lambda` | A thick λ glyph block on a base | drills and compilers (haste-compiler, scala, scala-99, erlang99, prep, options, corrode) | none | none |
| `crest_web` | A window frame with a cursor arrow | apps and clients (aws, solar, scoogle, websocket and more) | cursor `#fbf7ee` | none |
| `crest_neuron` | A sphere node with 3 curved dendrites | ML (rbm, keras-rl, weight-loss) | glow `#e2a8c8` k 0.6 | `glow` pulses |

### badge_plaque (prop)
| field | value |
|---|---|
| file | `models/badge_plaque.gltf` |
| purpose | The commit badge on patched forks, showing his commit count. |
| inspiration | A cast copper plaque: the commits he added to someone else's repo. |
| size | 3.2 × 1.4 × 0.25 m, with rounded corners and a raised border |
| origin / front | base centre / -Z face carries the text |
| triangles | 300 to 400 |
| materials | `copper` `#c98d62`, metal 0.55, rough 0.35. `face` `#3a2a20`, rough 0.6. |
| nodes | `body` and `socket_display` (the face centre; the game draws "409/436" and similar text) |
| game use | Instanced, max 8. Mounted at the landmark's `socket_ring` side. |
| fallback | A bevelled box with a dark inset box. |

## 8. M6 and M7: hero set-piece props

### toaster (hero, M6), for toaster
| field | value |
|---|---|
| purpose | The failure-injection gauntlet's landmark. It pops toast at every door and shows the coverage meter. |
| inspiration | The repo's name and its README's "Incremental failure injection in C": a retro two-slot chrome toaster, giant. |
| size | 9 m wide, 7 m tall, 5 m deep |
| origin / front | base centre / the slots' long side to -Z |
| triangles | 3,000 to 4,500 |
| materials | `chrome` `#d9dde0`, metal 0.55, rough 0.25. `bakelite` `#7a3b2e`, rough 0.5 (feet, lever knob, dial). `toast` `#d9a05b`, rough 0.8, with a vertex gradient to a crust of `#a8672f`. `glow` `#ff8a3d` emissive k 1.0 (the coils seen in the slots). |
| nodes | `body`. `lever`: slides along local Y between 0 and -1.2 m, pivot at its top. `toast_l` and `toast_r`: pop along +Y by 2.5 m and drop back. `glow_coils`. `socket_display`: the side panel where the coverage meter is drawn. `socket_crest`: top. |
| game use | One instance at toaster +9 s, 18 m right. It replaces the family landmark. |
| fallback | A rounded box, two dark slot boxes, two toast boxes and an orange emissive box. |

### loom_spool (prop, M6), for loom-1
| field | value |
|---|---|
| purpose | The giant spools of copper thread that the clock wakes from. Twelve stand along loom-1's slot. |
| inspiration | The whitepaper's Loom and Spool roles ("Spool nodes re-execute transactions"), and loom-1's woven Proof of History. |
| size | diameter 6 m, height 9 m |
| origin / front | base centre / symmetric |
| triangles | 1,000 to 1,800 |
| materials | `wood` `#6b4a35`, rough 0.7 (the flanges and core). `thread` `#c98d62`, metal 0.45, rough 0.4 (the winding). `glow` `#c47a45` emissive k 0.8 (a thin thread line leaving the top). |
| nodes | `body` (the flanges). `rotor`: the thread barrel, spinning about local +Y. `glow_thread`. `socket_thread`: the top, where the game starts the warp-thread line. |
| game use | Instanced (12), with no tint. Also used as Loom-era dressing at 0.5 scale. |
| fallback | Two cylinder flanges and a cylinder barrel. |

### crane (hero, M6), for dcos-erlang-bootstrap
| field | value |
|---|---|
| purpose | The scaffolding crane that hoists tcp_metrics' empty frame. |
| inspiration | dcos-erlang-bootstrap is a one-commit build skeleton (Makefile, CI recipe, bundled rebar3) whose Makefile names tcp_metrics as PACKAGE: scaffolding for a building that stays empty. |
| size | tower 24 m tall, jib 18 m long |
| origin / front | base centre / the jib points to -Z at rest |
| triangles | 3,000 to 4,000 |
| materials | `steel` `#ffffff`, vertex gradient (tinted to the Canyon rail `#f4e3d0`). `dark` `#3a3632`, rough 0.6. `glow` `#ffd24a` emissive k 0.8 (the warning lamp). |
| nodes | `base` (lattice tower). `turret`: the slewing top with jib and counter-jib, yaws about local +Y. `trolley`: a child of `turret`, slides along local Z between -3 and -16 m. `hook`: a child of `trolley`, moves along local Y between -1 and -14 m. `glow_lamp`. `socket_hook`: where the game hangs the frame. `socket_banner`: a sign on the jib reading the PACKAGE label and "urilib". |
| game use | One instance. It hoists the procgen hollow frame (tcp_metrics) from the hook. |
| fallback | A box-lattice tower, a turret group of boxes, and line plus box hook. |

### turbine_leader (hero, M6), for turbine
| field | value |
|---|---|
| purpose | The block leader that fires 64 shreds through its 200 relays. |
| inspiration | turbine's leader fanning shreds down a two-tier tree. A turbine-like emitter, so the repo name reads. |
| size | rotor diameter 10 m, height 8 m |
| origin / front | base centre (the game floats it at y 20) / the emitter face to -Z |
| triangles | 3,000 to 4,000 |
| materials | `body` `#ffffff`, vertex gradient (tinted copper `#dea584`). `blade` `#e9e2d2`, rough 0.45. `glow` `#fff3cf` emissive k 0.9 (the core). |
| nodes | `base`. `rotor`: 12 blades in a horizontal disc spinning about local +Y. `glow_core`. `socket_emit`: in front of the core, -Z out. `socket_crest`. |
| game use | One instance. The relay dots and sparks are procgen. |
| fallback | A cylinder hub, 12 box blades in a group and an emissive sphere. |

### bunker_mast (hero, M7), for bunker_coin
| field | value |
|---|---|
| purpose | The shortwave mast that broadcasts the block in 96 frames. |
| inspiration | bunker_coin's "Low Bandwidth, Shortwave Radio-Compatible Blockchain Protocol": a concrete bunker dome with a lattice radio mast and a rotating dipole array. |
| size | dome 10 m diameter, mast 30 m tall |
| origin / front | base centre / the bunker door to -Z |
| triangles | 3,000 to 4,000 |
| materials | `concrete` `#b9b2a6`, rough 0.85. `steel` `#5c6670`, metal 0.45, rough 0.45. `glow` `#ff6a5a` emissive k 1.0 (the beacon). |
| nodes | `base` (dome and mast). `rotor`: the dipole array at the top, about local +Y. `glow_beacon`: blinks at 1 Hz. `socket_wave`: the antenna tip, where the shortwave sine starts. `socket_crest`. |
| game use | One instance, 20 m left of the road at bunker_coin +6 s. |
| fallback | A half-sphere dome, a cylinder mast and a box dipole group. |

### percolator_slab (hero, M7), for percolator
| field | value |
|---|---|
| purpose | The centrepiece of Proof Coast: a monolithic slab the road spirals around. Its face shows 435 of 826 proof pieces lit, and 190 fork threads leave its crown. It glows on the horizon from the Era IV gate. |
| inspiration | percolator-prog's 10 MiB market "slab" of 5,492 asset slots, and percolator's proof status (435 of 826). The crown is a coffee percolator's glass knob, after the repo's name. |
| size | 40 m wide, 70 m tall, 8 m deep, plus a 9 m crown |
| origin / front | base centre / the cell face to -Z |
| triangles | 3,000 to 6,000 |
| materials | `slab` `#3b2a22`, rough 0.55, vertex gradient `#2a1d17` at the base to `#4a3a30` at the top. `trim` `#c9a25a`, metal 0.5, rough 0.35 (the frame and crown band). `glass` `#d9c7a8` at α 0.6, rough 0.1 (the crown knob shell). `glow` `#ffd89a` emissive k 1.0 (the knob core and the crown band underlight). |
| nodes | `body` (the slab with its frame). `crown` (band and glass shell, static). `glow_knob`: the core, pulses. `socket_face_tl` and `socket_face_br`: the face's top-left and bottom-right corners (the game lays out the 826 cells, 14 × 59, as an instanced quad grid 0.05 m in front). `socket_threads`: the crown, where the 190 thread lines start. `socket_crest`. |
| game use | One instance at the helix centre. A far card version (layer 4) is procgen. Mini-slabs for the fork shower are procgen boxes. |
| fallback | A bevelled box, a cylinder crown and a sphere knob. |

### breadboard (hero, M7), for dts02-6502-signer
| field | value |
|---|---|
| purpose | The road surface for the signer set piece, with its chips as obstacles. Tiled 3 times along the road. |
| inspiration | DTS-02: a W65C02S breadboard computer meant to be a third, offline Ed25519 signer, with a hole-by-hole wiring list, a 4x4 keypad and seven-segment digits. No chip part numbers other than the W65C02S, and no memory sizes, because the research gives none. |
| size | 26 m long (Z), 18 m wide (X), board 0.6 m thick; chips up to 3 m tall |
| origin / front | base centre / -Z is down the road |
| triangles | 4,000 to 7,000 |
| materials | `board` `#f1eee6`, rough 0.8, with a vertex-colour hole grid (darker dots `#cfc8b8`, painted by face, not textured). `chip` `#2f3437`, rough 0.45. `pins` `#d8c9a8`, metal 0.5, rough 0.35. `wire` `#ffffff`, vertex colours red `#d9534f`, blue `#3f7fbf` and yellow `#e7c34a` per wire. |
| nodes | `board` (board and wires, static). `chip_cpu`: the large W65C02S, pins joined, one material group; the game places it by its own s. `chip_bank_a`, `chip_bank_b`: memory chips the game tints red when locked. `chip_signer`. `socket_display`: the seven-segment display window on the board edge (the game paints the live score). `glow_led`: the power LED, `#ff6a5a`, goes dark while the display is blanked. |
| game use | One instance of the board per tile (3). Chips are re-placed per tile from their nodes (the game clones the chip nodes). |
| fallback | A flat box, dark chip boxes with pin strips, and tube wires. |

### keypad_gate (prop, M7), for dts02-6502-signer
| field | value |
|---|---|
| purpose | The 4 × 4 key wall across the corridor at dts02 +7 s. |
| inspiration | DTS-02's 4x4 keypad. |
| size | 18 m wide, 12 m tall, 0.8 m deep; keys 4 × 2.5 m in a 4 × 4 grid with 0.3 m gaps |
| origin / front | base centre on the road / -Z |
| triangles | 600 to 1,200 |
| materials | `frame` `#2f3437`, rough 0.5. `key` `#f1eee6`, rough 0.6 (all 16 keys, one mesh). `glow` `#ffd24a` emissive k 0.8 (a key-light quad the game moves to the lit key). |
| nodes | `body` (frame). `keys` (all keys, static). `glow_key`. `socket_key_00` to `socket_key_15`: the key centres, row-major from the top left. |
| game use | One instance. The collider grid comes from the sockets. |
| fallback | A box frame, 16 box keys and an emissive quad. |

### vote_tower (prop, M7), for tower_sim
| field | value |
|---|---|
| purpose | The vote towers that divide the 3 partition lanes, about 56 of them, always full corridor height. A lane's votes light seams on its towers. |
| inspiration | tower_sim's Tower BFT: votes stacked as blocks whose lockouts double from 2, with the root at 2^16. |
| size | base 3 × 1 × 3 m; one block 2.6 × 1.6 × 2.6 m |
| origin / front | base centre / -Z |
| triangles | 300 to 500 (the whole model: base plus block) |
| materials | `stone` `#ffffff`, vertex gradient, rough 0.6 (tinted per lane: heavy lane `#dea584`, others `#b9b2a6`, pruned `#6a3428`). `plate` `#2b2826`, rough 0.7 (the block's front plate; the game draws the lockout number). `glow` `#fff3cf` emissive k 0.6 (a seam light). |
| nodes | `base`. `block`: one unit block, its origin at its bottom centre; the game instances this node to stack blocks. `socket_plate`: the block plate centre. `glow`. |
| game use | Instanced: base ×64 and block ×64. The game stretches each tower's one `block` in y to 11 m (so keep the block's side faces plain enough to stretch) and lights its `glow` seams per vote through instance colour. 56 towers at about 400 triangles each stay inside the Low budget. |
| fallback | A box base and a bevelled box block. |

### wall_a (prop, M7), for 3sat
| field | value |
|---|---|
| purpose | "Wall A" on the horizon of 3sat's set piece. It cracks when you reach SAT and never falls, still marked OPEN. |
| inspiration | 3sat's siege of "Wall A" in numbered research cycles by "domino chains" of lemmas; the goal stays OPEN. |
| size | 120 m wide, 50 m tall, 6 m deep (a horizon prop, seen at 300 to 600 m) |
| origin / front | base centre / -Z |
| triangles | 400 to 1,000 |
| materials | `stone` `#c9b8a8`, rough 0.85, vertex gradient. `crack` `#2b2826`, rough 0.9. `glow` `#ffd24a` emissive k 0.6 (the OPEN plaque light). |
| nodes | `body`. `crack`: a jagged inset crack mesh, scaled in y from 0 to 1 by the game. `glow_plaque`. `socket_banner`: the plaque face, where "OPEN" and "Cycle #149" go. |
| game use | One instance, as a layer-4 horizon object. |
| fallback | A large box with an emissive plaque box. |

## 9. M8: islets and era dressing (props, instanced, tintable)

| id | shape | size | tris | materials | game use | fallback |
|---|---|---|---|---|---|---|
| `islet` | A floating rock plinth: a flat top, a faceted underside tapering to a point, a few ledges. Every landmark stands on one. | top 14 × 10 m, depth 12 m | 300 to 600 | `rock` `#ffffff`, vertex gradient, flat shaded (tinted per era: Reef `#c99a72`, Canyon `#a9573f`, Loom `#2b5049`, Coast `#8d7a6c`) | Origin at the **top surface centre**. Instanced, 12 live. | An octagonal cone |
| `dress_reef` | A coral-rock islet cluster: 3 rounded knobs, two fan corals | 30 × 18 × 30 m | 300 to 700 | `rock` tinted, `coral` `#ffffff` tinted `#e8643c` or `#d8434f` | Era I layer 3, 200 to 600 m out, instanced 40 | Spheres and a flattened cone |
| `dress_canyon` | A rack cliff: a canyon rock column with server-rack grooves and LED dots | 20 × 60 × 20 m | 300 to 700 | `rock` tinted, `glow` `#ffd24a` k 0.5 | Era II, instanced 30 | A grooved box |
| `dress_loom` | A warp post with a bobbin, and a thin copper thread to the sky | 4 × 40 × 4 m | 300 to 600 | `wood` `#6b4a35`, `thread` `#c98d62` | Era III, instanced 40, alongside the 0.5-scale `loom_spool` | A cylinder post and line |
| `dress_coast` | A crystal sea stack: a rock column topped by 2 teal crystals | 15 × 45 × 15 m | 300 to 700 | `rock` tinted, `crystal` `#7cc9cc` with emissive `#3aa9b4` k 0.5 | Era IV, instanced 30 | A box column and two prisms |

## 10. What stays procedural (built in `js/procgen.js`, no Blender model)

These are simpler, more numerous or more data-driven in code:
- **Pickups:** stars (a 4-point star, 16 triangles), motes (an octahedron), bunker frames (small square plates), turbine shreds (diamond and square shards).
- **Road:** planks (instanced boxes), hash tiles (a 16-triangle hex prism with an 8-hex label from the atlas), the tip's floating tiles, lean-svm-jit's lazy tiles, and the genesis tile (or the existing `models/hex_tile.gltf` for a close-up, optional).
- **Set-piece pieces:**
  - solar's bodies: an icosphere sun with an emissive halo; earth, luna and jupiter as spheres with vertex-colour bands.
  - rbm's node layers and curtains.
  - toaster's 4 × 4 doors (instanced panels).
  - tower_sim's prune walls.
  - 3sat's clause frames (a box frame with 3 `ring_gate` holes and membranes) and the 9 domino chain.
  - lean-svm's tunnel sections (instanced rings, a lattice and hex blocks).
  - lean-svm-jit's W and X bars.
- **Percolator details:** the 826 face cells, the 573-star galaxy, the 190 fork threads (one LineSegments) and the 190 mini-slabs.
- **Twist pieces:**
  - percolator-stress-test's 2,000 trader motes (one Points).
  - bips' 141 slivers, the open-math-agents '?' wall, sbpf's lever lanes, mcp's 16 proposer drones and 200 relay dots.
  - prep's buoys, the PrefixSumFramework tree, appendvec's stack, bincode's strip and token-omnibus's Merkle tree.
  - The conveyor, the socket gates, test_interface's keyhole, starknet-rs's gear ring and the satellite.
  - Companions: wingmen, drones and keepers as small darts (a scaled `glider_compact`, or a procgen tetra).
- **World parts:** `family_none`'s wireframe, the vines (Catmull-Rom tubes), the title and finale dominoes (one instanced box), word-gate labels, the 13 vault pods, the sky dome, sun and moon, particles, halos, trail, blob shadow, and the seven-segment and label canvases.

## 11. Manifest ids (WORLD writes `data/models.json` with these)

| id | batch | kind | load | instanced (max) | shading | tint |
| --- | --- | --- | --- | --- | --- | --- |
| glider | M1 | hero | core | no (2) | standard | accent: gun |
| glider_compact | M1 | prop | I | 1 clone for the player, plus an instanced set of up to 32 for companions | standard | none |
| bug | M1 | prop | core | yes (96) | lambert | shell: `#ff3b5c` default, exploit `#c2183a`, armoured `#d0304e` (belly, eye and pupil keep their own colours) |
| ring_gate | M2 | prop | core | yes (64; glass variant 32) | standard | rim, notch: language, copper, white or glass; glow: set |
| year_gate | M2 | prop | core | no (a pool of 8) | standard | frame: era rail or paper |
| era_gate | M2 | hero | core | no (1) | standard | frame: era rail |
| vault_door | M2 | hero | IV | no (1) | standard | glow: set |
| family_haskell | M3 | prop | I | yes (8) | lambert | body: language or glass |
| family_scala | M3 | prop | I | yes (8) | lambert | body: language or glass |
| family_erlang | M3 | prop | I | yes (8) | lambert | body: language or glass |
| family_cfam | M3 | prop | I | yes (8) | lambert | body: language or glass |
| family_python | M3 | prop | II | yes (8) | lambert | body: language or glass |
| family_web | M3 | prop | I | yes (8) | lambert | body: language or glass |
| family_go | M4 | prop | II | yes (8) | lambert | body: language or glass |
| family_rust | M4 | prop | II | yes (8) | lambert | body: language or glass |
| family_cuda | M4 | prop | III | yes (8) | lambert | body: language |
| family_tex | M4 | prop | III | yes (8) | lambert | body: language |
| family_lean | M4 | prop | IV | yes (8) | lambert | body: language or glass |
| crest_lattice ... crest_neuron | M5 | prop | I | yes (8 each) | lambert | body: crest |
| badge_plaque | M5 | prop | I | yes (8) | lambert | none |
| toaster | M6 | hero | II | no (1) | standard | none |
| loom_spool | M6 | prop | III | yes (40) | lambert | none |
| crane | M6 | hero | II | no (1) | standard | steel: era rail |
| turbine_leader | M6 | hero | III | no (1) | standard | body: copper |
| bunker_mast | M7 | hero | IV | no (1) | standard | none |
| percolator_slab | M7 | hero | IV | no (1) | standard | none |
| breadboard | M7 | hero | IV | no (3) | standard | none; the game clones the `chip` material of the `chip_bank_a` and `chip_bank_b` nodes and tints those red when locked |
| keypad_gate | M7 | prop | IV | no (1) | standard | none |
| vote_tower | M7 | prop | III | yes (64 base, 64 block) | lambert | stone: set per lane |
| wall_a | M7 | prop | IV | no (1) | standard | none |
| islet | M8 | prop | core | yes (12) | lambert | rock: era |
| dress_reef | M8 | prop | I | yes (40) | lambert | rock, coral: era |
| dress_canyon | M8 | prop | II | yes (30) | lambert | rock: era |
| dress_loom | M8 | prop | III | yes (40) | lambert | none |
| dress_coast | M8 | prop | IV | yes (30) | lambert | rock: era |

That is 43 model ids, counting the 9 crests separately, and every id has a `PF.register('procgen', id, ...)` fallback. The triangle total at the planned midpoints is about 59k. Tint keys are material names. `shading` is what `PF.assets` does on load (section 1); the fallback of an id uses the same shading.
