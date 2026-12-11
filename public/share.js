/* "I got good data!" panel on the calculator page. Sends one soil test to /api/share-results.
 * Shared results are public on the site (site profile, soil numbers), so no personal details are asked for.
 * A "site" is one garden, garden bed or farm (no lawns), with its own profile and testing history.
 * Farm kits share into the list of farms; garden kits into community and personal gardens. */
window.ShareResults = (function () {
  const API = "/api/share-results";
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const mySites = () => { try { return JSON.parse(localStorage.getItem("mySoilSites") || "[]"); } catch { return []; } };
  const remember = site => { const list = mySites().filter(s => s.code !== site.code); list.unshift({ code: site.code, name: site.name }); localStorage.setItem("mySoilSites", JSON.stringify(list.slice(0, 10))); };
  const KEYS = ["pH", "nitrateN_ppm", "p_ppm", "k_ppm", "om_pct", "soilECe", "co2Burst_ppm", "microbialBiomass", "lead_ppm", "arsenic_ppm", "p_band", "k_band", "om_band", "lead_band", "sampleDepth_in"];

  function setup({ form, getSoil, kitSlug, D, R, DATA, site }) {
    const box = document.getElementById("share");
    let ticket = "";
    const SL = window.SoilLearning;
    const types = SL.siteTypesForKit(kitSlug);
    if (!types.length) return { show() {} }; // lawn kit: yards are left out of shared data
    const radios = (name, obj, checked) => Object.entries(obj).map(([v, t]) => `<label class="radio"><input type="radio" name="${name}" value="${v}"${v === checked ? " checked" : ""}> ${esc(t)}</label>`).join("");
    const typeLabels = Object.fromEntries(types.map(t => [t, SL.SITE_TYPES[t]]));
    const listSites = (DATA.sites || []).filter(s => types.includes(s.siteType || "communityGarden"));
    const count = c => (DATA.records || []).filter(r => r.site === c).length;
    const known = mySites().map(s => s.code);
    const preset = site && types.includes(site.siteType || "communityGarden") ? site : listSites.find(s => known.includes(s.code)) || null;
    const listName = types.length === 1 && types[0] === "farm" ? "farms" : types.includes("farm") ? "gardens and farms" : "gardens";

    box.innerHTML = `
      <h2>I got good data!</h2>
      <label class="check share-toggle"><input type="checkbox" id="share-on"> Share my data to improve predictions in my area and at my site</label>
      <form id="share-form" hidden novalidate>
        <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <input type="hidden" name="siteCode" value="${esc(preset ? preset.code : "")}">
        <input type="hidden" name="siteKind" value="${preset || listSites.length ? "old" : "new"}">
        <div id="share-old">
          <label>Your site <input type="search" id="site-search" placeholder="Search by name, e.g. Sam's Garden" autocomplete="off"></label>
          <p id="site-picked" class="picked">${preset ? `Selected: <strong>${esc(preset.name)}</strong>` : ""}</p>
          <ul id="site-list" class="site-list"></ul>
          <button type="button" class="link" id="go-new">+ My site isn't listed: add it</button>
        </div>
        <div id="share-new">
          <label>New site name (shown publicly) <input type="text" name="siteName" maxlength="60" placeholder="e.g. Sam's Garden"></label>
          <small>First names or nicknames only. No addresses, surnames or phone numbers.</small>
          ${types.length > 1 ? `<div class="share-q inline-radios">${radios("siteType", typeLabels, types[0])}</div>` : ""}
          <div class="share-q"><strong>Soil type (your best guess)</strong> <small>Squeeze wet soil: gritty = sandy, sticky ribbon = clay, in between = loamy.</small>
            <div class="inline-radios">${radios("soilType", { sandy: "Sandy", loamy: "Loamy", clay: "Clay", unsure: "Not sure" }, "unsure")}</div></div>
          ${listSites.length ? `<button type="button" class="link" id="go-old">Back to the list</button>` : ""}
        </div>
        <div id="share-since">
          <div class="share-q"><strong>Since your last test here:</strong>
            <div class="inline-radios">
              <label class="radio"><input type="radio" name="appliedKind" value="some" checked> I applied PPF</label>
              <label class="radio"><input type="radio" name="appliedKind" value="none"> No PPF (a comparison)</label>
            </div></div>
          <div id="share-applied">
            <div id="apps"></div>
            <button type="button" class="link" id="add-app">+ Add another application</button>
            <label>How did the plants do? <select name="outcome"><option value="">Not sure</option><option value="hungry">Pale or slow: seemed hungry</option><option value="healthy">Healthy</option><option value="tooMuch">Very leafy, few fruits: too much</option></select></label>
          </div>
        </div>
        <details class="share-more"><summary>More details (optional)</summary>
          <label>Sample date <input type="date" name="sampleDate" value="${today()}" max="${today()}"></label>
          <label class="check"><input type="checkbox" name="differentSpots"> I sampled different spots or a different depth than last time</label>
          <label>PPF went on how many square feet? <input type="number" name="appliedArea" min="1" step="any"></label>
          <div class="share-q"><strong>Also added since the last test:</strong> <div class="inline-radios">${Object.entries(SL.AMENDMENTS).map(([v, t]) => `<label class="check"><input type="checkbox" name="amend" value="${v}"> ${esc(t.replace(/ \(.*\)/, ""))}</label>`).join("")}</div></div>
          <label>Neighborhood <input type="text" name="neighborhood" maxlength="40" placeholder="e.g. South Park"></label>
          <label>How is it grown? <select name="setting">${Object.entries(SL.SETTINGS).map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}</select></label>
          <label>Anything unusual? <input type="text" name="notes" maxlength="300" placeholder="e.g. flooded in March"></label>
        </details>
        <p class="ack"><small>By sharing, you confirm you followed the kit steps (soil mixed from several spots, same spots and depth as last time) and agree that these results and the site name are public on this website and may be used in DVSA research. No personal details are collected.</small></p>
        <button type="submit" id="share-button">Agree and share</button>
        <p id="share-msg" aria-live="polite"></p>
      </form>`;

    const f = box.querySelector("#share-form");
    const msg = box.querySelector("#share-msg");
    const pick = s => { f.elements.siteCode.value = s.code; box.querySelector("#site-picked").innerHTML = `Selected: <strong>${esc(s.name)}</strong> <small>(${count(s.code)} tests so far)</small>`; };
    const drawList = () => {
      const q = box.querySelector("#site-search").value.trim().toLowerCase();
      const shown = listSites.filter(s => !q || [s.name, s.neighborhood].join(" ").toLowerCase().includes(q)).slice(0, 20);
      box.querySelector("#site-list").innerHTML = shown.length ? shown.map(s => `<li><button type="button" class="link" data-code="${esc(s.code)}">${esc(s.name)}</button> <small>${esc([SL.SITE_TYPES[s.siteType], s.neighborhood].filter(Boolean).join(" · "))} · ${count(s.code)} tests</small></li>`).join("")
        : `<li><small>No site with that name.</small></li>`;
    };
    const setKind = k => { f.elements.siteKind.value = k; sync(); };
    box.querySelector("#site-list").addEventListener("click", e => { const b = e.target.closest("button[data-code]"); if (b) pick(listSites.find(s => s.code === b.dataset.code)); });
    box.querySelector("#site-search").addEventListener("input", drawList);
    box.querySelector("#go-new").addEventListener("click", () => setKind("new"));
    if (box.querySelector("#go-old")) box.querySelector("#go-old").addEventListener("click", () => setKind("old"));
    drawList();
    const appRow = () => box.querySelector("#apps").insertAdjacentHTML("beforeend",
      `<div class="app-row"><label>PPF applied on <input type="date" class="app-date" max="${today()}"></label><label>Gallons (undiluted) <input type="number" class="app-gal" min="0" step="any"></label></div>`);
    appRow();
    box.querySelector("#add-app").addEventListener("click", appRow);
    function sync() {
      const kind = f.elements.siteKind.value;
      box.querySelector("#share-old").hidden = kind !== "old";
      box.querySelector("#share-new").hidden = kind !== "new";
      box.querySelector("#share-since").hidden = kind === "new"; // a new site's first test has no "since last test"
      box.querySelector("#share-applied").hidden = f.querySelector("input[name=appliedKind]:checked").value !== "some";
    }
    f.addEventListener("change", sync); sync();
    box.querySelector("#share-on").addEventListener("change", e => {
      f.hidden = !e.target.checked;
      if (e.target.checked && !ticket) fetch(API).then(r => r.json()).then(s => {
        ticket = s.ticket || "";
        if (!s.ready) msg.innerHTML = `<span class="error">Sharing is not switched on yet on this website.</span>`;
      }).catch(() => {});
      if (e.target.checked && !f.elements.appliedArea.value) f.elements.appliedArea.value = form.elements.area_sqft.value;
    });

    f.addEventListener("submit", async e => {
      e.preventDefault();
      const soil = getSoil();
      if (!soil) { msg.innerHTML = `<span class="error">Press "Get application instructions" first.</span>`; return; }
      const values = {};
      for (const k of KEYS) if (soil[k] !== null && soil[k] !== undefined && soil[k] !== "") values[k] = soil[k];
      const kind = f.elements.siteKind.value;
      const first = kind === "new";
      const ak = f.querySelector("input[name=appliedKind]:checked").value;
      const body = {
        ticket, website: f.elements.website.value, consent: true, // pressing "Agree and share" is the one acknowledgment
        siteCode: first ? "" : f.elements.siteCode.value.trim(),
        siteName: first ? f.elements.siteName.value.trim() : "",
        profile: first ? {
          siteType: (f.querySelector("input[name=siteType]:checked") || {}).value || types[0],
          neighborhood: f.elements.neighborhood.value.trim(),
          soilType: (f.querySelector("input[name=soilType]:checked") || {}).value || "unsure",
          setting: f.elements.setting.value, history: soil.bedType,
        } : null,
        sampleDate: f.elements.sampleDate.value || today(), kit: kitSlug, crop: soil.crop, values,
        quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: !first && !f.elements.differentSpots.checked },
        notes: f.elements.notes.value,
      };
      if (!first) {
        body.amendmentsSinceLast = [...f.querySelectorAll("input[name=amend]:checked")].map(x => x.value);
        const area = Number(f.elements.appliedArea.value) || soil.area_sqft;
        if (ak === "none") { body.appliedSinceLast = { gallons: 0, area_sqft: area }; body.comparison = true; }
        else {
          const applications = [...box.querySelectorAll(".app-row")].map(r => ({ date: r.querySelector(".app-date").value, gallons: r.querySelector(".app-gal").value })).filter(x => x.date || x.gallons);
          if (!applications.length || applications.some(x => !x.date || !(Number(x.gallons) > 0))) { msg.innerHTML = `<span class="error">Give the date and gallons for each PPF application (or choose "No PPF").</span>`; return; }
          body.appliedSinceLast = { applications, area_sqft: area, digestate: D };
          body.outcome = f.elements.outcome.value;
        }
      }
      if (!first && !body.siteCode) { msg.innerHTML = `<span class="error">Pick your site from the list, or add it.</span>`; return; }
      if (first && body.siteName.length < 3) { msg.innerHTML = `<span class="error">Please give your site a name.</span>`; return; }

      const btn = box.querySelector("#share-button");
      btn.disabled = true; msg.textContent = "Sharing…";
      let data;
      try {
        const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        data = await r.json().catch(() => ({ ok: false, message: "The website did not answer properly. Please try again later." }));
      } catch { data = { ok: false, message: "Could not reach the website. Check your internet connection and try again." }; }
      btn.disabled = false;
      if (!data.ok) { msg.innerHTML = `<span class="error">${esc(data.message)}</span>`; return; }
      if (data.ignored) { f.hidden = true; return; }
      remember(data.site);
      const link = `data.html?site=${encodeURIComponent(data.site.code)}`;
      f.hidden = true;
      box.querySelector("#share-on").closest("label").hidden = true;
      box.insertAdjacentHTML("beforeend", `
        <div class="share-done">
          <p class="big">Thank you! Your results are saved.</p>
          ${(() => { const n = count(data.site.code) + 1, need = Math.max(0, ((R.learning || {}).minPairsForSite || 2) + 1 - n);
            return `<p class="counter">🌱 That's test <strong>#${n}</strong> at ${esc(data.site.name)}, and result <strong>#${(DATA.records || []).length + 1}</strong> for the whole community.
            ${need ? `${need} more careful test${need === 1 ? "" : "s"} with PPF recorded and this site starts getting its own tuning.` : "Your site's own history now counts toward its recommendations."}</p>`; })()}
          <p>Your site code is <strong class="code">${esc(data.site.code)}</strong>. Write it down (or on your kit) and use it every time you test this soil.</p>
          ${data.record.flags && data.record.flags.length ? `<p class="warn">Some numbers changed a lot since the last test here, so this result is kept but not used for tuning: ${esc(data.record.flags.join("; "))}. Retesting is a great way to check!</p>` : ""}
          <p><a href="${link}">See this site's history</a> (new results appear within about 2 minutes) · <a href="calculator.html?site=${encodeURIComponent(data.site.code)}${kitSlug !== "lab" ? "&kit=" + encodeURIComponent(kitSlug) : ""}">bookmark this site's calculator</a></p>
        </div>`);
    });

    return { show() { box.hidden = false; } };
  }
  return { setup };
})();
