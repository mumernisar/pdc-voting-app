from flask import Flask, render_template, request, make_response, g, jsonify
from redis import Redis
import os
import socket
import random
import json
import logging

from metrics import init_metrics

option_a = os.getenv('OPTION_A', "Cats")
option_b = os.getenv('OPTION_B', "Dogs")
app_version = os.getenv('APP_VERSION', "v1")          # PDC project: shown in the footer
redis_host = os.getenv('REDIS_HOST', "redis")         # PDC project: configurable, upstream default kept
hostname = socket.gethostname()

app = Flask(__name__)
metrics = init_metrics(app)                           # PDC project: Prometheus /metrics

gunicorn_error_logger = logging.getLogger('gunicorn.error')
app.logger.handlers.extend(gunicorn_error_logger.handlers)
app.logger.setLevel(logging.INFO)

def get_redis(:   # INTENTIONAL SYNTAX ERROR for failure-handling evidence (R2d)
    if not hasattr(g, 'redis'):
        g.redis = Redis(host=redis_host, db=0, socket_timeout=5)
    return g.redis

@app.route("/health")
def health():
    # PDC project: liveness/readiness probe target. Deliberately does not touch
    # Redis, so a Redis outage does not restart every vote pod.
    return jsonify(status="ok", service="vote", version=app_version, hostname=hostname)


@app.route("/", methods=['POST','GET'])
def hello():
    voter_id = request.cookies.get('voter_id')
    if not voter_id:
        voter_id = hex(random.getrandbits(64))[2:-1]

    vote = None

    if request.method == 'POST':
        redis = get_redis()
        vote = request.form['vote']
        app.logger.info('Received vote for %s', vote)
        data = json.dumps({'voter_id': voter_id, 'vote': vote})
        redis.rpush('votes', data)

    resp = make_response(render_template(
        'index.html',
        option_a=option_a,
        option_b=option_b,
        hostname=hostname,
        vote=vote,
        app_version=app_version,
    ))
    resp.set_cookie('voter_id', voter_id)
    return resp


if __name__ == "__main__":
    app.run(host='0.0.0.0', port=80, debug=True, threaded=True)
