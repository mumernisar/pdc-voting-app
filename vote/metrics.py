"""PDC project addition: Prometheus metrics for the vote service.

Gunicorn runs several worker processes, so with PROMETHEUS_MULTIPROC_DIR set each
worker writes its samples to a shared directory and /metrics aggregates them.
Without it (unit tests, `python app.py`) the single-process exporter is used.

Series: flask_http_request_total{method,status},
        flask_http_request_duration_seconds_bucket{method,path,status,le}
"""
import os

EXCLUDED = "^/(health|metrics|static)"


def init_metrics(app):
    if os.getenv("PROMETHEUS_MULTIPROC_DIR"):
        from prometheus_flask_exporter.multiprocess import GunicornInternalPrometheusMetrics
        return GunicornInternalPrometheusMetrics(app, excluded_paths=EXCLUDED)
    from prometheus_flask_exporter import PrometheusMetrics
    return PrometheusMetrics(app, excluded_paths=EXCLUDED)
