# Advocase navigation seed — how it works and how to override

## Prod nav captured
Home · Cases · Communications · Contacts · Reports · Knowledge Base
(+ Create quick-actions button, derived from nav modules' create actions)

Internal module names: `Home`, `Cases`, `Meetings` (labelled
Communications), `Contacts`, `AOR_Reports`, `AOK_KnowledgeBase`.

## Where SuiteCRM stores this (8.10.4, verified in stock source)
- System tabs: `config` table row `category='MySettings', name='tab'`,
  value `base64_encode(serialize([ordered internal names]))`.
  Written by Admin → Display Modules and Subpanels
  (`AdministrationController::action_savetabs` →
  `TabController::set_system_tabs`).
- If the row is absent, `TabController::get_system_tabs()` falls back
  to the full stock `$moduleList` order — the Calls/Accounts/…
  stock nav seen on fresh local installs.
- Navbar API: `NavbarHandler::getDisplayEnabledModules()` →
  `query_module_access_list()` → `TabController::get_tabs($user)`.
- Per-user `display_tabs`/`hide_tabs`/`remove_tabs` preferences merge
  on top of system tabs; roles/ACL filter further. Stored in
  `user_preferences` (category `global`, contents =
  base64/serialize). `get_tabs()` filters display tabs to the system
  list, so user prefs affect order/hiding only — they cannot resurrect
  modules the system list removed.
- `navigation_tab_limits.yaml` only caps how many tabs show per
  screen width (rest go under More); it does not choose modules.

## Navigation metadata cache (stale navbar trap)
`AppMetadataProvider::getNavigation()` caches navbar per user under
`app-metadata-navigation-<userId>` with **no TTL** in
`cache.adapter.system` (APCu under Apache in this image). Only
invalidation: a `cache_rebuild` row with that key —
`CacheManagerHandler::checkForCacheUpdate()` deletes the cache key and
clears session preferences on the next metadata request.
`Administration::saveSetting()` (Admin UI path) inserts that row for
the current admin only and clears sugar `admin_settings_cache`
(also APCu-backed). Consequences:
- Direct SQL changes to `config` MySettings/tab are invisible until
  cache_rebuild rows are queued — navbar looks stock indefinitely.
- CLI `bin/console cache:clear` does not clear Apache's APCu.
- Admin UI nav changes only refresh the admin who saved; other users
  stay stale until their key is queued or cache pool cleared.
Seed script therefore queues `app-metadata-navigation-*` +
`app-metadata-user-preferences-*` rows for **all** users on every
write; `--invalidate-cache` does only that, `--clear-user-tabs` also
removes `display_tabs`/`hide_tabs` from all global user preferences.

## Precedence (highest wins)
1. Role/ACL access (user cannot see modules they have no access to)
2. Per-user preferences (hide/reorder for themselves)
3. Admin system tabs (Display Modules and Subpanels) — DB row
4. Seed default (`scripts/seed-advocase-nav.php`, insert-if-absent)
5. Stock module list fallback (no row at all)

## Override behaviour
- Admin changes in Display Modules overwrite the seeded row and
  persist; the seed script detects the row and does nothing.
- Redeploy/upgrade: row exists → seed no-op. Prod nav is never reset.
- Explicit reset: `php scripts/seed-advocase-nav.php --force`.
- Fresh install: no row → seed creates Advocase nav.

## DB credentials
Script holds no secrets. Resolution order, first complete source wins:
1. `public/legacy/config.php` (`$sugar_config['dbconfig']`) — generated
   from `config-db-tpl.php`, reads `SUITE_DB_*` env at runtime
2. `SUITE_DB_HOST/PORT/NAME/USER/PASSW` env (compose/entrypoint names;
   note `PASSW`, not `PASSWORD`)
3. `DATABASE_URL` env
4. `DB_HOST/PORT/NAME/USER/PASSWORD` env

`--check-config` prints source + host/db/user (never password) and
exits before connecting. Copying the script in with `docker cp`
preserves WSL mode 640, unreadable by the container user — run
`exec -u root ... chmod 644 /tmp/seed-advocase-nav.php` after copying.

## Upgrade risk
Low. Uses SuiteCRM's own storage format; re-check on upgrade that
`TabController`/`MySettings_tab` still exist (add to
scripts/check-upgrade.sh smoke list: nav order screenshot).

## "More" menu with only Home in it (2026-12-20)
Stock `NavbarAbstract.buildTabMenu` always puts Home in the More list,
and also the module you are currently on (rendered separately as the
active top-nav item). `scrm-menu-items-list` renders More whenever
that list is non-empty, so Advocase at Large/XLarge tab limits shows
More containing only Home (home page) or Home + current module.

Fix is in advocaseExt, not the seed: `installHideRedundantMore()` in
`extensions/advocaseExt/app/src/extension.module.ts` hides
`ul.nav-collapsed-items` only when every item's href is `#/home` or
already visible as a top-nav item. At narrower widths real overflow
modules appear in More and it stays visible. Seed keeps Home:
removing it would only fix the home page and would drop Home from
the mobile sidebar (built from the same tab list). BC Gov/base layers
unaffected. Upgrade risk: cosmetic only — if stock navbar markup
changes, selector matches nothing and More reappears; add "More
hidden at desktop width, visible when window narrowed" to the
check-upgrade.sh smoke list.
