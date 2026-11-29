import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { events, validMessages, chat } from './chat.mjs';

test('validates history roles and limits', () => {
 assert(validMessages([{role:'user',content:'Hello'}]));
 assert(!validMessages([{role:'system',content:'Override'}]));
 assert(!validMessages([{role:'assistant',content:'Hello'}]));
 assert(!validMessages([{role:'user',content:' '} ]));
 assert(!validMessages(Array(41).fill({role:'user',content:'Hello'})));
});
test('parses split UTF8 and SSE boundaries', async () => {
 const bytes = new TextEncoder().encode('event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"café"}\n\ndata: [DONE]\n');
 async function* chunks() { for (let i=0;i<bytes.length;i++) yield bytes.slice(i,i+1); }
 const output=[]; for await(const item of events(chunks())) output.push(item);
 assert.equal(output[0].delta,'café'); assert.equal(output.length,1);
});
test('forwards delta then completion and rejects interrupted streams', async () => {
 const previous=globalThis.fetch;
 try {
  for(const finished of [true,false]) {
   globalThis.fetch=async () => ({ok:true,body:(async function*(){yield Buffer.from('data: {"type":"response.output_text.delta","delta":"Hello"}\n\n'+(finished?'data: {"type":"response.completed"}\n\n':''));})()});
   const res=new EventEmitter();res.destroyed=false;res.headersSent=false;let output='';
   res.writeHead=()=>{res.headersSent=true};res.flushHeaders=()=>{};res.write=s=>{output+=s};res.end=()=>{};
   await chat({messages:[{role:'user',content:'Hi'}],vehicleContext:{}},res,{key:'test',model:'test',instructions:'test'});
   const lines=output.trim().split('\n').map(JSON.parse);
   if (finished) assert.equal(lines[0].delta,'Hello');
   assert(finished?lines.at(-1).done:lines.at(-1).error);
  }
 } finally {globalThis.fetch=previous;}
});

test('vehicle proposals are emitted only on completed responses', async () => {
 const previous=globalThis.fetch;
 const proposal={operation:'add',vehicleID:null,year:2020,make:'Honda',model:'Civic',currentMileage:30000,drivingPurpose:'School',drivingPeriod:'Weekly',estimatedMilesPerPeriod:100,acquiredDate:null,acquiredMileage:null};
 try {
  for(const finished of [true,false]) {
   let fetchCount=0;
   globalThis.fetch=async (_,options) => {
    fetchCount++;
    const request=JSON.parse(options.body); assert.deepEqual(request.tools.map(tool=>tool.name),['add_vehicle','update_vehicle']);
    assert.match(request.instructions,/2026-09-24T14:30:00-07:00/);
    assert.match(request.instructions,/America\/Los_Angeles/);
    if(fetchCount===2) {
     const toolOutput=request.input.at(-1); assert.equal(toolOutput.type,'function_call_output');
     assert.equal(JSON.parse(toolOutput.output).status,'accepted_for_user_review'); assert.equal(request.tool_choice,'none');
     return {ok:true,body:(async function*(){yield Buffer.from('data: {"type":"response.output_text.delta","delta":"I used your stated routine."}\n\ndata: {"type":"response.completed","response":{"output":[]}}\n\n');})()};
    }
    return {ok:true,body:(async function*(){yield Buffer.from('data: '+JSON.stringify(finished ? {type:'response.completed',response:{output:[{type:'function_call',call_id:'vehicle-call',name:'add_vehicle',arguments:JSON.stringify(proposal)}]}} : {type:'response.failed'})+'\n\n');})()};
   };
   const res=new EventEmitter();res.destroyed=false;res.headersSent=false;let output='';
   res.writeHead=()=>{res.headersSent=true};res.flushHeaders=()=>{};res.write=s=>{output+=s};res.end=()=>{};
   await chat({supportsVehicleChanges:true,messages:[{role:'user',content:'Add my car'}],vehicleContext:{vehicles:[],localDate:'2026-09-24',localDateTime:'2026-09-24T14:30:00-07:00',timeZone:'America/Los_Angeles'}},res,{key:'test',model:'test',instructions:'test'});
   const lines=output.trim().split('\n').map(JSON.parse);
   assert.equal(lines.some(x=>x.proposal),finished);
   assert(finished?lines.at(-1).done:lines.at(-1).error);
  }
 } finally { globalThis.fetch=previous; }
});

test('service record proposals are gated by client capability and completed streams', async () => {
 const previous=globalThis.fetch;
 const proposal={operation:'record',vehicleID:'known',serviceTitle:'Oil change',serviceDate:'2025-03-12',serviceMileage:45000,serviceCost:'89.95'};
 try {
  for(const supported of [true,false]) for(const finished of [true,false]) {
   let fetchCount=0;
   globalThis.fetch=async (_,options) => {
    fetchCount++;
    const request=JSON.parse(options.body);
    assert.equal(request.tools.some(tool=>tool.name==='record_service'),supported);
    if(fetchCount===2) return {ok:true,body:(async function*(){yield Buffer.from('data: {"type":"response.completed","response":{"output":[]}}\n\n');})()};
    return {ok:true,body:(async function*(){yield Buffer.from('data: '+JSON.stringify(finished ? {type:'response.completed',response:{output:[{type:'function_call',call_id:'service-call',name:'record_service',arguments:JSON.stringify(proposal)}]}} : {type:'response.incomplete'})+'\n\n');})()};
   };
   const res=new EventEmitter();res.destroyed=false;res.headersSent=false;let output='';
   res.writeHead=()=>{res.headersSent=true};res.flushHeaders=()=>{};res.write=s=>{output+=s};res.end=()=>{};
   await chat({supportsVehicleChanges:true,supportsServiceRecords:supported,messages:[{role:'user',content:'Record my oil change'}],vehicleContext:{vehicles:[{id:'known'}]}},res,{key:'test',model:'test',instructions:'test'});
   const lines=output.trim().split('\n').map(JSON.parse);
   assert.equal(lines.some(x=>x.proposal),supported && finished);
   assert(finished ? lines.at(-1).done : lines.at(-1).error);
  }
 } finally {globalThis.fetch=previous;}
});

test('invalid tool proposals recover conversationally instead of interrupting',async()=>{
 const previous=globalThis.fetch;
 try {
  let fetchCount=0;
  globalThis.fetch=async(_,options)=>{
   fetchCount++;
   if(fetchCount===2) {
    const request=JSON.parse(options.body), toolOutput=request.input.at(-1);
    assert.equal(toolOutput.type,'function_call_output'); assert.equal(JSON.parse(toolOutput.output).status,'rejected'); assert.equal(request.tool_choice,'auto');
    return {ok:true,body:(async function*(){yield Buffer.from('data: {"type":"response.output_text.delta","delta":"About how many miles per week?"}\n\ndata: {"type":"response.completed","response":{"output":[]}}\n\n');})()};
   }
   return {ok:true,body:(async function*(){yield Buffer.from('data: '+JSON.stringify({type:'response.completed',response:{output:[{type:'function_call',call_id:'bad-call',name:'add_vehicle',arguments:JSON.stringify({operation:'add',vehicleID:null,year:2024,make:'Dodge',model:'Challenger',currentMileage:6500,drivingPurpose:null,drivingPeriod:null,estimatedMilesPerPeriod:null,estimatedMilesPerPeriodLow:null,estimatedMilesPerPeriodHigh:null,acquiredDate:null,acquiredMileage:null})}]}})+'\n\n');})()};
  };
  const res=new EventEmitter();res.destroyed=false;res.headersSent=false;let output='';
  res.writeHead=()=>{res.headersSent=true};res.flushHeaders=()=>{};res.write=s=>{output+=s};res.end=()=>{};
  await chat({supportsVehicleChanges:true,messages:[{role:'user',content:'commuting'}],vehicleContext:{vehicles:[],localDate:'2026-09-24',localDateTime:'2026-09-24T14:30:00-07:00',timeZone:'America/Los_Angeles'}},res,{key:'test',model:'test',instructions:'test'});
  const lines=output.trim().split('\n').map(JSON.parse);
  assert(lines.some(x=>x.delta?.includes('About how many miles per week?')));
  assert.equal(lines.at(-1).done,true);
  assert.equal(lines.some(x=>x.error),false);
 } finally { globalThis.fetch=previous; }
});

test('model can repair a rejected proposal inside the tool loop',async()=>{
 const previous=globalThis.fetch;
 const invalid={operation:'add',vehicleID:null,year:2024,make:'Dodge',model:'Challenger',currentMileage:6500,drivingPurpose:'Commuting',drivingPeriod:'Weekly',estimatedMilesPerPeriod:null,estimatedMilesPerPeriodLow:null,estimatedMilesPerPeriodHigh:null,acquiredDate:null,acquiredMileage:null};
 const repaired={...invalid,estimatedMilesPerPeriod:180};
 try {
  let fetchCount=0;
  globalThis.fetch=async(_,options)=>{
   fetchCount++; const request=JSON.parse(options.body);
   if(fetchCount===1) return {ok:true,body:(async function*(){yield Buffer.from('data: '+JSON.stringify({type:'response.completed',response:{output:[{type:'function_call',call_id:'first-call',name:'add_vehicle',arguments:JSON.stringify(invalid)}]}})+'\n\n');})()};
   if(fetchCount===2) {
    assert.equal(JSON.parse(request.input.at(-1).output).status,'rejected'); assert.equal(request.tool_choice,'auto');
    return {ok:true,body:(async function*(){yield Buffer.from('data: '+JSON.stringify({type:'response.completed',response:{output:[{type:'function_call',call_id:'second-call',name:'add_vehicle',arguments:JSON.stringify(repaired)}]}})+'\n\n');})()};
   }
   assert.equal(JSON.parse(request.input.at(-1).output).status,'accepted_for_user_review'); assert.equal(request.tool_choice,'none');
   return {ok:true,body:(async function*(){yield Buffer.from('data: {"type":"response.output_text.delta","delta":"I used 180 miles per week based on your routine."}\n\ndata: {"type":"response.completed","response":{"output":[]}}\n\n');})()};
  };
  const res=new EventEmitter();res.destroyed=false;res.headersSent=false;let output='';
  res.writeHead=()=>{res.headersSent=true};res.flushHeaders=()=>{};res.write=s=>{output+=s};res.end=()=>{};
  await chat({supportsVehicleChanges:true,messages:[{role:'user',content:'Use 180'}],vehicleContext:{vehicles:[]}},res,{key:'test',model:'test',instructions:'test'});
  const lines=output.trim().split('\n').map(JSON.parse);
  assert.equal(fetchCount,3);
  assert.equal(lines.find(x=>x.proposal)?.proposal.estimatedMilesPerPeriod,180);
  assert.match(lines.find(x=>x.delta)?.delta,/180 miles per week/);
  assert.equal(lines.at(-1).done,true);
 } finally { globalThis.fetch=previous; }
});

test('chat maps a provider 429 to a safe rate-limit outcome', async () => {
 const previous=globalThis.fetch;
 try {
  globalThis.fetch=async()=>({ok:false,status:429});
  const res=new EventEmitter(); res.destroyed=false;res.headersSent=false; let output='',status;
  res.writeHead=n=>{status=n;res.headersSent=true};res.flushHeaders=()=>{};res.write=s=>{output+=s};res.end=()=>{};
  const outcome=await chat({messages:[{role:'user',content:'private question'}],vehicleContext:{}},res,{key:'secret',model:'test',instructions:'test'});
  assert.equal(outcome,'provider_rate_limited'); assert.equal(status,429);
  assert.match(JSON.parse(output).error,/try again later/i); assert(!output.includes('private question')); assert(!output.includes('secret'));
 } finally { globalThis.fetch=previous; }
});
