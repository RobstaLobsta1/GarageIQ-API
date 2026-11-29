const test = require('node:test');
const assert = require('node:assert/strict');
const { createMonitor, validWebhook } = require('./monitor');
const url = 'https://discord.com/api/webhooks/123/abc_DEF-1';
const id = '01234567-89ab-cdef-0123-456789abcdef';
const tick = () => new Promise(resolve => setImmediate(resolve));

test('requires a valid Discord HTTPS webhook and does nothing when disabled', async () => {
  for (const value of ['', 'http://discord.com/api/webhooks/123/abc', 'https://evil.example/api/webhooks/123/abc', 'https://discord.com.evil.example/api/webhooks/123/abc', 'https://user@discord.com/api/webhooks/123/abc', `${url}?x=secret`]) assert.equal(validWebhook(value), false);
  assert(validWebhook(url));
  let calls = 0;
  createMonitor({ fetchFn: () => { calls++; } }).notify('received', '/chat', id);
  await tick();
  assert.equal(calls, 0);
});

test('sends only allowlisted operational metadata with mentions disabled', async () => {
  const calls = [];
  const monitor = createMonitor({ webhookURL: url, fetchFn: async (endpoint, request) => { calls.push({endpoint, request}); return { status: 204 }; } });
  monitor.notify('received', '/chat', id, undefined, { prompt: 'private VIN' });
  monitor.notify('completed', '/analyze', id, 51.2);
  monitor.notify('secret prompt', '/chat', id);
  monitor.notify('failed', '/chat?vin=secret', id);
  monitor.notify('failed', '/chat', 'bad-id');
  await tick(); await tick();
  assert.equal(calls.length, 2);
  const payloads = calls.map(c => JSON.parse(c.request.body));
  assert.deepEqual(payloads[0], { content: `GarageIQ event=received route=/chat request_id=${id}`, allowed_mentions: { parse: [] } });
  assert.equal(payloads[1].content, `GarageIQ event=completed route=/analyze request_id=${id} duration_ms=51`);
  assert(!JSON.stringify(payloads).includes('private'));
});

test('Discord rate limiting drops queued events and caps the cooldown', async () => {
  let time = 1000, calls = 0, resolveFirst;
  const first = new Promise(resolve => { resolveFirst = resolve; });
  const monitor = createMonitor({ webhookURL: url, now: () => time, fetchFn: async () => { calls++; return calls === 1 ? first : {status: 204}; } });
  monitor.notify('received','/chat',id);
  monitor.notify('completed','/chat',id,10);
  resolveFirst({ status: 429, headers: { get: () => '500000' } });
  await tick();
  monitor.notify('failed','/chat',id);
  await tick();
  assert.equal(calls, 1);
  time += 60001;
  monitor.notify('failed','/chat',id);
  await tick();
  assert.equal(calls, 2);
});

test('bounded queue and timeout prevent a stalled webhook from blocking work', async () => {
  let calls = 0;
  const monitor = createMonitor({ webhookURL: url, timeoutMs: 10, maxPending: 2,
    fetchFn: () => { calls++; return new Promise(() => {}); } });
  monitor.notify('received','/chat',id);
  monitor.notify('completed','/chat',id);
  monitor.notify('failed','/chat',id);
  assert.equal(calls, 1);
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(calls, 2);
});
