/* "I got good data!" panel on the calculator page. Sends one soil test to /api/share-results.
 * Shared results are public on the site (site profile, soil numbers), so no personal details are asked for.
 * A "site" is one garden, yard, bed or field, with its own profile and testing history. */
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
    const L = (R && R.learning) || {};
    const SL = window.SoilLearning;
    const radios = (name, obj, checked) => Object.entries(obj).map(([v, t]) => `<label class="radio"><input type="radio" name="${name}" value="${v}"${v === checked ? " checked" : ""}> ${esc(t)}</label>`).join("");
    const known = mySites();
    const preset = site ? site.code : (known[0] && known[0].code) || "";
    const sitesList = (DATA.sites || []).map(s => `<option value="${esc(s.code)}">${esc(s.name)}${s.neighborhood ? " (" + esc(s.neighborhood) + ")" : ""}</option>`).join("");

    box.innerHTML = `
      <h2>I got good data!</h2>
      <label class="check share-toggle"><input type="checkbox" id="share-on"> Use my soil results to improve digestate rates in my area</label>
      <p><small>Repeat tests at the same garden or farm show how the soil really changes after digestate. Once enough careful repeat tests are shared, the calculator tunes itself to local soils. Shared results are public on this website.</small></p>
      <form id="share-form" hidden novalidate>
        <input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
        <fieldset>
          <legend>Where is this soil from?</legend>
          <label class="radio"><input type="radio" name="siteKind" value="old" ${preset ? "checked" : ""}> A site I (or my group) shared before</label>
          <label class="radio"><input type="radio" name="siteKind" value="new" ${preset ? "" : "checked"}> This is a new site</label>
          <div id="share-old">
            <label>Site code <input type="text" name="siteCode" list="share-sites" value="${esc(preset)}" autocomplete="off" placeholder="e.g. south-park-p-patch-bed-4-3f2a"></label>
            <datalist id="share-sites">${sitesList}</datalist>
            <small>Your site code was shown when you first shared, and is on the site's history page.</small>
          </div>
          <div id="share-new">
            <p><small>A site is one garden bed, yard or field. Soil can change from yard to yard, so each site gets its own profile and its own history.</small></p>
            <label>Site name <input type="text" name="siteName" maxlength="60" placeholder="e.g. South Park P-Patch, bed 4"></label>
            <small>Use a garden, farm or bed name. No street addresses, names of people or phone numbers.</small>
            <label>Neighborhood (optional) <input type="text" name="neighborhood" maxlength="40" placeholder="e.g. South Park"></label>
            <div class="share-q"><strong>What kind of soil do you think it is?</strong>
              <small>Quick test: wet a spoonful of soil and squeeze it between thumb and finger. Gritty and falls apart = sandy. Sticky, makes a long ribbon = clay. In between = loamy.</small>
              ${radios("soilType", SL.SOIL_TYPES, "unsure")}</div>
            <label>What is it? <select name="setting">${Object.entries(SL.SETTINGS).map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}</select></label>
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
          <legend>Digestate since your last shared test here</legend>
          <label class="radio"><input type="radio" name="appliedKind" value="first" checked> This is the first test I've shared for this site</label>
          <label class="radio"><input type="radio" name="appliedKind" value="none"> I applied no digestate since the last test</label>
          <label class="radio"><input type="radio" name="appliedKind" value="some"> I applied digestate since the last test</label>
          <div id="share-applied" hidden>
            <label>Total undiluted digestate applied (gallons) <input type="number" name="gallons" min="0" step="any"></label>
            <label>On how many square feet? <input type="number" name="appliedArea" min="1" step="any"></label>
            <div class="share-q"><strong>How did the plants do on that digestate?</strong>
              <label class="radio"><input type="radio" name="outcome" value="hungry"> Pale, yellow or slow: they seemed hungry</label>
              <label class="radio"><input type="radio" name="outcome" value="healthy"> Healthy</label>
              <label class="radio"><input type="radio" name="outcome" value="tooMuch"> Very dark and leafy, few flowers or fruit: too much</label>
              <label class="radio"><input type="radio" name="outcome" value="" checked> Not sure, or I didn't follow the calculator's plan</label>
            </div>
          </div>
        </fieldset>
        <label>Anything unusual? (optional) <input type="text" name="notes" maxlength="300" placeholder="e.g. flooded in March, added compost too"></label>
        <button type="submit" id="share-button">Share my results</button>
        <p id="share-msg" aria-live="polite"></p>
      </form>`;

    const f = box.querySelector("#share-form");
    const msg = box.querySelector("#share-msg");
    const sync = () => {
      const kind = f.querySelector("input[name=siteKind]:checked").value;
      box.querySelector("#share-old").hidden = kind !== "old";
      box.querySelector("#share-new").hidden = kind !== "new";
      box.querySelector("#share-applied").hidden = f.querySelector("input[name=appliedKind]:checked").value !== "some";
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
        ticket, website: f.elements.website.value,
        siteCode: kind === "old" ? f.elements.siteCode.value.trim() : "",
        siteName: kind === "new" ? f.elements.siteName.value.trim() : "",
        profile: kind === "new" ? {
          neighborhood: f.elements.neighborhood.value.trim(),
          soilType: (f.querySelector("input[name=soilType]:checked") || {}).value || "unsure",
          setting: f.elements.setting.value, history: f.elements.history.value,
        } : null,
        sampleDate: f.elements.sampleDate.value, kit: kitSlug, crop: soil.crop, values,
        quality: { followedInstructions: f.elements.followedInstructions.checked, mixedSpots: f.elements.mixedSpots.checked, sameSpotsAndDepth: f.elements.sameSpotsAndDepth.checked },
        notes: f.elements.notes.value,
      };
      if (ak === "none") body.appliedSinceLast = { gallons: 0, area_sqft: Number(f.elements.appliedArea.value) || soil.area_sqft, digestate: D };
      if (ak === "some") {
        body.appliedSinceLast = { gallons: f.elements.gallons.value, area_sqft: f.elements.appliedArea.value, digestate: D };
        body.outcome = (f.querySelector("input[name=outcome]:checked") || {}).value || "";
      }
      if (kind === "old" && !body.siteCode) { msg.innerHTML = `<span class="error">Type your site code, or choose "This is a new site".</span>`; return; }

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
          <p>Your site code is <strong class="code">${esc(data.site.code)}</strong>. Write it down (or on your kit) and use it every time you test this soil.</p>
          ${data.record.flags && data.record.flags.length ? `<p class="warn">Some numbers changed a lot since the last test here, so this result is kept but not used for tuning: ${esc(data.record.flags.join("; "))}. Retesting is a great way to check!</p>` : ""}
          <p><a href="${link}">See this site's history</a> (new results appear within about 2 minutes) · <a href="calculator.html?site=${encodeURIComponent(data.site.code)}${kitSlug !== "lab" ? "&kit=" + encodeURIComponent(kitSlug) : ""}">bookmark this site's calculator</a></p>
        </div>`);
    });

    return { show() { box.hidden = false; } };
  }
  return { setup };
})();
