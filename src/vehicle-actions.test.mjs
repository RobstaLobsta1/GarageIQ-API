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
test('schedule validates first deadlines and recurrence',()=>{
 const p={operation:'schedule',vehicleID:'known',serviceTitle:'Oil change',dueDate:'2027-03-10',dueMileage:50000,repeatMonths:6,repeatMiles:5000};
 assert.equal(validateProposal(p,[{id:'known'}]),p);
 for(const patch of [{vehicleID:'missing'},{dueDate:'2027-02-30'},{dueDate:null},{repeatMonths:0},{repeatMiles:-1},{dueMileage:null},{serviceTitle:' '},{currentMileage:40000}]) assert.throws(()=>validateProposal({...p,...patch},[{id:'known'}]));
 assert.equal(validateProposal({...p,dueDate:null,repeatMonths:null},[{id:'known'}]).dueMileage,50000);
 assert.throws(()=>validateProposal({operation:'schedule',vehicleID:'known',serviceTitle:'Oil'},[{id:'known'}]));
});
test('care reminders require no service records or matching service category',()=>{
 const garage=[{id:'new-car',services:[],schedules:[]}];
 for(const serviceTitle of ['Put air in tires','Wash the car','Renew registration']) {
  const proposal={operation:'schedule',vehicleID:'new-car',serviceTitle,dueDate:'2027-01-15'};
  assert.equal(validateProposal(proposal,garage),proposal);
 }
});
