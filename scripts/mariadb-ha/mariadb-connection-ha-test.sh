#!/usr/bin/env bash
# MariaDB Galera CONNECTION test — BC Gov OpenShift, d0d1b5-dev
#
# Simulates an application (e.g. SuiteCRM) connected to the database
# while nodes are patched: pods are deleted one at a time (like a
# node drain), each time waiting for full rejoin before the next.
#
# Two client behaviours are measured:
#   A) PERSISTENT connection: one long-lived mariadb session through
#      the Service, inserting a heartbeat row every 2s. When the pod
#      holding that connection is deleted, the session WILL drop —
#      the test measures how long until a reconnect succeeds and
#      writes resume. This is what a connection pool sees.
#   B) RECONNECTING writer: a fresh connection per insert, retrying
#      on failure. Measures write failures and max gap — what an app
#      with retry/pool validation sees.
#
# Pass criteria: writer B loses no more than a few seconds per pod
# deletion; writer A reconnects and resumes; final row counts in the
# DB match the number of successful writes each writer reported.
#
# Safety: dev namespaces only (--force to override), one pod down at
# a time, cluster must be size 3 / Synced before each deletion,
# password prompted hidden and passed over stdin.
#
# Usage:
#   ./mariadb-connection-ha-test.sh [--rounds 1]
#       [--namespace d0d1b5-dev] [--cleanup] [--yes] [--dry-run]

set -u

NAMESPACE="d0d1b5-dev"
DATABASE="suitecrm"
ROUNDS=1
CLEANUP=0
FORCE=0
YES=0
DRY_RUN=0
REJOIN_TIMEOUT=600
POLL_INTERVAL=10
PODS="mariadb-0 mariadb-1 mariadb-2"
SERVICE="mariadb"

while [ $# -gt 0 ]; do
  case "$1" in
    --rounds)    ROUNDS="$2"; shift 2 ;;
    --namespace) NAMESPACE="$2"; shift 2 ;;
    --cleanup)   CLEANUP=1; shift ;;
    --force)     FORCE=1; shift ;;
    --yes)       YES=1; shift ;;
    --dry-run)   DRY_RUN=1; shift ;;
    -h|--help)   sed -n '2,34p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
done

fail() { echo "FAIL: $*" >&2; exit 1; }
info() { echo "==> $*"; }
now()  { date +%s; }
ts()   { date '+%H:%M:%S'; }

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

wait_rejoin() {
  local pod="$1" elapsed=0 ready size state
  while [ "$elapsed" -lt "$REJOIN_TIMEOUT" ]; do
    ready="$(oc get pod "$pod" -n "$NAMESPACE" \
      -o 'jsonpath={.status.conditions[?(@.type=="Ready")].status}' 2>/dev/null)"
    if [ "$ready" = "True" ]; then
      size="$(wsrep "$pod" wsrep_cluster_size)"
      state="$(wsrep "$pod" wsrep_local_state_comment)"
      [ "$size" = "3" ] && [ "$state" = "Synced" ] && return 0
    fi
    sleep "$POLL_INTERVAL"; elapsed=$((elapsed + POLL_INTERVAL))
  done
  return 1
}

# --- preflight ---------------------------------------------------------------
info "Preflight: $NAMESPACE, $ROUNDS round(s) x 3 pod deletions, clients connected throughout"
oc get pods -n "$NAMESPACE" $PODS || fail "Cannot see mariadb pods in $NAMESPACE."
check_cluster || fail "Cluster not healthy (size 3 / Synced). Not killing anything."
echo "    Cluster healthy."

if [ "$DRY_RUN" -eq 1 ]; then
  echo "PASS (dry run — nothing deleted, no clients started)."
  exit 0
fi
if [ "$YES" -ne 1 ]; then
  echo
  echo "About to delete each pod once per round in $NAMESPACE while test clients write."
  printf 'Type the namespace to confirm: ' >&2
  read -r CONFIRM
  [ "$CONFIRM" = "$NAMESPACE" ] || fail "Confirmation did not match. Nothing deleted."
fi

RUN_ID="$(date +%Y%m%d-%H%M%S)"
WORKDIR="$(mktemp -d)"
LOG_A="$WORKDIR/persistent.log"
LOG_B="$WORKDIR/reconnecting.log"
STOP_FILE="$WORKDIR/stop"
trap 'touch "$STOP_FILE" 2>/dev/null; kill $(jobs -p) 2>/dev/null' EXIT

sql mariadb-0 "CREATE TABLE IF NOT EXISTS $DATABASE.conn_test (
  id INT PRIMARY KEY AUTO_INCREMENT,
  run_id VARCHAR(32), writer VARCHAR(16), seq INT,
  ts TIMESTAMP DEFAULT CURRENT_TIMESTAMP);" || fail "Cannot create conn_test."

# --- Writer A: persistent connection through the Service ---------------------
# Runs inside mariadb-0's pod as a client to the Service (so the
# connection lands on a random Galera pod, like an app's would).
# If mariadb-0 itself is deleted, the client dies with it and the
# supervisor below restarts it from mariadb-1 — also realistic.
writer_a() {
  local seq=0 host_pod=mariadb-0
  echo 0 >"$WORKDIR/a.seq"
  while [ ! -f "$STOP_FILE" ]; do
    echo "$(ts) A: connecting via $host_pod -> service $SERVICE" >>"$LOG_A"
    # Feed heartbeats into one long-lived session; first line is password.
    {
      printf '%s\n' "$ROOT_PW"
      while [ ! -f "$STOP_FILE" ]; do
        seq=$(( $(cat "$WORKDIR/a.seq") + 1 )); echo "$seq" >"$WORKDIR/a.seq"
        echo "INSERT INTO $DATABASE.conn_test (run_id,writer,seq) VALUES ('$RUN_ID','persistent',$seq);"
        echo "SELECT 'A-OK $seq';"
        sleep 2
      done
    } | oc exec -i "$host_pod" -n "$NAMESPACE" -- \
        sh -c 'read -r PW; MYSQL_PWD="$PW" exec mariadb -uroot -h "$1" -N -B --unbuffered' sh "$SERVICE" \
        >>"$LOG_A" 2>&1
    echo "$(ts) A: connection dropped (exit $?), reconnecting in 2s" >>"$LOG_A"
    # Alternate client host pod so a deleted host doesn't stall us.
    [ "$host_pod" = "mariadb-0" ] && host_pod=mariadb-1 || host_pod=mariadb-0
    sleep 2
  done
}

# --- Writer B: fresh connection per insert, with retry -----------------------
writer_b() {
  local seq=0 ok=0 fail_count=0 last_ok gap max_gap=0
  last_ok="$(now)"
  while [ ! -f "$STOP_FILE" ]; do
    seq=$((seq + 1))
    if sql mariadb-1 "INSERT INTO $DATABASE.conn_test (run_id,writer,seq) VALUES ('$RUN_ID','reconnect',$seq);" 2>/dev/null \
       || sql mariadb-2 "INSERT INTO $DATABASE.conn_test (run_id,writer,seq) VALUES ('$RUN_ID','reconnect',$seq);" 2>/dev/null \
       || sql mariadb-0 "INSERT INTO $DATABASE.conn_test (run_id,writer,seq) VALUES ('$RUN_ID','reconnect',$seq);" 2>/dev/null; then
      ok=$((ok + 1))
      gap=$(( $(now) - last_ok ))
      [ "$gap" -gt "$max_gap" ] && max_gap=$gap
      last_ok="$(now)"
      echo "$(ts) B: write $seq ok" >>"$LOG_B"
    else
      fail_count=$((fail_count + 1))
      echo "$(ts) B: write $seq FAILED on all pods" >>"$LOG_B"
    fi
    echo "ok=$ok fail=$fail_count max_gap=${max_gap}s" >"$WORKDIR/b.stats"
    sleep 1
  done
}

info "Starting writers A (persistent) and B (reconnecting), run_id $RUN_ID"
writer_a & PID_A=$!
writer_b & PID_B=$!
# Wait up to 30s for writer A: check DB rows (client output can buffer)
A_UP=0
for _ in $(seq 1 15); do
  sleep 2
  N="$(sql mariadb-0 "SELECT COUNT(*) FROM $DATABASE.conn_test WHERE run_id='$RUN_ID' AND writer='persistent';" 2>/dev/null || echo 0)"
  [ "${N:-0}" -gt 0 ] 2>/dev/null && { A_UP=1; break; }
done
[ "$A_UP" -eq 1 ] || { tail -10 "$LOG_A"; fail "Persistent writer never wrote a row. Check service name/password (log above)."; }
echo "    Both writers writing. Baseline 10s..."
sleep 10

# --- delete each pod in turn --------------------------------------------------
round=1
while [ "$round" -le "$ROUNDS" ]; do
  for KILL_POD in $PODS; do
    echo
    info "[$(ts)] Round $round/$ROUNDS — deleting $KILL_POD (simulating node drain)"
    check_cluster || fail "Cluster unhealthy before deleting $KILL_POD. Stopping writers."
    oc delete pod "$KILL_POD" -n "$NAMESPACE" || fail "oc delete $KILL_POD failed."
    info "[$(ts)] Waiting for $KILL_POD to rejoin Synced (writers keep running)..."
    wait_rejoin "$KILL_POD" || fail "$KILL_POD did not rejoin within ${REJOIN_TIMEOUT}s."
    info "[$(ts)] $KILL_POD rejoined. Writer B so far: $(cat "$WORKDIR/b.stats" 2>/dev/null)"
    grep "A: connection dropped" "$LOG_A" | tail -1 || true
    sleep 5
  done
  round=$((round + 1))
done

# --- stop writers and verify --------------------------------------------------
info "Stopping writers..."
touch "$STOP_FILE"
sleep 4
kill $PID_A $PID_B 2>/dev/null
wait $PID_A $PID_B 2>/dev/null
trap - EXIT

echo
echo "--- Writer A (persistent connection) ---"
grep -E "A: connecting|A: connection dropped" "$LOG_A" || true
A_OK="$(grep -c 'A-OK' "$LOG_A" || true)"
A_DROPS="$(grep -c 'connection dropped' "$LOG_A" || true)"
echo "    Heartbeats acknowledged: $A_OK, connection drops: $A_DROPS"

echo "--- Writer B (reconnecting) ---"
cat "$WORKDIR/b.stats" 2>/dev/null || echo "    no stats"
grep "FAILED" "$LOG_B" || echo "    No failed writes."

echo "--- Database verification (from mariadb-0) ---"
sleep 3
sql mariadb-0 "SELECT writer, COUNT(*) AS rows_in_db, MIN(seq), MAX(seq)
               FROM $DATABASE.conn_test WHERE run_id='$RUN_ID' GROUP BY writer;" \
  || fail "Verification query failed."
check_cluster || fail "Cluster not back to size 3 / Synced at end."

if [ "$CLEANUP" -eq 1 ]; then
  sql mariadb-0 "DROP TABLE IF EXISTS $DATABASE.conn_test;" && info "Dropped conn_test (--cleanup)."
else
  info "Kept $DATABASE.conn_test (run_id $RUN_ID). Logs: $LOG_A $LOG_B"
fi

echo
echo "PASS criteria check:"
echo "  - Writer B max_gap should be seconds, not minutes, per pod deletion."
echo "  - Writer A drops are EXPECTED when its pod is drained; what matters"
echo "    is it reconnected and heartbeats resumed each time."
echo "  - rows_in_db should match acknowledged writes (A-OK count / B ok count),"
echo "    allowing a row or two in flight at stop time."
