# Architecture — three-layer build

The application is three stacked Docker images. Each layer builds `FROM`
the one below and only **adds** files; no layer overwrites SuiteCRM core.
That is what makes upgrades and theme-only reuse possible.

## Layers

### 1. CRM base — `suitecrm-base:8.10.4`
`docker/suitecrm-image/`, compose profile `base`.

- Stock SuiteCRM **8.10.4** (PHP 8.2/Apache), downloaded at image build.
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
  BC Sans fonts, logo, favicon. No Advocase config.
- The extension module **injects its own stylesheet** when the shell loads
  it. This is required: the SuiteCRM shell loads an extension by fetching
  only `remoteEntry.js` and never loads the extension's `index.html`, so a
  global `styles.scss` output is never requested by the browser.
- **Legacy sub-theme** (`docker/bcgovtheme-image/legacy-subtheme/`) —
  plain CSS + fonts + logo under `public/legacy/custom/themes/` for
  classic (legacy) views, preserved by the upgrader.
- Installable alone on stock SuiteCRM for a BC Gov-themed CRM with no
  Advocase behaviour.

### 3. Advocase — `suitecrm-advocase:8.10.4`
`docker/advocase-image/`, compose profile `advocase`.

- **`extensions/advocaseExt`** — Advocase only: config YAMLs (listview line
  actions, subpanel top buttons, navigation tab limits) and a minimal
  frontend module. No CSS, fonts or logo.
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
  and CI-friendly. Extensions are built with Yarn 4.10.3 (Corepack) in a
  stock SuiteCRM-Core checkout of the matching version
  (`yarn merge-angular-json`, `yarn build:extension <name>`), producing
  `public/remoteEntry.js` + assets. CI builds extensions before Docker;
  hashed built assets are not committed as source.
- Docker build context for layers 2–3 is the repo root; Dockerfiles copy
  the built extension to both `/suitecrm/extensions/<name>` and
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

## Upgrade contract

A SuiteCRM upgrade should be: bump base version → rebuild extensions
against the new stock checkout → re-review `patches/` → build
base → bcgov → advocase → run SuiteCRM upgrade + Quick Repair & Rebuild on
a production DB copy → visual/login check. No re-diffing overlay files.
If an upgrade requires editing core, that change belongs in `patches/`
with a note explaining why.
