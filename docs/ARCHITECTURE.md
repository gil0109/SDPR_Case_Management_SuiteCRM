# Architecture — three-layer build

The application is three stacked Docker images. Each layer builds `FROM`
the one below and only **adds** files; no layer overwrites SuiteCRM core.
That is what makes upgrades and theme-only reuse possible.

## Layers

### 1. CRM base — `suitecrm-base:8.10.4`
`docker/suitecrm-image/`, compose profile `base`.

- Stock SuiteCRM **8.10.4**, downloaded at image build, on **PHP 8.4.29**
  (`php:8.4.29-apache-bookworm`, pinned in the Dockerfile — not a floating
  tag). SuiteCRM 8.10 supports PHP 8.2–8.4; PHP 8.2 security support ends
  **31 Dec 2026**, so 8.4 is the supported choice (security fixes to
  Dec 2028). Bump the pin deliberately on PHP security releases and
  rebuild — a floating tag only updates when someone re-pulls, which is
  how vulnerable PHP ships unnoticed. Verify what is actually running:
  `docker compose ... exec suitecrm-advocase php -v`.
- **SAML** via SuiteCRM's native bundle (`nbgrp/onelogin-saml-bundle`,
  8.7+), configured purely by environment variables. No custom SAML code,
  no core overwrites.
- **`redisSession` extension** — overrides Symfony's session handler so
  sessions actually live in Redis (see MIGRATION-8.10.4.md for why php.ini
  alone does not work). Session env: `SESSION_SAVE_HANDLER=redis`,
  `SESSION_SAVE_PATH=tcp://redis:6379?...` locally; `rediscluster` on
  OpenShift.
- MariaDB **11.8** and Redis run as separate compose/Helm services, shared
  by all layers.

SAML + Redis sessions are treated as platform: every install needs them,
so they live in base, not in the theme or Advocase layers.

### 2. BC Gov theme — `suitecrm-bcgov:8.10.4`
`docker/bcgovtheme-image/`, compose profile `bcgov`. Replaces the old
247-file core overlay.

- **`extensions/bcgovTheme`** — theme only: `bcgov-theme.css`
  (BC Gov tokens, primary `#013366`, link `#255A90`, surface `#053662`),
  BC Sans fonts, BC Gov logo, BC Gov favicon. No Advocase config.
  The CSS covers the Angular shell (navbar, list view, record view) —
  dashboard dashlets are a **legacy classic view inside an iframe**, so
  shell CSS cannot reach them; they are styled by the legacy sub-theme.
- The extension module **injects its own stylesheet, header logo and
  favicon** when the shell loads it. This is required: the SuiteCRM shell
  loads an extension by fetching only `remoteEntry.js` and never loads the
  extension's `index.html`, so a global `styles.scss` output is never
  requested by the browser, the logged-in navbar has no logo element
  (home icon only), and the shell `index.html` hardcodes the stock
  favicon. The module appends the `<link>` itself, inserts
  `assets/bcgov-logo.png` before the home link, and re-points
  `link[rel=icon]` to the BC Gov favicon (MutationObserver, idempotent).
  Login-page logo resolves through stock `themes.image_paths`; the
  extension config repeats the stock list with its own assets path
  appended last so the BC Gov logo wins by filename.
- **Legacy sub-theme** (`docker/bcgovtheme-image/legacy-subtheme/`) —
  plain CSS + fonts + logo under `public/legacy/custom/themes/` for
  classic (legacy) views, preserved by the upgrader. Includes
  `tpls/_head.tpl`, a copy of the stock head template with **one added
  line** linking `custom/themes/suite8/css/bcgov/bcgov.css` after
  `{$SUGAR_CSS}` — without it nothing loads the legacy CSS and dashlets
  stay stock purple.
- Installable alone on stock SuiteCRM for a BC Gov-themed CRM with no
  Advocase behaviour.

### 3. Advocase — `suitecrm-advocase:8.10.4`
`docker/advocase-image/`, compose profile `advocase`.

- **`extensions/advocaseExt`** — Advocase only: config YAMLs (listview line
  actions, subpanel top buttons, navigation tab limits) and a frontend
  module that **swaps the header logo, login logo and favicon** from
  BC Gov to Advocase (`assets/advocase-logo.png`). The swap is JS, not
  config: extension config is imported alphabetically, so `advocaseExt`
  loads *before* `bcgovTheme` and a config override would lose. No CSS or
  fonts — colours stay BC Gov in both layers; only the marks differ.
- **Legacy `custom/`** (`docker/advocase-image/custom/`) — custom fields
  (31 via Extension vardefs: Cases 19, Contacts 11, Meetings 1), layouts,
  dropdowns, language. Already upgrade-safe; the upgrader preserves it.
- **Patches** (`docker/advocase-image/patches/`) — explicit named files for
  changes with no extension point, re-reviewed every upgrade. Currently
  empty pending keep/drop decisions on the old overlay's non-extension
  changes (notably `SubPanelDefinitionHandler`, legacy scheduler/search
  templates).

## Where does a change belong?

| Change | Layer / location |
|---|---|
| SuiteCRM version bump, PHP version, SAML/Redis platform config | Base — `docker/suitecrm-image/` |
| Colours, fonts, logo, header, classic-view styling | BC Gov — `extensions/bcgovTheme` CSS/assets, or legacy sub-theme |
| Menus, buttons, list/subpanel config, tab limits | Advocase — `extensions/advocaseExt/config/` |
| Custom fields, layouts, dropdowns, language strings | Advocase — legacy `custom/` |
| Behaviour change with a supported extension point | Advocase (or theme, if purely presentational) — extension component override |
| Behaviour change with **no** extension point | Advocase — explicit patch file in `patches/`, documented and re-reviewed per upgrade |
| Anything that would overwrite a SuiteCRM core file | **Stop.** Find an extension point, or make it a named patch. Core overwrites are how the old 307-file overlay happened. |

Rule of thumb: if another BC Gov team would want it, it's theme; if only
OASQ/Advocase wants it, it's Advocase; if every SuiteCRM install needs it,
it's base.

## Build mechanics

- Extension source lives at repo root (`extensions/`) so it is reusable
  and CI-friendly. Each layer's Dockerfile compiles its extension from
  source in a Node 22 builder stage (Yarn 4.10.3 via Corepack, stock
  SuiteCRM-Core checkout of the matching version downloaded by the
  builder, `yarn merge-angular-json`, `yarn build:extension <name>`),
  producing `public/remoteEntry.js` + assets. No host Node/Yarn and no
  separate CI extension step; hashed built assets are not committed as
  source and host-built `extensions/*/public/` is excluded from the
  build context (`.dockerignore`) so it cannot leak into an image.
- Docker build context for layers 2–3 is the repo root; Dockerfiles copy
  the built extension from the builder stage to both
  `/suitecrm/extensions/<name>` and
  `/opt/suitecrm/build-files/suitecrm/extensions/<name>` (the entrypoint
  copies `build-files` over `/` on every start), plus pre-copy
  `public/extensions/<name>` so assets work before cache warmup.
- Compose profiles `base|bcgov|advocase` in
  `docker/suitecrm-image/compose.local.yaml` select the layer; all share
  MariaDB/Redis and port 8181, so run one at a time and down the current
  layer before switching.
- Image tags carry the SuiteCRM version (`:8.10.4`). In CI, push all three
  tags; downstream builds pass `--build-arg BASE_IMAGE=<registry>/suitecrm-base:8.10.4`
  (likewise bcgov → advocase). Mirror images to Artifactory for OpenShift
  rather than pulling from Docker Hub in production.

## Will this survive SuiteCRM upgrades?

Mostly yes — that is the point of the layering. No core files are
overwritten, so an upgrade swaps the stock base and re-applies our layers
instead of re-diffing the old 307-file overlay. Honest breakdown:

| Piece | Survives upgrade? | What to do |
|---|---|---|
| Extensions (`bcgovTheme`, `advocaseExt`, `redisSession`) | ✅ Supported mechanism | Bump `SUITECRM_VERSION` in the layer Dockerfiles; the builder stage recompiles against the new stock checkout and compile errors fail the Docker build |
| Extension config YAMLs (menus, buttons, tab limits) | ✅ | Rebuild; spot-check menus after |
| Legacy `custom/` (fields, layouts, language, listviewdefs) | ✅ Upgrader preserves it | Quick Repair & Rebuild; check custom fields still render |
| Docker layers + PHP pin | ✅ Ours to bump | Bump SuiteCRM/PHP pins deliberately; PHP security releases mean rebuild, not just re-pull |
| Logo/favicon JS injection + Advocase swap | ⚠️ Re-check | If upstream changes navbar DOM, logo may not inject — visual only, no breakage. Screenshot check catches it |
| Theme CSS selectors (shell + legacy) | ⚠️ Re-check | If upstream renames classes (`.top-panel`, `.h3Row`, `.settings-button`, …), affected spots silently fall back to stock purple. Visual regression only. `check-upgrade.sh` greps stock for every targeted class |
| `tpls/_head.tpl` (stock copy + 1 line) | ⚠️ Re-diff | If upstream changes `_head.tpl`, our copy masks their change until re-merged. The one real maintenance item; script diffs it |
| `image_paths.yaml` (stock list + our path) | ⚠️ Re-diff | Same: script diffs vs stock; expected delta is our appended path only |
| 68 old Angular core components | ❌ Not yet ported | Triage pending: styling → CSS, behaviour → extension override, obsolete → drop. Until done, those behaviours are absent, not broken |
| 23 explicit patches (keep/drop pending) | ⚠️ By design | Named files in `patches/`, re-reviewed/re-applied each upgrade; a vanished upstream target usually means upstream fixed it |

Net: upgrade = bump stock version → run the check script → rebuild
extensions → build base → bcgov → advocase → SuiteCRM upgrade + Quick
Repair & Rebuild on a production DB copy → screenshot check. If an
upgrade requires editing core, that change belongs in `patches/` with a
note explaining why.

## Checking before an upgrade

Clone the new stock version, then run the check script against it
*before* bumping any pins:

```bash
git clone --branch vX.Y.Z --depth 1 https://github.com/salesagility/SuiteCRM-Core.git ~/git/suitecrm-new-src
./scripts/check-upgrade.sh ~/git/suitecrm-new-src
./scripts/check-upgrade.sh ~/git/suitecrm-new-src --build   # also builds extensions (Node 22 + Corepack, slow)
```

It checks: every CSS class our theme targets still exists in stock
source; `_head.tpl` / `image_paths.yaml` diffs vs stock are only our
expected delta; stock version vs the version pinned in this repo; every
patch file still has a target upstream. Exit code 0 = PASS, 1 = WARN
(review before upgrading), 2 = FAIL. Green means the upgrade should be
mechanical.

Then build the layers and take smoke screenshots, comparing against the
previous version: SAML login, dashboard (dashlet headers blue, logo in
navbar), a list view (Accounts), a record view (a Contact), browser-tab
favicon, and the same in the `bcgov` layer (BC Gov logo/favicon) vs
`advocase` layer (Advocase logo/favicon). Purple anywhere = a selector
upstream renamed; fix in `bcgov-theme.css` / legacy `bcgov.css`, never
by editing core.
