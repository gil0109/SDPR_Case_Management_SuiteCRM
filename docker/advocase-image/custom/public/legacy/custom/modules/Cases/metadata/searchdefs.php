<?php
// Advocase Cases filter: production fields only (21 Dec 2026).
// basic_search has no *_only fields, so stock does not add
// My Items / Open Items / My Favorites to the filter.
// advanced_search is exactly: Subject, City for Case,
// Region for Case, Assigned to, Status.
$searchdefs['Cases'] = array(
  'layout' => array(
    'basic_search' => array(
      0 => 'name',
    ),
    'advanced_search' => array(
      'name' => array(
        'name' => 'name',
        'label' => 'LBL_SUBJECT',
        'default' => true,
        'width' => '10%',
      ),
      'advocase_case_city_c' => array(
        'name' => 'advocase_case_city_c',
        'type' => 'enum',
        'label' => 'LBL_ADVOCASE_CASE_CITY_C',
        'default' => true,
        'studio' => 'visible',
        'width' => '10%',
      ),
      'advocase_case_region_c' => array(
        'name' => 'advocase_case_region_c',
        'type' => 'enum',
        'label' => 'LBL_ADVOCASE_CASE_REGION',
        'default' => true,
        'studio' => 'visible',
        'width' => '10%',
      ),
      'assigned_user_id' => array(
        'name' => 'assigned_user_id',
        'type' => 'enum',
        'label' => 'LBL_ASSIGNED_TO_NAME',
        'function' => array(
          'name' => 'get_user_array',
          'params' => array(0 => false),
        ),
        'default' => true,
        'width' => '10%',
      ),
      'state' => array(
        'name' => 'state',
        'type' => 'enum',
        'label' => 'LBL_STATE',
        'default' => true,
        'width' => '10%',
      ),
    ),
  ),
  'templateMeta' => array(
    'maxColumns' => '1',
    'maxColumnsBasic' => '1',
    'widths' => array('label' => '10', 'field' => '30'),
  ),
);
