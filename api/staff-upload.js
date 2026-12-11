// Staff upload: receives a lab report PDF (and optional numbers) from public/staff.html
// and publishes it by committing to GitHub. Vercel then redeploys the site (about 1-2 minutes).
//
// Settings (Vercel > Project > Settings > Environment Variables):
//   STAFF_PASSWORD  the shared password staff type on /staff.html
//   GITHUB_TOKEN    a GitHub fine-grained token with "Contents: Read and write" on this repo only
//   GITHUB_REPO     optional, "owner/name". If empty, Vercel's own record of the linked repo is used.
//   GITHUB_BRANCH   optional, defaults to "main"
// No packages are needed: this uses Node's built-in fetch.

const crypto = require("crypto");

const METALS = ["As", "Cd", "Cu", "Pb", "Hg", "Ni", "Se", "Zn"];
const TOX_PATH = "public/content/toxscreens.json";
const MAX_PDF_BYTES = 3 * 1024 * 1024; // Vercel accepts about 4.5 MB per request; base64 adds a third.

function repoName() {
  if (process.env.GITHUB_REPO) return process.env.GITHUB_REPO.trim();
  if (process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG)
    return `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`;
  return "samuelgskjervold-level2altruist/Soil-Digestate-Guide";
}

function passwordOk(given) {
  const real = process.env.STAFF_PASSWORD || "";
  if (!real || typeof given !== "string") return false;
  const a = crypto.createHash("sha256").update(given.trim()).digest();
  const b = crypto.createHash("sha256").update(real.trim()).digest();
  return crypto.timingSafeEqual(a, b);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T12:00:00"));
const num = v => {
  if (v === null || v === undefined || String(v).trim() === "") return undefined;
  const n = Number(String(v).replace(/[<>,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

async function gh(method, path, body) {
  const r = await fetch(`https://api.github.com/repos/${repoName()}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "soil-digestate-guide-staff-upload",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, data };
}

function githubProblem(status) {
  if (status === 401) return "The site's GitHub key has stopped working (it may have expired or been deleted). Nothing was published. Please tell the site maintainer: the GITHUB_TOKEN setting needs a new key.";
  if (status === 403 || status === 404) return "The site's GitHub key can't write to the website's files. Nothing was published. Please tell the site maintainer: the GITHUB_TOKEN needs 'Contents: Read and write' on this repository, or GITHUB_REPO is wrong.";
  return `GitHub did not accept the upload (code ${status}). Nothing new is on the site yet. Please try again in a few minutes.`;
}

module.exports = async function handler(req, res) {
  const send = (code, obj) => res.status(code).json(obj);
  try {
    if (req.method === "GET") {
      return send(200, { ready: Boolean(process.env.STAFF_PASSWORD && process.env.GITHUB_TOKEN) });
    }
    if (req.method !== "POST") return send(405, { ok: false, message: "Use the form on the staff page." });
    if (!process.env.STAFF_PASSWORD || !process.env.GITHUB_TOKEN) {
      return send(503, { ok: false, message: "The staff upload page has not been switched on yet. Nothing was published. Please tell the site maintainer (the STAFF_PASSWORD and GITHUB_TOKEN settings are missing)." });
    }
    const b = req.body && typeof req.body === "object" ? req.body : {};
    if (!passwordOk(b.password)) {
      await sleep(1500);
      return send(401, { ok: false, message: "That password is not right. Check it and try again." });
    }
    if (b.action === "check") return send(200, { ok: true });

    // ---- validate ----
    const sampleDate = b.sampleDate;
    if (!isDate(sampleDate)) return send(400, { ok: false, message: "Please give the date the sample was taken." });
    const pdf = typeof b.pdfBase64 === "string" ? Buffer.from(b.pdfBase64, "base64") : null;
    if (!pdf || pdf.length < 100) return send(400, { ok: false, message: "Please add the lab report PDF." });
    if (pdf.subarray(0, 5).toString() !== "%PDF-") return send(400, { ok: false, message: "That file is not a PDF. Please choose the PDF the lab sent." });
    if (pdf.length > MAX_PDF_BYTES) return send(413, { ok: false, message: "That PDF is too big (over 3 MB). Ask the lab for a smaller copy, or send it to the site maintainer." });

    const entry = { sampleDate, reportDate: isDate(b.reportDate) ? b.reportDate : new Date().toISOString().slice(0, 10) };
    const batchName = text(b.batchName, 80), lab = text(b.lab, 80), notes = text(b.notes, 600);
    if (batchName) entry.batchName = batchName;
    if (isDate(b.useBy) && b.useBy >= sampleDate) entry.useBy = b.useBy;
    if (lab) entry.lab = lab;
    const ecoli = num(b.ecoli);
    if (Number.isNaN(ecoli)) return send(400, { ok: false, message: "The E. coli box should hold a number only, like 10." });
    if (ecoli !== undefined) entry.ecoli_CFUperG = ecoli;
    entry.salmonella = ["absent", "present"].includes(b.salmonella) ? b.salmonella : "notTested";
    const metals = {};
    for (const k of METALS) {
      const v = num(b.metals && b.metals[k]);
      if (Number.isNaN(v)) return send(400, { ok: false, message: `The ${k} box should hold a number only, like 2.5.` });
      if (v !== undefined) metals[k] = v;
    }
    entry.metals_mgPerKgDM = metals;
    entry.otherTests = [];
    if (notes) entry.notes = notes;
    entry.postedVia = "staff page";

    // ---- 1. upload the PDF ----
    const branch = process.env.GITHUB_BRANCH || "main";
    const slug = (batchName || "lab-report").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "lab-report";
    const fileName = `${sampleDate}-${slug}-${crypto.randomBytes(3).toString("hex")}.pdf`;
    const up = await gh("PUT", `contents/public/reports/${fileName}`, {
      message: `Staff upload: lab report ${fileName}`, content: pdf.toString("base64"), branch,
    });
    if (up.status !== 201 && up.status !== 200) return send(502, { ok: false, message: githubProblem(up.status) });
    entry.reportUrl = `/reports/${fileName}`;

    // ---- 2. add the entry to toxscreens.json (retry if someone saved at the same moment) ----
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await gh("GET", `contents/${TOX_PATH}?ref=${encodeURIComponent(branch)}`);
      if (cur.status !== 200) return send(502, { ok: false, message: githubProblem(cur.status) });
      let doc;
      try { doc = JSON.parse(Buffer.from(cur.data.content, "base64").toString("utf8")); }
      catch { return send(500, { ok: false, message: "The results file on the site is damaged, so nothing was added. The PDF was saved. Please tell the site maintainer." }); }
      doc.screens = Array.isArray(doc.screens) ? doc.screens : [];
      doc.screens.push(entry);
      const put = await gh("PUT", `contents/${TOX_PATH}`, {
        message: `Staff upload: results for sample of ${sampleDate}${batchName ? " (" + batchName + ")" : ""}`,
        content: Buffer.from(JSON.stringify(doc, null, 2) + "\n").toString("base64"),
        sha: cur.data.sha, branch,
      });
      if (put.status === 200 || put.status === 201) return send(200, { ok: true, entry });
      if (put.status !== 409 && put.status !== 422) return send(502, { ok: false, message: githubProblem(put.status) });
      await sleep(800);
    }
    return send(503, { ok: false, message: "The site was busy saving another change. Please press Publish again." });
  } catch (err) {
    console.error(err);
    return send(500, { ok: false, message: "Something went wrong and nothing new was published. Please try again in a few minutes. If it keeps happening, tell the site maintainer." });
  }
};
