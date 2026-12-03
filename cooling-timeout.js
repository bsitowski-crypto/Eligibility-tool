(function(root,factory){
  const api=factory(typeof module!=="undefined"&&module.exports
    ? require("./cooling-calculator.js") : root?.CoolingCalculator);
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  if(!root||!root.document)return;
  root.PDXCoolingTimeout=api;
  api.install(root,root.document);
})(typeof window!=="undefined"?window:null,function(calculator){
  "use strict";

  const NORMAL_TIMEOUT_HOURS=24;
  const NOT_IN_COOLING_TIMEOUT_HOURS=15;
  const HOUR_MS=60*60*1000;

  // Hospital and Facility Codes (2026-11-18): blue = has freezer.
  // Per coordinator instruction, non-blue hospital entries = no morgue.
  const BLUE_CODES=new Set("ASH BAH HRO MOR VEB PPO HEA WW1 CTL PEH SVO WFC RGE SHG SOR AGH SPO SIV EHW MWM GSO GOO SWW SRW EHS ALP MNI KSS HRC LEH GHO TPO MPH SBO FSF MSO SJP MBO SLH ITR OTH NW SWD TRD OLS TIL OHS TVH EHA OVE WAO PRP LYC WVO".split(" "));
  const NON_BLUE_CODES=new Set("PCE BCE CHY PMI PNC CER COL CMO TAA BVT CG1 RED DPO NLC LCH PC1 SIH EOS SHN EPS ENU EGS SGU FUT OOU JIH GRH SC1 GSS HNY DBP KPO KPA ONN MTH CRO LSM CLP MKS MRO TAC MVO MTS NTA ROK PDX TGD TUA OOP WWH OER VMC PFA WIO PEA WVM PAH VPO YCE".split(" "));
  const CODE_ALIASES={SILV:"SIV"};
  // These directory entries have no code but have identifiable rows in the codes document.
  const NAME_CODES=new Map([["portland adventist medical center","PAH"],["grande ronde","GRH"]]);
  function classifyPickup(d,record){
    if(!d)return null;
    const h=!!(d.hospitalSnapshot||d.referralSource),f=!!(d.funeralSnapshot||d.funeralHome);
    const type=d.transportPickupType||(h&&!f?"h":f&&!h?"f":"");
    if(type!=="h"||!h)return null;
    const rec=record||d.hospitalSnapshot||{};
    const raw=String(rec.code||"").trim().toUpperCase();
    const name=String(rec.name||d.referralSource||"").trim().toLowerCase();
    const code=CODE_ALIASES[raw]||raw||NAME_CODES.get(name)||"";
    const description=String(rec.morgue||"").trim().toLowerCase();
    const directory=/^yes\b/.test(description)?"yes":/^no\b/.test(description)?"no":"";
    const status=BLUE_CODES.has(code)?"yes":NON_BLUE_CODES.has(code)?"no":
      directory==="yes"?"yes":directory==="no"?"no":"unknown";
    return {status,code,conflict:(BLUE_CODES.has(code)&&directory==="no")||(NON_BLUE_CODES.has(code)&&directory==="yes")};
  }
  function applyPickupDefault(d,record){
    if(!d)return;
    // Before pickup defaults, this property was written only when a coordinator changed the checkbox.
    if(d.notInCooling!=null&&d.morgueCoolingManual==null&&d.morgueCoolingAuto==null)return;
    const info=classifyPickup(d,record);
    if(info?.status==="no"&&!d.confirmedCoolingTime){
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

  function setConfirmedCoolingTime(donor,value){
    const time=value.trim();
    if(time&&calculator.parseTime(time)===null)return false;
    donor.confirmedCoolingTime=time.replace(":","");
    if(time){
      donor.notInCooling=false;
      donor.morgueCoolingAuto=false;
      donor.morgueCoolingManual=true;
    }
    return true;
  }

  function morgueWarning(info){
    if(!info)return "";
    if(info.status==="no"){
      const source=NON_BLUE_CODES.has(info.code)?"The hospital codes document":"The hospital directory";
      const conflict=info.conflict?" The directory lists a morgue.":"";
      return source+" says this hospital does not have a morgue."+conflict+" Verify the donor’s cooling status.";
    }
    if(info.conflict)return "The hospital codes document lists a morgue. The directory lists no morgue. Verify the donor’s cooling status.";
    if(info.status==="unknown")return "Morgue availability is unknown for this hospital. Verify the donor’s cooling status.";
    return "";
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
      // Both the combined pickup picker and its original hospital field share this row.
      const row=document.getElementById("referralSource")?.closest(".fg")?.parentElement;
      if(!row)return;
      let warning=document.getElementById("pickupMorgueWarning");
      if(!warning){
        warning=document.createElement("div");
        warning.id="pickupMorgueWarning";
        warning.innerHTML='<span role="status"></span> <button type="button">Edit cooling status</button>';
        warning.querySelector("button").addEventListener("click",()=>{
          const include=document.getElementById("timingSectionEnabled");
          if(include&&!include.checked)include.click();
          document.querySelector('#timingCard .pdx-section-toggle[aria-expanded="false"]')?.click();
          const checkbox=document.getElementById("notInCooling");
          (checkbox.checked?checkbox:document.getElementById("confirmedCoolingTime")).focus();
        });
        row.insertAdjacentElement("afterend",warning);
      }
      const message=morgueWarning(classifyPickup(d,lookupHospital(d)));
      warning.hidden=!message;
      warning.querySelector("span").textContent=message?"Warning. "+message:"";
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
        #notInCoolingWrap{margin-top:9px}
        #notInCoolingWrap .cooling-status{display:flex;align-items:center;gap:8px;min-height:24px}
        #notInCooling{appearance:auto;-webkit-appearance:checkbox;width:20px;height:20px;min-width:20px;margin:0;padding:0}
        #notInCoolingWrap label[for="notInCooling"]{display:inline;margin:0;font-size:14px;font-weight:750;line-height:1.25}
        #notInCoolingWrap label[for="confirmedCoolingTime"]{display:block;margin-top:8px}
        #notInCoolingWrap .cooling-timeout-note{color:var(--sub);font-size:12px;line-height:1.25}
        #coolingTimeError{color:#991b1b;font-size:13px}
        #pickupMorgueWarning{border:2px solid #b91c1c;border-radius:8px;padding:9px;margin:8px 0;color:#991b1b;background:#fef2f2;font-weight:750;font-size:13px}
        #pickupMorgueWarning[hidden]{display:none}
        #pickupMorgueWarning button{padding:6px 8px;margin:3px 0;border:1px solid currentColor;border-radius:6px;color:#782020;background:white;font-size:13px}
      `;
      document.head.appendChild(style);

      const wrap=document.createElement("div");
      wrap.id="notInCoolingWrap";
      wrap.innerHTML=`
        <div class="cooling-status"><input id="notInCooling" type="checkbox">
        <label for="notInCooling">Not in cooling</label>
        <span class="cooling-timeout-note">15-hour timeout</span></div>
        <label for="confirmedCoolingTime">Confirmed cooling start — military time</label>
        <input id="confirmedCoolingTime" type="text" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="HHMM" aria-describedby="coolingTimeError">
        <div id="coolingTimeError" role="status"></div>
      `;
      tod.insertAdjacentElement("afterend",wrap);
      checkbox=wrap.querySelector("#notInCooling");
      return checkbox;
    }

    function syncFromDonor(donor){
      const checkbox=document.getElementById("notInCooling");
      if(!checkbox)return;
      checkbox.checked=usesNotInCoolingTimeout(donor);
      const time=document.getElementById("confirmedCoolingTime");
      time.value=donor?.confirmedCoolingTime||"";
      time.disabled=checkbox.checked;
      time.placeholder=checkbox.checked?"Not in cooling":"HHMM";
      time.removeAttribute("aria-invalid");
      document.getElementById("coolingTimeError").textContent="";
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
        syncFromDonor(donor);
      });

      const time=document.getElementById("confirmedCoolingTime");
      function editTime(event){
        const donor=currentDonor();
        if(!donor)return;
        const value=time.value.trim();
        const error=document.getElementById("coolingTimeError");
        if(!value&&event.type==="input")return;
        const valid=setConfirmedCoolingTime(donor,value);
        time.setAttribute("aria-invalid",String(!valid));
        error.textContent=!valid&&event.type==="change"?"Enter a military time from 0000 to 2359 to save this change.":"";
        if(valid){
          if(event.type==="change")time.value=donor.confirmedCoolingTime;
          persist();
        }
      }
      time.addEventListener("input",editTime);
      time.addEventListener("change",editTime);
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
    setConfirmedCoolingTime,
    morgueWarning,
    NORMAL_TIMEOUT_HOURS,
    NOT_IN_COOLING_TIMEOUT_HOURS,
    usesNotInCoolingTimeout,
    timeoutHours,
    adjustTiming,
    install
  };
});
