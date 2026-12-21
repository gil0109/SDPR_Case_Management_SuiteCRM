# Advocase dashboard seed — mechanism notes

SuiteCRM 8.10.4 Home dashboard is the legacy (SuiteCRM 7-lineage)
dashlet system inside `public/legacy`, not an Angular/Symfony feature.
No core patch and no custom dashlet class are needed for prod parity.

## Field names (verified in layered copy)

From `custom/Extension/modules/Cases/Ext/Vardefs/advocase_cases_custom.php`
+ `.../Ext/Language/advocase_cases_custom_en_us.lang.php`:

| Prod column | Field | Label key | Type / options |
|---|---|---|---|
| Date Created | `date_entered` | `LBL_DATE_ENTERED` (Advocase override: "Date Created") | stock datetime |
| Subject | `name` | `LBL_LIST_SUBJECT` / `LBL_LIST_NAME` ("Subject") | stock varchar, link |
| City for Case | `advocase_case_city_c` | `LBL_ADVOCASE_CASE_CITY_C` | enum, `advocase_city_list` |
| Region for Case | `advocase_case_region_c` | `LBL_ADVOCASE_CASE_REGION` | enum, `advocase_case_region_list`, required |

## Stock mechanism

- **Dashlet class**: stock `MyCasesDashlet`
  (`modules/Cases/Dashlets/MyCasesDashlet/MyCasesDashlet.php`, extends
  `DashletGeneric`), title "My Open Cases" from Cases
  `LBL_HOMEPAGE_TITLE`. Discovered via the legacy dashlet cache
  (`cache/dashlets/`, rebuilt by Admin → Repair → Quick Repair and
  Rebuild / Rebuild Dashlets); custom classes would live in
  `custom/modules/Home/Dashlets/<Name>/` with `.meta.php`, but none is
  needed here — a custom class would only add upgrade surface.
- **Dashlet metadata**: `custom/modules/Cases/metadata/dashletviewdefs.php`
  (`$dashletData['CasesDashlet']['searchFields'|'columns']` -- key is module_dir.'Dashlet', not the class name; renaming it blanks the column labels) overrides
  stock metadata; Studio → Cases → Layouts → SuiteCRM Dashlet writes
  this file. The repo already had a Studio version (City/Region
  present but `default => false`, status default = the three open
  statuses, `assigned_user_id` default `Administrator`). Shipped
  replacement flips the four prod columns to default in prod order
  and clears the Administrator default.
- **Default dashboard**: `custom/modules/Home/dashlets.php`
  `$defaultDashlets` (className => module) overrides
  `modules/Home/dashlets.php`. Materialised into a user's preferences
  on first Home visit and on Reset Homepage; existing users are
  unaffected. Stock `modules/Home/index.php` additionally forces
  `SugarFeedDashlet` ("My Activity Stream") into column 1 regardless
  of `$defaultDashlets` — hence Advocase default is just
  `['MyCasesDashlet' => 'Cases']` and Activity Stream comes free.
  (Local stock dashboard showing Activity Stream alongside
  Calls/Communications/Opportunities corroborates the forcing.)
- **Per-user storage**: `user_preferences`, `category='Home'`,
  `contents = base64_encode(serialize(['dashlets'=>[guid=>['className',
  'module','fileLocation','options']], 'pages'=>[['columns'=>[['width',
  'dashlets'=>[guid…]],…],'numColumns','pageTitleLabel']]]))`.
  Options keys: `title`, `myItemsOnly` (`'true'` string),
  `displayRows`, `displayColumns` (ordered), `hideColumns`,
  `filters` (searchField => value/list, e.g. `status` list).
  Seed decodes defensively (serialize or JSON, base64 or raw) and
  writes back in the row's own format; unreadable rows are skipped.
- **Cache**: preference metadata cached per user in APCu
  (`app-metadata-user-preferences-<id>`, no TTL) plus a session copy
  of Home layout. Seed queues `cache_rebuild` rows for changed users
  (same pattern as nav seed); reload, else log out/in once. Definition
  files need Quick Repair/Rebuild Dashlets once after deploy.

## Precedence (highest wins)

1. Per-user Home preferences (cog edits, drag/drop, Add Dashlets) —
   seed never overwrites a user who has MyCasesDashlet.
2. Seed insert-if-absent for existing users without MyCasesDashlet
   (adds only; preserves the rest of their layout).
3. `custom/modules/Home/dashlets.php` default (new/reset users).
4. Stock `$defaultDashlets` + forced SugarFeed (no custom file).

## Assumptions / unknowns

- Prod filter not captured: assumed `myItemsOnly` + status in
  {Open_New, Open_Assigned, Open_Pending Input}. Custom prod statuses
  would be missed; all-users (not "my") would differ. Confirm from
  prod cog screenshot / `case_status_dom` if available.
- `displayRows=10`, stock sort order, 60/40 columns on `--force` —
  cosmetic, user-adjustable.
- SugarFeed forcing and Home preference format are stock-8.10.4
  behaviour inferred from the legacy lineage + local dashboard, not
  read from a stock 8.10.4 tree in this workspace (none present);
  APPLY Step 1 includes the one-grep verification in the container.
- Seed covers all `users.deleted=0` rows (incl. admin); inactive/
  portal/group users, if any exist, would also get the dashlet added
  to their Home row — harmless, and `--dry-run` lists everyone first.
