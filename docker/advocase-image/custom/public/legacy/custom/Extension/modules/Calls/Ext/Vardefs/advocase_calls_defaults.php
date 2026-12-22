<?php
// Calls defaults like old Advocase Create (2026-12-21 batch):
// Direction Inbound, Duration 15 minutes. Status already defaults
// to Planned in stock vardefs. Custom vardef override only --
// no core overwrite. Merged by Quick Repair (Docker entrypoint).
$dictionary['Call']['fields']['direction']['default'] = 'Inbound';
$dictionary['Call']['fields']['duration_minutes']['default'] = 15;
