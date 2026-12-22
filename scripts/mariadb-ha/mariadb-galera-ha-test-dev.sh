#!/usr/bin/env bash
# MariaDB Galera HA test — BC Gov OpenShift, namespace d0d1b5-dev
#
# What it proves:
#   1. Cluster is healthy (3 nodes, all Synced) before the test.
#   2. A write succeeds on a survivor while one pod is down (quorum 2/3).
#   3. The killed pod rejoins (IST/SST), returns to Synced, and has the
#      row that was written during its absence.
#
# Safety:
#   - Refuses to run against a namespace that does not end in -dev
#     (override with --force, at your own risk).
#   - Refuses to kill a pod unless the cluster reports size 3 / Synced.
#   - Kills exactly ONE pod. Never kills a second one.
#   - Root password is prompted for (hidden), passed to the pod over
#     stdin, and never printed or put on a command line.
#
# Usage:
#   ./mariadb-galera-ha-test-d0d1b5-dev.sh [--pod mariadb-0]
#                                          [--namespace d0d1b5-dev]
#                                          [--dry-run] [--cleanup] [--force]
#
#   --dry-run   Preflight checks only; do not delete anything.
#   --cleanup   Drop the ha_test table at the end (default: keep it,
#               so you can inspect the markers yourself).

set -u

NAMESPACE="d0d1b5-dev"
KILL_POD="mariadb-0"
DATABASE="suitecrm"
DRY_RUN=0
CLEANUP=0
FORCE=0
REJOIN_TIMEOUT=600   # seconds to wait for the killed pod to return Synced
POLL_INTERVAL=10

while [ $# -gt 0 ]; do
  case "$1" in
    --pod)       KILL_POD="$2"; shift 2 ;;
    --namespace) NAMESPACE="$2"; shift 2 ;;
    --dry-run)   DRY_RUN=1; shift ;;
    --cleanup)   CLEANUP=1; shift ;;
    --force)     FORCE=1; shift ;;
    -h|--help)
      sed -n '2,32p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
done

PODS="mariadb-0 mariadb-1 mariadb-2"
case " $PODS " in
  *" $KILL_POD "*) ;;
  *) echo "ERROR: --pod must be one of: $PODS" >&2; exit 2 ;;
esac
# First survivor = first pod that is not the one being killed.
SURVIVOR=""
for p in $PODS; do [ "$p" != "$KILL_POD" ] && SURVIVOR="$p" && break; done

fail() { echo "FAIL: $*" >&2; exit 1; }
info() { echo "==> $*"; }

command -v oc >/dev/null 2>&1 || fail "oc not found on PATH. Log in first (OpenShift console -> Copy login command)."

if [ "$FORCE" -ne 1 ]; then
  case "$NAMESPACE" in
    *-dev) ;;
    *) fail "Namespace '$NAMESPACE' does not end in -dev. Refusing (use --force if you really mean it)." ;;
  esac
fi

# --- password (hidden prompt, stdin only) -----------------------------------
printf 'MariaDB root password (input hidden): ' >&2
read -r -s ROOT_PW
echo >&2
[ -n "$ROOT_PW" ] || fail "Empty password."

# Run SQL on a pod as root. Password goes over stdin, never argv.
# Usage: sql <pod> <sql>   -> tab-separated, no headers
sql() {
  local pod="$1" query="$2"
  printf '%s\n' "$ROOT_PW" | oc exec -i "$pod" -n "$NAMESPACE" -- \
    sh -c 'read -r PW; MYSQL_PWD="$PW" exec mariadb -uroot -N -B -e "$1"' sh "$query"
}

wsrep() {  # wsrep <pod> <variable> -> value or empty
  sql "$1" "SHOW STATUS LIKE '$2';" 2>/dev/null | awk '{print $2}'
}

check_cluster() {  # check_cluster <expected_size>
  local expect="$1" p size state ok=1
  for p in $PODS; do
    size="$(wsrep "$p" wsrep_cluster_size)"
    state="$(wsrep "$p" wsrep_local_state_comment)"
    echo "    $p: cluster_size=${size:-?} state=${state:-unreachable}"
    [ "$size" = "$expect" ] && [ "$state" = "Synced" ] || ok=0
  done
  [ "$ok" -eq 1 ]
}

# --- 1. preflight ------------------------------------------------------------
info "Preflight: namespace $NAMESPACE, pods:"
oc get pods -n "$NAMESPACE" $PODS || fail "Cannot see mariadb pods in $NAMESPACE (logged in? right cluster?)."

info "Checking cluster health (expect size 3, all Synced):"
check_cluster 3 || fail "Cluster is not healthy (size 3 / Synced on all pods). Not killing anything."
echo "    Cluster healthy."

if [ "$DRY_RUN" -eq 1 ]; then
  info "Dry run: would delete $KILL_POD, write via $SURVIVOR during the outage,"
  info "then wait up to ${REJOIN_TIMEOUT}s for $KILL_POD to rejoin Synced and verify markers."
  echo "PASS (dry run — nothing was deleted)."
  exit 0
fi

# --- 2. baseline marker ------------------------------------------------------
RUN_ID="$(date +%Y%m%d-%H%M%S)"
info "Creating ha_test (if needed) and writing 'before-kill' marker (run $RUN_ID):"
sql "$SURVIVOR" "CREATE TABLE IF NOT EXISTS $DATABASE.ha_test (
  id INT PRIMARY KEY AUTO_INCREMENT,
  run_id VARCHAR(32), note VARCHAR(50),
  ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
INSERT INTO $DATABASE.ha_test (run_id, note) VALUES ('$RUN_ID','before-kill');" \
  || fail "Baseline write failed."

# --- 3. confirm + kill one pod ----------------------------------------------
echo
echo "About to DELETE pod $KILL_POD in namespace $NAMESPACE."
echo "The StatefulSet will recreate it; the other two pods keep quorum."
printf 'Type the pod name to confirm: ' >&2
read -r CONFIRM
[ "$CONFIRM" = "$KILL_POD" ] || fail "Confirmation did not match. Nothing deleted."

info "Deleting $KILL_POD ..."
oc delete pod "$KILL_POD" -n "$NAMESPACE" || fail "oc delete failed."

# --- 4. write during the outage ---------------------------------------------
info "Writing 'during-outage' marker via survivor $SURVIVOR:"
# The survivor may take a few seconds to notice the loss; retry briefly.
WROTE=0
for _ in 1 2 3 4 5 6; do
  if sql "$SURVIVOR" "INSERT INTO $DATABASE.ha_test (run_id, note) VALUES ('$RUN_ID','during-outage');" 2>/dev/null; then
    WROTE=1; break
  fi
  sleep 5
done
[ "$WROTE" -eq 1 ] || fail "Write via $SURVIVOR failed while $KILL_POD was down — HA write path broken."
SIZE_NOW="$(wsrep "$SURVIVOR" wsrep_cluster_size)"
echo "    Write succeeded. Survivor reports cluster_size=${SIZE_NOW:-?} (2 while $KILL_POD is out)."

# --- 5. wait for rejoin ------------------------------------------------------
info "Waiting for $KILL_POD to come back Ready + Synced (timeout ${REJOIN_TIMEOUT}s) ..."
ELAPSED=0
while [ "$ELAPSED" -lt "$REJOIN_TIMEOUT" ]; do
  READY="$(oc get pod "$KILL_POD" -n "$NAMESPACE" \
             -o 'jsonpath={.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null)"
  if [ "$READY" = "True" ]; then
    SIZE="$(wsrep "$KILL_POD" wsrep_cluster_size)"
    STATE="$(wsrep "$KILL_POD" wsrep_local_state_comment)"
    if [ "$SIZE" = "3" ] && [ "$STATE" = "Synced" ]; then
      echo "    $KILL_POD back: Ready, cluster_size=3, Synced (after ~${ELAPSED}s)."
      break
    fi
    echo "    ... ${ELAPSED}s: pod Ready but cluster_size=${SIZE:-?} state=${STATE:-?}"
  else
    echo "    ... ${ELAPSED}s: $KILL_POD not Ready yet"
  fi
  sleep "$POLL_INTERVAL"
  ELAPSED=$((ELAPSED + POLL_INTERVAL))
done
[ "$ELAPSED" -lt "$REJOIN_TIMEOUT" ] || fail "$KILL_POD did not return Synced within ${REJOIN_TIMEOUT}s. Check: oc logs $KILL_POD -n $NAMESPACE --tail=50"

# --- 6. verify markers on the rejoined pod ----------------------------------
info "Verifying markers on rejoined $KILL_POD:"
ROWS="$(sql "$KILL_POD" "SELECT note FROM $DATABASE.ha_test WHERE run_id='$RUN_ID' ORDER BY id;")" \
  || fail "Could not read ha_test from $KILL_POD."
echo "$ROWS" | sed 's/^/    /'
echo "$ROWS" | grep -qx 'before-kill'   || fail "'before-kill' marker missing on $KILL_POD."
echo "$ROWS" | grep -qx 'during-outage' || fail "'during-outage' marker missing on $KILL_POD — it did not catch up."

info "Final cluster check:"
check_cluster 3 || fail "Cluster not back to size 3 / Synced on all pods."

if [ "$CLEANUP" -eq 1 ]; then
  sql "$SURVIVOR" "DROP TABLE IF EXISTS $DATABASE.ha_test;" \
    && info "Dropped $DATABASE.ha_test (--cleanup)."
else
  info "Kept $DATABASE.ha_test (run_id $RUN_ID). Drop it with --cleanup next run, or manually."
fi

echo
echo "PASS: write survived one pod down, $KILL_POD rejoined Synced and caught up."
echo "Note: this does NOT test losing 2 of 3 pods — that loses quorum by design"
echo "(survivor goes read-only) and needs a manual bootstrap to recover."
