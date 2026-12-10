/* Page wiring: fills the form, reads inputs, shows instructions. */
(async function () {
  const load = f => fetch("content/" + f, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  let R, D, P, T;
  try { [R, D, P, T] = await Promise.all([load("rules.json"), load("digestate.json"), load("page.json"), load("toxscreens.json")]); }
  catch (e) {
    document.getElementById("result").hidden = false;
    document.getElementById("result").innerHTML = '<p class="warn">Could not load the site settings. If you opened index.html straight from your computer, run a local server instead (see README).</p>';
    return;
  }
  for (const [id, key] of [["page-title", "title"], ["page-intro", "intro"], ["page-banner", "banner"], ["page-footer", "footer"]])
    if (P[key]) document.getElementById(id).textContent = P[key];
  if (P.title) document.title = P.title;


  function fmtDate(d) {
    if (!d) return "date not given";
    const x = new Date(d);
    return isNaN(x) ? String(d) : x.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  }
  function renderSafety() {
    const el = document.getElementById("safety");
    const screens = [...(T.screens || [])].sort((a, b) => String(b.sampleDate || "").localeCompare(String(a.sampleDate || "")));
    const head = `<h2>${esc(T.heading || "Digestate safety test results")}</h2>${T.intro ? `<p>${esc(T.intro)}</p>` : ""}`;
    if (!screens.length) {
      el.innerHTML = head + `<div class="pill untested">No test results have been posted yet.</div>`;
      return;
    }
    const label = { pass: "Within safe limits", fail: "Above a safe limit", partial: "Within limits so far (some tests not done)", untested: "Not tested yet", noLimit: "No set limit" };
    const latest = screens[0];
    const ev = DigestateCalc.evaluateScreen(latest, R);
    const rows = ev.items.map(i => `<tr class="${i.status}"><td>${esc(i.name)}</td><td>${i.value === null ? "—" : esc(i.value) + " " + esc(i.unit)}</td><td>${i.limit === null ? "—" : esc(i.limit) + (typeof i.limit === "number" ? " " + esc(i.unit) : "")}</td><td>${label[i.status]}</td></tr>`).join("");
    const history = screens.map(s => { const e = DigestateCalc.evaluateScreen(s, R); return `<tr class="${e.overall}"><td>${fmtDate(s.sampleDate)}</td><td>${esc(s.batchName || "")}</td><td>${esc(s.lab || "")}</td><td>${label[e.overall]}</td><td>${s.reportUrl ? `<a href="${esc(s.reportUrl)}" target="_blank" rel="noopener">Report</a>` : ""}</td></tr>`; }).join("");
    el.innerHTML = head + `
      <div class="pill ${ev.overall}">${label[ev.overall]}</div>
      <p><strong>Latest sample:</strong> ${fmtDate(latest.sampleDate)}${latest.batchName ? " · " + esc(latest.batchName) : ""}${latest.lab ? " · tested by " + esc(latest.lab) : ""}${latest.reportUrl ? ` · <a href="${esc(latest.reportUrl)}" target="_blank" rel="noopener">full lab report</a>` : ""}</p>
      ${ev.failed.length ? `<div class="stop">✋ Above the safe limit: ${ev.failed.map(i => esc(i.name)).join(", ")}. Do not use this batch.</div>` : ""}
      ${latest.notes ? `<p>${esc(latest.notes)}</p>` : ""}
      <details><summary>See every result from this test</summary>
        <table class="tox"><tr><th>Test</th><th>Result</th><th>Safe limit</th><th></th></tr>${rows}</table>
        <p><small>Metal limits: US EPA "exceptional quality" levels for land-applied material (40 CFR 503). Bacteria limits: UK PAS 110 digestate standard.</small></p>
      </details>
      ${screens.length > 1 ? `<details><summary>All past tests (${screens.length})</summary><table class="tox"><tr><th>Sampled</th><th>Batch</th><th>Lab</th><th>Result</th><th></th></tr>${history}</table></details>` : ""}`;
  }
  const form = document.getElementById("soil-form");
  const out = document.getElementById("result");
  document.getElementById("rules-version").textContent = R.version;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const addOpt = (sel, value, text, selected) => { const o = document.createElement("option"); o.value = value; o.textContent = text; o.selected = !!selected; sel.appendChild(o); };

  R.crops.forEach((c, i) => addOpt(document.getElementById("crop"), c.key, c.label, c.key === "tomato"));
  R.applicationMethods.forEach((m, i) => addOpt(document.getElementById("method"), m.key, m.label, i === 0));
  const thisMonth = new Date().getMonth() + 1;
  DigestateCalc.MONTHS.forEach((m, i) => addOpt(document.getElementById("month"), i + 1, m, i + 1 === (R.noApplyMonths.map(Number).includes(thisMonth) ? 4 : thisMonth)));

  const classLabel = { untreated: "Not heat-treated", treatedUntested: "Heat-treated, not pathogen-tested", treatedTested: "Heat-treated and pathogen-tested" };
  const show = v => (v === null || v === undefined ? "not tested" : v);
  document.getElementById("digestate-info").innerHTML =
    `<p><strong>${esc(D.batchName)}</strong>${D.sampleDate ? " · sampled " + esc(D.sampleDate) : ""}</p>
     <dl>
       <dt>Dry matter</dt><dd>${show(D.dryMatter_pct)} %</dd>
       <dt>Total N</dt><dd>${show(D.totalN_gPerL)} g/L</dd>
       <dt>Ammonium-N</dt><dd>${show(D.ammoniumN_gPerL)} g/L</dd>
       <dt>Phosphate (P₂O₅)</dt><dd>${D.P2O5_gPerL ?? (D.P_gPerL != null ? D.P_gPerL + " g/L as P" : "not tested")}${D.P2O5_gPerL != null ? " g/L" : ""}</dd>
       <dt>Potash (K₂O)</dt><dd>${D.K2O_gPerL ?? (D.K_gPerL != null ? D.K_gPerL + " g/L as K" : "not tested")}${D.K2O_gPerL != null ? " g/L" : ""}</dd>
       <dt>pH</dt><dd>${show(D.pH)}</dd>
       <dt>Salts (EC)</dt><dd>${show(D.ec_dS_per_m)} dS/m</dd>
       <dt>Pathogen status</dt><dd>${esc(classLabel[D.pathogenClass] || D.pathogenClass)}</dd>
     </dl>`;

  renderSafety();

  const num = name => { const v = form.elements[name].value.trim(); return v === "" ? null : Number(v); };

  form.addEventListener("submit", e => {
    e.preventDefault();
    const area = num("area_sqft");
    if (!area || area <= 0 || num("pH") == null) { out.hidden = false; out.innerHTML = `<p class="warn">Please enter the bed area and soil pH.</p>`; return; }
    const soil = {
      area_sqft: area, crop: form.elements.crop.value, bedType: form.elements.bedType.value,
      method: form.elements.method.value, month: Number(form.elements.month.value),
      pH: num("pH"), nitrateN_ppm: num("nitrateN_ppm"), sampleDepth_in: form.elements.sampleDepth_in.value,
      p_ppm: num("p_ppm"), k_ppm: num("k_ppm"), om_pct: num("om_pct"),
      co2Burst_ppm: num("co2Burst_ppm"), microbialBiomass: num("microbialBiomass"),
      soilECe: num("soilECe"), lead_ppm: num("lead_ppm"), arsenic_ppm: num("arsenic_ppm")
    };
    try { render(DigestateCalc.calculate(soil, D, R, T)); }
    catch (err) { out.hidden = false; out.innerHTML = `<p class="warn">${esc(err.message)}</p>`; }
  });

  function timingSteps(r) {
    if (r.applications === 1) {
      return r.timing === "split" ? `<li>Apply 1 to 2 weeks before planting, or as a side-dressing beside growing plants.</li>`
                                  : `<li>Apply 1 to 2 weeks before planting.</li>`;
    }
    if (r.timing === "split") return `<li>Apply the first dose 1 to 2 weeks before planting. Apply the rest as side-dressings beside the plants, at least ${r.daysBetween} days apart.</li>`;
    if (r.timing === "preplantOrBetweenRows") return `<li>Space doses at least ${r.daysBetween} days apart. Apply before planting, or between rows well away from plants. Never on anything you will eat.</li>`;
    return `<li>Space doses at least ${r.daysBetween} days apart, all before planting. Plan ahead: ${r.applications} doses take about ${(r.applications - 1) * r.daysBetween} days.</li>`;
  }

  function render(r) {
    const stops = r.stops.map(w => `<div class="stop">✋ ${esc(w)}</div>`).join("");
    const warn = r.warnings.map(w => `<div class="warn">⚠ ${esc(w)}</div>`).join("");
    const notes = r.notes.map(n => `<li>${esc(n)}</li>`).join("");
    let steps;
    if (r.stopped) steps = `<p class="big"><strong>Do not apply digestate to this bed right now.</strong></p>${stops}`;
    else if (r.applications === 0) steps = `<p class="big"><strong>No digestate is needed for this bed this season.</strong></p>`;
    else steps = `
      <p class="big">Apply <strong>${r.totalDigestate_gal} gal (${r.totalDigestate_L} L)</strong> of digestate in total to your ${r.area_sqft} sq ft bed (${esc(r.cropLabel)}), in <strong>${r.applications} dose${r.applications > 1 ? "s" : ""}</strong>.</p>
      <ol class="steps">
        <li>For each dose, measure <strong>${r.perApp_gal} gal (${r.perApp_L} L)</strong> of digestate.</li>
        <li>Mix it with <strong>${r.perAppWater_gal} gal (${r.perAppWater_L} L)</strong> of water (1 part digestate to ${r.dilutionParts} parts water).</li>
        ${timingSteps(r)}
        <li>Water the bed lightly first so the soil is moist. Don't apply on top of straw mulch.</li>
        <li>Pour the mix evenly onto the soil, not on leaves or anything you will eat.</li>
        <li>Within 1 hour, water it in well or rake it into the top few inches of soil, so the nitrogen stays in the soil.</li>
        <li>Skip a dose if heavy rain is forecast within 24 hours.</li>
        <li>${r.harvestDays > 0 ? `Wait at least <strong>${r.harvestDays} days</strong> after the last dose before harvesting.` : "No waiting period is required before harvest, but keep digestate off the edible parts."}</li>
        <li>Store digestate in a closed container. Wear gloves, and wash hands and produce afterward.</li>
      </ol>`;
    out.innerHTML = `
      <h2>Your digestate plan</h2>
      ${warn}
      ${steps}
      <h3>About your soil</h3>
      <ul>
        <li><strong>pH:</strong> ${esc(r.pHAdvice)}</li>
        <li><strong>Phosphorus:</strong> ${r.pBand}. <strong>Potassium:</strong> ${r.kBand}. <strong>Microbial biomass:</strong> ${r.mbClass}.</li>
        ${notes}
      </ul>
      <details>
        <summary>Show the math</summary>
        <table>
          <tr><td>Crop nitrogen need (${esc(r.cropGroup)} feeder)</td><td>${r.need_lb100} lb N /100 sq ft</td></tr>
          <tr><td>Minus nitrate already in soil</td><td>${r.nitrateCredit_lb100}</td></tr>
          <tr><td>Minus N the soil will release (from ${r.bioCreditFrom})</td><td>${r.bioCredit_lb100}</td></tr>
          <tr><td>N still needed</td><td>${r.netN_lb100} lb N /100 sq ft</td></tr>
          <tr><td>Plant-available N in digestate with your method (keeps ${Math.round(r.methodR * 100)}% of ammonium)</td><td>${r.pan_gPerL} g/L</td></tr>
          <tr><td>Dose set by</td><td>${esc(r.limitedBy)}</td></tr>
          <tr><td>Total N added</td><td>${r.totalNApplied_lb100} lb /100 sq ft</td></tr>
          <tr><td>Phosphate (P₂O₅) added</td><td>${r.p2o5Applied_lb100} lb /100 sq ft</td></tr>
          <tr><td>Potash (K₂O) added</td><td>${r.k2oApplied_lb100} lb /100 sq ft</td></tr>
          <tr><td>Diluted to salts of</td><td>${r.targetEC} dS/m or less</td></tr>
        </table>
        <p><small>Rule values: version ${esc(R.version)}), based on OSU EM 9235, EM 8954, EC 1478, SRUC TN699, FAO 61, WA Ecology and USDA/FDA rules.</small></p>
      </details>
      <button class="print" onclick="window.print()">Print these instructions</button>`;
    out.hidden = false;
    out.scrollIntoView({ behavior: "smooth" });
  }
})();
