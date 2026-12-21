<?php
// Advocase Contacts list view. Stock SuiteCRM uses composite NAME with
// 'link' => true as the record link; Advocase splits FIRST_NAME/LAST_NAME,
// so both carry 'link' => true here (SuiteCRM 8 table renders a field as
// record link only when metadata.link is true). ADVOCASE_EMAIL_C previously
// held the only link flag -- off-screen 7th column, so no visible click
// target. Email link removed so it does not act as a record link.
$listViewDefs ['Contacts'] = 
array (
  'FIRST_NAME' => 
  array (
    'type' => 'varchar',
    'label' => 'LBL_FIRST_NAME',
    'width' => '10%',
    'link' => true,
    'default' => true,
  ),
  'LAST_NAME' => 
  array (
    'type' => 'varchar',
    'label' => 'LBL_LAST_NAME',
    'width' => '10%',
    'link' => true,
    'default' => true,
  ),
  'ADVOCASE_CONTACT_TYPE_C' => 
  array (
    // 'type' => 'varchar',
    'label' => 'LBL_ADVOCASE_CONTACT_TYPE',
    'width' => '10%',
    'default' => true,
  ),
  'ADVOCASE_CONTACT_CITY_C' => 
  array (
    'width' => '10%',
    'label' => 'LBL_ADVOCASE_CONTACT_CITY_C',
    'default' => true,
  ),
  'ADVOCASE_CONTACT_REGION_C' => 
  array (
    'width' => '10%',
    'label' => 'LBL_ADVOCASE_CONTACT_REGION',
    'default' => true,
  ),
  'PHONE_WORK' => 
  array (
    'width' => '15%',
    'label' => 'LBL_OFFICE_PHONE',
    'default' => true,
  ),
  'ADVOCASE_EMAIL_C' => 
  array (
    'width' => '15%',
    'label' => 'LBL_ADVOCASE_EMAIL_C',
    'sortable' => false,
    'default' => true,
  ),
);
;
?>
