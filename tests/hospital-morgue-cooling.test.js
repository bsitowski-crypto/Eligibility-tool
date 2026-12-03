"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {classifyPickup,applyPickupDefault,timeoutHours,setConfirmedCoolingTime,morgueWarning}=require("../cooling-timeout.js");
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

test("an explicitly unchecked box saved by the previous release remains unchecked",()=>{
  const donor={...hospital("MTH","No"),notInCooling:false};
  applyPickupDefault(donor);
  assert.equal(donor.notInCooling,false);
  assert.equal(donor.morgueCoolingAuto,undefined);
});

test("a confirmed cooling time survives a hospital change and a switch to a funeral home",()=>{
  const donor=hospital("MTH","No");
  applyPickupDefault(donor);
  assert.equal(setConfirmedCoolingTime(donor,"00:00"),true);
  assert.equal(donor.confirmedCoolingTime,"0000");
  assert.equal(donor.morgueCoolingAuto,false);
  assert.equal(donor.morgueCoolingManual,true);
  donor.hospitalSnapshot={code:"CMO",morgue:"No"};
  applyPickupDefault(donor);
  assert.equal(timeoutHours(donor),24);
  donor.transportPickupType="f";
  donor.funeralHome="Example FH";
  applyPickupDefault(donor);
  assert.equal(donor.confirmedCoolingTime,"0000");
  assert.equal(donor.notInCooling,false);
});

test("a previously documented time without provenance prevents or clears an automatic default",()=>{
  for(const auto of [false,true]){
    const donor={...hospital("MTH","No"),confirmedCoolingTime:"2359",morgueCoolingAuto:auto,notInCooling:auto};
    applyPickupDefault(donor);
    assert.equal(donor.confirmedCoolingTime,"2359");
    assert.equal(timeoutHours(donor),24);
    assert.equal(donor.morgueCoolingAuto,false);
  }
});

test("an invalid time preserves the previous saved entry and status",()=>{
  const donor=hospital("MTH","No");
  setConfirmedCoolingTime(donor,"0930");
  for(const invalid of ["9","0999","2400","9 AM"]){
    assert.equal(setConfirmedCoolingTime(donor,invalid),false);
    assert.equal(donor.confirmedCoolingTime,"0930");
    assert.equal(donor.notInCooling,false);
  }
  assert.equal(setConfirmedCoolingTime(donor,""),true);
  assert.equal(donor.confirmedCoolingTime,"");
});

test("warnings name both sources for either direction of disagreement",()=>{
  const message=(code,morgue)=>morgueWarning(classifyPickup(hospital(code,morgue)));
  assert.match(message("PMI","Yes"),/codes document.*does not have a morgue.*directory lists a morgue/i);
  assert.match(message("ASH","No"),/codes document lists a morgue.*directory lists no morgue/i);
  assert.match(message("XYZ","No"),/directory says this hospital does not have a morgue/i);
  assert.match(message("XYZ",""),/unknown/i);
  assert.equal(message("KSS","Yes"),"");
  assert.equal(morgueWarning(null),"");
});

test("directory names resolve two documented hospitals with missing codes",()=>{
  const lookup=(name,code,morgue)=>classifyPickup({referralSource:name,hospitalSnapshot:{name,code,morgue}});
  assert.deepEqual(lookup("Portland Adventist Medical Center","",""),{code:"PAH",status:"no",conflict:false});
  assert.deepEqual(lookup("Grande Ronde","","No"),{code:"GRH",status:"no",conflict:false});
  assert.deepEqual(lookup("Example Hospital","",""),{code:"",status:"unknown",conflict:false});
  assert.equal(lookup("Grande Ronde","KSS","").code,"KSS");
  assert.deepEqual(lookup("VA Portland","VPO","yes-tiny"),{code:"VPO",status:"no",conflict:true});
});
