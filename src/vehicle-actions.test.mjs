import test from 'node:test';
import assert from 'node:assert/strict';
import { garageInstructions, validateProposal } from './vehicle-actions.mjs';
test('requires complete additions and validates mileage and year',()=>{
 const p={operation:'add',vehicleID:null,year:2020,make:'Honda',model:'Civic',currentMileage:1,drivingPurpose:'School',drivingPeriod:'Weekly',estimatedMilesPerPeriod:100};
 assert.equal(validateProposal(p,[]),p);
 for(const patch of [{make:' '},{year:1899},{year:9999},{currentMileage:-1},{currentMileage:1.5},{year:null},{drivingPeriod:'daily'},{estimatedMilesPerPeriod:null},{drivingPeriod:null},{drivingPurpose:null},{drivingPurpose:' '}]) assert.throws(()=>validateProposal({...p,...patch},[]));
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

test('historical records require actual date and mileage and preserve decimal costs',()=>{
 const garage=[{id:'known',currentMileage:90000}];
 const p={operation:'record',vehicleID:'known',serviceTitle:'Oil change',serviceDate:'2025-03-12',serviceMileage:45000,serviceCost:'89.95',shopName:'Local shop',notes:'Filter replaced'};
 assert.equal(validateProposal(p,garage),p);
 assert.equal(garage[0].currentMileage,90000);
 for(const serviceCost of [null,'0','0.00','999999999999.99']) assert.equal(validateProposal({...p,serviceCost},garage).serviceCost,serviceCost);
 for(const patch of [{vehicleID:'missing'},{serviceTitle:' '},{serviceDate:null},{serviceDate:'2025-02-30'},{serviceMileage:null},{serviceMileage:-1},{serviceMileage:1.5},{serviceCost:'12junk'},{serviceCost:'12.345'},{serviceCost:89.95},{currentMileage:45000},{dueDate:'2025-04-01'},{repeatMiles:5000}]) assert.throws(()=>validateProposal({...p,...patch},garage));
 assert.throws(()=>validateProposal({...p,operation:'schedule'},garage));
 assert.throws(()=>validateProposal({operation:'update',vehicleID:'known',serviceMileage:45000},garage));
});

test('vehicle creation instructions keep driving setup conversational',()=>{
 assert.match(garageInstructions,/miles do you drive on a typical day/);
 assert.match(garageInstructions,/Convert a daily answer to an equivalent Weekly total/);
 assert.match(garageInstructions,/150-250/);
 assert.match(garageInstructions,/do not mechanically average it/);
 assert.match(garageInstructions,/state the assumption behind the chosen starting value/);
 assert.match(garageInstructions,/A short answer belongs to the most recent assistant question/);
 assert.match(garageInstructions,/select the lower endpoint/);
 assert.match(garageInstructions,/Do not create a proposal until both are known/);
 assert.match(garageInstructions,/Do not add an arbitrary road-trip buffer/);
});

test('derives a driving profile from acquisition and current mileage',()=>{
 const p={operation:'add',vehicleID:null,year:2024,make:'Dodge',model:'Challenger',currentMileage:15000,acquiredDate:'2025-09-24',acquiredMileage:6500};
 const result=validateProposal(p,[],'2026-09-24');
 assert.equal(result.drivingPurpose,'Mixed use');
 assert.equal(result.drivingPeriod,'Weekly');
 assert.equal(result.estimatedMilesPerPeriod,163);
 assert.throws(()=>validateProposal({...p,acquiredDate:'2027-01-01'},[],'2026-09-24'));
 assert.throws(()=>validateProposal({...p,acquiredMileage:16000},[],'2026-09-24'));
 assert.throws(()=>validateProposal({...p,acquiredDate:null},[],'2026-09-24'));
});

test('validates the model interpretation of a natural mileage range',()=>{
 const p={operation:'add',vehicleID:null,year:2024,make:'Dodge',model:'Challenger',currentMileage:15000,drivingPurpose:'Mixed use',drivingPeriod:'Weekly',estimatedMilesPerPeriod:180,estimatedMilesPerPeriodLow:150,estimatedMilesPerPeriodHigh:250};
 const result=validateProposal(p,[],'2026-09-24');
 assert.equal(result.estimatedMilesPerPeriod,180);
 assert.equal(result.estimatedMilesPerPeriodLow,150);
 assert.equal(result.estimatedMilesPerPeriodHigh,250);
 for(const patch of [{estimatedMilesPerPeriod:null},{estimatedMilesPerPeriod:149},{estimatedMilesPerPeriod:251},{estimatedMilesPerPeriodHigh:null},{estimatedMilesPerPeriodLow:300},{estimatedMilesPerPeriodLow:'150'},{estimatedMilesPerPeriodHigh:10000001}]) assert.throws(()=>validateProposal({...p,...patch},[],'2026-09-24'));
});
