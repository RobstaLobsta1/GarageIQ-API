import test from 'node:test';
import assert from 'node:assert/strict';
import { validateProposal } from './vehicle-actions.mjs';
test('requires complete additions and validates mileage and year',()=>{
 const p={operation:'add',vehicleID:null,year:2020,make:'Honda',model:'Civic',currentMileage:1};
 assert.equal(validateProposal(p,[]),p);
 for(const patch of [{make:' '},{year:1899},{year:9999},{currentMileage:-1},{currentMileage:1.5},{year:null},{drivingPeriod:'daily'},{estimatedMilesPerPeriod:50}]) assert.throws(()=>validateProposal({...p,...patch},[]));
});
test('updates target existing IDs and cannot call arbitrary actions',()=>{
 const p={operation:'update',vehicleID:'known',currentMileage:45000};
 assert.equal(validateProposal(p,[{id:'known'}]),p);
 assert.throws(()=>validateProposal(p,[{id:'other'}]));
 assert.throws(()=>validateProposal({...p,operation:'delete'},[{id:'known'}]));
 assert.throws(()=>validateProposal({...p,cost:10},[{id:'known'}]));
});
test('deletion requires a known target and cannot also modify fields',()=>{
 const p={operation:'delete',vehicleID:'known'};
 assert.equal(validateProposal(p,[{id:'known'}]),p);
 assert.throws(()=>validateProposal(p,[]));
 assert.throws(()=>validateProposal({...p,vehicleID:null},[{id:'known'}]));
 assert.throws(()=>validateProposal({...p,currentMileage:100},[{id:'known'}]));
});
