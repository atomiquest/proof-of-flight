# Proof of Flight

An unofficial 3D flying game through the 63 public repositories of [github.com/aeyakovenko](https://github.com/aeyakovenko), from 2013 to 2026.

**[Play in your browser](https://atomiquest.github.io/proof-of-flight/)** · [Watch the trailer](https://atomiquest.github.io/proof-of-flight/trailer/trailer.mp4) · [Controls](#controls) · [Screenshots](#screenshots) · [Run it locally](#run-it-locally)

> Unofficial fan game built from the public repositories of github.com/aeyakovenko.
> Not affiliated with or endorsed by their author.

![Gameplay: the paper glider flies through the 2014 year gate, past solar's sun and around its gravity sling, commits the solar repo, then passes earth, luna and jupiter](docs/gameplay.gif)

[![Proof of Flight trailer: the title screen over the percolator slab. Click to watch the 56-second trailer](trailer/poster.jpg)](https://atomiquest.github.io/proof-of-flight/trailer/trailer.mp4)

*The trailer (56 s, with sound). Click the poster to watch it.*

## What it is

You fly a paper glider down a sky road of time. The 63 repositories stand along it in the order they were started, and each one is a landmark you pass:

- thread its ring to commit it;
- sweep up its real GitHub stars, 1,177 in all, one pickup per star;
- pop googly-eyed bugs with an auto-fire that takes the language of the last original repo you threaded;
- survive a twist built from what the repo actually contains.

Every hit you take is logged as a `sorry`. A clean run ends on `exit 0: every declaration admitted, no holes, no axioms` and earns QED. A run takes about 7.5 minutes.

It runs on desktop and on phones. Sound starts on the first tap or click.

## Controls

| action | keyboard and mouse | gamepad | touch |
|---|---|---|---|
| steer | W up, S down, A left, D right, or the arrow keys; the mouse steers toward the pointer | left stick | drag anywhere |
| boost | hold Space or the left mouse button | A or RT | hold the boost button, or a second finger |
| precision | hold Shift | LB | |
| pause | P or Esc | Start | pause button |
| codex | C | Y | from pause, title or end |
| mute | M | | settings |

## Screenshots

| Title screen | solar's gravity sling |
|---|---|
| ![The title screen: Proof of Flight over the percolator slab with paper gliders](docs/screenshot-title.jpg) | ![The paper glider banks along the plank road past solar's sun in the Lambda Reef era, with the HUD and the solar repo card](docs/screenshot-solar.jpg) |
| **lean-svm's compile tunnel** | **percolator's star galaxy** |
| ![The glider threads a ring inside lean-svm's teal compile tunnel in Proof Coast](docs/screenshot-lean-svm.jpg) | ![The glider sweeps percolator's star galaxy arms toward a ring at dawn in Proof Coast](docs/screenshot-percolator.jpg) |

## Run it locally

The game is plain HTML, CSS and JavaScript on Three.js r128, with no build step. GitHub Pages serves it straight from the `main` branch. To run it yourself, serve the folder over HTTP:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. Opening `index.html` directly (`file://`) does not work, because the game fetches its data and models.

Three.js and its GLTFLoader load from cdnjs and jsDelivr, and the fonts from Google Fonts. Everything else is in this repository.

## What's inside

**The road**
- Four eras: Lambda Reef, Cluster Canyon, The Loom and Proof Coast.
- 12 set pieces, including solar's gravity sling, a giant toaster, loom-1's hash chain and percolator's 573-star galaxy.
- One twist for each of the other 51 repos.
- An ending console print in Lean style.

**Data**
- Every fact shown in the game comes from `data/game-data.json`.
- `tools/build-data.py` generates that file from `data/repos.json` (the public listing and the repos' own contents, read 2026-12-19) and from the tables in `design/GAME_DESIGN.md`.
- The build fails if a number in the design drifts from the data.

**Models**
- 43 low-poly models, written as Python scripts for headless Blender 4.0 (`tools/blender/models/`).
- Exported as self-contained glTF (`models/`).
- Every model has a procedural fallback (`js/procgen.js`).

**Sound**
- 25 CC0 sound effects from Kenney's starter kits on GitHub (`sounds/`, with sources in `sounds/manifest.json` and `sounds/CREDITS.md`). The skid sound is by Landeplage, also CC0.
- The wind you fly through is synthesised in the browser (`js/audio.js`).

**Design documents**
- [`design/GAME_DESIGN.md`](design/GAME_DESIGN.md): behaviour and numbers.
- [`design/ARCHITECTURE.md`](design/ARCHITECTURE.md): modules, events, APIs and the test harness.
- [`design/ASSETS.md`](design/ASSETS.md): model specs.

## Tests

The test harness drives the game in headless Chromium with Playwright. Its 16 checks cover:
- boot and self-test;
- layout at four screen sizes and three themes;
- a full deterministic autopilot run;
- a rendered draw-call budget;
- touch, keyboard and reduced motion;
- storage that throws, hot reload, audio unlock, run rules and honesty checks;
- a sandbox scan, the shipped file list, and a GPU-resource and label leak check across restarts.

```bash
npm install playwright   # once, if it is not already installed
node tools/test/run.js
```

Run one check with `node tools/test/run.js --only autopilot`.

`vendor/three.min.js` and `vendor/GLTFLoader.js` are local MIT-licensed copies of three@0.128.0, used only by the harness in place of the CDN.

To rebuild a model and its turntable preview (needs Blender 4.0 and python3-numpy):

```bash
tools/blender/build.sh <id>
```

## Trailer

[`trailer/trailer.mp4`](trailer/trailer.mp4) (1280x720, 30 fps, 56 s) is cut from footage of the game itself, recorded frame by frame on a virtual clock with the game's autopilot. Its soundtrack is mixed from the game's own CC0 sounds and its synthesised wind.

- `sh trailer/make.sh` re-makes it (needs Playwright, Python with numpy and Pillow, and ffmpeg).
- [`trailer/cutlist.txt`](trailer/cutlist.txt) lists the shots.
- [`trailer/trailer-credits.txt`](trailer/trailer-credits.txt) says what is used.

## Credits

- Sounds: Kenney (CC0 1.0), and Landeplage for the skid (CC0 1.0).
- Three.js r128 (MIT, Copyright 2010-2021 Three.js Authors).
- Fonts: Atkinson Hyperlegible, Space Grotesk and JetBrains Mono, via Google Fonts (SIL Open Font License).

The full list with links is in the in-game credits (`data/credits.json`).

## License

The game's code, design documents, Blender model scripts and models are under the [MIT License](LICENSE).
Third-party parts keep their own licences:
- the sounds in `sounds/` are CC0 1.0 (Kenney; the skid by Landeplage);
- `vendor/three.min.js` and `vendor/GLTFLoader.js` are Three.js r128, MIT, Copyright 2010-2021 Three.js Authors;
- the fonts, loaded from Google Fonts, are under the SIL Open Font License.

Repository names, descriptions and other facts about github.com/aeyakovenko's public repositories belong to their author. This is an unofficial fan game, not affiliated with or endorsed by them.
