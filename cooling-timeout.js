(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(!root||!root.document)return;
  root.PDXCoolingTimeout=api;
  api.install(root,root.document);
})(typeof window!=="undefined"?window:null,function(){
  "use strict";

  const NORMAL_TIMEOUT_HOURS=24;
  const NOT_IN_COOLING_TIMEOUT_HOURS=15;
  const HOUR_MS=60*60*1000;

  // Hospital and Facility Codes (2026-11-18): blue = has freezer.
  // Per coordinator instruction, non-blue hospital entries = no morgue.
  const BLUE_CODES=new Set("ASH BAH HRO MOR VEB PPO HEA WW1 CTL PEH SVO WFC RGE SHG SOR AGH SPO SIV EHW MWM GSO GOO SWW SRW EHS ALP MNI KSS HRC LEH GHO TPO MPH SBO FSF MSO SJP MBO SLH ITR OTH NW SWD TRD OLS TIL OHS TVH EHA OVE WAO PRP LYC WVO".split(" "));
  const NON_BLUE_CODES=new Set("PCE BCE CHY PMI PNC CER COL CMO TAA BVT CG1 RED DPO NLC LCH PC1 SIH EOS SHN EPS ENU EGS SGU FUT OOU JIH GRH SC1 GSS HNY DBP KPO KPA ONN MTH CRO LSM CLP MKS MRO TAC MVO MTS NTA ROK PDX TGD TUA OOP WWH OER VMC PFA WIO PEA WVM PAH VPO YCE".split(" "));
  const CODE_ALIASES={SILV:"SIV"};
  function classifyPickup(d,record){
    if(!d)return null;
    const h=!!(d.hospitalSnapshot||d.referralSource),f=!!(d.funeralSnapshot||d.funeralHome);
    const type=d.transportPickupType||(h&&!f?"h":f&&!h?"f":"");
    if(type!=="h"||!h)return null;
    const rec=record||d.hospitalSnapshot||{};
    const raw=String(rec.code||"").trim().toUpperCase();
    const code=CODE_ALIASES[raw]||raw;
    const directory=String(rec.morgue||"").trim().toLowerCase();
    const status=BLUE_CODES.has(code)?"yes":NON_BLUE_CODES.has(code)?"no":
      directory==="yes"?"yes":directory==="no"?"no":"unknown";
    return {status,code,conflict:(BLUE_CODES.has(code)&&directory==="no")||(NON_BLUE_CODES.has(code)&&directory==="yes")};
  }
  function applyPickupDefault(d,record){
    if(!d)return;
    const info=classifyPickup(d,record);
    if(info?.status==="no"){
      // Do not replace a user-confirmed status or relabel a manually checked box as automatic.
      if(!d.morgueCoolingManual&&!usesNotInCoolingTimeout(d)){
        d.notInCooling=true;
        d.morgueCoolingAuto=true;
      }
    }else if(d.morgueCoolingAuto){
      d.notInCooling=false;
      d.morgueCoolingAuto=false;
    }
  }

  function usesNotInCoolingTimeout(donor){
    const value=donor&&donor.notInCooling;
    return value===true||value===1||value==="true";
  }

  function timeoutHours(donor){
    return usesNotInCoolingTimeout(donor)
      ? NOT_IN_COOLING_TIMEOUT_HOURS
      : NORMAL_TIMEOUT_HOURS;
  }

  function adjustTiming(result,donor){
    if(!result||!(result.tod instanceof Date)||Number.isNaN(result.tod.getTime()))return result;

    const timeout=new Date(result.tod.getTime()+timeoutHours(donor)*HOUR_MS);
    const oldTimeout=result.timeout instanceof Date?result.timeout:null;
    const oldStart=result.start instanceof Date?result.start:null;
    const recoveryLeadMs=oldTimeout&&oldStart
      ? Math.max(0,oldTimeout.getTime()-oldStart.getTime())
      : 0;

    return {
      ...result,
      timeout,
      start:new Date(timeout.getTime()-recoveryLeadMs),
      timeoutHours:timeoutHours(donor)
    };
  }

  function install(root,document){
    let installed=false;

    function currentDonor(){
      try{
        if(typeof cur==="function")return cur();
      }catch{}
      return null;
    }

    function persist(){
      try{
        if(typeof save==="function")save();
      }catch(err){
        console.warn("Unable to save cooling status",err);
      }
    }

    function lookupHospital(d){
      if(!d)return null;
      try{
        const list=dirs.hospitals||[],snap=d.hospitalSnapshot||{};
        return list.find(x=>snap.id&&x.id===snap.id)||list.find(x=>String(x.name||"").trim().toLowerCase()===String(d.referralSource||"").trim().toLowerCase())||snap;
      }catch{return d.hospitalSnapshot||null}
    }
    function renderMorgueWarning(d){
      const wrap=document.getElementById("notInCoolingWrap");
      if(!wrap)return;
      let warning=document.getElementById("pickupMorgueWarning");
      if(!warning){
        warning=document.createElement("div");
        warning.id="pickupMorgueWarning";
        warning.setAttribute("role","status");
        warning.style.cssText="border:2px solid #b91c1c;border-radius:8px;padding:9px;margin-top:8px;color:#991b1b;background:#fef2f2;font-weight:750;font-size:13px";
        wrap.insertAdjacentElement("afterend",warning);
      }
      const info=classifyPickup(d,lookupHospital(d));
      warning.hidden=!info||!(info.status==="no"||info.status==="unknown"||info.conflict);
      warning.style.display=warning.hidden?"none":"block";
      warning.textContent=!info?"":info.status==="no"?
        "WARNING: Hospital does not have a morgue according to the hospital codes/directory. Verify actual cooling status. You may override Not in cooling.":
        info.conflict?"WARNING: Hospital codes and directory disagree about morgue availability. Verify actual cooling status.":
        "WARNING: Morgue availability is unknown. Verify actual cooling status.";
    }
    function timeoutLabel(){
      return document.getElementById("timeout")?.previousElementSibling||null;
    }

    function updateLabel(checked){
      const label=timeoutLabel();
      if(label)label.textContent=checked?"15-Hour Timeout":"24-Hour Timeout";
    }

    function injectControl(){
      const tod=document.getElementById("tod");
      if(!tod)return null;

      let checkbox=document.getElementById("notInCooling");
      if(checkbox)return checkbox;

      const style=document.createElement("style");
      style.id="notInCoolingStyles";
      style.textContent=`
        #notInCoolingWrap{display:flex;align-items:center;gap:8px;margin-top:9px;min-height:24px}
        #notInCoolingWrap input{appearance:auto;-webkit-appearance:checkbox;width:20px;height:20px;min-width:20px;margin:0;padding:0}
        #notInCoolingWrap label{display:inline;margin:0;font-size:14px;font-weight:750;line-height:1.25}
        #notInCoolingWrap .cooling-timeout-note{color:var(--sub);font-size:12px;line-height:1.25}
      `;
      document.head.appendChild(style);

      const wrap=document.createElement("div");
      wrap.id="notInCoolingWrap";
      wrap.innerHTML=`
        <input id="notInCooling" type="checkbox">
        <label for="notInCooling">Not in cooling</label>
        <span class="cooling-timeout-note">15-hour timeout</span>
      `;
      tod.insertAdjacentElement("afterend",wrap);
      checkbox=wrap.querySelector("#notInCooling");
      return checkbox;
    }

    function syncFromDonor(donor){
      const checkbox=document.getElementById("notInCooling");
      if(!checkbox)return;
      checkbox.checked=usesNotInCoolingTimeout(donor);
      updateLabel(checkbox.checked);
      renderMorgueWarning(donor);
      if(typeof root.updateTiming==="function")root.updateTiming();
    }

    function wrapTiming(){
      if(typeof root.timing!=="function"||root.timing.__pdxCoolingTimeout)return;
      const original=root.timing;
      const wrapped=function(donor){
        return adjustTiming(original.apply(this,arguments),donor);
      };
      wrapped.__pdxCoolingTimeout=true;
      root.timing=wrapped;
    }

    function wrapLoadDonor(){
      if(typeof root.loadDonor!=="function"||root.loadDonor.__pdxCoolingTimeout)return;
      const original=root.loadDonor;
      const wrapped=function(donor){
        const result=original.apply(this,arguments);
        syncFromDonor(donor);
        return result;
      };
      wrapped.__pdxCoolingTimeout=true;
      root.loadDonor=wrapped;
    }

    function boot(){
      if(installed)return true;
      const checkbox=injectControl();
      if(!checkbox)return false;
      installed=true;

      wrapTiming();
      wrapLoadDonor();
      root.PDXCoolingTimeout.pickupChanged=function(donor){
        applyPickupDefault(donor,lookupHospital(donor));
        syncFromDonor(donor);
      };
      syncFromDonor(currentDonor());

      checkbox.addEventListener("change",function(){
        const donor=currentDonor();
        if(donor){
          donor.notInCooling=this.checked;
          donor.morgueCoolingAuto=false;
          donor.morgueCoolingManual=true;
          persist();
        }
        updateLabel(this.checked);
        if(typeof root.updateTiming==="function")root.updateTiming();
      });
      return true;
    }

    if(boot())return true;
    let tries=0;
    const timer=setInterval(()=>{
      tries++;
      if(boot()||tries>60)clearInterval(timer);
    },200);
    return false;
  }

  return {
    classifyPickup,
    applyPickupDefault,
    NORMAL_TIMEOUT_HOURS,
    NOT_IN_COOLING_TIMEOUT_HOURS,
    usesNotInCoolingTimeout,
    timeoutHours,
    adjustTiming,
    install
  };
});
