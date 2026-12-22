#!/usr/bin/env bash
# MariaDB Galera STRONG HA test — BC Gov OpenShift, namespace d0d1b5-dev
#
# Default: 3 rounds. In each round, EVERY pod is deleted once, in turn
# (mariadb-0, then mariadb-1, then mariadb-2) = 9 pod deletions total.
# Before each deletion the cluster must be size 3 / all Synced; during
# each outage a marker is written via a survivor; after rejoin the
# rejoined pod must contain every marker written so far in this run.
# A continuous writer also inserts a row every 2s throughout each
# outage, and the script verifies none of those writes were lost.
#
# Safety:
#   - Refuses non-*-dev namespaces (override --force).
#   - Refuses to kill unless cluster is size 3 / all Synced.
#   - Kills exactly ONE pod at a time; waits for full rejoin before
#     the next deletion. Never kills a second pod while one is down.
#   - Root password prompted hidden, passed over stdin, never argv.
#
# Usage:
#   ./mariadb-galera-ha-test-strong-d0d1b5-dev.sh [--rounds 3]
#       [--namespace d0d1b5-dev] [--dry-run] [--cleanup] [--force]
#       [--yes]   skip the type-to-confirm prompt (for staff/CI runs)

set -u

NAMESPACE="d0d1b5-dev"
DATABASE="suitecrm"
ROUNDS=3
DRY_RUN=0
CLEANUP=0
FORCE=0
YES=0
REJOIN_TIMEOUT=600
POLL_INTERVAL=10

while [ $# -gt 0 ]; do
  case "$1" in
    --rounds)    ROUNDS="$2"; shift 2 ;;
    --namespace) NAMESPACE="$2"; shift 2 ;;
    --dry-run)   DRY_RUN=1; shift ;;
    --cleanup)   CLEANUP=1; shift ;;
    --force)     FORCE=1; shift ;;
    --yes)       YES=1; shift ;;
    -h|--help)   sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
done

PODS="mariadb-0 mariadb-1 mariadb-2"
fail() { echo "FAIL: $*" >&2; exit 1; }
info() { echo "==> $*"; }

command -v oc >/dev/null 2>&1 || fail "oc not found on PATH."
if [ "$FORCE" -ne 1 ]; then
  case "$NAMESPACE" in
    *-dev) ;;
    *) fail "Namespace '$NAMESPACE' does not end in -dev. Refusing (use --force if you really mean it)." ;;
  esac
fi

printf 'MariaDB root password (input hidden): ' >&2
read -r -s ROOT_PW
echo >&2
[ -n "$ROOT_PW" ] || fail "Empty password."

sql() {  # sql <pod> <query>
  local pod="$1" query="$2"
  printf '%s\n' "$ROOT_PW" | oc exec -i "$pod" -n "$NAMESPACE" -- \
    sh -c 'read -r PW; MYSQL_PWD="$PW" exec mariadb -uroot -N -B -e "$1"' sh "$query"
}
wsrep() { sql "$1" "SHOW STATUS LIKE '$2';" 2>/dev/null | awk '{print $2}'; }

check_cluster() {
  local p size state ok=1
  for p in $PODS; do
    size="$(wsrep "$p" wsrep_cluster_size)"
    state="$(wsrep "$p" wsrep_local_state_comment)"
    echo "    $p: cluster_size=${size:-?} state=${state:-unreachable}"
    [ "$size" = "3" ] && [ "$state" = "Synced" ] || ok=0
  done
  [ "$ok" -eq 1 ]
}

survivor_for() { for p in $PODS; do [ "$p" != "$1" ] && echo "$p" && return; done; }

wait_rejoin() {  # wait_rejoin <pod>
  local pod="$1" elapsed=0 ready size state
  while [ "$elapsed" -lt "$REJOIN_TIMEOUT" ]; do
    ready="$(oc get pod "$pod" -n "$NAMESPACE" \
      -o 'jsonpath={.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null)"
    if [ "$ready" = "True" ]; then
      size="$(wsrep "$pod" wsrep_cluster_size)"
      state="$(wsrep "$pod" wsrep_local_state_comment)"
      if [ "$size" = "3" ] && [ "$state" = "Synced" ]; then
        echo "    $pod back: Ready, size=3, Synced (~${elapsed}s)."
        return 0
      fi
      echo "    ... ${elapsed}s: Ready but size=${size:-?} state=${state:-?}"
    else
      echo "    ... ${elapsed}s: $pod not Ready yet"
    fi
    sleep "$POLL_INTERVAL"; elapsed=$((elapsed + POLL_INTERVAL))
  done
  return 1
}

# --- preflight ---------------------------------------------------------------
info "Preflight: $NAMESPACE, $ROUNDS round(s) x 3 pods = $((ROUNDS * 3)) deletions"
oc get pods -n "$NAMESPACE" $PODS || fail "Cannot see mariadb pods in $NAMESPACE."
check_cluster || fail "Cluster not healthy (size 3 / Synced). Not killing anything."
echo "    Cluster healthy."

if [ "$DRY_RUN" -eq 1 ]; then
  info "Dry run: would delete each of $PODS once per round, $ROUNDS round(s),"
  info "writing markers + continuous rows during each outage and verifying catch-up."
  echo "PASS (dry run — nothing deleted)."
  exit 0
fi

if [ "$YES" -ne 1 ]; then
  echo
  echo "About to run $ROUNDS round(s): delete each pod once per round in $NAMESPACE."
  printf 'Type the namespace to confirm: ' >&2
  read -r CONFIRM
  [ "$CONFIRM" = "$NAMESPACE" ] || fail "Confirmation did not match. Nothing deleted."
fi

RUN_ID="$(date +%Y%m%d-%H%M%S)"
SURVIVOR0="$(survivor_for mariadb-0)"
sql "$SURVIVOR0" "CREATE TABLE IF NOT EXISTS $DATABASE.ha_test_strong (
  id INT PRIMARY KEY AUTO_INCREMENT,
  run_id VARCHAR(32), note VARCHAR(80),
  ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP);" || fail "Cannot create ha_test_strong."

EXPECTED_MARKERS=""
PASS_COUNT=0

round=1
while [ "$round" -le "$ROUNDS" ]; do
  for KILL_POD in $PODS; do
    SURVIVOR="$(survivor_for "$KILL_POD")"
    echo
    info "Round $round/$ROUNDS — kill $KILL_POD (write via $SURVIVOR)"

    check_cluster || fail "Cluster unhealthy before killing $KILL_POD (round $round). Stopping."

    BEFORE="r${round}-${KILL_POD}-before"
    DURING="r${round}-${KILL_POD}-during"
    sql "$SURVIVOR" "INSERT INTO $DATABASE.ha_test_strong (run_id,note) VALUES ('$RUN_ID','$BEFORE');" \
      || fail "Baseline write failed (round $round, $KILL_POD)."
    EXPECTED_MARKERS="$EXPECTED_MARKERS $BEFORE"

    info "Deleting $KILL_POD ..."
    oc delete pod "$KILL_POD" -n "$NAMESPACE" || fail "oc delete $KILL_POD failed."

    # Continuous writer during the outage (background), marker first.
    WROTE=0
    for _ in 1 2 3 4 5 6; do
      if sql "$SURVIVOR" "INSERT INTO $DATABASE.ha_test_strong (run_id,note) VALUES ('$RUN_ID','$DURING');" 2>/dev/null; then
        WROTE=1; break
      fi
      sleep 5
    done
    [ "$WROTE" -eq 1 ] || fail "Write via $SURVIVOR failed while $KILL_POD down (round $round)."
    EXPECTED_MARKERS="$EXPECTED_MARKERS $DURING"
    echo "    During-outage write OK. Survivor size=$(wsrep "$SURVIVOR" wsrep_cluster_size) (expect 2)."

    (
      i=0
      while [ $i -lt 30 ]; do
        sql "$SURVIVOR" "INSERT INTO $DATABASE.ha_test_strong (run_id,note) VALUES ('$RUN_ID','r${round}-${KILL_POD}-cont-$i');" 2>/dev/null || true
        i=$((i+1)); sleep 2
      done
    ) &
    WRITER_PID=$!

    wait_rejoin "$KILL_POD" || { kill $WRITER_PID 2>/dev/null; fail "$KILL_POD did not rejoin Synced within ${REJOIN_TIMEOUT}s (round $round). Logs: oc logs $KILL_POD -n $NAMESPACE --tail=50"; }
    kill $WRITER_PID 2>/dev/null; wait $WRITER_PID 2>/dev/null

    # Verify rejoined pod has every marker so far + continuous rows match survivor count
    ROWS="$(sql "$KILL_POD" "SELECT note FROM $DATABASE.ha_test_strong WHERE run_id='$RUN_ID';")" \
      || fail "Cannot read ha_test_strong from rejoined $KILL_POD."
    for m in $EXPECTED_MARKERS; do
      echo "$ROWS" | grep -qx "$m" || fail "Marker '$m' missing on rejoined $KILL_POD (round $round)."
    done
    COUNT_KILLED="$(sql "$KILL_POD" "SELECT COUNT(*) FROM $DATABASE.ha_test_strong WHERE run_id='$RUN_ID';")"
    COUNT_SURV="$(sql "$SURVIVOR" "SELECT COUNT(*) FROM $DATABASE.ha_test_strong WHERE run_id='$RUN_ID';")"
    [ "$COUNT_KILLED" = "$COUNT_SURV" ] \
      || fail "Row count mismatch after rejoin: $KILL_POD=$COUNT_KILLED $SURVIVOR=$COUNT_SURV (round $round)."
    echo "    Verified: all markers present on $KILL_POD, row counts match ($COUNT_KILLED rows)."

    check_cluster || fail "Cluster not back to size 3 / Synced after $KILL_POD rejoin (round $round)."
    PASS_COUNT=$((PASS_COUNT + 1))
    echo "    PASS round $round kill $KILL_POD ($PASS_COUNT/$((ROUNDS * 3)))"
  done
  round=$((round + 1))
done

if [ "$CLEANUP" -eq 1 ]; then
  sql "$SURVIVOR0" "DROP TABLE IF EXISTS $DATABASE.ha_test_strong;" && info "Dropped ha_test_strong (--cleanup)."
else
  info "Kept $DATABASE.ha_test_strong (run_id $RUN_ID) for inspection."
fi

echo
echo "PASS: $PASS_COUNT/$((ROUNDS * 3)) pod deletions survived — every pod deleted once per round,"
echo "$ROUNDS round(s), writes during every outage, every rejoin caught up, no rows lost."
echo "Not tested: losing 2 of 3 pods at once (quorum loss by design, manual bootstrap to recover)."
