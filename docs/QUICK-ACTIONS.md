# Advocase Quick Actions + module dropdowns — mechanism (SuiteCRM 8.10.4)

Advocase layer only. BC Gov layer and base keep stock menus: the config
below lives in `advocaseExt`, the menu/language files in the Advocase
image's legacy `custom/` tree. No core patches, no Angular components.

## Quick Actions ("+" menu) — verified in stock 8.10.4 source

- Config: stock `config/services/ui/quick_actions.yaml`, parameter
  `quick_actions` (`max_number`, `use_navigation_modules`, `actions`).
  Consumed by `NavbarHandler::getQuickActions()`
  (`core/backend/Navbar/LegacyHandler/NavbarHandler.php`).
- Stock (`use_navigation_modules: true`, no actions): list is derived
  from the `type: create` entries of each **navbar tab** module's menu,
  in tab order, **deduped by labelKey**, capped at `max_number` (7).
  A menu entry's type is `create` when its converted URL matches
  `edit|create|compose|wizard-home`; Import entries are not `create`.
- With the seeded Advocase nav (`Home, Cases, Meetings, Contacts,
  AOR_Reports, AOK_KnowledgeBase`) stock therefore shows only **4**:
  Create Case, Schedule Communication, Create Contact, Create Report.
  - Create Knowledge Base is silently dropped: AOR_Reports and
    AOK_KnowledgeBase both use labelKey `LNK_NEW_RECORD`, dedupe keeps
    the first (Reports).
  - Schedule Call can never appear: Calls is not a nav tab.
  - Schedule Meeting cannot appear alongside Schedule Communication:
    both are the single Meetings create entry, relabelled.
- `use_navigation_modules: false` with a non-empty `actions` list
  returns that list **verbatim** — no dedupe, no cap, **no ACL
  filtering** (unlike the derived list, whose entries come from
  ACL-checked `Menu.php` files). It is all-or-nothing: with `true`,
  a predefined list is ignored entirely.
- Override point: `extensions/advocaseExt/config/services/ui/quick_actions.yaml`
  replaces the whole parameter (stock `config/services.yaml` imports
  `services/**/*.yaml` first, then `extensions/*/config/services/**/*.yaml`).
  Extension glob order is alphabetical in practice — `advocaseExt`
  loads before `bcgovTheme`, so **bcgovTheme must not define
  `quick_actions`** or it would win in the Advocase image too.
- Labels: frontend `scrm-label` resolves `modStrings[module][labelKey]`,
  falling back to `appStrings[labelKey]`. Mod strings are loaded for
  every module the user can access, not just nav tabs, so `calls`
  labels resolve while Calls stays out of the nav — provided the role
  actually has Calls access (see Risks).
  - Schedule Communication = Meetings `LNK_NEW_MEETING`, already
    overridden in the Advocase Meetings language file.
  - Schedule Meeting = `LBL_SCHEDULE_MEETING`, not a Meetings mod
    string, so the stock app string "Schedule Meeting" is used. Same
    `./meetings/edit` destination as Schedule Communication — prod
    shows both, so both are kept.
  - Schedule Call = Calls `LNK_NEW_CALL`, stock "Log Call", overridden
    to "Schedule Call" in
    `custom/Extension/modules/Calls/Ext/Language/advocase_calls_custom_en_us.lang.php`.
- URLs mirror the stock menu routes (`EditView` → `./<module>/edit`,
  frontend names `cases/meetings/contacts/reports/knowledge-base/calls`).
  Meetings/Calls/Reports have `record: false` in `module_routing`, so
  `/create` would fall through to the classic view with an unmapped
  legacy action; `/edit` is the mapped route. Do not "tidy" to `/create`.
- The "+" menu also has a stock current-module section above
  "Quick Actions" (that module's `quickAction` menu entries: create /
  import / compose). Unchanged by this config; the trimmed `Menu.php`
  files below also remove Import from that section for
  Cases/Meetings/Contacts.

## Module dropdowns — verified in stock 8.10.4 source

- Built by `NavbarHandler::buildModuleInfo/buildSubModule` from
  `SugarView::getMenu(<module>)`, i.e. each module's legacy `Menu.php`
  (ACL-checked per entry), for every accessible module; only nav tabs
  render as dropdowns. `custom/modules/<M>/Menu.php` **replaces** the
  stock file; `custom/Extension/modules/<M>/Ext/Menus` only appends,
  so trimming entries requires a replacement `Menu.php`.
- The frontend appends stock **Recently Viewed** (`LBL_LAST_VIEWED`)
  and **Favorites** sections to **every** module dropdown
  (`base-menu-item.component.html`). Prod showing Recently Viewed only
  under Communications is record history, not configuration.
- Stock vs prod, given the seeded nav:

  | Module | Stock dropdown (ACL permitting) | Prod | Change |
  |---|---|---|---|
  | Cases | Create Case · View Cases · Import Cases | Create · View | custom `Menu.php` drops Import |
  | Communications (Meetings) | Schedule Communication · View Communications · Import Communications (+ Recently Viewed/Favorites) | Schedule · View · Recently Viewed | custom `Menu.php` drops Import |
  | Contacts | Create Contact · Create Contact From vCard · View Contacts · Import Contacts | Create · View | custom `Menu.php` drops vCard + Import |
  | Reports (AOR_Reports) | Create Report · View Reports · Import | Create · View · Import | none — stock already matches; Import is ACL-gated |
  | Knowledge Base (AOK_KnowledgeBase) | Create Knowledge Base · View Knowledge Base | Create · View | none — stock already matches (no Import entry exists) |

  If local roles already lack import ACL for Cases/Meetings/Contacts,
  stock already matches prod and the three `Menu.php` files are
  belt-and-braces (they also hide the entries from admins). Skipping
  them keeps Import/vCard menu entries for users with import ACL.
  Either way import capability/ACL itself is untouched.

## Risks / upgrade notes

- **No ACL filtering on the predefined Quick Actions list.** A role
  without e.g. Calls or Knowledge Base edit access still sees the
  entry (label may be blank if the module is not accessible at all,
  since its mod strings are not loaded) and gets an ACL error on
  click. Prod roles evidently grant all seven; verify with a
  non-admin Advocase role before prod. There is no stock config for
  per-action ACL — fixing that would need a backend extension service,
  deliberately not done here.
- Schedule Communication and Schedule Meeting are the same Meetings
  create form under two labels (prod parity). If staff confirm one is
  redundant, delete that one entry from the YAML — nothing else changes.
- Navigation metadata (including quickActions) is cached per user with
  no TTL (`app-metadata-navigation-<userId>`, APCu). A rebuilt/restarted
  container clears it; a config-only change on a running container
  needs cache clear + restart or the nav-seed `--invalidate-cache`.
- Calls language override needs Quick Repair & Rebuild once (extension
  language compile), same as the existing Meetings overrides.
- On SuiteCRM upgrade: re-check `getQuickActions` semantics and the
  `quick_actions` parameter shape, re-diff the three custom `Menu.php`
  files against stock (they freeze the 8.10.4 menu minus Import/vCard),
  and re-check label keys (`LNK_NEW_*`, `LBL_SCHEDULE_MEETING`).
  Add to `scripts/check-upgrade.sh`: "+" menu shows the 7 prod items
  in order; each module dropdown matches the table above.
