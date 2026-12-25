#!/bin/sh
# Recopies the game content tables from src/content into the GameCore package.
# Usage: ios/sync-content.sh          copy
#        ios/sync-content.sh --check  exit 1 if any copy differs
set -eu
here=$(cd "$(dirname "$0")" && pwd)
src="$here/../src/content"
dst="$here/GameCore/Sources/GameCore/Resources"
status=0
for name in config decisions events endings moments cards.generated styleModel fallbackLines; do
  if [ "${1:-}" = "--check" ]; then
    if ! cmp -s "$src/$name.json" "$dst/$name.json"; then
      echo "differs: $name.json" >&2
      status=1
    fi
  else
    cp "$src/$name.json" "$dst/$name.json"
  fi
done
if [ "${1:-}" = "--check" ] && [ "$status" = 0 ]; then echo "content in sync"; fi
exit $status
