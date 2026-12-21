#!/usr/bin/env bash
# Build bcgovTheme + advocaseExt from source ON A WORKSTATION (optional).
# Not needed to build/run the Docker images: each layer's Dockerfile now
# compiles its extension in a Node builder stage. Use this only as a
# quick local TypeScript check without a Docker build.
# Run from repo root. Requires Node 22 + Corepack (Yarn 4.10.3)
# and a stock SuiteCRM-Core v8.10.4 checkout for the Angular workspace.
set -euo pipefail

SRC="${SUITECRM_SRC:-$HOME/git/suitecrm-8104-src}"
REPO="$(pwd)"

[ -d "$SRC" ] || { echo "Stock checkout not found: $SRC"; echo "git clone --branch v8.10.4 --depth 1 https://github.com/salesagility/SuiteCRM-Core.git $SRC"; exit 1; }
command -v corepack >/dev/null || { echo "corepack not found - install Node 22"; exit 1; }
corepack enable

for ext in bcgovTheme advocaseExt; do
  rm -rf "$SRC/extensions/$ext"
  cp -r "$REPO/extensions/$ext" "$SRC/extensions/$ext"
done

cd "$SRC"
yarn install --immutable
yarn merge-angular-json
yarn build:extension bcgovTheme
yarn build:extension advocaseExt

for ext in bcgovTheme advocaseExt; do
  test -f "$SRC/extensions/$ext/public/remoteEntry.js" || { echo "MISSING $ext remoteEntry.js"; exit 1; }
  rm -rf "$REPO/extensions/$ext/public"
  cp -r "$SRC/extensions/$ext/public" "$REPO/extensions/$ext/public"
done
test -f "$REPO/extensions/bcgovTheme/public/assets/bcgov-theme.css" || { echo "MISSING bcgov-theme.css"; exit 1; }
echo "Extensions built: bcgovTheme + advocaseExt public/ refreshed in $REPO/extensions/"
