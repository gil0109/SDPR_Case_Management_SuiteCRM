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
  `public/` is gitignored and reproduced by `scripts/build-extensions.sh`
  — Node 22, Corepack Yarn 4.10.3, built inside a stock SuiteCRM-Core
  checkout of the matching version).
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
  gitignored; `scripts/build-extensions.sh` reproduces it from source
  (pinned Node 22 / Yarn 4.10.3, immutable install). CI must build
  extensions before Docker images — see `docs/CI-TODO.md`; local builds
  never push to Artifactory, CI is the only publisher.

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
