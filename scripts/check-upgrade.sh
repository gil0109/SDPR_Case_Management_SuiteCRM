#!/usr/bin/env bash
# check-upgrade.sh -- pre-upgrade checks for the three-layer SuiteCRM build.
#
# Usage:
#   scripts/check-upgrade.sh [STOCK_CHECKOUT] [--build] [--repo REPO_ROOT]
#
#   STOCK_CHECKOUT  Stock SuiteCRM-Core checkout of the NEW version
#                   (default: ~/git/suitecrm-8104-src).
#                   Clone e.g.: git clone --branch v8.11.0 --depth 1 \
#                     https://github.com/salesagility/SuiteCRM-Core.git ~/git/suitecrm-new-src
#   --build         Also run scripts/build-extensions.sh against the stock
#                   checkout (needs Node 22 + Corepack; slow, ~minutes).
#   --repo PATH     Repo root (default: parent of this script's folder,
#                   else git top-level of the current directory).
#
# Checks (no core files are overwritten by our layers, so an upgrade is
# mostly verifying the hooks we rely on still exist upstream):
#   1. Every CSS class our theme targets still exists in stock source.
#      Missing class = silent visual fallback to stock purple, not a crash.
#   2. _head.tpl / image_paths.yaml overrides: diff vs stock. Expected
#      delta is 1 line each; anything more means upstream changed the
#      file and our copy masks it -- re-merge before upgrading.
#   3. Stock version vs the version pinned in this repo.
#   4. Every file under docker/advocase-image/patches/ still has a target
#      upstream (a vanished target usually means upstream fixed/removed it).
#   5. Prints the manual smoke checklist.
#
# Exit code: 0 = PASS, 1 = WARN (review before upgrading), 2 = FAIL.
set -u

STOCK="${HOME}/git/suitecrm-8104-src"
REPO=""
DO_BUILD=0

while [ $# -gt 0 ]; do
  case "$1" in
    --build) DO_BUILD=1 ;;
    --repo) shift; REPO="${1:-}" ;;
    -h|--help) sed -n '2,32p' "$0"; exit 0 ;;
    *) STOCK="$1" ;;
  esac
  shift
done

if [ -z "$REPO" ]; then
  SCRIPT_DIR="$(cd "$(dirname "$0")" 2>/dev/null && pwd)"
  if [ -n "$SCRIPT_DIR" ] && [ -d "$SCRIPT_DIR/../extensions" ]; then
    REPO="$(cd "$SCRIPT_DIR/.." && pwd)"
  else
    REPO="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
  fi
fi

PASS=0; WARN=0; FAIL=0
ok()   { echo "  PASS  $*"; PASS=$((PASS+1)); }
warn() { echo "  WARN  $*"; WARN=$((WARN+1)); }
fail() { echo "  FAIL  $*"; FAIL=$((FAIL+1)); }
info() { echo "        $*"; }

echo "SuiteCRM upgrade check"
echo "  repo:  $REPO"
echo "  stock: $STOCK"
echo

if [ ! -d "$STOCK" ]; then
  fail "stock checkout not found: $STOCK"
  info "clone the new version first, e.g.:"
  info "  git clone --branch vX.Y.Z --depth 1 https://github.com/salesagility/SuiteCRM-Core.git $STOCK"
  echo; echo "Summary: FAIL (no stock checkout)"; exit 2
fi

# First existing file from a list of candidates.
first_file() {
  for f in "$@"; do [ -f "$f" ] && { echo "$f"; return; }; done
}

# ---------------------------------------------------------------- version
echo "[1] Version"
PINNED="$(grep -rhoE '8\.[0-9]+\.[0-9]+' \
  "$REPO/scripts/build-extensions.sh" \
  "$REPO/docker/suitecrm-image/compose.local.yaml" 2>/dev/null \
  | sort | uniq -c | sort -rn | head -1 | awk '{print $2}')"
STOCK_VER=""
for f in "$STOCK/composer.json" "$STOCK/core/backend/composer.json" \
         "$STOCK/package.json" "$STOCK/core/app/package.json"; do
  [ -f "$f" ] || continue
  STOCK_VER="$(grep -oE '"version"[[:space:]]*:[[:space:]]*"[^"]+"' "$f" | head -1 \
               | sed -E 's/.*"([^"]+)"$/\1/')"
  [ -n "$STOCK_VER" ] && { info "stock version $STOCK_VER (from ${f#$STOCK/})"; break; }
done
[ -z "$STOCK_VER" ] && STOCK_VER="$(cd "$STOCK" && git describe --tags 2>/dev/null | sed 's/^v//')"
if [ -z "$STOCK_VER" ]; then
  warn "could not determine stock version (no version field / git tag)"
elif [ -n "$PINNED" ] && [ "$STOCK_VER" = "$PINNED" ]; then
  ok "stock $STOCK_VER matches pinned $PINNED (same-version sanity run)"
else
  warn "stock $STOCK_VER vs pinned ${PINNED:-unknown} -- expected when checking a new release; bump pins after checks pass"
fi
# PHP support window, if stock declares it.
PHP_REQ="$(grep -rhoE '"php"[[:space:]]*:[[:space:]]*"[^"]+"' \
  "$STOCK/composer.json" "$STOCK/core/backend/composer.json" 2>/dev/null | head -1)"
[ -n "$PHP_REQ" ] && info "stock composer php requirement: $PHP_REQ"
grep -h '^FROM php' "$REPO/docker/suitecrm-image/Dockerfile" 2>/dev/null | sed 's/^/        repo base image: /'
echo

# ------------------------------------------------------------ CSS classes
echo "[2] Theme CSS selectors still present in stock"
SHELL_CSS="$(first_file \
  "$REPO/extensions/bcgovTheme/app/src/assets/bcgov-theme.css" \
  "$HOME/workspace/proactivity/bcgov-dashboard-logo-2026-12-20/bcgov-theme-v5.css")"
LEGACY_CSS="$(first_file \
  "$REPO/docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom/themes/suite8/css/bcgov/bcgov.css" \
  "$HOME/workspace/proactivity/bcgov-dashboard-logo-2026-12-20/bcgov-legacy-v2.css")"

# Our own injected classes + filename extensions that look like classes.
IGNORE='^(bcgov.*|css|scss|tpl|php|html|ttf|woff|woff2|eot|ico|png|jpg|svg|csv|js|json|yaml|yml)$'

extract_classes() {
  # Strip comments and url(...) so asset filenames don't count as selectors.
  sed -e 's|/\*[^*]*\*/||g' -e 's|url([^)]*)||g' "$1" \
    | grep -oE '\.[a-zA-Z][a-zA-Z0-9_-]*' | tr -d '.' | sort -u \
    | grep -vE "$IGNORE"
}

check_css() {
  css="$1"; label="$2"
  if [ -z "$css" ]; then warn "$label CSS not found in repo"; return; fi
  info "$label: ${css#$REPO/}"
  missing=""
  total=0
  for cls in $(extract_classes "$css"); do
    total=$((total+1))
    if ! grep -rqF --exclude-dir=node_modules --exclude-dir=vendor \
           --exclude-dir=.git --exclude-dir=cache \
           "$cls" "$STOCK/core" "$STOCK/public" "$STOCK/config" 2>/dev/null; then
      # Fall back to whole tree (layout may differ in new versions).
      grep -rqF --exclude-dir=node_modules --exclude-dir=vendor \
        --exclude-dir=.git --exclude-dir=cache "$cls" "$STOCK" 2>/dev/null \
        || missing="$missing $cls"
    fi
  done
  if [ -z "$missing" ]; then
    ok "$label: all $total targeted classes found in stock"
  else
    warn "$label: classes NOT found in stock (renamed/removed upstream?):"
    for cls in $missing; do info "  .$cls"; done
    info "theme will silently fall back to stock styling for these; update selectors"
  fi
}
check_css "$SHELL_CSS" "shell (Angular)"
check_css "$LEGACY_CSS" "legacy (classic iframe)"
echo

# ------------------------------------------------------- override diffs
echo "[3] Override files vs stock (expected delta: our 1 line each)"

diff_check() {
  ours="$1"; stock="$2"; label="$3"; expect_re="$4"
  if [ -z "$ours" ]; then warn "$label: our file not found"; return; fi
  if [ -z "$stock" ]; then
    fail "$label: stock counterpart not found upstream (moved/removed?)"
    info "ours: ${ours#$REPO/}"
    return
  fi
  # Changed lines, excluding diff headers and our expected addition.
  extra="$(diff -u "$stock" "$ours" 2>/dev/null \
           | grep -E '^[+-]' | grep -vE '^(\+\+\+|---)' \
           | grep -vE "$expect_re" | grep -vE '^[+-][[:space:]]*(#|\{?\*|//|$)' || true)"
  if [ -z "$extra" ]; then
    ok "$label: only the expected delta vs stock"
  else
    warn "$label: upstream file changed -- re-merge before upgrading"
    info "stock: ${stock#$STOCK/}   ours: ${ours#$REPO/}"
    echo "$extra" | head -20 | sed 's/^/        /'
    n="$(echo "$extra" | wc -l)"
    [ "$n" -gt 20 ] && info "  ... ($n changed lines total; run: diff -u $stock $ours)"
  fi
}

OUR_HEAD="$(first_file \
  "$REPO/docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom/themes/suite8/tpls/_head.tpl" \
  "$HOME/workspace/proactivity/bcgov-dashboard-logo-2026-12-20/_head.tpl")"
STOCK_HEAD="$(first_file \
  "$STOCK/public/legacy/themes/suite8/tpls/_head.tpl" \
  "$STOCK/legacy/themes/suite8/tpls/_head.tpl")"
diff_check "$OUR_HEAD" "$STOCK_HEAD" "_head.tpl" 'bcgov\.css'

OUR_PATHS="$(first_file \
  "$REPO/extensions/bcgovTheme/config/services/themes/image_paths.yaml" \
  "$HOME/workspace/proactivity/bcgov-dashboard-logo-2026-12-20/config/services/themes/image_paths.yaml")"
STOCK_PATHS="$(first_file \
  "$STOCK/config/services/themes/image_paths.yaml" \
  "$STOCK/core/backend/config/services/themes/image_paths.yaml")"
diff_check "$OUR_PATHS" "$STOCK_PATHS" "image_paths.yaml" 'extensions/bcgovTheme'
echo

# ---------------------------------------------------------------- patches
echo "[4] Patch targets still exist upstream"
PATCH_DIR="$REPO/docker/advocase-image/patches"
if [ ! -d "$PATCH_DIR" ] || [ -z "$(find "$PATCH_DIR" -type f ! -name '.gitkeep' 2>/dev/null)" ]; then
  ok "no patches in docker/advocase-image/patches/ (nothing to reapply)"
else
  n=0; gone=""
  while IFS= read -r p; do
    rel="${p#$PATCH_DIR/}"
    n=$((n+1))
    [ -f "$STOCK/$rel" ] || gone="$gone $rel"
  done <<EOF
$(find "$PATCH_DIR" -type f ! -name '.gitkeep' | sort)
EOF
  if [ -z "$gone" ]; then
    ok "all $n patch targets exist in stock (still verify each patch is needed)"
  else
    warn "patch targets missing upstream (fixed/removed? drop or rework):"
    for rel in $gone; do info "  $rel"; done
  fi
fi
echo

# ---------------------------------------------------------- extension build
echo "[5] Extension build"
if [ "$DO_BUILD" -eq 1 ]; then
  if [ -x "$REPO/scripts/build-extensions.sh" ]; then
    info "running scripts/build-extensions.sh against $STOCK ..."
    if SUITECRM_SRC="$STOCK" "$REPO/scripts/build-extensions.sh"; then
      ok "extensions build against stock $STOCK_VER"
    else
      fail "extension build failed against stock -- see output above"
    fi
  else
    warn "scripts/build-extensions.sh not found/executable; skipped"
  fi
else
  info "skipped (pass --build to compile bcgovTheme + advocaseExt against stock)"
  ok "build check deferred"
fi
echo

# ------------------------------------------------------------- smoke list
echo "[6] Manual smoke checklist (after bumping version + rebuilding layers)"
cat <<'EOF'
        [ ] SAML login completes, session persists (Redis), no login loop
        [ ] Dashboard: BC Gov blue dashlets, logo in navbar, no purple
        [ ] List view (Accounts/Contacts): blue bars/buttons, record name clickable
        [ ] Record view: blue Edit/Insights/Actions, tabs, gold star
        [ ] Advocase layer: Advocase logo + favicon, trimmed menus, custom fields
        [ ] BC Gov layer: BC Gov logo + favicon, stock menus
        [ ] Base layer: stock purple, no theme leakage
        [ ] php -v in container matches pinned patched version
        [ ] Legacy classic view (dashboard iframe) still themed
EOF
echo

echo "Summary: $PASS pass, $WARN warn, $FAIL fail"
if [ "$FAIL" -gt 0 ]; then echo "Result: FAIL -- fix above before upgrading"; exit 2; fi
if [ "$WARN" -gt 0 ]; then echo "Result: WARN -- review warnings, then upgrade is mechanical"; exit 1; fi
echo "Result: PASS -- upgrade should be mechanical"
exit 0
