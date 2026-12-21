# Runbook — PDC Lab Project (FA23-BSE-118)

How to bring the environment up, run the pipeline and repeat every experiment during the lab demo.
All commands run on the EC2 host as the `jenkins` user unless they say "on the laptop".

## 0. Environment at a glance

| Item | Value |
|---|---|
| Host | EC2 m7i-flex.large (2 vCPU, 8 GB), ap-south-1, hostname `fa23-bse-118-pdc` |
| Public address | Elastic IP `13.207.233.132` (fixed across stop/start) |
| Jenkins | `http://13.207.233.132:8080`, job `FA23-BSE-118-voting-pipeline` |
| Kubernetes | Minikube (docker driver, 2 CPU / 5 GB) owned by the `jenkins` user, node IP `192.168.49.2` |
| App | namespace `voting`; vote NodePort 31000, result NodePort 31001 |
| Monitoring | namespace `monitoring`; Grafana NodePort 32000, Prometheus NodePort 32090 |
| Images | `docker.io/umernisar/pdc-voting-{vote,result,worker}:<build>-<sha7>` and `:latest` |

Only ports 22 and 8080 are open in the security group. Everything else is reached through an SSH tunnel.

## 1. Start of a session

On the laptop:

```bash
aws ec2 start-instances --region ap-south-1 --instance-ids i-05990fa31442ddb75
aws ec2 wait instance-status-ok --region ap-south-1 --instance-ids i-05990fa31442ddb75
ssh -i ~/.ssh/fa23-bse-118-pdc.pem ubuntu@13.207.233.132 'bash ~jenkins/pdc-voting-app/scripts/resume.sh'
scripts/tunnels.sh 13.207.233.132        # leave this running
```

`resume.sh` starts Docker, Jenkins and Minikube and prints the node and pod counts.
The tunnels then give you:

| Laptop URL | Target |
|---|---|
| http://localhost:31000 | vote |
| http://localhost:31001 | result |
| http://localhost:3000 | Grafana (user `admin`, password in secret `monitoring/grafana-admin`) |
| http://localhost:9090 | Prometheus |
| http://localhost:8089 | Locust web UI (when started with `--web`) |
| http://localhost:7681 | browser terminal (ttyd, shell as `jenkins`) |

Read the Grafana password without printing it in a log:

```bash
kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d; echo
```

## 2. Run the pipeline

Any push to `main` triggers the job through the GitHub webhook. To show it live:

```bash
git commit --allow-empty -m "demo: trigger pipeline" && git push
```

Watch the stage view on Jenkins. Stages: Checkout → Build (parallel) → Unit Tests (parallel) → Docker Images → Functional Tests → Deploy to Kubernetes → Monitoring → Cleanup.

Parameters for a manual "Build with Parameters":

* `RUN_CLEANUP` — delete everything after the delay. Defaults to **false**, so a normal push leaves the app and Grafana running (use this before a viva/demo). Tick it in *Build with Parameters* to demonstrate cleanup.
* `CLEANUP_DELAY_MINUTES` — default 20.
* `DEPLOY_MONITORING` — install or upgrade the Prometheus/Grafana stack.

A push redeploys the app and re-applies the HPA. Do not push while a load or failover experiment is running.
Only one build runs at a time: a newer push cancels the running build (`disableConcurrentBuilds(abortPrevious: true)`), and pushes that arrive while a build is queued are merged into one build.

## 3. Check the deployment (R6a)

```bash
kubectl -n voting get deploy,svc,pods -o wide
kubectl get pv; kubectl -n voting get pvc
kubectl -n voting describe deploy vote | grep -E 'Image|Replicas'
kubectl -n voting logs deploy/worker --tail=5
kubectl -n voting exec deploy/db -- psql -U postgres -tAc "select vote, count(*) from votes group by vote"
```

Data persistence: delete the db pod and run the count again. The number is unchanged because the data lives on the PV.

```bash
kubectl -n voting delete pod -l app=db && kubectl -n voting rollout status deploy/db
```

## 4. Load test and autoscaling (R6b, R7c)

```bash
scripts/hpa_toggle.sh off                       # run A: HPA removed, vote pinned to 1 replica
load/run_scenarios.sh A-hpa-off normal
load/run_scenarios.sh A-hpa-off increased
scripts/hpa_toggle.sh on                        # run B: HPA 1-4 replicas, 50% CPU
load/run_scenarios.sh B-hpa-on normal
load/run_scenarios.sh B-hpa-on increased
```

Each run writes Locust CSVs, an HTML report, the HPA/pod watch log and its UTC time window to `load/results/<run>-<scenario>/`.
Watch live in another terminal: `kubectl -n voting get hpa vote -w`.
In Grafana, open the dashboard "Voting App — FA23-BSE-118" and set the time range to the window in `window.txt`.

## 5. Fault tolerance (R6c)

```bash
scripts/demo_failover.sh vote      # deletes one vote pod while a probe hits the service every 0.2 s
scripts/demo_failover.sh worker    # deletes the worker; votes wait in Redis, then are counted after recovery
scripts/demo_failover.sh restart   # kills PID 1 in a vote container; RESTARTS goes up by 1
```

Evidence is written to `~/pdc-evidence/`.

## 6. Rolling update (R6d)

Start the probe and watcher, then push the v2 change from the laptop:

```bash
scripts/demo_rolling.sh 300
```

The pipeline builds and deploys the new tag. Rollout uses `maxSurge: 1`, `maxUnavailable: 0`, readiness probes and a `preStop` sleep, so the probe should show 0 failed requests.
Roll back if needed: `kubectl -n voting rollout undo deploy/vote`.

## 6b. Live UI (v3) and the animation

* Vote page (31000): room palette and backdrop; after a vote a paw print is stamped on the right (cat = Tom, dog = Jerry).
* Result page (31001): full-screen cat-and-mouse animation. Whoever leads plays an idle loop; when the other side takes the lead and holds it for 1 s, a takeover clip plays, then the new idle. Ties keep the current owner; a started clip always finishes.
* `http://localhost:31001/?debug` adds **Tom +1 / Jerry +1** buttons that drive the scoreboard and the animation with pretend counts. The database is not touched.
* Each browser holds one vote (cookie), so flipping the live lead needs votes from several browsers or devices.
* Clip sources and processing: `assets/catmouse/` (`LOG.md`, `process.sh`, `make_local.sh`). The page serves `result/views/catmouse/clips/`.

## 7. Cleanup (R8)

Run *Build with Parameters* with `RUN_CLEANUP` ticked. After the delay the Cleanup stage first deletes the Prometheus/ServiceMonitor objects while the operator is still running (otherwise a finalizer blocks the namespace, ISSUES #12), then removes the app manifests, the namespace, the PV and its hostPath data, the Helm release, the monitoring namespace and CRDs, and all project containers and images. It prints proof of each removal.

## 8. End of a session

On the laptop:

```bash
aws ec2 stop-instances --region ap-south-1 --instance-ids i-05990fa31442ddb75
```

A stopped instance is not billed for compute. The 30 GB volume and the Elastic IP are still billed while it is stopped.
After submission: revoke the DockerHub token, rotate the Jenkins password, and delete the webhook if the repo stays public.

## 9. Troubleshooting

| Symptom | Fix |
|---|---|
| Tunnel pages time out after a network drop | stop `tunnels.sh` and start it again |
| `minikube` not running after an instance start | run `scripts/resume.sh` |
| Result page shows a still image for a few seconds | normal: the four clips load through the tunnel first |
| Deploy stage curl times out during a rollout | already handled by preStop sleep + retries (see ISSUES #7); re-run the build |
| Grafana slow on first load | wait for its sidecar to load the dashboards (about 30 s after start) |
| HPA shows `<unknown>` CPU | metrics-server is still starting; wait 1 minute |
