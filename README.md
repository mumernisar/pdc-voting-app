# PDC Lab Project: Voting App CI/CD, Kubernetes and Monitoring

**Muhammad Umer, FA23-BSE-118. Parallel and Distributed Computing, COMSATS Islamabad.**

This repository is the DevOps project for the PDC lab: a Jenkins CI/CD pipeline that builds,
tests, containerises and deploys a microservices application to Kubernetes (Minikube on AWS EC2),
with Prometheus and Grafana monitoring, autoscaling, fault-tolerance and rolling-update experiments.

## Application: credit to upstream

The application is Docker's open-source **Example Voting App**
(<https://github.com/dockersamples/example-voting-app>, Apache-2.0, see `LICENSE`).
The project brief explicitly allows an existing sample application. The original README is kept
as [`UPSTREAM_README.md`](UPSTREAM_README.md).

| Component | Stack | Role |
|---|---|---|
| `vote` | Python / Flask + gunicorn | Voting page; pushes each vote onto a Redis list. **HPA target.** |
| `redis` | Redis 7 | Queue between vote and worker |
| `worker` | .NET 7 | Consumes votes from Redis and writes them to Postgres |
| `db` | PostgreSQL 15 | Persistent vote storage (static hostPath PV + PVC) |
| `result` | Node.js / Express + socket.io | Live results page, re-queries Postgres every second |

Data flow (producer → queue → consumer → store → reader): `vote → redis → worker → db → result`.

## What I added for the project

Application logic is unchanged apart from the small changes listed here.

- **Unit tests:** `vote/tests` (pytest, Redis mocked), `result/tests/unit` (mocha + supertest),
  `worker/Worker.Tests` (xUnit). JUnit XML is published in Jenkins.
- **Testability and config:** `worker/VoteProcessor.cs` (message parsing extracted from `Program.cs`,
  malformed messages are skipped instead of crashing the worker). `worker` and `result` read DB
  credentials from env vars (`DB_CONNECTION`, `PG_CONNECTION`) supplied by a Kubernetes Secret, with
  upstream's values as defaults. The result page reads option labels from `/options`.
- **Observability:** `/health` on vote and result, `/metrics` on vote (`prometheus_flask_exporter`,
  multiprocess mode for gunicorn) and result (`prom-client`).
- **Footer** `PDC Lab Project · FA23-BSE-118 · <version>` on both pages.
- **Functional tests:** `tests/functional` (Selenium Remote WebDriver, screenshot on failure,
  pytest-html report), run against `docker-compose.ft.yml`.
- **Kubernetes:** `k8s/` (adapted from upstream `k8s-specifications`): namespace, ConfigMap, PV/PVC,
  one Deployment + Service per component, probes, requests and limits, RollingUpdate, HPA.
- **Monitoring:** `monitoring/` with kube-prometheus-stack values, ServiceMonitors and the Grafana dashboard.
- **Load and demos:** `load/` (Locust step-load), `scripts/` (EC2 setup, resume, probes, failover,
  rolling update, HPA toggle, SSH tunnels).
- **Pipeline:** `Jenkinsfile`.

## Pipeline

`Checkout → Build (parallel: Python | Node | .NET, in Docker agents) → Unit Tests (parallel) →
Docker Images (build, tag, push) → Functional Tests (Selenium) → Deploy to Kubernetes (+ smoke test)
→ Monitoring (Helm) → Cleanup (after a configurable delay)`

Triggered by a GitHub webhook. Images are tagged `<build>-<commit>` and `latest`.

## Docker images

| Service | Image |
|---|---|
| vote | [`umernisar/pdc-voting-vote`](https://hub.docker.com/r/umernisar/pdc-voting-vote/tags) |
| result | [`umernisar/pdc-voting-result`](https://hub.docker.com/r/umernisar/pdc-voting-result/tags) |
| worker | [`umernisar/pdc-voting-worker`](https://hub.docker.com/r/umernisar/pdc-voting-worker/tags) |

Redis and Postgres use the official `redis:7-alpine` and `postgres:15-alpine` images.

## Running it

- **Locally (app only):** `docker compose up` (upstream compose file), then open the vote page at http://localhost:8080 and the results at http://localhost:8081.
- **Infrastructure:** `sudo bash scripts/setup_ec2.sh` on a fresh Ubuntu 24.04 EC2 host, then create the
  Jenkins job from this repository's `Jenkinsfile`. After every instance start, run `scripts/resume.sh`.
- **Demo runbook:** see [`RUNBOOK.md`](RUNBOOK.md).
