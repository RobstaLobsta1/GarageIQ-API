const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const sessions = require('./sessions');
test('issues sessions, rejects tampering and expiry, limits creation', () => {
  process.env.GARAGEIQ_ACCESS_TOKEN = 'test-secret-'.repeat(4);
  let route; sessions.attach({ post(path, handler) { assert.equal(path, '/session'); route = handler; } });
  function issue() { const res = { code: 200, set() { return this; }, status(n) { this.code = n; return this; }, json(body) { this.body = body; } }; route({socket:{remoteAddress:'test'}},res); return res; }
  const first = issue(); assert.equal(first.code,200); assert.ok(sessions.verify(first.body.token));
  assert.equal(sessions.verify(first.body.token + 'x'),null);
  assert.equal(sessions.verify(process.env.GARAGEIQ_ACCESS_TOKEN),null);
  const body=Buffer.from(JSON.stringify({id:'expired', exp:Date.now()-1000})).toString('base64url');
  const signature=createHmac('sha256',process.env.GARAGEIQ_ACCESS_TOKEN).update(body).digest('base64url');
  assert.equal(sessions.verify(body+'.'+signature),null);
  for(let i=1;i<20;i++) assert.equal(issue().code,200);
  assert.equal(issue().code,429);
  for(let i=0;i<15;i++) assert.equal(sessions.allow('chat:test',15),true);
  assert.equal(sessions.allow('chat:test',15),false);
});
