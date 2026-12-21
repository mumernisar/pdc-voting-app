#!/usr/bin/env bash
# PDC project addition: run on the EC2 host after every instance start.
# Brings Minikube back (as the jenkins user, same flags as setup) and checks the node.
set -euo pipefail
MINIKUBE_FLAGS="--driver=docker --cpus=2 --memory=5g --addons=metrics-server"
sudo systemctl start docker jenkins
sudo -u jenkins -i minikube start $MINIKUBE_FLAGS
sudo -u jenkins -i kubectl get nodes -o wide
sudo -u jenkins -i kubectl get pods -A --no-headers | awk '{print $1}' | sort | uniq -c
echo "Jenkins: $(systemctl is-active jenkins)   Elastic IP: $(curl -s -m 2 http://checkip.amazonaws.com || echo unknown)"
