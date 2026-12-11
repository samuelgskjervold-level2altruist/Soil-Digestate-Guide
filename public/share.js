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
      <p><small>Repeat tests at the same garden or farm show how soil really changes after PPF. Once enough careful results are shared, the calculator tunes itself to local soils, and each site gets advice from its own history. Shared results are public on this website and may be used in DVSA research.</small></p>
      <form id="share-form" hidden novalidate>
        <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <input type="hidden" name="siteCode" value="${esc(preset ? preset.code : "")}">
        <fieldset>
          <legend>Which site is this soil from?</legend>
          <label class="radio"><input type="radio" name="siteKind" value="old" ${preset || listSites.length ? "checked" : ""}> One of the ${listName} already on the list</label>
          <label class="radio"><input type="radio" name="siteKind" value="new" ${preset || listSites.length ? "" : "checked"}> A new site</label>
          <div id="share-old">
            <label>Find your site by name <input type="search" id="site-search" placeholder="e.g. Sam's Garden" autocomplete="off"></label>
            <p id="site-picked" class="picked">${preset ? `Selected: <strong>${esc(preset.name)}</strong>` : "No site selected yet."}</p>
            <ul id="site-list" class="site-list"></ul>
            <small>Or type a site code: <input type="text" id="site-code-typed" class="inline" placeholder="site code" autocomplete="off"></small>
          </div>
          <div id="share-new">
            <div class="share-q"><strong>What kind of site?</strong>${radios("siteType", typeLabels, types[0])}</div>
            <label>Site name (shown publicly) <input type="text" name="siteName" maxlength="60" placeholder="e.g. Sam's Garden, or South Park P-Patch bed 4"></label>
            <small>A first name or nickname is fine. No surnames, street addresses, phone numbers or emails.</small>
            <label>Neighborhood (optional) <input type="text" name="neighborhood" maxlength="40" placeholder="e.g. South Park"></label>
            <div class="share-q"><strong>What kind of soil do you think it is?</strong>
              <small>Quick test: wet a spoonful of soil and squeeze it between thumb and finger. Gritty and falls apart = sandy. Sticky, makes a long ribbon = clay. In between = loamy.</small>
              ${radios("soilType", SL.SOIL_TYPES, "unsure")}</div>
            <label>How is it grown? <select name="setting">${Object.entries(SL.SETTINGS).map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}</select></label>
            <label>History <select name="history"><option value="newBed">New, or few years of compost/amendments</option><option value="establishedBed">Years of compost/amendments</option></select></label>
          </div>
        </fieldset>
        <fieldset>
          <legend>About the sample</legend>
          <label>Date you took the soil sample <input type="date" name="sampleDate" value="${today()}" max="${today()}"></label>
          <label class="check"><input type="checkbox" name="followedInstructions"> I followed the kit or lab instructions step by step</label>
          <label class="check"><input type="checkbox" name="mixedSpots"> I mixed soil from several spots in the bed, at the same depth</label>
          <label class="check"><input type="checkbox" name="sameSpotsAndDepth"> I sampled the same spots and depth as my last test here (leave empty if this is the first test)</label>
        </fieldset>
        <fieldset>
          <legend>Since your last shared test at this site</legend>
          <label class="radio"><input type="radio" name="appliedKind" value="first" checked> This is the first test I've shared for this site</label>
          <label class="radio"><input type="radio" name="appliedKind" value="none"> I applied no PPF since the last test</label>
          <label class="radio"><input type="radio" name="appliedKind" value="some"> I applied PPF since the last test</label>
          <div id="share-none" hidden>
            <label class="check"><input type="checkbox" name="comparison"> I left it without PPF on purpose, as a comparison (very useful for research!)</label>
          </div>
          <div id="share-applied" hidden>
            <p><small>List each time you applied PPF: the date and the gallons of undiluted PPF.</small></p>
            <div id="apps"></div>
            <button type="button" class="secondary small" id="add-app">+ Add another application</button>
            <label>On how many square feet? <input type="number" name="appliedArea" min="1" step="any"></label>
            <div class="share-q"><strong>How did the plants do on that PPF?</strong>
              <label class="radio"><input type="radio" name="outcome" value="hungry"> Pale, yellow or slow: they seemed hungry</label>
              <label class="radio"><input type="radio" name="outcome" value="healthy"> Healthy</label>
              <label class="radio"><input type="radio" name="outcome" value="tooMuch"> Very dark and leafy, few flowers or fruit: too much</label>
              <label class="radio"><input type="radio" name="outcome" value="" checked> Not sure, or I didn't follow the calculator's plan</label>
            </div>
          </div>
          <div id="share-amend" hidden class="share-q"><strong>Anything else added since the last test?</strong>
            ${Object.entries(SL.AMENDMENTS).map(([v, t]) => `<label class="check"><input type="checkbox" name="amend" value="${v}"> ${esc(t)}</label>`).join("")}
          </div>
        </fieldset>
        <label>Anything unusual? (optional) <input type="text" name="notes" maxlength="300" placeholder="e.g. flooded in March, new bed soil brought in"></label>
        <label class="check consent"><input type="checkbox" name="consent"> I agree that these results and the site's public name are shown on this website and may be used in DVSA research and publications. No personal details are collected.</label>
        <button type="submit" id="share-button">Share my results</button>
        <p id="share-msg" aria-live="polite"></p>
      </form>`;

    const f = box.querySelector("#share-form");
    const msg = box.querySelector("#share-msg");
    const pick = s => { f.elements.siteCode.value = s.code; box.querySelector("#site-picked").innerHTML = `Selected: <strong>${esc(s.name)}</strong> <small>(${count(s.code)} tests so far)</small>`; };
    const drawList = () => {
      const q = box.querySelector("#site-search").value.trim().toLowerCase();
      const shown = listSites.filter(s => !q || [s.name, s.neighborhood].join(" ").toLowerCase().includes(q)).slice(0, 30);
      box.querySelector("#site-list").innerHTML = shown.length ? shown.map(s => `<li><button type="button" class="link" data-code="${esc(s.code)}">${esc(s.name)}</button> <small>${esc([SL.SITE_TYPES[s.siteType], s.neighborhood, s.soilType && s.soilType !== "unsure" ? s.soilType + " soil" : ""].filter(Boolean).join(" · "))} · ${count(s.code)} tests</small></li>`).join("")
        : `<li><small>${listSites.length ? "No site with that name. Choose \"A new site\" to add it." : "No " + listName + " yet. Be the first: choose \"A new site\"."}</small></li>`;
    };
    box.querySelector("#site-list").addEventListener("click", e => { const b = e.target.closest("button[data-code]"); if (b) pick(listSites.find(s => s.code === b.dataset.code)); });
    box.querySelector("#site-search").addEventListener("input", drawList);
    box.querySelector("#site-code-typed").addEventListener("input", e => { f.elements.siteCode.value = e.target.value.trim().toLowerCase(); box.querySelector("#site-picked").textContent = "Using the code you typed."; });
    drawList();
    const appRow = (date = "", gallons = "") => box.querySelector("#apps").insertAdjacentHTML("beforeend",
      `<div class="app-row"><label>Date <input type="date" class="app-date" value="${esc(date)}" max="${today()}"></label><label>Gallons <input type="number" class="app-gal" min="0" step="any" value="${esc(gallons)}"></label></div>`);
    appRow();
    box.querySelector("#add-app").addEventListener("click", () => appRow());
    const sync = () => {
      const kind = f.querySelector("input[name=siteKind]:checked").value;
      box.querySelector("#share-old").hidden = kind !== "old";
      box.querySelector("#share-new").hidden = kind !== "new";
      const ak = f.querySelector("input[name=appliedKind]:checked").value;
      box.querySelector("#share-applied").hidden = ak !== "some";
      box.querySelector("#share-none").hidden = ak !== "none";
      box.querySelector("#share-amend").hidden = ak === "first";
    };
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
      const kind = f.querySelector("input[name=siteKind]:checked").value;
      const ak = f.querySelector("input[name=appliedKind]:checked").value;
      const body = {
        ticket, website: f.elements.website.value, consent: f.elements.consent.checked,
        siteCode: kind === "old" ? f.elements.siteCode.value.trim() : "",
        siteName: kind === "new" ? f.elements.siteName.value.trim() : "",
        profile: kind === "new" ? {
          siteType: (f.querySelector("input[name=siteType]:checked") || {}).value || types[0],
          neighborhood: f.elements.neighborhood.value.trim(),
          soilType: (f.querySelector("input[name=soilType]:checked") || {}).value || "unsure",
          setting: f.elements.setting.value, history: f.elements.history.value,
        } : null,
        sampleDate: f.elements.sampleDate.value, kit: kitSlug, crop: soil.crop, values,
        quality: { followedInstructions: f.elements.followedInstructions.checked, mixedSpots: f.elements.mixedSpots.checked, sameSpotsAndDepth: f.elements.sameSpotsAndDepth.checked },
        notes: f.elements.notes.value,
      };
      if (ak !== "first") body.amendmentsSinceLast = [...f.querySelectorAll("input[name=amend]:checked")].map(x => x.value);
      if (ak === "none") { body.appliedSinceLast = { gallons: 0, area_sqft: Number(f.elements.appliedArea.value) || soil.area_sqft }; body.comparison = f.elements.comparison.checked; }
      if (ak === "some") {
        const applications = [...box.querySelectorAll(".app-row")].map(r => ({ date: r.querySelector(".app-date").value, gallons: r.querySelector(".app-gal").value }))
          .filter(x => x.date || x.gallons);
        if (!applications.length || applications.some(x => !x.date || !(Number(x.gallons) > 0))) { msg.innerHTML = `<span class="error">Give a date and gallons for each PPF application.</span>`; return; }
        body.appliedSinceLast = { applications, area_sqft: f.elements.appliedArea.value, digestate: D };
        body.outcome = (f.querySelector("input[name=outcome]:checked") || {}).value || "";
      }
      if (kind === "old" && !body.siteCode) { msg.innerHTML = `<span class="error">Pick your site from the list, or choose "A new site".</span>`; return; }
      if (!body.consent) { msg.innerHTML = `<span class="error">Please tick the box agreeing to share (the last box above the button).</span>`; return; }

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
