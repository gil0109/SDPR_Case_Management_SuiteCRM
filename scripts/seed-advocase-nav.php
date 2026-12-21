<?php
/**
 * Seed Advocase top-navigation (display modules) — overridable by design.
 *
 * SuiteCRM stores the system tab list in the `config` table:
 *   category='MySettings', name='tab',
 *   value = base64_encode(serialize([ordered module internal names]))
 * Admin -> Display Modules and Subpanels writes this exact row
 * (AdministrationController::action_savetabs -> TabController::set_system_tabs).
 *
 * This script INSERTs the row ONLY if it does not exist yet:
 *   - Fresh install  -> Advocase nav appears.
 *   - Prod upgrade   -> row already exists (admin-configured) -> untouched.
 *   - Admin changes  -> same row updated by Admin UI -> seed never reverts it.
 *   - Redeploy       -> row exists -> no-op.
 * Use --force only for an explicit reset to the Advocase default.
 *
 * Per-user preferences (display_tabs / hide_tabs) still merge on top in
 * TabController::get_tabs(), so individual users can hide/reorder further.
 * Note get_tabs() can only return modules in the system list — user prefs
 * affect order/hiding, never add modules the system list removed.
 *
 * CACHE (why navbar can look stale after a correct DB write):
 * AppMetadataProvider caches navigation per user with NO TTL under
 * 'app-metadata-navigation-<userId>' in cache.adapter.system (APCu in
 * Apache). It is only invalidated when a matching row exists in the
 * cache_rebuild table (CacheManagerHandler::checkForCacheUpdate deletes
 * the key + clears session prefs on next metadata request).
 * Administration::saveSetting() inserts that row for the CURRENT admin
 * only and clears sugar 'admin_settings_cache'. Direct SQL (this script)
 * must do the equivalent, or navbar stays stock indefinitely; CLI
 * `cache:clear` does not clear Apache's APCu. So: every write here also
 * queues cache_rebuild rows for ALL users. --invalidate-cache does just
 * that (no nav change). --clear-user-tabs additionally removes
 * display_tabs/hide_tabs from every user's global preferences
 * (user_preferences.contents) so order falls back to system order.
 *
 * Usage (inside the advocase container):
 *   php /tmp/seed-advocase-nav.php [--force] [--dry-run] [--check-config]
 *                                  [--clear-user-tabs] [--invalidate-cache]
 *
 * DB credentials, first complete source wins (no secrets in this file):
 *   1. SuiteCRM legacy config: public/legacy/config.php
 *      ($sugar_config['dbconfig']) — in this image that file is generated
 *      from config-db-tpl.php and reads SUITE_DB_* env at runtime.
 *   2. SUITE_DB_HOST / SUITE_DB_PORT / SUITE_DB_NAME /
 *      SUITE_DB_USER / SUITE_DB_PASSW   (compose/entrypoint names)
 *   3. DATABASE_URL (mysql://user:pass@host:port/dbname)
 *   4. DB_HOST / DB_PORT / DB_NAME(or DB_DATABASE) / DB_USER / DB_PASSWORD
 * --check-config prints the chosen source + host/db/user (never the
 * password) and exits before connecting.
 */

$force          = in_array('--force', $argv, true);
$dryRun         = in_array('--dry-run', $argv, true);
$checkConfig    = in_array('--check-config', $argv, true);
$clearUserTabs  = in_array('--clear-user-tabs', $argv, true);
$invalidateOnly = in_array('--invalidate-cache', $argv, true);

// Prod Advocase nav (admin screenshot 2026-12-20):
// Home, Cases, Communications, Contacts, Reports, Knowledge Base
// Internal names verified in stock 8.10.4 include/modules.php.
$tabs = [
    'Home',
    'Cases',
    'Meetings',          // labelled "Communications" by Advocase language override
    'Contacts',
    'AOR_Reports',       // "Reports"
    'AOK_KnowledgeBase', // "Knowledge Base"
];

/** Return [host, port, name, user, pass] or null if any required part missing. */
function completeDbConfig($host, $port, $name, $user, $pass)
{
    if (!$host || !$name || !$user || $pass === false || $pass === null || $pass === '') {
        return null;
    }
    return [(string) $host, (string) ($port ?: '3306'), (string) $name, (string) $user, (string) $pass];
}

/** 1. Legacy config.php ($sugar_config['dbconfig']). */
function dbConfigFromLegacyConfig()
{
    $candidates = [];
    if (getenv('SUITECRM_DIR')) {
        $candidates[] = rtrim(getenv('SUITECRM_DIR'), '/') . '/public/legacy/config.php';
    }
    $candidates[] = '/suitecrm/public/legacy/config.php';
    $candidates[] = __DIR__ . '/../public/legacy/config.php'; // repo scripts/ layout
    $candidates[] = getcwd() . '/public/legacy/config.php';
    $candidates[] = getcwd() . '/config.php';                  // run from legacy dir

    foreach (array_unique($candidates) as $file) {
        if (!is_readable($file)) {
            continue;
        }
        $sugar_config = null;
        include $file; // sets $sugar_config; generated file reads SUITE_DB_* env
        $db = $sugar_config['dbconfig'] ?? null;
        if (!is_array($db)) {
            continue;
        }
        $cfg = completeDbConfig(
            $db['db_host_name'] ?? null,
            $db['db_port'] ?? null,
            $db['db_name'] ?? null,
            $db['db_user_name'] ?? null,
            $db['db_password'] ?? null
        );
        if ($cfg !== null) {
            return [$cfg, 'legacy config ' . $file];
        }
    }
    return null;
}

/** 2. Compose/entrypoint env names. */
function dbConfigFromSuiteEnv()
{
    $cfg = completeDbConfig(
        getenv('SUITE_DB_HOST'),
        getenv('SUITE_DB_PORT'),
        getenv('SUITE_DB_NAME'),
        getenv('SUITE_DB_USER'),
        getenv('SUITE_DB_PASSW')
    );
    return $cfg === null ? null : [$cfg, 'SUITE_DB_* environment'];
}

/** 3. DATABASE_URL. */
function dbConfigFromDatabaseUrl()
{
    $url = getenv('DATABASE_URL');
    if (!$url) {
        return null;
    }
    $p = parse_url($url);
    if ($p === false || !isset($p['host'], $p['path'])) {
        return null;
    }
    $cfg = completeDbConfig(
        $p['host'],
        $p['port'] ?? null,
        ltrim($p['path'], '/'),
        isset($p['user']) ? urldecode($p['user']) : null,
        isset($p['pass']) ? urldecode($p['pass']) : null
    );
    return $cfg === null ? null : [$cfg, 'DATABASE_URL environment'];
}

/** 4. Generic DB_* env names. */
function dbConfigFromGenericEnv()
{
    $cfg = completeDbConfig(
        getenv('DB_HOST'),
        getenv('DB_PORT'),
        getenv('DB_NAME') ?: getenv('DB_DATABASE'),
        getenv('DB_USER'),
        getenv('DB_PASSWORD')
    );
    return $cfg === null ? null : [$cfg, 'DB_* environment'];
}

$resolved = dbConfigFromLegacyConfig()
    ?? dbConfigFromSuiteEnv()
    ?? dbConfigFromDatabaseUrl()
    ?? dbConfigFromGenericEnv();

if ($resolved === null) {
    fwrite(STDERR, "No complete DB credentials found. Checked, in order:\n"
        . "  1. public/legacy/config.php (\$sugar_config['dbconfig'])\n"
        . "  2. SUITE_DB_HOST/SUITE_DB_NAME/SUITE_DB_USER/SUITE_DB_PASSW env\n"
        . "  3. DATABASE_URL env\n"
        . "  4. DB_HOST/DB_NAME/DB_USER/DB_PASSWORD env\n"
        . "Run inside the advocase container, where config.php and SUITE_DB_* exist.\n");
    exit(1);
}

[[$host, $port, $name, $user, $pass], $source] = $resolved;

if ($checkConfig) {
    echo "DB config source: {$source}\n";
    echo "DB target: {$user}@{$host}:{$port}/{$name} (password present, not shown)\n";
    exit(0);
}

try {
    $pdo = new PDO(
        "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
        $user,
        $pass,
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
} catch (PDOException $e) {
    fwrite(STDERR, "DB connection failed using {$source} ({$user}@{$host}:{$port}/{$name}): "
        . $e->getMessage() . "\n");
    exit(1);
}

/**
 * Queue cache_rebuild rows so next app-metadata request per user drops
 * cached navigation (and user preferences). Mirrors
 * Administration::saveSetting() + User save invalidation, but for all
 * users, not just the current admin. Returns number of users queued.
 */
function invalidateNavCache(PDO $pdo, bool $dryRun): int
{
    $userIds = $pdo->query("SELECT id FROM users WHERE deleted = 0")
        ->fetchAll(PDO::FETCH_COLUMN);
    if ($dryRun) {
        echo 'Dry run: would queue cache invalidation for ' . count($userIds) . " user(s)\n";
        return count($userIds);
    }
    $del = $pdo->prepare('DELETE FROM cache_rebuild WHERE cache_key = ?');
    $ins = $pdo->prepare('INSERT INTO cache_rebuild (cache_key, rebuild) VALUES (?, 1)');
    foreach ($userIds as $uid) {
        foreach (['app-metadata-navigation-', 'app-metadata-user-preferences-'] as $prefix) {
            $del->execute([$prefix . $uid]); // cache_rebuild has no unique key; dedupe
            $ins->execute([$prefix . $uid]);
        }
    }
    echo 'Queued navigation cache invalidation for ' . count($userIds)
        . " user(s) (applies on each user's next page load)\n";
    return count($userIds);
}

/**
 * Remove display_tabs/hide_tabs from every user's global preferences so
 * tab order/visibility falls back to the system list. Other preferences
 * untouched. Returns [rowsScanned, rowsChanged].
 */
function clearUserTabs(PDO $pdo, bool $dryRun): array
{
    $rows = $pdo->query(
        "SELECT id, contents FROM user_preferences WHERE category = 'global' AND deleted = 0"
    )->fetchAll(PDO::FETCH_ASSOC);
    $changed = 0;
    $upd = $pdo->prepare('UPDATE user_preferences SET contents = ? WHERE id = ?');
    foreach ($rows as $row) {
        $prefs = @unserialize(base64_decode((string) $row['contents']), ['allowed_classes' => false]);
        if (!is_array($prefs)
            || (!array_key_exists('display_tabs', $prefs) && !array_key_exists('hide_tabs', $prefs))) {
            continue;
        }
        unset($prefs['display_tabs'], $prefs['hide_tabs']);
        $changed++;
        if (!$dryRun) {
            $upd->execute([base64_encode(serialize($prefs)), $row['id']]);
        }
    }
    echo ($dryRun ? 'Dry run: would clear' : 'Cleared')
        . " display_tabs/hide_tabs in {$changed} of " . count($rows)
        . " user preference row(s)\n";
    return [count($rows), $changed];
}

$stmt = $pdo->prepare("SELECT value FROM config WHERE category = 'MySettings' AND name = 'tab'");
$stmt->execute();
$existing = $stmt->fetchColumn();

if ($existing !== false && !$force) {
    $current = @unserialize(base64_decode((string) $existing), ['allowed_classes' => false]);
    echo "Nav already configured (admin/seed row exists) — leaving untouched.\n";
    echo 'Current: ' . (is_array($current) ? implode(', ', $current) : '(unreadable)') . "\n";
    echo "Use --force only for an explicit reset to the Advocase default.\n";
    if ($clearUserTabs) {
        clearUserTabs($pdo, $dryRun);
    }
    if ($clearUserTabs || $invalidateOnly) {
        invalidateNavCache($pdo, $dryRun);
    }
    exit(0);
}

$value = base64_encode(serialize($tabs));

if ($dryRun) {
    echo 'Dry run: would ' . ($existing === false ? 'INSERT' : 'UPDATE (force)')
        . ' MySettings/tab = ' . implode(', ', $tabs) . "\n";
    if ($clearUserTabs) {
        clearUserTabs($pdo, true);
    }
    invalidateNavCache($pdo, true);
    exit(0);
}

if ($existing === false) {
    $pdo->prepare("INSERT INTO config (value, category, name) VALUES (?, 'MySettings', 'tab')")
        ->execute([$value]);
    echo 'Seeded Advocase nav: ' . implode(', ', $tabs) . "\n";
} else {
    $pdo->prepare("UPDATE config SET value = ? WHERE category = 'MySettings' AND name = 'tab'")
        ->execute([$value]);
    echo 'Reset (force) Advocase nav: ' . implode(', ', $tabs) . "\n";
}

if ($clearUserTabs) {
    clearUserTabs($pdo, false);
}
// Direct SQL bypasses Administration::saveSetting() invalidation — do it here.
invalidateNavCache($pdo, false);

echo "Admin can override anytime: Admin -> Display Modules and Subpanels.\n";
echo "Reload the page (no rebuild, no re-login needed) to see the new navbar.\n";
