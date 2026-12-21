#!/usr/bin/env bash
# PDC project addition: fault-tolerance demo (R6c).
#   scripts/demo_failover.sh vote     # kill one vote pod while the probe runs
#   scripts/demo_failover.sh worker   # kill the worker; votes queue in Redis and are processed after recovery
#   scripts/demo_failover.sh restart  # kill PID 1 inside a vote container -> restart count increments
set -euo pipefail
NS=voting; TARGET=${1:-vote}; MK_IP=$(minikube ip)
OUT=~/pdc-evidence/failover-$TARGET-$(date -u +%H%M%S); mkdir -p "$OUT"
"$(dirname "$0")/availability_probe.sh" "http://$MK_IP:31000/" "$OUT/probe.log" 90 > "$OUT/probe.out" &
PROBE=$!
sleep 10
echo "--- before"; kubectl -n $NS get pods -o wide | tee "$OUT/pods_before.txt"
case "$TARGET" in
  vote|worker)
    POD=$(kubectl -n $NS get pods -l app=$TARGET -o jsonpath='{.items[0].metadata.name}')
    echo "$(date -u +%T) deleting pod $POD" | tee "$OUT/action.txt"
    if [ "$TARGET" = worker ]; then
      echo "redis queue length before: $(kubectl -n $NS exec deploy/redis -- redis-cli llen votes)" | tee -a "$OUT/action.txt"
    fi
    kubectl -n $NS delete pod "$POD" --wait=false ;;
  restart)
    POD=$(kubectl -n $NS get pods -l app=vote -o jsonpath='{.items[0].metadata.name}')
    echo "$(date -u +%T) killing PID 1 in $POD" | tee "$OUT/action.txt"
    kubectl -n $NS exec "$POD" -- sh -c "kill 1" || true ;;   # slim images have no kill binary; use the shell builtin
esac
for i in 1 2 3 4 5 6; do
  sleep 5; echo "--- +$((i*5))s"; kubectl -n $NS get pods -l app=$([ "$TARGET" = restart ] && echo vote || echo "$TARGET") -o wide
  [ "$TARGET" = worker ] && echo "redis queue length: $(kubectl -n $NS exec deploy/redis -- redis-cli llen votes)"
done | tee "$OUT/pods_after.txt"
wait $PROBE || true
cat "$OUT/probe.log.summary" 2>/dev/null || cat "$OUT/probe.out"
kubectl -n $NS get pods | tee "$OUT/pods_final.txt"
echo "evidence: $OUT"
