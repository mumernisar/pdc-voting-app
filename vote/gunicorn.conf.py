# PDC project addition: lets the multiprocess Prometheus registry drop the
# samples of a gunicorn worker that has exited.
import os


def child_exit(server, worker):
    if os.getenv("PROMETHEUS_MULTIPROC_DIR"):
        from prometheus_flask_exporter.multiprocess import GunicornInternalPrometheusMetrics
        GunicornInternalPrometheusMetrics.mark_process_dead_on_child_exit(worker.pid)
