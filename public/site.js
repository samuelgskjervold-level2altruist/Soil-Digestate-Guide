/* Shared helpers for every page: loading content, header/nav, footer, PPF safety panel. */
window.Site = (function () {
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const load = f => fetch("content/" + f, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
  const loadAll = async files => {
    try { return await Promise.all(files.map(load)); }
    catch (e) {
      document.querySelector("main").insertAdjacentHTML("afterbegin", '<p class="warn">Could not load the site content. If you opened this file straight from your computer, preview it with a local server instead (see README).</p>');
      throw e;
    }
  };
  const fmtDate = d => {
    if (!d) return "date not given";
    const x = new Date(String(d).length === 10 ? d + "T12:00:00" : d);
    return isNaN(x) ? String(d) : x.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  };

  function header(active, H) {
    const el = document.getElementById("site-header");
    const links = [["index.html", "Home"], ["kits.html", "Soil test kits"], ["calculator.html", "Calculator"], ["batches.html", "PPF batches"], ["data.html", "Shared soil data"]];
    el.innerHTML = `
      <a class="brand" href="index.html">${H.logoUrl ? `<img src="${esc(H.logoUrl)}" alt="" class="logo">` : ""}<span>${esc(H.siteName || "DVSA Soil & Digestate")}</span></a>
      <nav aria-label="Main">${links.map(([href, label]) => `<a href="${href}"${href === active ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
      ${window.I18n ? I18n.switcher() : ""}`;
  }
  function footer(P) {
    const el = document.getElementById("site-footer");
    if (el && P.footer) el.querySelector(".footer-text").textContent = P.footer;
    // "Questions? Contact DVSA" (Pages CMS: Calculator page > contact text and link)
    if (el && P.contact) el.insertAdjacentHTML("beforeend", `<p class="contact">${P.contactUrl ? `<a href="${esc(P.contactUrl)}">${esc(P.contact)}</a>` : `${esc(P.contact)} (contact details coming soon)`}</p>`);
  }

  const LABEL = { reportOnly: "Lab report posted: open the PDF to see the results", pass: "Within safe limits", fail: "Above a safe limit", partial: "Within limits so far (some tests not done)", untested: "Not tested yet", noLimit: "No set limit" };
  function renderSafety(el, T, R) {
    const screens = [...(T.screens || [])].sort((a, b) => String(b.sampleDate || "").localeCompare(String(a.sampleDate || "")));
    const head = `<h2>${esc(T.heading || "Digestate safety test results")}</h2>${T.intro ? `<p>${esc(T.intro)}</p>` : ""}`;
    if (!screens.length) { el.innerHTML = head + `<div class="pill untested">No test results have been posted yet.</div>`; return; }
    const latest = screens[0];
    const ev = DigestateCalc.evaluateScreen(latest, R);
    // A posted lab report with no numbers typed in: show it as "report posted", not "not tested".
    if (ev.overall === "untested" && latest.reportUrl) ev.overall = "reportOnly";
    const rows = ev.items.map(i => `<tr class="${i.status}"><td>${esc(i.name)}</td><td>${i.value === null ? "—" : esc(i.value) + " " + esc(i.unit)}</td><td>${i.limit === null ? "—" : esc(i.limit) + (typeof i.limit === "number" ? " " + esc(i.unit) : "")}</td><td>${LABEL[i.status]}</td></tr>`).join("");
    const history = screens.map(s => { const e = DigestateCalc.evaluateScreen(s, R); if (e.overall === "untested" && s.reportUrl) e.overall = "reportOnly"; return `<tr class="${e.overall}"><td>${fmtDate(s.sampleDate)}</td><td>${esc(s.batchName)}</td><td>${esc(s.lab)}</td><td>${LABEL[e.overall]}</td><td>${s.reportUrl ? `<a href="${esc(s.reportUrl)}" target="_blank" rel="noopener">Report</a>` : ""}</td></tr>`; }).join("");
    el.innerHTML = head + `
      <div class="pill ${ev.overall}">${LABEL[ev.overall]}</div>
      <p><strong>Latest sample:</strong> ${fmtDate(latest.sampleDate)}${latest.batchName ? " · " + esc(latest.batchName) : ""}${latest.lab ? " · tested by " + esc(latest.lab) : ""}${latest.reportUrl ? ` · <a href="${esc(latest.reportUrl)}" target="_blank" rel="noopener">full lab report</a>` : ""}</p>
      ${ev.failed.length ? `<div class="stop">✋ Above the safe limit: ${ev.failed.map(i => esc(i.name)).join(", ")}. Do not use this batch.</div>` : ""}
      ${latest.notes ? `<p>${esc(latest.notes)}</p>` : ""}
      <details><summary>See every result from this test</summary>
        <table class="tox"><tr><th>Test</th><th>Result</th><th>Safe limit</th><th></th></tr>${rows}</table>
        <p><small>Metal limits: US EPA "exceptional quality" levels for land-applied material (40 CFR 503). Bacteria limits: UK PAS 110 digestate standard.</small></p>
      </details>
      ${(() => { const st = DigestateCalc.batchStatus(latest, R, new Date().toISOString().slice(0, 10)); return st.useBy ? `<p><strong>Use by:</strong> ${fmtDate(st.useBy)}${st.expired ? ' <span class="pill fail">past its use-by date</span>' : ""}</p>` : ""; })()}
      <p><a class="button secondary" href="batches.html">Find your batch in the batch library</a></p>
      ${screens.length > 1 ? `<details><summary>All past tests (${screens.length})</summary><table class="tox"><tr><th>Sampled</th><th>Batch</th><th>Lab</th><th>Result</th><th></th></tr>${history}</table></details>` : ""}`;
  }

  return { esc, load, loadAll, fmtDate, header, footer, renderSafety };
})();
