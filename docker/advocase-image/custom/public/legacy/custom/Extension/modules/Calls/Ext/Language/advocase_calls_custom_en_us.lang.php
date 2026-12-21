<?php

// Advocase: prod labels the Calls create action "Schedule Call"
// (stock 8.10.4 LNK_NEW_CALL is "Log Call"). Used by the Quick Actions
// entry in extensions/advocaseExt/config/services/ui/quick_actions.yaml
// and by the stock Calls module menu if Calls is ever shown.
// Requires Quick Repair & Rebuild (extension language compile) after
// first deploy, same as the existing Meetings language overrides.
$mod_strings['LNK_NEW_CALL'] = 'Schedule Call';
