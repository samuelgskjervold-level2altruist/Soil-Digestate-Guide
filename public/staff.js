/* Staff upload page. Talks to /api/staff-upload, which publishes to the site. */
(function () {
  const $ = id => document.getElementById(id);
  const METALS = [["As", "Arsenic"], ["Cd", "Cadmium"], ["Cu", "Copper"], ["Pb", "Lead"], ["Hg", "Mercury"], ["Ni", "Nickel"], ["Se", "Selenium"], ["Zn", "Zinc"]];
  const API = "/api/staff-upload";
  const MAX = 3 * 1024 * 1024;
  let password = "", pdfFile = null, pdfBase64 = "", rules = null, staffText = {};
  const steps = ["step-password", "step-report", "step-confirm", "step-done"];
  const show = id => { steps.forEach(s => { $(s).hidden = s !== id; }); window.scrollTo(0, 0); };
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  $("metals").innerHTML = METALS.map(([k, n]) => `<label>${n} (${k})<input type="text" inputmode="decimal" data-metal="${k}"></label>`).join("");
  $("sampleDate").value = today();

  fetch("content/staff.json", { cache: "no-cache" }).then(r => r.json()).then(T => {
    staffText = T;
    if (T.title) $("title").textContent = T.title;
    $("help").textContent = T.helpContact || "";
  }).catch(() => {});
  fetch("content/rules.json", { cache: "no-cache" }).then(r => r.json()).then(R => { rules = R; }).catch(() => {});
  fetch(API).then(r => r.json()).then(s => { if (!s.ready) $("notready").hidden = false; }).catch(() => {});

  async function post(body) {
    let r;
    try {
      r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      return { ok: false, message: "Could not reach the website. Check the internet connection and try again. Nothing was published." };
    }
    const data = await r.json().catch(() => null);
    if (data) return data;
    if (r.status === 413) return { ok: false, message: "That PDF is too big. Ask the lab for a smaller copy." };
    return { ok: false, message: "The website did not answer properly. Please try again in a few minutes. Nothing was published." };
  }

  // ---- Step 1 ----
  const saved = localStorage.getItem("staffPassword");
  if (saved) $("password").value = saved;
  $("step-password").addEventListener("submit", async e => {
    e.preventDefault();
    const btn = e.submitter || $("step-password").querySelector("button");
    $("password-error").textContent = "";
    btn.disabled = true; btn.textContent = "Checking…";
    const res = await post({ action: "check", password: $("password").value });
    btn.disabled = false; btn.textContent = "Continue";
    if (!res.ok) { $("password-error").textContent = res.message; localStorage.removeItem("staffPassword"); return; }
    password = $("password").value;
    if ($("remember").checked) localStorage.setItem("staffPassword", password); else localStorage.removeItem("staffPassword");
    show("step-report");
  });

  // ---- PDF drop box ----
  const drop = $("drop");
  function takeFile(f) {
    $("report-error").textContent = "";
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { $("report-error").textContent = "That file is not a PDF. Please choose the PDF the lab sent."; return; }
    if (f.size > MAX) { $("report-error").textContent = "That PDF is too big (over 3 MB). Ask the lab for a smaller copy."; return; }
    const reader = new FileReader();
    reader.onload = () => {
      pdfBase64 = String(reader.result).split(",")[1] || "";
      pdfFile = f;
      drop.classList.add("has-file");
      $("drop-text").innerHTML = `<strong>✔ ${esc(f.name)}</strong><br>Click to choose a different file`;
    };
    reader.onerror = () => { $("report-error").textContent = "Could not read that file. Try saving it to the desktop first, then choose it again."; };
    reader.readAsDataURL(f);
  }
  drop.addEventListener("click", () => $("pdf").click());
  drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("pdf").click(); } });
  $("pdf").addEventListener("change", e => takeFile(e.target.files[0]));
  ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => takeFile(e.dataTransfer.files[0]));
  // Stop a PDF dropped anywhere else from opening in the browser and losing the page.
  ["dragover", "drop"].forEach(t => window.addEventListener(t, e => { if (!drop.contains(e.target)) e.preventDefault(); }));

  // ---- Step 2 -> confirm ----
  const clean = v => String(v || "").replace(/[<>,\s]/g, "");
  function collect() {
    const metals = {};
    document.querySelectorAll("[data-metal]").forEach(i => { if (i.value.trim()) metals[i.dataset.metal] = clean(i.value); });
    return {
      sampleDate: $("sampleDate").value, batchName: $("batchName").value.trim(), useBy: $("useBy").value, lab: $("lab").value.trim(),
      ecoli: clean($("ecoli").value), salmonella: (document.querySelector('input[name="salmonella"]:checked') || {}).value || "notTested",
      metals, notes: $("notes").value.trim(),
    };
  }
  let pending = null;
  $("step-report").addEventListener("submit", e => {
    e.preventDefault();
    const d = collect();
    const err = m => { $("report-error").textContent = m; };
    if (!pdfFile) return err("Please add the lab report PDF first (the box at the top).");
    if (!d.sampleDate) return err("Please fill in the date the sample was taken.");
    if (d.sampleDate > today()) return err("The sample date is in the future. Please check it.");
    const bad = [["E. coli", d.ecoli], ...Object.entries(d.metals)].find(([, v]) => v !== "" && !(Number(v) >= 0));
    if (bad) return err(`The ${bad[0]} box should hold a number only, like 2.5.`);
    pending = d;

    const screen = { sampleDate: d.sampleDate, ecoli_CFUperG: d.ecoli === "" ? undefined : Number(d.ecoli), salmonella: d.salmonella,
      metals_mgPerKgDM: Object.fromEntries(Object.entries(d.metals).map(([k, v]) => [k, Number(v)])) };
    let verdict = "";
    if (rules && window.DigestateCalc) {
      const ev = DigestateCalc.evaluateScreen(screen, rules);
      const n = ev.items.filter(i => i.status !== "untested").length;
      verdict = n === 0 ? `<p class="pill untested">No numbers entered. The site will show the PDF only.</p>`
        : ev.failed.length ? `<div class="stop">✋ Above a safe limit: ${ev.failed.map(i => esc(i.name)).join(", ")}. The site will warn people not to use this batch. Double-check these numbers against the PDF.</div>`
        : `<p class="pill pass">Within safe limits (${n} test${n > 1 ? "s" : ""} entered)</p>`;
    }
    const nums = [d.ecoli !== "" ? `E. coli ${esc(d.ecoli)}` : "", d.salmonella !== "notTested" ? `Salmonella ${d.salmonella === "absent" ? "not detected" : "DETECTED"}` : "",
      ...Object.entries(d.metals).map(([k, v]) => `${k} ${esc(v)}`)].filter(Boolean).join(" · ");
    $("summary").innerHTML = `
      <ul class="confirm-list">
        <li><strong>PDF:</strong> ${esc(pdfFile.name)}</li>
        <li><strong>Sample date:</strong> ${esc(new Date(d.sampleDate + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }))}</li>
        ${d.batchName ? `<li><strong>Batch:</strong> ${esc(d.batchName)}</li>` : ""}
        ${d.useBy ? `<li><strong>Use by:</strong> ${esc(d.useBy)}</li>` : ""}
        ${d.lab ? `<li><strong>Lab:</strong> ${esc(d.lab)}</li>` : ""}
        <li><strong>Numbers:</strong> ${nums || "none"}</li>
        ${d.notes ? `<li><strong>Note:</strong> ${esc(d.notes)}</li>` : ""}
      </ul>${verdict}`;
    $("publish-error").textContent = "";
    show("step-confirm");
  });
  $("back").addEventListener("click", () => show("step-report"));

  // ---- Publish ----
  $("publish").addEventListener("click", async () => {
    const btn = $("publish");
    btn.disabled = true; btn.textContent = "Publishing… (this can take 20 seconds)";
    $("publish-error").textContent = "";
    const res = await post({ ...pending, password, pdfBase64, reportDate: today() });
    btn.disabled = false; btn.textContent = "Yes, publish it";
    if (!res.ok) { $("publish-error").textContent = res.message; return; }
    $("success").textContent = staffText.successText || "The result will show on the public site in about 2 minutes.";
    show("step-done");
  });
  $("another").addEventListener("click", () => {
    $("step-report").reset(); $("sampleDate").value = today();
    pdfFile = null; pdfBase64 = ""; drop.classList.remove("has-file");
    $("drop-text").innerHTML = "<strong>Drag the lab report PDF here</strong><br>or click to choose it";
    show("step-report");
  });
})();
