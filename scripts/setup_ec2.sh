#!/usr/bin/env bash
# PDC project addition: one-time bootstrap of the EC2 host (Ubuntu 24.04, m7i-flex.large, 8 GB).
# Installs Docker, Java 21, Jenkins LTS, kubectl, Minikube, Helm, ttyd and Locust, then
# starts Minikube as the jenkins user. Low-memory profile: 4 GB swap, Jenkins -Xmx768m,
# Minikube 2 CPU / 5 GB.   Run as: sudo bash scripts/setup_ec2.sh
set -euxo pipefail
export DEBIAN_FRONTEND=noninteractive
ROLL=FA23-BSE-118
HOST=fa23-bse-118-pdc

# --- identity ---------------------------------------------------------------
hostnamectl set-hostname "$HOST"
grep -q "$HOST" /etc/hosts || echo "127.0.1.1 $HOST" >> /etc/hosts

# --- swap (low-memory profile) ----------------------------------------------
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10 && echo 'vm.swappiness=10' > /etc/sysctl.d/99-swappiness.conf
fi

# --- base packages ----------------------------------------------------------
# Re-run safety: drop repo entries from an earlier run before the first update.
rm -f /etc/apt/sources.list.d/jenkins.list /etc/apt/sources.list.d/docker.list
apt-get update -y
apt-get install -y ca-certificates curl gnupg git jq unzip conntrack fontconfig \
  openjdk-21-jre-headless python3-venv ttyd

# --- Docker Engine + compose plugin (official repo) ---------------------------
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list

# --- Jenkins LTS (official apt repo) ----------------------------------------
curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key -o /etc/apt/keyrings/jenkins-keyring.asc
echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" \
  > /etc/apt/sources.list.d/jenkins.list

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin jenkins

# Jenkins: cap the heap, and allow the self-contained pytest-html report to render
# (Jenkins' default Content-Security-Policy blocks its inline CSS/JS).
mkdir -p /etc/systemd/system/jenkins.service.d
cat > /etc/systemd/system/jenkins.service.d/override.conf <<'CONF'
[Service]
Environment="JAVA_OPTS=-Djava.awt.headless=true -Xmx768m -Dhudson.model.DirectoryBrowserSupport.CSP="
CONF
usermod -aG docker jenkins
usermod -aG docker ubuntu
systemctl daemon-reload
systemctl enable --now docker
systemctl restart jenkins

# --- kubectl, Minikube, Helm -------------------------------------------------
KVER=$(curl -fsSL https://dl.k8s.io/release/stable.txt)
curl -fsSLo /usr/local/bin/kubectl "https://dl.k8s.io/release/${KVER}/bin/linux/amd64/kubectl"
chmod +x /usr/local/bin/kubectl
curl -fsSLo /usr/local/bin/minikube https://storage.googleapis.com/minikube/releases/latest/minikube-linux-amd64
chmod +x /usr/local/bin/minikube
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# --- Locust (host-side load generator, single worker) -------------------------
python3 -m venv /opt/locust && /opt/locust/bin/pip install -q locust matplotlib pandas

# --- prompt that shows the roll number in every terminal screenshot ----------
for H in /var/lib/jenkins /home/ubuntu; do
  grep -q "$ROLL" "$H/.bashrc" 2>/dev/null || cat >> "$H/.bashrc" <<RC
export PS1='\[\e[1;32m\]\u@\h\[\e[0m\] [\[\e[1;33m\]$ROLL\[\e[0m\]]:\[\e[1;34m\]\w\[\e[0m\]\$ '
alias k=kubectl
RC
done
touch /var/lib/jenkins/.bashrc && chown jenkins:jenkins /var/lib/jenkins/.bashrc
grep -q 'source ~/.bashrc' /var/lib/jenkins/.profile 2>/dev/null || echo '[ -f ~/.bashrc ] && . ~/.bashrc' >> /var/lib/jenkins/.profile
chown jenkins:jenkins /var/lib/jenkins/.profile
usermod -s /bin/bash jenkins

# --- Minikube as the jenkins user --------------------------------------------
sudo -u jenkins -i minikube start --driver=docker --cpus=2 --memory=5g --addons=metrics-server
sudo -u jenkins -i kubectl get nodes -o wide
sudo -u jenkins -i helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
sudo -u jenkins -i helm repo update

# --- ttyd: browser terminal for screenshots, localhost only (reached via SSH tunnel) ---
cat > /etc/systemd/system/ttyd.service <<'UNIT'
[Unit]
Description=ttyd terminal for evidence screenshots (localhost only)
After=network.target
[Service]
User=jenkins
WorkingDirectory=/var/lib/jenkins
ExecStart=/usr/bin/ttyd -i 127.0.0.1 -p 7681 -W -t fontSize=17 -t 'theme={"background":"#1e1e1e"}' bash -l
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable ttyd && systemctl restart ttyd   # restart: the apt package already started its own default (login) instance

echo "=== versions"
set +o pipefail   # `| head` closes pipes early (SIGPIPE) - not an error here
docker --version; docker compose version; java -version 2>&1 | head -1
echo "Jenkins $(cat /var/lib/jenkins/config.xml 2>/dev/null | grep -o '<version>[^<]*' | cut -d'>' -f2 || true)"
kubectl version --client | head -1; minikube version | head -1; helm version --short
/opt/locust/bin/locust --version
echo "Initial Jenkins admin password: sudo cat /var/lib/jenkins/secrets/initialAdminPassword"
