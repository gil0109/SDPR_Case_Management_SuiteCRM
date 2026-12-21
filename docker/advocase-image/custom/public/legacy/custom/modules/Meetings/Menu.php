<?php
if (!defined('sugarEntry') || !sugarEntry) {
    die('Not A Valid Entry Point');
}

// Advocase module dropdown parity: Schedule Communication /
// View Communications only (labels from the existing Advocase Meetings
// language overrides of LNK_NEW_MEETING / LNK_MEETING_LIST), plus the
// stock Recently Viewed / Favorites sections the frontend adds to every
// module dropdown. Stock 8.10.4 modules/Meetings/Menu.php also adds
// "Import Meetings" when the user has Meetings import ACL; prod does
// not show it. A custom Menu.php replaces the stock file entirely
// (SugarView::getMenu), so this is the stock file minus the Import
// entry -- re-diff against stock on upgrade. Menu entry only: import
// ACL/capability itself is unchanged.

global $mod_strings, $app_strings;
if (ACLController::checkAccess('Meetings', 'edit', true)) {
    $module_menu[] = array("index.php?module=Meetings&action=EditView&return_module=Meetings&return_action=DetailView", $mod_strings['LNK_NEW_MEETING'], "Schedule_Meeting");
}
if (ACLController::checkAccess('Meetings', 'list', true)) {
    $module_menu[] = array("index.php?module=Meetings&action=index&return_module=Meetings&return_action=DetailView", $mod_strings['LNK_MEETING_LIST'], "List");
}
