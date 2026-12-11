/* Calculator page: kit-aware form, reads inputs, shows instructions. */
(async function () {
  const { esc } = Site;
  const [H, P, R, D, T, K] = await Site.loadAll(["home.json", "page.json", "rules.json", "digestate.json", "toxscreens.json", "kits.json"]);
  Site.header("calculator.html", H);
  Site.footer(P);
  for (const [id, key] of [["page-title", "title"], ["page-intro", "intro"], ["page-banner", "banner"]]) {
    const el = document.getElementById(id);
    if (P[key]) el.textContent = P[key]; else if (id === "page-banner") el.hidden = true;
  }
  if (P.title) document.title = P.title;
  document.getElementById("rules-version").textContent = R.version;

  // ---- Shared soil data (learn.js). Missing or broken data file just means "no local data yet". ----
  const SL = window.SoilLearning;
  const getJSON = u => fetch(u, { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const [rawData, dataSettings] = await Promise.all([SL.loadData(getJSON, "data/"), getJSON("content/soil-data-settings.json")]);
  const DATA = SL.applySettings(rawData, dataSettings || {});
  // Which site? ?site=<code>, or the last site this browser shared for (remembered), or none (?site=none).
  const siteParam = (new URLSearchParams(location.search).get("site") || "").toLowerCase();
  let remembered = false;
  let thisSite = siteParam && siteParam !== "none" ? SL.findSite(DATA, siteParam) : null;
  if (!siteParam) {
    try {
      const mine = JSON.parse(localStorage.getItem("mySoilSites") || "[]").map(x => SL.findSite(DATA, x.code)).filter(Boolean);
      const kitSlugNow = new URLSearchParams(location.search).get("kit") || "lab";
      thisSite = mine.find(x => SL.siteTypesForKit(kitSlugNow).includes(x.siteType || "communityGarden")) || null;
      remembered = !!thisSite;
    } catch {}
  }
  let local = SL.estimate(DATA, R, thisSite ? { site: thisSite.code } : {});
  const siteTests = thisSite ? SL.siteRecords(DATA, thisSite.code).length : 0;

  const form = document.getElementById("soil-form");
  const out = document.getElementById("result");
  const addOpt = (sel, value, text, selected) => { const o = document.createElement("option"); o.value = value; o.textContent = text; o.selected = !!selected; sel.appendChild(o); };

  // ---- Kit selection (?kit=slug) ----
  const slug = new URLSearchParams(location.search).get("kit");
  const kit = (K.kits || []).find(k => k.slug === slug) || null;
  const fieldModes = kit ? (kit.fields || {}) : {};
  document.getElementById("kit-box").innerHTML = kit
    ? `<strong>${esc(kit.name)}</strong> · <a href="kits.html">change kit</a>${kit.note ? `<br><small>${esc(kit.note)}</small>` : ""}`
    : `Using lab results. Have a kit instead? <a href="kits.html">Choose your kit</a> to see only the boxes it fills in.`;
  if (thisSite) {
    const here = new URLSearchParams(location.search); here.set("site", "none");
    document.getElementById("kit-box").insertAdjacentHTML("beforeend",
      `<br>Site: <strong>${esc(thisSite.name)}</strong>${thisSite.soilType && SL.SOIL_TYPES[thisSite.soilType] ? " · " + esc(thisSite.soilType) + " soil" : ""} · ${siteTests} shared test${siteTests === 1 ? "" : "s"} · <a href="data.html?site=${encodeURIComponent(thisSite.code)}">history</a>${remembered ? ` · <small>remembered from your last share, <a href="?${here}">not this site?</a></small>` : ""}`);
  }
  // Community counter (a little friendly competition)
  const nResults = (DATA.records || []).length, nSites = (DATA.sites || []).length;
  document.getElementById("kit-box").insertAdjacentHTML("afterend",
    `<p class="counter">🌱 <strong>${nResults}</strong> soil test${nResults === 1 ? "" : "s"} shared from <strong>${nSites}</strong> site${nSites === 1 ? "" : "s"} so far${thisSite ? ` · <strong>${siteTests}</strong> from ${esc(thisSite.name)}` : ""}. <a href="data.html">See them all</a></p>`);

  // "Is shared data shaping this plan?" box, shown on every result.
  function dataBox(r) {
    const used = [];
    const mine = src => /at this site/.test(src);
    if (local.N.active && r.nFactor !== 1) used.push(`nitrogen dose ${r.nFactor > 1 ? "raised" : "lowered"} ${Math.round(Math.abs(r.nFactor - 1) * 100)}% (${esc(local.N.source)})`);
    if (local.P.active) used.push(`phosphorus build-up and next-test predictions (${esc(local.P.source)})`);
    const yours = thisSite && [local.N, local.P].some(e => e.active && mine(e.source));
    if (used.length) return `<div class="databox on">🌱 <strong>Shared soil data is shaping this plan${yours ? `, including ${esc(thisSite.name)}'s own history` : ""}.</strong> <details class="inline"><summary>How</summary><ul>${used.map(u => `<li>${u}</li>`).join("")}</ul>
      ${thisSite && !yours ? `<small>${esc(thisSite.name)} gets its own tuning after ${R.learning.minPairsForSite} careful repeat tests with PPF recorded.</small>` : ""}</details></div>`;
    return ""; // nothing to say until shared data is actually shaping plans (the tip box covers progress)
  }

  // Show/hide fields and pick number vs band for each one
  document.querySelectorAll(".field").forEach(div => {
    const mode = fieldModes[div.dataset.field] || "number";
    div.hidden = mode === "hidden";
    if (div.classList.contains("banded")) {
      const setMode = m => {
        div.dataset.mode = m;
        div.querySelector(".num").hidden = m !== "number";
        div.querySelector(".band").hidden = m !== "band";
        div.querySelector(".swap").textContent = m === "band" ? "I have a lab number instead" : "I have a kit color result instead";
        // clear the hidden control so it isn't used
        (m === "band" ? div.querySelector(".num input") : div.querySelector(".band select")).value = "";
      };
      setMode(mode === "band" ? "band" : "number");
      div.querySelector(".swap").addEventListener("click", e => { e.preventDefault(); setMode(div.dataset.mode === "band" ? "number" : "band"); });
    }
  });

  // Location questions (arsenic)
  document.querySelectorAll(".loc").forEach(div => {
    const q = div.dataset.q;
    div.setAttribute("role", "radiogroup"); div.setAttribute("aria-label", div.textContent.trim());
    div.innerHTML = `<span>${esc(div.textContent)}</span><span class="choices">${["yes", "no", "unsure"].map(v =>
      `<label><input type="radio" name="loc_${q}" value="${v}"> ${v === "unsure" ? "Not sure" : v[0].toUpperCase() + v.slice(1)}</label>`).join("")}</span>`;
  });

  // Crops for this kit
  const cropKeys = kit && kit.cropKeys && kit.cropKeys.length ? kit.cropKeys : R.crops.filter(c => c.isFood !== false).map(c => c.key);
  const crops = R.crops.filter(c => cropKeys.includes(c.key));
  crops.forEach(c => addOpt(document.getElementById("crop"), c.key, c.label, c.key === "tomato" || crops.length === 1));
  R.applicationMethods.forEach((m, i) => addOpt(document.getElementById("method"), m.key, m.label, i === 0));
  const thisMonth = new Date().getMonth() + 1;
  const noMonths = (R.noApplyMonths || []).map(Number);
  DigestateCalc.MONTHS.forEach((m, i) => addOpt(document.getElementById("month"), i + 1, m, i + 1 === (noMonths.includes(thisMonth) ? 4 : thisMonth)));

  // Safety link
  const latest = DigestateCalc.latestScreen(T);
  document.getElementById("safety-link").innerHTML = latest
    ? `Latest PPF safety test: ${Site.fmtDate(latest.sampleDate)}. <a href="index.html#safety">See results</a>`
    : `No PPF safety test results have been posted yet. <a href="index.html#safety">About safety testing</a>`;

  const classLabel = { untreated: "Not heat-treated", treatedUntested: "Heat-treated, not pathogen-tested", treatedTested: "Heat-treated and pathogen-tested" };
  const show = v => (v === null || v === undefined || v === "" ? "not tested" : v);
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

  // ---- Which PPF batch? (batch library = every posted safety test) ----
  const STATUS_TEXT = { ok: "OK to use", fail: "DO NOT USE: above a safety limit", expired: R.expiredBatchStops === false ? "past use-by date: flowers, lawns, paths only" : "DO NOT USE: past use-by date", untested: "not tested yet" };
  const batches = [...(T.screens || [])].sort((a, b) => String(b.sampleDate || "").localeCompare(String(a.sampleDate || "")))
    .map(x => ({ s: x, st: DigestateCalc.batchStatus(x, R, new Date().toISOString().slice(0, 10)) }));
  const wantBatch = new URLSearchParams(location.search).get("batch") || "";
  document.getElementById("digestate-info").insertAdjacentHTML("afterbegin", batches.length ? `
    <label>Which PPF batch do you have? <small>The batch name and date are on the container label. <a href="batches.html">Look it up in the batch library</a>.</small>
      <select name="batchKey" id="batchKey"><option value="">I don't know</option>${batches.map(({ s: x, st }) =>
        `<option value="${esc(st.key)}"${st.key === wantBatch ? " selected" : ""}>${esc(x.batchName || "Unnamed batch")} · sampled ${esc(String(x.sampleDate).slice(0, 10))} · ${STATUS_TEXT[st.status]}</option>`).join("")}</select>
    </label>` : "");

  document.getElementById("fill-example").addEventListener("click", e => {
    e.preventDefault();
    const ex = { pH: 6.5, nitrateN_ppm: 10, p_ppm: 30, k_ppm: 200, om_pct: 4, soilECe: 0.6, co2Burst_ppm: 60, microbialBiomass: 250, lead_ppm: 80, arsenic_ppm: 10 };
    const bands = { p_band: "medium", k_band: "medium", om_band: "medium", lead_band: "low" };
    for (const [k, v] of Object.entries(ex)) { const el = form.elements[k]; if (el && !el.closest(".field").hidden && !el.closest("label").hidden) el.value = v; }
    for (const [k, v] of Object.entries(bands)) { const el = form.elements[k]; if (el && !el.closest(".field").hidden && !el.closest("label").hidden) el.value = v; }
  });

  const num = name => { const el = form.elements[name]; if (!el || el.closest(".field")?.hidden || el.closest("label").hidden) return null; const v = el.value.trim(); return v === "" ? null : Number(v); };
  const band = name => { const el = form.elements[name]; if (!el || el.closest(".field")?.hidden || el.closest("label").hidden) return null; return el.value || null; };
  const radio = name => { const el = form.querySelector(`input[name="${name}"]:checked`); return el ? el.value : null; };

  // A light "loading-screen tip" above every plan: where this site stands, a soil fact, and the community count.
  const TIPS = (P.tips && P.tips.length ? P.tips : [
    "Soil phosphorus changes slowly. A steady trend over a few years tells you more than any single test.",
    "Sample the same spots at the same depth each time. Often the biggest difference between two tests is where the soil came from.",
    "Testing at the same time of year makes tests easier to compare, because nitrate rises and falls through the season.",
    "Watering PPF in within an hour keeps more of its nitrogen in the soil instead of the air.",
    "A bed left without PPF on purpose is one of the most useful things to share: it shows what the soil does on its own.",
  ]);
  const monthYear = d => d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  function calendarLink(name, when) {
    const d = when.toISOString().slice(0, 10).replace(/-/g, "");
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//soil-digestate-guide//EN", "BEGIN:VEVENT", `UID:${Date.now()}@soil-digestate-guide`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`, `DTSTART;VALUE=DATE:${d}`, `SUMMARY:Soil test at ${name} (same spots, same depth)`,
      `DESCRIPTION:Test before this season's PPF and save it in the digestate calculator: ${location.origin}${location.pathname}`, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    return URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  }
  function statusBox(problem, check) {
    if (!Share.available) return ""; // lawn kit: no site tracking
    const L = R.learning || {};
    const lines = [];
    let cls = "";
    const savedNow = Share.saved();
    const target = (L.minPairsForSite || 2) + 1;
    if (problem) { cls = " bad"; lines.push(`<p><strong>Your results weren't saved.</strong> ${esc(problem)} Your plan is below; press the button again to retry.</p>`); }
    else if (!thisSite) lines.push(`<p><strong>Tip:</strong> save this test under your garden's name in step 5 and test again next season. After ${target} tests, the advice starts fitting your own soil. <button type="button" class="link" id="start-tracking">Track my site</button></p>`);
    else {
      const name = esc(thisSite.name), n = SL.siteRecords(DATA, thisSite.code).length;
      if ([local.N, local.P, local.K].some(e => e.active && e.personal)) lines.push(`<p>${savedNow ? "Saved. " : ""}This plan is tuned to <strong>${name}</strong>'s own test history.</p>`);
      else lines.push(`<p>${savedNow ? "Saved: " : ""}<strong>${name}</strong> has ${Math.min(n, target)} of ${target} tests${savedNow ? "" : " (this one wasn't saved)"}.${n >= target ? " Personalized advice starts once the tests include PPF you recorded." : ""}</p>
        <div class="tip-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(n, target)}"><span style="width:${Math.round(Math.min(1, n / target) * 100)}%"></span></div>`);
      if (check) {
        const word = { P: "phosphorus", K: "potassium" };
        const sign = v => (v > 0 ? "+" : "") + v;
        lines.push(`<p><strong>Prediction check:</strong> ${Object.entries(check).map(([k, c]) => `${word[k]} expected ${sign(c.expected)} ppm, measured ${sign(c.measured)}`).join("; ")}. Thanks, every comparison sharpens the model.</p>`);
      }
      if (savedNow) {
        const next = new Date(`${savedNow.sampleDate || new Date().toISOString().slice(0, 10)}T12:00:00`); next.setFullYear(next.getFullYear() + 1);
        lines.push(`<p>Next test: around ${monthYear(next)}, same spots and depth. <a href="${calendarLink(thisSite.name, next)}" download="soil-test-reminder.ics">Add to calendar</a></p>`);
      }
    }
    const total = (DATA.records || []).length, every = L.auditEvery || 100;
    lines.push(`<p class="tip"><span>Did you know?</span> ${esc(TIPS[Math.floor(Math.random() * TIPS.length)])}</p>`);
    lines.push(`<p class="tip-community">${total} test${total === 1 ? "" : "s"} shared so far. The model gets a public check-up at ${(Math.floor(total / every) + 1) * every}. <a href="data.html#model-check">See it</a></p>`);
    return `<div class="tip-box${cls}">${lines.join("")}</div>`;
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const area = num("area_sqft");
    if (!area || area <= 0) { out.hidden = false; out.innerHTML = `<p class="warn">Please enter the area.</p>`; return; }
    const soil = {
      area_sqft: area, crop: form.elements.crop.value, bedType: form.elements.bedType.value,
      method: form.elements.method.value, month: Number(form.elements.month.value),
      pH: num("pH"), nitrateN_ppm: num("nitrateN_ppm"), sampleDepth_in: form.elements.sampleDepth_in.value,
      p_ppm: num("p_ppm"), k_ppm: num("k_ppm"), om_pct: num("om_pct"),
      p_band: band("p_band"), k_band: band("k_band"), om_band: band("om_band"), lead_band: band("lead_band"),
      co2Burst_ppm: num("co2Burst_ppm"), microbialBiomass: num("microbialBiomass"),
      soilECe: num("soilECe"), lead_ppm: num("lead_ppm"), arsenic_ppm: num("arsenic_ppm"),
      batchKey: form.elements.batchKey ? form.elements.batchKey.value : "",
      location: { plume: radio("loc_plume"), industrial: radio("loc_industrial"), oldBuilding: radio("loc_oldBuilding"), busyRoad: radio("loc_busyRoad") }
    };
    lastSoil = soil;
    let problem = "", check = null;
    try {
      if (Share.enabled()) {
        const c = Share.collect(soil);
        if (c.error) { Share.say(c.error); return; } // shown right above the button
        // The plan this person will see, including this test's own lesson for their site; it is stored with the test.
        const pending = c.body.siteCode ? Share.pendingRecord(c.body) : null;
        const withThis = pending ? SL.estimate({ ...DATA, records: [...(DATA.records || []), pending] }, R, { site: c.body.siteCode }) : local;
        c.body.plan = SL.planSummary(DigestateCalc.calculate(soil, D, R, T, withThis), R);
        const btn = form.querySelector("button[type=submit]");
        btn.disabled = true;
        const reply = await Share.send(c.body);
        btn.disabled = false;
        if (!reply.ok) problem = reply.message || "Please try again later.";
        else if (reply.site) {
          thisSite = SL.findSite(DATA, reply.site.code) || reply.site;
          local = SL.estimate(DATA, R, { site: thisSite.code });
          check = SL.predictionCheck(SL.previousAtSite(DATA, reply.record), reply.record, R);
        }
      }
      render(DigestateCalc.calculate(soil, D, R, T, local), statusBox(problem, check));
    } catch (err) { out.hidden = false; out.innerHTML = `<p class="warn">${esc(err.message)}</p>`; }
    out.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  out.addEventListener("click", e => { if (e.target.id === "start-tracking") Share.focus(); });

  window.addEventListener("beforeprint", () => out.querySelectorAll("details").forEach(d => { d.open = true; }));
  let lastSoil = null;
  const Share = window.ShareResults.setup({ form, getSoil: () => lastSoil, kitSlug: kit ? kit.slug : "lab", D, R, DATA, site: thisSite });

  // ---- "Step N of 5": follows the section being filled in or scrolled to ----
  const stepNow = document.getElementById("step-now");
  const steps = () => [...form.querySelectorAll(":scope > fieldset")].filter(f => !f.hidden).map(f => ({ f, n: parseInt(f.querySelector("legend").textContent, 10) })).filter(x => x.n);
  const showStep = f => { const all = steps(), cur = all.find(x => x.f === f) || all[0]; if (cur) stepNow.textContent = `Step ${cur.n} of ${Math.max(...all.map(x => x.n))}`; };
  form.addEventListener("focusin", e => showStep(e.target.closest("form > fieldset")));
  window.addEventListener("scroll", () => { const y = innerHeight * 0.35, cur = steps().filter(x => x.f.getBoundingClientRect().top < y).pop(); showStep(cur ? cur.f : null); }, { passive: true });
  showStep(null);

  // ---- Remember the last numbers typed in this browser (per kit), with "Start fresh" ----
  const MEM = "lastSoilInputs";
  const kitKey = kit ? kit.slug : "lab";
  const fields = () => [...form.elements].filter(el => el.name && !el.closest("#share") && el.type !== "submit" && el.type !== "button");
  const saveInputs = () => {
    const values = {};
    for (const el of fields()) { if (el.type === "radio") { if (el.checked) values[el.name] = el.value; } else if (el.type === "checkbox") values[el.name] = el.checked; else values[el.name] = el.value; }
    const modes = Object.fromEntries([...document.querySelectorAll(".field.banded")].map(d => [d.dataset.field, d.dataset.mode]));
    try { localStorage.setItem(MEM, JSON.stringify({ kit: kitKey, values, modes })); } catch {}
  };
  form.addEventListener("change", e => { if (!e.target.closest("#share")) saveInputs(); });
  form.addEventListener("click", e => { if (e.target.closest(".swap, #fill-example")) setTimeout(saveInputs, 0); });
  let mem = null; try { mem = JSON.parse(localStorage.getItem(MEM) || "null"); } catch {}
  if (mem && mem.kit === kitKey && mem.values) {
    for (const [f, m] of Object.entries(mem.modes || {})) { const d = document.querySelector(`.field.banded[data-field="${f}"]`); if (d && !d.hidden && d.dataset.mode !== m) d.querySelector(".swap").click(); }
    for (const el of fields()) {
      if (!(el.name in mem.values)) continue;
      const v = mem.values[el.name];
      if (el.type === "radio") el.checked = el.value === v; else if (el.type === "checkbox") el.checked = !!v; else if ([...(el.options || [])].length ? [...el.options].some(o => o.value === v) : true) el.value = v;
    }
    const note = document.getElementById("remembered");
    note.hidden = false;
    note.querySelector("button").addEventListener("click", () => {
      try { localStorage.removeItem(MEM); } catch {}
      const u = new URL(location.href); location.href = u.toString();
    });
  }

  function timingSteps(r) {
    if (!r.isFood) {
      return r.applications === 1 ? `<li>Apply in spring or early summer while the grass is growing, then water it in.</li>`
        : `<li>Apply in spring and summer while the grass is growing, at least ${r.daysBetween} days apart. Water in each dose.</li>`;
    }
    if (r.applications === 1) {
      return r.timing === "split" ? `<li>Apply 1 to 2 weeks before planting, or as a side-dressing beside growing plants.</li>`
                                  : `<li>Apply 1 to 2 weeks before planting.</li>`;
    }
    if (r.timing === "split") return `<li>Apply the first dose 1 to 2 weeks before planting. Apply the rest as side-dressings beside the plants, at least ${r.daysBetween} days apart.</li>`;
    if (r.timing === "preplantOrBetweenRows") return `<li>Space doses at least ${r.daysBetween} days apart. Apply before planting, or between rows well away from plants. Never on anything you will eat.</li>`;
    return `<li>Space doses at least ${r.daysBetween} days apart, all before planting. Plan ahead: ${r.applications} doses take about ${(r.applications - 1) * r.daysBetween} days.</li>`;
  }

  function shortTiming(r) {
    if (!r.isFood) return r.applications === 1 ? "spring or early summer, while it's growing" : `spring and summer, ${r.daysBetween}+ days apart`;
    if (r.applications === 1) return r.timing === "split" ? "1 to 2 weeks before planting, or beside growing plants" : "1 to 2 weeks before planting";
    if (r.timing === "split") return `first dose 1 to 2 weeks before planting, then beside the plants every ${r.daysBetween}+ days`;
    if (r.timing === "preplantOrBetweenRows") return `${r.daysBetween}+ days apart, before planting or between rows`;
    return `${r.daysBetween}+ days apart, all before planting (about ${(r.applications - 1) * r.daysBetween} days in total)`;
  }

  // Small "Why N days?" note under the harvest wait: where the number comes from, and what a passed batch means.
  function harvestWhy(r) {
    const RAW = R.daysBeforeHarvest.untreated || { touchesSoil: 120, offSoil: 90 };
    const chosen = lastSoil && lastSoil.batchKey ? (T.screens || []).find(x => DigestateCalc.batchStatus(x, R, new Date().toISOString().slice(0, 10)).key === lastSoil.batchKey) : DigestateCalc.latestScreen(T);
    const st = chosen ? DigestateCalc.batchStatus(chosen, R, new Date().toISOString().slice(0, 10)) : null;
    const passed = st && st.status === "ok" && st.ev.overall === "pass";
    let body;
    if (r.pathogenClass === "treatedTested") body = `<p>This PPF is listed as heat-treated and pathogen-tested. US food-safety rules let compost made by a proven heat treatment go on with no wait at all. The ${r.harvestDays} days here is a small extra margin for crops that touch the soil.</p>`;
    else body = `<p>It isn't arbitrary, but it is borrowed. It is the US organic rule for <strong>raw manure</strong> (USDA National Organic Program): ${RAW.touchesSoil} days before harvesting crops that touch the soil and ${RAW.offSoil} days for crops that don't. We use it as a cautious stand-in because this PPF is not yet confirmed as heat-treated. US rules don't set a waiting time specifically for food-waste digestate.</p>
      ${passed ? `<p><strong>${chosen.batchName ? `This batch (${esc(chosen.batchName)})` : "This batch"} passed every safety test posted on this site</strong>: metals under the US EPA "exceptional quality" limits, E. coli under ${(R.pathogenLimits || {}).ecoliMax_CFUperG || 1000} per gram and no Salmonella. Those are the same bacteria limits Europe sets for digestate and compost sold as fertilizer. Raw manure is usually spread with no testing at all, so a batch that passed has been checked far more thoroughly than raw manure. The wait stays the same until DVSA confirms how the batch was treated.</p>`
        : `<p>Once a batch passes the safety tests posted on this site (metals, E. coli and Salmonella), it will have been checked far more thoroughly than raw manure, which is usually spread with no testing at all.</p>`}`;
    return `<details class="inline why"><summary>Why ${r.harvestDays} days?</summary>${body}<p><small><a href="index.html#safety">See the safety tests</a></small></p></details>`;
  }

  // Gallons in things people have at home: cups, gallon jugs, five-gallon buckets (to the nearest half).
  function everyday(gal) {
    const half = x => Math.max(0.5, Math.round(x * 2) / 2);
    if (gal < 1) { const c = half(gal * 16); return `about ${c} cup${c > 1 ? "s" : ""}`; }
    if (gal < 5) { const j = half(gal); return `about ${j} gallon jug${j > 1 ? "s" : ""}`; }
    const b = half(gal / 5); return `about ${b} five-gallon bucket${b > 1 ? "s" : ""}`;
  }

  function render(r, status) {
    const stops = r.stops.map(w => `<div class="stop">✋ ${esc(w)}</div>`).join("");
    const warn = r.warnings.length ? `<div class="warn"><strong>⚠ Please note</strong><ul>${r.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : "";
    const notes = r.notes.map(n => `<li>${esc(n)}</li>`).join("");
    let headline, steps = "";
    if (r.stopped) headline = `<div class="plan-card stopped"><p class="big"><strong>Don't apply PPF to this bed right now.</strong></p>${stops}</div>`;
    else if (r.applications === 0) headline = `<div class="plan-card"><p class="big"><strong>No PPF needed for this bed this season.</strong> The soil already has enough nitrogen.</p></div>`;
    else {
      headline = `
      <div class="plan-card">
        <p class="big">Apply <strong>${r.totalDigestate_gal} gal</strong> of PPF to your ${r.area_sqft} sq ft ${r.isFood ? "bed" : "area"}, in <strong>${r.applications} dose${r.applications > 1 ? "s" : ""}</strong>.</p>
        <ul class="plan-lines">
          <li><span>Each dose</span> ${r.perApp_gal} gal PPF <small class="everyday">(<span>${everyday(r.perApp_gal)}</span>)</small> + ${r.perAppWater_gal} gal water <small class="everyday">(<span>${everyday(r.perAppWater_gal)}</span>)</small> (1 : ${r.dilutionParts})</li>
          <li><span>When</span> ${shortTiming(r)}</li>
          <li><span>Then</span> water it in or rake it in within 1 hour</li>
          ${r.isFood && r.harvestDays > 0 ? `<li><span>Harvest</span> wait ${r.harvestDays} days after the last dose ${harvestWhy(r)}</li>` : ""}
        </ul>
      </div>`;
      steps = `
      <details><summary>Step-by-step instructions</summary>
      <ol class="steps">
        <li>For each dose, measure <strong>${r.perApp_gal} gal (${r.perApp_L} L)</strong> of PPF, <span>${everyday(r.perApp_gal)}</span>.</li>
        <li>Mix it with <strong>${r.perAppWater_gal} gal (${r.perAppWater_L} L)</strong> of water, <span>${everyday(r.perAppWater_gal)}</span> <span>(1 part PPF to ${r.dilutionParts} parts water).</span></li>
        ${timingSteps(r)}
        <li>Water the bed lightly first so the soil is moist. Don't apply on top of straw mulch.</li>
        <li>Pour the mix evenly onto the soil, not on leaves or anything you will eat.</li>
        <li>Within 1 hour, water it in well or rake it into the top few inches of soil, so the nitrogen stays in the soil.</li>
        <li>Skip a dose if heavy rain is forecast within 24 hours.</li>
        <li>${!r.isFood ? "Keep people and pets off the area until it has been watered in and has dried." : r.harvestDays > 0 ? `Wait at least <strong>${r.harvestDays} days</strong> after the last dose before harvesting.` : "No waiting period is required before harvest, but keep PPF off the edible parts."}</li>
        <li>Store PPF in a closed container. Wear gloves, and wash hands and produce afterward.</li>
      </ol></details>`;
    }
    out.innerHTML = `
      ${status || ""}
      <h2>${r.isProvisional ? "Same-day plan (provisional)" : "Your PPF plan"}</h2>
      ${headline}
      ${warn}
      ${r.isProvisional ? `<p class="provisional-line"><small>Provisional: based on kit colour bands or missing results, so it leans cautious. Lab results will firm it up. <details class="inline"><summary>What's estimated</summary><ul>${r.provisional.map(p => `<li>${esc(p)}</li>`).join("")}</ul></details></small></p>` : ""}
      ${dataBox(r)}
      ${steps}
      <details><summary>About your soil</summary>
      <ul>
        <li><strong>pH:</strong> ${esc(r.pHAdvice)}</li>
        <li><strong>Phosphorus:</strong> ${r.pBand}. <strong>Potassium:</strong> ${r.kBand}. <strong>Microbial biomass:</strong> ${r.mbClass}.</li>
        ${notes}
        ${r.projectedPRise_ppm > 0 || r.projectedKRise_ppm > 0 ? `<li><strong>Next soil test:</strong> this plan should raise soil phosphorus by about ${r.projectedPRise_ppm} ppm and potassium by about ${r.projectedKRise_ppm} ppm (estimate from ${esc(r.projectionSource)}). Test again next year and share it to check!</li>` : ""}
      </ul></details>
      <details>
        <summary>Show the math</summary>
        <table>
          <tr><td>Crop nitrogen need (${esc(r.cropGroup)} feeder)</td><td>${r.need_lb100} lb N /100 sq ft</td></tr>
          <tr><td>Minus nitrate already in soil</td><td>${r.nitrateCredit_lb100}</td></tr>
          <tr><td>Minus N the soil will release (from ${r.bioCreditFrom})</td><td>${r.bioCredit_lb100}</td></tr>
          ${r.nBaseFactor && r.nBaseFactor !== 1 ? `<tr><td>Nitrogen baseline from the latest model check (approved by staff)</td><td>× ${r.nBaseFactor}</td></tr>` : ""}
          ${r.nFactor !== 1 ? `<tr><td>Local tuning from growers' results (${esc(r.nSource)})</td><td>× ${r.nFactor}</td></tr>` : ""}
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
    // Step-by-step as a tick-off checklist (big tap targets on a phone).
    out.querySelectorAll("ol.steps > li").forEach(li => {
      const label = document.createElement("label"); label.className = "tick";
      const box = document.createElement("input"); box.type = "checkbox";
      const span = document.createElement("span"); while (li.firstChild) span.appendChild(li.firstChild);
      label.append(box, span); li.appendChild(label);
    });
    out.hidden = false;
    out.scrollIntoView({ behavior: "smooth" });
  }
})();
