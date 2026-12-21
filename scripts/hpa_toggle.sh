#!/usr/bin/env bash
# PDC project addition: switch between run A (HPA off, 1 vote pod) and run B (HPA on).
#   scripts/hpa_toggle.sh off|on
set -euo pipefail
NS=voting
case "${1:?off|on}" in
  off) kubectl -n $NS delete hpa vote --ignore-not-found
       kubectl -n $NS scale deploy/vote --replicas=1 ;;
  on)  kubectl apply -f "$(dirname "$0")/../k8s/30-hpa.yaml" ;;
esac
kubectl -n $NS rollout status deploy/vote
kubectl -n $NS get hpa 2>&1; kubectl -n $NS get deploy vote
