#!/bin/bash
# Copy the scraper (and only the files it imports) from a checkout of the
# private monorepo szn-official/szn-new into this repo.
#   scripts/sync-from-szn-new.sh /path/to/szn-new
# The file list scripts/files.txt is regenerated each time by
# scripts/list-files.py (scrapers/cli.ts and its transitive relative imports,
# plus @szn/database; and scripts/social-review.ts with its imports and fonts).
# Copies files only, never git history.
set -euo pipefail
SRC=${1:?usage: $0 /path/to/szn-new}
DST=$(cd "$(dirname "$0")/.." && pwd)
python3 "$DST/scripts/list-files.py" "$SRC" > "$DST/scripts/files.txt.new"
mv "$DST/scripts/files.txt.new" "$DST/scripts/files.txt"
rm -rf "$DST/packages/server/src" "$DST/packages/database/src" "$DST/packages/database/prisma" "$DST/packages/server/scripts" \
  "$DST/packages/web" "$DST/scripts/social-review.ts" "$DST/scripts/lib"
while read -r f; do
  [ -z "$f" ] && continue
  mkdir -p "$DST/$(dirname "$f")"
  cp "$SRC/$f" "$DST/$f"
done < "$DST/scripts/files.txt"
echo "synced from szn-new $(git -C "$SRC" rev-parse --short HEAD 2>/dev/null || echo '?')"
