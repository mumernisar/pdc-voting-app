#!/usr/bin/env bash
# PDC project addition: watch a rolling update of vote (R6d) while probing availability.
# Start this, then push the v2 commit; the webhook triggers Jenkins, which deploys the new tag.
#   scripts/demo_rolling.sh [seconds-to-watch]
set -euo pipefail
NS=voting; SECS=${1:-600}; MK_IP=$(minikube ip)
OUT=~/pdc-evidence/rolling-$(date -u +%H%M%S); mkdir -p "$OUT"
kubectl -n $NS rollout history deploy/vote | tee "$OUT/history_before.txt"
kubectl -n $NS get rs -l app=vote -o wide | tee "$OUT/rs_before.txt"
"$(dirname "$0")/availability_probe.sh" "http://$MK_IP:31000/" "$OUT/probe.log" "$SECS" > "$OUT/probe.out" &
PROBE=$!
( kubectl -n $NS get pods -l app=vote -w -o wide | while read -r l; do echo "$(date -u +%T) $l"; done ) > "$OUT/pods_watch.log" 2>&1 &
WATCH=$!
wait $PROBE || true; kill $WATCH 2>/dev/null || true
kubectl -n $NS rollout status deploy/vote | tee "$OUT/rollout_status.txt"
kubectl -n $NS rollout history deploy/vote | tee "$OUT/history_after.txt"
kubectl -n $NS get rs -l app=vote -o wide | tee "$OUT/rs_after.txt"
cat "$OUT/probe.log.summary"
echo "evidence: $OUT"
