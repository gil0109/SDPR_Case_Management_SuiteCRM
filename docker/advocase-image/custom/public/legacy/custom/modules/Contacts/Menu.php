<?php
if (!defined('sugarEntry') || !sugarEntry) {
    die('Not A Valid Entry Point');
}

// Advocase module dropdown parity: Create Contact / View Contacts only.
// Stock 8.10.4 modules/Contacts/Menu.php also adds "Create Contact From
// vCard" and "Import Contacts" when the user has Contacts import ACL;
// prod shows neither. A custom Menu.php replaces the stock file
// entirely (SugarView::getMenu), so this is the stock file minus those
// two entries -- re-diff against stock on upgrade. Menu entries only:
// import ACL/capability itself is unchanged.

global $mod_strings, $app_strings, $sugar_config;
if (ACLController::checkAccess('Contacts', 'edit', true)) {
    $module_menu[] = array("index.php?module=Contacts&action=EditView&return_module=Contacts&return_action=DetailView", $mod_strings['LNK_NEW_CONTACT'], "Create", 'Contacts');
}
if (ACLController::checkAccess('Contacts', 'list', true)) {
    $module_menu[] = array("index.php?module=Contacts&action=index&return_module=Contacts&return_action=DetailView", $mod_strings['LNK_CONTACT_LIST'], "List", 'Contacts');
}
