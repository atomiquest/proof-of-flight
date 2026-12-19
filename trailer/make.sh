#!/bin/sh
# Proof of Flight · trailer/make.sh · re-makes trailer.mp4 and poster.jpg from the game in the parent folder.
#   sh trailer/make.sh            (WORK=/path for the scratch frames, JOBS=3 parallel recorders)
# Needs node with Playwright (and its Chromium), python3 with numpy and Pillow, ffmpeg with libx264.
# Recording takes about 15 minutes with 3 parallel jobs on 4 cores (SwiftShader, about 0.25 s a frame each).
set -e
cd "$(dirname "$0")/.."
WORK=${WORK:-/tmp/pof-trailer}
mkdir -p "$WORK/frames" "$WORK/cards" "$WORK/work"
# 1. footage: one clip per line of shots.jsonl, frame by frame on a virtual clock (record.js)
JPEG=1 xargs -d '\n' -P "${JOBS:-3}" -I{} node trailer/record.js {} "$WORK/frames" < trailer/shots.jsonl
# 2. text cards (cards.js), 3. the cut and the mix (edit.py, cut list in cut.json)
node trailer/cards.js "$WORK/cards"
python3 trailer/edit.py "$WORK/frames" "$WORK/cards" trailer "$WORK/work"
ffprobe -v error -show_entries format=duration,size -of compact trailer/trailer.mp4
