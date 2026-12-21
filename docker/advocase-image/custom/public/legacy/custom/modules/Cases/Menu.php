<?php
if (!defined('sugarEntry') || !sugarEntry) {
    die('Not A Valid Entry Point');
}

// Advocase module dropdown parity: Create Case / View Cases only.
// Stock 8.10.4 modules/Cases/Menu.php also adds "Import Cases" when the
// user has Cases import ACL; prod does not show it. A custom Menu.php
// replaces the stock file entirely (SugarView::getMenu), so this is the
// stock file minus the Import entry -- re-diff against stock on upgrade.
// Menu entry only: import ACL/capability itself is unchanged.

global $mod_strings, $app_strings;
if (ACLController::checkAccess('Cases', 'edit', true)) {
    $module_menu[] = array("index.php?module=Cases&action=EditView&return_module=Cases&return_action=DetailView", $mod_strings['LNK_NEW_CASE'], "Create");
}
if (ACLController::checkAccess('Cases', 'list', true)) {
    $module_menu[] = array("index.php?module=Cases&action=index&return_module=Cases&return_action=DetailView", $mod_strings['LNK_CASE_LIST'], "List");
}
