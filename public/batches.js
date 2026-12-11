/* PPF batch library: every posted safety test is one batch, searchable, with use-by dates and warnings. */
(async function () {
  const { esc, fmtDate } = Site;
  const [H, P, R, T] = await Site.loadAll(["home.json", "page.json", "rules.json", "toxscreens.json"]);
  Site.header("batches.html", H);
  Site.footer(P);
  const today = new Date().toISOString().slice(0, 10);
  const PILL = { ok: ["pass", "OK to use"], fail: ["fail", "Do not use: above a safety limit"], expired: R.expiredBatchStops === false ? ["partial", "Past its use-by date: flowers, lawns or paths only"] : ["fail", "Do not use: past its use-by date"], untested: ["untested", "Not tested yet"] };
  const all = [...(T.screens || [])].sort((a, b) => String(b.sampleDate || "").localeCompare(String(a.sampleDate || "")))
    .map(s => ({ s, st: DigestateCalc.batchStatus(s, R, today) }));
  const list = document.getElementById("batch-list");
  const box = document.getElementById("batch-search");
  function draw() {
    const q = box.value.trim().toLowerCase();
    const shown = all.filter(({ s }) => !q || [s.batchName, s.lab, s.sampleDate, s.useBy, s.notes].join(" ").toLowerCase().includes(q));
    if (!all.length) { list.innerHTML = "<p>No batches have been posted yet.</p>"; return; }
    if (!shown.length) { list.innerHTML = `<p>No batch matches "${esc(box.value)}". Check the label, or ask DVSA.</p>`; return; }
    list.innerHTML = shown.map(({ s, st }) => {
      const [cls, label] = PILL[st.status];
      const failed = st.ev.failed.map(i => esc(i.name)).join(", ");
      return `<div class="batch-card ${st.status}">
        <h3>${esc(s.batchName || "Unnamed batch")}</h3>
        <div class="pill ${cls}">${label}</div>
        <p>Sampled ${fmtDate(s.sampleDate)}${s.lab ? " · tested by " + esc(s.lab) : ""} · <strong>use by ${st.useBy ? fmtDate(st.useBy) : "not set"}</strong>${s.useBy ? "" : st.useBy ? ` <small>(${esc(R.batchShelfLife_days)} days after sampling)</small>` : ""}</p>
        ${failed ? `<p class="stop">✋ Above the safe limit: ${failed}.</p>` : ""}
        ${st.expired && !failed ? `<p class="${R.expiredBatchStops === false ? "warn" : "stop"}">${R.expiredBatchStops === false ? "⚠" : "✋"} This batch is past its use-by date. Old digestate loses nitrogen and bacteria can grow back. ${R.expiredBatchStops === false ? "Use it only on flowers, lawns or paths, not food beds, or ask DVSA for a fresh batch." : "Ask DVSA for a fresh batch."}</p>` : ""}
        ${s.notes ? `<p>${esc(s.notes)}</p>` : ""}
        <p>${s.reportUrl ? `<a href="${esc(s.reportUrl)}" target="_blank" rel="noopener">Lab report</a> · ` : ""}${st.status !== "fail" && (st.status !== "expired" || R.expiredBatchStops === false) ? `<a href="calculator.html?batch=${encodeURIComponent(st.key)}">Use this batch in the calculator</a>` : ""}</p>
      </div>`;
    }).join("");
  }
  box.addEventListener("input", draw);
  draw();
})();
