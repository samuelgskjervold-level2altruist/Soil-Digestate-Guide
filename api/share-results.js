// "Track this site over time" saving: receives one soil test from the calculator page and adds it to
// public/data/soil-records.json by committing to GitHub (same method as the staff upload page).
// Vercel then redeploys the site (about 1-2 minutes) and the record shows on the site's history page.
//
// Needs only GITHUB_TOKEN (already set for the staff page). No password: anyone may share.
// Protection against junk and spam:
//   - a hidden "website" box that people never see but robots fill in
//   - a signed ticket from GET: the form must be open at least a few seconds and under 12 hours
//   - limits per day (whole site, per site code, new sites)
//   - every number must be in a believable range (public/learn.js)
//   - big jumps since the last test at the same site are flagged and left out of learning
//   - staff can pause sharing or leave out any result in public/content/soil-data-settings.json (Pages CMS form)
// No packages are needed: this uses Node's built-in fetch.

const crypto = require("crypto");
const Learn = require("../public/learn.js");

const DATA_PATH = "public/data/soil-records.json";
const SETTINGS_PATH = "public/content/soil-data-settings.json";
const LIMITS = { perDay: 40, perSitePerDay: 3, newSitesPerDay: 10 };
const MIN_FORM_SECONDS = 4, MAX_FORM_HOURS = 12;
const KIT_SLUG = /^[a-z0-9-]{1,40}$/;

function repoName() {
  if (process.env.GITHUB_REPO) return process.env.GITHUB_REPO.trim();
  if (process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG)
    return `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`;
  return "samuelgskjervold-level2altruist/Soil-Digestate-Guide";
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isDate = s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T12:00:00"));
const text = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const today = () => new Date().toISOString().slice(0, 10);

// ---- signed ticket so robots that post straight to this address are turned away ----
const key = () => crypto.createHash("sha256").update("share-results:" + (process.env.GITHUB_TOKEN || "")).digest();
const sign = t => crypto.createHmac("sha256", key()).update(String(t)).digest("hex").slice(0, 32);
function makeTicket(now = Date.now()) { return `${now}.${sign(now)}`; }
function ticketProblem(ticket, now = Date.now()) {
  const [t, sig] = String(ticket || "").split(".");
  if (!t || !sig || sig.length !== 32 || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(t)))) return "Please reload the page and try again.";
  const age = (now - Number(t)) / 1000;
  if (age < MIN_FORM_SECONDS) return "That was very fast. Please check your answers and press Share again.";
  if (age > MAX_FORM_HOURS * 3600) return "This page has been open a long time. Please reload it and try again.";
  return "";
}

// Site names must not be personal details.
function nameProblem(name) {
  if (name.length < 3) return "Please give the site a name, like \"South Park P-Patch, bed 4\".";
  return personalProblem(name);
}
function personalProblem(name) {
  if (/@|https?:|www\./i.test(name)) return "Please don't put emails or web links in the site name.";
  if (/\d{5,}|\d{3}[\s.-]\d{3,4}/.test(name)) return "Please don't put phone numbers or zip codes in the site name.";
  if (/\b\d+\s+(\w+\s+){0,3}(st|street|ave|avenue|rd|road|way|blvd|boulevard|dr|drive|ln|lane|pl|place|ct|court|hwy|highway)\b/i.test(name))
    return "Please don't use a street address. Use the garden or farm name instead.";
  return "";
}
const makeCode = name => (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "site") + "-" + crypto.randomBytes(2).toString("hex");

async function gh(method, path, body, raw) {
  const r = await fetch(`https://api.github.com/repos/${repoName()}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "soil-digestate-guide-share-results",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = raw ? await r.text().catch(() => "") : await r.json().catch(() => ({}));
  return { status: r.status, data };
}
function githubProblem(status) {
  if (status === 401) return "The website's GitHub key has stopped working, so nothing was saved. Please tell the site maintainer (GITHUB_TOKEN needs a new key).";
  if (status === 403 || status === 404) return "The website can't save shared results right now, so nothing was saved. Please tell the site maintainer (check GITHUB_TOKEN and GITHUB_REPO).";
  return `GitHub did not accept the result (code ${status}). Nothing was saved. Please try again in a few minutes.`;
}

module.exports = async function handler(req, res) {
  const send = (code, obj) => res.status(code).json(obj);
  try {
    if (req.method === "GET") return send(200, { ready: Boolean(process.env.GITHUB_TOKEN), ticket: makeTicket() });
    if (req.method !== "POST") return send(405, { ok: false, message: "Use the Share form on the calculator page." });
    if (!process.env.GITHUB_TOKEN) return send(503, { ok: false, message: "Sharing is not switched on yet. Nothing was saved." });
    const b = req.body && typeof req.body === "object" ? req.body : {};
    if (JSON.stringify(b).length > 20000) return send(413, { ok: false, message: "That is too much information to share at once." });

    // Robots fill in the hidden box. Pretend it worked so they don't adapt.
    if (b.website) return send(200, { ok: true, ignored: true });
    const tp = ticketProblem(b.ticket);
    if (tp) return send(400, { ok: false, message: tp });

    // ---- check the result ----
    if (!isDate(b.sampleDate)) return send(400, { ok: false, message: "Please give the date you took the soil sample." });
    if (b.sampleDate > today() || b.sampleDate < "2020-01-01") return send(400, { ok: false, message: "Please check the sample date." });
    if (b.consent !== true) return send(400, { ok: false, message: "Please tick the box agreeing that shared results are public and may be used in DVSA research." });
    const kit = KIT_SLUG.test(b.kit || "") ? b.kit : "lab";
    const allowedTypes = Learn.siteTypesForKit(kit);
    if (!allowedTypes.length) return send(400, { ok: false, message: "Sharing is for gardens and farms, not lawns." });
    const q = b.quality || {};
    if (!q.followedInstructions || !q.mixedSpots) return send(400, { ok: false, message: "Please tick the boxes that say how you took the sample. Shared results need to follow the kit steps." });
    const { values, errors } = Learn.cleanValues(b.values || {});
    if (errors.length) return send(400, { ok: false, message: errors.join(" ") });

    const record = {
      id: crypto.randomBytes(4).toString("hex"),
      site: "",
      sampleDate: b.sampleDate,
      submittedOn: today(),
      kit,
      method: Learn.methodOf(values),
      crop: text(b.crop, 40),
      values,
      quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: !!q.sameSpotsAndDepth },
    };
    const ap = b.appliedSinceLast;
    if (ap && ((Array.isArray(ap.applications) && ap.applications.length) || (ap.gallons !== undefined && ap.gallons !== null && ap.gallons !== ""))) {
      // Each application with its date (for research); the total is what tuning uses.
      const apps = [];
      for (const x of Array.isArray(ap.applications) ? ap.applications : []) {
        if (apps.length >= 30) return send(400, { ok: false, message: "Please list at most 30 applications." });
        const g = Number(x && x.gallons);
        if (!isDate(x && x.date) || x.date > b.sampleDate) return send(400, { ok: false, message: "Please give a date for each application, on or before the sample date." });
        if (!(g > 0 && g <= 5000)) return send(400, { ok: false, message: "Please check the gallons for each application." });
        apps.push({ date: x.date, gallons: g });
      }
      const gallons = apps.length ? Math.round(apps.reduce((t, x) => t + x.gallons, 0) * 1000) / 1000 : Number(ap.gallons);
      const area = Number(ap.area_sqft);
      if (!(gallons >= 0 && gallons <= 5000)) return send(400, { ok: false, message: "Please check how many gallons of digestate you applied." });
      if (!(area > 0 && area <= 500000)) return send(400, { ok: false, message: "Please check the area the digestate went on (square feet)." });
      const d = ap.digestate || {};
      const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
      record.appliedSinceLast = {
        gallons, area_sqft: area,
        ...(apps.length ? { applications: apps.sort((x, y) => x.date.localeCompare(y.date)) } : {}),
        digestate: { batchName: text(d.batchName, 80), totalN_gPerL: num(d.totalN_gPerL), P2O5_gPerL: num(d.P2O5_gPerL), K2O_gPerL: num(d.K2O_gPerL) },
      };
    }
    if (record.appliedSinceLast && record.appliedSinceLast.gallons > 0 && Object.keys(Learn.OUTCOMES).includes(b.outcome)) record.outcome = b.outcome;
    if (record.appliedSinceLast && record.appliedSinceLast.gallons === 0 && b.comparison === true) record.comparison = true;
    const amend = (Array.isArray(b.amendmentsSinceLast) ? b.amendmentsSinceLast : []).filter(x => Object.keys(Learn.AMENDMENTS).includes(x));
    if (amend.length) record.amendmentsSinceLast = [...new Set(amend)];
    // The advice this person was given, and which rules version made it (so research can separate model versions).
    if (b.plan && typeof b.plan === "object") {
      const P = b.plan, n = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 1000) / 1000);
      record.plan = {
        modelVersion: text(P.modelVersion, 40), nBaseFactor: n(P.nBaseFactor) ?? 1, stopped: P.stopped === true,
        totalGallons: n(P.totalGallons), applications: n(P.applications), perAppGallons: n(P.perAppGallons), dilutionParts: n(P.dilutionParts),
        nFactor: n(P.nFactor) ?? 1, localDataActive: P.localDataActive === true, projectedPRise_ppm: n(P.projectedPRise_ppm), projectedKRise_ppm: n(P.projectedKRise_ppm),
        limitedBy: text(P.limitedBy, 80), provisional: P.provisional === true,
      };
    }
    record.consent = { publicAndResearch: true, on: today() };
    const notes = text(b.notes, 300);
    if (notes) record.notes = notes;

    // ---- new site or existing site ----
    const siteCode = text(b.siteCode, 50).toLowerCase();
    let newSite = null;
    if (!siteCode) {
      const name = text(b.siteName, 60);
      const np = nameProblem(name);
      if (np) return send(400, { ok: false, message: np });
      const pr = b.profile && typeof b.profile === "object" ? b.profile : {};
      const neighborhood = text(pr.neighborhood, 40);
      const hp = neighborhood && personalProblem(neighborhood);
      if (hp) return send(400, { ok: false, message: hp.replace("site name", "neighborhood") });
      newSite = {
        code: makeCode(name), name, created: today(),
        ...(neighborhood ? { neighborhood } : {}),
        soilType: Object.keys(Learn.SOIL_TYPES).includes(pr.soilType) ? pr.soilType : "unsure",
        siteType: allowedTypes.includes(pr.siteType) ? pr.siteType : allowedTypes[0],
        setting: Object.keys(Learn.SETTINGS).includes(pr.setting) ? pr.setting : "inGround",
        history: ["newBed", "establishedBed"].includes(pr.history) ? pr.history : "newBed",
      };
    }

    // ---- save (retry if someone else saved at the same moment) ----
    const branch = process.env.GITHUB_BRANCH || "main";
    const set = await gh("GET", `contents/${SETTINGS_PATH}?ref=${encodeURIComponent(branch)}`);
    let settings = {};
    if (set.status === 200) { try { settings = JSON.parse(Buffer.from(set.data.content, "base64").toString("utf8")); } catch {} }
    else if (set.status !== 404) return send(502, { ok: false, message: githubProblem(set.status) });
    if (settings.sharingOpen === false) return send(503, { ok: false, message: "Sharing is paused right now. Thank you for checking your data! Please try again another time." });
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await gh("GET", `contents/${DATA_PATH}?ref=${encodeURIComponent(branch)}`);
      let doc;
      if (cur.status === 404) doc = { sites: [], records: [] };
      else if (cur.status !== 200) return send(502, { ok: false, message: githubProblem(cur.status) });
      else {
        let raw = cur.data.content ? Buffer.from(cur.data.content, "base64").toString("utf8") : "";
        if (!raw) { const r2 = await gh("GET", `contents/${DATA_PATH}?ref=${encodeURIComponent(branch)}`, null, true); raw = r2.data; }
        try { doc = JSON.parse(raw); }
        catch { return send(500, { ok: false, message: "The shared-results file is damaged, so nothing was saved. Please tell the site maintainer." }); }
      }
      doc.sites = Array.isArray(doc.sites) ? doc.sites : [];
      // Older results may have been moved to archive files (see README "When the data file gets big").
      const archives = [];
      for (const f of Array.isArray(doc.archives) ? doc.archives.slice(0, 50) : []) {
        if (!/^[a-z0-9-]+\.json$/.test(f)) continue;
        const a = await gh("GET", `contents/public/data/${f}?ref=${encodeURIComponent(branch)}`, null, true);
        if (a.status === 200) { try { archives.push(JSON.parse(a.data)); } catch {} }
      }
      const all = Learn.mergeData(doc, archives);
      doc.records = Array.isArray(doc.records) ? doc.records : [];

      const todays = doc.records.filter(r => r.submittedOn === today());
      if (todays.length >= LIMITS.perDay) return send(429, { ok: false, message: "We've had a lot of shared results today. Please try again tomorrow." });
      let site;
      if (newSite) {
        if (doc.sites.filter(s => s.created === today()).length >= LIMITS.newSitesPerDay)
          return send(429, { ok: false, message: "Lots of new sites were added today. Please try again tomorrow." });
        while (all.sites.some(s => s.code === newSite.code)) newSite.code = makeCode(newSite.name);
        site = newSite;
      } else {
        site = all.sites.find(s => s.code === siteCode);
        if (!site) return send(400, { ok: false, message: "We couldn't find that site code. Check it, or choose \"This is a new site\"." });
        if (site.siteType && !allowedTypes.includes(site.siteType)) return send(400, { ok: false, message: "That site is a different kind of site from this kit (garden or farm). Pick a site from the list for this kit." });
        if (todays.filter(r => r.site === site.code).length >= LIMITS.perSitePerDay)
          return send(429, { ok: false, message: "This site already has several results shared today. Please try again tomorrow." });
      }
      record.site = site.code;
      const prev = Learn.siteRecords(Learn.applySettings(all, settings), site.code).filter(r => r.sampleDate <= record.sampleDate && !r.exclude).pop();
      if (prev && prev.sampleDate === record.sampleDate) return send(400, { ok: false, message: "This site already has a result for that sample date." });
      record.flags = Learn.jumpFlags(prev, record);
      const apps = (record.appliedSinceLast && record.appliedSinceLast.applications) || [];
      if (prev && apps.some(x => x.date < prev.sampleDate)) record.flags.push("An application is dated before the previous test");

      const out = { ...doc, sites: newSite ? [...doc.sites, site] : doc.sites, records: [...doc.records, record] };
      const put = await gh("PUT", `contents/${DATA_PATH}`, {
        message: `Shared soil result for ${site.name} (${record.sampleDate})`,
        content: Buffer.from(JSON.stringify(out, null, 2) + "\n").toString("base64"),
        ...(cur.status === 200 ? { sha: cur.data.sha } : {}), branch,
      });
      if (put.status === 200 || put.status === 201) return send(200, { ok: true, site, record });
      if (put.status !== 409 && put.status !== 422) return send(502, { ok: false, message: githubProblem(put.status) });
      await sleep(800);
    }
    return send(503, { ok: false, message: "The website was busy saving another result. Please press Share again." });
  } catch (err) {
    console.error(err);
    return send(500, { ok: false, message: "Something went wrong and nothing was saved. Please try again in a few minutes." });
  }
};
module.exports.makeTicket = makeTicket;
