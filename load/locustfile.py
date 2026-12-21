"""PDC project addition: Locust workload for the voting app.

Each request posts a vote *without cookies*, so every request is a new voter
(upstream lets one browser vote only once and then overwrites its vote).
A smaller share of users load the result page.

The load ramps up in steps (StepLoadShape) so the HPA reaction is gradual and
visible. All knobs are environment variables, so the same file serves every run:

  STEP_USERS    users added per step                (default 10)
  STEP_SECONDS  length of each step                 (default 30)
  MAX_USERS     ceiling                             (default 100)
  HOLD_SECONDS  time to hold at MAX_USERS           (default 120)
  SPAWN_RATE    users started per second            (default 5)
  WAIT_MIN/MAX  think time between requests (s)     (default 0.1 / 0.5)
  RESULT_HOST   base URL of the result service      (optional)
"""
import os
import random

from locust import HttpUser, LoadTestShape, between, task

STEP_USERS = int(os.getenv("STEP_USERS", "10"))
STEP_SECONDS = int(os.getenv("STEP_SECONDS", "30"))
MAX_USERS = int(os.getenv("MAX_USERS", "100"))
HOLD_SECONDS = int(os.getenv("HOLD_SECONDS", "120"))
SPAWN_RATE = float(os.getenv("SPAWN_RATE", "5"))
RESULT_HOST = os.getenv("RESULT_HOST", "").rstrip("/")


class Voter(HttpUser):
    wait_time = between(float(os.getenv("WAIT_MIN", "0.1")), float(os.getenv("WAIT_MAX", "0.5")))

    @task(9)
    def vote(self):
        self.client.cookies.clear()          # new voter every time
        self.client.post("/", data={"vote": random.choice("ab")}, name="POST / (vote)")

    @task(1)
    def view_results(self):
        if RESULT_HOST:
            self.client.get(f"{RESULT_HOST}/", name="GET result /")
        else:
            self.client.get("/", name="GET / (vote page)")


class StepLoadShape(LoadTestShape):
    """Add STEP_USERS every STEP_SECONDS up to MAX_USERS, hold, then stop."""

    def tick(self):
        t = self.get_run_time()
        steps_to_max = -(-MAX_USERS // STEP_USERS)  # ceil
        ramp_seconds = steps_to_max * STEP_SECONDS
        if t < ramp_seconds:
            users = min(MAX_USERS, (int(t // STEP_SECONDS) + 1) * STEP_USERS)
            return users, SPAWN_RATE
        if t < ramp_seconds + HOLD_SECONDS:
            return MAX_USERS, SPAWN_RATE
        return None
