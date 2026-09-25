import test from 'node:test';
import assert from 'node:assert/strict';
import { vehicleTools, proposalFromToolCall, validateProposal } from './vehicle-actions.mjs';

const cases = [
  {name:'bare weekly range', tool:'add_vehicle', args:{year:2024,make:'Dodge',model:'Challenger',currentMileage:15000,drivingPurpose:'Mixed use',drivingPeriod:'Weekly',estimatedMilesPerPeriod:200,estimatedMilesPerPeriodLow:150,estimatedMilesPerPeriodHigh:250}, operation:'add'},
  {name:'historical service', tool:'record_service', args:{vehicleID:'v1',serviceTitle:'Oil change',serviceDate:'2025-06-01',serviceMileage:9000,serviceCost:null,shopName:null,notes:null}, operation:'record'},
  {name:'short correction', tool:'update_vehicle', args:{vehicleID:'v1',currentMileage:16000}, operation:'update'},
  {name:'relative reminder resolved by model', tool:'schedule_maintenance', args:{vehicleID:'v1',serviceTitle:'Tire rotation',dueDate:'2026-10-01',dueMileage:null,repeatMonths:6,repeatMiles:null,notes:null}, operation:'schedule'}
];
const vehicles=[{id:'v1',currentMileage:15000,confirmedMileage:15000}];
for (const scenario of cases) test(`conversation contract: ${scenario.name}`,()=>{
  const proposal=proposalFromToolCall(scenario.tool,scenario.args);
  assert.equal(proposal.operation,scenario.operation);
  assert.equal(validateProposal(proposal,vehicles,'2026-09-24'),proposal);
});
test('focused tools expose one action each',()=>{
  assert.deepEqual(vehicleTools.map(x=>x.name),['add_vehicle','update_vehicle','delete_vehicle','record_service','schedule_maintenance']);
  assert(vehicleTools.every(x=>x.parameters.additionalProperties===false));
});
test('contradictory acquisition mileage is rejected',()=>{
  const proposal=proposalFromToolCall('add_vehicle',{year:2024,make:'Dodge',model:'Challenger',currentMileage:6500,acquiredDate:'2025-09-24',acquiredMileage:9000,drivingPurpose:'Mixed use',drivingPeriod:'Weekly',estimatedMilesPerPeriod:100});
  assert.throws(()=>validateProposal(proposal,[],'2026-09-24'),/acquisition mileage/i);
});
