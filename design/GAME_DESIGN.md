# Proof of Flight: final game design

Read with `ARCHITECTURE.md` (files, contracts, APIs) and `ASSETS.md` (Blender models).

Unofficial fan game. Every in-game fact comes from `data/repos.json` (63 repos, read 2026-12-19). Numbers in this file were computed from that file with the formulas given here; `tools/build-data.py` recomputes them and fails the build if this file's tables drift (see section 8).

## 0. The game in one paragraph

Glide a paper-white glider down a sky road of time, from 2013-05-29 (the first commit of aeyakovenko.github.io, the earliest start among the 63) to sunrise on 2026-12-19. All 63 public repos stand along the road in the order they were started, one every 2.5 to 7 seconds, with a 14 to 18 second set piece every 37 seconds on average. Thread a repo's ring to commit it, sweep its real GitHub stars (1,177 pickups, 1:1), pop googly-eyed bugs with an auto-fire that takes the language of the last original you threaded, and survive each repo's twist, built from what the repo really contains. Every hit is a `sorry`. A clean run prints `exit 0: every declaration admitted, no holes, no axioms` (percolator-rattle's own README line) and earns QED. A run takes about 7.5 minutes.

Design choices worth knowing:
- The timeline is ordered by when each repo was **started** (first commit, or his first own commit on a fork), not by the listing's "updated" date. Era counts are therefore 13 / 12 / 20 / 18, the first repo is his homepage (2013-05-29) and the last is percolator-rattle (2026-12-18).
- Palettes: the arc is reef afternoon, canyon sunset, spruce-green night with copper threads, dawn to sunrise.
- Only facts the research contains are used.
- The features in section 1 are adopted.

## 1. Features

Core features:
1. **Sorry and QED.** Every hit is a `sorry`, and a 0-sorry run earns QED. "Admit with sorry" lets a first-timer always reach sunrise (section 11).
2. **The exit 0 ending.** The run ends on a console print in percolator-rattle's words: `63 declarations (1 vacuous: tcp_metrics)`, then `exit 0: every declaration admitted, no holes, no axioms`, or Lean's real `warning: declaration uses 'sorry'` lines (section 14).
3. **A persistent sky of caught stars.** One 1,177-point buffer that fills across runs (section 12).
4. **rbm learns you.** From rbm to the Lambda Reef gate it records your favourite cells on a 4x4 grid, then fires on them (9.2).
5. **Verify all code in Proof Coast.** Escaped bugs latch on as exploits, and threading a proof repo's ring sends a cyan seal sweep that pops them (section 13).
6. **The stress test against its own par.** percolator-stress-test runs 2,000 trader motes through 12_armageddon, and you beat its committed mean (~65% liquidated) for a medal.
7. **True cross-repo gags.** dcos-erlang-bootstrap's crane raises the empty tcp_metrics frame. scala is hollow. bv-rs's ring works while you are stunned. corrode rewrites a C landmark into Rust. options sells a put-spread shield. SIMD-0065 grants a Fraud Proof revive. bips is 141 status-tinted slivers. example-helloworld counts every ring you have ever threaded. scoogle is a searchlight.
8. **A title worth stopping on.** The title is a close dawn shot of the percolator slab with paper gliders looping in front of it (section 3.1; it replaced the original recognition shot of the whole road, which read as a distant, empty map). The 63 language-coloured dominoes still stand along the road: the first tap topples them in 1.6 s while the camera dives in, and the finale pull-back stands them up again with labels on all 63.
9. **Function crests** on top of the language families, so the 22 Rust repos stop reading as identical gears (section 7).
10. **Mirror versus patched forks.** A fork with none of his commits is glass, stamped with its upstream. A fork with his work is solid, with a commit badge (section 7).
11. **Googly-eyed beetle bugs** with squash-and-stretch pops, and a **curved-world vertex bend** so the road rolls toward today.
12. **QA as code.** A startup self-test, and a headless autopilot run that must last 7 to 9 minutes of game time.

Further features:
13. **The lockout multiplier** from tower_sim. Streak tiers at 4, 12, 28, 60 and 124 give x2, x4, x8, x16 and x32, replacing the flat x8 cap.
14. **Language guns, light version.** Threading an original's language ring switches auto-fire to one of 6 families, at level 1 + floor(log2(stars + 1)). Forks never change your gun. Originals with 2 or more rings also have plain rings that keep your gun, so "keep my gun or take this one" is a choice that costs no streak. It is cut early if time runs short.
15. **Fork side lanes as offsets.** A fork's rings sit on its vine side (|x| 5 to 7.5 m), with a few extra bugs. That is the riskier lane, built as a lateral offset on the one spline. There is no beacon: every repo is logged in the codex when you pass it.
16. **percolator's numbers.** Its face shows 826 cells with 435 lit (215 Aristotle, 141 Kani, 79 local rule). Its 190 forks become 190 fork threads and a fork shower. percolator-cli's 91 forks launch ceil(91/4) = 23 keeper wingmen, each of which catches one escaping bug and is used up (section 13), so they soften the last era without emptying it.
17. **The ending pull-back** over the whole road at sunrise, with labels blooming on all 63.

Rejected or changed:
- "Empty 2014 and 2024 tunnels" only worked with the updated-date order. With started dates every year has a repo. Instead, gaps of 120 days or more between consecutive starts become quiet stretches of 0.5 to 2.0 s (section 5).
- "21 Core handlers" and the stress-test means other than armageddon (27.1%, 4.3%, 18.0%) are not in `repos.json`, so they are not used.
- Beacon sniping, 30 separate fork perks, multi-phase bosses and a hop are cut for scope. Each fork's twist is its perk.
- percolator-cli's live bounty and every money figure stay out. Its card shows a fact line, not its quote.

## 2. Cut list (drop from the top if time runs short)

1. Ghost run ("your fork").
2. Turbine mode (x1.35 replay).
3. Era select.
4. Language guns. Fall back to a single Bolt auto-fire and hide the gun chip and the language dots.
5. lean-svm-jit set piece, which becomes a twist: x1.2 speed and short fog, no lazy tiles.
6. dts02-6502-signer set piece, which becomes a twist: the keypad gate and 2-of-3 rings only.
7. rbm's "learned you" reprise. Keep part A.
8. Exploit tethers. Keep the cyan seal sweep as a visual pop of the bugs on screen.
9. Fork vines. Keep the mirror or patched materials, the upstream label and the badge.
   Also here if they misbehave: the title gliders, the dominoes and the finale pull-back (keep the static title shot, and go from the console straight to the end panel).
10. 3sat set piece, which becomes a twist: one clause gate of 3 rings and the Wall A backdrop.
11. tower_sim set piece, which becomes a twist: one lane switch with a prune wall.
12. bunker_coin set piece, which becomes a twist: the low-res pass and 58 stars on the wave.
13. Persistent sky (codex bests remain).
14. Hash-tile glyphs (the tiles stay, unlabelled; the HUD hash stays).
15. Curved-world bend (set `uBend = 0`; nothing else depends on it).
16. Generic twists, which fall back to `basic` (label, ring pattern, family star shape). Keep these named gags: crane, vacuous, hollow, hello_counter, get_ref, put_spread, fraud_proof, compile_farm, keepers, armageddon.

**Floor (never cut):** all 63 repos get a landmark, their rings, their real stars, a card and a codex entry. Keep the seven must-have heroes (solar, rbm part A, toaster, loom-1, turbine, percolator, lean-svm), sorry and QED, rollback and admit, the exit 0 ending, the HUD, codex, pause and settings, credits and disclaimer, audio, touch controls, reduce motion, persistence that degrades safely, and the self-test and autopilot.

**Ship order.** Milestone M1 (ARCHITECTURE section 20) is the floor without the heroes: all 63 slots on `basic` twists, one Bolt auto-fire, procedural models, the plain console ending and every M1 check green. It must be publishable as it stands. Then the seven must-have heroes land first (solar, toaster, loom-1, percolator, lean-svm, turbine, rbm part A), then the ten named gags, then everything else in reverse cut order. Each piece lands behind its fallback, so the build is shippable after every merge.

## 3. The title screen and the first 10 seconds

### 3.1 Title (no loader)
- **Before the scripts arrive:** the page paints a CSS dawn haze and the HTML title at once. Until boot finishes, the root carries `html.pf-booting`: the buttons are dimmed and inert, the hint is hidden and a "Loading the game…" line shows. The Google Fonts stylesheet loads without blocking (`media="print"` swapped to `all` on load, with a `<noscript>` fallback), so system fonts show first. WebGL takes over within ~300 to 500 ms.
- **Shot (close, on the percolator slab):** an Era IV dawn, partway to the tip palette, with the sun 6° up and a soft haze (fog 260 to 7,000 m). The camera sits 178 m in front of the slab's lit cell face (215 m on portrait screens), a little above its star disc, looking up at the slab; on wide screens the slab sits right of centre so the title does not cover it. It drifts slowly (±7° over 48 s, with a small rise and fall). The slab is percolator's own prebuilt set piece (826 cells, the galaxy disc, the fork threads), shown while the title shot is up and returned to the stream's visibility afterwards. The curved-world bend is off (`uBend = 0`); near 1 m, far 30,000 m.
- **Paper gliders:** 16 on High, 13 on Medium, 10 on Low. They are the `glider` model baked into one instanced mesh, each with its own coloured wing stripe, flying smooth looping paths in front of the slab at 13 to 24 m/s and varied heights. They bank into their turns, a few pass close to the camera, and all their trails are one fading ribbon. If the bake is not available, a simple dart shape stands in. Everything here is render-only and is hidden once the camera leaves the shot.
- **Fallbacks:** if the slab is not ready the shot is placed from the path; with no slab at all it falls back to the old overview (2,500 m up and behind the start, the whole road visible). The no-WebGL path shows the menu with its message.
- **Overlay (DOM),** a full-screen poster with no single panel. Every piece of text sits on its own opaque theme plate (section 15.2 colours), so it reads on the 3D scene in all three themes:
  - "Proof of Flight" in large type (about 112 px on desktop, two lines) on a compact paper plate with the small plane mark and the 63-bar language skyline.
  - A slim seven-segment strip under it: `63` repos, `1,177` stars, `522` forks, `2013` to `2026`.
  - Start as a large primary button near the foot of the screen (focused); Codex, Settings and Credits in a row of secondary buttons under it. After a first finish, Era select and Turbine mode appear.
  - The hint "Tap, click or press Enter to start" and the disclaimer line (section 15.7) on small plates of their own, over a light shade toward the bottom of the screen.
- **Idle:** the drift and the gliders; the disc turns slowly. Reduce motion stops the drift and the disc and flies the gliders at 0.2x. Nothing flashes.
- **Dominoes:** the 63 dominoes are not shown on the close shot. They still stand along the road, topple in their 1.6 s ripple when a run starts, and stand up again in the finale pull-back (section 14).
- **Back to the title:** quitting fades back to this shot over 0.5 s instead of panning across the road.

### 3.2 The first 10 seconds (t = 0 at the tap)
| t (s) | what happens |
|---|---|
| 0.0 | The start is a `click` on Start or on the title screen (a tap, a mouse click, or Enter or Space on the focused Start button, which fires `click`). Inside that click handler audio unlocks and the wind bed starts (section 16). The dominoes along the road topple in order from 2013 to 2026, a ripple racing to the horizon in 1.6 s. The dive takes 1.2 s of game time: the title shot fades through the dawn colour in 0.35 s, cuts to a point 70 m behind and 26 m above the start of the road, and swoops down onto the chase cam as it fades back in (reduce motion: the same fade, no swoop). The glider is already moving at 40 m/s from s = 0, at x 0, y 6 (the corridor centre), with its target there too, so a player who does nothing still threads the first ring. |
| 0.6 | The "2013" year gate passes overhead and the "Lambda Reef, 2013-2016" title card shows. The ambience starts loading in the background. |
| 1.0 to 4.0 | aeyakovenko.github.io: a floating index.html frame with three note-title panels. Its first ring sits at the centre station (x 0, y 6), fixed rather than seeded. Thread it at about 3.0 s for a chime and "commit 1/63". The tutorial hint "move the mouse, drag, or use the arrow keys" shows on the first run. |
| 4.0 to 6.5 | aws: a glass lambda-arch on a glass vine stamped "fork of aristidb/aws", with one tight ring at about 5.6 s, fixed at x -6.5, y 6 (its vine side): the first time you must steer. |
| 6.5 | The "2014" year gate (a 0.6 s stretch). |
| 7.1 | solar: the road dips toward a toy sun, earth, luna and jupiter, under the label "Newtons law of planets", and bends left around the sun. |
| 7.7 to 10.1 | The sling. The inverse-square pull drags you toward the sun and the ring sits at the apex (about 9.3 s). At about 10.1 s you are flung forward with a 0.6 s FOV kick (none with reduce motion). |

## 4. Core loop and controls

### 4.1 The loop
Each repo slot (2.5 to 7 s) works the same way:
1. Steer in the corridor.
2. Thread one of the repo's rings to commit it.
3. Sweep its stars and motes.
4. Let auto-fire pop its bugs and dodge the rest.
5. Survive its twist.

A hero set piece (14 to 18 s) replaces the slot for 12 repos. Year gates pass at each new year. Era gates (checkpoints) sit between the four eras. The run ends at the tip on 2026-12-19.

### 4.2 Space, speed and steering
- **Path space.** Everything lives in (s, x, y) on one precomputed spline. s is metres along the road, x is lateral (right positive) and y is height above the road surface. 1 unit = 1 m.
- **Corridor:** x from -8 to +8 and y from 1 to 11. Portrait does not change the corridor; the camera backs off instead (section 17.2).
- **Speed:** each slot's nominal speed is v = 40 + 12·i/62 m/s, where i is the timeline index 0 to 62. Gates and quiet stretches use the next slot's speed. Multipliers: boost x1.7, set-piece zones as specified, Turbine mode x1.35, Assist x0.85. The cap is 90 m/s.
- **Steering:** the glider follows a target T in the corridor with a damped spring (ω = 10 rad/s, ζ = 0.9). Lateral speed is capped at 14 m/s and vertical at 11 m/s. The visual bank is up to 35° (reduce motion: 12°) and the pitch up to 15°.
  - **Mouse (absolute):** T is where the pointer's ray meets the plane through the glider perpendicular to the road, clamped to the corridor. No pointer lock. After the start click T stays at the start position until the pointer first moves, so the pointer resting on the Start button does not yank the glider.
  - **Keys and gamepad (velocity):** arrows or WASD, or the left stick (deadzone 0.15, response curve x^1.6), accelerate T at 60 m/s² up to the speed caps. On release T stays where it is (it does not recentre). Shift (or LB) is precision mode at half speed.
  - **Touch (relative stick):** the drag delta in px × g moves T, with g = 16 m / (0.8 × min(innerWidth, innerHeight)) per px, smoothed over τ = 60 ms. Lifting the finger keeps T. A touch that starts on the boost or pause button never steers; any other touch steers, and a second touch anywhere boosts while held.
- **Ring pull:** for the nearest upcoming ring with 0 < Δs ≤ 30 m and lateral distance d ≤ pullR (1.3R with a mouse or keys, 1.5R on touch, 1.7R with Assist), T moves toward the ring centre: T' = lerp(T, C, 0.7·(1 - d/pullR)).
- **Boost:** hold Space, the left mouse button, the boost button or a second finger (or A or RT). While the meter is above 0, speed is x1.7 and points are x2. The meter drains 25%/s. It fills 2% per mote, 1% per star and 8% per ring. It starts the run at 30%.
- **Hitbox:** sphere r = 0.85 m (0.64 m after lean-svm compiles you). After a sorry you are stunned for 0.8 s: invulnerable and blinking, and rings show a padlock and do not commit, except bv-rs's ring.
- **What tests what** (so every window is as wide as it looks):
  - Walls, doors, curtains, membranes and gate frames test the glider's **centre point** at the crossing against their cells. A 4 × 2.5 m slot is a 4 × 2.5 m window.
  - Spheres, boxes, bars, towers and bugs test the **hitbox sphere**.
  - Pickups test their pickup radius against the centre point.
- **Wells** (solar's sun): inside a well's span the well's acceleration is added to the glider's velocity and the steering spring softens to ω = 4 rad/s, so at the 30 m/s² cap the glider sags about 1.9 m toward the well from where you point, and you can hold any line by steering against it. Outside a well, ω is 10 again (eased over 0.3 s).

### 4.3 Rings
- **Count:** 1 + min(7, round(log2(1 + forks))). tcp_metrics has 0 (vacuous). Threading any one of a repo's rings commits the repo. Each extra ring of the same repo gives +25 × multiplier.
- **Radius:** R = clamp(1.6 + 0.5·log2(1 + stars), 1.6, 4.5) m. Threaded if, at the crossing, the distance from the glider to the ring centre is ≤ R + 0.35 m.
- **Kinds:**
  - **language:** originals only, one per original. Rim in the lifted language colour with 8 notches. It switches your gun.
  - **plain:** a smooth white rim. It keeps your gun.
  - **glass:** mirror forks, a dashed glass rim.
  - **copper:** patched forks, a solid copper rim.
  - **checkpoint and bonus hoops:** set pieces only. They do not commit the repo.
- **Placement (non-hero):**
  - Rings sit on stations of a 3x3 grid (x = -5, 0, +5; y = 3, 6, 9). Fork rings use their vine side's column instead (x = ±6.5, y = 3, 6 or 9).
  - They are spread over the middle 60% of the slot, at least min(30, span/(count - 1)) m apart in s, where span is that 60% in metres. Only percolator-cli (8 rings, about 26 m apart) and percolator-prog (7 rings, about 28 m) come out under 30 m.
  - From every committing ring of the previous repo, at least one ring of this repo must be reachable: |Δx|/14 + |Δy|/11 ≤ 0.8 × Δs/v. Self-test asserts this, and the autopilot uses the same rule.
  - Seeded per repo (section 5.6).
- **Miss:** passing a repo's last ring without committing is an "axiom" (an unproved repo). It resets the streak and plays the miss sound.
- **LIVE:** for the 13 repos updated within 30 days of 2026-12-19, rings drift ±1.0 m on a 0.5 Hz sine and their landmark throws sparks.

### 4.4 Stars and motes
- **Stars:** one gold 4-point star per real GitHub star (1,177). Each has a fixed global id from its repo's timeline order and index. Pickup radius 1.6 m (1.9 on touch, 2.1 with Assist). Layout is the family's star shape (section 7.1) unless a set piece says otherwise.
- **Every star is catchable.** All 1,177 sit inside the corridor (x ±7.5, y 1.5 to 10.5) at their resting place. Shapes are laid out **along s** as one or more strands you can ride: between neighbouring stars of a strand |Δx| ≤ 0.25·Δs and |Δy| ≤ 0.2·Δs (at 52 m/s that asks for 13 and 10.4 m/s, inside the 14 and 11 m/s steering caps; boosting can outrun a strand, which is the boost's price). A shape such as a ring or a gear is drawn as a spiral strand along s, not as a flat figure across the road. Bursts (percolator-cli, turbine) fly out and settle onto strands within 0.6 s. Self-test checks both rules for every star. Several strands per repo are fine: no single pass has to catch all of them.
- **Commit motes:** log-scaled commit counts: motes = min(24, ceil(2·log2(1 + c))). For originals c is commitCount on the default branch (aeyakovenko.github.io uses the 218 of its 229 that are his). For patched forks c is his own commit count (section 7.3). Mirrors get none. mcp gets a fixed 4, because its count is not in the research. Total 498. They are small cream octahedra along the racing line. Pickup radius 1.8 m. They fill boost. A set piece places exactly its repo's mote count (Table A); "gives n motes" in section 9 means n of those.
- **Set-piece tokens** (bunker_coin's 96 frames, turbine's 128 shreds) score 2 points, add 1 to the streak and fill boost like motes, but they are not motes: they only feed their set piece's counter.

### 4.5 Bugs and guns
- **Bugs per repo:** round(3 + 2·log2(stars + forks + 1)). Lambda Reef uses x0.6 (rounded). Every round() in this file rounds half up, as Math.round does. The first two repos and tcp_metrics have none. Total 464.
- **Formations** come from the family (section 7.1). Bugs hover at their s with a 0.6 m, 1.3 Hz bob and drift toward your x at 2 m/s (0.6x in Era I). From Era III, 1 in 4 bugs is a chaser that flies toward you at 10 m/s relative.
- **Contact** = sorry.
- **HP:** 1 (normal), 3 (armoured, Era IV only, 1 in 5), 24 (EvilMatcher).
- **Pop:** squash 80 ms (scale y 0.4, x and z 1.6), then burst into confetti, and the googly eyes fly off.
- **Guns:** auto-fire is always on and targets the nearest bug within 60 m ahead. The 6 families:

| family | languages | behaviour (L = level 1 to 10) | trail colour |
|---|---|---|---|
| Bolt | Rust | twin bolts, 120 m/s, 4 + 0.4L shots/s | `#dea584` |
| Pulse | C, C++, Cuda, Go | radial shock every (0.9 - 0.05L) s, radius 4 + 0.3L m, hits all inside | `#8c8c8c` |
| Thunk | Haskell, Scala, Erlang | drops a lazy thunk every 0.5 s; it hangs 3 s and bursts (3 m) when a bug comes within 2.5 m, for 2 damage once armed 1.2 s | `#8f7ad6` |
| Splash | Python, JavaScript, TypeScript, HTML | lobbed shell 40 m ahead, burst 3.5 + 0.2L m, slows bugs 30% for 2 s, 2 + 0.2L shots/s | `#f1e05a` |
| Proof | Lean | hitscan beam that locks the nearest bug within 50 m, 2.5 + 0.3L shots/s | `#7fe0d8` |
| Spec | TeX, Makefile, none | 5-pellet fan ±12°, 90 m/s, 1.6 + 0.2L shots/s | `#f5f3ee` |

  Makefile repos use the cfam landmark but the Spec gun.
- **Level:** an original's gun level is 1 + floor(log2(stars + 1)), shown in section 8 Table A. Threading a language ring of a new family sets level = max(its level, current level - 1). The same family gives +1 (cap 10). You start with Spec 1.

### 4.6 Controls
| action | desktop | gamepad (optional) | touch |
|---|---|---|---|
| steer | mouse, or arrows / WASD | left stick | drag anywhere (relative stick) |
| boost | hold Space or the left mouse button | A or RT | hold the boost button (64 px, bottom right) or a second finger |
| precision | Shift | LB | none (the ring pull is 1.5R) |
| pause | P or Esc | Start | pause button (44 px, top right) |
| codex | C | Y | from pause, title or end |
| mute | M | none | settings |
| fullscreen | the Fullscreen button in settings (a `click`; refusal caught) | none | the same button, hidden if unsupported |
| menus | Tab, Shift+Tab, Enter, Esc | D-pad, A, B | tap |

- Gamepads are polled with `navigator.getGamepads()` inside try/catch (a sandboxed frame may refuse it). Nothing asks for permission.
- Audio and fullscreen start only inside `click` or `touchend` handlers, never from keydown, pointerdown or a timer. Keyboard players get them through Enter or Space on a focused button, which fires `click`. No pointer lock anywhere.
- During play, arrows, WASD, Space, P, C and M call `preventDefault` so the page never scrolls.
- The game pauses on `visibilitychange` (hidden) and on window blur.

## 5. Timeline rules

### 5.1 The started date of each repo (`timeline.date`, `timeline.basis`)
1. **Original (fork = false):** firstCommit (basis `FC`, "first commit"). With no commits (only tcp_metrics), use the listing's updated date (basis `LU`, "no commits; listed").
2. **Fork with his work** (patched, 17 repos): the date of his earliest dated own commit stated in the research (basis `OC`, "his first dated commit"). Two exceptions keep the same basis code but not the claim: for loom-1 and whitepaper the research gives the fork's first commit date and says most commits are his, but not who made the first one, so their codex sentence is the one in the table below. The exact sources, all in `repos.json`:

| fork | date | from |
|---|---|---|
| haste-compiler | 2015-05-19 | commit 68ab481 'Add support for 7.10.1', branch ghc-7.10.1 |
| PrefixSumFramework | 2016-07-14 | his README fix on branch patch-1 |
| gen_socket | 2016-09-20 | first of 15 commits on fix/socket_leak (2016-09-20 to 23) |
| dcos | 2016-09-21 | 'actually try the upgraded gen_socket' on his anatoly/fix-socket-leak branch (gen_socket's detail field) |
| mesos | 2017-02-16 | 'test' on branch vfork |
| corrode | 2017-03-22 | branch debug (2017-03-22 to 23) |
| keras-rl | 2017-03-27 | commit 80c78ee, dated 2017-03-27 UTC |
| loom-1 | 2017-10-30 | the fork's first commit; codex: "first commit 2017-10-30; 409 of its 436 master commits are his" |
| whitepaper | 2017-12-12 | the fork's first commit ('Project created', from Overleaf); codex: "first commit 2017-12-12 ('Project created', from Overleaf); 218 of its 236 commits are his" |
| demo-dapp | 2018-01-28 | his only commit, the HEAD commit |
| solana-perf-libs | 2018-03-21 | he authored the initial commit |
| recycler | 2018-09-19 | 'window tests' and 'rebase', branch window |
| bv-rs | 2019-01-15 | his single commit, branch non_mut_get |
| solana-program-library | 2020-06-30 | 'Token swap (#50)', the earliest of his 3 master PRs |
| solana-improvement-documents | 2023-08-09 | his SIMD-0065 commits; the other three drafts are undated in the research |
| mcp | 2026-03-07 | the HEAD commit is his; no earlier own date is stated |
| sbpf | 2026-11-29 | first of his 25 newest main commits (2026-11-29 to 30) |

3. **Fork without his work** (mirror, 13 repos): the default-branch HEAD date (lastCommit) as the approximate fork date (basis `FH`, "forked ~"). A fork cannot be older than the upstream commit it ends at. Mirrors: aws, distcc, weight-loss, websocket, rust-brotli, slack-invite-automation, bincode, sputnikvm, example-helloworld, bips, solana, starknet-rs, open-math-agents.
4. **Fallback:** the listing's updated date (`LU`).

### 5.2 Order and ties
- Order is ascending by timeline.date.
- On the same date, originals come before forks, then by descending position in the listing (the repo listed later comes first). This gives mesos-edsl before scala, dcos-erlang-bootstrap before tcp_metrics (so the crane gag works), percolator-match before percolator-cli, percolator-lean before lean-svm, lean-svm-jit before sbpf, and svm-antt before percolator-rattle. percolator-rattle is last.

### 5.3 Eras (by timeline.date)
| era | name | dates | repos | stars | motes | bugs | heroes |
|---|---|---|---|---|---|---|---|
| I | Lambda Reef | 2013-05-29 to 2016-08-31 | 13 | 63 | 86 | 33 | solar, rbm |
| II | Cluster Canyon | 2016-09-01 to 2017-10-29 | 12 | 28 | 50 | 61 | toaster |
| III | The Loom | 2017-10-30 to 2023-12-31 | 20 | 76 | 129 | 153 | loom-1, turbine, tower_sim |
| IV | Proof Coast | 2024-01-01 to 2026-12-19 | 18 | 1,010 | 233 | 217 | bunker_coin, percolator, dts02-6502-signer, 3sat, lean-svm, lean-svm-jit |

The Loom begins on loom-1's first commit (2017-10-30). Proof Coast begins with bunker_coin, a paper dated April 1st, 2024. Stars rise sharply toward today on purpose (era IV holds 1,010 of the 1,177, 86%). The early eras are kept full with motes, tight precision rings and the twists.

**Pacing at nominal speed.** Era I runs from 1.0 to 73.1 s, II from 82.1 to 143.6 s, III from 146.6 to 278.4 s and IV from 283.6 s to the tip at 441.7 s. The two long stretches without a hero are 38 to 100 s and 163 to 231 s. The first is carried by the named gags (scala's hollow tower at 56 s, distcc's compile farm at 66 s, rbm's reprise at 73 s, the crane and tcp_metrics at 93 to 100 s). The second has only bv-rs (194 s) and example-helloworld (209 s) among the named gags, so its twists come first after them: whitepaper's spools, solana-perf-libs' GPU lanes, sputnikvm's satellite, rayoff's drones, bips' slivers and token-omnibus's Merkle tree. A beat every 10 to 20 s is the target everywhere.

### 5.4 Slot lengths and the run clock
- **Twist slot:** min(6.0, 3.5 + 0.35·log2(1 + stars + forks)) s.
- **Overrides:** aeyakovenko.github.io 3.0, aws 2.5, dcos-erlang-bootstrap 4.5, tcp_metrics 3.0, percolator-stress-test 7.0, percolator-rattle 6.0.
- **Hero slots:** solar 15, rbm 15, toaster 18, loom-1 16, turbine 15, tower_sim 15, bunker_coin 14, percolator 18, dts02-6502-signer 14, 3sat 15, lean-svm 16, lean-svm-jit 14.
- **Intro:** 1.0 s before the first slot.
- **Year gate:** 1.2 s at the first repo of each new year (0.6 s for 2014).
- **Era gate:** 3.0 s. The Reef to Canyon gate is 9.0 s, because it holds rbm's 6 s reprise first.
- **Quiet stretch:** for i ≥ 3, if the gap to the previous start is 120 days or more, add clamp(0.5·log2(days/60), 0.5, 2.0) s of sparse, dimmer road. There are 11, 10.95 s in all (before prep, rayoff, example-helloworld, bips, token-omnibus, tower_sim, test_interface, bunker_coin, starknet-rs, percolator and dts02-6502-signer).
- **Order before a slot:** its quiet stretch, then its era gate, then its year gate, then the slot. The intro (1.0 s) holds the 2013 year gate.
- **Tip:** 8.0 s of word gates after percolator-rattle, at v = 52 m/s.
- **Rounding (exact, so `tools/build-data.py` reproduces Table A):** every slot length and every quiet stretch is rounded half up to 0.01 s **before** it is accumulated (mesos-edsl 4.4047 becomes 4.40, options 4.0547 becomes 4.05). Each piece adds seconds × v to s, with v unrounded (v = 40 + 12·i/62, the v of the slot that follows the piece; the tip uses 52). Table A then shows t0 rounded half up to 0.1 s and s0 to 1 m, and the build compares in that displayed form. This rule gives Table A exactly; accumulating unrounded lengths drifts by up to 0.13 s and 4 m and fails the build.
- **Result:** the tip is reached at t = 441.67 s (shown 441.7) and the run ends at 449.67 s (7.5 min) at nominal speed. Each slot's s-length is seconds × v. The tip starts at s 20,546.8 (shown 20,547) and the total road is 20,962.8 m (shown 20,963). Table A lists every slot's t0 and s0.

### 5.5 The date on the HUD
- The date shows timeline.date at each slot's s0 and is interpolated linearly by s to the next slot's s0, formatted YYYY-MM-DD.
- From loom-1's "clock wakes" moment, a 12-hex running hash shows under it, from `data/hashchain.json` (section 9.4).

### 5.6 Determinism
- The global seed is 20261219.
- Each repo's RNG is `mulberry32(fnv1a(repoName) ^ 20261219)`, created fresh at build and on reset. Nothing random depends on frame timing.

### 5.7 Started versus updated in the codex
Each entry shows two dates with their meaning spelled out:
- **Started** (the timeline date):
  - FC: "first commit 2015-02-28".
  - OC: "his first dated commit here: 2016-09-20 (branch fix/socket_leak)", with the source from the 5.1 table; loom-1 and whitepaper use their own sentences from that table instead.
  - FH: "forked about 2013-12-30 (the fork's default branch ends at that upstream commit; approximate)".
  - LU: "no commits; listed 2016-10-07".
- **Last updated:** the listing's updated date, labelled "last updated (profile listing, read 2026-12-19)".
- **Commit span:** "firstCommit to lastCommit, commitCount commits on the default branch", plus "N by him" only where the research states it (aeyakovenko.github.io 218, and the patched forks' badges). For other originals the research does not say who wrote each commit, so no "by him" count is shown. Mirrors and patched forks get "the fork's default branch" wording, since those commits are mostly the upstream's. A null firstCommit, lastCommit or commitCount (solana, open-math-agents, sbpf, mcp, starknet-rs, tcp_metrics) shows as "not counted in the research", never as 0.

## 6. Eras: palettes, light and mood

**One light direction.** A single directional light comes from 30° left of the road's mean heading (east), so you always fly into rim light ahead-left. Only its elevation, colour and intensity change by era. The road's heading meanders ±25° around east. One hemisphere fill.

**Colours in code** are sRGB hex. Convert them with `PF.color(hex)` (sRGB to linear) before use, because r128 treats `Color.set` as linear.

| | I Lambda Reef | II Cluster Canyon | III The Loom | IV Proof Coast, start to tip |
|---|---|---|---|---|
| mood | warm afternoon over a reef; playful drills | sunset in a datacenter canyon; cranes and racks | moonlit weave; quiet night shift, time made visible | blue hour to sunrise; everything resolving |
| sky top to horizon | `#78aecb` to `#f3c89a` | `#5a7fa0` to `#f19a6b` | `#1f4643` to `#5b8a78` | `#5f83b3` to `#f0b48c`, then `#8fb8e2` to `#ffdba6` |
| key light | sun `#ffe4b0`, elevation 34°, intensity 1.15 | sun `#ffb07a`, 8°, 1.05 | moon `#e2ece4`, 40°, 0.9 | sun `#fff1c1`, -4° to +9°, 0.6 to 1.3 |
| sun disc | `#fff3d6`, 3° wide | `#ffd2a8`, 4° | moon `#f1f5ef`, 2° | `#fff7dc`, 5°; crosses the horizon at percolator-lean |
| hemisphere sky / ground / intensity | `#d4e6ea` / `#8a6a52` / 0.55 | `#b4c3cf` / `#6a3428` / 0.50 | `#7aa597` / `#2e2a25` / 0.50 | `#c9dceb` / `#6e5648` / 0.55 to 0.70 |
| fog colour, near, far (m) | `#eecba6`, 140, 560 | `#e3987a`, 120, 500 | `#4f7c6c`, 100, 460 | `#e9b993` to `#f6d2a8`, 150, 620 |
| ground 60 m below, near to far | sea `#2f8088` to `#93cbbf` | canyon floor `#8e4a35` to `#d58f68` | linen plain `#22403a` to `#4d7565`, faint warp stripes | sea `#2f5d79` to `#a4c6d0` |
| road | planks `#ead7b6` / `#dcc5a0`, rail `#f6efe2` | planks `#d9b08a` / `#c99c78`, rail `#f4e3d0` | hash tiles `#eee3cc`, glyphs `#b9774a`, seams `#8a5a3a` | hash tiles `#f3ece0`, glyphs `#7a8fa6`; tip tiles `#fffaf0` |
| dressing, 200-600 m (layer 3) | coral and rock islets `#c99a72` to `#7d5a45` | rack cliffs `#a9573f` to `#5e2d24` | spools and warp posts, copper `#c98d62`, walnut `#6b4a35` | crystal sea stacks `#7cc9cc`, rock `#8d7a6c` |
| horizon (layer 4) | far islands `#a7c6c4` | mesa line `#b0644a` | loom frame silhouettes `#2b5049` | the percolator slab glow `#ffd89a`, Wall A `#c9b8a8` |
| accents (lifted language colours) | Haskell `#8f7ad6`, Scala `#d8434f`, Erlang `#c64fa6`, C `#8c8c8c`, JavaScript `#f1e05a`, HTML `#e8643c` | C++ `#f34b7d`, Python `#4a86c5`, Makefile `#6ea83a`, Go `#3fb8d6`, Rust `#dea584` | Rust `#dea584`, Cuda `#7aa37a`, TeX `#86ad55`, threads `#dea584` (emissive `#c47a45`, k 0.8) | Lean proof teal `#4fb3bf`, TypeScript `#4a8fd6`, seal `#7fe0d8` |
| tone-mapping exposure | 1.00 | 1.00 | 1.10 | 1.00 to 1.05 |
| ambience low-pass | 2,400 Hz | 1,600 Hz | 900 Hz | 1,200 Hz, opening to 8,000 Hz at the tip |

Constant colours:

| thing | colour |
|---|---|
| stars | `#ffd24a` |
| motes | `#fff3cf` |
| bug shell / belly | `#ff3b5c` / `#9b2236` |
| bug eyes / pupils | `#fbf7ee` / `#1d1a18` |
| exploit shell / tether | `#c2183a` / `#ff6b7f` |
| glider paper / trim | `#f5f3ee` / `#3a3632` |
| cursor glow | `#fff6d8` |
| mirror glass | `#dfeef0` at α 0.32 |
| patched copper | `#c98d62` |
| QED gold | `#ffd24a` |
| sorry flash (UI) | `#ff5a4e` |
| none language | `#9aa3a8` |

**Transitions.** At each era gate, sky, fog, lights, ground and road blend over 4.0 s. The PMREM environment is rebuilt during the gate (section 17.3). Through Proof Coast, with f = progress through the era by s (0 at the start of the era IV gate, about s 12,405; 1 at the tip, s 20,547), sky and fog lerp linearly by f from the start values to the tip values, the key light's intensity by f², and the sun's elevation is -4° + 13°·f^2.9: it crosses the horizon at percolator-lean (2026-11-25, f ≈ 0.665) and is +9° at the tip.

**Layers.**
1. Glider, trail, rings, stars, motes, bugs.
2. The road and landmarks within 200 m.
3. Instanced era dressing at 200 to 600 m, fogged.
4. Horizon silhouette cards.
5. The sky dome, sun or moon, and the persistent star points.

Few confident shapes and big flat colour fields: flat-shaded low poly with two-stop vertex-colour gradients (dark at the base, light at the top) on every large shape.

**Logos.** No logos, brand marks or brand gradients, including those of Solana, GitHub, Rust, Haskell, Scala, Lean, Go and Python. The family shapes in section 7 are generic: a plain λ glyph without the Haskell bind bars, a gear with no letter, a spiral stair rather than Scala's stacked red curls, and a spring coil rather than snakes.

## 7. Landmark language: families, crests, forks

### 7.1 Language families (12; base mesh in `ASSETS.md`)
| family id | languages (count) | landmark | star shape | bug formation |
|---|---|---|---|---|
| haskell | Haskell (5) | lambda-arch islet: the ring hangs inside the λ's long stroke | lambda stroke | lazy cubes that assemble as you near |
| scala | Scala (5) | spiral-stair tower | helix | helix |
| erlang | Erlang (2) | bubble cluster on a stem | twin clusters | split: each pop releases 2 half-size bugs, once |
| cfam | C, C++, Makefile (5) | grooved monolith | grid | grid |
| python | Python (6) | standing coil spring | coil | coil |
| web | JavaScript, TypeScript, HTML (6) | floating browser-frame panels | frames | frames |
| go | Go (1) | tunnel ring portal | ring | ring |
| rust | Rust (22) | copper gear on a plinth, turning | gear ring | gear ring |
| cuda | Cuda (2) | thread-grid tower (4x4 pillars) | lanes | lanes |
| tex | TeX (2) | giant fluttering page on a stand | lines | lines |
| lean | Lean (4) | proof-crystal cluster | lattice | lattice |
| none | none (3) | unlit wireframe box | sparse | drift |

**Scale and placement.**
- Landmarks stand on floating islets (procedural plinths in era rock) beside the road, on alternating sides (forks: their vine side). The base is 4 m below road level, and the front (-Z) faces back down the road toward the approaching player, yawed 15° toward the road.
- Uniform scale k = 1 + 0.18·log2(1 + stars) (1.0 to 2.26; percolator-cli is the largest non-hero). Height (y) is scaled by 0.8 + 0.06·log2(1 + c), with the same commit count c as the motes.
- Lateral offset is 10 + 6·k m (16 to 24 m), so the scaled 12 m footprint always stays at least 2 m outside the corridor. Nothing on an islet ever pokes into x ±9.
- A thin light tether joins each landmark to its rings.
- A name tag (the repo name) floats above it.
- Colour is the lifted language colour, set per instance.

### 7.2 Function crests (9; every repo has exactly one; mounted at the landmark's `socket_crest`)
| crest | repos |
|---|---|
| lattice | percolator, percolator-prog, percolator-match, percolator-meta, percolator-stress-test, percolator-lean, percolator-cli, percolator-rattle |
| crystal | lean-svm, svm-antt, open-math-agents, 3sat |
| chip | sbpf, lean-svm-jit, sputnikvm, solana-perf-libs, loom-1, solana |
| paper | whitepaper, bips, solana-improvement-documents, bunker_coin, dts02-6502-signer, aeyakovenko.github.io, test_interface |
| crate | bincode, recycler, bv-rs, appendvec, rust-brotli, token-omnibus |
| rack | mesos, dcos, mesos-edsl, PrefixSumFramework, distcc, dcos-erlang-bootstrap, gen_socket, tcp_metrics, toaster, tower_sim, turbine, mcp, rayoff |
| lambda | haste-compiler, scala, scala-99, erlang99, prep, options, corrode |
| web | aws, solar, scoogle, websocket, slack-invite-automation, demo-dapp, example-helloworld, starknet-rs, solana-program-library |
| neuron | rbm, keras-rl, weight-loss |

Crest colours:

| crest | colour |
|---|---|
| lattice | `#3b2a22` body, `#f2c14e` nodes |
| crystal | `#7cc9cc` |
| chip | `#2f3437` body, `#d8c9a8` pins |
| paper | `#f5f1e6` |
| crate | `#b98a5e` |
| rack | `#5c6670`, LED `#ffd24a` |
| lambda | `#8f7ad6` |
| web | `#4a86c5` |
| neuron | `#e2a8c8` |

### 7.3 Forks: mirror and patched
- **Mirror** (13, no commits by him in the research):
  - The landmark is the family mesh in the shared glass material (`#dfeef0`, α 0.32, roughness 0.08, env 1.2, no depth write) with a frosted plinth.
  - Stamp: "fork of owner/repo".
  - The vine is a 0.3 m glass tube arcing in from the horizon on its side.
  - Glass rings.
- **Patched** (17):
  - The solid family landmark plus a copper commit badge plaque showing his commits.
  - Copper vine, 0.3 + 0.25·log2(1 + his commits) m thick (mcp counts as 1).
  - Copper rings.
  - Badge text:

| fork | badge |
|---|---|
| loom-1 | 409/436 |
| whitepaper | 218/236 |
| solana-program-library | 3 PRs + 98 |
| solana-improvement-documents | 47 |
| sbpf | 25 |
| dcos | 20 |
| gen_socket | 17 |
| solana-perf-libs | 4/104 |
| corrode | 3 |
| recycler | 2 |
| mesos | 2 |
| bv-rs | 1 |
| demo-dapp | 1 |
| keras-rl | 1 |
| PrefixSumFramework | 1 |
| haste-compiler | 1 |
| mcp | "HEAD" (his HEAD commit; the count is not in the research) |

- Fork vine sides alternate L, R by fork order (Table A column `fork`). Fork rings sit at x = -6.5 (L) or +6.5 (R).
- Forks never change your gun (haste-compiler's 6 s of Splash is a twist grant through `PF.guns.temp`, not a gun change). The upstream label reads "fork of owner/repo" next to the landmark.

## 8. All 63 repos

How to read Table A:

| column | meaning |
|---|---|
| started | timeline.date (section 5.1) |
| basis | FC first commit; OC his first dated own commit; FH fork HEAD, the approximate fork date; LU listing updated, no commits |
| updated | the listing's date; LIVE means within 30 days of 2026-12-19 |
| fork | orig, mirror or patched, with the vine side L or R |
| role | hero or twist |
| gun | the family and level an original's language ring gives |
| rings / R | count and radius in m |
| stars / forks | the listing on 2026-12-19 |
| motes, bugs | per section 4.4 and 4.5 |
| sec | slot seconds |
| t0 / s0 | slot start in seconds and metres at nominal speed |

`tools/build-data.py` parses these two tables between their markers. Keep the column order. Never put a pipe character inside a cell.

### Table A: facts and numbers
<!-- table:repos:start -->
| # | repo | era | started | basis | updated | language | family | crest | fork | role | gun | rings | R | stars | forks | motes | bugs | sec | t0 | s0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | aeyakovenko.github.io | I | 2013-05-29 | FC | 2017-12-15 | HTML | web | paper | orig | twist | splash 3 | 3 | 2.6 | 3 | 2 | 16 | 0 | 3.0 | 1.0 | 40 |
| 2 | aws | I | 2013-12-30 | FH | 2013-12-30 | Haskell | haskell | web | mirror L | twist | - | 1 | 1.6 | 0 | 0 | 0 | 0 | 2.5 | 4.0 | 160 |
| 3 | solar | I | 2014-12-26 | FC | 2015-03-08 | JavaScript | web | web | orig | hero | splash 2 | 1 | 2.1 | 1 | 0 | 9 | 3 | 15 | 7.1 | 285 |
| 4 | rbm | I | 2015-02-28 | FC | 2016-01-27 | Haskell | haskell | neuron | orig | hero | thunk 6 | 5 | 4.49 | 54 | 11 | 16 | 9 | 15 | 23.3 | 939 |
| 5 | haste-compiler | I | 2015-05-19 | OC | 2015-05-20 | Haskell | haskell | lambda | patched R | twist | - | 1 | 1.6 | 0 | 0 | 2 | 2 | 3.5 | 38.3 | 1548 |
| 6 | prep | I | 2016-03-20 | FC | 2016-07-09 | C | cfam | lambda | orig | twist | pulse 1 | 1 | 1.6 | 0 | 0 | 6 | 2 | 3.5 | 44.2 | 1788 |
| 7 | scala-99 | I | 2016-04-12 | FC | 2016-07-06 | Scala | scala | lambda | orig | twist | thunk 1 | 1 | 1.6 | 0 | 0 | 9 | 2 | 3.5 | 47.7 | 1932 |
| 8 | mesos-edsl | I | 2016-05-12 | FC | 2016-07-27 | Scala | scala | rack | orig | twist | thunk 3 | 1 | 2.89 | 5 | 0 | 12 | 5 | 4.4 | 51.2 | 2076 |
| 9 | scala | I | 2016-05-12 | FC | 2016-08-09 | Scala | scala | lambda | orig | twist | thunk 1 | 1 | 1.6 | 0 | 0 | 4 | 2 | 3.5 | 55.6 | 2258 |
| 10 | scoogle | I | 2016-07-08 | FC | 2016-07-08 | Scala | scala | web | orig | twist | thunk 1 | 1 | 1.6 | 0 | 0 | 2 | 2 | 3.5 | 59.1 | 2403 |
| 11 | PrefixSumFramework | I | 2016-07-14 | OC | 2016-07-14 | Scala | scala | rack | patched L | twist | - | 1 | 1.6 | 0 | 0 | 2 | 2 | 3.5 | 62.6 | 2549 |
| 12 | distcc | I | 2016-08-16 | FH | 2016-09-15 | C | cfam | rack | mirror R | twist | - | 1 | 1.6 | 0 | 0 | 0 | 2 | 3.5 | 66.1 | 2696 |
| 13 | erlang99 | I | 2016-08-19 | FC | 2016-08-23 | Erlang | erlang | lambda | orig | twist | thunk 1 | 1 | 1.6 | 0 | 0 | 8 | 2 | 3.5 | 69.6 | 2843 |
| 14 | gen_socket | II | 2016-09-20 | OC | 2016-09-28 | Erlang | erlang | rack | patched L | twist | - | 1 | 1.6 | 0 | 0 | 9 | 3 | 3.5 | 82.1 | 3374 |
| 15 | dcos | II | 2016-09-21 | OC | 2017-02-16 | Python | python | rack | patched R | twist | - | 1 | 1.6 | 0 | 0 | 9 | 3 | 3.5 | 85.6 | 3523 |
| 16 | weight-loss | II | 2016-10-02 | FH | 2016-10-02 | Python | python | neuron | mirror L | twist | - | 1 | 1.6 | 0 | 0 | 0 | 3 | 3.5 | 89.1 | 3672 |
| 17 | dcos-erlang-bootstrap | II | 2016-10-07 | FC | 2016-10-07 | Makefile | cfam | rack | orig | twist | spec 1 | 1 | 1.6 | 0 | 0 | 2 | 3 | 4.5 | 92.6 | 3823 |
| 18 | tcp_metrics | II | 2016-10-07 | LU | 2016-10-07 | none | none | rack | orig | twist | - | 0 | 1.6 | 0 | 0 | 0 | 0 | 3.0 | 97.1 | 4016 |
| 19 | toaster | II | 2016-12-30 | FC | 2017-01-18 | C | cfam | rack | orig | hero | pulse 5 | 4 | 3.86 | 22 | 5 | 10 | 13 | 18 | 100.1 | 4146 |
| 20 | options | II | 2017-01-31 | FC | 2017-02-19 | Haskell | haskell | lambda | orig | twist | thunk 2 | 2 | 2.1 | 1 | 1 | 10 | 6 | 4.05 | 119.3 | 4981 |
| 21 | mesos | II | 2017-02-16 | OC | 2017-02-17 | C++ | cfam | rack | patched R | twist | - | 2 | 2.1 | 1 | 1 | 4 | 6 | 4.05 | 123.3 | 5158 |
| 22 | corrode | II | 2017-03-22 | OC | 2017-03-23 | Haskell | haskell | lambda | patched L | twist | - | 2 | 2.1 | 1 | 1 | 4 | 6 | 4.05 | 127.4 | 5336 |
| 23 | keras-rl | II | 2017-03-27 | OC | 2017-03-27 | Python | python | neuron | patched R | twist | - | 2 | 2.1 | 1 | 1 | 2 | 6 | 4.05 | 131.4 | 5514 |
| 24 | websocket | II | 2017-07-18 | FH | 2017-07-18 | Go | go | web | mirror L | twist | - | 2 | 2.1 | 1 | 1 | 0 | 6 | 4.05 | 135.5 | 5694 |
| 25 | rust-brotli | II | 2017-07-20 | FH | 2017-07-20 | Rust | rust | crate | mirror R | twist | - | 2 | 2.1 | 1 | 1 | 0 | 6 | 4.05 | 139.5 | 5874 |
| 26 | loom-1 | III | 2017-10-30 | OC | 2018-03-28 | Cuda | cuda | chip | patched L | hero | - | 3 | 2.6 | 3 | 2 | 18 | 8 | 16 | 146.6 | 6189 |
| 27 | whitepaper | III | 2017-12-12 | OC | 2018-02-12 | TeX | tex | paper | patched R | twist | - | 2 | 2.1 | 1 | 1 | 16 | 6 | 4.05 | 162.6 | 6907 |
| 28 | slack-invite-automation | III | 2018-01-08 | FH | 2018-01-08 | JavaScript | web | web | mirror L | twist | - | 2 | 2.1 | 1 | 1 | 0 | 6 | 4.05 | 167.8 | 7143 |
| 29 | demo-dapp | III | 2018-01-28 | OC | 2018-01-29 | JavaScript | web | web | patched R | twist | - | 2 | 2.1 | 1 | 1 | 2 | 6 | 4.05 | 171.9 | 7326 |
| 30 | solana-perf-libs | III | 2018-03-21 | OC | 2019-10-04 | Cuda | cuda | chip | patched L | twist | - | 2 | 2.39 | 2 | 1 | 5 | 7 | 4.2 | 175.9 | 7510 |
| 31 | bincode | III | 2018-06-18 | FH | 2018-06-18 | Rust | rust | crate | mirror R | twist | - | 2 | 2.1 | 1 | 1 | 0 | 6 | 4.05 | 180.1 | 7702 |
| 32 | recycler | III | 2018-09-19 | OC | 2018-09-19 | Rust | rust | crate | patched L | twist | - | 2 | 2.1 | 1 | 1 | 4 | 6 | 4.05 | 184.2 | 7887 |
| 33 | sputnikvm | III | 2018-11-14 | FH | 2019-02-05 | Rust | rust | chip | mirror R | twist | - | 2 | 2.39 | 2 | 1 | 0 | 7 | 4.2 | 188.2 | 8074 |
| 34 | bv-rs | III | 2019-01-15 | OC | 2019-01-16 | Rust | rust | crate | patched L | twist | - | 2 | 2.1 | 1 | 1 | 2 | 6 | 4.05 | 193.6 | 8323 |
| 35 | appendvec | III | 2019-02-08 | FC | 2019-04-09 | Rust | rust | crate | orig | twist | bolt 2 | 2 | 2.1 | 1 | 1 | 9 | 6 | 4.05 | 197.7 | 8511 |
| 36 | rayoff | III | 2019-11-20 | FC | 2019-11-27 | Rust | rust | rack | orig | twist | bolt 2 | 2 | 2.39 | 2 | 1 | 9 | 7 | 4.2 | 202.9 | 8752 |
| 37 | example-helloworld | III | 2020-04-30 | FH | 2020-05-27 | JavaScript | web | web | mirror R | twist | - | 2 | 2.1 | 1 | 1 | 0 | 6 | 4.05 | 209.0 | 9039 |
| 38 | solana-program-library | III | 2020-06-30 | OC | 2023-03-06 | Rust | rust | web | patched L | twist | - | 3 | 2.76 | 4 | 3 | 14 | 9 | 4.55 | 213.0 | 9229 |
| 39 | bips | III | 2021-04-25 | FH | 2021-04-28 | Python | python | paper | mirror R | twist | - | 2 | 2.1 | 1 | 1 | 0 | 6 | 4.05 | 219.9 | 9555 |
| 40 | token-omnibus | III | 2022-01-05 | FC | 2022-01-08 | Rust | rust | crate | orig | twist | bolt 4 | 3 | 3.55 | 14 | 4 | 9 | 11 | 4.99 | 226.2 | 9854 |
| 41 | turbine | III | 2022-03-10 | FC | 2023-08-03 | Rust | rust | rack | orig | hero | bolt 3 | 3 | 2.89 | 5 | 2 | 10 | 9 | 15 | 231.2 | 10091 |
| 42 | tower_sim | III | 2022-08-08 | FC | 2022-09-07 | Rust | rust | rack | orig | hero | bolt 3 | 3 | 3.0 | 6 | 4 | 15 | 10 | 15 | 246.9 | 10839 |
| 43 | test_interface | III | 2023-05-28 | FC | 2023-05-28 | Rust | rust | paper | orig | twist | bolt 4 | 3 | 3.1 | 7 | 2 | 4 | 10 | 4.66 | 264.2 | 11671 |
| 44 | solana | III | 2023-06-07 | FH | 2026-12-08 LIVE | Rust | rust | chip | mirror L | twist | - | 3 | 3.68 | 17 | 4 | 0 | 12 | 5.06 | 268.9 | 11895 |
| 45 | solana-improvement-documents | III | 2023-08-09 | OC | 2023-08-09 | none | none | paper | patched R | twist | - | 2 | 2.89 | 5 | 1 | 12 | 9 | 4.48 | 273.9 | 12140 |
| 46 | bunker_coin | IV | 2024-04-01 | FC | 2025-06-23 | TeX | tex | paper | orig | hero | spec 6 | 5 | 4.5 | 58 | 16 | 4 | 15 | 14 | 283.6 | 12610 |
| 47 | starknet-rs | IV | 2025-06-19 | FH | 2025-06-19 | Rust | rust | web | mirror L | twist | - | 3 | 2.76 | 4 | 3 | 0 | 9 | 4.55 | 300.3 | 13421 |
| 48 | percolator | IV | 2025-10-19 | FC | 2026-11-25 LIVE | Rust | rust | lattice | orig | hero | bolt 10 | 8 | 4.5 | 573 | 190 | 22 | 22 | 18 | 305.3 | 13668 |
| 49 | percolator-prog | IV | 2025-12-31 | FC | 2026-11-24 LIVE | Rust | rust | lattice | orig | twist | bolt 6 | 7 | 4.18 | 35 | 54 | 24 | 16 | 5.77 | 323.3 | 14552 |
| 50 | percolator-match | IV | 2026-01-04 | FC | 2026-11-24 LIVE | Rust | rust | lattice | orig | twist | bolt 4 | 5 | 3.5 | 13 | 18 | 8 | 13 | 5.25 | 330.3 | 14896 |
| 51 | percolator-cli | IV | 2026-01-04 | FC | 2026-12-19 LIVE | TypeScript | web | lattice | orig | twist | splash 7 | 8 | 4.5 | 126 | 91 | 20 | 19 | 6.0 | 335.5 | 15156 |
| 52 | percolator-stress-test | IV | 2026-02-12 | FC | 2026-06-04 | Rust | rust | lattice | orig | twist | bolt 4 | 4 | 3.26 | 9 | 5 | 14 | 11 | 7.0 | 341.5 | 15454 |
| 53 | percolator-meta | IV | 2026-03-05 | FC | 2026-08-02 | Rust | rust | lattice | orig | twist | bolt 5 | 5 | 4.0 | 27 | 17 | 21 | 14 | 5.42 | 348.5 | 15803 |
| 54 | mcp | IV | 2026-03-07 | OC | 2026-03-07 | Rust | rust | rack | patched R | twist | - | 3 | 3.18 | 8 | 2 | 4 | 10 | 4.71 | 354.0 | 16074 |
| 55 | dts02-6502-signer | IV | 2026-10-27 | FC | 2026-10-28 | Python | python | paper | orig | hero | splash 4 | 3 | 3.45 | 12 | 4 | 6 | 11 | 14 | 359.6 | 16360 |
| 56 | 3sat | IV | 2026-11-23 | FC | 2026-12-02 LIVE | Lean | lean | crystal | orig | hero | proof 4 | 3 | 3.26 | 9 | 3 | 19 | 10 | 15 | 373.6 | 17067 |
| 57 | percolator-lean | IV | 2026-11-25 | FC | 2026-12-19 LIVE | Lean | lean | lattice | orig | twist | proof 5 | 6 | 3.89 | 23 | 26 | 19 | 14 | 5.48 | 388.6 | 17826 |
| 58 | lean-svm | IV | 2026-11-25 | FC | 2026-12-19 LIVE | Lean | lean | crystal | orig | hero | proof 7 | 6 | 4.5 | 88 | 28 | 19 | 17 | 16 | 394.1 | 18105 |
| 59 | lean-svm-jit | IV | 2026-11-29 | FC | 2026-12-11 LIVE | Rust | rust | chip | orig | hero | bolt 5 | 3 | 3.64 | 16 | 2 | 14 | 11 | 14 | 410.1 | 18922 |
| 60 | sbpf | IV | 2026-11-29 | OC | 2026-11-30 LIVE | Rust | rust | chip | patched L | twist | - | 2 | 1.6 | 0 | 1 | 10 | 5 | 3.85 | 424.1 | 19639 |
| 61 | open-math-agents | IV | 2026-12-01 | FH | 2026-12-01 LIVE | Lean | lean | crystal | mirror R | twist | - | 1 | 2.1 | 1 | 0 | 0 | 5 | 3.85 | 428.0 | 19837 |
| 62 | svm-antt | IV | 2026-12-18 | FC | 2026-12-18 LIVE | none | none | crystal | orig | twist | spec 2 | 1 | 2.1 | 1 | 0 | 14 | 5 | 3.85 | 431.8 | 20035 |
| 63 | percolator-rattle | IV | 2026-12-18 | FC | 2026-12-19 LIVE | Python | python | lattice | orig | twist | splash 4 | 3 | 3.1 | 7 | 4 | 15 | 10 | 6.0 | 435.7 | 20235 |
<!-- table:repos:end -->

Checks the build enforces:
- 63 rows; stars sum to 1,177 and forks to 522.
- Eras of 13 / 12 / 20 / 18.
- 13 LIVE, 13 mirror, 17 patched.
- Motes total 498, bugs 464 and rings 162.
- The tip at t 441.7 s and s 20,547 m.

### Table B: the twist of every repo
Each twist is built from the shared primitives in section 10. Twist ids are the keys in `js/twists/early.js` (eras I and II) and `js/twists/late.js` (eras III and IV).

<!-- table:twists:start -->
| # | repo | twist id | the twist, in one line, from its research fields |
|---|---|---|---|
| 1 | aeyakovenko.github.io | homepage_frame | A floating index.html frame, his 2013-2017 homepage, with three panels titled 'HOFs in CPP', 'counting args in CPP' and 'compile time assert'; its centre ring is the first ring of the run (steer tutorial). |
| 2 | aws | first_vine | First fork vine: a glass lambda-arch on a glass vine stamped 'fork of aristidb/aws'; one tight ring that chimes going in and again coming out (its Transaction typeclass: one request, one response). |
| 3 | solar | hero | HERO 9.1: the gravity sling round the sun, earth, luna and jupiter. |
| 4 | rbm | hero | HERO 9.2: fly between the I and H layers, 54 stars spell 54; it learns your favourite cells and fires on them at the Reef gate. |
| 5 | haste-compiler | js_trail | Haskell compiled to JavaScript: threading it turns your trail JavaScript yellow #f1e05a and your auto-fire into Splash for 6 s; badge: his one commit 'Add support for 7.10.1'. |
| 6 | prep | dijkstra_path | Ten node buoys joined by beams (graph.c: random 10-node, 50-edge graph, weights 1 to 10); the heap-driven Dijkstra path lights gold and carries its 6 motes; Prim and Floyd-Warshall beams stay unlit (written, never called). |
| 7 | scala-99 | property_swarm | 22 harmless list-cubes (its 22 ScalaCheck properties) tumble across the corridor as a shooting gallery; each pop checks one property (counter n / 22), beside a sign of its commit messages 'up to p13', 'up to p15', 'p17'. |
| 8 | mesos-edsl | orelse_rings | A big ring labelled '10 CPU, 2048 MB, uname -a' shuts 1 s before you arrive unless you are already lined up; its orElse fallback, a small '1 CPU, 128 MB' ring, opens just behind; no lane back (state cannot be backtracked). |
| 9 | scala | hollow | The plainest landmark: a hollow outline of a spiral tower (both main.scala files are 0 bytes, build.sbt names the project 'empty'); its ring is a dashed outline that still counts. |
| 10 | scoogle | searchlight | A search kiosk on port 8080 sweeps a searchlight that reveals its fog-hidden ring and lights three shelves it indexes: ScalaCheck 1.13.0, cats 0.6.0, Mesos 0.28.1 (the libraries mesos-edsl uses). |
| 11 | PrefixSumFramework | prefix_tree | A binary tree of 255 node lights over 1 to 128 (padded to a power of two, 2n-1 nodes) whose nodes flash their sums x + y as you pass; its 2 motes sit at the root; badge: his one commit closed the README's unterminated code fence. |
| 12 | distcc | compile_farm | Three ghost gliders join you and fire with you for 4 s at 2.6x fire rate ('three machines are 2.6 times faster than one'). |
| 13 | erlang99 | nine_trials | Nine small gates named for its nine functions (last, penultimate, nth, reverse, nelems, palindrome, flatten, compress, group); the ninth, group, is sealed from outside (tested but not exported), so pass beside it. |
| 14 | gen_socket | socket_tunnel | Five self-sealing socket gates shut the moment you leave each one (rsrc_sock_dtor closes the descriptor when the handle drops); a sixth netlink gate is a short cut straight to the kernel. |
| 15 | dcos | conveyor | A build-and-release conveyor carries three package crates (Mesos, Marathon, AdminRouter) across the corridor; its ring rides the belt and its pin label re-pins mid-segment (his 20 commits re-pin minuteman and navstar). |
| 16 | weight-loss | sleep_fast | Two pickups from its README's sample output: sleep (-0.7369, the strongest loss) shrinks your hitbox 15% for the rest of Cluster Canyon; nosleep (+0.6654) is a bug. |
| 17 | dcos-erlang-bootstrap | crane | A scaffolding crane: threading its ring makes it hoist the hollow frame of the next repo, tcp_metrics (its Makefile sets PACKAGE ?= tcp_metrics); the crane's sign also names urilib (circle.yml). |
| 18 | tcp_metrics | vacuous | The vacuous declaration: an empty frame as wide as the corridor, lit if the crane raised it, dim if not; no ring, it commits itself (no commits, no files: 1 of 63, vacuous). |
| 19 | toaster | hero | HERO 9.3: 17 failure-injection doors, test count 17, coverage to 100%. |
| 20 | options | put_spread | A put-spread shield: thread it and the next sorry within 30 s is absorbed; its arch spans an 85% and an 80% strike mark (Alg (0.85, 0.8) 300 0.001 0.55). |
| 21 | mesos | fork_vfork | Two rings, fork() and vfork(): fork spawns an independent clone glider for 5 s; vfork spawns it at once but freezes your streak (no gains, no losses) until it exits (his two one-line changes, branch vfork). |
| 22 | corrode | transmute | C to Rust: the grey C monolith beside it rusts into a copper gear statement by statement as you pass; a mistranslated break bug hides inside and shows only in its trace-lantern light (his Debug.Trace commits). |
| 23 | keras-rl | rival_dqn | A rival DQN drone races you through the segment, clumsy at first; it keeps its step count between runs (his start_step change), so it starts sharper every replay ('so you can watch it learn. How cool is that?'). |
| 24 | websocket | ping_pong | A Go tunnel ring tethered to a hub tower: the hub pings every 0.54 s and the ring stays open only while you answered the last ping inside its tether (54 s ping, 60 s pong wait, at 1/100 time). |
| 25 | rust-brotli | no_stdlib | Accordion: the corridor squeezes to half width for 1.5 s, then springs back; pickups inside the squeeze count double (a decompressor that optionally avoids the stdlib). |
| 26 | loom-1 | hero | HERO 9.4: the clock wakes; the road re-weaves into a SHA-256 hash chain from the genesis seed. |
| 27 | whitepaper | spools | A giant fluttering page, 'Loom: A new architecture for a high performance blockchain v0.8.9'; three Spool drones fly with you for 6 s and re-execute (pop) bugs; a 710k TPS speed line runs along the road. |
| 28 | slack-invite-automation | invite_gate | An envelope door that opens only if you thread its small token ring first or dodge its 3 captcha bugs; on a replay after you threaded it once, it shows already_invited and still counts as success. |
| 29 | demo-dapp | listings | Three listing panels (lister, IPFS hash, price, unitsAvailable from contracts/Listing.sol) float over the road; its ring sits in an 18-line crate, his Dockerfile, his only commit here. |
| 30 | solana-perf-libs | gpu_lanes | The corridor splits into 8 GPU lanes (up to 8 GPUs, 64 threads per block); threading its ring verifies them in parallel and collects every mote in all 8 lanes at once. |
| 31 | bincode | zero_fluff | Zero-fluff packing: 24 road tiles fold into a 24-byte strip (8 bytes of length, 4 per float, two x/y entities) and unfold unchanged behind you; its rings sit at the fold. |
| 32 | recycler | landfill | Landfill: every star and mote you missed in the previous two repos drops into a pit and is reset and re-issued once in front of you (allocate() pops the landfill before building new). |
| 33 | sputnikvm | satellite | A Sputnik satellite drone orbits you for the segment and collects anything within 4 m; its VM cube has six sockets labelled Ethereum Classic, Ethereum, Ellaism, Expanse, Musicoin and Ubiq. |
| 34 | bv-rs | get_ref | A row of on/off bit tiles; its ring commits even while you are stunned after a hit, because reading a bit no longer needs write access (his one-line change: BitVec::get takes &self). |
| 35 | appendvec | append_only | An append-only stack of record slabs fills from the bottom as you collect; once full it refuses new pickups (append_account returns None), so take its motes before it fills itself. |
| 36 | rayoff | thread_pool | Summons navigator.hardwareConcurrency - 1 drones (clamped 1 to 7) that, with you, claim motes off one shared counter (an atomic fetch_add on work_index) until the batch is done. |
| 37 | example-helloworld | hello_counter | A greeting shrine whose ring shows how many rings you have ever threaded across all runs, then adds this one ('get back the number of times "hello" has been sent'). |
| 38 | solana-program-library | swap_shelf | A slalom past five program shelves (token, token-swap, stake-pool, governance, token-lending); its fork rings sit on the token-swap shelf, where his 'Token swap (#50)' PR landed. |
| 39 | bips | bip_slivers | 141 thin proposal slivers line the corridor, tinted like its README table: 43 green (Final, Active), 10 yellow (Proposed), 42 red (Rejected, Withdrawn, Replaced, Obsolete), 46 plain; its rings sit in the yellow gap. |
| 40 | token-omnibus | merkle_root | Its 14 stars hang on the leaves of a Merkle tree; each caught leaf lights its 20-hash path toward one 32-byte root, and catching all 14 relights the root (+100). |
| 41 | turbine | hero | HERO 9.5: 64 shreds through 200 relays x 49; recover 33 of one block, never mix blocks. |
| 42 | tower_sim | hero | HERO 9.6: three partitions, doubling lockouts; ride the heaviest fork before the light one is pruned. |
| 43 | test_interface | keyhole | A keyhole-shaped ring (one public Token form); its landmark is a dashed outline (a one-file sketch, no Cargo project) with a counter that ticks on every ring you thread this run (the sketch's transfer counter). |
| 44 | solana | sprint | 'a high performance blockchain': a 1.5x sprint for 3 s on a rushing wind; 372 thin branch threads fan out from its landmark (the fork's 372 branches). |
| 45 | solana-improvement-documents | fraud_proof | Four side-branch draft pages float by (SIMD-0003, SIMD-0010, SIMD-0023 APEX, SIMD-0065); threading grants one Fraud Proof: at 0 pips it re-runs and overturns the failure once (1 pip back, no rollback). |
| 46 | bunker_coin | hero | HERO 9.7: low-bandwidth shortwave pass; any 32 of 96 frames rebuild the block and print a golden ticket. |
| 47 | starknet-rs | gear_ring | A rotating gear ring with one tooth gap; thread it when the gap lines up; a label quotes its description 'Complete Starknet library in Rust™' (nothing is stamped on the gear). |
| 48 | percolator | hero | HERO 9.8: the slab, 435 of 826 cells lit, 573-star galaxy, 190 fork threads, fork shower. |
| 49 | percolator-prog | quarantine | The corridor floor becomes a slab of 5,492 asset slots (1,909 B each, one 10 MiB slab); one faulty slot glows red and a sorry taken inside it does not reset your streak (bad debt cannot drain another district). |
| 50 | percolator-match | bid_ask | Bid and ask walls lock onto your x and arrive 1.2 s later 2.5 m either side (bid rounds down, ask rounds up, 9950 and 10050 over 10000); hold your line and both miss; up to 16 bugs fill in one batch. |
| 51 | percolator-cli | keepers | 126 stars burst from a terminal of TypeScript tiles and settle onto three strands; its 91 forks launch ceil(91/4) = 23 keeper wingmen (its keepers, monitor and canary scripts) that fly with you to the tip; each catches one escaping bug before it can latch, then is used up. |
| 52 | percolator-stress-test | armageddon | 12_armageddon: the road drops 30 m in 1 s (its 50% crash) under a cosmetic cloud of 2,000 traders, about 90% leaning long, with a 10x whale bug and insurance 0; 20 margin gates of 100 traders flash across the corridor over 4 s and each one you fly through saves its 100; save 8 or more (40%, beating its committed 200-run mean of about 65% liquidated, roughly 1,300 of 2,001) for the medal. |
| 53 | percolator-meta | month_gates | Six 30-day month gates (its default bootstrap) hold its 27 stars; any star still in a gate as you pass is burned in a puff ('It never mints. Unclaimed genesis allocations are burned.'). |
| 54 | mcp | proposers | 16 proposer drones race ahead carrying motes into one leader ring; 200 relay dots light as you pass and the leader ring opens at 120 attestations (Multiple Concurrent Proposers, not the Model Context Protocol). |
| 55 | dts02-6502-signer | hero | HERO 9.9: skim a W65C02S breadboard, avoid locked banks, key the 4x4 keypad, sign 2 of 3. |
| 56 | 3sat | hero | HERO 9.10: 9 clause gates of 3 literals; SAT topples a domino chain at Wall A, which stays OPEN. |
| 57 | percolator-lean | evil_matcher | EvilMatcher mini-boss: a big test-only bug (24 HP) fires eight volleys, one per attack mode, at eight position pods that share free cash, and its reach stops at the one pod delegated to it (blast radius); volleys are labelled only with the modes the research names (over-filling, breaking the taker's limit price, stale replay, bad return magic, a price at twice the mark, writing a read-only account), the other two as 'mode 7' and 'mode 8'; its ring is a proof seal. |
| 58 | lean-svm | hero | HERO 9.11: the compile tunnel Lean 4 to LCNF IR to sBPF v3; you come out as 352 B. |
| 59 | lean-svm-jit | hero | HERO 9.12: the lazy JIT; the world compiles only about 0.9 s ahead of you, along your line. |
| 60 | sbpf | jit_lever | A three-way lever, SBPF_JIT_BACKEND = lean, lean-lazy or agave, as three lanes: lean shows the next segment at once, lean-lazy draws only the blocks you fly through, agave is the stock JIT. |
| 61 | open-math-agents | qed_board | A wall of '?' tiles (54,956 problems, 52,983 open); agent drones lease tiles and renew every 0.5 s (its 5-minute lease at 1/600 time); thread its ring and one '?' becomes '∎' ('A proof checker, not a person, decides what counts.'); proof seal. |
| 62 | svm-antt | cpi_portal | A certificate plane solidifies as you approach; inside its portal a callee bug that touches your wingmen aborts and vanishes instead of costing them ('a CPI into another program cannot touch the caller's accounts'); proof seal. |
| 63 | percolator-rattle | vault | The final vault: 13 mirrored pods (its 13 ported Core instructions) flank a withdrawal-queue door that opens gold only if your run has no holes and no axioms, else on its warning light; it starts the console print; proof seal. |
<!-- table:twists:end -->

Card text (2 lines, from data, inserted with textContent only):
- **Line 1:** name · "fork of owner/repo" (forks) · language dot and name · ★ stars · fork glyph forks · "started" date · LIVE chip.
- **Line 2:** the description verbatim, with … if the listing truncated it. Otherwise the research quote in quotation marks, labelled "from the repo". Otherwise a fact line from the research summary, labelled "notes".
- **Exception:** percolator-cli always uses the first clause of its summary, verbatim: "TypeScript client library (src/lean/) and operations scripts (keepers, monitor, canary, deploy runbook) for percolator-lean, a Lean 4 perpetual-futures DEX compiled to Solana sBPF", labelled "notes". Its README quote, the rest of its summary and its detail (the live capture-the-flag and its prize amounts) are never shown anywhere in the game, codex included.
- The card appears 2.0 s before a repo's first ring, stays up to 2.5 s, and is clamped to 2 lines with an ellipsis (CSS line clamp). Line 1 drops the started date, then the language name, before it clips. The codex always shows every text in full.

## 9. The 12 hero set pieces

**Shared rules for every hero:**
- ds is given in seconds after the slot start at nominal speed (multiply by v for metres).
- Each hero places its own commit rings, which commit the repo exactly like any ring.
- Its success condition gives a hero bonus of 500 × multiplier.
- On entry there is a 0.35 s slow-motion at 0.6x (skipped with reduce motion) and the hero title card shows (name, year, one fact).
- All hero meshes are built at boot, hidden, and toggled. Nothing is allocated mid-flight.
- A hero's fail states cost a sorry unless stated otherwise.
- The stream emits `hero:start` when you cross the hero's s0 and `hero:end` when you leave it; the hero calls `ctx.hero.result(success, label)` once (no call counts as a failure at exit). Counters such as n/33 are HUD readouts (`PF.ui.hud.readout`, ARCHITECTURE 11.1), at most two at a time, cleared on exit.
- Anything that moves inside a set piece and matters for play (jupiter, shreds, curtains, waves, closing walls) is driven by progress time τ = (player s - s0) / v, not by the clock. Boosting or the sling then never desynchronises it from the player. Purely cosmetic motion may use the clock.

### 9.1 solar (2014-12-26, JavaScript, 1 star, 15 s, t0 7.1 s)
Research: a browser N-body simulation titled "Newtons law of planets" of sun, earth, moon (luna) and jupiter. G = 6.673e-11. One simulated day per step (secondsPerFrame = 60·60·24). Real masses. A ?bodies= URL parameter chooses which bodies to include.
- **Path:** the road dips 6 m at +0.3 s (over 0.8 s), curves 150° left around the sun between +0.6 and +3.6 s (radius ≈ 46 m), then eases 150° back right between +4.0 and +9.0 s (radius ≈ 77 m), so the mean heading returns to east, and climbs the 6 m back at +9.5 s. As path ops: `{at: 0.3, len: 0.8, climb: -6}`, `{at: 0.6, len: 3.0, turn: -150}`, `{at: 4.0, len: 5.0, turn: 150}`, `{at: 9.5, len: 1.0, climb: 6}`.
- **Timing against section 3.2:** the slot starts at t 7.1 s, so the ring at +2.2 s is at about 9.3 s and the fling at +3.0 s is at about 10.1 s.
- **Placement rule:** the orbits are scenery, drawn in world space around the sun (orbit lines and the bodies moving on them). Everything that matters for play (earth's motes, the jupiter hazard, the bugs) is placed in path space by ds, x and y, where the player meets it, as listed. Do not derive gameplay positions from the orbits: a path-space orbit around a point at ds +2.1 s cannot reach ds +4 s or later.
- **Bodies:**
  - Sun: centre at ds +2.1 s, x -26, y 6. Radius 11 m with a 16 m halo. It sits outside the corridor and cannot be hit.
  - Earth: radius 2.5 m, swinging past just outside the left edge (x -11) at ds +5.0 s. Luna circles it at 3 m, period 0.5 s. Both are cosmetic.
  - Jupiter: the hazard, a 4 m sphere at ds +7.5 s and y 6, crossing the corridor from x -14 to +14 as τ goes from 6.5 to 8.5 s (x = 14·(τ - 7.5)). It is at x 0 when you reach it, so pass with |x| ≥ 5 on either side. It comes in from the left, so you see it coming for a full second.
- **Gravity well**, from +0.6 to +3.6 s, centred on the sun: a_x = clamp(-26,000 / ((x + 26)² + (y - 6)² + 25), -30, 0) m/s², plus a pull of y toward 6 at a quarter of that strength, applied as section 4.2 says (about 1.9 m of sag at the cap).
- **Content:**
  - Ring: one language ring (Splash 2), R 2.1, at the apex (+2.2 s, x -5.5, y 6), on the sun side, so the pull helps you in.
  - Star: one at +2.6 s, x -7, y 8, just past the apex inside the pull.
  - Motes: 9 trailing earth on an arc inside the corridor from +4.0 to +6.0 s (x -7.5 to -4, y 5 to 7).
  - Bugs: 3 drifting in from the left edge (x -7 to -4, y 4 to 8) at +8.5 to +10.0 s.
  - The rest of the slot (+10 to +15 s): the road runs straight again with the "1 day per step" ticker, the system recedes behind you, and rbm's layers come into view ahead.
- **Sling:** passing +3.0 s gives speed x1.4, decaying to x1.0 over 2.5 s. FOV +10° for 0.6 s (none with reduce motion). The jump sound plays.
- **Labels:** "Newtons law of planets" (quoted as the repo's title), body names, and "1 day per step".
- **Success:** the ring threaded and jupiter not touched ("slingshot").
- **Fail:** jupiter (hurt + impact), bugs.

### 9.2 rbm (2015-02-28, Haskell, 54 stars, 11 forks, 15 s, t0 23.3 s)
Research: RBMs trained with contrastive divergence and MLPs with back-propagation, on Repa. An MNIST digit example records its learning as GIFs. Matrix types I (input nodes), H (hidden nodes) and B (batches). The README reports output/label correlation of 0.9697 to 0.9934 for every digit after 250k mini-batches of 5 at a 0.01 learning rate. Quote: "for each digit run the network backward".

**Part A (15 s)**
- **Layers:**
  - I layer: 12 × 6 glowing input dots on the road plane (y 0.3) from +0.5 to +11 s.
  - H layer: 8 × 3 hidden nodes on the ceiling (y 11.8).
  - Cosmetic weight lines join each H node to 3 I nodes (one instanced line mesh).
- **Curtains:** five contrastive-divergence curtains at +3.5, +7.0, +8.5, +10.0 and +11.2 s, placed between and after the digits so they never cut a stroke. Each is a vertical light plane across the corridor with two 4 × 3 m windows at seeded positions. The first curtain's windows sit on the line from the end of the 5 to the start of the 4, and each later window is reachable from the previous curtain's. Touching a curtain = sorry.
- **The 54 stars spell "54"** flat at y 4, as seven-segment strands you can ride (section 4.4). Each digit is 5 m wide (x -2.5 to +2.5). Vertical strokes run 15 m along s; horizontal strokes are slanted to run 20 m along s (slope 0.25).
  - "5" is one strand a, f, g, c, d (6, 5, 6, 5 and 5 stars) from +1.0 to +3.2 s.
  - "4" is the strand f, g, c (7, 6 and 7 stars) from +4.5 to +5.8 s, with b (7 stars) as a parallel strand beside f: ride one or the other.
  - A clean line catches 47 of the 54. The digits read as "54" from above (the title and finale shots and rbm's sky patch); in flight they are strands.
- **Ghost digits 0 to 9** hang in the H layer, blurred. Every 3 stars caught sharpens one.
- **Success (30 stars, all 10 sharp):** the label "output/label correlation 0.9697 to 0.9934 for every digit (README)".
- **Rings:** 5 at +12.0, +12.5, +13.0, +13.5 and +14.0 s, one of them the language ring (Thunk 6).
- **Bugs:** 9 on the weight lines.
- **Recording:** from rbm's exit to the Reef gate (about 35 s), time spent in each cell of a 4 × 4 grid over the corridor (4 m columns, 2.5 m rows) is summed.

**Part B, the reprise (6 s, first part of the Reef to Canyon gate stretch)**
- The label "for each digit run the network backward" (quoted). The H layer returns overhead.
- Waves at +1.0, +2.0, +3.0 and +4.0 s hit your 4 most-visited cells, most-visited first. Each cell's outline glows for 0.8 s with its share (for example "31% of your time"), then a 3-bug cluster fills it for 0.7 s.
- Success: no contact ("generalised"). Contact = sorry.
- If less than 5 s was recorded (for example after a debug jump), the 4 centre cells are used.

### 9.3 toaster (2016-12-30, C, 22 stars, 5 forks, 18 s, t0 100.1 s)
Research: "Incremental failure injection in C". Every error check goes through a TEST/CHECK goto macro, and a counter makes the 1st, then the 2nd, then the 3rd check fail on successive runs. In the README example, branch coverage rises from 50.00% to 84.62% of 52 branches and line coverage from 89.80% to 100% of 49 lines; the test finally passes at test count 17. The Makefile fails the build without 100%.
- **Landmark:** the giant toaster (model `toaster`) on the right at +9 s, 18 m out. Its coils glow and it pops toast at every door.
- **Doors:** 17 walls at +1.0 + 0.9·(n - 1) s for n = 1 to 17. Each spans the corridor as a 4 × 4 grid of 4 × 2.5 m slots.
- **Injection:** door n has min(n, 12) blocked slots (red, "injected"), cumulatively: each door blocks one more seeded slot than the one before. At least one open slot of each door is within one slot (Chebyshev distance 1) of an open slot of the previous door; self-test asserts it.
- **Door 17** swings fully open: "test count 17: passed".
- **Coverage meter** on the toaster: "branches 50.00% to 84.62% of 52" and "lines 89.80% to 100% of 49", interpolated by doors passed and final at door 17.
- **Content:**
  - Stars 22: one in an open slot of each door 1 to 17, and 5 inside door 17.
  - Bugs 13, one in each gap from door 4 to 16, drifting.
  - Rings 4 at +16.0 to +17.5 s (Pulse 5).
- **Success:** all 17 doors without a sorry ("100% coverage").
- **Fail:** a blocked slot. The panel bursts, a toast pops and you take a sorry.

### 9.4 loom-1 (2017-10-30, Cuda, fork of garious/loom, patched 409/436, 16 s, t0 146.6 s): the clock wakes
Research:
- The Oct 2017 to Mar 2018 Loom codebase.
- ccode/genesis/main.c runs an endless SHA-256 chain seeded with the 64-byte block 'AnatolyYakovenko11/2/201712pmPST' written twice, recording count and hash every 2^20 hashes.
- The README lists a -s Spool mode that a 2018-02-25 commit removed, so HEAD runs only as a Loom (-l).
- Quote: "encoding passage of time as data into the ledger".

The set piece:
- **Arrival:** the Era III gate ends the plank road. Six giant spools (model `loom_spool`) stand on each side from +0 to +12 s, and copper warp threads rise from them to a point far ahead.
- **The clock wakes (+1.0 s):**
  - The genesis tile under you shows the seed text twice.
  - A wave flips the road planks into hash tiles at 400 m/s to the horizon (2.5 s). Each tile is stamped with 8 hex characters of the chain.
  - From now on the HUD shows the running hash.
  - The chain is precomputed by the build: h0 = SHA-256(seed64), h(i+1) = SHA-256(the 32 raw bytes of h(i)), 2,600 entries, one per 6 m row of hash tiles from here to the tip (about 2,455 rows; ARCHITECTURE 10). It is labelled "illustrative SHA-256 chain from loom-1's genesis seed", not loom-1's checkpoint file.
- **Checkpoint hoops:** 6 bonus hoops (R 1.8) at +3, +5, +7, +9, +11 and +13 s, labelled "1·2^20 hashes" to "6·2^20 hashes". Each carries 3 of its 18 motes.
- **Spool lane:** x < -3 is marked "-s Spool" with a dashed edge; the rest is "-l Loom". The Spool lane flickers from +6.5 s and dissolves at +8.0 s ("Spool mode removed 2018-02-25"). Being in it between +8.0 and +9.0 s = sorry.
- **Content:**
  - Stars 3: on the genesis tile, at hoop 3 and at hoop 6.
  - Rings 3: copper fork rings on side L at +14.0 to +15.5 s. No gun change.
  - Bugs 8.
  - The whitepaper page (the next repo) is visible ahead from +10 s.
- **Success:** all 6 hoops ("verified history").

### 9.5 turbine (2022-03-10, Rust, 5 stars, 2 forks, 15 s, t0 231.2 s)
Research (src/main.rs):
- BATCH_SIZE = 64 shreds and RECOVER_SIZE = 33.
- Level 0 has 200 nodes, and each retransmits to 49 level-1 nodes (200 + 200 × 49 = 10,000).
- main() runs only turbine_recoverable_duplicate_blocks: relays with ids below 100 send block 1 to odd recipients and block 2 to even. A node holding shreds of both blocks cannot recover.

The set piece:
- **Leader:** model `turbine_leader` at +13 s, centred and high (y 20), facing you, inside a 25 m ring of 200 relay dots. Each relay sprays sparks (cosmetic, 600 live particles at most).
- **Shreds:** 128 shreds (set-piece tokens, section 4.4) stream toward you between +1.0 and +11.0 s, about 6.4 per block per second, catch radius 1.4 m, at y 3 to 9 (each column's shreds step at most 2 m in y between neighbours, so a column is a ridable strand):
  - Four columns, 4 m apart and interleaved like the code's odd and even recipients: block 1 at x -6 and +2, block 2 at x -2 and +6. Each column carries 32 shreds.
  - Block 1 is 64 copper `#dea584` diamonds; block 2 is 64 slate `#6f8fa8` squares.
  - Riding one column you can wander ±2.6 m without touching the next column. One column holds only 32, so reaching 33 means crossing the other block's column once, through a gap between its shreds (about 15 m apart): the one real skill beat.
- **Rule:** the first shred you catch picks your block, and you need 33 of it (counter n/33, a HUD readout). Catching a shred of the other block after that means "mixed shreds: cannot recover": the counter shatters with the fail sound. That costs no bonus and no sorry.
- **Success:** 33 of one block and none of the other ("block recovered"). Its 5 stars burst out of the leader into your path at +11.5 to +12.5 s. Without success the stars do not appear this run.
- **Content:** bugs 9 (bad relays drifting across columns); rings 3 at +13.0 to +14.5 s (Bolt 3).
- **Label:** "64 shreds, 33 to recover, 200 relays × 49 = 10,000 nodes".

### 9.6 tower_sim (2022-08-08, Rust, 6 stars, 4 forks, 15 s, t0 246.9 s)
Research:
- 1,000 nodes, and subcommittees of 200 random picks seeded by the epoch.
- Each vote starts at lockout 2 and doubles when it equals the next newer vote's. The oldest vote roots at 2^16 (DEPTH = 16).
- Every 256 slots the network splits into three partitions that heal one at a time.

The set piece:
- **Partitions:** from +1.0 s the corridor splits into 3 lanes: x -8 to -4.4, -1.8 to +1.8 and +4.4 to +8 (centres -6.2, 0, +6.2). Each divider is a row of vote towers (model `vote_tower`, 2.6 m square, full corridor height), one every 24 m, so the gaps between towers are about 21 m (0.45 s): enough to slip across in 0.2 s.
- **Weights:** each lane shows its fork weight as a vote count, seeded and redrawn at each event. Every tower is always full height (one base plus one block stretched to 11 m, about 56 towers in all); a lane's weight lights one seam per vote (up to 7) on the towers beside it and shows on their number plates.
- **Events:** 4 partition events at +3, +6, +9 and +12 s ("every 256 slots"). The lightest lane flashes 1.2 s before; at the event a prune wall closes it for 1.5 s; then it heals with new weights. The 1.2 s warning always leaves time to leave a closing lane through one divider. Reaching the heaviest lane can take two dividers: that is the bonus challenge, never a fail.
- **Your vote tower** (a HUD readout, ARCHITECTURE 11.1): each event survived in the heaviest lane adds a vote. The game compresses four doublings into each event, so the lockouts read 2^4, 2^8, 2^12 and 2^16, and after the 4th event the bottom vote roots, with the label "a vote roots at lockout 2^16 (DEPTH = 16); each event here stands for four doublings".
- **Content:**
  - Stars 6: one over the heaviest lane at each event and 2 at the root.
  - Rings 3 at +13.5 to +14.5 s (Bolt 3).
  - The skid sound plays when you cross a divider.
- **Success:** in the heaviest lane at all 4 events ("rooted").
- **Fail:** being in the pruned lane when the wall closes (sorry, and you are pushed to the nearest open lane), or hitting a tower.

### 9.7 bunker_coin (2024-04-01, TeX, 58 stars, 16 forks, 14 s, t0 283.6 s): Proof Coast opens
Research:
- One LaTeX file with the title and abstract of "BunkerCoin: A Low Bandwidth, Shortwave Radio-Compatible Blockchain Protocol", dated April 1st, 2024.
- A recursive Poseidon VDF, recursive Groth16 proofs, and propagation over shortwave radio.
- A 300-byte MTU, with each block sent as 32:96 erasure-coded frames over a fixed five-minute interval.
- A golden ticket tied to the public key and how long coins have been held.

The set piece:
- **Low bandwidth, +0.5 to +12.0 s:**
  - The pixel ratio drops to 0.35x (minimum 0.3) and the canvas uses `image-rendering: pixelated`.
  - A CSS static grain covers the screen (opacity 0.08 at 12 fps; still with reduce motion).
  - The HUD ticker reads "300-byte MTU · 32:96 frames · 5-minute blocks".
- **Frames:** 96 coded frames (square set-piece tokens, section 4.4) ride a shortwave sine (amplitude 5 m in x, period 2.5 s, y 6 ± 2) from +1.0 to +11.0 s. Any 32 rebuild the block (counter n/32, a HUD readout).
- **Golden ticket:** at 32 frames a gold bonus ring appears at +12.0 s. Threading it gives the hero bonus and the label "golden ticket: your key and how long you have held".
- **Content:** stars 58 on the wave crests; bugs 15 as jittering interference; rings 5 at +12.5 to +13.5 s (Spec 6).
- **Card note:** "dated April 1st, 2024".
- **Fail:** bugs. Fewer than 32 frames means no ticket.

### 9.8 percolator (2025-10-19, Rust, 573 stars, 190 forks, 18 s, t0 305.3 s)
Research:
- A zero-copy perpetual-futures risk engine with a frozen spec.md (v16.9.1), verified piece by piece with Kani, Lean via Aristotle, and fuzzing.
- Proof status for 2026-11-25: 435 of 826 pieces done (215 proved by Aristotle, 141 verified by Kani, 79 by a local rule), and 0 of 89 charter invariants closed.
- Quote: "Positive PnL is junior and source domain aware".

The set piece:
- **Before it arrives:** visible from the Era IV gate as a glowing slab silhouette dead ahead (layer 4), growing as you approach.
- **Path:** from +1.0 s the road makes one full helix around the slab over 14 s (radius ≈ 109 m), climbing 40 m.
- **Slab** (model `percolator_slab`): 40 m wide, 70 m tall and 8 m deep, at the helix centre.
  - Its face carries 826 cells (14 columns × 59 rows): 215 gold `#f2c14e` (Aristotle), 141 sea-green `#5fb3a8` (Kani), 79 paper `#ece4d2` (local rule) and 391 dark `#4a3a30`. Positions are seeded; the counts are exact.
  - Label: "435 of 826 pieces done, 0 of 89 charter invariants closed (README, 2026-11-25)".
- **Galaxy:** the 573 stars lie on the two arms of a spiral disc around the slab (turning 6°/s; 2°/s with reduce motion). Inside the corridor each arm is a ridable strand (section 4.4) of 286 or 287 stars about 2.4 m apart, drifting slowly across the corridor as the disc turns (at most 3 m/s sideways, y 3 to 9). Riding one arm catches about 200; hopping between arms costs some of each. Beyond the road the disc goes on as cosmetic points (radius 70 to 150 m, 12 m thick), which are not stars and cannot be caught. So no pass takes all 573, and the rest wait for later runs.
- **Fork threads:** 190 thin lines radiate from the crown to the horizon.
- **Rings:** 8 along the helix every 1.5 s from +3.0 to +13.5 s (Bolt 10).
- **Fork shower:** on the first ring threaded, 190 mini-slabs burst from the crown and rain for 3 s (cosmetic).
- **Bugs:** 22 ride the spiral arms.
- **Exploits start here** (section 13).
- **Success:** 120 or more of its stars caught, shown with the quote.

### 9.9 dts02-6502-signer (2026-10-27, Python, 12 stars, 4 forks, 14 s, t0 359.6 s)
Research:
- DTS-02: a breadboard spec (rev 0.5) for a small W65C02S computer meant to be a third, offline Ed25519 signer in a 2-of-3 Squads multisig.
- A pure-Python pin-level simulation, and Ed25519 firmware in 65C02 assembly.
- A 4x4 keypad and seven-segment digits. Any write into a locked memory bank is blocked, trips the fault latch and cuts power to the display.
- FINDINGS F11: the signing flow for a 150-byte transfer (two signatures plus on-device verification) takes about 0.65 × 10⁹ cycles, about 2.0 h at the rev 0.4 maximum clock of 88 kHz.

The set piece:
- **The road becomes a breadboard** (model `breadboard`, tiled 3 times) with DIP chips standing in the lower corridor (y 1 to 4):
  - the W65C02S at +2.0 s, centre;
  - two memory chips marked "locked bank" (red outline) at +3.5 s (x -5) and +4.5 s (x +5);
  - the signer chip at +6.0 s.
- **Locked banks:** the column above each locked chip (y 1 to 6) is a write zone. Entering it trips the fault latch: a sorry, and the HUD's seven-segment digits blank for 2.0 s ("cuts power to the display").
- **Keypad gate** at +7.0 s: a wall of 4 × 4 keys (each 4 × 2.5 m) with one key lit. Flying through it gives "keyed" and 5 of its 6 motes (the sixth sits on the signer chip). Other keys are soft: no sorry, no credit.
- **Signature gates:** its 3 rings at +9.0, +10.5 and +12.0 s (Splash 4).
- **Success:** 2 of the 3 rings threaded. "SIGNED" shows with a 2 s signing bar and the label "2-of-3 multisig; the signing flow takes about 2.0 h at 88 kHz (FINDINGS F11)".
- **Content:** the board's seven-segment display shows your live score; stars 12 along the wires; motes 6; bugs 11.

### 9.10 3sat (2026-11-23, Lean, 9 stars, 3 forks, 15 s, t0 373.6 s)
Research:
- A research campaign to prove 3-SAT ∉ DTIME_RAM(O(n)). The README marks the goal OPEN.
- 1,069 .lean files, 1,587 notes and 1,497 audit files.
- A siege on "Wall A" in numbered cycles (the journal reaches Cycle #149) by "domino chains" of lemmas.
- Quote: "3-SAT ∉ DTIME_RAM(O(n)) — Unrestricted-RAM Frontier Campaign".

The set piece:
- **Horizon:** Wall A (model `wall_a`) with an "OPEN" plaque, the quote label and a "Cycle #149" counter.
- **Clause gates:** 9 at +1.0 + 1.2·(k - 1) s, the last at +10.6 s. Each is a frame wall with 3 literal holes (R 1.8) at 3 of 6 stations (x -5, 0, +5 × y 3.5, 8.5), labelled like "a ∨ ¬b ∨ c".
  - A hidden satisfying assignment over 4 variables (seeded) makes 1 or 2 literals true per clause. True holes glow gold; false holes carry a membrane.
  - Each clause's true hole is reachable from the previous clause's (self-test).
- **Rules:** passing a true literal satisfies the clause (2 motes: 18 in the clauses and 1 at SAT make its 19). A membrane or the frame = sorry.
- **SAT:** all 9 clauses satisfied. A chain of 9 dominoes topples toward Wall A, which cracks and stays, still OPEN.
- **Content:** stars 9, one in a true hole of each clause; rings 3 at +12.5 to +14.0 s (Proof 4); bugs 10 between clauses; motes 19.
- Its ring is a proof seal (section 13).

### 9.11 lean-svm (2026-11-25, Lean, 88 stars, 28 forks, 16 s, t0 394.1 s)
Research:
- Compiles Lean 4 from its LCNF IR directly to Solana sBPF v3 ELF, "zero heap allocations, no C runtime, no LLVM".
- An optional --certify build translation-validates the optimizer, register allocation and code generation.
- Example programs: counter, vault, AMM, lending, Dutch auction, bonding curve.
- The Noop program is 352 bytes against 1,136 bytes of hand-rolled Rust (3.23x smaller).

The set piece:
- **Compile tunnel**, three 5 s sections:
  - "Lean 4" (+0 to +5 s): crystal walls, and glass proof shards are stripped off you.
  - "LCNF IR" (+5 to +10 s): a lattice.
  - "sBPF v3" (+10 to +15 s): hex bytecode blocks. The opening narrows to x ±5, y 2 to 10.
- **Ghost blocks** labelled "LLVM" (+4 s), "C runtime" (+8 s) and "heap" (+12 s) appear as outlines and dissolve 0.5 s before you reach them.
- **Rings:** its 6 rings at +2.5, +4.5, +6.5, +8.5, +10.5 and +12.5 s, labelled counter, vault, AMM, lending, Dutch auction and bonding curve (Proof 7).
- **The compile (+15 s):**
  - A counter reads "1,136 B to 352 B (3.23x smaller)" and the glider becomes `glider_compact`.
  - For the rest of the run, the hitbox is ×0.75 and speed ×1.15 ("native").
- **Success:** no sorry inside the tunnel. The "certified" stamp shows and the hero bonus is paid.
- **Content:** stars 88 in a spiral on the tunnel wall; bugs 17; motes 19.
- Its ring is a proof seal.

### 9.12 lean-svm-jit (2026-11-29, Rust, 16 stars, 2 forks, 14 s, t0 410.1 s)
Research:
- An sBPF v0 to v3 to native x86-64 JIT and a drop-in LiteSVM runtime. A Lean translation validator checks its output; the README says about 15% of live mainnet blocks are checked only structurally.
- libleansvm_jit.so is a 25 KB, zero DT_NEEDED, strict W^X library.
- It lazily compiles only the blocks a program reaches, with a proof that output grows only linearly ("no JIT bomb").

The set piece:
- **Lazy JIT, +0.5 to +12 s:**
  - Everything ahead (rings, stars, motes, bugs, hazards and road tiles) exists only within 0.9 s of travel (fog near 12 m, far 60 m).
  - Road tiles compile only within 4 m of your x ("only the blocks a program reaches").
  - Speed ×1.2.
- **Tiles** flip from sBPF slate to x86-64 copper as they compile; 15% of them are dashed ("checked only structurally").
- **W^X:** red W bars are hazards. Seven lit X bars are safe gates worth 2 motes each (its 14). A bar is either writable or executable, never both.
- **No JIT bomb:** a bomb bug at +7 s splits into at most one child per pop, 6 pops at most.
- **Banner:** "25 KB, zero DT_NEEDED, W^X".
- **Rings:** 3 at +12.5 to +13.5 s (Bolt 5). Its ring is a proof seal (its Lean translation validator).
- **Success:** no sorry in the lazy section ("no JIT bomb").
- **Content:** stars 16, motes 14, bugs 11.

## 10. Twist primitives

Every twist in Table B is a short combination of these, plus at most ~30 lines of custom update code. The four placement shapes (`rings`, `stars`, `motes`, `bugs`) are pure functions in `js/layout.js` (`PF.layout.shapes`, owned by PATH), because the `basic` twist needs them at milestone M1 and the reachability and strand checks run on their output. The other six are runtime helpers in `js/twists.js` (TWISTS). Heroes may use both.

| primitive | what it does |
|---|---|
| `rings(pattern)` | Places the repo's rings: single, arc, stagger, drift, conveyor (moves across x), shrinkShut (closes a ring at a ds unless the player is aligned), keyhole, dashed, gear (rotating gap), lanes. |
| `stars(shape)` | Places the stars as cloud, lambda, helix, grid, coil, frames, ring, gearRing, lanes, lines, lattice, sparse, tree, wave, or text (digits and words). |
| `motes(path)` | Lays motes as a line, a ladder (doubling rungs), a tree (binary), a graph path, or a strip of N cells. |
| `bugs(formation)` | Bugs as drift, swarm(n, harmless?), helix, grid, chase, split, or boss. |
| `wall(spec)` | Doors and walls in (x, y) at a ds, with grid slots, membranes, open sets and a close time. |
| `zone(spec)` | A span of ds with modifiers: speed ×k, hitbox ×k, fire rate ×k, fog near and far, lowres factor, streak frozen, lanes. |
| `companions(spec)` | Wingmen or drones: count, behaviour (orbit, fly, rival, collector, keeper) and lifetime (s, or to the end of the run). |
| `grant(kind)` | A one-off perk: shield (absorbs the next sorry within 30 s), revive (Fraud Proof), recycle, stun-pass ring, counter display, or a temporary gun. |
| `prop(kind)` | A landmark transform: hollow, transmute (C to Rust), crane hoist, page flutter, panels, satellite, stack fill, searchlight, tunnel, lever, board. |
| `label(text, where)` | A floating text panel: a verbatim description, a labelled quote or a fact. |

**Twist defaults (`basic`, `PF.layout.basic(L)`):** the family landmark and crest, rings on stations, the family star shape as ridable strands, motes along the racing line, the family bug formation, and the card. Every repo starts on `basic`; a twist replaces only what it names.

## 11. Sorry, QED, the lockout multiplier, rollback and admit

- **Sorry:**
  - Every hit (a bug, wall, membrane, hazard, curtain or planet) is a `sorry`. It is logged against the repo whose slot you are in (that codex entry gets a warning mark for this run), costs 1 pip (3 pips), resets the streak to 0, and stuns you for 0.8 s.
  - The HUD keeps a "sorry n" counter.
  - The options shield absorbs the next sorry within 30 s: no pip lost, no streak reset, and it is not logged.
- **Streak and lockout multiplier** (named for tower_sim's vote lockouts):
  - +1 streak per star, mote, bug popped and ring threaded.
  - Tiers: streak ≥ 4 gives ×2, ≥ 12 ×4, ≥ 28 ×8, ≥ 60 ×16, ≥ 124 ×32 ("root"). The gaps double (8, 16, 32, 64).
  - The streak resets on a sorry or a missed repo.
  - The HUD shows "lockout ×8" and a bar to the next tier. The pickup pitch steps up a semitone per tier.
- **Pips refill** to 3 at every era gate.
- **At 0 pips ("proof failed at repo"):**
  1. If you hold a **Fraud Proof** (from solana-improvement-documents), it is used automatically: 1 pip back, no dialog, and the toast "fraud proof: re-run and overturned".
  2. Otherwise time slows to 0.2x for 0.6 s and the game pauses on a dialog with two 48 px buttons: **Rollback to era-gate name** (default focus, Enter) and **Admit with sorry** (A).
     - **Rollback:** fade out in 0.8 s, return to the era gate's checkpoint, restore score, streak, stars, motes, committed rings and pips to the gate's snapshot, and reset every segment in the era. Sorries taken in the era are erased: you re-prove it.
     - **Admit with sorry:** pips back to 3, the repo marked `admitted` in the codex (a filled warning mark), and play continues. QED is gone for this run.
  - There is no hard game over.
- **Axioms:** repos passed without a committed ring.
- **QED:** a run that ends with 0 sorries logged (after rollbacks) and no admits.
- **Grade** by repos committed out of 63 (tcp_metrics always counts, as vacuous):

| grade (sentence case) | condition |
|---|---|
| Unaudited | fewer than 32 |
| Tested | 32 or more |
| Fuzzed | 48 or more |
| Model-checked | 57 or more |
| Formally verified | 63 of 63 and QED |

## 12. Scoring and replay

**Points** (× multiplier, and × 2 while boosting):

| event | points |
|---|---|
| star | 10 |
| mote | 2 |
| ring commit | 100 |
| extra ring | 25 |
| bug popped | 25 |
| exploit popped by a seal | 50 |
| hero success | 500 |
| golden ticket or stamp | 500 (part of the hero) |

The score display is 8 seven-segment digits. A perfect run is about 3 million.

**Persistent sky:**
- One `THREE.Points` buffer holds all 1,177 star positions on the sky dome. Each repo has a patch on an arc from the west horizon (2013) over the zenith to the east (2026), drawn in its star shape (rbm's patch spells 54; percolator's is a spiral).
- Each point has an `aCaught` attribute (0 or 1). Points with 0 have size 0.
- Caught stars persist across runs as a 1,177-bit bitset in localStorage. The sky visibly fills toward the codex goal, shown clearly in the Loom night and faintly at dawn.
- The end screen shows "stars this run n / 1,177; your sky m / 1,177".

**Codex bests**, per repo: committed ever (✓), best stars caught out of total, sorry this run, admitted this run, and first seen.

**Ghost ("your fork"):** the best-scoring complete run is recorded at 10 Hz as (s, x, y) Int16 triples, base64, about 40 KB. Later runs show it as a translucent paper glider labelled "your fork", with no collisions. Toggle it in settings.

**Unlocked after a finish:**
- **Turbine mode:** speed ×1.35 and the score multiplier ×1.25, with its own best.
- **Era select:** start at any era gate. The score is not eligible for the best run, but stars and codex progress count.

**Learnable:** the same seed gives the same world every run.

## 13. Proof Coast climax: exploits and seals

- **From percolator** (s0 of slot 48) to the tip, a bug that passes you un-popped (its s < player s - 5 m) becomes an **exploit**:
  - It turns `#c2183a`, flies to your tail and latches on with a thin `#ff6b7f` tether (up to 8 latched; more are discarded).
  - Every 2 latched exploits lower the multiplier cap by one tier (×32 to ×16 and so on, minimum ×1). The HUD greys out the top tiers.
  - Exploits never cost pips. Harmless bugs and bosses (EvilMatcher) never become exploits; a boss that outlives its slot simply withdraws.
  - A keeper wingman from percolator-cli (Table B) dives at a bug that is about to escape; both pop and the keeper is used up. The 23 keepers therefore absorb at most 23 of era IV's 217 bugs.
- **Seal sweep:** threading the ring of a proof repo sends a 0.6 s cyan sweep (`#7fe0d8`) out from the glider. It pops every latched exploit (+50 each × multiplier) and every bug within 40 m ahead, and restores the cap.
  - The proof repos are 3sat, percolator-lean, lean-svm, lean-svm-jit, open-math-agents, svm-antt and percolator-rattle, all started between 2026-11-23 and 2026-12-18. So the last minute is a cascade of seals.
- **After the last seal** (percolator-rattle's ring), the bio quote appears for 2.5 s under the sweep: "Do not trust me, formally verify all code" (bio, github.com/aeyakovenko).

## 14. The ending

1. **percolator-rattle's vault** (its 6 s slot): 13 mirrored pods (its 13 ported Core instructions) flank the withdrawal-queue door (model `vault_door`). The door reads your run. It opens gold if holes = 0 and axioms = 0, and otherwise opens on a warm white warning light. You always pass.
2. **The tip** (8 s, 2026-12-19):
   - Eight paper word gates (model `year_gate` with a paper tint) at +0.5 + 0.9·k s, for k = 0 to 7, read "Do", "not", "trust", "me,", "formally", "verify", "all", "code". Each word lights in the sky as you pass. Missing one does nothing.
   - After the 8th, the full line in quotation marks with "bio, github.com/aeyakovenko" under it.
   - The road's unfinished tip: the last tiles are being laid at sunrise. The glider lands on the last tile (land sound) and the date shows 2026-12-19.
3. **Console print** (DOM overlay in JetBrains Mono, typed at 40 characters a second; tap or Enter skips; 14 px, `white-space: pre-wrap` and `overflow-wrap: anywhere`, so at 360 px long lines wrap instead of scrolling sideways; the column notes below are for builders, not printed):
   ```
   > verify flight 2013-05-29..2026-12-19
     63 declarations (1 vacuous: tcp_metrics)
     warning: declaration uses 'sorry'   [toaster]        (one line per sorry repo, max 5, then "... and N more")
     axiom: turbine (no ring threaded)                     (one line per missed repo, max 5)
     exit 0 · 2 holes · 1 axiom
   ```
   A run with no holes and no axioms prints:
   ```
     exit 0: every declaration admitted, no holes, no axioms
             (percolator-rattle README)
     QED
   ```
   Lean's message `warning: declaration uses 'sorry'` is a compiler message, not his words.
   In `?test=1` and headless runs the print appears at once and the pull-back is skipped, so `run:end` comes 1.0 s of game time after the tip ends (all ending timers run on game time, never on wall-clock time).
4. **Pull-back** (8 s, skippable):
   - The camera rises from the tip over the whole road at sunrise (bend easing to 0, fog far easing to 40,000 m).
   - The 63 dominoes stand back up.
   - Name labels bloom on all 63 landmarks, 30 ms apart.
   - The persistent sky glows with your stars.
   - This is the shareable shot. No sharing UI is offered.
5. **End panel:**
   - Score in seven-segment digits, the grade (sentence case), the QED stamp if earned.
   - Rings n/63, stars this run, your sky, sorry n, best score.
   - New codex entries.
   - Buttons: Replay, Codex, Title, plus Turbine mode and Era select once unlocked.
   - The disclaimer line.

## 15. HUD, card, codex, pause, settings, credits, disclaimer

All UI is DOM over the canvas, laid out for 360 to 400 px portrait, a ~700 px pane and wide desktop, with no sideways scroll.
- **Safe areas:** `viewport-fit=cover` is used only because every edge-anchored element is padded with `env(safe-area-inset-*)`: both HUD bands, the title plates, the touch buttons, the card, toasts and every dialog.
- **Fonts** (Google Fonts, with fallbacks):
  - UI text: Atkinson Hyperlegible 400/700, falling back to system-ui, -apple-system, Segoe UI, Roboto, sans-serif.
  - Title: Space Grotesk 700.
  - Console and hashes: JetBrains Mono, falling back to ui-monospace, Menlo, Consolas, monospace.
- **Type:** no tracked capitals and no monospace eyebrows. Era and grade names are in sentence case.
- **Icons:** inline SVG (pause, boost, gun glyphs, fork glyph). No emoji anywhere; ★ and ✓ are text glyphs in the UI font.
- **Links:** every outside link is a plain `<a href="https://...">` with no `target` attribute and no script handler (the host decides how it opens). Never `window.open`.

### 15.1 HUD
- **Top band:** 56 px plus the safe area.
  - Left: the score (8 seven-segment digits, 20 px tall) with the lockout chip "×8" and a tier bar under it, and the gun chip (family glyph and level).
  - Centre: the date (15 px) and era name (12 px); from loom-1 on, the 12-hex running hash under them (monospace, 12 px).
  - Right: 3 pips, "sorry n" and the 44 px pause button (`#pf-btn-pause`, shown on every device during play).
  - **Narrow screens (under 400 px):** the gun chip moves to the bottom band beside the language dots and the era name hides (the date stays), so the band fits 360 px. Test at 360 × 640 as well as 390 × 844.
- **Bottom band:** 64 px plus the safe area.
  - A 63-tick progress hairline. Ticks fill as committed, get a warning mark for sorry, stay hollow for missed, and show a glass tick for mirrors.
  - The next 5 repos' language dots, with a gun glyph on originals.
  - "★ n / 1,177" at the left and "rings n / 63" at the right.
  - The boost meter: a thin arc around the boost button on touch, and a thin bar above the hairline on desktop.
  - Touch only: the 64 px boost button bottom right, above the band.
- **Text legibility:** HUD text is `#fbf7ee` on rounded chip backings of `rgba(29,26,24,0.65)`, which keeps at least 4.5:1 even over the brightest dawn sky (`#fffaf0`); a text shadow alone does not. The HUD never covers the middle 40% of the screen height (the ring zone).
- **Readouts:** set pieces show at most two one-line readouts ("shreds 21/33", "frames 17/32") in a chip under the top band, left; they clear when the set piece ends (ARCHITECTURE 11.1).
- **Toasts** ("commit 12/63", "Fraud Proof", "already_invited") sit just under the top band for 1.2 s, at most 2 at a time.

### 15.2 Card
- Two lines (section 8), sliding up above the bottom band. Maximum width is 100% - 24 px on phones and 520 px at the bottom left on wide screens.
- 14 / 13 px, with an opaque rounded panel:
  - light theme, and no theme with a light `prefers-color-scheme`: `#f7f7f4` panel, `#1f2328` ink;
  - dark theme, and no theme with a dark `prefers-color-scheme`: `#1b2024` panel, `#ecebe7` text.
  - The same two panel styles serve the title plates, card, codex, pause, settings, credits, the failed dialog and the end panel.

### 15.3 Codex (pauses play)
- A full-screen dialog (`role="dialog"`, focus trapped, Esc closes).
- **Header:**
  - The link "github.com/aeyakovenko" (https://github.com/aeyakovenko).
  - The bio in quotation marks: "Do not trust me, formally verify all code", labelled "bio".
  - Totals: "63 repos · 1,177 stars · 522 forks, from the profile listing on 2026-12-19".
  - The caveat: "Stars and forks of forked repos may be unreliable on the listing."
- **Controls** (44 px selects): sort by timeline (default), stars, forks or language; filter by era and by original, mirror or patched.
- **Entry**, with every text from data inserted by textContent:
  - The name (a link to the repo), with "fork of owner/repo" (a link) for forks.
  - Language and its dot, stars and forks.
  - Started, with its basis sentence (section 5.7), last updated (listing), and the commit span.
  - The description verbatim (… marks a listing truncation).
  - The quote, in quotation marks, labelled "quoted from the repo" (none for percolator-cli).
  - "Notes from reading the repo on 2026-12-19:" with the summary and detail. These are the research's words, never his. percolator-cli's notes are only the first clause of its summary (section 8), so its capture-the-flag and prize amounts never appear.
  - "In the game:" the twist line (Table B) or the hero line.
  - "Your best:" ring ✓ or ✗, stars best / total, warning marks.
  - The badge for patched forks, and "mirror" for mirrors.
- **Footer:** the disclaimer and a Credits button.
- **Layout:** a single column under 720 px, two columns above.

### 15.4 Pause
- A dialog: Resume (focused), Codex, Settings, Credits, Restart run, Quit to title.
- P or Esc toggles it, Start on a gamepad.
- Opening it ducks the ambience -9 dB and stops the wind bed.

### 15.5 Settings (persisted)
| setting | choices or default |
|---|---|
| Quality | Auto, High, Medium or Low |
| Volume | slider 0 to 100, default 80 |
| Mute | toggle |
| Ambience | on or off |
| Reduce motion | Auto (follows `prefers-reduced-motion`), On or Off |
| Assist | wider ring pull, speed 0.85x, bugs 0.6x; flagged on the end screen |
| Ghost | on or off |
| Hints | on or off |
| Mouse | absolute or relative (relative uses movement deltas without pointer lock) |
| Fullscreen | a button (`#pf-btn-fullscreen`, `click` only, refusal caught); hidden when `document.fullscreenEnabled` is false |
| Reset progress | a two-step in-app button ("Reset" then "Really reset"); never `confirm()` |

### 15.6 Credits
Built from `data/credits.json`, which `tools/build-credits.py` generates from `sounds/CREDITS.md` (its "Game sounds" table: the 12 rows there now plus the 15 copies LOOK adds, 27 in all) and `sounds/manifest.json` (the source link, author and licence evidence of the library file each game file copies). Every link in it is a plain `<a href>`. It lists:
- Each shipped sound: the game file, the kit file it copies, the author (Kenney, and Landeplage for the skid), the kit repo link, the original file link, and "CC0 1.0" linked to https://creativecommons.org/publicdomain/zero/1.0/.
- "3D models made for this game in Blender 4.0.2".
- "Three.js r128 (MIT License)".
- "Fonts: Atkinson Hyperlegible, Space Grotesk, JetBrains Mono (SIL Open Font License) via Google Fonts".
- "Data: public repository listing of github.com/aeyakovenko read 2026-12-19, and facts from reading each repository's git history".
- The disclaimer.

### 15.7 Disclaimer (exact text, with a link)
"Unofficial fan game built from the public repositories of github.com/aeyakovenko. Not affiliated with or endorsed by their author." Here "github.com/aeyakovenko" is a plain `<a href="https://github.com/aeyakovenko">`, with no `target` and no script. It is shown on the title, in the codex footer, in credits and on the end panel, at 12 px or more with full contrast.

## 16. Audio map

- **Graph:** WebAudio only: master gain, with buses for music (ambience), engine (the wind bed; the bus keeps its name) and sfx.
- **Unlock:** the AudioContext is created, resumed (`ctx.resume()`) and primed with a 1-sample silent buffer inside the first `click` or `touchend` handler (Start, the title screen, or any button), never in keydown or pointerdown and never before a gesture. Catch every rejection; if audio stays locked, the game plays silently and tries again on the next click.
- **Loading:** the small files are fetched as ArrayBuffers at boot and decoded with `decodeAudioData` (the callback form, for old Safari) right after the unlock, since decoding needs the AudioContext that only the first click may create. `ambience.mp3` (884 KB) is fetched only after the first tap. A sound that fails to load or decode is skipped with a `console.warn`.
- **Voices:** at most 4 at once per sound, plus the rate limits below. Pitch is `playbackRate`, and random variation is uniform in ± range.
- **Mute** sets the master gain to 0 and is remembered.

**Shipped files** (flat in `sounds/`, the 12 existing plus 15 byte-identical copies from `sounds/library/`; LOOK copies them with `cp` and adds one row each to the "Game sounds" table of `sounds/CREDITS.md`, in the same columns as the 12 rows already there, with skid's author as Landeplage):

| copy | from `library/` |
|---|---|
| `gate-b.mp3`, `gate-c.mp3`, `gate-d.mp3` | city-placement-b/c/d |
| `miss.mp3` | city-removal-a |
| `tick.mp3` | city-toggle |
| `rotate.mp3` | city-rotate |
| `tileland.mp3` | match3-tile-land |
| `swap.mp3` | match3-tile-swap |
| `jump.mp3` | fps-jump_a |
| `hop.mp3` | fps-jump_c |
| `land.mp3` | fps-land |
| `attack.mp3` | fps-enemy_attack |
| `repeater.mp3` | fps-blaster_repeater |
| `skid.mp3` | racing-skid (Landeplage) |
| `motor.mp3` | racing-engine-motorcycle |

**Retired (2026-12-19):** `engine.mp3` and `motor.mp3` no longer ship, so 25 sounds ship, not 27. The engine bed sounded like a motor drone, so the flight bed is now a wind synthesised in `js/audio.js` (the rows below). The kits have no wind sound and the free sound sites are unreachable from the build, so this is the one made-up sound. Their rows stay in this table and in `sounds/CREDITS.md` as history; `tools/build-credits.py` skips them (`RETIRED`).

| event | file | gain (dB) | pitch | rules and ducking |
|---|---|---|---|---|
| wind bed | synthesised: 6 s of seeded pink noise (cross-faded loop) through a band-pass (the rush) and a 380 Hz low-pass (the body) | about -17 cruising to -6 on boost | band-pass 620 Hz rising to about 1.6 kHz with speed, +45% on boost; slow gusts | starts at the first tap; off when paused |
| ambience bed | ambience.mp3, loop 0.020408 to 62.999728 s | -10 | 1.0 | low-pass per era (section 6), 4 s glides; -6 dB during heroes and the console print |
| sprint and native speed | the wind bed | +4 dB at full | band-pass +30% | swells and brightens the wind for solana's 3 s and for lean-svm's native stretch (blended 50/50), through `PF.audio.setMotor` |
| ring commit | gate.mp3, gate-b, gate-c, gate-d (round-robin) | -3 | +1 semitone per tier, ±2% | max 6/s |
| language ring, gun swap | ui.mp3 | -5 | 1.0, ±3% | layered 40 ms after the commit sound |
| extra ring / bonus hoop | gate.mp3 | -9 | ×1.5 | |
| ring missed (axiom) | miss.mp3 | -6 | 1.0 | |
| star | pickup.mp3 | -8 | rises a semitone per star in a burst (reset after a 0.6 s gap), up to +12, plus +1 semitone per tier | max 12/s |
| mote | tileland.mp3 | -16 | ×1.6, ±5% | max 8/s |
| auto-fire (Bolt, Spec) | shoot.mp3, first 0.12 s with a 20 ms fade | -16 | Bolt 1.15, Spec 0.7, ±4% | max 8/s |
| auto-fire (Pulse) | impact.mp3, first 0.15 s | -14 | 0.8 | per pulse |
| auto-fire (Thunk) | swap.mp3 | -14 | 0.9 | per thunk |
| auto-fire (Splash) | hop.mp3 | -15 | 1.2 | per shell |
| auto-fire (Proof) | tick.mp3 | -10 | 1.3 | per beam |
| compile_farm shots | repeater.mp3 through a 25 Hz high-pass | -12 (never higher) | 1.0, ±3% | max 10/s, because of the manifest's DC-offset caution |
| bug popped | bugpop.mp3 | -7 | ±12% (0.9 to 1.15) | max 6/s |
| armoured hit, toaster panel, slab and door bursts | bugbreak.mp3 | -5 | ±8% | |
| sorry (hit) | hurt.mp3, plus impact.mp3 at -8 for walls and planets | -1 | ±5% | ducks all buses -4 dB for 0.3 s; `navigator.vibrate(30)` on touch, not with reduce motion |
| proof failed (0 pips) | fail.mp3 | -1 | 1.0 | music ducks -12 dB until the dialog closes |
| rollback | swap.mp3 | -4 | rate ramps 1.0 to 0.5 over 0.8 s | |
| admit with sorry | ui.mp3 | -5 | 0.8 | |
| streak tier up | era.mp3 | -10 | 1.0 + 0.12·tier | |
| year gate | era.mp3 | -8 | 0.75 | |
| era gate | era.mp3, plus impact.mp3 at -10 | -2 | era 1.0, impact 0.6 | ambience glides to the new low-pass |
| hero start | impact.mp3 | -7 | 0.7 | ambience -6 dB for the hero |
| hero success, SAT, signed, recovered, golden ticket | era.mp3 ×3 (a major triad) | -3 | 1.0, 1.26, 1.5, 90 ms apart | |
| solar sling launch | jump.mp3 | -4 | 1.0 | |
| landing at the tip | land.mp3 | -2 | 1.0 | |
| tower_sim lane switch | skid.mp3, a 0.4 s slice with a fade | -8 | 1.0, ±5% | |
| prune wall, socket gate shut | miss.mp3 | -7 | 0.7 | |
| loom-1 re-weave | swap.mp3 per tile row | -18 | rising 1.0 to 1.5 across the wave | max 20/s |
| JIT tiles, hash tiles, conveyor | tileland.mp3 | -18 | ±6% | max 15/s |
| toaster door | impact.mp3 | -12 | 1.3 | toast pop: hop.mp3 at -10, ×1.5 |
| exploit latches | attack.mp3 | -8 | ±5% | |
| seal sweep | era.mp3 ×1.5, then bugpop at 30 ms steps | -4 | rising | |
| keypad, word gates, console typing | tick.mp3 | -12 | ±3% | max 15/s |
| fault latch (display blanks) | fail.mp3 | -6 | 0.6 | |
| fork shower | bugbreak.mp3 ×3 at 120 ms, plus a pickup glissando | -6 | glissando 1.0 to 2.0 | |
| boost start | jump.mp3 (fps-jump_a) | -12 | 1.2 | |
| UI focus move | tick.mp3 | -14 | 1.0 | |
| UI confirm | ui.mp3 | -6 | 1.0 | |
| codex open / close | rotate.mp3 | -8 | 1.0 / 0.8 | |
| bunker_coin pass | none | none | none | the sfx bus goes through a 1.8 kHz band-pass (Q 0.7) and the ambience low-pass drops to 600 Hz for the pass |

## 17. Visual pipeline

### 17.1 Renderer (Three.js r128)
- `new THREE.WebGLRenderer({canvas, antialias: aa, alpha: false, stencil: false, powerPreference: 'high-performance'})`. `antialias` is a context attribute, so it is decided once at boot (on when the starting tier is High) and never changed: the governor only changes the pixel ratio and tier settings, never recreates the context.
- `outputEncoding = THREE.sRGBEncoding`, `toneMapping = THREE.ACESFilmicToneMapping`, exposure per era (section 6).
- `physicallyCorrectLights = false` and `shadowMap.enabled = false`: blob shadows instead.
- Register `THREE.GLTFEmissiveStrengthPlugin` on every GLTFLoader, from `vendor/gltf-emissive-strength.js` (a copy of `tools/blender/gltf-emissive-strength.js`). Read each glow's start value from the loaded material's `emissiveIntensity`.
- Emissive strength stays at or below 1.2 (0.9 for cyan or white hues), because ACES washes emissive above about 2 toward white.

### 17.2 Camera
- `PerspectiveCamera(fov, aspect, 0.3, 2600)` in play. The close title shot uses near 1 m and far 30,000 m. The overview fallback, the dive's first half and the finale need the whole 21 km road, so they use near 2 m and far 60,000 m (call `updateProjectionMatrix()`); the dive eases back to 0.3 / 2,600 in its last 0.3 s.
- **FOV:** vertical 62° when aspect ≥ 1, rising linearly to 72° at aspect 0.5.
- **Chase offset** in path space: 9.5 m behind and 3.4 m above the glider (portrait: 11.0 behind, 4.2 above), looking at a point 12 m ahead and 1 m above.
- **Roll:** 0.3 × the glider's bank (reduce motion: 0).
- **Lag:** position lag τ = 0.12 s (reduce motion: 0.2 s).
- **Kicks and shakes:** capped at FOV +10° and 0.3 m. Both are disabled with reduce motion.
- **Title, dive and finale shots** follow section 3 and section 14.

### 17.3 Lighting rig and environment
- One `DirectionalLight` (section 6) and one `HemisphereLight`.
- **PMREM environment:**
  - Built at boot and at every era gate (during the 4 s blend), and in Proof Coast at percolator and at lean-svm, from a tiny env scene: a back-sided sphere with the era's sky gradient and ground colour, plus a sun-disc quad.
  - `new THREE.PMREMGenerator(renderer).fromScene(envScene, 0.04)` → `scene.environment`. Dispose the old target. It costs about 5 to 15 ms, hidden in the gate fade.
  - Only MeshStandardMaterial uses it (glider, hero models, gates, rings), with `envMapIntensity` 0.8 (0.6 in the Loom).
  - It is built on every quality tier. Until the first one is ready (the first frames), metals must still read, so metalness stays at or below 0.55 everywhere.

### 17.4 Materials
| material | used for |
|---|---|
| MeshStandardMaterial | glTF models whose manifest `shading` is `standard`: the glider, hero props, gates, vault and rings (ASSETS.md section 11) |
| MeshLambertMaterial | glTF models whose `shading` is `lambert` (family landmarks, crests, badge, islets, dressing, bug, loom_spool, vote_tower), converted on load by `PF.assets`: colour, vertex colours, emissive and `emissiveIntensity` are kept, metalness and roughness dropped. Also the road and every procedural fallback of those ids (vertex colours on) |
| MeshBasicMaterial | stars, motes, ring glows, labels, trail, halos |
| ShaderMaterial | the sky dome, with gradient, sun or moon disc and halo, computed in linear and passed through `#include <tonemapping_fragment>` and `#include <encodings_fragment>` so it matches the fog |
| mirror glass | one shared MeshStandardMaterial (section 7.3) |

All hex colours in code go through `PF.color()`.

### 17.5 Curved world
`PF.render.bend(material)` sets `onBeforeCompile` to declare `uniform float uBend;` and, right after `#include <project_vertex>`, appends:

```glsl
mvPosition.y -= uBend * mvPosition.z * mvPosition.z;
gl_Position = projectionMatrix * mvPosition;
```

- It sets `customProgramCacheKey = () => 'bend'` and uses one shared uniform object.
- uBend is 0.00028 in play: things drop about 11 m at 200 m and 45 m at 400 m. It is 0 on the title and eases to 0 in the pull-back.
- Applied to every world material except the sky dome and the persistent star points. Collisions are in path space, so the bend is purely visual.
- Works with InstancedMesh and Points in r128, because both include `project_vertex`. Do not use `THREE.Sprite`.

### 17.6 Particles, glow and trail
- **Particles:** one pooled `THREE.Points` system (4,096 on High, 1,024 on Low), additive, with size attenuation and per-particle colour, size and life attributes. Only the active range is updated.
- **Halos** (a bloom look without post-processing): one InstancedMesh of camera-facing quads (billboarded in the vertex shader) with a 64 px radial-gradient canvas texture, additive, no depth write, 256 on High and 96 on Low. Used on stars, rings, the sun, the slab knob and seal sweeps.
- **Trail:** a 64-segment ribbon from the wingtip sockets in the gun family colour.
- **Blob shadow:** one dark radial quad on the road under the glider.
- **No post-processing** anywhere. Bunker's low-res pass is a pixel-ratio drop, not a render target.

### 17.7 Labels
- One canvas text atlas (2048 × 1024 on High, 1024 × 1024 on Low) with LRU slots.
- Labels are instanced billboard quads (MeshBasic, alphaTest 0.5). At most 48 are visible.
- Hash-tile glyphs use a separate 128-slot ring buffer for the nearest tiles.

## 18. Performance budget and adaptive quality

| | High | Medium | Low |
|---|---|---|---|
| DPR cap (1.5 at most) | 1.5 | 1.25 | 1.0 |
| antialias (fixed at boot) | on | off | off |
| draw calls (target / hard) | 90 / 110 | 75 / 90 | 60 / 70 |
| triangles on screen | 300k | 180k | 100k |
| particles / halos | 4,096 / 256 | 2,048 / 160 | 1,024 / 96 |
| dressing density | 100% | 70% | 40% |
| landmark stream window (m) | -150 to +900 | -120 to +700 | -100 to +520 |

- **Auto** starts at Medium on touch devices and High otherwise.
- **Governor:** every second it reads the frame-time EMA (α 0.1).
  - Above 20 ms for 2 s: step the DPR down (1.5 to 1.25, 1.0, then 0.75), then the quality tier.
  - Below 12 ms for 5 s: step up one notch, never above the cap.
  - Changes use `renderer.setPixelRatio`, which keeps the context.
- **Instancing:** stars, motes, rings, halos, bugs (one InstancedMesh per bug part), each family, each crest, dressing, road planks and tiles, labels, dominoes and threads. An InstancedMesh whose live count is 0 is set `visible = false`, so families and crests that are not in the stream window cost no draw call. Live maxima: stars 800 (percolator's 573 plus its neighbours), motes and set-piece tokens 320 (turbine's 128 shreds plus neighbours), bugs 96, rings 64 (glass 32), halos per tier, labels 48, companions 32.
- **Streaming:**
  - Hero sets are built at boot and hidden.
  - Twist content is built when its slot enters the stream window and released (to pools) 150 m behind.
  - No `new` in the per-frame path; use scratch vectors.
- **Load:** first paint under 1 s on desktop (HTML, CSS, `three.min.js`, our JS and `game-data.json`). Models load after the title shows, era I and core models first, the rest in the background. Every model has a procedural fallback, so play never waits. The ambience loads after the tap.
- **Memory:** JS heap under 150 MB. No textures beyond the label atlases and the halo gradient.

## 19. Accessibility

- **Keyboard:** full play and menus. A visible focus ring (3 px, `#1e6fd9` on light panels and `#8ab8ff` on dark, 2 px offset). Logical tab order; Esc closes dialogs; dialogs trap focus.
- **Targets:** touch targets 44 px or more (boost 64 px).
- **Reduce motion** (Auto follows `prefers-reduced-motion`):
  - No FOV kicks, shakes or slow-motion. Camera roll 0 and glider bank 12°.
  - Longer camera lag.
  - Dominoes fade instead of toppling, and the dive is a 0.4 s crossfade.
  - The bunker static is still, the galaxy turns at 2°/s, and the loom wave runs at half speed.
  - Never more than 3 flashes per second.
- **Shape cues besides colour:** language rings are notched, glass rings dashed, fork ticks hollow. Turbine's block 1 and 2 differ in shape (diamond or square), and 3sat's false literals carry a hatched membrane.
- **Text:** 14 px minimum for body and panel text; 12 px minimum for HUD labels, tick labels and the HUD hash. Panels and HUD chips meet 4.5:1 in all three themes.
- **Themes:** UI panels follow `html[data-theme]` (dark, light, or none, which uses light panels unless `prefers-color-scheme: dark`). The 3D scene does not change with theme; its sky is its own.
- **Screen readers:** the canvas is `aria-hidden`. A polite live region announces era changes, hero results, proof failed and the end result.
- **Assist** (section 15.5) never blocks the grade; it shows as a flag on the end panel.
- Audio is never the only cue.

## 20. Persistence

- **localStorage:** key `proof-of-flight:v1`, one JSON object holding `settings`, `bests` (score, grade, qed, rings, turbine), `codex` (per repo: seen, committed, starsBest, admittedEver), `sky` (1,177-bit base64), `hello` (total rings ever, for example-helloworld), `rival` (keras-rl step count), `runs`, `unlocks` and `ghost`.
  - Every access is wrapped in try/catch. If storage is missing or throws, an in-memory object is used and the game plays the same.
  - Writes are throttled to 1 per second and also happen at repo exit, era gates, the end and settings changes.
  - The total stays under 80 KB.
- **Live state (claude.hot):**
  - `window.claude?.hot?.snapshot(() => PF.run.snapshot())` returns plain JSON: `{v, phase, s, x, y, t, score, streak, pips, sorry: [...], admitted: [...], committed: [...], axioms: [...], stars: base64, boost, gun, flags, era, settings}`.
  - Boot is `window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {})`.
  - Restoring a run in play reopens it paused. If the saved s is inside a hero, play resumes 40 m before that hero's s0.
  - Outside a run (title, end) the snapshot is just `{v: 1, phase}`, and boot ignores it.
  - The snapshot function is registered once, at boot, and must return in under 1 ms with no side effects.
- No hash routing is used.

## 21. Honesty checklist (ship blockers)

- [ ] Every fact, number, date and quote on screen comes from `data/repos.json` through `data/game-data.json`. The labels say "started", "last updated (listing)" and "approximate" where section 5 says so.
- [ ] Descriptions are verbatim, with … where the listing truncated them. Quotes are in quotation marks and labelled "quoted from the repo". Research summaries are labelled "notes". The only words attributed to him are his bio, labelled "bio".
- [ ] Stars and forks are the 2026-12-19 listing values, with the fork caveat in the codex.
- [ ] No logos, brand marks or brand gradients (starknet-rs's "Rust™" appears only inside its quoted description).
- [ ] No bounty or prize amounts and no money mechanics: percolator-cli's live capture-the-flag (its quote, the rest of its summary and its detail) never appears; its card and codex use the first clause of its summary (section 8). Other repos' own factual figures in the codex notes (options' $100,000 backtest account and $5 strike rounding, percolator-match's example prices) are research facts and may stay.
- [ ] The disclaimer (section 15.7) appears on the title, codex, credits and end panel.
- [ ] Sounds are credited to Kenney (CC0), and the skid to Landeplage, in the credits panel built from `CREDITS.md`.
- [ ] Never: alert, confirm, prompt, `window.open`, downloads or clipboard reads. Every outside link is a plain `<a href>` without `target`. No pointer lock. Audio and fullscreen start only in click or tap handlers.
- [ ] The only outside hosts contacted are fonts.googleapis.com and fonts.gstatic.com. `vendor/three.min.js` and `vendor/GLTFLoader.js` are byte copies of three@0.128.0 (hashes in ARCHITECTURE section 3).
- [ ] For originals the codex never claims "by him" commit counts the research does not state (section 5.7), and loom-1 and whitepaper do not claim his first commit.

## 22. Acceptance tests (the build is done when all pass)

Boot and data:
1. Booting on a local http server gives the title in under 2 s with zero console errors and zero non-allowlisted network requests. Only same-origin files and fonts.googleapis.com / fonts.gstatic.com load.
2. `PF.debug.selfTest()` returns `{ok: true}`. It checks:
   - 63 repos, 1,177 stars, 522 forks, eras 13/12/20/18, 13 LIVE, 13 mirror, 17 patched;
   - Table A numbers equal the game-data numbers;
   - every ring inside the corridor and reachable;
   - every star inside the corridor and on a ridable strand (section 4.4);
   - every wall with a reachable opening;
   - Table A's t0 and s0 reproduced by the section 5.4 rounding rule;
   - 12 heroes registered with seconds equal to Table A;
   - 51 twists registered;
   - every model id with a fallback;
   - every audio event mapped to a shipped file.

The autopilot run:

3. Headless, `PF.debug.autopilot(true)` and `PF.debug.step()` complete a full run in 420 to 540 s of game time. Along the way:
   - 63 `repo:enter` events, each of the 12 `hero:start` events exactly once, `run:end` once;
   - at least 55 repos committed, and the console print present.
4. The rendered run at timeScale 4 plays at least 60 s around loom-1 and percolator without errors. Draw calls never pass the tier's hard cap (section 18).

Layout and themes:

5. Screenshots at 360×640, 390×844, 720×900 and 1440×900 of the title, a run frame (jump to toaster), the codex and the end panel:
   - no horizontal scroll (`scrollWidth ≤ innerWidth`);
   - the HUD clear of the middle 40% band;
   - all text inside its panel.
6. Themes: the title and codex read correctly with `html[data-theme=dark]`, `[data-theme=light]` and no attribute.

Controls:

7. Touch emulation at 390×844: drag steers, the boost button is 64 px and pause 44 px, and the ring pull is 1.5R.
8. Keyboard only: Enter on the focused Start button starts (it fires `click`, which also unlocks audio), the arrows steer, Space boosts, Esc pauses, Tab reaches every control with a visible focus ring, and C opens the codex.

Robustness:

9. Reduce motion (emulated): the camera FOV is constant through the solar sling, and no shake events fire.
10. localStorage that throws on every access: the game boots, plays 30 s and saves nothing, without errors.
11. Hot reload: with a `window.claude.hot` shim, snapshot JSON round-trips, and `ready(start)` resumes paused at the same repo.
12. Audio: no AudioContext before the first click or tap (a keydown alone never creates one). After a tap, the wind bed plays and mute holds.

Rules:

13. Rollback: forcing 0 pips in era II and choosing Rollback returns to the era II gate with its snapshot score, and that era's sorries are cleared. Choosing Admit continues with "admitted" in the codex and QED off.
14. The ending: a scripted perfect run prints `exit 0: every declaration admitted, no holes, no axioms` and QED. A run with 2 sorries prints 2 `warning: declaration uses 'sorry'` lines.
15. Honesty: every DOM text node that came from data was set by textContent (code review plus a test that injects `<b>` into a fake description and finds it as text). The disclaimer appears on the 4 screens. No text node anywhere contains "$6,377", "$637" or "capture-the-flag".

Ship:

16. Sandbox scan of the shipped JS and HTML: no `alert(`, `confirm(`, `prompt(`, `window.open`, `navigator.clipboard`, `requestPointerLock`, `download=` or `target="_blank"`; `innerHTML` only in static templates.
17. The shipped file set is exactly index.html, css/, js/, data/, sounds/*.mp3, models/*.gltf and vendor/ (ARCHITECTURE section 3), and the two vendor hashes match.
