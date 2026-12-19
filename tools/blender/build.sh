#!/usr/bin/env bash
# Build assets with headless Blender and render their turntable check sheets.
#
#   tools/blender/build.sh <asset> [<asset> ...]   # models/<asset>.py -> models/<asset>.gltf
#   tools/blender/build.sh --all                   # every script in tools/blender/models/
#
# For each asset: runs the model script, prints the [lib] lines (warnings, stats),
# then writes tools/blender/previews/<asset>.png and <asset>.json (turntable stats).
# Exit status is non-zero if any build failed or the viewer reported errors.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
if [ "${1:-}" = "--all" ]; then
  set -- $(cd "$HERE/models" && ls ./*.py | sed 's|^\./||; s|\.py$||')
fi
[ $# -gt 0 ] || { echo "usage: $0 <asset> [<asset> ...] | --all" >&2; exit 1; }
mkdir -p "$HERE/previews"
logdir="$(mktemp -d)"
status=0
for name in "$@"; do
  script="$HERE/models/$name.py"
  out="$REPO/models/$name.gltf"
  log="$logdir/$name.log"
  if [ ! -f "$script" ]; then echo "== $name: no script $script" >&2; status=1; continue; fi
  echo "== $name"
  if ! blender -b --factory-startup --python-exit-code 1 --python "$script" -- "$out" > "$log" 2>&1; then
    echo "blender failed, last lines of $log:" >&2
    tail -25 "$log" >&2
    status=1
    continue
  fi
  grep '^\[lib\]' "$log"
  node "$HERE/turntable.js" "$out" "$HERE/previews/$name.png" --json "$HERE/previews/$name.json" > /dev/null || status=1
done
rm -rf "$logdir"
exit $status
