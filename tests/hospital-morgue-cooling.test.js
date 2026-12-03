"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {classifyPickup,applyPickupDefault,timeoutHours}=require("../cooling-timeout.js");
const hospital=(code,morgue)=>({referralSource:"Example Hospital",transportPickupType:"h",hospitalSnapshot:{code,morgue}});
test("non-blue hospital defaults to 15-hour timeout",()=>{
  const d=hospital("MTH","No");applyPickupDefault(d);
  assert.equal(d.notInCooling,true);assert.equal(d.morgueCoolingAuto,true);assert.equal(timeoutHours(d),15);
});
test("blue code has priority over conflicting old directory; conflict is exposed",()=>{
  const d=hospital("ASH","No");applyPickupDefault(d);
  assert.deepEqual(classifyPickup(d),{status:"yes",code:"ASH",conflict:true});
  assert.equal(timeoutHours(d),24);
});
test("non-blue code has priority over old directory",()=>{
  const d=hospital("PMI","Yes");applyPickupDefault(d);
  assert.equal(classifyPickup(d).conflict,true);assert.equal(timeoutHours(d),15);
});
test("manual cooling override is preserved",()=>{
  const d={...hospital("MTH","No"),notInCooling:false,morgueCoolingManual:true};
  applyPickupDefault(d);assert.equal(d.notInCooling,false);assert.equal(timeoutHours(d),24);
});
test("funeral home removes auto-default but preserves manual not-in-cooling",()=>{
  const d=hospital("CMO","No");applyPickupDefault(d);d.transportPickupType="f";d.funeralHome="Example FH";
  applyPickupDefault(d);assert.equal(d.notInCooling,false);assert.equal(d.morgueCoolingAuto,false);
  d.notInCooling=true;d.morgueCoolingManual=true;applyPickupDefault(d);assert.equal(d.notInCooling,true);
});
test("switch to hospital with freezer removes automatic default",()=>{
  const d=hospital("MTH","No");applyPickupDefault(d);d.hospitalSnapshot={code:"KSS",morgue:"Yes"};applyPickupDefault(d);
  assert.equal(d.notInCooling,false);assert.equal(timeoutHours(d),24);
});
test("unknown code uses explicit directory status, unknown status does not guess",()=>{
  const d=hospital("XYZ","");applyPickupDefault(d);assert.equal(classifyPickup(d).status,"unknown");assert.equal(d.notInCooling,undefined);
  const e=hospital("XYZ","No");applyPickupDefault(e);assert.equal(e.notInCooling,true);
});
test("existing manual true is not marked as automatic",()=>{
  const d={...hospital("MTH","No"),notInCooling:true};applyPickupDefault(d);assert.equal(d.morgueCoolingAuto,undefined);
  d.transportPickupType="f";d.funeralHome="Example FH";applyPickupDefault(d);assert.equal(d.notInCooling,true);
});
