#!/bin/bash
# Apex Cockpit — clean V2 release build (v1.13.0).
# Copies the game into a staging folder and zips it, EXCLUDING internal
# planning docs, test suites and audit screenshots. The repo itself is
# left intact (planning docs stay in the repo; only the release build
# excludes them).
#
# Usage: ./scripts/build-release-v2.sh [output-zip]
# Default output: ~/workspace/apex-cockpit-v2.zip
# Prints the exact byte size + file count, and fails if a forbidden
# file slips in or a service-worker precache entry is missing.
#
# Extraction layout: the ZIP contains ONE top-level folder
# `apex-cockpit-v2/` with the game files directly inside it — unzip it
# anywhere, then serve that folder (python3 -m http.server 8000) and
# open http://localhost:8000. (Same flat one-folder layout as the
# kids ZIP, which used `apex-cockpit-kids/`.)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$HOME/workspace/apex-cockpit-v2.zip}"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
APP="$STAGE/apex-cockpit-v2"
mkdir -p "$APP"

# --- Game files ---
cp "$REPO/index.html" "$REPO/main.js" "$REPO/favicon.ico" \
   "$REPO/manifest.webmanifest" "$REPO/sw.js" "$REPO/package.json" \
   "$REPO/.eslintrc.json" "$APP/"
cp -r "$REPO/js" "$REPO/css" "$REPO/data" "$REPO/vendor" "$REPO/assets" "$APP/"
cp -r "$REPO/scripts" "$APP/"

# --- Shipped docs (user-facing only) ---
cp "$REPO/README.md" "$REPO/CREDITS.md" "$REPO/ASSET_CREDITS.md" "$APP/"
mkdir -p "$APP/docs"
cp "$REPO/docs/CHANGELOG.md" "$REPO/docs/KNOWN_ISSUES.md" \
   "$REPO/docs/PROBLEM_REGISTER_v1.12.0.md" "$REPO/docs/TEST_REPORT_v1.12.0.md" \
   "$REPO/docs/AUDIT_v1.13.0_PHASE1.md" "$REPO/docs/TEST_REPORT_v1.13.0.md" \
   "$REPO/docs/GRAPHICS_AUDIT_v1.11.0.md" "$REPO/docs/GRAPHICS_PHASE2_v1.11.0.md" \
   "$REPO/docs/GRAPHICS_PHASE3_v1.11.0.md" "$REPO/docs/GRAPHICS_PHASE4_v1.11.0.md" \
   "$REPO/docs/GRAPHICS_PHASE5_v1.11.0.md" \
   "$REPO/docs/PACKAGING.md" "$REPO/docs/TEST_REPORT_v1.11.0.md" \
   "$REPO/docs/TEST_REPORT_v1.10.0.md" \
   "$REPO/docs/TEST_REPORT_v1.9.2.md" \
   "$REPO/docs/TEST_REPORT_v1.9.1.md" \
   "$REPO/docs/TEST_REPORT_v1.9.0.md" \
   "$REPO/docs/TEST_REPORT_v1.8.0.md" \
   "$REPO/docs/TEST_REPORT_v1.7.0.md" \
   "$REPO/docs/final-verification-report-v2.md" "$APP/docs/"

# --- Guard: service-worker precache entries must all exist in the zip ---
python3 - "$APP" <<'PY'
import re, os, sys
app = sys.argv[1]
sw = open(os.path.join(app, 'sw.js')).read()
entries = re.findall(r"'(\./[^']*)'", sw.split('const PRECACHE')[1].split('];')[0])
missing = [e for e in entries if not os.path.exists(os.path.join(app, e[2:]))]
if missing:
    print('ERROR: service-worker precache entries missing from release:', missing)
    sys.exit(1)
print(f'precache check: {len(entries)} entries, all present')
PY

# --- Guard: forbidden planning/audit/test material must NOT be in the zip ---
FORBIDDEN='node_modules|shots-[a-z]/|screenshots-final/|/work/|PROJECT_STATUS\.md|PROJECT_ROADMAP\.md|PROGRESS\.md|AUDIT_BUGS_2026-11-28\.md|docs/reference|docs/audit-fix3-2026-11-28|docs/phase-[0-9A-G]-report\.md|docs/phase-[0-9]-report\.md|docs/final-verification-report\.md|docs/requirements\.md|docs/design\.md|docs/wireframes\.md|docs/architecture\.md|docs/test-plan\.md|docs/screenshots|docs/webgl-test\.html|/tests/|\.git/'
if find "$APP" -type f | grep -Eq "$FORBIDDEN"; then
  echo 'ERROR: forbidden planning/audit/test files found in the release:'
  find "$APP" -type f | grep -E "$FORBIDDEN"
  exit 1
fi

# --- Zip (deterministic order, no extra attributes) ---
mkdir -p "$(dirname "$OUT")"
rm -f "$OUT"
(cd "$STAGE" && zip -qr -X "$OUT" apex-cockpit-v2)
COUNT=$(unzip -l "$OUT" | tail -1 | awk '{print $2}')
SIZE=$(stat -c%s "$OUT")
echo "release zip: $OUT"
echo "files: $COUNT"
echo "bytes: $SIZE"
