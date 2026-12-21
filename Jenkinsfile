// PDC Lab Project (FA23-BSE-118): CI/CD pipeline for the Example Voting App.
// Checkout -> Build -> Unit Tests -> Docker Images -> Functional Tests ->
// Deploy to Kubernetes -> Monitoring -> Cleanup
//
// Runs on a single EC2 host: Jenkins (native), Docker, and Minikube started as the
// jenkins user, so kubectl / minikube / helm work here without extra kubeconfig.

pipeline {
    agent any

    options {
        timestamps()
        disableConcurrentBuilds(abortPrevious: true)   // a newer push cancels the running build; queued pushes are merged into one build
        buildDiscarder(logRotator(numToKeepStr: '20'))
        timeout(time: 90, unit: 'MINUTES')
        skipDefaultCheckout(true)          // the Checkout stage does it explicitly and prints the details
    }

    triggers {
        githubPush()                       // GitHub webhook -> /github-webhook/
    }

    parameters {
        booleanParam(name: 'RUN_CLEANUP', defaultValue: false,   // tick to tear everything down after CLEANUP_DELAY_MINUTES
            description: 'Remove the deployment, monitoring stack, containers and images at the end')
        string(name: 'CLEANUP_DELAY_MINUTES', defaultValue: '20',
            description: 'Verification window (minutes) before cleanup starts')
        booleanParam(name: 'DEPLOY_MONITORING', defaultValue: true,
            description: 'Install / upgrade Prometheus + Grafana (kube-prometheus-stack)')
    }

    environment {
        DOCKERHUB_USER = 'umernisar'
        IMAGE_PREFIX   = "${DOCKERHUB_USER}/pdc-voting"
        K8S_NS         = 'voting'
        SERVICES       = 'vote result worker'
        CURL_IMAGE     = 'curlimages/curl:8.11.1'
        SELENIUM_IMAGE = 'selenium/standalone-chrome:latest'
    }

    stages {

        // ------------------------------------------------------------------ 1
        stage('Checkout') {
            steps {
                script {
                    def scmVars = checkout scm
                    env.GIT_COMMIT = scmVars.GIT_COMMIT
                    env.GIT_BRANCH = scmVars.GIT_BRANCH
                    env.GIT_URL    = scmVars.GIT_URL
                    env.IMAGE_TAG  = "${env.BUILD_NUMBER}-${scmVars.GIT_COMMIT.take(7)}"
                    currentBuild.description = "${env.GIT_BRANCH} @ ${scmVars.GIT_COMMIT.take(7)}"
                }
                sh '''
                    echo "================ Repository information ================"
                    echo "Repository URL : ${GIT_URL}"
                    echo "Branch         : ${GIT_BRANCH}"
                    echo "Commit         : ${GIT_COMMIT}"
                    echo "Image tag      : ${IMAGE_TAG}"
                    echo "--- git remote -v";            git remote -v
                    echo "--- git log -1";               git log -1 --pretty='%h %an %ad%n    %s' --date=iso
                    echo "--- git status (checkout)";    git status
                    echo "======================================================="
                '''
            }
        }

        // ------------------------------------------------------------------ 2
        stage('Build') {
            failFast true
            parallel {
                stage('Build: vote (Python)') {
                    agent { docker { image 'python:3.12-slim'; reuseNode true } }
                    environment { HOME = "${WORKSPACE}/.ci-home" }
                    steps {
                        sh '''
                            cd vote
                            python -m venv .venv
                            . .venv/bin/activate
                            pip install --no-cache-dir -q -r requirements.txt -r requirements-test.txt
                            python -m compileall -q app.py metrics.py gunicorn.conf.py
                            pip list --format=freeze | grep -iE "flask|redis|gunicorn|prometheus"
                        '''
                    }
                }
                stage('Build: result (Node.js)') {
                    agent { docker { image 'node:20-slim'; reuseNode true } }
                    environment { HOME = "${WORKSPACE}/.ci-home" }
                    steps {
                        sh '''
                            cd result
                            npm ci --no-audit --no-fund
                            node --check server.js && node --check metrics.js
                        '''
                    }
                }
                stage('Build: worker (.NET)') {
                    agent { docker { image 'mcr.microsoft.com/dotnet/sdk:7.0'; reuseNode true } }
                    environment {
                        HOME = "${WORKSPACE}/.ci-home"
                        DOTNET_CLI_HOME = "${WORKSPACE}/.ci-home"
                        NUGET_PACKAGES = "${WORKSPACE}/.ci-home/nuget"
                        DOTNET_CLI_TELEMETRY_OPTOUT = '1'
                        DOTNET_NOLOGO = '1'
                    }
                    steps {
                        sh '''
                            cd worker
                            dotnet restore Worker.Tests/Worker.Tests.csproj
                            dotnet build Worker.csproj -c Release --no-restore
                        '''
                    }
                }
            }
            post {
                failure { echo 'BUILD FAILED: dependency install or compilation failed; all later stages are skipped.' }
            }
        }

        // ------------------------------------------------------------------ 3
        stage('Unit Tests') {
            failFast true
            parallel {
                stage('Test: vote (pytest)') {
                    agent { docker { image 'python:3.12-slim'; reuseNode true } }
                    environment { HOME = "${WORKSPACE}/.ci-home" }
                    steps {
                        sh '''
                            mkdir -p reports
                            . vote/.venv/bin/activate
                            cd vote && pytest -v -p no:cacheprovider --junitxml="$WORKSPACE/reports/unit-vote.xml"
                        '''
                    }
                }
                stage('Test: result (mocha)') {
                    agent { docker { image 'node:20-slim'; reuseNode true } }
                    environment { HOME = "${WORKSPACE}/.ci-home" }
                    steps {
                        sh 'mkdir -p reports && cd result && npm run test:ci'
                    }
                }
                stage('Test: worker (xUnit)') {
                    agent { docker { image 'mcr.microsoft.com/dotnet/sdk:7.0'; reuseNode true } }
                    environment {
                        HOME = "${WORKSPACE}/.ci-home"
                        DOTNET_CLI_HOME = "${WORKSPACE}/.ci-home"
                        NUGET_PACKAGES = "${WORKSPACE}/.ci-home/nuget"
                        DOTNET_CLI_TELEMETRY_OPTOUT = '1'
                        DOTNET_NOLOGO = '1'
                    }
                    steps {
                        sh '''
                            mkdir -p reports
                            cd worker
                            dotnet test Worker.Tests/Worker.Tests.csproj --no-restore \
                              --logger "junit;LogFilePath=$WORKSPACE/reports/unit-worker.xml" \
                              --logger "console;verbosity=normal"
                        '''
                    }
                }
            }
            post {
                always  { junit testResults: 'reports/unit-*.xml', allowEmptyResults: true }
                failure { echo 'UNIT TESTS FAILED: images are not built or deployed.' }
            }
        }

        // ------------------------------------------------------------------ 4
        stage('Docker Images') {
            // Stage-private Docker config: the login/logout here never touches the
            // jenkins user's own DockerHub login that the other stages use for pulls.
            environment { DOCKER_CONFIG = "${WORKSPACE}/.docker" }
            steps {
                sh '''
                    for s in $SERVICES; do
                      echo "=== docker build $IMAGE_PREFIX-$s:$IMAGE_TAG"
                      docker build --label project=pdc-voting --label build=$BUILD_NUMBER \
                        -t "$IMAGE_PREFIX-$s:$IMAGE_TAG" -t "$IMAGE_PREFIX-$s:latest" "./$s"
                    done
                '''
                withCredentials([usernamePassword(credentialsId: 'dockerhub-creds',
                                                  usernameVariable: 'DH_USER', passwordVariable: 'DH_TOKEN')]) {
                    sh '''
                        mkdir -p "$DOCKER_CONFIG"
                        echo "$DH_TOKEN" | docker login -u "$DH_USER" --password-stdin
                        for s in $SERVICES; do
                          docker push "$IMAGE_PREFIX-$s:$IMAGE_TAG"
                          docker push "$IMAGE_PREFIX-$s:latest"
                        done
                    '''
                }
                sh '''
                    docker logout
                    echo "Pushed images:"
                    docker images --filter "reference=$IMAGE_PREFIX-*" --format "  {{.Repository}}:{{.Tag}}  {{.ID}}  {{.Size}}"
                '''
            }
        }

        // ------------------------------------------------------------------ 5
        stage('Functional Tests') {
            environment { FT_PROJECT = "ft-${BUILD_NUMBER}" }
            steps {
                sh '''
                    rm -rf reports/screenshots && mkdir -p reports/screenshots
                    docker compose -f docker-compose.ft.yml -p "$FT_PROJECT" up -d
                    echo "Waiting for vote, result and Selenium to be ready..."
                    docker run --rm --network "${FT_PROJECT}_default" "$CURL_IMAGE" sh -c '
                      for i in $(seq 1 90); do
                        curl -fs http://vote/health >/dev/null && curl -fs http://result/health >/dev/null &&
                        curl -fs http://selenium:4444/status | grep -q "\\"ready\\": true" && echo READY && exit 0
                        sleep 2
                      done; echo "stack not ready"; exit 1'
                    docker run --rm --name "${FT_PROJECT}-tests" --label project=pdc-voting \
                      --network "${FT_PROJECT}_default" -u "$(id -u):$(id -g)" -e HOME=/tmp \
                      -v "$WORKSPACE":/w -w /w \
                      -e VOTE_URL=http://vote -e RESULT_URL=http://result \
                      -e SELENIUM_URL=http://selenium:4444/wd/hub -e SCREENSHOT_DIR=/w/reports/screenshots \
                      python:3.12-slim sh -c '
                        python -m venv /tmp/v && /tmp/v/bin/pip install -q -r tests/functional/requirements.txt &&
                        cd tests/functional && /tmp/v/bin/pytest -v -p no:cacheprovider \
                          --junitxml=/w/reports/functional.xml \
                          --html=/w/reports/functional.html --self-contained-html'
                '''
            }
            post {
                always {
                    junit testResults: 'reports/functional.xml', allowEmptyResults: true
                    publishHTML(target: [reportName: 'Selenium Functional Report', reportDir: 'reports',
                                         reportFiles: 'functional.html', keepAll: true,
                                         alwaysLinkToLastBuild: true, allowMissing: true])
                    archiveArtifacts artifacts: 'reports/screenshots/**', allowEmptyArchive: true
                    sh '''
                        docker compose -f docker-compose.ft.yml -p "$FT_PROJECT" logs --no-color > reports/ft-compose.log 2>&1 || true
                        docker compose -f docker-compose.ft.yml -p "$FT_PROJECT" down -v --remove-orphans || true
                    '''
                    archiveArtifacts artifacts: 'reports/ft-compose.log', allowEmptyArchive: true
                }
                failure { echo 'FUNCTIONAL TESTS FAILED: see the Selenium report and archived screenshots; deployment skipped.' }
            }
        }

        // ------------------------------------------------------------------ 6
        stage('Deploy to Kubernetes') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'dockerhub-creds',
                                                  usernameVariable: 'DH_USER', passwordVariable: 'DH_TOKEN')]) {
                    sh '''
                        kubectl apply -f k8s/00-namespace.yaml
                        # Database credentials: generated once, stored only in the cluster.
                        # Command echo (set -x) is switched off so the values never reach the console log.
                        set +x
                        if ! kubectl -n "$K8S_NS" get secret db-secret >/dev/null 2>&1; then
                          PW=$(openssl rand -hex 16)
                          kubectl -n "$K8S_NS" create secret generic db-secret \
                            --from-literal=POSTGRES_USER=postgres \
                            --from-literal=POSTGRES_PASSWORD="$PW" \
                            --from-literal=PG_CONNECTION="postgres://postgres:$PW@db/postgres" \
                            --from-literal=DB_CONNECTION="Server=db;Username=postgres;Password=$PW;"
                          echo "db-secret created"
                        fi
                        # Authenticated pulls from DockerHub (avoids anonymous rate limits).
                        kubectl -n "$K8S_NS" create secret docker-registry dockerhub-pull \
                          --docker-server=https://index.docker.io/v1/ \
                          --docker-username="$DH_USER" --docker-password="$DH_TOKEN" \
                          --dry-run=client -o yaml | kubectl apply -f -
                        echo "secrets db-secret and dockerhub-pull are in place (values not printed)"
                    '''
                }
                sh '''
                    # Render the manifests with the exact image tag pushed in this build.
                    rm -rf build/k8s && mkdir -p build/k8s
                    for f in k8s/*.yaml; do
                      sed -e "s#DOCKERHUB_USER/#${DOCKERHUB_USER}/#g" -e "s#:IMAGE_TAG#:${IMAGE_TAG}#g" "$f" > "build/k8s/$(basename "$f")"
                    done
                    kubectl apply -f build/k8s/
                    for d in db redis vote result worker; do
                      kubectl -n "$K8S_NS" rollout status "deploy/$d" --timeout=300s
                    done

                    echo "================ Deployed resources ================"
                    kubectl -n "$K8S_NS" get deploy,svc,pods,hpa -o wide
                    kubectl get pv voting-db-pv && kubectl -n "$K8S_NS" get pvc
                    echo "--- Images running in the cluster (must equal :$IMAGE_TAG)"
                    kubectl -n "$K8S_NS" get pods -l 'app in (vote,result,worker)' \
                      -o custom-columns='POD:.metadata.name,IMAGE:.spec.containers[0].image,IMAGE_ID:.status.containerStatuses[0].imageID'

                    MK_IP=$(minikube ip)
                    echo "--- Health checks through the NodePort services ($MK_IP)"
                    # Short timeout + retries: a connection opened while an old pod is
                    # terminating is retried on a fresh connection instead of hanging.
                    curl -fsS -m 5 --retry 10 --retry-delay 2 --retry-all-errors "http://$MK_IP:31000/health"; echo
                    curl -fsS -m 5 --retry 10 --retry-delay 2 --retry-all-errors "http://$MK_IP:31001/health"; echo
                '''
                // End-to-end smoke test of the *deployed* app with the Selenium smoke subset.
                sh '''
                    MK_IP=$(minikube ip)
                    SMOKE=smoke-selenium-$BUILD_NUMBER
                    docker rm -f "$SMOKE" >/dev/null 2>&1 || true
                    docker run -d --name "$SMOKE" --label project=pdc-voting --network minikube --shm-size=1g "$SELENIUM_IMAGE"
                    docker run --rm --network minikube "$CURL_IMAGE" sh -c "
                      for i in \\$(seq 1 60); do curl -fs http://$SMOKE:4444/status | grep -q '\\"ready\\": true' && exit 0; sleep 2; done; exit 1"
                    docker run --rm --label project=pdc-voting --network minikube -u "$(id -u):$(id -g)" -e HOME=/tmp \
                      -v "$WORKSPACE":/w -w /w \
                      -e VOTE_URL="http://$MK_IP:31000" -e RESULT_URL="http://$MK_IP:31001" \
                      -e SELENIUM_URL="http://$SMOKE:4444/wd/hub" -e SCREENSHOT_DIR=/w/reports/screenshots-k8s \
                      python:3.12-slim sh -c '
                        python -m venv /tmp/v && /tmp/v/bin/pip install -q -r tests/functional/requirements.txt &&
                        cd tests/functional && /tmp/v/bin/pytest -v -m smoke -p no:cacheprovider --junitxml=/w/reports/smoke-k8s.xml'
                '''
            }
            post {
                always {
                    sh 'docker rm -f smoke-selenium-$BUILD_NUMBER >/dev/null 2>&1 || true'
                    junit testResults: 'reports/smoke-k8s.xml', allowEmptyResults: true
                    archiveArtifacts artifacts: 'reports/screenshots-k8s/**, build/k8s/**', allowEmptyArchive: true
                }
            }
        }

        // ------------------------------------------------------------------ 7
        stage('Monitoring') {
            when { expression { params.DEPLOY_MONITORING } }
            steps {
                sh '''
                    kubectl create namespace monitoring --dry-run=client -o yaml | kubectl apply -f -
                    set +x   # keep the generated Grafana password out of the console log
                    if ! kubectl -n monitoring get secret grafana-admin >/dev/null 2>&1; then
                      kubectl -n monitoring create secret generic grafana-admin \
                        --from-literal=admin-user=admin --from-literal=admin-password="$(openssl rand -hex 12)" >/dev/null
                      echo "grafana-admin secret created (read it with: kubectl -n monitoring get secret grafana-admin -o jsonpath='{.data.admin-password}' | base64 -d)"
                    fi
                    set -x
                    helm repo add prometheus-community https://prometheus-community.github.io/helm-charts >/dev/null 2>&1 || true
                    helm repo update prometheus-community
                    helm upgrade --install monitoring prometheus-community/kube-prometheus-stack \
                      -n monitoring -f monitoring/values.yaml --wait --timeout 10m
                    kubectl apply -f monitoring/servicemonitors.yaml
                    kubectl -n monitoring create configmap voting-dashboard \
                      --from-file=voting.json=monitoring/dashboards/voting.json --dry-run=client -o yaml \
                      | kubectl label --local -f - grafana_dashboard=1 -o yaml | kubectl apply -f -

                    helm list -n monitoring
                    kubectl -n monitoring get pods,svc
                    MK_IP=$(minikube ip)
                    echo "Waiting for Prometheus to discover the app targets..."
                    for i in $(seq 1 24); do
                      UP=$(curl -fs "http://$MK_IP:32090/api/v1/targets?state=active" | grep -o '"health":"up"' | wc -l)
                      APP=$(curl -fs "http://$MK_IP:32090/api/v1/targets?state=active" | grep -oE '"job":"(vote|result)"' | wc -l)
                      [ "$APP" -ge 2 ] && break; sleep 5
                    done
                    echo "Prometheus active targets UP: $UP (voting app targets: $APP)"
                '''
            }
        }

        // ------------------------------------------------------------------ 8
        stage('Cleanup') {
            when { expression { params.RUN_CLEANUP } }
            steps {
                echo "Verification window: waiting ${params.CLEANUP_DELAY_MINUTES} minute(s) so the deployed app and the Grafana dashboards can be checked before everything is removed."
                sleep time: params.CLEANUP_DELAY_MINUTES.toInteger(), unit: 'MINUTES'
                sh '''
                    echo "=== Removing Kubernetes application resources (Deployments, Services, HPA, ConfigMap, Secrets)"
                    kubectl delete -f build/k8s/ --ignore-not-found --wait=true || true
                    kubectl delete namespace "$K8S_NS" --ignore-not-found --wait=true
                    echo "=== Removing storage (PVC, PV and the hostPath data on the Minikube node)"
                    kubectl delete pv voting-db-pv --ignore-not-found
                    minikube ssh -- sudo rm -rf /data/voting-db || true

                    echo "=== Removing Prometheus and Grafana"
                    # Delete the operator-managed objects first, while the Prometheus Operator is
                    # still running: the Prometheus object carries the finalizer
                    # monitoring.coreos.com/status-cleanup, which only the operator removes. If Helm
                    # deletes the operator first, the finalizer is never cleared and the namespace
                    # hangs in Terminating (seen in build #13, ISSUES #12).
                    kubectl delete prometheus,servicemonitors --all -n monitoring --ignore-not-found --wait=true --timeout=120s || true
                    helm uninstall monitoring -n monitoring --wait --timeout 3m || true
                    # Safety net: clear any finalizer left on operator objects so deletion cannot hang.
                    for r in $(kubectl get prometheus,alertmanager,servicemonitors -n monitoring -o name 2>/dev/null); do
                        kubectl patch "$r" -n monitoring --type=json -p '[{"op":"remove","path":"/metadata/finalizers"}]' || true
                    done
                    kubectl delete namespace monitoring --ignore-not-found --wait=true --timeout=180s
                    kubectl get crd -o name | grep monitoring.coreos.com | xargs -r kubectl delete || true

                    echo "=== Removing project containers and locally built images"
                    docker ps -aq --filter label=project=pdc-voting | xargs -r docker rm -f
                    docker images --filter "reference=$IMAGE_PREFIX-*" -q | sort -u | xargs -r docker rmi -f
                    docker image prune -f --filter label=project=pdc-voting

                    echo "================ Cleanup proof ================"
                    echo "--- kubectl get all -n $K8S_NS";  kubectl get all -n "$K8S_NS" 2>&1 || true
                    echo "--- PV / PVC";                    kubectl get pv,pvc -A 2>&1 | grep -E "voting|NAME" || echo "no voting PV/PVC"
                    echo "--- helm list -A";               helm list -A
                    echo "--- namespaces";                 kubectl get ns
                    echo "--- project containers";         docker ps -a --filter label=project=pdc-voting
                    echo "--- project images";             docker images --filter "reference=$IMAGE_PREFIX-*"
                    echo "Note: the 'minikube' container is the Kubernetes node itself, not an application container, so it is kept."
                '''
            }
        }
    }

    post {
        success { echo "Pipeline succeeded: images $IMAGE_PREFIX-{vote,result,worker}:$IMAGE_TAG" }
        failure { echo 'Pipeline failed: stages after the failing one were skipped.' }
        always  { sh 'rm -rf "$WORKSPACE/.docker" || true' }
    }
}
