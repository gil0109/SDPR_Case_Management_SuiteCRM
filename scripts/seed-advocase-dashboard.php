<?php
/**
 * Seed Advocase default dashboard ("My Open Cases" + "My Activity
 * Stream") — insert-if-absent, overridable by design. Advocase only.
 *
 * HOW SUITECRM 8.10.4 STORES THIS (legacy Home dashlets, no Angular
 * dashlet, no core patch):
 *   - Stock dashlet class: MyCasesDashlet
 *     (public/legacy/modules/Cases/Dashlets/MyCasesDashlet/), titled
 *     "My Open Cases" by Cases LBL_HOMEPAGE_TITLE. Its available
 *     columns / filter defaults come from
 *     custom/modules/Cases/metadata/dashletviewdefs.php (Advocase
 *     version shipped alongside this script).
 *   - Default for new users / Reset Homepage:
 *     custom/modules/Home/dashlets.php $defaultDashlets (Advocase
 *     version shipped alongside). Stock Home/index.php additionally
 *     forces SugarFeedDashlet ("My Activity Stream") into column 1.
 *   - Per-user layout, once materialised: user_preferences row
 *     category='Home', contents = base64_encode(serialize([
 *       'dashlets' => [guid => ['className'=>..., 'module'=>...,
 *                               'fileLocation'=>..., 'options'=>[...]]],
 *       'pages'    => [['columns'=>[['width'=>..,'dashlets'=>[guid..]],
 *                                    ['width'=>..,'dashlets'=>[guid..]]],
 *                       'numColumns'=>.., 'pageTitleLabel'=>..]],
 *     ])). Dashlet options keys: title, myItemsOnly ('true' string),
 *     displayRows, displayColumns (ordered list), hideColumns,
 *     filters (searchField name => value/list).
 *
 * WHAT THIS SCRIPT DOES (default, no --force):
 *   - User has a Home row with a MyCasesDashlet already (prod users,
 *     anyone who customised)  -> untouched. User/admin choices win;
 *     re-running never reverts them, redeploys are no-ops.
 *   - User has a Home row without MyCasesDashlet (e.g. fresh local
 *     install that materialised stock My Calls / My Communications /
 *     My Top Open Opportunities) -> adds ONE My Open Cases dashlet at
 *     the top of page 1, column 0. Everything else — other dashlets,
 *     extra dashboard tabs, order — is preserved exactly.
 *   - User has no Home row yet -> untouched; they get the Advocase
 *     default from custom/modules/Home/dashlets.php on first Home
 *     visit. (Deploy that file BEFORE running this / letting users in.)
 *   - Unreadable contents -> skipped with a warning, never overwritten.
 *   --force resets EVERY user's Home row to exactly My Open Cases
 *   (column 0) + My Activity Stream (column 1), creating the row if
 *   absent. That deletes personal dashboard customisation — explicit
 *   reset only, never in automation. Back up user_preferences first.
 *
 * ASSUMED PROD FILTER (prod dashlet config not captured): "My" =
 * myItemsOnly (assigned to viewing user); "Open" = status in
 * Open_New / Open_Assigned / Open_Pending Input (the stock open
 * statuses, already the search default in the existing Advocase
 * dashletviewdefs.php; Closed_Rejected / Closed_Closed excluded).
 * Columns: date_entered, name, advocase_case_city_c,
 * advocase_case_region_c. displayRows=10. If prod differs (custom
 * statuses, all-users instead of my-items, row count, sort), change
 * advocaseMyCasesDashletOptions() below + dashletviewdefs.php together.
 *
 * CACHE: user preferences are cached per user
 * ('app-metadata-user-preferences-<userId>', APCu in Apache, no TTL —
 * same trap as the nav seed) and Home layout also lives in the PHP
 * session. Every write therefore queues a cache_rebuild row per
 * changed user (CacheManagerHandler drops the key + session prefs on
 * the next metadata request). Users should reload; if a dashboard
 * still looks stock, log out/in once. CLI cache:clear does not clear
 * Apache APCu. Separately, after deploying the two definition files,
 * run Admin -> Repair -> Quick Repair and Rebuild (or Rebuild
 * Dashlets) so the legacy dashlet cache picks up the metadata.
 *
 * Usage (inside the advocase container):
 *   php /tmp/seed-advocase-dashboard.php [--dry-run] [--force]
 *                                        [--check-config]
 *
 * DB credentials, first complete source wins (no secrets in this file,
 * same resolution as scripts/seed-advocase-nav.php):
 *   1. SuiteCRM legacy config: public/legacy/config.php
 *      ($sugar_config['dbconfig']) — generated from config-db-tpl.php,
 *      reads SUITE_DB_* env at runtime.
 *   2. SUITE_DB_HOST / SUITE_DB_PORT / SUITE_DB_NAME /
 *      SUITE_DB_USER / SUITE_DB_PASSW   (compose/entrypoint names)
 *   3. DATABASE_URL (mysql://user:pass@host:port/db)
 *   4. DB_HOST / DB_PORT / DB_NAME(or DB_DATABASE) / DB_USER / DB_PASSWORD
 * --check-config prints the chosen source + host/db/user (never the
 * password) and exits before connecting.
 */

/* ------------------------------------------------------------------ */
/* Dashlet definition                                                  */
/* ------------------------------------------------------------------ */

/** Options for the seeded My Open Cases dashlet. See ASSUMED FILTER. */
function advocaseMyCasesDashletOptions(): array
{
    return [
        'filters' => [
            'status' => ['Open_New', 'Open_Assigned', 'Open_Pending Input'],
        ],
        'title' => 'My Open Cases',
        'myItemsOnly' => 'true', // string, as the dashlet cog saves it
        'displayRows' => '10',
        'displayColumns' => [
            'date_entered',            // Date Created
            'name',                    // Subject
            'advocase_case_city_c',    // City for Case
            'advocase_case_region_c',  // Region for Case
        ],
        'hideColumns' => [
            'case_number', 'priority', 'status', 'account_name',
            'resolution', 'date_modified', 'created_by',
            'assigned_user_name',
        ],
    ];
}

function advocaseMyCasesDashlet(): array
{
    return [
        'className' => 'MyCasesDashlet',
        'module' => 'Cases',
        'fileLocation' => 'modules/Cases/Dashlets/MyCasesDashlet/MyCasesDashlet.php',
        'options' => advocaseMyCasesDashletOptions(),
    ];
}

function advocaseActivityStreamDashlet(): array
{
    return [
        'className' => 'SugarFeedDashlet',
        'module' => 'SugarFeed',
        'fileLocation' => 'modules/SugarFeed/Dashlets/SugarFeedDashlet/SugarFeedDashlet.php',
        'options' => [
            'title' => 'My Activity Stream',
        ],
    ];
}

/** Exact prod layout, used only by --force. */
function advocaseDefaultHomePrefs(): array
{
    $casesId = advocaseGuid();
    $streamId = advocaseGuid();
    return [
        'dashlets' => [
            $casesId => advocaseMyCasesDashlet(),
            $streamId => advocaseActivityStreamDashlet(),
        ],
        'pages' => [
            [
                'columns' => [
                    ['width' => '60%', 'dashlets' => [$casesId]],
                    ['width' => '40%', 'dashlets' => [$streamId]],
                ],
                'numColumns' => '2',
                'pageTitleLabel' => 'LBL_HOME_PAGE_1_NAME',
            ],
        ],
    ];
}

function advocaseGuid(): string
{
    $b = random_bytes(16);
    $b[6] = chr((ord($b[6]) & 0x0f) | 0x40); // version 4
    $b[8] = chr((ord($b[8]) & 0x3f) | 0x80); // variant
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

function homePrefsHasMyCasesDashlet(array $prefs): bool
{
    foreach (($prefs['dashlets'] ?? []) as $dashlet) {
        if (is_array($dashlet) && ($dashlet['className'] ?? null) === 'MyCasesDashlet') {
            return true;
        }
    }
    return false;
}

/**
 * Add My Open Cases to page 1 / column 0, preserving everything else.
 * Returns [newPrefs, changed, reason]. Defensive about partially
 * formed pages/columns so a hand-edited preference row is repaired
 * minimally instead of discarded.
 */
function homePrefsAddMyCasesDashlet(array $prefs): array
{
    // Migrate broken pre-fix prefs (class CasesDashlet does not exist
    // in stock 8.10.4, dashlet rendered blank) to MyCasesDashlet.
    $migrated = false;
    foreach (($prefs['dashlets'] ?? []) as $id => $dashlet) {
        if (is_array($dashlet) && ($dashlet['className'] ?? null) === 'CasesDashlet') {
            $prefs['dashlets'][$id]['className'] = 'MyCasesDashlet';
            $prefs['dashlets'][$id]['fileLocation'] =
                'modules/Cases/Dashlets/MyCasesDashlet/MyCasesDashlet.php';
            $migrated = true;
        }
    }
    if ($migrated) {
        return [$prefs, true, 'migrated CasesDashlet to MyCasesDashlet'];
    }
    if (homePrefsHasMyCasesDashlet($prefs)) {
        return [$prefs, false, 'already has MyCasesDashlet'];
    }
    if (!isset($prefs['dashlets']) || !is_array($prefs['dashlets'])) {
        $prefs['dashlets'] = [];
    }
    if (!isset($prefs['pages']) || !is_array($prefs['pages']) || $prefs['pages'] === []) {
        $prefs['pages'] = [[
            'columns' => [
                ['width' => '60%', 'dashlets' => []],
                ['width' => '40%', 'dashlets' => []],
            ],
            'numColumns' => '2',
            'pageTitleLabel' => 'LBL_HOME_PAGE_1_NAME',
        ]];
    }
    $firstPage = array_key_first($prefs['pages']);
    if (!isset($prefs['pages'][$firstPage]['columns'])
        || !is_array($prefs['pages'][$firstPage]['columns'])
        || $prefs['pages'][$firstPage]['columns'] === []) {
        $prefs['pages'][$firstPage]['columns'] = [
            ['width' => '60%', 'dashlets' => []],
            ['width' => '40%', 'dashlets' => []],
        ];
    }
    $firstColumn = array_key_first($prefs['pages'][$firstPage]['columns']);
    if (!isset($prefs['pages'][$firstPage]['columns'][$firstColumn]['dashlets'])
        || !is_array($prefs['pages'][$firstPage]['columns'][$firstColumn]['dashlets'])) {
        $prefs['pages'][$firstPage]['columns'][$firstColumn]['dashlets'] = [];
    }

    $guid = advocaseGuid();
    $prefs['dashlets'][$guid] = advocaseMyCasesDashlet();
    array_unshift(
        $prefs['pages'][$firstPage]['columns'][$firstColumn]['dashlets'],
        $guid
    );
    return [$prefs, true, 'added My Open Cases to page 1, column 0'];
}

/* ------------------------------------------------------------------ */
/* user_preferences contents codec (preserve the row's own format)     */
/* ------------------------------------------------------------------ */

/**
 * Decode contents. Stock format is base64(serialize(array)); accept
 * base64(JSON) and raw variants too, and remember which one it was so
 * the row is written back in exactly the format it was read in.
 * Returns [prefsArray|null, format] where format is
 * 'b64-serialize' | 'b64-json' | 'serialize' | 'json' | null.
 */
function decodeHomePrefs(?string $contents): array
{
    if ($contents === null || trim($contents) === '') {
        return [null, null];
    }
    $candidates = [];
    $decoded = base64_decode(trim($contents), true);
    if ($decoded !== false && $decoded !== '') {
        $candidates[] = [$decoded, 'b64-'];
    }
    $candidates[] = [trim($contents), ''];
    foreach ($candidates as [$raw, $prefix]) {
        $value = @unserialize($raw, ['allowed_classes' => false]);
        if (is_array($value)) {
            return [$value, $prefix . 'serialize'];
        }
        $value = json_decode($raw, true);
        if (is_array($value)) {
            return [$value, $prefix . 'json'];
        }
    }
    return [null, null];
}

function encodeHomePrefs(array $prefs, ?string $format): string
{
    switch ($format) {
        case 'b64-json':
            return base64_encode(json_encode($prefs));
        case 'json':
            return json_encode($prefs);
        case 'serialize':
            return serialize($prefs);
        case 'b64-serialize':
        default:
            return base64_encode(serialize($prefs));
    }
}

/* ------------------------------------------------------------------ */
/* DB credentials (same resolution as seed-advocase-nav.php)           */
/* ------------------------------------------------------------------ */

/** Return [host, port, name, user, pass] or null if any part missing. */
function completeDbConfig($host, $port, $name, $user, $pass)
{
    if (!$host || !$name || !$user || $pass === false || $pass === null || $pass === '') {
        return null;
    }
    return [(string) $host, (string) ($port ?: '3306'), (string) $name, (string) $user, (string) $pass];
}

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

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function seedAdvocaseDashboardMain(array $argv): int
{
    $force = in_array('--force', $argv, true);
    $dryRun = in_array('--dry-run', $argv, true);
    $checkConfig = in_array('--check-config', $argv, true);
    if (in_array('--help', $argv, true) || in_array('-h', $argv, true)) {
        echo "Usage: php seed-advocase-dashboard.php [--dry-run] [--force] [--check-config]\n"
            . "  (default)      add My Open Cases to users whose Home dashboard lacks it;\n"
            . "                 users with MyCasesDashlet or no Home row are untouched\n"
            . "  --force        reset every user to My Open Cases + My Activity Stream\n"
            . "  --dry-run      report only, write nothing\n"
            . "  --check-config print DB config source/target (no password), then exit\n";
        return 0;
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
        return 1;
    }

    [[$host, $port, $name, $user, $pass], $source] = $resolved;

    if ($checkConfig) {
        echo "DB config source: {$source}\n";
        echo "DB target: {$user}@{$host}:{$port}/{$name} (password present, not shown)\n";
        return 0;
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
        return 1;
    }

    // Which optional user_preferences columns exist (for --force inserts
    // and date_modified stamps). Never assume beyond id/category/
    // contents/assigned_user_id/deleted.
    $prefColumns = [];
    foreach ($pdo->query('SHOW COLUMNS FROM user_preferences') as $col) {
        $prefColumns[strtolower($col['Field'])] = true;
    }
    $hasCacheRebuild = (bool) $pdo
        ->query("SHOW TABLES LIKE 'cache_rebuild'")->fetchColumn();

    $users = $pdo->query(
        'SELECT id, user_name FROM users WHERE deleted = 0 ORDER BY user_name'
    )->fetchAll(PDO::FETCH_ASSOC);

    $rowsByUser = [];
    $stmt = $pdo->query(
        "SELECT id, assigned_user_id, contents FROM user_preferences
          WHERE category = 'Home' AND deleted = 0"
    );
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $rowsByUser[$row['assigned_user_id']][] = $row;
    }

    $counts = ['added' => 0, 'already' => 0, 'no-row' => 0,
               'unreadable' => 0, 'reset' => 0];
    $changedUserIds = [];
    $now = gmdate('Y-m-d H:i:s');

    $updateSql = 'UPDATE user_preferences SET contents = ?'
        . (isset($prefColumns['date_modified']) ? ', date_modified = ?' : '')
        . ' WHERE id = ?';
    $update = $pdo->prepare($updateSql);

    foreach ($users as $u) {
        $uid = $u['id'];
        $label = $u['user_name'] ?: $uid;
        $rows = $rowsByUser[$uid] ?? [];
        if (count($rows) > 1) {
            echo "WARN {$label}: " . count($rows)
                . " Home preference rows; using the first"
                . ($force ? ', soft-deleting the rest' : ', leaving the rest') . "\n";
        }

        if ($force) {
            $contents = encodeHomePrefs(advocaseDefaultHomePrefs(), 'b64-serialize');
            $counts['reset']++;
            $changedUserIds[] = $uid;
            echo ($dryRun ? 'Dry run: would reset ' : 'Reset ')
                . "{$label} to My Open Cases + My Activity Stream\n";
            if ($dryRun) {
                continue;
            }
            if ($rows === []) {
                $fields = ['id' => advocaseGuid(), 'category' => 'Home',
                           'contents' => $contents, 'assigned_user_id' => $uid,
                           'deleted' => 0];
                if (isset($prefColumns['date_entered'])) {
                    $fields['date_entered'] = $now;
                }
                if (isset($prefColumns['date_modified'])) {
                    $fields['date_modified'] = $now;
                }
                $cols = implode(', ', array_keys($fields));
                $marks = implode(', ', array_fill(0, count($fields), '?'));
                $pdo->prepare("INSERT INTO user_preferences ({$cols}) VALUES ({$marks})")
                    ->execute(array_values($fields));
            } else {
                $params = isset($prefColumns['date_modified'])
                    ? [$contents, $now, $rows[0]['id']]
                    : [$contents, $rows[0]['id']];
                $update->execute($params);
                for ($i = 1; $i < count($rows); $i++) {
                    $pdo->prepare('UPDATE user_preferences SET deleted = 1 WHERE id = ?')
                        ->execute([$rows[$i]['id']]);
                }
            }
            continue;
        }

        if ($rows === []) {
            $counts['no-row']++;
            echo "Skip {$label}: no Home row yet — Advocase default applies "
                . "on first Home visit (custom/modules/Home/dashlets.php)\n";
            continue;
        }

        [$prefs, $format] = decodeHomePrefs($rows[0]['contents']);
        if ($prefs === null) {
            $counts['unreadable']++;
            echo "WARN {$label}: Home contents unreadable — left untouched "
                . "(inspect manually; --force would replace it)\n";
            continue;
        }

        [$newPrefs, $changed, $reason] = homePrefsAddMyCasesDashlet($prefs);
        if (!$changed) {
            $counts['already']++;
            echo "Skip {$label}: {$reason} — leaving untouched\n";
            continue;
        }
        $counts['added']++;
        $changedUserIds[] = $uid;
        echo ($dryRun ? 'Dry run: would add ' : 'Added ')
            . "My Open Cases for {$label} ({$reason})\n";
        if (!$dryRun) {
            $contents = encodeHomePrefs($newPrefs, $format);
            $params = isset($prefColumns['date_modified'])
                ? [$contents, $now, $rows[0]['id']]
                : [$contents, $rows[0]['id']];
            $update->execute($params);
        }
    }

    // Queue per-user preference-cache invalidation for changed users
    // (direct SQL bypasses the save path that normally does this).
    if ($changedUserIds !== []) {
        if (!$hasCacheRebuild) {
            echo "WARN cache_rebuild table not found — changed users may need "
                . "to log out/in (or an Apache/APCu clear) to see the dashlet\n";
        } elseif ($dryRun) {
            echo 'Dry run: would queue preference-cache invalidation for '
                . count($changedUserIds) . " user(s)\n";
        } else {
            $del = $pdo->prepare('DELETE FROM cache_rebuild WHERE cache_key = ?');
            $ins = $pdo->prepare(
                'INSERT INTO cache_rebuild (cache_key, rebuild) VALUES (?, 1)'
            );
            foreach ($changedUserIds as $uid) {
                $key = 'app-metadata-user-preferences-' . $uid;
                $del->execute([$key]); // cache_rebuild has no unique key; dedupe
                $ins->execute([$key]);
            }
            echo 'Queued preference-cache invalidation for '
                . count($changedUserIds)
                . " user(s) (applies on each user's next page load; "
                . "log out/in if Home still looks stock)\n";
        }
    }

    echo 'Summary: ' . count($users) . ' user(s); '
        . ($force
            ? "{$counts['reset']} reset"
            : "{$counts['added']} added, {$counts['already']} already had it, "
              . "{$counts['no-row']} no Home row (default applies), "
              . "{$counts['unreadable']} unreadable")
        . ($dryRun ? ' [dry run — nothing written]' : '') . "\n";
    if (!$force) {
        echo "Users/admins can move, reconfigure or remove the dashlet; "
            . "re-running this seed will not revert them.\n";
    }
    return $counts['unreadable'] > 0 && !$force ? 2 : 0;
}

// Run only when executed directly, so the pure helpers above can be
// included by a test harness without touching a database.
if (isset($argv[0]) && realpath($argv[0]) === __FILE__) {
    exit(seedAdvocaseDashboardMain($argv));
}
