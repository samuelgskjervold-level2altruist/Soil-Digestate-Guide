/* "Track this site over time" box inside the calculator form (step 5, just above the Generate button).
 * When it is ticked, pressing Generate saves the soil test to /api/share-results, then shows the plan.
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
    if (!types.length) { box.hidden = true; return { available: false, enabled: () => false, saved: () => null, focus() {} }; } // lawn kit: yards are left out of shared data
    const radios = (name, obj, checked) => Object.entries(obj).map(([v, t]) => `<label class="radio"><input type="radio" name="${name}" value="${v}"${v === checked ? " checked" : ""}> ${esc(t)}</label>`).join("");
    const typeLabels = Object.fromEntries(types.map(t => [t, SL.SITE_TYPES[t]]));
    const listSites = (DATA.sites || []).filter(s => types.includes(s.siteType || "communityGarden"));
    const count = c => (DATA.records || []).filter(r => r.site === c).length;
    const known = mySites().map(s => s.code);
    const preset = site && types.includes(site.siteType || "communityGarden") ? site : listSites.find(s => known.includes(s.code)) || null;
    const listName = types.length === 1 && types[0] === "farm" ? "farms" : types.includes("farm") ? "gardens and farms" : "gardens";

    box.innerHTML = `
      <legend>5. Track this site over time (optional)</legend>
      <p class="share-why"><small>Testing the same garden or farm again later? Save each test under the site's name. After a few tests the calculator learns how <em>your</em> soil responds to PPF and tailors the advice to it.</small></p>
      <label class="check share-toggle"><input type="checkbox" id="share-on"${preset ? " checked" : ""}> Save these results to my ${listName === "farms" ? "farm" : "garden or farm"} when I get my instructions</label>
      <p id="share-saved" class="picked" hidden></p>
      <div id="share-form" hidden>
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
          <label>Anything unusual? <input type="text" name="sampleNotes" maxlength="300" placeholder="e.g. flooded in March"></label>
        </details>
        <p class="ack"><small>By saving, you confirm you followed the kit steps (soil mixed from several spots, same spots and depth as last time) and agree that these results and the site name are public on this website and may be used in DVSA research. No personal details are collected.</small></p>
        <p id="share-msg" aria-live="polite"></p>
      </div>`;

    const f = box.querySelector("#share-form");
    f.elements = new Proxy({}, { get: (_, n) => f.querySelector(`[name="${n}"]`) }); // same field lookups as a form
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
    box.querySelector("#site-search").addEventListener("keydown", e => { if (e.key === "Enter") e.preventDefault(); }); // don't submit the whole form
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
    const toggle = box.querySelector("#share-on");
    const getTicket = () => { if (!ticket) fetch(API).then(r => r.json()).then(s => {
      ticket = s.ticket || "";
      if (!s.ready) msg.innerHTML = `<span class="error">Saving results is not switched on yet on this website.</span>`;
    }).catch(() => {}); };
    const button = form.querySelector("button[type=submit]");
    const onToggle = () => {
      f.hidden = !toggle.checked;
      button.textContent = toggle.checked ? "Save my results and get instructions" : "Get application instructions";
      if (toggle.checked) { getTicket(); if (!f.elements.appliedArea.value) f.elements.appliedArea.value = form.elements.area_sqft.value; }
    };
    toggle.addEventListener("change", onToggle); onToggle();
    box.hidden = false;
    let saved = null; // { site, n } once this page has saved a test

    // Reads the box. Returns { body } ready to send, or { error } to show the person.
    function collect(soil) {
      const values = {};
      for (const k of KEYS) if (soil[k] !== null && soil[k] !== undefined && soil[k] !== "") values[k] = soil[k];
      const kind = f.elements.siteKind.value;
      const first = kind === "new";
      const ak = f.querySelector("input[name=appliedKind]:checked").value;
      const body = {
        ticket, website: f.elements.website.value, consent: true, // ticking the box and pressing the button is the one acknowledgment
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
        notes: f.elements.sampleNotes.value,
      };
      if (!first) {
        body.amendmentsSinceLast = [...f.querySelectorAll("input[name=amend]:checked")].map(x => x.value);
        const area = Number(f.elements.appliedArea.value) || soil.area_sqft;
        if (ak === "none") { body.appliedSinceLast = { gallons: 0, area_sqft: area }; body.comparison = true; }
        else {
          const applications = [...box.querySelectorAll(".app-row")].map(r => ({ date: r.querySelector(".app-date").value, gallons: r.querySelector(".app-gal").value })).filter(x => x.date || x.gallons);
          if (!applications.length || applications.some(x => !x.date || !(Number(x.gallons) > 0))) return { error: `In step 5, give the date and gallons for each PPF application since your last test (or choose "No PPF").` };
          body.appliedSinceLast = { applications, area_sqft: area, digestate: D };
          body.outcome = f.elements.outcome.value;
        }
      }
      if (!first && !body.siteCode) return { error: "In step 5, pick your site from the list, or add it." };
      if (first && body.siteName.length < 3) return { error: "In step 5, please give your site a name (for example Sam's Garden)." };
      return { body };
    }

    // What the website will store, worked out here first so the plan can already learn from this test.
    function pendingRecord(body) {
      const ap = body.appliedSinceLast;
      const rec = { id: "pending", site: body.siteCode, sampleDate: body.sampleDate, values: SL.cleanValues(body.values).values, quality: { followedInstructions: true, mixedSpots: true, ...body.quality } };
      if (ap) rec.appliedSinceLast = { ...ap, gallons: ap.applications ? ap.applications.reduce((t, x) => t + Number(x.gallons), 0) : ap.gallons };
      if (body.outcome) rec.outcome = body.outcome;
      const prev = SL.previousAtSite(DATA, rec);
      const flags = SL.jumpFlags(prev, rec);
      if (flags.length) rec.flags = flags;
      return rec;
    }

    // Sends it. Returns the website's reply; on success the new site/record are added to DATA so the plan can use them.
    async function send(body) {
      msg.textContent = "Saving…";
      let data;
      try {
        const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        data = await r.json().catch(() => ({ ok: false, message: "The website did not answer properly. Please try again later." }));
      } catch { data = { ok: false, message: "Could not reach the website. Check your internet connection and try again." }; }
      if (!data.ok) { msg.innerHTML = `<span class="error">${esc(data.message)}</span>`; return data; }
      msg.textContent = "";
      if (data.ignored) return data;
      if (!(DATA.sites || []).some(s => s.code === data.site.code)) (DATA.sites = DATA.sites || []).push(data.site);
      (DATA.records = DATA.records || []).push(data.record);
      remember(data.site);
      saved = { site: data.site, n: count(data.site.code), sampleDate: data.record.sampleDate };
      toggle.checked = false; onToggle();
      toggle.closest("label").hidden = true;
      const saidEl = box.querySelector("#share-saved");
      saidEl.hidden = false;
      saidEl.innerHTML = `✓ Saved as test <strong>#${saved.n}</strong> at <strong>${esc(data.site.name)}</strong> (site code <span class="code">${esc(data.site.code)}</span>). To save a different test, reload the page.`;
      return data;
    }

    return {
      available: true,
      enabled: () => toggle.checked && !saved,
      saved: () => saved,
      collect, send, pendingRecord,
      say(text) { msg.innerHTML = `<span class="error">${esc(text)}</span>`; msg.scrollIntoView({ behavior: "smooth", block: "center" }); },
      focus() { toggle.checked = true; onToggle(); box.scrollIntoView({ behavior: "smooth", block: "start" }); },
    };
  }
  return { setup };
})();
