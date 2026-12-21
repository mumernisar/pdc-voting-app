// PDC project addition: unit tests for the result service.
const assert = require('assert');
const request = require('supertest');

process.env.OPTION_A = 'Tom';
process.env.OPTION_B = 'Jerry';
const { app, collectVotesFromResult } = require('../../server');

describe('collectVotesFromResult', () => {
  it('maps grouped rows to counts per option', () => {
    const votes = collectVotesFromResult({ rows: [{ vote: 'a', count: '3' }, { vote: 'b', count: '5' }] });
    assert.deepStrictEqual(votes, { a: 3, b: 5 });
  });

  it('defaults missing options to zero', () => {
    assert.deepStrictEqual(collectVotesFromResult({ rows: [] }), { a: 0, b: 0 });
    assert.deepStrictEqual(collectVotesFromResult({ rows: [{ vote: 'b', count: '2' }] }), { a: 0, b: 2 });
  });
});

describe('HTTP routes', () => {
  it('GET /health reports the service', async () => {
    const res = await request(app).get('/health').expect(200);
    assert.strictEqual(res.body.service, 'result');
  });

  it('GET /options returns the configured labels', async () => {
    const res = await request(app).get('/options').expect(200);
    assert.strictEqual(res.body.a, 'Tom');
    assert.strictEqual(res.body.b, 'Jerry');
  });

  it('GET / serves the results page with the project footer', async () => {
    const res = await request(app).get('/').expect(200);
    assert.match(res.text, /FA23-BSE-118/);
  });

  it('GET /metrics exposes Prometheus metrics', async () => {
    await request(app).get('/options');
    const res = await request(app).get('/metrics').expect(200);
    assert.match(res.text, /http_requests_total/);
    assert.match(res.text, /http_request_duration_seconds_bucket/);
  });
});
