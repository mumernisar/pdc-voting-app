import os
import sys

import pytest

os.environ.pop("PROMETHEUS_MULTIPROC_DIR", None)
os.environ.setdefault("OPTION_A", "Tom")
os.environ.setdefault("OPTION_B", "Jerry")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as vote_app  # noqa: E402


class FakeRedis:
    """Stands in for Redis: records every RPUSH instead of talking to a server."""

    def __init__(self):
        self.pushed = []

    def rpush(self, key, value):
        self.pushed.append((key, value))
        return len(self.pushed)


@pytest.fixture()
def fake_redis(monkeypatch):
    fake = FakeRedis()
    monkeypatch.setattr(vote_app, "get_redis", lambda: fake)
    return fake


@pytest.fixture()
def client():
    vote_app.app.config.update(TESTING=True)
    return vote_app.app.test_client()
