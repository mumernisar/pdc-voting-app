#!/usr/bin/env bash
# PDC project addition: run on the Mac. Opens SSH tunnels to services that are never
# exposed publicly. Minikube's node IP on the host is normally 192.168.49.2.
#   scripts/tunnels.sh <elastic-ip> [key-file]
EIP=${1:?elastic ip}; KEY=${2:-~/.ssh/fa23-bse-118-pdc.pem}; MK=${MK_IP:-192.168.49.2}
echo "Grafana http://localhost:3000  Prometheus http://localhost:9090  vote http://localhost:31000"
echo "result http://localhost:31001  Locust http://localhost:8089  terminal http://localhost:7681"
exec ssh -i "$KEY" -N -o ServerAliveInterval=15 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes \
  -L 3000:$MK:32000 -L 9090:$MK:32090 -L 31000:$MK:31000 -L 31001:$MK:31001 \
  -L 8089:127.0.0.1:8089 -L 7681:127.0.0.1:7681 ubuntu@"$EIP"
