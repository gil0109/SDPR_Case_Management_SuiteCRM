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
#   5. Prod-parity hooks (Advocase only): Quick Actions config/labels/routes,
#      trimmed module menus, My Open Cases dashlet + dashboard/nav seeds,
#      navigation tab limits, hide-More and +Create selectors, CSS v7 classes.
#   6. Prints the manual smoke checklist.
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

# module_routing.yaml: full copy of stock, only meetings/calls
# record: true (modern Communication/Call record screens). Any other
# diff vs stock means upstream changed routing -- re-copy and re-apply.
OUR_ROUTING="$REPO/extensions/advocaseExt/config/services/module/module_routing.yaml"
STOCK_ROUTING="$(first_file \
  "$STOCK/config/services/module/module_routing.yaml" \
  "$STOCK/core/backend/config/services/module/module_routing.yaml")"
diff_check "$OUR_ROUTING" "$STOCK_ROUTING" "module_routing.yaml" 'record: (true|false)|^#'

# subpanel_buttons_panel_limits.yaml: Advocase raises Large so the
# Contacts/Cases subpanel chips are not pushed out of the bar. Any
# other diff vs stock means upstream changed the limits -- re-copy
# and re-apply the numbers.
OUR_LIMITS="$REPO/extensions/advocaseExt/config/services/module/recordview/subpanel_buttons_panel_limits.yaml"
STOCK_LIMITS="$(first_file \
  "$STOCK/config/services/module/recordview/subpanel_buttons_panel_limits.yaml" \
  "$STOCK/core/backend/config/services/module/recordview/subpanel_buttons_panel_limits.yaml")"
diff_check "$OUR_LIMITS" "$STOCK_LIMITS" "subpanel_buttons_panel_limits.yaml" '(XSmall|Small|Medium|Large|XLarge):|^#'

# Reports Edit: Advocase custom detailviewdefs must keep EDIT first
# (stock 8.10 does not render a separate Edit button for Reports).
if grep -q "0 => 'EDIT'" "$REPO/docker/advocase-image/custom/public/legacy/custom/modules/AOR_Reports/metadata/detailviewdefs.php" 2>/dev/null; then
  ok "Reports detailviewdefs keeps EDIT button"
else
  warn "Reports detailviewdefs EDIT button missing -- Reports record would have no Edit"
fi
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


# ------------------------------------------------------- prod parity hooks
echo "[6] Prod parity (Advocase only; BC Gov/base must stay stock)"
CUSTOM="$REPO/docker/advocase-image/custom/public/legacy/custom"
in_stock() { grep -rqF --exclude-dir=node_modules --exclude-dir=vendor \
  --exclude-dir=.git --exclude-dir=cache "$1" "$STOCK" 2>/dev/null; }

# Quick Actions: staff see "+ Create" with prod's 7 items.
QA="$REPO/extensions/advocaseExt/config/services/ui/quick_actions.yaml"
if [ -f "$QA" ]; then
  n="$(grep -c 'labelKey:' "$QA")"
  [ "$n" -eq 7 ] && ok "quick_actions.yaml: 7 actions (prod Create list)" \
                 || warn "quick_actions.yaml: $n actions, expected 7"
  grep -q 'use_navigation_modules: false' "$QA" \
    && ok "quick_actions: predefined list mode (verbatim prod list)" \
    || warn "quick_actions: use_navigation_modules not false -- list will be derived/deduped"
  miss=""
  for k in $(grep -oE 'labelKey: [A-Z_]+' "$QA" | awk '{print $2}' | sort -u); do
    in_stock "$k" || miss="$miss $k"
  done
  [ -z "$miss" ] && ok "quick_actions labelKeys all exist in stock" \
                 || warn "quick_actions labelKeys missing upstream:$miss (labels will show raw keys)"
  in_stock "getQuickActions" && ok "stock NavbarHandler::getQuickActions hook present" \
    || warn "getQuickActions not found upstream -- Quick Actions mechanism changed"
  [ -f "$STOCK/config/services/ui/quick_actions.yaml" ] \
    && ok "stock quick_actions.yaml present (our parameter overrides it)" \
    || warn "stock config/services/ui/quick_actions.yaml moved/removed -- check override still wins"
else warn "advocaseExt quick_actions.yaml not found (Create menu falls back to stock)"; fi
if grep -rq 'quick_actions' "$REPO/extensions/bcgovTheme/config" 2>/dev/null; then
  fail "bcgovTheme defines quick_actions -- it loads after advocaseExt and would win; BC Gov must stay stock"
else ok "bcgovTheme does not define quick_actions (BC Gov stock dropdowns)"; fi

# Trimmed module dropdowns: Create/View only, no Import (Advocase).
for m in Cases Meetings Contacts; do
  if [ -f "$CUSTOM/modules/$m/Menu.php" ]; then
    [ -f "$STOCK/public/legacy/modules/$m/Menu.php" ] \
      && ok "$m Menu.php: stock counterpart exists (re-diff: ours = stock minus Import)" \
      || warn "$m Menu.php: no stock counterpart upstream (moved/removed?)"
  else warn "$m custom Menu.php missing (dropdown reverts to stock incl. Import)"; fi
done

# My Open Cases dashlet: City/Region columns staff see on dashboard.
DV="$CUSTOM/modules/Cases/metadata/dashletviewdefs.php"
if [ -f "$DV" ]; then
  miss=""
  for f in advocase_case_city_c advocase_case_region_c date_entered name; do
    grep -q "'$f'" "$DV" || miss="$miss $f"
  done
  [ -z "$miss" ] && ok "dashletviewdefs: Date/Subject/City/Region columns present" \
                 || warn "dashletviewdefs missing fields:$miss"
  grep -rq 'advocase_case_city_c' "$CUSTOM/Extension/modules/Cases" 2>/dev/null \
    && ok "Cases city/region vardefs present in repo custom Extension" \
    || warn "Cases city/region vardefs not found in repo (dashlet columns would be empty)"
else warn "Cases dashletviewdefs.php missing (My Open Cases columns revert to stock)"; fi
in_stock "MyCasesDashlet" && ok "stock MyCasesDashlet class present" \
  || warn "MyCasesDashlet not found upstream -- dashlet mechanism changed"
[ -f "$CUSTOM/modules/Home/dashlets.php" ] \
  && ok "Home dashlets.php default dashboard override present" \
  || warn "Home dashlets.php missing (new users get stock dashboard)"
in_stock "SugarFeedDashlet" && ok "stock SugarFeedDashlet (My Activity Stream) present" \
  || warn "SugarFeedDashlet not found upstream -- Activity Stream may vanish/duplicate"

# Seed scripts: fresh installs match prod, admin/user choices win.
for sc in seed-advocase-nav.php seed-advocase-dashboard.php check-upgrade.sh; do
  [ -f "$REPO/scripts/$sc" ] && ok "scripts/$sc present" \
    || warn "scripts/$sc missing (fresh-install parity / this check not reproducible)"
done

# Navigation tab limits: Knowledge Base visible at Large width.
NTL="$REPO/extensions/advocaseExt/config/services/themes/navigation_tab_limits.yaml"
if [ -f "$NTL" ]; then
  grep -qE '^[[:space:]]*Large:[[:space:]]*[5-9]' "$NTL" \
    && ok "navigation_tab_limits: Large >= 5 (Knowledge Base visible)" \
    || warn "navigation_tab_limits: Large < 5 -- Knowledge Base hides under More"
else warn "advocaseExt navigation_tab_limits.yaml missing"; fi
in_stock "themes.navigation_tab_limits" \
  && ok "stock themes.navigation_tab_limits parameter present" \
  || warn "themes.navigation_tab_limits parameter gone upstream -- tab limits config dead"

# JS selectors: hide redundant More, Create label, no dropdown icons
# (cosmetic if broken -- icons/More simply return).
EXT="$REPO/extensions/advocaseExt/app/src/extension.module.ts"
for sel in nav-collapsed-items top-nav-link action-new primary-global-link submenu sub-nav-link action-btn-icon home-nav-link home-icon home-nav action-history action-alert dropdown-menu more-menu; do
  if [ -f "$EXT" ] && grep -q "$sel" "$EXT"; then
    in_stock "$sel" && ok "selector .$sel: used by us, present in stock" \
      || warn "selector .$sel: NOT in stock -- hide-More/Create/no-icons/notifications parity silently stops working"
  else warn "selector .$sel not found in advocaseExt module (feature removed?)"; fi
done
# Icon hiding must stay Advocase-only: bcgovTheme CSS is shared with
# the BC Gov layer, which keeps stock dropdown/Create icons.
if grep -Rqs "sub-nav-link scrm-image\|action-btn-icon" "$REPO/extensions/bcgovTheme" 2>/dev/null; then
  fail "bcgovTheme hides dropdown/Create icons -- BC Gov layer must stay stock"
else ok "bcgovTheme does not hide dropdown/Create icons (Advocase-only)"; fi
if grep -RqsE "action-history[^}]*display:[[:space:]]*none" "$REPO/extensions/bcgovTheme" 2>/dev/null; then
  fail "bcgovTheme hides recently-viewed clock -- hiding stays Advocase-only"
else ok "bcgovTheme styles but does not hide recently-viewed clock"; fi
# White dropdowns + hidden navbar logo must stay Advocase-only.
if [ -f "$EXT" ] && grep -q "advocase-white-dropdowns" "$EXT" && grep -q "bcgov-header-logo" "$EXT"; then
  ok "advocaseExt white dropdowns + hidden navbar logo present"
else warn "advocaseExt white-dropdown/logo-hide style missing (blue menus / sun logo return)"; fi
if grep -Rqs "advocase-white-dropdowns" "$REPO/extensions/bcgovTheme" 2>/dev/null; then
  fail "bcgovTheme has Advocase white dropdowns -- BC Gov layer must stay stock"
else ok "bcgovTheme does not restyle dropdowns white (Advocase-only)"; fi

# CSS v7 cosmetic classes (also covered generically in [2]).
for cls in favorite-on favorite-off favorite-star btn-pagination invitees_item invitee_btn; do
  in_stock "$cls" && ok "CSS v7 class .$cls present in stock" \
    || warn "CSS v7 class .$cls missing upstream (gold star/chip/pagination falls back)"
done
echo

# ------------------------------------------------------------- smoke list
echo "[7] Manual smoke checklist (after bumping version + rebuilding layers)"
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
        [ ] Advocase + Create: 7 items (Case, Schedule Communication, Contact,
            Report, Knowledge Base, Schedule Meeting, Schedule Call), each opens
            the right form; non-admin role can click all 7 (predefined list
            bypasses ACL -- verify)
        [ ] Advocase dropdowns: Cases/Contacts Create+View (no Import),
            Communications Schedule/View/Recently Viewed,
            Reports Create/View/Import, Knowledge Base Create/View,
            text only -- no +/eye icons; Create button text only,
            no misaligned + icon; ALL dropdown menus (module, Create,
            More) WHITE background, dark text, light hover -- not blue
        [ ] Advocase nav: Home (text, no house icon) then Cases/
            Communications/Contacts/Reports/Knowledge Base in that order
            on EVERY page (incl. Contacts/Knowledge Base -- current module
            must not jump first), NO Advocase sun logo in navbar (login
            logo still Advocase), no redundant More at desktop width
            incl. Knowledge Base page; More returns
            when narrowed; Create is a white bordered "Create" dropdown
            button with caret, like prod
        [ ] Dashboard: My Open Cases (Date Created/Subject/City/Region,
            assigned to viewer, open only) + My Activity Stream, no duplicates
        [ ] Advocase top-right: NO recently-viewed clock; notification
            bell visible ~2s after login (if absent, check Alerts ACL
            for the role -- stock suppresses bell without alerts access);
            Communications dropdown Recently Viewed section still present
        [ ] Calls record: gold star, pale reminder chip, readable Prev/Next
        [ ] BC Gov layer: stock dropdowns/Quick Actions, Meetings label,
            More present, clock + bell present, BC Gov logo, white dropdowns; no Advocase-only hiding (clock/icons/logo) leakage
EOF
echo

echo "Summary: $PASS pass, $WARN warn, $FAIL fail"
if [ "$FAIL" -gt 0 ]; then echo "Result: FAIL -- fix above before upgrading"; exit 2; fi
if [ "$WARN" -gt 0 ]; then echo "Result: WARN -- review warnings, then upgrade is mechanical"; exit 1; fi
echo "Result: PASS -- upgrade should be mechanical"
exit 0
