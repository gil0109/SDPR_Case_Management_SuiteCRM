<?php
/**
 * Advocase default dashboard (Advocase layer only — do not put this in
 * the BC Gov or base layers).
 *
 * SuiteCRM legacy Home reads custom/modules/Home/dashlets.php instead of
 * modules/Home/dashlets.php when it exists (upgrade-safe custom/ override,
 * no core patch). $defaultDashlets is the list materialised into a user's
 * user_preferences (category 'Home') the first time they open Home, and
 * again on Admin/User "Reset Homepage". It does NOT change users who
 * already have Home preferences — scripts/seed-advocase-dashboard.php
 * handles those, insert-if-absent.
 *
 * Prod dashboard: "My Open Cases" + "My Activity Stream".
 *  - My Open Cases is the STOCK MyCasesDashlet (Cases LBL_HOMEPAGE_TITLE);
 *    its columns/filter defaults come from
 *    custom/modules/Cases/metadata/dashletviewdefs.php.
 *  - My Activity Stream (SugarFeedDashlet) is added separately by stock
 *    modules/Home/index.php, forced to column 1 — it is not part of
 *    $defaultDashlets, so do not add it here or it would appear twice.
 *    Verify on deploy: grep -n SugarFeedDashlet public/legacy/modules/Home/index.php
 *
 * Stock defaults removed by this override: MyCallsDashlet,
 * MyMeetingsDashlet ("My Communications"), MyOpportunitiesDashlet
 * ("My Top Open Opportunities"), MyAccountsDashlet, MyLeadsDashlet.
 * Users can still re-add any of them via Actions -> Add Dashlets;
 * their choice is stored per user and this file never overrides it.
 */
$defaultDashlets = array(
    'MyCasesDashlet' => 'Cases',
);
