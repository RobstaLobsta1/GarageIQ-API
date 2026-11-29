const test = require('node:test');
const assert = require('node:assert/strict');
const { categoryForStatus, logProviderFailure } = require('./provider-diagnostics');

test('maps upstream HTTP statuses to useful, non-sensitive categories', () => {
  for (const [status, expected] of [[400, 'invalid_request'], [401, 'provider_authentication'],
    [403, 'provider_permission'], [404, 'provider_resource_missing'], [429, 'provider_rate_or_quota'],
    [500, 'provider_server_error']]) assert.equal(categoryForStatus(status), expected);
});

test('logs only bounded provider metadata and never upstream message content', () => {
  const logs = [];
  const response = { status: 401, headers: { get: () => 'req_secret prompt\nother' },
    body: 'private VIN, prompt and key' };
  logProviderFailure(response, { route: '/chat?secret=key', requestID: 'private prompt', logger: (...args) => logs.push(args.join(' ')) });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /route=unknown request_id=unknown status=401 category=provider_authentication provider_request_id=unavailable/);
  assert.doesNotMatch(logs[0], /private|prompt|secret|VIN|key/);
  const safe = [];
  logProviderFailure({ status: 429, headers: { get: () => 'req_ABC123' } },
    { route: '/analyze', requestID: '01234567-89ab-cdef-0123-456789abcdef', logger: (...args) => safe.push(args.join(' ')) });
  assert.match(safe[0], /status=429 category=provider_rate_or_quota provider_request_id=req_ABC123/);
});
