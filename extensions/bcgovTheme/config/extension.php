<?php

use Symfony\Component\DependencyInjection\Container;

if (!isset($container)) {
    return;
}

/** @var Container $container */
$extensions = $container->getParameter('extensions') ?? [];

$extensions['bcgovTheme'] = [
    'remoteEntry' => '../extensions/bcgovTheme/remoteEntry.js',
    'remoteName' => 'bcgovTheme',
    'enabled' => true,
    'extension_name' => 'BC Gov Theme Extension',
    'extension_uri' =>  'https://suitecrm.com',
    'description' => 'BC Gov theme only: BC Gov colours, BC Sans fonts, logo, favicon and stylesheet injection for SuiteCRM',
    'version' =>  '1.0.0',
    'author' =>  'SalesAgility',
    'author_uri' =>  'https://www.salesagility.com',
    'license' =>  'GPL3'
];

$container->setParameter('extensions', $extensions);
