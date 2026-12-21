import json

import app as vote_app


def test_health_does_not_need_redis(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json["service"] == "vote"
    assert res.json["version"] == vote_app.app_version


def test_page_shows_configured_options_and_footer(client):
    html = client.get("/").get_data(as_text=True)
    assert "Tom vs Jerry!" in html
    assert 'id="a"' in html and 'id="b"' in html
    assert "FA23-BSE-118" in html


def test_get_does_not_queue_a_vote(client, fake_redis):
    client.get("/")
    assert fake_redis.pushed == []


def test_first_visit_sets_voter_cookie(client):
    res = client.get("/")
    cookie = res.headers.get("Set-Cookie", "")
    assert cookie.startswith("voter_id=") and len(cookie.split(";")[0]) > len("voter_id=")


def test_post_queues_vote_on_redis_list(client, fake_redis):
    res = client.post("/", data={"vote": "a"})
    assert res.status_code == 200
    assert len(fake_redis.pushed) == 1
    key, payload = fake_redis.pushed[0]
    assert key == "votes-INTENTIONALLY-WRONG"  # INTENTIONAL FAILING ASSERTION (R3c evidence)
    body = json.loads(payload)
    assert body["vote"] == "a" and body["voter_id"]


def test_same_voter_id_is_reused_when_vote_changes(client, fake_redis):
    client.set_cookie("voter_id", "abc123")
    client.post("/", data={"vote": "a"})
    client.post("/", data={"vote": "b"})
    voters = {json.loads(p)["voter_id"] for _, p in fake_redis.pushed}
    votes = [json.loads(p)["vote"] for _, p in fake_redis.pushed]
    assert voters == {"abc123"} and votes == ["a", "b"]


def test_metrics_endpoint(client, fake_redis):
    client.post("/", data={"vote": "b"})
    body = client.get("/metrics").get_data(as_text=True)
    assert "flask_http_request_total" in body
    assert "flask_http_request_duration_seconds_bucket" in body
