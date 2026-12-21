# Migration notes — SuiteCRM 8.6.2 → 8.10.4 (December 2026)

Status: proven locally 2026-12-20 — all three layers build and run,
SAML login and Redis sessions work, BC Gov theme renders across dashboard,
list and record views with zero core files overwritten. Base runs pinned
**PHP 8.4.29** (`php:8.4.29-apache-bookworm`); PHP 8.2 security support
ends 31 Dec 2026, SuiteCRM 8.10 supports PHP 8.2–8.4. Bump the pin on PHP
security releases and rebuild — verify with `php -v` in the container,
a floating tag only updates when re-pulled.

## What changed

### SuiteCRM 8.6.2 → 8.10.4
- Base image now downloads stock SuiteCRM **8.10.4**.
- Database: **MariaDB 11.8** (non-Bitnami image locally). SuiteCRM 8.10
  vendor-supports MariaDB 10.6, 10.11, 11.4, 11.8 only — MariaDB 13.x is
  **not** supported for 8.10; do not combine that move with this upgrade,
  and never downgrade a Galera cluster in place on the same PVCs.
- No custom tables or SQL migrations: 31 custom fields live in legacy
  Extension vardefs (`cases_cstm`, `contacts_cstm`, `meetings_cstm`) and
  carry over with `custom/`. Upgrade path is backup → production DB copy
  to dev → 8.10.4 image → SuiteCRM upgrade commands → Quick Repair &
  Rebuild → Admin Migrations → verification. Check for DB-only Studio
  customizations, roles, workflows and reports not in the repo before
  production upgrade.

### Core overlay removed (307 files)
The old images copied **307 files** over SuiteCRM core (247 in the BC Gov
theme image alone), then rebuilt the Angular shell and legacy SCSS
in-image. Every upgrade meant re-diffing all of them. Replacement:

- 151 theme files → `bcgovTheme` extension stylesheet + legacy sub-theme.
- 57 legacy `custom/` files → kept as-is (already upgrade-safe).
- 3 config YAMLs → `advocaseExt/config/`.
- 68 modified Angular core components → **triage pending**: styling to
  CSS, behaviour to supported extension override, obsolete in 8.10 to drop.
- Changes with no extension point → explicit patch list in
  `docker/advocase-image/patches/` (currently empty; keep/drop pending,
  notably `SubPanelDefinitionHandler` and legacy scheduler/search
  templates).

### Theme delivery: extension must inject its own CSS
The SuiteCRM shell loads an extension by fetching only `remoteEntry.js`.
It never loads the extension's `index.html`, and Angular's global
`styles.scss` output (`styles.<hash>.css`) is referenced only from that
index.html — so the stylesheet sat in `public/extensions/` and was never
requested (stock purple UI despite a correct build). Fix: ship the theme
as a plain asset (`assets/bcgov-theme.css`, stable name) and have the
extension module append the `<link>` itself on load, with a `[bcgovTheme]`
console marker. Also note 8.10's navbar is `.top-panel > nav.navbar`;
stock theme styles `.top-panel`, so selectors must target that.

Two more shell traps of the same kind, both fixed in the extension
modules (no core edits):

- **Dashboard is a legacy iframe.** Home dashlets render as a classic
  view inside an iframe, so shell CSS cannot reach them, and the legacy
  sub-theme CSS was loaded by nothing. Fix: legacy `bcgov.css` for
  dashlet headers/tabs/pagination plus `tpls/_head.tpl` (stock copy +
  1 line linking it after `{$SUGAR_CSS}`). List and record views are
  native Angular, so shell CSS covers them (`.settings-button`,
  `.list-view-tableactions`, table headers, record actions, active-nav
  and link colours).
- **Logo + favicon differ per layer.** Logged-in navbar has no logo
  element and shell `index.html` hardcodes the stock favicon.
  `bcgovTheme` injects the BC Gov logo and re-points the favicon;
  `advocaseExt` JS-swaps both to the Advocase mark (config override
  would lose: extension config imports alphabetically, `advocaseExt`
  before `bcgovTheme`). Login logo goes through stock
  `themes.image_paths` with our assets path appended last
  (`image_paths.yaml` — re-diff vs stock on upgrade, like `_head.tpl`).

### SAML: native bundle, env-only
Custom SAML code and core overwrites (`hslavich_onelogin_saml.yaml`,
`services.yaml`, `LegacyHandler.php`, legacy `utils.php`) are deleted.
SuiteCRM 8.7+ ships `nbgrp/onelogin-saml-bundle`; configuration is
environment variables only. Renames from the old Helm values:

| Old | New |
|---|---|
| `SAML_ISP_SSO_URL` | `SAML_IDP_SSO_URL` |
| `SAML_IDP_LOGOUT_URL` | `SAML_IDP_SLO_URL` |
| `SAML_IDP_X509` | `SAML_IDP_X509CERT` |
| `SAML_SP_X509` | `SAML_SP_CERT` |

Removed (native endpoints `/saml/acs`, `/saml/logout`, `/saml/metadata`
replace them): `SAML_SP_ASSERTION_URL`, `SAML_SP_SINGLE_LOGOUT`,
`SAML_SP_BASE_URL`. Kept: username attribute `idir_username`,
friendly-name off, auto-create disabled. Ensure Helm sets `APP_SECRET`
and `SITE_URL`, which upstream expects. Known limitation: no
IdP-initiated logout in the native bundle.

### Redis sessions: handler override required
Setting `SESSION_SAVE_HANDLER=redis` / a TCP `SESSION_SAVE_PATH` in
php.ini/compose is **not sufficient** and causes a SAML login loop
(`/saml/login` → `/saml/acs` → `/` → `/saml/login`). SuiteCRM 8.10's
Symfony session uses `session.handler.legacy_bridge` wrapping
`NativeFileSessionHandler`, which treats `session.save_path` as a
directory and forces file sessions; the authenticated session is lost
(the transient Redis key is the legacy session, deleted on ID
regeneration).

Fix: the `redisSession` extension defines a Redis-backed legacy-bridge
handler + storage factory and points `framework.session.handler_id` /
`storage_factory_id` at it (`save_path: ~`), with phpredis session
locking enabled in php.ini. Verified: persistent `PHPREDIS_SESSION:*`
key with TTL counting down, SAML login sticks. The same override is
required on OpenShift with `rediscluster`, or the loop returns there.
Verify with `php bin/console debug:config framework session` —
`handler_id` must be the Redis bridge handler.

### Three-layer build
Base / BC Gov / Advocase images with compose profiles
`base|bcgov|advocase`; see README quick start and
[ARCHITECTURE.md](ARCHITECTURE.md). All three proven running locally
2026-12-20 (stock purple / blue + stock menus / blue + Advocase config).

## Checking the next upgrade

Before bumping versions, clone the new stock SuiteCRM-Core and run
`./scripts/check-upgrade.sh ~/git/suitecrm-new-src` (add `--build` to
also build the extensions against it). It verifies our CSS selectors
still exist upstream, `_head.tpl` / `image_paths.yaml` differ from stock
only by our expected lines, and patch targets still exist; PASS/WARN/FAIL
exit code. Then smoke screenshots: login, dashboard, list, record,
favicon, in both `bcgov` and `advocase` layers. Full table of what
survives an upgrade vs needs re-checking: see
[ARCHITECTURE.md](ARCHITECTURE.md#will-this-survive-suitecrm-upgrades).

## Known issues / pending

- **Contacts list names not clickable (fixed in Advocase metadata):**
  stock Contacts list links via composite `NAME` with `'link' => true`;
  Advocase custom `listviewdefs.php` split FIRST_NAME/LAST_NAME with no
  link flag (only the off-screen email column had it), so rows had no
  record link. Fix in the Advocase layer only: `'link' => true` on
  FIRST_NAME + LAST_NAME, removed from email. Accounts was unaffected
  (no custom listviewdefs). If a future module list isn't clickable,
  check its listviewdefs link flag first.
- 68-component triage and patch keep/drop decisions (above) — until
  triaged, those old-overlay behaviours are absent, not broken.
- OpenShift: final MariaDB Galera 11.8 install (fresh/side-by-side, not
  in-place downgrade from 13.1.2), Redis topology decision, Helm env
  (`APP_SECRET`, `SITE_URL`, SAML renames), secrets via ArgoCD/Sealed
  Secrets — never plaintext in git.
- Production DB-only customizations audit before prod upgrade.
