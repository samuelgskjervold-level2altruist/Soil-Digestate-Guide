/* Shared soil data page: every site, how far local tuning has got, and one site's history (?site=code). */
(async function () {
  const { esc, fmtDate } = Site;
  const [H, P, R] = await Site.loadAll(["home.json", "page.json", "rules.json"]);
  Site.header("data.html", H);
  Site.footer(P);
  const SL = window.SoilLearning;
  const getJSON = u => fetch(u, { cache: "no-cache" }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const [rawData, dataSettings] = await Promise.all([SL.loadData(getJSON, "data/"), getJSON("content/soil-data-settings.json")]);
  const DATA = SL.applySettings(rawData, dataSettings || {});
  const el = document.getElementById("data-page");
  const code = (new URLSearchParams(location.search).get("site") || "").toLowerCase();
  const COLS = [["pH", "pH"], ["nitrateN_ppm", "Nitrate-N ppm"], ["p_ppm", "P ppm", "p_band"], ["k_ppm", "K ppm", "k_band"], ["om_pct", "OM %", "om_band"], ["soilECe", "Salts EC"], ["lead_ppm", "Lead ppm", "lead_band"], ["arsenic_ppm", "Arsenic ppm"]];
  const cell = (v, k, b) => v[k] !== undefined ? esc(v[k]) : b && v[b] ? `<span class="muted">${esc(v[b])} (kit)</span>` : "—";

  const profile = s => [SL.SITE_TYPES[s.siteType], s.neighborhood, s.soilType && s.soilType !== "unsure" ? s.soilType + " soil" : "soil type not sure", SL.SETTINGS[s.setting] || s.area].filter(Boolean).map(esc).join(" · ");
  function nStatus(e) {
    if (e.active) return `<li><strong>Nitrogen:</strong> tuned from how plants did (${esc(e.source)}): doses are ${e.factor >= 1 ? Math.round((e.factor - 1) * 100) + "% higher" : Math.round((1 - e.factor) * 100) + "% lower"} than the international starting point.</li>`;
    return `<li><strong>Nitrogen:</strong> using international averages. Tuning starts after ${e.needed} shared results that say how plants did on a plan; ${e.count} so far.</li>`;
  }
  function status(nut, e, label) {
    if (e.active) return `<li><strong>${label}:</strong> tuned to local data (${esc(e.source)}). Soil ${label.toLowerCase()} rises about ${e.value.toFixed(1)} ppm per lb applied per 100 sq ft (international starting value ${e.prior}).</li>`;
    return `<li><strong>${label}:</strong> using international averages. Local tuning starts after ${e.needed} careful repeat tests with digestate recorded; ${e.pairs} so far.</li>`;
  }

  if (code) {
    const site = SL.findSite(DATA, code);
    if (!site) { el.innerHTML = `<h1>Site not found</h1><p>No site has the code <strong>${esc(code)}</strong> yet. New results take about 2 minutes to appear. <a href="data.html">See all sites</a></p>`; return; }
    const recs = SL.siteRecords(DATA, code);
    const est = SL.estimate(DATA, R, { site: code });
    const rows = recs.map(r => {
      const a = r.appliedSinceLast;
      const OUT = { hungry: "plants seemed hungry", healthy: "plants healthy", tooMuch: "too much (very leafy)" };
      const dates = (a && a.applications || []).map(x => `${esc(x.gallons)} gal ${esc(x.date)}`).join(", ");
      const extra = (r.amendmentsSinceLast || []).map(x => SL.AMENDMENTS[x] || x).join(", ");
      const app = (!a ? "first test" : a.gallons === 0 ? (r.comparison ? "none (no-PPF comparison)" : "none")
        : `${esc(a.gallons)} gal on ${esc(a.area_sqft)} sq ft${dates ? " (" + dates + ")" : ""}${r.outcome ? "; " + OUT[r.outcome] : ""}`) + (extra ? `; also ${esc(extra)}` : "");
      const note = r.exclude ? "Left out: " + esc(r.excludeReason || "by staff") : r.flags && r.flags.length ? "Not used for tuning: " + esc(r.flags.join("; ")) : "";
      return `<tr${r.exclude || (r.flags && r.flags.length) ? ' class="untested"' : ""}><td>${fmtDate(r.sampleDate)}</td>${COLS.map(([k, , b]) => `<td>${cell(r.values || {}, k, b)}</td>`).join("")}<td>${app}</td><td>${esc(r.notes || "")}${note ? `<br><small>${note}</small>` : ""}<br><small class="muted">id ${esc(r.id)}</small></td></tr>`;
    }).join("");
    el.innerHTML = `
      <h1>${esc(site.name)}</h1>
      <p class="sub">${profile(site)} · site code <strong class="code">${esc(site.code)}</strong> · first shared ${fmtDate(site.created)}</p>
      <p><a class="button" href="calculator.html?site=${encodeURIComponent(site.code)}">Open the calculator for this site</a></p>
      <h2>Soil tests over time</h2>
      ${recs.length ? `<div class="scroll"><table class="tox history"><tr><th>Sampled</th>${COLS.map(c => `<th>${c[1]}</th>`).join("")}<th>Digestate since last test</th><th>Notes</th></tr>${rows}</table></div>` : "<p>No results yet.</p>"}
      <h2>What the calculator uses here</h2>
      <ul>${nStatus(est.N)}${status("P", est.P, "Phosphorus")}${status("K", est.K, "Potassium")}</ul>
      <p><small>Tuning can raise or lower doses, cautiously and within set limits. Safety limits (lead, arsenic, metals, bacteria, salts, season, yearly nitrogen cap) never change.</small></p>
      <p><a href="data.html">All sites</a></p>`;
    return;
  }

  const est = SL.estimate(DATA, R, {});
  // Public model check: every auditEvery shared tests, predicted vs measured across everyone's data.
  // It only suggests; staff adopt a change in Pages CMS (Rules > Shared soil data tuning), which reaches every user.
  function modelCheck() {
    const A = SL.audits(DATA, R);
    const row = (label, e, unit, fmt) => `<tr><td>${label}</td><td>${e.pairs ?? e.answers}</td><td>${fmt(e)}</td><td>${e.ready ? (Math.abs(e.change_pct) >= 5 ? `<strong>${e.suggested}${unit}</strong> (${e.change_pct > 0 ? "+" : ""}${e.change_pct}%)` : "no change needed") : `needs ${A.now.minPairs}`}</td></tr>`;
    const table = a => `<table class="tox"><tr><th>What</th><th>Comparisons</th><th>Model vs measured</th><th>Suggested</th></tr>
      ${row("Soil P rise per lb P₂O₅ /100 sq ft", a.P, " ppm", e => e.measured !== undefined ? `model ${e.model}, measured ${e.measured} ppm` : `model ${e.model}`)}
      ${row("Soil K rise per lb K₂O /100 sq ft", a.K, " ppm", e => e.measured !== undefined ? `model ${e.model}, measured ${e.measured} ppm` : `model ${e.model}`)}
      ${row("Nitrogen baseline (plant answers)", a.N, "×", e => e.answers ? `${e.hungry} hungry, ${e.healthy} healthy, ${e.tooMuch} too much (now ×${e.current})` : `now ×${e.current}`)}</table>`;
    return `<h2 id="model-check">Model check</h2>
      <p>Every ${A.now.every} shared tests, the calculator's starting model is checked against what soils and plants actually did, using everyone's results. Suggestions are cautious (at most ${Math.round((R.learning.auditMaxStep ?? 0.25) * 100)}% per check) and only take effect when DVSA staff approve them, so improvements reach everyone, including people who don't track a site.</p>
      ${A.milestone ? `<h3>Check at ${A.milestone.tests} tests (rules ${esc(A.milestone.modelVersion)})</h3>${table(A.milestone)}` : `<p>The first check runs at ${A.next} shared tests (${A.total} so far).</p>`}
      <details><summary>Right now, all ${A.total} tests</summary>${table(A.now)}</details>
      <p><small>Staff: to adopt a suggestion, open Pages CMS, Rules, "Shared soil data tuning", and change the starting value (P or K) or the nitrogen baseline, then raise the rules version. Each saved test stores the rules version and the advice it got, so research can compare model versions.</small></p>`;
  }
  const sites = DATA.sites || [];
  const count = c => (DATA.records || []).filter(r => r.site === c).length;
  el.innerHTML = `
    <h1>Shared soil data</h1>
    <p class="sub">Gardeners and farmers who get careful soil test results can save them from the calculator (step 5, "Track this site over time"). Repeat tests at the same site show how soil really changes after digestate, and help tune the calculator to local soils.</p>
    <h2>How far local tuning has got</h2>
    <ul>${nStatus(est.N)}${status("P", est.P, "Phosphorus")}${status("K", est.K, "Potassium")}</ul>
    <p><small>${(DATA.records || []).length} results shared from ${sites.length} sites. Shared results are public. Results with impossible numbers are refused, and big jumps are kept but left out of tuning.</small></p>
    ${modelCheck()}
    <h2>For researchers</h2>
    <p>Every shared result as one spreadsheet (CSV): site profile, sample date and depth, lab or kit method, crop, each PPF application date and amount, other amendments, no-PPF comparison sites, plant outcome and quality flags. Shared results are public and contributors agreed they may be used in DVSA research. <button type="button" class="secondary small" id="csv">Download all shared data (CSV)</button>
    <br><small>Live link for spreadsheets: <code>${esc(location.origin)}/data/soil-data.csv</code>. In Google Sheets, type <code>=IMPORTDATA("${esc(location.origin)}/data/soil-data.csv")</code> in cell A1 and it stays up to date.</small></p>
    <h2>Sites</h2>
    ${sites.length ? `<table class="tox"><tr><th>Site</th><th>Profile</th><th>Tests</th></tr>${sites.map(s => `<tr><td><a href="data.html?site=${encodeURIComponent(s.code)}">${esc(s.name)}</a></td><td>${profile(s)}</td><td>${count(s.code)}</td></tr>`).join("")}</table>` : "<p>No sites yet. Be the first: tick \"Track this site over time\" in the calculator.</p>"}`;
  document.getElementById("csv").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([SL.toCSV(DATA)], { type: "text/csv" }));
    a.download = `shared-soil-data-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  });
})();
