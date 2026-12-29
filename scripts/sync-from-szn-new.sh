#!/bin/bash
# Copy the scraper (and only the files it imports) from a checkout of the
# private monorepo szn-official/szn-new into this repo.
#   scripts/sync-from-szn-new.sh /path/to/szn-new
# The file list is scripts/files.txt (scrapers/cli.ts and its transitive
# relative imports, plus @szn/database). If the scraper starts importing a new
# file, add it there. Copies files only, never git history.
set -euo pipefail
SRC=${1:?usage: $0 /path/to/szn-new}
DST=$(cd "$(dirname "$0")/.." && pwd)
rm -rf "$DST/packages/server/src" "$DST/packages/database/src" "$DST/packages/database/prisma" "$DST/packages/server/scripts"
while read -r f; do
  [ -z "$f" ] && continue
  mkdir -p "$DST/$(dirname "$f")"
  cp "$SRC/$f" "$DST/$f"
done < "$DST/scripts/files.txt"
echo "synced from szn-new $(git -C "$SRC" rev-parse --short HEAD 2>/dev/null || echo '?')"
