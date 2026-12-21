#!/usr/bin/env bash
# PDC project addition: run one load scenario and record everything needed for the report.
#
#   load/run_scenarios.sh <run-name> <normal|increased>
#     run-name: e.g. A-hpa-off, B-hpa-on, C-optimised
#
# Output in load/results/<run-name>-<scenario>/ :
#   locust_stats.csv, locust_stats_history.csv, locust_failures.csv, report.html,
#   hpa_pods_watch.log (timestamped `kubectl get hpa,pods`), window.txt (UTC start/end for Grafana)
set -euo pipefail
RUN=${1:?run name}; SCENARIO=${2:?normal|increased}
NS=${NS:-voting}
MK_IP=$(minikube ip)
VOTE="http://$MK_IP:31000"; RESULT="http://$MK_IP:31001"
OUT="$(dirname "$0")/results/$RUN-$SCENARIO"; mkdir -p "$OUT"

case "$SCENARIO" in
  normal)    export STEP_USERS=10  STEP_SECONDS=30 MAX_USERS=10  HOLD_SECONDS=${HOLD_SECONDS:-180} ;;
  increased) export STEP_USERS=10  STEP_SECONDS=${STEP_SECONDS:-30} MAX_USERS=${MAX_USERS:-100} HOLD_SECONDS=${HOLD_SECONDS:-180} ;;
  *) echo "unknown scenario $SCENARIO"; exit 1 ;;
esac
export RESULT_HOST="$RESULT"

# Timestamped watch of the HPA and pods, sampled every 5 s.
( while true; do
    echo "=== $(date -u +%FT%TZ)"
    kubectl -n "$NS" get hpa vote --no-headers 2>/dev/null || echo "hpa: none"
    kubectl -n "$NS" get pods -l app=vote --no-headers
    kubectl -n "$NS" top pods -l app=vote --no-headers 2>/dev/null || true
    sleep 5
  done ) > "$OUT/hpa_pods_watch.log" 2>&1 &
WATCH=$!
trap 'kill $WATCH 2>/dev/null || true' EXIT

echo "start $(date -u +%FT%TZ)" > "$OUT/window.txt"
LOCUST=${LOCUST:-/opt/locust/bin/locust}
"$LOCUST" -f "$(dirname "$0")/locustfile.py" --headless --host "$VOTE" \
  --csv "$OUT/locust" --csv-full-history --html "$OUT/report.html" --only-summary --loglevel WARNING || true
echo "end   $(date -u +%FT%TZ)" >> "$OUT/window.txt"
sleep 90   # keep watching while the HPA scales back down
echo "results in $OUT"; cat "$OUT/window.txt"
