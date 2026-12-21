// PDC project addition: Prometheus metrics for the result service (prom-client).
const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpRequests = new client.Counter({
  name: 'http_requests_total',
  help: 'HTTP requests served by the result service',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency of the result service',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

const votesGauge = new client.Gauge({
  name: 'voting_votes',
  help: 'Votes stored in Postgres per option, as last read by the result service',
  labelNames: ['option'],
  registers: [register],
});

const SKIP = new Set(['/metrics', '/health']);

function routeLabel(req) {
  // Keep label cardinality low: static assets are grouped together.
  if (req.path === '/' || req.path === '/index.html') return '/';
  if (req.path === '/options') return '/options';
  if (req.path.startsWith('/socket.io')) return '/socket.io';
  return 'static';
}

function middleware(req, res, next) {
  if (SKIP.has(req.path)) return next();
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    const labels = { method: req.method, route: routeLabel(req), status: String(res.statusCode) };
    httpRequests.inc(labels);
    end(labels);
  });
  next();
}

async function handler(req, res) {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
}

function recordVotes(votes) {
  votesGauge.set({ option: 'a' }, votes.a || 0);
  votesGauge.set({ option: 'b' }, votes.b || 0);
}

module.exports = { register, middleware, handler, recordVotes };
