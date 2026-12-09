'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../cloud-sync.js'),'utf8');
const from=source.indexOf('  const AUTO_ARCHIVE_AGE_MS=');
const to=source.indexOf('  let autoArchiveRunning=false;',from);
assert.ok(from>=0&&to>from);
function parseTod(ds,t){
  const clock=String(t).padStart(4,'0');
  const [y,m,d]=ds.split('-').map(Number);
  const hh=Number(clock.slice(0,2)),mm=Number(clock.slice(2));
  if(hh>23||mm>59)return null;
  return new Date(y,m-1,d,hh,mm);
}
const shouldArchive=vm.runInNewContext(source.slice(from,to)+'\nshouldAutoArchive',{Date,parseTod});
const hour=3600000;
const created=new Date(2026,11,8,6,0).getTime();
const blank={id:'d'+created+'ab12',status:'active',organDonor:'no',tod:'',deathDate:''};
const death=new Date(2026,11,8,12,0).getTime();
const recorded={...blank,tod:'1200',deathDate:'2026-12-08'};
test('blank TOD archives exactly at 30 hours from creation',()=>{
  assert.equal(shouldArchive(blank,created+30*hour-1),false);
  assert.equal(shouldArchive(blank,created+30*hour),true);
  assert.equal(shouldArchive(blank,created+31*hour),true);
});
test('missing, null, whitespace TOD and date-only cases use creation',()=>{
  for(const tod of [undefined,null,'','  ']){
    assert.equal(shouldArchive({...blank,tod,deathDate:'2026-12-08'},created+30*hour),true);
  }
});
test('recorded TOD retains the 24-hour rule, regardless of creation age',()=>{
  assert.equal(shouldArchive(recorded,death+24*hour-1),false);
  assert.equal(shouldArchive(recorded,death+24*hour),true);
  assert.equal(shouldArchive({...recorded,id:'legacy'},death+24*hour),true);
  assert.equal(shouldArchive({...recorded,tod:'0000'},created+24*hour),true);
});
test('organ, unknown organ, pending, completed, archived and CLA cases remain exempt',()=>{
  for(const donor of [blank,recorded]){
    for(const change of [{organDonor:'yes'},{organDonor:undefined},{status:'pending'},{status:'complete'},{status:'archived'},{cla:{enabled:true}}]){
      assert.equal(shouldArchive({...donor,...change},created+100*hour),false);
    }
  }
});
test('manual restore holds apply to both archive paths',()=>{
  for(const donor of [blank,recorded]){
    const until=created+100*hour;
    const restored={...donor,autoArchiveHoldUntil:new Date(until).toISOString()};
    assert.equal(shouldArchive(restored,until-1),false);
    assert.equal(shouldArchive(restored,until),true);
  }
});
test('invalid or future creation IDs and malformed nonblank TOD fail safely',()=>{
  for(const id of ['legacy','d123','d0000000000001abcd','d'+(created+100*hour)+'abcd','d'+created+'abcde']){
    assert.equal(shouldArchive({...blank,id},created+30*hour),false);
  }
  for(const change of [{tod:'2500',deathDate:'2026-12-08'},{tod:'1200',deathDate:''},{tod:'unknown'},{tod:'1200',deathDate:'2026-02-30'}]){
    assert.equal(shouldArchive({...blank,...change},created+100*hour),false);
  }
});
test('creation ID suffix can be shorter than four characters',()=>{
  for(const suffix of ['', 'a','12','xyz','ab12']){
    assert.equal(shouldArchive({...blank,id:'d'+created+suffix},created+30*hour),true);
  }
});
test('transaction checks fresh server data with canonical document ID',()=>{
  assert.ok(source.includes('shouldAutoArchive({...snap.data(),id:d.id},now)'));
});
