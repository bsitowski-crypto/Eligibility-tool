(function () {
  "use strict";

  const graftIds = ["heartLeMaitre", "aiLeMaitre"];
  const groupNames = {heartLeMaitre: "Heart", aiLeMaitre: "AI"};
  const host = document.getElementById("recoveryOptions");

  function panel() {
    const element = document.getElementById("researchTissuePanel");
    return element && element.dataset.donorId === cur()?.id ? element : null;
  }

  function processorRadio(id) {
    return host.querySelector('.processor-radio[value="' + id + '"]');
  }

  function researchCheck(id) {
    return document.getElementById("research_" + id);
  }

  function authorized() {
    return !!panel() && document.getElementById("researchAuthorization").checked;
  }

  function ruleReasons(id) {
    return graftRuleReasons(G(id), donorAgeYears(), sex.value, {includeAllReasons: true});
  }

  // An exception has to be selected for this donor and explicitly marked for research.
  // A stale or unauthorized designation must never become a standard selection.
  function sanitizeRestore(restore) {
    if (!restore || !Array.isArray(restore.research)) return restore;
    const marked = graftIds.filter(id => restore.research.includes(id));
    const selected = Array.isArray(restore.selected) ? restore.selected : [];
    const verified = restore.researchAuthorized === true;
    return {
      ...restore,
      selected: selected.filter(id => verified || !marked.includes(id)),
      researchAuthorized: verified,
      research: verified ? marked.filter(id => selected.includes(id)) : []
    };
  }

  function clearSelection(id) {
    const radio = processorRadio(id);
    if (radio?.checked) {
      host.querySelector('input[name="' + radio.name + '"][value="none"]').checked = true;
    }
    const check = researchCheck(id);
    if (check) check.checked = false;
  }

  function updateLabelsAndWarnings() {
    if (!panel()) return;
    const warnings = document.getElementById("researchWarnings");
    warnings.replaceChildren();
    for (const id of graftIds) {
      const check = researchCheck(id);
      if (!check) continue;
      const radio = processorRadio(id);
      if (!radio.checked) check.checked = false;
      const reasons = ruleReasons(id);
      if (reasons.length && radio.checked && !check.checked) clearSelection(id);
      radio.disabled = reasons.length > 0 && !authorized();
      const label = radio.nextElementSibling;
      label.textContent = check.checked ? "LeMaitre (Research)" :
        reasons.length ? "LeMaitre (research only)" : "LeMaitre";
      if (!check.checked) continue;
      for (const reason of reasons) {
        const message = document.createElement("div");
        message.className = "result warn";
        message.textContent = "LeMaitre " + groupNames[id] + " (Research): " + reason;
        warnings.append(message);
      }
    }
  }

  // Standard radios are wired by buildRecovery. Only newly added radios need a listener.
  function addRadio(group, name, value, labelText) {
    const row = document.createElement("div");
    row.className = "radio";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.className = "processor-radio";
    radio.name = name;
    radio.value = value;
    radio.id = "researchOption_" + name + "_" + value;
    const label = document.createElement("label");
    label.htmlFor = radio.id;
    label.textContent = labelText;
    row.append(radio, label);
    group.append(row);
    radio.addEventListener("change", event => recChanged(event));
    return radio;
  }

  function addResearchCheckbox(id) {
    if (researchCheck(id)) return;
    let radio = processorRadio(id);
    if (!radio) {
      const groupName = "p_" + groupNames[id].toLowerCase();
      let group = host.querySelector('input[name="' + groupName + '"]')?.closest(".proc");
      if (!group) {
        group = document.createElement("div");
        group.className = "proc";
        const heading = document.createElement("strong");
        heading.textContent = groupNames[id];
        group.append(heading);
        addRadio(group, groupName, "none", "Not Recovering").checked = true;
        host.insertBefore(group, panel());
      }
      radio = addRadio(group, groupName, id, "LeMaitre (research only)");
    }
    const label = document.createElement("label");
    label.style.cssText = "display:inline-flex;align-items:center;gap:5px;margin-left:10px";
    const check = document.createElement("input");
    check.type = "checkbox";
    check.id = "research_" + id;
    check.dataset.researchGraft = id;
    label.append(check, document.createTextNode("For research"));
    radio.closest(".radio").append(label);
  }

  function verifyAuthorization() {
    if (authorized()) return true;
    alert("Verify research authorization first.");
    document.getElementById("researchAuthorization").focus();
    return false;
  }

  function selectResearch(id) {
    addResearchCheckbox(id);
    processorRadio(id).checked = true;
    researchCheck(id).checked = true;
  }

  function render(restore) {
    const section = document.createElement("div");
    section.className = "proc";
    section.id = "researchTissuePanel";
    section.dataset.donorId = cur().id;
    section.innerHTML = `
      <strong>Research tissue</strong>
      <div class="check">
        <input type="checkbox" id="researchAuthorization">
        <label for="researchAuthorization">Research authorization verified</label>
      </div>
      <button type="button" class="btn" id="addResearchTissue" aria-controls="researchPicker" aria-expanded="false">Add research tissue</button>
      <div id="researchPicker" hidden>
        <label for="researchChoice">Research graft</label>
        <select id="researchChoice">
          <option value="heartLeMaitre">LeMaitre Heart</option>
          <option value="aiLeMaitre">LeMaitre AI</option>
        </select>
        <button type="button" class="btn" id="researchAddConfirm">Add for research</button>
      </div>
      <div id="researchWarnings" aria-live="polite"></div>`;
    host.append(section);
    document.getElementById("researchAuthorization").checked = restore?.researchAuthorized === true;
    for (const id of graftIds) {
      if (eligible(G(id), sex.value, donorAgeYears())) addResearchCheckbox(id);
      if (authorized() && restore?.research?.includes(id)) selectResearch(id);
    }
    const picker = document.getElementById("researchPicker");
    const toggle = document.getElementById("addResearchTissue");
    toggle.onclick = () => {
      picker.hidden = !picker.hidden;
      toggle.setAttribute("aria-expanded", String(!picker.hidden));
      if (!picker.hidden) document.getElementById("researchChoice").focus();
    };
    document.getElementById("researchAddConfirm").onclick = event => {
      if (!verifyAuthorization()) return;
      const id = document.getElementById("researchChoice").value;
      if (!graftIds.includes(id)) return;
      selectResearch(id);
      picker.hidden = true;
      toggle.setAttribute("aria-expanded", "false");
      updateLabelsAndWarnings();
      recChanged(event);
      toggle.focus();
    };
    updateLabelsAndWarnings();
  }

  // Normalize processor and research selections before the planner's normal change
  // listeners persist the case, invalidate validation, and calculate recovery timing.
  host.addEventListener("change", event => {
    if (!panel()) return;
    const input = event.target;
    if (input.id === "researchAuthorization") {
      if (!input.checked) {
        for (const id of graftIds) {
          if (researchCheck(id)?.checked) clearSelection(id);
        }
      }
    } else if (input.dataset.researchGraft) {
      const id = input.dataset.researchGraft;
      if (input.checked) {
        if (verifyAuthorization()) selectResearch(id);
        else input.checked = false;
      } else if (ruleReasons(id).length) {
        clearSelection(id);
      }
    } else if (input.matches(".processor-radio")) {
      if (input.checked && graftIds.includes(input.value) && ruleReasons(input.value).length) {
        if (verifyAuthorization()) selectResearch(input.value);
        else clearSelection(input.value);
      }
      updateLabelsAndWarnings();
      return;
    } else {
      return;
    }
    updateLabelsAndWarnings();
    recChanged(event);
  }, true);

  const originalBuild = window.buildRecovery;
  window.buildRecovery = function (list, restore) {
    const saved = sanitizeRestore(restore);
    const result = originalBuild.call(this, list, saved);
    if (cur()) render(saved);
    return result;
  };

  const originalGet = window.getRecovery;
  window.getRecovery = function () {
    const recovery = originalGet.apply(this, arguments);
    const researchAuthorized = authorized();
    const research = researchAuthorized ? graftIds.filter(id =>
      recovery.selected.includes(id) && researchCheck(id)?.checked
    ) : [];
    const selected = recovery.selected.filter(id =>
      !graftIds.includes(id) || research.includes(id) ||
      (!researchCheck(id)?.checked && !ruleReasons(id).length)
    );
    return {...recovery, selected, research, researchAuthorized};
  };

  const originalScreen = window.screenDonor;
  window.screenDonor = function (restore) {
    if (!restore && panel()) {
      // Refresh selects newly eligible standard defaults. Preserve only the donor's
      // research choices and authorization, which must always be deliberate.
      const {research, researchAuthorized} = getRecovery();
      restore = {selected: research, research, researchAuthorized, initialized: false};
    }
    return originalScreen.call(this, restore);
  };

  for (const field of ["age", "sex", "organDonor", "heartLungsTransplant", "forProfit", "autopsy"]) {
    document.getElementById(field).addEventListener("change", event => {
      if (!panel()) return;
      const hadSelection = graftIds.some(id => processorRadio(id)?.checked);
      updateLabelsAndWarnings();
      if (hadSelection) recChanged(event);
    });
  }
  window.PDXResearchTissue = {ready: true};
})();
