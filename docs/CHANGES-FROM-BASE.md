# Changes from base SuiteCRM

Everything we changed relative to a stock SuiteCRM **8.10.4** install, and
why. Stock SuiteCRM is downloaded at image-build time and **no core files
are overwritten** — every change below is an added file, an extension, a
supported `custom/` override, or container/platform configuration. That is
what makes upgrades mechanical instead of a merge-conflict hunt (the old
build copied a 307-file overlay over core; it was deleted 20 Dec 2026 and
is preserved at git tag `pre-overlay-cleanup-2026-12-20`).

The build is three stacked Docker images, each `FROM` the one below:

| Layer | Image | Adds |
|---|---|---|
| 1. CRM base | `suitecrm-base:8.10.4` | Platform: PHP, Apache, SAML, Redis sessions |
| 2. BC Gov theme | `suitecrm-bcgov:8.10.4` | Colours, fonts, BC Gov logo/favicon |
| 3. Advocase | `suitecrm-advocase:8.10.4` | Advocase menus, fields, layouts, logo swap |

Run one layer at a time locally with compose profiles `base|bcgov|advocase`
in `docker/suitecrm-image/compose.local.yaml` (shared MariaDB/Redis, port
8181; down the running layer before switching).

**Upgrade risk key:** ✅ supported mechanism, rebuild only ·
⚠️ re-check on upgrade (visual or small re-diff) · ❌ not yet done.

---

## Summary table

| # | Change | Layer | Where | Risk |
|---|---|---|---|---|
| 1 | PHP pinned `8.4.29-apache-bookworm` | Base | `docker/suitecrm-image/Dockerfile` | ✅ |
| 2 | Apache on 8181, docroot `public/`, OpenShift perms | Base | `suitecrm/build-files/etc/apache2/` | ✅ |
| 3 | php.ini tuning + session env vars | Base | `suitecrm/build-files/usr/local/etc/php/php.ini` | ✅ |
| 4 | PHP extensions intl/gd/mysqli/pdo_mysql/soap/zip/redis/apcu | Base | Dockerfile | ✅ |
| 5 | Entrypoint: copy build-files, silent install, cache warmup | Base | `suitecrm/scripts/` | ⚠️ |
| 6 | Native SAML (env-configured, no custom code) | Base | `.env` / Helm values | ✅ |
| 7 | `redisSession` extension (sessions really in Redis) | Base | `docker/suitecrm-image/suitecrm/build-files/.../extensions/redisSession` | ⚠️ |
| 8 | MariaDB 11.8 + Redis as separate services | Base | compose / Helm | ✅ |
| 9 | `bcgovTheme` extension + self-injected CSS | BC Gov | `extensions/bcgovTheme/` | ⚠️ selectors |
| 10 | Header logo + favicon injection | BC Gov | `extensions/bcgovTheme/app/src/extension.module.ts` | ⚠️ DOM |
| 11 | `image_paths.yaml` (login logo) | BC Gov | `extensions/bcgovTheme/config/services/themes/` | ⚠️ re-diff |
| 12 | Legacy sub-theme CSS/fonts/logo | BC Gov | `docker/bcgovtheme-image/legacy-subtheme/` | ⚠️ selectors |
| 13 | `_head.tpl` stock copy + 1 line | BC Gov | `.../custom/themes/suite8/tpls/_head.tpl` | ⚠️ re-diff |
| 14 | `advocaseExt` config YAMLs (menus/buttons/tabs) | Advocase | `extensions/advocaseExt/config/` | ✅ |
| 15 | Advocase logo/favicon swap (JS) | Advocase | `extensions/advocaseExt/app/src/extension.module.ts` | ⚠️ DOM |
| 16 | Legacy `custom/`: 31 fields, layouts, language | Advocase | `docker/advocase-image/custom/` | ✅ |
| 17 | Contacts listview link fix | Advocase | `custom/modules/Contacts/metadata/listviewdefs.php` | ✅ |
| 18 | `patches/` — explicit core patches | Advocase | `docker/advocase-image/patches/` | ⚠️ by design |
| 19 | 68 old Angular components | Advocase | — | ❌ not ported |

---

## 1. CRM base — `suitecrm-base:8.10.4`

Platform changes every install needs, themed or not. Stock SuiteCRM ships
as a tarball expecting a web server, PHP, a database and a browser-based
installer; this layer turns it into a container that installs itself.

### PHP version pinned

- **What:** `FROM php:8.4.29-apache-bookworm` — an exact patch version, not
  a floating `php:8.4-apache` tag.
- **Where:** `docker/suitecrm-image/Dockerfile` line 1.
- **Why:** SuiteCRM 8.10 supports PHP 8.2–8.4. PHP 8.2 security support
  ends **31 Dec 2026**; 8.4 gets security fixes to Dec 2028. Pinning the
  patch version means a rebuild is reproducible, and bumping the pin is a
  deliberate, reviewable change on PHP security releases. A floating tag
  only updates when someone re-pulls — a cached base image silently ships
  vulnerable PHP (this nearly happened with the 17 Dec 2026 PHP security
  release: 15 CVEs, fixed in 8.2.37/8.4.29; our running container was
  verified on 8.2.37 before the 8.4 move).
- **Stock replaced:** nothing — stock has no container. `apt-get upgrade`
  in the Dockerfile patches Debian packages only, **not PHP itself**.
- **Upgrade:** ✅ bump pin, rebuild, check `php -v` in the container.
  Note `docker compose build --pull` fails on our local layer images
  (tries to pull `suitecrm-bcgov` from Docker Hub); pull the PHP base
  explicitly, then build layers in order.

### Apache configuration

- **What:** Apache listens on **8181** (unprivileged, OpenShift-friendly),
  `DocumentRoot /suitecrm/public` (SuiteCRM 8 serves from `public/`, the
  rest of the tree is not web-accessible), run as user `1001:0` with
  group-writable permissions (`chgrp 0`, `g=u`) so OpenShift's random UID
  can write cache/upload directories.
- **Where:** `docker/suitecrm-image/suitecrm/build-files/etc/apache2/`
  (`ports.conf`, `sites-enabled/000-default.conf`, `apache2.conf`,
  `envvars`), permission fixes in the Dockerfile.
- **Why:** BC Gov OpenShift assigns arbitrary UIDs; stock file ownership
  breaks. Port 8181 avoids needing root for port 80.
- **Upgrade:** ✅ ours entirely; re-check only if SuiteCRM changes its
  docroot or `.htaccess` requirements.

### php.ini

- **What:** a full php.ini shipped in the image. Notable settings:
  `memory_limit 256M`, upload/post **40M**, `display_errors Off`,
  OPcache on (256M, 20k files), session cookie `SameSite=Lax`, and
  session handler/path taken from environment:
  `session.save_handler = ${SESSION_SAVE_HANDLER}`,
  `session.save_path = ${SESSION_SAVE_PATH}`.
- **Where:** `docker/suitecrm-image/suitecrm/build-files/usr/local/etc/php/php.ini`.
- **Why:** SuiteCRM's documented requirements plus upload sizes staff
  actually use; env-driven sessions so the same image works locally
  (`redis`) and on OpenShift (`rediscluster`).
- **Known wart:** duplicate `extension=redis.so` / `zend_extension=opcache`
  lines (the extension installer already enables both via `conf.d`) caused
  "already loaded" warnings; removed Dec 2026. `expose_php` is still `On`
  in the shipped ini — harmless behind the platform, candidate to turn off.
- **Upgrade:** ✅ diff against new PHP's recommended ini occasionally.

### PHP extensions installed

- **What:** `intl gd mysqli pdo_mysql soap zip redis apcu` via
  `install-php-extensions`, plus `unzip` and `mariadb-client` apt packages.
- **Where:** Dockerfile.
- **Why:** SuiteCRM requirements (intl/gd/soap/zip), MySQL drivers, Redis
  session client, APCu cache.
- **Upgrade:** ✅ check SuiteCRM's requirements page per release.

### Entrypoint and silent install

- **What:** on every container start the entrypoint copies
  `/opt/suitecrm/build-files` over `/` (this is how Apache/PHP config and
  extensions land in place, and why layer Dockerfiles copy extensions to
  both `/suitecrm/extensions/<name>` and the build-files tree), runs a
  silent SuiteCRM install/upgrade check against the database, warms the
  Symfony cache (`cache:warmup` also copies `extensions/*/public` into
  `public/extensions`), then starts Apache. A separate cron entrypoint
  runs SuiteCRM's scheduler.
- **Where:** `docker/suitecrm-image/suitecrm/scripts/entrypoint.sh`,
  `scripts/suitecrm/install.sh`, `download.sh` (fetches the pinned
  SuiteCRM release at image-build time), `php/config-db-tpl.php`.
- **Why:** no manual installer, same image in every environment, config
  from environment variables only.
- **Known wart:** legacy logs a PHP warning about an undefined `unique_key`
  on some requests; cosmetic, install still completes. First start can
  fail DNS for `mariadb` if the network is not ready — recreate the
  container (`up -d --force-recreate`) and it installs cleanly.
  `cache:clear` racing Apache can fatal on a half-cleared cache; running
  `php bin/console cache:warmup` again fixes it.
- **Upgrade:** ⚠️ if SuiteCRM changes its installer/console commands,
  `install.sh` is the file to check. The check script does not cover this;
  the smoke test does.

### SAML single sign-on (native, no custom code)

- **What:** SuiteCRM's built-in SAML bundle (`nbgrp/onelogin-saml-bundle`,
  native since 8.7), configured purely by environment variables:
  `SAML_IDP_SSO_URL`, `SAML_IDP_SLO_URL`, `SAML_IDP_X509CERT`,
  `SAML_SP_CERT`, etc. Endpoints are stock: `/saml/acs`, `/saml/logout`,
  `/saml/metadata`. Username attribute `idir_username`, auto-create users
  disabled.
- **Where:** `.env` locally, Helm/OpenShift secrets in production. No code
  in the repo.
- **Why:** the old 8.6 build carried a patched SAML implementation. The
  native bundle replaces it entirely — env vars were renamed to the native
  scheme (`SAML_ISP_SSO_URL`→`SAML_IDP_SSO_URL`,
  `SAML_IDP_LOGOUT_URL`→`SAML_IDP_SLO_URL`,
  `SAML_IDP_X509`→`SAML_IDP_X509CERT`, `SAML_SP_X509`→`SAML_SP_CERT`) and
  the old assertion/logout/base URL variables were dropped.
- **Stock replaced:** local username/password login remains available but
  staff sign in through the IdP.
- **Upgrade:** ✅ supported bundle; re-check env names in release notes.
  Helm still needs `APP_SECRET`/`SITE_URL` confirmed before production.

### redisSession extension — sessions actually in Redis

- **What:** a small backend-only SuiteCRM extension that overrides
  Symfony's session handler with a Redis-backed one
  (`session.handler.legacy_bridge_redis` + matching storage factory in the
  extension's `framework.yaml`, phpredis session locking in php.ini).
- **Where:** base image build-files, `extensions/redisSession` inside the
  container.
- **Why:** setting `session.save_handler=redis` in php.ini alone does
  **not** work in SuiteCRM 8.10. Symfony's session uses
  `handler_id: session.handler.legacy_bridge` wrapping
  `NativeFileSessionHandler`, which treats `session.save_path` as a
  directory and forces file sessions. With a Redis TCP path the
  authenticated session was lost after SAML login, causing an infinite
  `/saml/login → /saml/acs → / → /saml/login` loop. The extension override
  is the fix; verified by a persistent `PHPREDIS_SESSION:*` key with TTL
  counting down and SAML login sticking.
- **Stock replaced:** file sessions on local disk — which break with more
  than one pod, since a user bouncing between pods loses their session.
- **Upgrade:** ⚠️ depends on Symfony session internals
  (`legacy_bridge` handler IDs). If upstream renames them, sessions fall
  back or login loops return — the smoke test (SAML login sticks) catches
  it. Same override is required on OpenShift with `rediscluster`.

### MariaDB and Redis services

- **What:** database and cache run as separate services, shared by all
  three layers. MariaDB pinned to the **11.8** line (11.8.10 for the
  OpenShift Galera cluster); Redis 7 locally, clustered Redis planned on
  OpenShift.
- **Where:** `docker/suitecrm-image/compose.local.yaml`; Helm values for
  OpenShift.
- **Why:** SuiteCRM 8.10 vendor-supports MariaDB 10.6/10.11/11.4/**11.8
  only** — MariaDB 13.x is **not** supported, do not combine that move
  with a SuiteCRM upgrade. Galera (3 pods, HA-tested Dec 2026) gives
  database HA; Redis holds sessions so app pods are stateless.
- **Upgrade:** ✅ check SuiteCRM's supported-versions matrix first; never
  downgrade a Galera cluster in place on the same PVCs (unsupported) —
  side-by-side or fresh install.

---

## 2. BC Gov theme — `suitecrm-bcgov:8.10.4`

Everything visual, nothing Advocase-specific. Installable alone on stock
SuiteCRM for a BC Gov-themed CRM. Replaces the old 247-file theme overlay
that copied files over core.

Colours (BC Gov design tokens): primary `#013366`, surface `#053662`,
link `#255A90`, accent gold `#FCBA19`. Stock SuiteCRM purple is
`#534d64` (widget/button headers), `#757083` (search), `#8d74cc`
(accents), coral/salmon pink links and active nav — all replaced.

### bcgovTheme extension and self-injected CSS

- **What:** a frontend extension whose only job is theme: plain CSS asset
  `assets/bcgov-theme.css`, BC Sans fonts, BC Gov logo and favicon. The
  extension module **injects its own stylesheet** into the page when the
  shell loads it (console marker `[bcgovTheme]`).
- **Where:** `extensions/bcgovTheme/` (source at repo root; built
  `public/` is gitignored and built from source inside the Docker build
  — a Node 22 builder stage in `docker/bcgovtheme-image/Dockerfile`
  compiles it against a stock SuiteCRM-Core checkout of the matching
  version; no Node/Yarn needed on the workstation).
- **Why the injection trick:** the SuiteCRM shell loads an extension by
  fetching only `remoteEntry.js`; it never loads the extension's
  `index.html`, so Angular global styles (`styles.scss` output) are never
  requested by the browser. A theme built the "normal" Angular way
  silently does nothing — navbar stayed stock purple. Shipping CSS as a
  plain asset with a stable filename and appending the `<link>` from the
  module is the fix.
- **What the CSS covers:** Angular shell — navbar/top panel, dropdown
  menus, search bar, list view (Filter/Insights buttons, bulk-action and
  pagination bars, table header), record view (Edit/Insights/Actions,
  tabs, links, favourite star, active nav item). Colour-only changes,
  `body`-prefixed `!important` where stock component styles would
  otherwise win.
- **Upgrade:** ⚠️ selector risk. If upstream renames a class
  (`.top-panel`, `.settings-button`, `.list-view-tableactions`, …) that
  spot silently falls back to stock purple. No breakage, visual only.
  `scripts/check-upgrade.sh` greps stock source for every class the theme
  targets (115 shell + 19 legacy) before an upgrade.

### Header logo and favicon injection

- **What:** the module inserts `assets/bcgov-logo.png` (official BC Mark,
  reverse white/gold version for the dark blue bar, 28px tall in a
  nowrap flex row so the home icon doesn't wrap) before the navbar home
  link, and re-points the browser-tab `link[rel=icon]` to the official
  gov.bc.ca favicon. MutationObserver + idempotence check, since Angular
  renders the navbar after the extension loads.
- **Where:** `extensions/bcgovTheme/app/src/extension.module.ts`,
  assets in `extensions/bcgovTheme/app/src/assets/`.
- **Why:** the logged-in stock navbar has **no logo element** (home icon
  only) and the shell `index.html` hardcodes the stock SuiteCRM favicon —
  an extension `favicon.ico` file alone is never loaded. Same shell trap
  as the CSS.
- **Upgrade:** ⚠️ if upstream changes navbar DOM, the logo may not inject.
  Visual only; screenshot check catches it. Favicon caching is sticky —
  verify in a private window.

### image_paths.yaml — login-page logo

- **What:** extension config repeating stock `themes.image_paths` with
  `extensions/bcgovTheme/assets` appended **last**, so `company_logo.png`
  (a copy of the BC Gov logo) wins by filename wherever SuiteCRM resolves
  theme images — notably the logged-out/login page, the one place stock
  actually renders a logo.
- **Where:** `extensions/bcgovTheme/config/services/themes/image_paths.yaml`.
- **Why:** supported config override; extension config imports after core.
- **Upgrade:** ⚠️ re-diff against stock — the file duplicates the stock
  list, so upstream additions would be masked. Expected delta is our one
  appended path; `check-upgrade.sh` diffs it.

### Legacy sub-theme (classic views + dashboard)

- **What:** plain CSS, BC Sans fonts and logo under the supported legacy
  custom theme path: `public/legacy/custom/themes/suite8/css/bcgov/bcgov.css`
  and friends. Styles dashlet headers, column headers, dashboard tabs,
  pagination bars, activity-stream row and POST button.
- **Where:** `docker/bcgovtheme-image/legacy-subtheme/`, copied into the
  image by the bcgov Dockerfile.
- **Why:** the home dashboard is a **legacy classic view inside an
  iframe**. CSS injected into the Angular shell (parent page) cannot reach
  inside the iframe at all — this is why the dashboard stayed purple after
  the shell was blue. Dashlets need legacy CSS, loaded by the legacy
  theme. `custom/` is preserved by the SuiteCRM upgrader.
- **Upgrade:** ⚠️ same selector risk as shell CSS (`.h3Row`, `.hd`, …);
  covered by the check script.

### _head.tpl — one added line

- **What:** a copy of the stock legacy head template with **one line**
  added, linking `custom/themes/suite8/css/bcgov/bcgov.css` after
  `{$SUGAR_CSS}`. Stock `header.tpl` includes
  `custom/themes/suite8/tpls/_head.tpl` if present, so this supported
  override is how the legacy CSS finally gets loaded — before this,
  nothing referenced `bcgov.css` and dashlets stayed purple.
- **Where:** `docker/bcgovtheme-image/legacy-subtheme/public/legacy/custom/themes/suite8/tpls/_head.tpl`.
- **Upgrade:** ⚠️ the one real maintenance item in the theme. If upstream
  changes `_head.tpl`, our copy masks their change until re-merged.
  Delta is one line; `check-upgrade.sh` diffs it and flags anything more.
  Smarty template cache may need clearing if the dashboard looks unchanged
  after a rebuild.

---

## 3. Advocase — `suitecrm-advocase:8.10.4`

Advocase/OASQ behaviour and branding on top of the BC Gov theme. Colours
stay BC Gov in both layers; only the marks and menus differ. Deleting this
layer reverts to a stock-menu BC Gov CRM — that is intentional.

### advocaseExt config YAMLs

- **What:** three supported config overrides, no frontend components:
  - `config/services/module/listview/line_actions.yaml` — which actions
    appear on list-view rows;
  - `config/services/module/subpanelview/top_buttons.yaml` — subpanel
    top buttons;
  - `config/services/themes/navigation_tab_limits.yaml` — how many module
    tabs show in the navbar before collapsing into "More" (Advocase shows
    Accounts/Contacts/Opportunities/Leads/More).
- **Where:** `extensions/advocaseExt/config/`.
- **Why:** these were config files copied over core in the old overlay;
  as extension config they are the supported mechanism. Keep this
  extension in the Advocase repo — deleting it reverts menus/buttons to
  stock.
- **Upgrade:** ✅ rebuild extensions, spot-check menus.

### Advocase logo/favicon swap

- **What:** the advocaseExt frontend module JS-swaps the header logo,
  login logo and favicon from BC Gov to Advocase
  (`assets/advocase-logo.png`, the Advocase sun mark) after bcgovTheme
  injects them. MutationObserver, order-independent.
- **Where:** `extensions/advocaseExt/app/src/extension.module.ts`.
- **Why JS, not config:** extension config is imported by glob in
  alphabetical order, so `advocaseExt` loads *before* `bcgovTheme` and a
  config override (e.g. its own `image_paths`) would lose. The JS swap
  wins regardless of load order. A brief BC Gov logo flash before the swap
  is possible; fixable later if objectionable.
- **Upgrade:** ⚠️ same navbar-DOM caveat as the theme injection. Visual
  only.

### Legacy custom/ — fields, layouts, language

- **What:** the supported legacy customization tree, carried over from
  8.6: **31 custom fields** via Extension vardefs (Cases 19, Contacts 11,
  Meetings 1), detail/edit/list/search layouts, subpanel definitions,
  dropdowns and language overrides for Cases, Contacts, Documents,
  Meetings, AOR_Reports and others. No custom tables, no SQL, no
  installdefs — fields are vardef-only, which is why they are
  upgrade-safe.
- **Where:** `docker/advocase-image/custom/public/legacy/custom/`, copied
  into the image by the advocase Dockerfile.
- **Why:** this is Advocase's actual data model. It was already in the
  right place in the old build; the migration kept it and deleted
  everything around it that overwrote core.
- **Upgrade:** ✅ upgrader preserves `custom/`; run Quick Repair &
  Rebuild and check custom fields render. Unknowns to confirm before a
  production upgrade: DB-only Studio customizations, roles, workflows,
  reports, and the actual production MariaDB version — none of those live
  in this repo.

### Contacts listview link fix

- **What:** `'link' => true` added to FIRST_NAME and LAST_NAME in the
  Advocase Contacts `listviewdefs.php`, and removed from the email column.
- **Where:** `docker/advocase-image/custom/public/legacy/custom/modules/Contacts/metadata/listviewdefs.php`.
- **Why:** stock Contacts list uses the composite `NAME` field as the
  record link. Advocase splits first/last name with no link flag — the
  only `link` flag was on the email column, off-screen — so contacts in
  the list were not clickable. SuiteCRM 8 renders a record link only when
  field metadata sets `link`. Accounts was unaffected (no custom
  listviewdefs, stock NAME link works).
- **Upgrade:** ✅ plain metadata; if upstream changes listview link
  handling, the smoke test (click a contact) catches it.

### patches/ — explicit core patches (pending)

- **What:** `docker/advocase-image/patches/` holds named patch files for
  changes with **no extension point**, applied at image build and
  re-reviewed every upgrade. Currently only `.gitkeep` — empty.
- **Why:** the old overlay contained 23 such changes (notably
  `SubPanelDefinitionHandler`, legacy scheduler/search, large legacy
  templates). They were inventoried during the migration but **not yet
  brought into this build**; keep/drop decisions are pending. Explicit
  named patches replace silent core overwrites: each one is visible,
  documented, and a vanished upstream target usually means upstream fixed
  the issue.
- **Upgrade:** ⚠️ by design — re-review/re-apply each patch; this is the
  honest cost of behaviour upstream doesn't support extending.

### 68 old Angular components — not ported

- **What:** the old overlay overwrote 68 Angular core component files.
  They were archived during the migration and **not ported** to 8.10.4.
- **Why:** each needs triage: styling-only → theme CSS; real behaviour →
  extension component override; obsolete → drop. Until triaged, those
  behaviours are **absent, not broken** — the app runs stock components.
  Reference copy is in git history at tag `pre-overlay-cleanup-2026-12-20`.
- **Upgrade:** ❌ outstanding work, independent of SuiteCRM version.

---

## What we deliberately did not change

- **No SuiteCRM core files** — PHP, Angular or legacy — are overwritten by
  any layer. If a future change seems to need one, it belongs in
  `patches/` with a note explaining why.
- **No database schema changes** beyond the 31 vardef custom fields.
- **No custom SAML code** — native bundle only.
- **Built extension assets are not committed.** `extensions/*/public/` is
  gitignored and excluded from the Docker build context
  (`.dockerignore`), so stale host-built output cannot leak into an
  image. Each layer's Dockerfile compiles its extension from source in a
  Node 22 builder stage (Corepack Yarn 4.10.3 pinned by stock
  `package.json`, immutable install, stock SuiteCRM-Core checkout of the
  matching version); only the built extension is copied into the final
  image, Node/Yarn never ship. Plain version: building the images is now
  just the three `docker compose ... build` commands — nothing to
  install or run on the workstation first. `scripts/build-extensions.sh`
  remains as an optional workstation check. Local builds never push to
  Artifactory, CI is the only publisher — see `docs/CI-TODO.md`.

## Prod parity additions (2026-12-20)

### Create menu matches prod Advocase
- **What staff see:** Advocase "+" button labelled "+ Create", opening
  Create Case, Schedule Communication, Create Contact, Create Report,
  Create Knowledge Base, Schedule Meeting, Schedule Call — same list/order
  as prod. BC Gov/base keep stock "+".
- **Why:** staff muscle memory; stock derived list silently dropped
  Knowledge Base and could not show Call/Meeting alongside Communication.
- **Layer:** Advocase only (advocaseExt config + label JS + Calls language).
- **Upgrade risk:** low/cosmetic. Config list is verbatim (no per-role
  filtering — verify roles can use all seven); label falls back to "+".
  Technical: `quick_actions.yaml` predefined actions; re-check
  `getQuickActions` semantics/label keys on upgrade. See QUICK-ACTIONS.md.

### Module dropdowns trimmed to prod
- **What staff see:** Cases/Communications/Contacts dropdowns show
  Create/View (Communications also Recently Viewed, stock everywhere);
  Reports Create/View/Import and Knowledge Base Create/View already stock.
  Import/vCard entries removed from Cases/Communications/Contacts menus.
- **Why:** match prod, reduce clutter/confusion.
- **Layer:** Advocase only (legacy custom Menu.php replacements).
- **Upgrade risk:** low; menus frozen at 8.10.4 minus Import/vCard,
  re-diff stock Menu.php on upgrade. Import capability itself untouched.
  Skippable if Import should stay for import-permission users.

### My Open Cases dashboard
- **What staff see:** dashboard opens with My Open Cases (Date Created,
  Subject, City for Case, Region for Case) plus My Activity Stream,
  instead of stock My Calls/Communications/Opportunities.
- **Why:** cases are the work; city/region are how staff triage.
- **Layer:** Advocase only (stock Cases dashlet reconfigured in legacy
  custom + default-dashboard seed script, insert-if-absent).
- **Upgrade risk:** low; user-customised dashboards untouched, admin/user
  can rearrange anytime. Assumed filter: assigned to viewer, open
  statuses — confirm against prod. See DASHLET-SEED.md.

### Colour polish (star, reminders, pagination)
- **What staff see:** gold favourite star outline, pale-blue reminder
  invitee chip, readable disabled Previous/Next buttons. No salmon/purple
  remnants in those spots.
- **Why:** consistent BC Gov look, readable contrast.
- **Layer:** BC Gov theme (shared by Advocase), colour-only CSS.
- **Upgrade risk:** cosmetic only; selector change = colour returns,
  check-upgrade.sh flags missing classes.

### Deliberately accepted stock
Dashboard ACTIONS label (prod: Add Dashlets/More Actions) left stock —
relabel/split would need fragile iframe/template work shared with BC Gov
layer; functionality already inside ACTIONS.

## Checking all of this before an upgrade

Clone the new stock version and run, before bumping any pins:

```bash
git clone --branch vX.Y.Z --depth 1 https://github.com/salesagility/SuiteCRM-Core.git ~/git/suitecrm-new-src
./scripts/check-upgrade.sh ~/git/suitecrm-new-src          # selectors, diffs, patch targets
./scripts/check-upgrade.sh ~/git/suitecrm-new-src --build  # + extensions compile against new stock
```

Exit 0 = PASS, 1 = WARN (review), 2 = FAIL. Then build base → bcgov →
advocase and smoke-test with screenshots: SAML login sticks, dashboard
dashlets blue with correct logo, Accounts list, a Contact record (name
clickable), favicon — in both bcgov (BC Gov marks) and advocase
(Advocase marks) layers. Purple anywhere = a selector upstream renamed;
fix it in theme CSS, never by editing core. Full upgrade-survival table
and procedure: [ARCHITECTURE.md](ARCHITECTURE.md#will-this-survive-suitecrm-upgrades).

### Upgrade check now covers prod parity (2026-12-20)
What staff see: nothing changes on screen. Before any SuiteCRM upgrade,
`scripts/check-upgrade.sh` now also verifies the Advocase prod-parity
features still have their hooks in the new stock version: the "+ Create"
menu's 7 items and labels, trimmed module dropdowns, My Open Cases
dashlet columns (City/Region), dashboard/nav seed scripts, Knowledge
Base visibility in the top nav, the hidden redundant "More" menu, and
the gold star / reminder chip colours. It also fails if the BC Gov
theme ever starts overriding the Create menu (BC Gov must stay stock).
Why: these features are config/custom files, so an upgrade cannot break
them loudly — they would silently revert to stock. The check turns that
into a plain PASS/WARN/FAIL list plus a smoke checklist (Create 7,
dropdowns, My Open Cases, BC Gov stock) to run after rebuilding.
Layer: tooling only, all layers. Upgrade risk: none; run it against the
new stock checkout before bumping the version pin.

### No icons in Advocase dropdowns, text-only Create (2026-12-20)
What staff see: Advocase module dropdowns (Cases, Communications,
Contacts, Reports, Knowledge Base) are plain text lists like current
production — no "+" icon beside Create items and no eye icon beside
View items. The top-right Create button is just the word "Create",
with no "+" symbol sitting offset below it. Top navigation arrows,
home, search, notifications and user icons are unchanged.
Why: matches production Advocase, which staff already know; stock
SuiteCRM 8.10.4 puts an icon beside every dropdown item and a "+"
on the Create button.
Layer: Advocase only. The BC Gov layer keeps stock icons and the
stock "+" button, because this is a small style added by the
Advocase extension, not the shared BC Gov theme.
Upgrade risk: cosmetic only. If a future SuiteCRM changes the menu
markup, the icons simply come back; nothing breaks. The upgrade
check script verifies the menu hooks still exist in the new stock
version and that the BC Gov theme has not started hiding icons.

### Navbar shape matches prod: Home text tab, fixed order, Create button (2026-12-20)
What staff see: the Advocase top bar reads Home, Cases,
Communications, Contacts, Reports, Knowledge Base — in that order on
every page, with "Home" as a word instead of a house icon, no "More"
menu at desktop width, and a white bordered "Create" dropdown button
with a small arrow, like current production. Previously the house
icon stood alone, whichever module you were on jumped to the front
(e.g. Contacts first on the Contacts page), "More" reappeared on
module pages, and Create was plain white text on blue.
Why: staff muscle memory from production; stock SuiteCRM 8.10.4
always puts the current module first and hides Home plus the current
module under "More".
Layer: Advocase only. The BC Gov layer keeps the stock house icon,
stock module order, "More", and stock "+" button.
Upgrade risk: cosmetic only. This is a small Advocase-extension
script/style that relabels and reorders the rendered menu; if a
future SuiteCRM changes the navbar markup, the stock navbar simply
returns and nothing breaks. The upgrade check script verifies the
navbar hooks (home link/icon, top-nav links, More list, Create
toggle) still exist in the new stock version, and the smoke list
checks order/Home/Create on a module page, not just the dashboard.

### Notification bell, no recently-viewed clock (2026-12-20)
What staff see: the Advocase top bar has the notification bell like
current production, and no clock icon. The clock in stock SuiteCRM
opens a "Recently Viewed" list; production Advocase does not have
it, so it is removed. The "Recently Viewed" section inside the
Communications dropdown stays, as in production. The bell shows
unread notification count and opens the notifications list; it
appears a couple of seconds after login, which is stock behaviour.
Why: production parity; stock 8.10.4 shows both clock and bell.
There is no SuiteCRM setting to turn the clock off (the related
setting only controls how many recent items it lists), so the
Advocase extension hides it. The bell itself is a stock feature —
no custom code creates it. If the bell does not appear for a user,
their role most likely has Alerts access disabled; stock SuiteCRM
hides the bell in that case. Fix is role/ACL configuration
(enable Alerts access), not code.
Layer: Advocase only. The BC Gov layer keeps the stock clock and
bell.
Upgrade risk: cosmetic only. If a future SuiteCRM changes navbar
markup, the clock simply returns; notifications keep working
either way. The upgrade check script verifies the clock/bell hooks
still exist in the new stock version and that the BC Gov theme has
not started hiding the clock.

### No navbar logo, white dropdown menus, More fixed on Knowledge Base (2026-12-20)
What staff see: the Advocase top bar starts straight with "Home" --
no Advocase sun logo taking up room, like current production. The
Advocase logo still shows on the login page and as the browser tab
icon. Every dropdown menu in the top bar (Cases, Communications,
Contacts, Reports, Knowledge Base, and the Create list) is white
with dark blue text and a pale highlight when you hover, like
production, instead of the blue menus stock SuiteCRM 8.10.4 (with
our BC Gov theme) produced. The "More" menu no longer reappears on
the Knowledge Base page (or other module pages) at desktop width;
it still appears if the window is narrowed enough that real modules
overflow into it.
Why: production parity and room for the six tabs. Stock SuiteCRM
always puts Home plus the current module under "More", and for
Knowledge Base its internal name differs between the tab and the
More copy, which fooled the earlier hide-More check.
Layer: Advocase only. The BC Gov layer keeps its BC Gov logo in the
navbar, stock blue dropdown menus, and stock "More".
Upgrade risk: cosmetic only. This is Advocase-extension style/script;
if a future SuiteCRM changes navbar markup, the logo/blue menus/More
simply return and nothing breaks. The upgrade check script verifies
the dropdown/More hooks still exist in the new stock version, that
the white-menu style is present in Advocase and absent from the
shared BC Gov theme, and the smoke list checks white menus, no
navbar logo, and no More on the Knowledge Base page.

### White dropdowns v3, no navbar logo (Advocase only, 2026-12-20)
What staff see: module/Create/More dropdown menus are white with dark blue text and light-grey hover, like prod; no sun logo in the top bar, Home starts at the left. Why: prod parity and more room for tabs. Layer: advocaseExt injected style only; BC Gov keeps blue dropdowns and its logo; login logo/favicon unchanged. Upgrade risk: cosmetic only -- if stock menu markup changes, blue dropdowns/logo return, nothing breaks; check-upgrade.sh verifies submenu/sub-nav-link/dropdown-menu/more-menu selectors.

### White dropdowns v4 build fix (Advocase only, 2026-12-20)
What staff see: nothing new -- this repairs the build so the v3 white dropdowns and no-navbar-logo change can compile. Why: the v2/v3 patch left a code comment swallowing a comma in the style list, so TypeScript failed with TS1005 at the next line. Layer: advocaseExt only. Upgrade risk: none beyond v3 (cosmetic only).

### Active menu tab lighter blue (2026-12-20)
- **What staff see:** the top menu tab that is open, hovered, or current is lighter BC Gov blue (#1E5189), not stock purple-grey. Applies to both BC Gov and Advocase layers.
- **Why:** match BC Gov blue theme / prod look.
- **Layer:** bcgovTheme CSS only (`bcgov-theme.css`). No core files, no TypeScript.
- **Upgrade risk:** cosmetic only; if stock navbar classes change, tab colour may revert, nothing breaks. Re-check with check-upgrade smoke list.

### All top-bar dropdowns white, open tab lighter blue (2026-12-20)
- **What staff see:** every top-bar dropdown — module menus, More, Create, notification bell, and user/profile menu — is white with dark text and light-grey hover, like prod. The open/hovered/current menu tab and open bell/profile buttons are lighter BC Gov blue, not stock purple-grey/pink. User name and notification icons are dark/BC Gov blue, not purple.
- **Why:** match prod/BC Gov look; earlier fix only covered module/Create menus and missed user/bell menus and the stock open-tab state.
- **Layer:** bcgovTheme CSS only (`bcgov-theme.css`), so BC Gov and Advocase both get it. No core files, no TypeScript.
- **Upgrade risk:** cosmetic only; if stock navbar classes change, colours may revert, nothing breaks. Re-check module/Create/bell/profile dropdowns in smoke list.

### No yellow lines on clicked menu items (2026-12-20)
- **What staff see:** clicking or hovering a top-bar dropdown item no longer shows yellow/gold lines above/below it. Hover is light grey, click/active slightly darker grey. Keyboard (Tab) focus still shows a subtle blue ring inside the item, so keyboard users can see where they are.
- **Why:** yellow lines looked like a glitch and did not match prod.
- **Layer:** bcgovTheme CSS only (`bcgov-theme.css`), BC Gov and Advocase both. No core files, no TypeScript.
- **Upgrade risk:** cosmetic only; if stock navbar classes change, focus colours may revert, nothing breaks.

### Dropdown position back to stock, no yellow click lines (2026-12-20)
- **What staff see:** top-bar dropdown menus open aligned to the left edge of their tab, like stock SuiteCRM. Clicking/hovering a menu item shows light grey only — no yellow lines above/below the item. Keyboard Tab focus still shows a subtle blue ring.
- **Why:** yellow lines looked like a glitch; menu offset did not match default behaviour.
- **Layer:** bcgovTheme CSS only (`bcgov-theme.css`), BC Gov and Advocase both. Gold remains only where intended: active top-tab top edge and favourite star. No core files, no TypeScript. `scripts/check-upgrade.sh` updated: BC Gov white dropdown styling is intended, check only fails if BC Gov layer hides the clock.
- **Upgrade risk:** cosmetic only; if stock navbar classes change, colours/position may revert, nothing breaks.

### No yellow lines between dropdown items, menu opens at tab's left edge (2026-12-20)
- **What staff see:** top-bar dropdown items (e.g. Create Report / View Reports / Import) no longer have yellow lines between them; hover is light grey. The menu opens aligned to the left edge of its tab, like stock SuiteCRM. The gold line remains only on top of the active top tab, where it belongs.
- **Why:** the gold active-tab styling was accidentally also applying to dropdown items inside the active tab, and a stock hover rule was right-aligning the menu.
- **Layer:** bcgovTheme CSS only (`bcgov-theme.css`), BC Gov and Advocase both. No core files, no TypeScript.
- **Upgrade risk:** cosmetic only; if stock navbar classes change, colours/position may revert, nothing breaks.

### List pages look like production Advocase (2026-12-20)
- **What staff see:** list pages (Cases, Contacts, etc.) sit in a white card on a grey page, like production. The title is black and normal case ("Cases", not blue "CASES"). Filter is a white button with a border. The table header row is light grey with dark text, rows are white, and there are no solid blue bars above/below the table. Assigned and Status show as small pill labels (pale orange / pale green), like production.
- **Why:** match the production Advocase look staff already know, instead of the blue BC Gov list styling.
- **Layer:** Advocase only (`advocaseExt` injected CSS). The BC Gov-only version keeps its blue list styling unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock list markup changes, the blue styling returns and nothing breaks. One caveat: the pill labels target the last columns before Actions (Assigned/Status on Cases) because stock cells carry no field name; a module with different column order would pill a different column.

### Filter panel looks like production Advocase (2026-12-20)
- **What staff see:** clicking Filter opens a white panel on the right side of the page, like production, instead of a full-width panel across the top. The panel header is light with dark text (not a dark blue bar). Clear is a white button with a border, Search is dark blue, and the saved-filter area is light grey (no pink bar, no salmon buttons). List titles read normal case ("Cases", not "CASES"). On narrow screens the panel stays across the top, cleaned up the same way.
- **Why:** match the production Advocase filter staff already know.
- **Layer:** Advocase only (`advocaseExt` injected CSS). The BC Gov-only version keeps its stock filter panel. No core files changed.
- **Upgrade risk:** cosmetic only. If stock filter markup changes, the stock panel returns and filtering still works.

### White bar on active top tab, like production (2026-12-20)
- **What staff see:** the current/open top tab (e.g. Communications, Reports) has a thick white bar across its top and a lighter blue background, matching production. The thin gold line is gone. Dropdown items are unchanged (white, light-grey hover, no lines).
- **Why:** production BC Gov theme uses a white top bar to show the active section; gold was our earlier guess.
- **Layer:** bcgovTheme CSS only, BC Gov and Advocase both. No core files.
- **Upgrade risk:** cosmetic only; if stock navbar classes change, tab colour may revert, nothing breaks.

### Dashboard, filter dropdown and Export like production (2026-12-20)
- **What staff see:** the home page title reads "Dashboard" in plain text (not a blue "SUITECRM DASHBOARD" button), with "More Actions" instead of "ACTIONS". Each dashlet (for example My Open Cases, My Activity Stream) is a white card with a dark blue header bar holding the gear/close icons, and its title inside the white card, like production. Clicking Filter on a list opens a white dropdown panel on the right with fields stacked one per row, like production, instead of a full-width panel across the top. Selecting rows in a list shows "N is selected" with an Export button beside Bulk Action, like production; Export runs the stock export, so permissions and file format are unchanged.
- **Why:** match the production Advocase dashboard, filter and bulk-export staff already know.
- **Layer:** Advocase only (`advocaseExt` CSS/JS; dashboard styling is injected into the legacy dashboard frame). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock dashboard/filter/list markup changes, the stock look returns and everything still works. Add Dashlets remains in the More Actions menu if the separate production button does not appear.

### Filter fields stacked, Export instead of Bulk Action (2026-12-20)
- **What staff see:** the Filter panel on the right now shows one field per row at full width (Subject, City for Case, Region for Case, Assigned to, Status), with My Items / Open Items / My Favorites as clean checkbox rows that no longer overlap, and Clear and Search side by side at the bottom. In lists, the Bulk Action dropdown no longer shows; selecting rows shows "N is selected" with an Export button, like production. Export still runs the stock export, so permissions and file format are unchanged.
- **Why:** the first version left filter fields squeezed three-across with overlapping labels, and Bulk Action still showed with no Export.
- **Layer:** Advocase only (`advocaseExt` CSS/JS). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock filter/list markup changes, the stock look returns and everything still works.

### Dashboard buttons like production (2026-12-20)
- **What staff see:** "Dashboard" is plain text on the left (not a blue button), "More Actions" is a white bordered button and "Add Dashlets" a dark blue button, both on the right, like production. Dashlet titles sit inside the white cards, and table headers/pagination bars inside dashlets are light instead of blue.
- **Why:** match the production Advocase dashboard layout and colours.
- **Layer:** Advocase only (`advocaseExt`, injected into the legacy dashboard frame). BC Gov-only version unchanged. No core files changed.
- **Upgrade risk:** cosmetic only; stock markup change returns the stock dashboard look, everything still works.

### Dashboard dashlet headers and menus readable (2026-12-20)
- **What staff see:** each dashboard box has a dark blue top bar with the gear and close icons visible in white, table headings inside the boxes are light grey with dark readable text, and the "More Actions" menu is white with dark text and light grey hover (not dark blue). Box titles stay inside the white cards.
- **Why:** the previous pass left the top bar white and empty, table headings invisible, and the menu dark blue.
- **Layer:** Advocase only (`advocaseExt`, styles injected into the legacy dashboard frame). BC Gov-only version unchanged. No core files changed.
- **Upgrade risk:** cosmetic only; stock markup change returns the stock dashboard look, everything still works.

### Bulk bars removed, Export only when selected (2026-12-20)
- **What staff see:** the bulk-action bars above and below list tables (select-all box and icon) are gone completely. Selecting one or more rows shows "N is selected" with an Export button above the table, like production; deselecting hides it. Export still runs the stock export, so permissions and file format are unchanged. Filter fields are forced one per row at full width.
- **Why:** production shows Export only when items are selected, and the earlier filter fix did not take effect.
- **Layer:** Advocase only (`advocaseExt` CSS/JS). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock list/filter markup changes, the stock look returns and everything still works.

### Dashboard final production look (2026-12-20)
- **What staff see:** "Dashboard" is a plain 24px title on the left. On the right, "More Actions" and "Add Dashlets" are both white bordered buttons, the same height and aligned, and the More Actions menu is white with dark text and light grey hover. Each dashboard box (dashlet/portlet) is a white card with a full-width dark blue top bar, gear and close icons in white at the right, and its title (for example My Open Cases, My Activity Stream) inside the white card. Table headings inside the boxes are a light grey row with dark text, and the page-number (pagination) bar is light, not blue.
- **Why:** match production, and undo the earlier dashboard passes that left white empty bars, dark heading pills and a dark blue menu.
- **Layer:** Advocase only (`advocaseExt`; the two earlier dashboard fix methods were removed and replaced with one). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock dashboard markup changes, the stock look returns and everything still works.

### Dashboard production look, second pass (2026-12-20)
- **What staff see:** exactly like production. "Dashboard" is a plain dark title on the left with no blue box. On the right, "More Actions" is a white bordered button and "Add Dashlets" is a dark blue button, aligned with each other. The More Actions menu is white with dark text and shows only "Add Tab" and "Edit Tabs" (adding dashlets is the dark blue button). Each dashboard box has a full dark blue top bar with white gear/close icons, its title inside the white card, light grey table headings with dark readable text, and page-number buttons with visible arrows.
- **Why:** the first pass could be overridden by the BC Gov theme styles inside the dashboard frame, which left blue boxes and invisible text/icons. This pass sets the colours directly on each element and re-applies them whenever the dashboard changes, so they stick.
- **Layer:** Advocase only (`advocaseExt`). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock dashboard markup changes, the stock look returns and everything still works.

### Add Dashlets button and row selection fixed (2026-12-20)
- **What staff see:** the dark blue "Add Dashlets" button on the dashboard now opens the stock Add Dashlets popup, and "Add Dashlets" no longer also appears inside the More Actions menu (only "Add Tab" and "Edit Tabs", like production). In lists such as Cases, row checkboxes select normally again; selecting rows shows "N is selected" with an Export button (bottom-left), and Export still runs the stock export with the same permissions and file format. The bulk-action bars stay hidden and the Filter panel stays on the right with one field per row.
- **Why:** three earlier versions of the Export button were all running at once, each watching the whole page and inserting its button inside the list table, which redrew the table and dropped the selection. They are replaced by one clean version that keeps its button outside the table. The Add Dashlets button now calls the stock popup directly instead of clicking a hidden menu item.
- **Layer:** Advocase only (`advocaseExt`). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock dashboard/list markup changes, the stock look returns and everything still works.

### Export bar, tick, and Add Dashlets popup fixed (2026-12-20)
- **What staff see:** selecting rows in a list such as Cases now shows "N is selected" with the Export button above the table on the left, like production, instead of at the bottom of the screen. A selected row shows a normal white tick on blue instead of a red X. On the dashboard, the dark blue "Add Dashlets" button opens the Add Dashlets popup and the list of dashlets loads; "Add Dashlets" no longer also appears inside the More Actions menu (only "Add Tab" and "Edit Tabs", like production).
- **Why:** the red X is stock SuiteCRM's checkbox image, replaced here with a tick. The popup previously only showed "Loading" because the button loaded the dashlet list into a popup that was never opened; it now opens the stock popup the stock way, which loads the list. The menu item also could not be hidden before because stock renders it as a button input rather than a link; it is now taken out of the menu entirely.
- **Layer:** Advocase only (`advocaseExt`). The BC Gov-only version is unchanged. No core files changed.
- **Upgrade risk:** cosmetic only. If stock dashboard/list markup changes, the stock look returns and everything still works.

## Create Report opens the classic report builder (21 Dec 2026)

- What staff see: Create > Create Report opens the report builder
  screen. Before this fix, clicking it did nothing.
- Why: Reports is an old-style (classic) screen in SuiteCRM 8.10.4,
  unlike Cases or Contacts. The Create menu was pointing at the
  new-style edit address, which does not exist for Reports. It now
  points at the classic report builder address, and saving or
  cancelling returns to the reports list.
- Where: Advocase layer only
  (`extensions/advocaseExt/config/services/ui/quick_actions.yaml`).
  BC Gov and base layers keep stock behaviour.
- Upgrade risk: low. If a future SuiteCRM gives Reports a new-style
  create screen, change this one address back and re-test.

## Reports links open the classic screens (21 Dec 2026)

- What staff see: Create > Create Report and the Reports menu
  (Create / View / Import) now open. Before, clicking them did
  nothing; every other module worked.
- Why: Reports is an old-style (classic) screen with no new-style
  page, so its menu links pointed nowhere. Advocase now sends
  Reports clicks to the classic screens inside the normal shell.
- Where: Advocase layer only (advocaseExt click handler +
  quick_actions address). BC Gov/base unchanged.
- Upgrade risk: low; cosmetic routing fallback. If a future
  SuiteCRM gives Reports new-style pages, remove the handler.

## Reports route correction (21 Dec 2026)

- What staff see: Create Report / Reports Create / Import open the
  classic screens inside the normal shell. The previous fix could
  land on a 404 page with "legacy" twice in the address.
- Why: the shell address for a classic screen is /reports/EditView;
  SuiteCRM adds the single "legacy" part itself for the inner frame.
- Where: Advocase layer only. BC Gov/base unchanged.
- Upgrade risk: low; routing fallback only.

## Reports links use the in-app address (21 Dec 2026)

- What staff see: Create > Create Report and the Reports menu
  (Create / View / Import) open the classic Reports screens inside
  the normal shell, with the top bar still visible. No more blank
  page or 404 with "legacy" twice in the address.
- Why: SuiteCRM addresses for classic screens live after the "#"
  in the address bar. The previous fix used a plain web address,
  which SuiteCRM's server kept rewriting by adding "legacy/".
  Advocase now navigates the in-app way, and SuiteCRM loads the
  old-style Reports screen in its frame as designed.
- Where: Advocase layer only (advocaseExt click handler +
  quick_actions address). BC Gov/base unchanged.
- Upgrade risk: low; routing fallback only. If a future SuiteCRM
  gives Reports new-style pages, remove the handler.

## Create Report page opens (21 Dec 2026)

- What staff see: Create > Create Report opens the report builder.
  Before, the address was right but the page was blank, with no
  error; View and Import already worked.
- Why: an old Advocase layout file for Reports pointed at a header
  template that no longer exists in SuiteCRM 8.10.4, so the classic
  screen failed silently. Advocase now uses the standard header,
  like stock SuiteCRM; the report fields and footer are unchanged.
- Where: Advocase layer only (custom AOR_Reports editviewdefs).
  BC Gov/base unchanged. The v4 in-app address fix stays.
- Upgrade risk: low; removing a stale template reference. On future
  upgrades, check custom layout files for templates stock removed.

## BC Gov runtime-audit gaps (21 Dec 2026)
- What staff see: leftover stock purple text, icons, outline buttons, modal Save
  button and salmon text-selection are now BC Gov blue.
- Why: local runtime audit (SuiteCRM 8.10.4 + bcgovTheme/advocaseExt built and
  enabled) found stock purple utility classes with no BC Gov override.
- Layer: bcgovTheme CSS (+ legacy bcgov.css if present). Upgrade risk: low,
  visual only; re-check stock utility class names on upgrade.

## Old Advocase screen behaviour restored (21 Dec 2026)

- What staff see: no Insights button on records/lists (old Advocase
  never had it); the filter panel has no saved-filter name/save
  section, like prod; classic screens keep inline editing and the
  action menu, like prod.
- Why: comparing the old bcgov Advocase (8.6.2) with the new build
  found these three behaviours had not been carried over.
- Where: Advocase layer only. BC Gov/base keep stock behaviour.
- Upgrade risk: low; text-matched hiding in the extension plus
  standard legacy config flags. If stock renames Insights, the
  button simply reappears.

## Record breadcrumb and list pagination like old Advocase (21 Dec 2026)

- What staff see: opening a record shows "Cases / <record name>"
  (module / name) in small grey text above the big record name,
  instead of the stock back-arrow button, like old Advocase/prod.
  List pagination always shows first/previous/next/last; arrows
  that cannot be used (already on first/last page, or no records)
  are greyed out, and the count reads "1 - 20 of 50" without
  parentheses, like old Advocase.
- Why: comparing old bcgov Advocase (8.6.2) with the new build
  found these two behaviours had not been carried over.
- Where: Advocase layer only. BC Gov/base keep stock back button
  and stock pagination. No stock/core files changed.
- Upgrade risk: low. The breadcrumb/pagination styling matches
  stock screen class names; if a future SuiteCRM renames them,
  the stock back button and pagination simply reappear unchanged
  (nothing breaks, staff just see stock look until re-checked).

## Cases filter matches production (21 Dec 2026)

- What staff see: Cases > Filter shows five fields only, in
  production order: Subject, City for Case, Region for Case,
  Assigned to, Status. City/Region/Assigned to/Status are
  dropdowns where staff can tick several values, with a search
  box at the top of the dropdown and an Empty choice, like
  production. Subject is a text search box. Clear (white) and
  Search (dark blue) sit at the bottom. There is no saved-filter
  name/save section, no My Filters menu, and no My Items /
  Open Items / My Favorites switches. The panel is compact, so
  it needs little or no scrolling.
- Why: the new filter was taller than production and carried
  sections production staff never had.
- Where: Advocase layer only (Cases search definitions plus
  Advocase extension styling). BC Gov/base and other modules
  keep the stock filter. No stock/core files changed.
- Upgrade risk: low. The five fields are standard SuiteCRM
  search definitions; the compact styling matches stock screen
  class names and simply stops applying if a future SuiteCRM
  renames them (stock panel returns, filtering still works).

## Screenshot-tour BC Gov gaps (21 Dec 2026)

Staff see BC Gov blue instead of salmon/purple on login button, top nav, search box, record links, list bulk bar, filter Clear/Search/Save, dashboard and create/report buttons. Why: Playwright screenshot tour of local SuiteCRM 8.10.4 found these leftovers. Layer: BC Gov theme + legacy theme CSS. Upgrade risk: cosmetic only; renamed styles may revert to stock colours, nothing breaks.

## All-screens BC Gov audit (2026-12-20)

Staff see BC Gov blue/white/grey on login, dashboard, lists, filters, record and edit/create screens, subpanels, reports, knowledge base, admin, popups, dropdowns, date pickers and buttons. No purple, salmon or yellow leftovers. Layer: BC Gov theme (both BC Gov and Advocase). Upgrade risk: cosmetic only; if SuiteCRM renames a screen style, that screen may show stock colours until the selector is updated, nothing breaks.

## Remaining gaps fix (2026-12-21)
- Dashboard: My Open Cases now uses the stock 8.10.4 dashlet class
  (MyCasesDashlet); existing blank dashlets are migrated by the seed.
- Cases filter: compact panel code now actually runs (was wired to a
  hook the shell never calls) — saved-filter section hidden, fields
  stacked, Clear/Search at bottom, like prod.
- No Insights button and record breadcrumb also now run.
- Upgrade risk: cosmetic JS/CSS + seed/config only, no core overwrite;
  if stock markup changes, stock UI returns.

## Compact filter on all modules (2026-12-21)
What staff see: Contacts, Knowledge Base, Communications, Calls and Reports filters now match Cases/OLD -- fields stacked one per row, Clear (white) / Search (dark blue) only. No saved-filter Name/Quick Filter/Order by column/Direction/Save section, no My/Open/Favorites toggles. Why: OLD (prod) filters have none of those; stock 8.10.4 shows them. Layer: advocaseExt CSS only, route-scoped, graceful fallback to stock if selectors change. Upgrade risk: low (cosmetic, no core overwrite).

## Dashboard dashlet headers and arrows (2026-12-21)
What staff see: My Open Cases column headings show again (Date
Created / Subject / City for Case / Region for Case) and the dashlet
page arrows show as << < > >> instead of black squares. Why: the
dashlet metadata key must stay CasesDashlet (stock code looks up
module name + Dashlet, not the MyCasesDashlet class name), and the
dashboard styling was painting the arrow icon background black.
Layer: Advocase legacy metadata + advocaseExt styling only, no core
overwrite. Upgrade risk: low; if stock markup changes, stock UI
returns.

## Communication/Call record screens are the modern screen (2026-12-21)

**What staff see:** opening a Communication (Meetings) or a Call now
shows the same modern record screen as Cases/Contacts — breadcrumb,
dark-blue **Edit** button, **Actions** dropdown, field panel, and a
Relationships bar (Contacts/Users/Leads) — instead of the old-style
classic page with a pale ACTIONS dropdown, no Edit button, all-caps
labels with pencil icons, and collapsed grey subpanel bars under
ALL/SALES/MARKETING/SUPPORT tabs. Field labels on record screens read
title case ("Date of Communication", "Communication Notes") like old
Advocase, not stock 8.10 ALL CAPS; OASQ/ASQ/CLBC/GSA stay uppercase.
The Calls breadcrumb reads "Calls / name" (it wrongly said
Communications). Reports deliberately stay on the classic screen:
the modern one drops the report results/chart area.

**Why:** stock 8.10.4 sets `record: false` for meetings/calls in
`legacy.module_routing`, so they fell back to the classic iframe
detail view; old Advocase showed the modern-style screen. The
Communication Notes label also showed raw `LBL_COMMUNICATION_NOTES`
because that string only existed in the old build's overwritten core
language file, never in the extension language file.

**Where:** `extensions/advocaseExt/config/services/module/module_routing.yaml`
(full copy of stock 8.10.4 file — Symfony replaces the whole
parameter — with only `meetings`/`calls` `record: true`);
Meetings `detailviewdefs.php` Notes label now `LBL_DESCRIPTION`
(already "Communication Notes") and `LBL_COMMUNICATION_NOTES = 'Notes'`
added to the Meetings extension language file;
`installAdvocaseRecordLabels()` in advocaseExt for title-case labels.

**Upgrade risk:** ⚠️ re-copy stock `module_routing.yaml` on upgrade
and re-apply the two `record: true` lines; label rewrite stops
matching harmlessly if stock selectors change.

### CloudPirates MariaDB Galera (replaces Bitnami)

- **What staff/ops see:** nothing in the app. Same 3-pod Galera database,
  MariaDB 11.8, service name now `suitecrm-mariadb`.
- **Why:** Bitnami chart/images are no longer a safe dependency. The
  CloudPirates `mariadb` chart (0.18.1) in Galera mode was HA-tested on
  BC Gov OpenShift (pod deletions, persistent/reconnecting clients).
- **Secrets:** none in git. Auth secret `suitecrm-database-credentials`,
  SST secret `mariadb-galera`, both created from Vault.
- **Upgrade risk:** chart values shape differs from Bitnami; re-check
  `docs/MARIADB-GALERA.md` on chart bumps. Fresh/side-by-side install +
  restore, never an in-place swap on production PVCs.

## Menu grey highlight works for the active module (2026-12-21)

**What staff see:** click a main menu item (e.g. Cases, so you are on
the Cases list), then hover that same menu — the dropdown items
(Create Case, View Cases, Recently Viewed) now turn grey on hover,
the same as they already did when hovering from Home. Before this
fix there was no highlight at all for the module you were in.

**Why:** the BC Gov theme rule that clears the active tab's gold
styling inside dropdowns used a longer selector than the grey hover
rule, so for the active module "transparent" beat "grey".

**Where:** one hover/focus rule in
`extensions/bcgovTheme/app/src/assets/bcgov-theme.css`, right after
the existing dropdown hover rule, using the same active-module
selector chain. CSS only, no core overwrite.

**Upgrade risk:** low — if stock menu selectors change, the rule
stops matching and menus fall back to stock styling.

- Dashboard Activity Stream: POST box and Reply/Delete links hidden to match OLD (Advocase dashboard parity). Layer: legacy sub-theme CSS. Upgrade risk: low, CSS only, falls back to stock.

## Communications batch: list pills, labels, Assign to, Phone call (2026-12-21)

**What staff see:** on the Communications list the empty Contact
column is blank again (no small orange pill outline on every row)
and Assigned User is the yellow pill like old Advocase; Cases keeps
Assigned yellow / State green. Create/Edit a Communication now says
**Related to** and **Start Date** (was ACCOUNT / Date Of
Communication & Time), the record says **Accounts**, and
**Assign to** replaces stock "Assigned To" on create/record/filter.
Type of Communication defaults to **Phone call** on Create, like old.

**Why:** list pill CSS targeted table columns by position (right for
Cases, wrong for Communications); the parent-field label is a
dynamic label the title-case polish never matched; old Advocase
overwrote core language for "Assign to" and its classic Create form
defaulted the type to the first option, Phone call.

**Where:** advocaseExt list CSS now targets
`field-name-assigned_user_name` / `field-name-state`; advocaseExt
label polish also matches `.dynamic-label` with meetings-only
mappings; `LBL_ASSIGNED_TO`/`LBL_ASSIGNED_TO_NAME` in custom
language; Meetings custom vardef default `PHONE_CALL`. No core
overwrite. If production `fields_meta_data` carries its own default
for the type field, that DB value wins — check on the prod copy.

**Upgrade risk:** low — CSS/JS stops matching harmlessly if stock
markup changes; language/vardef are supported custom overrides.

## Calls batch: labels, subpanels open, defaults (2026-12-21)

**What staff see:** Create/Edit/view a Call now says **Related to**
and **Assigned to** (was ACCOUNT / Assign To), like old Advocase.
Opening a Call shows the **Contacts / Users / Leads** subpanel
tables already open under the record, like old, instead of only a
collapsed Relationships bar with count cards; the unlabelled lock
card (Security Groups, not shown on old Calls) is hidden. A new Call
defaults to **Direction Inbound** and **15 minutes** duration, like
old Create (Status already defaulted to Planned).

**Why:** the parent-field label is a dynamic label stock renders as
"Account"; stock 8.10 relationships are count cards that only open
a table when clicked; the modern Create form does not apply the
classic form's direction/duration defaults.

**Where:** advocaseExt label polish (Calls-only mappings),
advocaseExt Calls subpanel opener (auto-clicks the first three
relationship cards once per record; closing a subpanel is
respected), custom Calls vardef defaults. No core overwrite.
Quick Repair merges the vardef defaults.

**Upgrade risk:** low — JS/CSS stops matching harmlessly if stock
markup changes; vardef is a supported custom override.

## Final combined batch: record views, subpanels, Reports Edit (2026-12-21)

**What staff see:** one combined update for everything the
OLD-vs-NEW action batches found. Menu dropdowns highlight grey for
the module you are in; the dashboard Activity Stream has no POST
box or Reply/Delete; Communications list pills, labels, "Assign
to" and Phone call default match old; Calls labels, open
Contacts/Users/Leads subpanels and Inbound/15-minute defaults match
old. On Cases and Contacts records the bottom bar now says
**Subpanels** (dark blue, white cards like old) and the missing
cards are back — **Contacts** on a Case, **Cases** and **Contacts**
on a Contact — so staff can click through again; Activities and
History cards (not in old) are hidden. The extra right-hand boxes
old never showed are gone (Case Updates, Number of Cases Per
Account, Contact Timeline and the erroring statistic); the Case
days-open box stays. Record **Actions** is now white **More
Actions** like old, labels read "Date of Communication" / "Assign
to" / "Accounts" like old, and a Communication or Knowledge Base
record opens its Contacts/Categories table already open. Knowledge
Base list heading reads "Knowledge Base" and its Create/Link
buttons are white. The list Export bar no longer floats over the
top menu. **Reports:** the missing **Edit** button is back beside
white **More Actions**, labels are title case, Basic/Report/
Scheduled Reports bars are dark blue, Scheduled Reports starts
open, Security Groups and the ALL tab are hidden, module-tree
links are blue, Fields/Conditions/Charts are underlined title-case
tabs, and Cancel (white) sits before Save — all like old.

**Why:** stock 8.10 caps record subpanel chips at four, pushing
Contacts/Cases out; the Advocase Reports metadata omitted EDIT,
which stock 8.6 rendered separately but 8.10 does not; the rest is
stock 8.10 front-end look vs the old Advocase overlay.

**Where:** advocaseExt CSS/JS (`installAdvocaseFinalParity`, label
polish, list pills, Calls subpanel opener), bcgovTheme menu-hover
CSS, legacy sub-theme dashboard CSS, advocaseExt config override
`subpanel_buttons_panel_limits.yaml` (Large 4 -> 7), custom
metadata (Reports EDIT button; Cases/Contacts sidebar widgets
removed), custom language/vardef defaults. No core overwrite.
Production checks still apply: Meetings type default if
`fields_meta_data` overrides it, KB articles without an Author,
My Open Cases status values.

**Upgrade risk:** low — CSS/JS stops matching harmlessly if stock
markup changes and stock look returns; the two config/metadata
overrides are re-diffed by `scripts/check-upgrade.sh`.

## Record buttons, dropdowns, subpanel cards, row click, filter flash (2026-12-21 parity2)

**What staff see:** on every record **More Actions sits left of
Edit** like old Advocase (stock 8.10 reverses them), and the More
Actions menu is **white with dark text and a grey hover** like old
(stock is dark blue). Cases/Contacts/Knowledge Base subpanels are
the old **big white cards under the dark Subpanels bar** (icon,
name, Total, count), not small chips inside the bar; Knowledge
Base Categories starts closed like old. Communications/Calls show
**no Subpanels bar or cards at all** — just the open tables with
dark headers, like old. **Clicking anywhere on a list row opens
the record** in every module, like old (stock only the name link
works; checkbox/links/buttons still do their own job). The filter
panel no longer flashes the stock saved-filter/My/Open/Favorites
section on first open.

**Why:** stock 8.10 front-end look/behaviour vs the old Advocase
overlay; the filter flash was a route-class race (Angular
navigation does not always fire `hashchange`).

**Where:** advocaseExt CSS/JS only (`installAdvocaseFinalParity`,
compact-filter style). No core overwrite, no config/metadata
change.

**Upgrade risk:** low — CSS/JS stops matching harmlessly if stock
markup changes and stock look returns; row-click simply stops
working if list markup changes.

## Exhaustive traversal fixes (2026-12-22 parity3)

Staff see: Schedule Communication / Communication record no
longer hangs; list text back to old size; filter dropdown text
in the normal font; footer "Back To Top"; subpanel Create/Link
blue not purple-grey and "Create Link" spaced; list Actions
column headed; row icon buttons labelled for screen readers.
Layer: advocaseExt CSS/JS only. Upgrade risk: low, stock
fallback if selectors change; label-loop guards are plain
conditionals.

## Parity4 dashboard row click + subpanel defaults (2026-12-22)

- Staff see: clicking anywhere on a My Open Cases dashboard row
  opens the case (OLD behaviour), not just the Subject link.
  Cases/Contacts record subpanels start closed (cards only,
  OLD order Contacts / Attachments / Communications on Cases,
  no Activities/History); clicking a card opens its table.
  Communications/Calls tables stay open like OLD. Expanded
  subpanel Create/Link buttons are white/readable.
- Layer: advocaseExt CSS/JS only. Upgrade risk: low; if stock
  markup changes, dashboard/subpanels fall back to stock.

## Parity5 Activities table late render (2026-12-22)

- Staff see: Cases/Contacts records never show an Activities
  or History table. Parity4 hid the cards, but a saved-open
  Activities subpanel rendered its table a few seconds after
  load; that late table is now hidden permanently and the
  saved-open state is closed on load.
- Layer: advocaseExt CSS/JS only. Upgrade risk: low; if stock
  markup changes, subpanels fall back to stock.

## CloudPirates Redis Cluster (replaces Bitnami) (2026-12-23)

- Staff see: nothing changes. Sessions still live in a 6-pod Redis
  Cluster (3 masters + 3 replicas) and the service name stays
  `suitecrm-redis-cluster`, so the `redis-path` secret is unchanged.
- Why: the Bitnami `redis-cluster` chart's image
  (`docker.io/bitnami/redis-cluster`) no longer pulls
  (ImagePullBackOff). Replaced with the CloudPirates `redis` chart
  0.42.11 in cluster mode, aliased `redis-cluster`, same sizing
  (10m/50Mi requests, 250Mi memory limit, no CPU limit), 256Mi PVCs,
  BC Gov SCC UID/GID defaults cleared, PDB maxUnavailable 1, and the
  chart NetworkPolicy plus DNS egress on 5353 for OpenShift CoreDNS.
  Auth remains disabled, matching the old `usePassword: false`;
  enabling it later also requires `auth=<password>` in `redis-path`.
- Layer: Helm only (`helm/suitecrm/Chart.yaml`, `values.yaml`).
  No SuiteCRM core or extension change.
- Upgrade risk: chart values shape differs from Bitnami; re-check on
  chart bumps. Existing Bitnami Redis StatefulSet/PVCs must be removed
  before upgrading an already-installed release (sessions only, users
  log in again); fresh installs need nothing extra.

## Optional PVCs in chart: shared uploads + DB backups (2026-12-23)

- Staff see: nothing changes. Fresh namespaces can now create the
  three PVCs the chart referenced but never created:
  `suitecrm-shared-volume-pvc` (5Gi), `suitecrm-db-backup-pvc`
  (10Gi) and `suitecrm-db-backup-verification-pvc` (5Gi), all RWX on
  netapp-file-standard.
- Why: fresh installs sat Pending with `persistentvolumeclaim
  "suitecrm-shared-volume-pvc" not found` (app) and
  `"suitecrm-db-backup-pvc" not found` (backup-storage).
- Layer: Helm only (`helm/suitecrm/templates/pvcs.yaml`,
  `global.volume.*` / `global.backupVolumes.*` values). Off by
  default; prod PVCs stay managed outside Helm. Created PVCs carry
  `helm.sh/resource-policy: keep`, so uninstall never deletes
  uploads or backups.
- Upgrade risk: none while disabled. Enabling where a PVC already
  exists fails adoption; only enable fresh.

## Image layers group-writable for OpenShift (2026-12-23)

- Staff see: nothing changes. The app now starts on OpenShift
  instead of failing with Permission denied copying extension files.
- Why: base image made /suitecrm group-writable, but bcgov/advocase
  layers copied files in 644/755 and only chgrp/chown, so
  OpenShift's arbitrary UID (group 0) could not write.
- Layer: bcgov + advocase Dockerfiles, `chmod -R g+rwX` after copies.
- Upgrade risk: none; rebuild bcgov then advocase images.
