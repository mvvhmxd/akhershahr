#!/bin/sh
# Copies the models, fonts and data tables GameStage needs from the web game into the
# package's Resources, byte for byte.
#   ios/sync-models.sh          copy
#   ios/sync-models.sh --check  fail if any copy is missing, stale or unexpected
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
dest="$root/ios/GameStage/Sources/GameStage/Resources"

mode=copy
case "${1:-}" in
  "") ;;
  --check) mode=check ;;
  *) echo "usage: $0 [--check]" >&2; exit 2 ;;
esac

# source (relative to the repo) | destination (relative to Resources)
list() {
  for dir in family home scenes; do
    for f in "$root/assets/models/$dir"/*.glb; do
      echo "assets/models/$dir/${f##*/}|models/$dir/${f##*/}"
    done
  done
  for n in building microbus tuktuk; do
    echo "assets/models/street/$n.glb|models/street/$n.glb"
  done
  for n in Lalezar-Regular.woff2 Cairo-Variable.woff2 OFL-Lalezar.txt OFL-Cairo.txt; do
    echo "assets/fonts/$n|fonts/$n"
  done
  echo "src/content/situations.json|content/situations.json"
  echo "src/content/config.json|content/config.json"
}

status=0
expected=$(list)
while IFS='|' read -r src out; do
  if [ "$mode" = copy ]; then
    mkdir -p "$(dirname "$dest/$out")"
    cp "$root/$src" "$dest/$out"
  elif ! cmp -s "$root/$src" "$dest/$out"; then
    echo "out of date: $out (from $src)" >&2
    status=1
  fi
done <<LIST
$expected
LIST

# Anything in Resources that is no longer on the list.
if [ -d "$dest" ]; then
  for f in $(cd "$dest" && find . -type f ! -name .DS_Store | sed 's|^\./||'); do
    if ! printf '%s\n' "$expected" | grep -q "|$f\$"; then
      if [ "$mode" = copy ]; then rm "$dest/$f"; else echo "unexpected: $f" >&2; status=1; fi
    fi
  done
fi

[ "$status" = 0 ] && echo "models in sync ($mode)"
exit $status
