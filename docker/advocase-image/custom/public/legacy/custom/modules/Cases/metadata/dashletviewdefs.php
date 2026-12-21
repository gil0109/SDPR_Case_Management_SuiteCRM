<?php
/**
 * Advocase Cases dashlet metadata (Advocase layer only).
 *
 * Replacement for the existing custom/modules/Cases/metadata/
 * dashletviewdefs.php already in the repo (Studio-generated). Same
 * search fields and same available columns, with three changes so a
 * freshly added / default "My Open Cases" dashlet matches prod:
 *
 *  1. Default (display) columns, in prod order:
 *       date_entered            "Date Created"   (LBL_DATE_ENTERED)
 *       name                    "Subject"        (LBL_LIST_SUBJECT, link)
 *       advocase_case_city_c    "City for Case"  (LBL_ADVOCASE_CASE_CITY_C)
 *       advocase_case_region_c  "Region for Case"(LBL_ADVOCASE_CASE_REGION)
 *     City/Region are the existing Advocase vardefs
 *     (custom/Extension/modules/Cases/Ext/Vardefs/advocase_cases_custom.php,
 *     enums advocase_city_list / advocase_case_region_list).
 *     Every other column stays available in the dashlet cog
 *     (Display/Hide columns) with 'default' => false.
 *  2. Status search default = the three stock open statuses
 *     (Open_New, Open_Assigned, Open_Pending Input) — unchanged from
 *     the existing file. ASSUMPTION: prod "open" means exactly these;
 *     Closed_Rejected / Closed_Closed are excluded. If prod added
 *     custom case_status_dom values, add them here and in the seed.
 *  3. assigned_user_id search default cleared: the Studio file had
 *     'Administrator', which would pre-filter the dashlet to the admin
 *     user. "My" comes from the dashlet's myItemsOnly option instead
 *     (assigned to the viewing user), set by the dashboard seed and
 *     by the stock dashlet default.
 *
 * City/Region also added as search fields so users can filter by them
 * from the dashlet cog; no default filter is applied.
 *
 * Upgrade-safe: legacy custom/ metadata, read by stock MyCasesDashlet /
 * DashletGeneric. NOTE the $dashletData key must stay 'CasesDashlet'
 * (module_dir . 'Dashlet'): DashletGeneric::loadCustomMetadata() looks
 * up that exact key and overwrites columns/searchFields with it, so
 * renaming the key to the class name (MyCasesDashlet) makes every
 * column label blank. The alias at the end covers any other reader.
 * Studio (Cases -> Layouts -> SuiteCRM Dashlet) writes
 * this same file, so an admin edit here wins over this shipped version
 * until the next image deploy overwrites custom/ — treat Studio edits
 * as changes to commit back to the repo.
 */
$dashletData['CasesDashlet']['searchFields'] = array(
  'date_entered' => array(
    'default' => '',
  ),
  'priority' => array(
    'default' => '',
  ),
  'status' => array(
    'default' => array(
      0 => 'Open_New',
      1 => 'Open_Assigned',
      2 => 'Open_Pending Input',
    ),
  ),
  'name' => array(
    'default' => '',
  ),
  'type' => array(
    'default' => '',
  ),
  'advocase_case_city_c' => array(
    'default' => '',
  ),
  'advocase_case_region_c' => array(
    'default' => '',
  ),
  'assigned_user_id' => array(
    'type' => 'assigned_user_name',
    'label' => 'LBL_ASSIGNED_TO',
    'default' => '',
  ),
);

$dashletData['CasesDashlet']['columns'] = array(
  'date_entered' => array(
    'width' => '15%',
    'label' => 'LBL_DATE_ENTERED',
    'name' => 'date_entered',
    'default' => true,
  ),
  'name' => array(
    'width' => '45%',
    'label' => 'LBL_LIST_SUBJECT',
    'link' => true,
    'default' => true,
    'name' => 'name',
  ),
  'advocase_case_city_c' => array(
    'type' => 'enum',
    'default' => true,
    'studio' => 'visible',
    'label' => 'LBL_ADVOCASE_CASE_CITY_C',
    'name' => 'advocase_case_city_c',
    'width' => '20%',
  ),
  'advocase_case_region_c' => array(
    'type' => 'enum',
    'default' => true,
    'studio' => 'visible',
    'label' => 'LBL_ADVOCASE_CASE_REGION',
    'name' => 'advocase_case_region_c',
    'width' => '20%',
  ),
  'case_number' => array(
    'width' => '6%',
    'label' => 'LBL_NUMBER',
    'default' => false,
    'name' => 'case_number',
  ),
  'priority' => array(
    'width' => '15%',
    'label' => 'LBL_PRIORITY',
    'default' => false,
    'name' => 'priority',
  ),
  'status' => array(
    'width' => '8%',
    'label' => 'LBL_STATUS',
    'default' => false,
    'name' => 'status',
  ),
  'account_name' => array(
    'width' => '29%',
    'link' => true,
    'module' => 'Accounts',
    'id' => 'ACCOUNT_ID',
    'ACLTag' => 'ACCOUNT',
    'label' => 'LBL_ACCOUNT_NAME',
    'related_fields' => array(
      0 => 'account_id',
    ),
    'name' => 'account_name',
    'default' => false,
  ),
  'resolution' => array(
    'width' => '8%',
    'label' => 'LBL_RESOLUTION',
    'name' => 'resolution',
    'default' => false,
  ),
  'date_modified' => array(
    'width' => '15%',
    'label' => 'LBL_DATE_MODIFIED',
    'name' => 'date_modified',
    'default' => false,
  ),
  'created_by' => array(
    'width' => '8%',
    'label' => 'LBL_CREATED',
    'name' => 'created_by',
    'default' => false,
  ),
  'assigned_user_name' => array(
    'width' => '8%',
    'label' => 'LBL_LIST_ASSIGNED_USER',
    'name' => 'assigned_user_name',
    'default' => false,
  ),
);

// advocase-dashletviewdefs-alias: class-name alias, see note above.
$dashletData['MyCasesDashlet'] = $dashletData['CasesDashlet'];
