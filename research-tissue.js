(function(){
"use strict";
const ids=["heartLeMaitre","aiLeMaitre"], names={heartLeMaitre:"LeMaitre Heart",aiLeMaitre:"LeMaitre AI"};
// Apply the previously approved age limit to the shared master and current criteria.
for(const g of [graftMasterSeed.find(g=>g.id==="heartLeMaitre"),G("heartLeMaitre")]){if(g){g.male[1]=70;g.female[1]=70;g.criteriaNotes=g.criteriaNotes.replace("65 inclusive","70 inclusive");}}
const radio=id=>document.querySelector('.processor-radio[value="'+id+'"]');
const check=id=>document.getElementById("research_"+id);
const auth=()=>document.getElementById("researchAuthorization");
const reasons=id=>{const g=G(id),a=donorAgeYears(),s=sex.value;const result=graftRuleReasons(g,a,s);if(!eligible(g,s,a)&&g[s])result.push(...graftRuleReasons({...g,[s]:[0,Infinity]},a,s));return [...new Set(result)]};
const originalBuild=window.buildRecovery;
window.buildRecovery=function(list,restore){
 originalBuild.apply(this,arguments);
 const host=document.getElementById("recoveryOptions"),panel=document.createElement("div");panel.className="proc";
 panel.innerHTML='<strong>Research tissue</strong><div class="check"><input type="checkbox" id="researchAuthorization"><label for="researchAuthorization">Research authorization verified</label></div><button type="button" class="btn" id="addResearchTissue">+ Add research tissue</button><div id="researchPicker" hidden><select id="researchChoice"><option value="heartLeMaitre">LeMaitre Heart</option><option value="aiLeMaitre">LeMaitre AI</option></select><button type="button" class="btn" id="researchAddConfirm">Add for research</button></div><div id="researchWarnings"></div>';
 host.append(panel);auth().checked=!!restore?.researchAuthorized;
 function clear(id){const rr=radio(id);if(rr?.checked){rr.checked=false;const none=document.querySelector('input[name="'+rr.name+'"][value="none"]');if(none)none.checked=true;}if(check(id))check(id).checked=false;}
 function sync(){const warnings=document.getElementById("researchWarnings");warnings.replaceChildren();for(const id of ids){const c=check(id),rr=radio(id);if(!c||!rr)continue;if(!rr.checked)c.checked=false;const label=rr.closest(".radio").querySelector("label");if(label)label.textContent=c.checked?"LeMaitre (Research)":reasons(id).length?"LeMaitre (research only)":"LeMaitre";if(c.checked)for(const reason of reasons(id)){const el=document.createElement("div");el.className="result warn";el.textContent=names[id]+" (Research): "+reason;warnings.append(el)}}}
 function changed(){sync();recChanged({target:document.createElement("input")});}
 function attach(id,forced){let rr=radio(id);if(!rr){const key=id==="heartLeMaitre"?"heart":"ai";let group=document.querySelector('input[name="p_'+key+'"]')?.closest(".proc");if(!group){group=document.createElement("div");group.className="proc";group.innerHTML='<strong>'+ (key==="heart"?"Heart":"AI")+'</strong><div class="radio"><input class="processor-radio" type="radio" name="p_'+key+'" value="none" checked><label>Not Recovering</label></div>';host.insertBefore(group,panel);group.querySelector("input").addEventListener("change",changed)}const row=document.createElement("div");row.className="radio";row.innerHTML='<input class="processor-radio" type="radio" name="p_'+key+'" value="'+id+'"><label>LeMaitre (research only)</label>';group.append(row);rr=radio(id);rr.addEventListener("change",()=>{if(rr.checked){if(auth().checked)check(id).checked=true;else clear(id);}changed()});}
 if(!check(id)){const label=document.createElement("label");label.style.cssText="display:inline-flex;align-items:center;gap:5px;margin-left:10px;font-size:13px";const c=document.createElement("input");c.type="checkbox";c.id="research_"+id;c.style.width="auto";label.append(c,document.createTextNode("For research"));rr.closest(".radio").append(label);c.addEventListener("change",()=>{if(c.checked&&!auth().checked){c.checked=false;alert("Verify research authorization first.");return}if(c.checked)rr.checked=true;else if(reasons(id).length)clear(id);changed()});}
 if(forced){rr.checked=true;check(id).checked=true;}
 }
 for(const id of ids){if(radio(id))attach(id,false);if(restore?.research?.includes(id)&&auth().checked)attach(id,true);}
 host.onchange=e=>{if(e.target.classList.contains("processor-radio")){sync();snapshot();}};
 auth().addEventListener("change",()=>{if(!auth().checked)for(const id of ids)if(check(id)?.checked)clear(id);changed()});
 document.getElementById("addResearchTissue").onclick=()=>{document.getElementById("researchPicker").hidden=false};
 document.getElementById("researchAddConfirm").onclick=()=>{if(!auth().checked){alert("Verify research authorization first.");return}attach(document.getElementById("researchChoice").value,true);document.getElementById("researchPicker").hidden=true;changed()};
 sync();
};
const originalGet=window.getRecovery;
window.getRecovery=function(){const r=originalGet.apply(this,arguments);r.researchAuthorized=!!auth()?.checked;r.research=ids.filter(id=>radio(id)?.checked&&check(id)?.checked);r.selected=r.selected.filter(id=>!ids.includes(id)||(r.research.includes(id)?r.researchAuthorized:reasons(id).length===0));return r};
const originalScreen=window.screenDonor;
window.screenDonor=function(restore){const source=restore?{...cur()?.recovery,...restore}:auth()?window.getRecovery():null;const base=restore||(source?.research?.length||source?.researchAuthorized?{...source,initialized:true}:null);const result=originalScreen.call(this,base?{...base,research:source?.research||[],researchAuthorized:!!source?.researchAuthorized}:null);return result};
window.PDXResearchTissue={ready:true};
const originalPrint=window.currentPrintableGraftGroups;
window.currentPrintableGraftGroups=function(){const groups=originalPrint.apply(this,arguments),r=window.getRecovery();groups.pfo=groups.pfo.map(n=>{for(const id of r.research){const g=G(id);if(n===g.name||n===g.name+" - "+g.processor||n===g.name+" — "+g.processor)return names[id]+" (Research)"}return n});return groups};
})();