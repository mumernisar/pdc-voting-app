# PDC project addition: lets the multiprocess Prometheus registry drop the
# samples of a gunicorn worker that has exited.
#
# The import is done once, at config load in the master process. An earlier version
# imported lazily inside child_exit, i.e. inside the master's SIGCHLD handler; at
# shutdown that import could re-enter a partially initialised module, raise
# ImportError and make the master exit with code 1 (pods ended in "Error", ISSUES #10).
import os

from prometheus_client import multiprocess


def child_exit(server, worker):
    if os.getenv("PROMETHEUS_MULTIPROC_DIR"):
        multiprocess.mark_process_dead(worker.pid)
