const test = require('node:test');
const assert = require('node:assert/strict');
const sessions = require('./sessions');

test('analysis reports provider rate limiting without exposing provider response', async () => {
  const originalFetch = global.fetch, originalVerify = sessions.verify, originalAllow = sessions.allow;
  const originalEnv = { ...process.env };
  process.env.OPENAI_API_KEY = 'private-key'; process.env.OPENAI_MODEL = 'test'; process.env.GARAGEIQ_ACCESS_TOKEN = 's'.repeat(32);
  delete process.env.DISCORD_WEBHOOK_URL;
  sessions.verify = () => 'valid'; sessions.allow = () => true;
  global.fetch = async () => ({ ok: false, status: 429 });
  try {
    let handler;
    require('./ai')({ post(paths, callback) { handler = callback; } });
    const res = { statusCode: 200, headersSent: false, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
    await handler({ path: '/analyze', headers: {authorization:'Bearer session'}, body: { vehicle: {}, routine:'private data', records: [] } }, res);
    assert.equal(res.statusCode, 429);
    assert.match(res.body.error, /try again later/i);
    assert(!JSON.stringify(res.body).includes('private'));
  } finally { global.fetch = originalFetch; sessions.verify = originalVerify; sessions.allow = originalAllow; process.env = originalEnv; }
});

test('AI routes emit only safe operational lifecycle metadata', async () => {
  const { EventEmitter } = require('node:events');
  const oldFetch = global.fetch, oldVerify = sessions.verify, oldAllow = sessions.allow;
  const env = { ...process.env };
  process.env.OPENAI_API_KEY = 'secret'; process.env.OPENAI_MODEL = 'test'; process.env.GARAGEIQ_ACCESS_TOKEN = 's'.repeat(32);
  sessions.verify = () => 'session'; sessions.allow = () => true;
  const events = []; let handler;
  const monitor = { notify: (...args) => events.push(args) };
  require('./ai')({ post(paths, callback) { handler = callback; } }, { monitor });
  function response() {
    const r = new EventEmitter(); r.statusCode = 200; r.headersSent = false; r.destroyed = false; r.output = '';
    r.set = () => r; r.status = n => { r.statusCode = n; return r; };
    r.json = body => { r.body = body; return r; };
    r.writeHead = n => { r.statusCode = n; r.headersSent = true; };
    r.flushHeaders = () => {}; r.write = data => { r.output += data; }; r.end = () => {};
    return r;
  }
  const analysis = { assessment:'Review recommended', explanation:'private response', recommendedSoon:[], considerations:[], observations:[], missingInformation:[], drivingAssumptions:[], weeklyMilesLow:null, weeklyMilesHigh:null };
  try {
    const cases = [
      { path:'/analyze', body:{vehicle:{vin:'private VIN'}, routine:'private prompt', records:[]}, upstream:{ok:true, json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(analysis)}]}]})}, outcome:'completed' },
      { path:'/analyze', body:{vehicle:{}, routine:'private', records:[]}, upstream:{ok:false,status:429}, outcome:'provider_rate_limited' },
      { path:'/analyze', body:{vehicle:{}, routine:'private', records:[]}, upstream:{ok:false,status:500}, outcome:'failed' },
      { path:'/chat', body:{vehicleContext:{},messages:[{role:'user',content:'private prompt'}]}, upstream:{ok:true,body:(async function*(){yield Buffer.from('data: {"type":"response.completed","response":{"output":[]}}\n\n');})()}, outcome:'completed' },
      { path:'/chat', body:{vehicleContext:{},messages:[{role:'user',content:'private prompt'}]}, upstream:{ok:false,status:429}, outcome:'provider_rate_limited' },
      { path:'/chat', body:{vehicleContext:{},messages:[{role:'user',content:'private prompt'}]}, upstream:{ok:false,status:500}, outcome:'failed' },
    ];
    for (const item of cases) {
      events.length = 0;
      global.fetch = async () => item.upstream;
      await handler({path:item.path,headers:{authorization:'Bearer private-token'},body:item.body},response());
      assert.equal(events.length, 2);
      assert.equal(events[0][0], 'received'); assert.equal(events[1][0], item.outcome);
      assert.equal(events[0][1], item.path); assert.equal(events[1][1], item.path);
      assert.match(events[0][2], /^[0-9a-f-]{36}$/i); assert.equal(events[1][2], events[0][2]);
      assert.equal(typeof events[1][3], 'number');
      assert(!JSON.stringify(events).includes('private')); assert(!JSON.stringify(events).includes('secret'));
    }
  } finally { global.fetch = oldFetch; sessions.verify = oldVerify; sessions.allow = oldAllow; process.env = env; }
});
