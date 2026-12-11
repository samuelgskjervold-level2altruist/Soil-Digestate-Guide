// Tests the shared-soil-data feature: checks, local tuning, the calculator hook and the share function.
// Run: node test/learning.test.js   (nothing is sent anywhere; GitHub is faked)
const assert = require("assert");
const L = require("../public/learn.js");
const R = require("../public/content/rules.json"), D = require("../public/content/digestate.json");
const { calculate } = require("../public/calc.js");

// ---- checking values ----
let c = L.cleanValues({ pH: "6.4", p_ppm: 30, k_band: "low", om_pct: null });
assert.deepStrictEqual(c.errors, []); assert.strictEqual(c.values.pH, 6.4); assert.strictEqual(c.values.k_band, "low");
assert(L.cleanValues({ pH: 65 }).errors[0].includes("typing mistake"));
assert(L.cleanValues({}).errors.length === 1);
assert.strictEqual(L.cleanValues({ p_ppm: 30, p_band: "high" }).values.p_band, undefined); // number wins over band
assert.deepStrictEqual(L.jumpFlags({ values: { pH: 6 } }, { values: { pH: 8 } }).length, 1);

// ---- building fake shared data ----
const dig = { P2O5_gPerL: 1.1, K2O_gPerL: 2.4 };
function siteSeries(site, pStart, rise, n, outcome) {
  const recs = [];
  for (let i = 0; i < n; i++) recs.push({
    id: site + i, site, sampleDate: `${2027 + i}-04-01`, values: { p_ppm: pStart + rise * i, k_ppm: 200 },
    quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: true }, flags: [],
    ...(i ? { appliedSinceLast: { gallons: 10, area_sqft: 100, digestate: dig }, ...(outcome ? { outcome } : {}) } : {}),
  });
  return recs;
}
const sites = codes => codes.split("").map((c, i) => ({ code: c, name: "Site " + c, soilType: i % 2 ? "clay" : "sandy" }));
// 10 gal on 100 sq ft of 1.1 g/L P2O5 = 0.0918 lb/100 sq ft. A rise of 10 ppm => ~109 ppm per lb (prior 24.2)
const lbApplied = 10 * 3.78541 * 1.1 / 453.592;

// Inert until enough pairs: 4 pairs is not enough
let data = { sites: sites("abc"), records: [...siteSeries("a", 30, 10, 3), ...siteSeries("b", 30, 10, 3)] };
let e = L.estimate(data, R);
assert.strictEqual(e.P.pairs, 4); assert.strictEqual(e.P.active, false); assert.strictEqual(e.P.value, 24.2);
assert.strictEqual(e.N.active, false); assert.strictEqual(e.N.factor, 1);
// Calculator gives exactly the same answer with no data, inactive data, or no local argument
const soil = { area_sqft: 100, crop: "tomato", bedType: "newBed", method: "incorporated", month: 4, pH: 6.5, nitrateN_ppm: 10, sampleDepth_in: 6, p_ppm: 30, k_ppm: 200, om_pct: 4, soilECe: 0.5 };
const base = calculate(soil, D, R);
assert.strictEqual(calculate(soil, D, R, null, e).totalDigestate_L, base.totalDigestate_L);
assert(base.projectedPRise_ppm > 0 && base.localDataActive === false && base.nFactor === 1);

// Enough pairs: tuning switches on, moves only partway toward the local number
data.records.push(...siteSeries("c", 30, 10, 3));
e = L.estimate(data, R);
assert.strictEqual(e.P.active, true);
const local = 10 / lbApplied;
assert(e.P.value > 24.2 && e.P.value < local, "shrinks toward the starting value");
// A site with its own repeat tests moves further toward its own number (profile soil type found from the site)
const eSite = L.estimate(data, R, { site: "a" });
assert(eSite.P.value > e.P.value);

// P works both ways. Fast build-up: medium bed near the line is capped; P-rich bed gets a smaller cap.
const fast = calculate({ ...soil, p_ppm: 99 }, D, R, null, e);
assert(fast.totalDigestate_L <= calculate({ ...soil, p_ppm: 99 }, D, R).totalDigestate_L);
const rich = { ...soil, p_ppm: 150 };
const DP = { ...D, P2O5_gPerL: 5 }; // a phosphorus-heavy batch, so the P cap is what sets the dose
const richBase = calculate(rich, DP, R);
assert.strictEqual(richBase.limitedBy, "phosphorus");
assert(calculate(rich, DP, R, null, e).totalDigestate_L < richBase.totalDigestate_L);
// Slow build-up: the P-rich bed's cap grows (at most 1.5x), so the dose can go UP
const lowData = { sites: sites("abcdef"), records: [] };
for (const c of "abcdef") lowData.records.push(...siteSeries(c, 30, 0, 2));
const eLow = L.estimate(lowData, R);
assert(eLow.P.active && eLow.P.value < 24.2 && eLow.P.value >= 24.2 / 4);
const richLow = calculate(rich, DP, R, null, eLow);
assert(richLow.totalDigestate_L > richBase.totalDigestate_L);
assert(richLow.totalDigestate_L <= richBase.totalDigestate_L * 1.5 + 0.01);
assert(calculate({ ...soil, p_ppm: 250 }, D, R, null, eLow).stopped); // P "stop" level never moves

// N works both ways, from "how did the plants do"
const hungry = { sites: sites("abcdef"), records: [] };
for (const c of "abcdef") hungry.records.push(...siteSeries(c, 30, 0, 3, "hungry"));
const eH = L.estimate(hungry, R);
assert(eH.N.active && eH.N.factor > 1 && eH.N.factor <= 1 + R.learning.nAdjustMax);
const up = calculate(soil, D, R, null, eH);
assert(up.totalDigestate_L > base.totalDigestate_L && up.nFactor > 1);
const lush = { sites: sites("abcdef"), records: [] };
for (const c of "abcdef") lush.records.push(...siteSeries(c, 30, 0, 3, "tooMuch"));
const eT = L.estimate(lush, R);
assert(eT.N.factor < 1 && eT.N.factor >= 1 - R.learning.nAdjustMax);
assert(calculate(soil, D, R, null, eT).totalDigestate_L < base.totalDigestate_L);
// A few answers are not enough; mixed answers mostly cancel out
assert.strictEqual(L.estimate({ sites: sites("ab"), records: [...siteSeries("a", 30, 0, 3, "hungry"), ...siteSeries("b", 30, 0, 2, "hungry")] }, R).N.active, false);
// Raising never breaks the yearly N cap or the per-dose limits
const big = calculate({ ...soil, area_sqft: 100, crop: "broccoli", nitrateN_ppm: 0, om_pct: 0 }, D, R, null, eH);
assert(big.totalNApplied_lb100 <= R.maxAnnualTotalN_lb_per100sqft + 1e-6);
// Safety stops are untouched by local data
assert(calculate({ ...soil, lead_ppm: 600 }, D, R, null, eH).stopped);
assert(calculate({ ...soil, month: 11 }, D, R, null, eH).stopped);
// Flagged, excluded or careless records are not used
data.records.forEach(r => { r.exclude = true; });
assert.strictEqual(L.estimate(data, R).P.pairs, 0);
// Switch off in rules
const off = { ...R, learning: { ...R.learning, enabled: false } };
assert.strictEqual(L.estimate(hungry, off).N.active, false);
assert.strictEqual(calculate(soil, D, off, null, eH).totalDigestate_L, base.totalDigestate_L);
// Archive files merge in
const merged = L.mergeData({ sites: [{ code: "a" }], records: [{ id: 1 }], archives: ["x.json"] }, [{ sites: [{ code: "a" }, { code: "b" }], records: [{ id: 2 }] }]);
assert.strictEqual(merged.sites.length, 2); assert.strictEqual(merged.records.length, 2);

// ---- PPF batch library ----
const tox = { screens: [
  { sampleDate: "2027-01-10", batchName: "Old", ecoli_CFUperG: 10, salmonella: "absent", metals_mgPerKgDM: {} },
  { sampleDate: "2027-05-01", batchName: "Bad", ecoli_CFUperG: 5000, salmonella: "absent", metals_mgPerKgDM: {} },
  { sampleDate: "2027-06-01", batchName: "Good", useBy: "2027-12-31", ecoli_CFUperG: 10, salmonella: "absent", metals_mgPerKgDM: {} },
] };
const { batchKey, batchStatus } = require("../public/calc.js");
assert.strictEqual(batchStatus(tox.screens[0], R, "2027-09-01").status, "expired");  // 180 days after Jan 10
assert.strictEqual(batchStatus(tox.screens[0], R, "2027-09-01").useBy, "2027-07-09");
assert.strictEqual(batchStatus(tox.screens[1], R, "2027-06-01").status, "fail");
assert.strictEqual(batchStatus(tox.screens[2], R, "2027-09-01").status, "ok");
const withBatch = k => calculate({ ...soil, batchKey: batchKey(tox.screens[k]), today: "2027-09-01" }, D, R, tox);
assert(!withBatch(0).stopped && withBatch(0).warnings.some(w => w.includes("use-by"))); // Samuel chose: warn only
assert(calculate({ ...soil, batchKey: batchKey(tox.screens[0]), today: "2027-09-01" }, D, { ...R, expiredBatchStops: true }, tox).stopped);
assert(withBatch(1).stopped);
assert(!withBatch(2).stopped);

// ---- the share function, with a fake GitHub ----
const handler = require("../api/share-results.js");
function fakeGitHub({ conflictOnce } = {}) {
  const store = { "public/data/soil-records.json": { sha: "s1", text: JSON.stringify({ sharingOpen: true, sites: [], records: [] }) } };
  let conflicts = conflictOnce ? 1 : 0;
  global.fetch = async (url, opts) => {
    const path = decodeURIComponent(url.split("/contents/")[1].split("?")[0]);
    const reply = (status, data) => ({ status, json: async () => data, text: async () => JSON.stringify(data) });
    if (opts.method === "GET" && !store[path]) return reply(404, {});
    if (opts.method === "GET") return reply(200, { sha: store[path].sha, content: Buffer.from(store[path].text).toString("base64") });
    const body = JSON.parse(opts.body);
    if (conflicts) { conflicts--; store[path].sha = "s2"; return reply(409, {}); }
    if (body.sha !== store[path].sha) return reply(409, {});
    store[path] = { sha: "s" + Math.random(), text: Buffer.from(body.content, "base64").toString() };
    return reply(200, {});
  };
  return { store, doc: () => JSON.parse(store["public/data/soil-records.json"].text) };
}
const call = (method, body) => new Promise(resolve => {
  const res = { code: 0, status(x) { this.code = x; return this; }, json(o) { resolve({ code: this.code, body: o }); } };
  handler({ method, body }, res);
});

(async () => {
  delete process.env.GITHUB_TOKEN;
  let r = await call("GET"); assert.strictEqual(r.body.ready, false);
  process.env.GITHUB_TOKEN = "t"; process.env.GITHUB_REPO = "o/r";
  const gh = fakeGitHub({ conflictOnce: true });
  const ticket = handler.makeTicket(Date.now() - 10000);
  const good = { ticket, siteName: "South Park P-Patch bed 4", profile: { neighborhood: "South Park", siteType: "communityGarden", soilType: "clay", setting: "raised", history: "newBed" }, sampleDate: "2026-04-01", kit: "garden", consent: true,
    values: { pH: 6.5, p_ppm: 30, k_ppm: 200 }, quality: { followedInstructions: true, mixedSpots: true } };

  r = await call("POST", { ...good, ticket: handler.makeTicket(Date.now()) }); assert.strictEqual(r.code, 400); // too fast
  r = await call("POST", { ...good, ticket: "123.abc" }); assert.strictEqual(r.code, 400);                     // forged
  r = await call("POST", { ...good, website: "spam.example" }); assert(r.body.ignored);                         // honeypot
  r = await call("POST", { ...good, siteName: "1234 Main St garden" }); assert(r.body.message.includes("street address"));
  r = await call("POST", { ...good, values: { pH: 65 } }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, quality: {} }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, consent: false }); assert(r.body.message.includes("research"));
  r = await call("POST", { ...good, kit: "lawn" }); assert(r.body.message.includes("not lawns"));
  assert.strictEqual(gh.doc().records.length, 0);

  r = await call("POST", good); assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));  // survives one conflict
  const code = r.body.site.code; assert(/^south-park-p-patch-bed-4-[0-9a-f]{4}$/.test(code));
  assert.strictEqual(r.body.site.soilType, "clay"); assert.strictEqual(r.body.site.siteType, "communityGarden");
  assert.strictEqual(r.body.record.method, "lab"); assert.strictEqual(r.body.record.consent.publicAndResearch, true); assert.strictEqual(r.body.site.setting, "raised");
  r = await call("POST", { ...good, siteName: "Bed 2", profile: { neighborhood: "1234 Main St", soilType: "bogus" } }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-09-01", values: { pH: 8.5, p_ppm: 40 },
    quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: true },
    appliedSinceLast: { applications: [{ date: "2026-06-01", gallons: 6 }, { date: "2026-05-01", gallons: 4 }], area_sqft: 100, digestate: { batchName: "B1", P2O5_gPerL: 1.1, K2O_gPerL: "2.4", extra: "x" } },
    outcome: "hungry", amendmentsSinceLast: ["compost", "bogus"] });
  assert.strictEqual(r.body.ok, true); assert.strictEqual(r.body.record.flags.length, 1); // pH jump flagged
  const doc = gh.doc();
  assert.strictEqual(doc.sites.length, 1); assert.strictEqual(doc.records.length, 2);
  assert.strictEqual(doc.records[1].appliedSinceLast.digestate.K2O_gPerL, 2.4);
  assert.strictEqual(doc.records[1].appliedSinceLast.digestate.extra, undefined);
  assert.strictEqual(doc.records[1].outcome, "hungry");
  assert.strictEqual(doc.records[1].appliedSinceLast.gallons, 10);
  assert.deepStrictEqual(doc.records[1].appliedSinceLast.applications.map(x => x.date), ["2026-05-01", "2026-06-01"]);
  assert.deepStrictEqual(doc.records[1].amendmentsSinceLast, ["compost"]);
  // research export
  const csv = L.toCSV(doc).trim().split("\n");
  assert.strictEqual(csv.length, 3); assert(csv[0].startsWith("result_id,site_code")); assert(csv[2].includes("2026-05-01 2026-06-01"));
  // the farm kit can't add to a garden site
  r = await call("POST", { ...good, kit: "farm", siteName: "", siteCode: code, sampleDate: "2026-08-01" }); assert(r.body.message.includes("different kind"));
  r = await call("POST", { ...good, siteName: "", siteCode: "nope-0000" }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-09-01" }); assert(r.body.message.includes("already has a result"));
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-10-01", comparison: true, appliedSinceLast: { gallons: 0, area_sqft: 100 } });
  assert.strictEqual(r.body.ok, true); assert.strictEqual(r.body.record.comparison, true);
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-10-02" }); assert.strictEqual(r.code, 429); // 3 per site per day
  // Staff pause sharing
  gh.store["public/content/soil-data-settings.json"] = { sha: "x", text: JSON.stringify({ sharingOpen: false, leftOut: [] }) };
  r = await call("POST", good); assert.strictEqual(r.code, 503);
  // Staff "left out" list marks records as excluded
  const marked = L.applySettings(gh.doc(), { leftOut: [{ id: doc.records[0].id, reason: "typo" }] });
  assert.strictEqual(marked.records[0].exclude, true); assert.strictEqual(marked.records[1].exclude, undefined);

  // ---- Samuel's scenario: one opted-in garden shares its 1st..6th test; the 6th gets site-personalized advice ----
  const gh2 = fakeGitHub();
  let sam = null;
  for (let i = 0; i < 6; i++) {
    const body = { ...good, ticket: handler.makeTicket(Date.now() - 10000), sampleDate: `202${1 + i}-04-01`,
      values: { pH: 6.5, p_ppm: 30 + 8 * i, k_ppm: 200, nitrateN_ppm: 10 },
      quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: i > 0 } };
    if (i === 0) Object.assign(body, { siteName: "Sam's Garden" });
    else Object.assign(body, { siteName: "", siteCode: sam, outcome: "hungry",
      appliedSinceLast: { applications: [{ date: `202${i}-05-01`, gallons: 10 }], area_sqft: 100, digestate: { batchName: "B", totalN_gPerL: 4.8, P2O5_gPerL: 1.1, K2O_gPerL: 2.4 } } });
    r = await call("POST", body); assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));
    sam = r.body.site.code;
    // pretend each share happened on a different day (the per-site daily limit is 3)
    const st = gh2.store["public/data/soil-records.json"]; const d = JSON.parse(st.text); d.records.forEach(x => { x.submittedOn = "2020-01-01"; }); st.text = JSON.stringify(d);
  }
  const samDoc = gh2.doc();
  assert.strictEqual(samDoc.records.filter(x => x.site === sam).length, 6);            // every share is kept
  assert.strictEqual(L.toCSV(samDoc).trim().split("\n").length, 7);                    // and exports for analysis
  const samEst = L.estimate(samDoc, R, { site: sam });
  assert(samEst.N.active && /at this site/.test(samEst.N.source));                       // personalized from this site
  assert(samEst.P.active && /at this site/.test(samEst.P.source));
  assert(samEst.N.personal && samEst.P.personal && samEst.P.siteCount === 5);            // drives the "you're getting personalized advice" box
  const otherEst = L.estimate(samDoc, R, { site: "nope" });
  assert(!otherEst.P.personal && otherEst.P.siteCount === 0);
  const samSoil = { ...soil, p_ppm: 70 };
  const samPlan = calculate(samSoil, D, R, null, samEst);
  assert(samPlan.localDataActive && samPlan.nFactor > 1);
  assert.notStrictEqual(samPlan.totalDigestate_L, calculate(samSoil, D, R).totalDigestate_L);

  // ---- model check (audit), stored plans, prediction check ----
  const A = L.audit(samDoc, R);
  assert.strictEqual(A.tests, 6);
  assert.strictEqual(A.P.pairs, 5);
  assert(!A.P.ready && A.P.suggested === undefined);                                     // too few comparisons: no suggestion
  const A2 = L.audit(samDoc, { ...R, learning: { ...R.learning, auditMinPairs: 3 } });
  assert(A2.P.ready && A2.P.suggested > A2.P.model && A2.P.change_pct <= 25);            // soils rose more than modelled: suggests up, capped
  assert(A2.N.ready && A2.N.suggested > 1 && A2.N.suggested <= 1.25);                    // plants were hungry: suggests more N, capped
  assert.strictEqual(L.audits(samDoc, R).milestone, null);
  assert.strictEqual(L.audit(samDoc, R, { upTo: 2 }).P.pairs, 1);
  // after staff adopt a new N baseline, answers about plans made under the old one stop counting (no double push)
  const adopted = { ...R, learning: { ...R.learning, nBaseFactor: 1.2 } };
  assert.strictEqual(L.nSignals(samDoc, adopted).length, 0);
  assert.strictEqual(L.nSignals(samDoc, adopted, { anyBase: true }).length, 5);
  assert(calculate(soil, D, adopted).netNBase_lb100 > calculate(soil, D, R).netNBase_lb100);
  const recs = samDoc.records.filter(x => x.site === sam).sort((a, b) => a.sampleDate.localeCompare(b.sampleDate));
  const pc = L.predictionCheck(recs[0], recs[1], R);
  assert(pc.P.measured === 8 && pc.P.expected > 0);
  const ps = L.planSummary(calculate(soil, D, R), R);
  assert.strictEqual(ps.modelVersion, R.version);
  // the website stores the plan with the test, and the CSV carries it
  r = await call("POST", { ...good, ticket: handler.makeTicket(Date.now() - 10000), siteName: "Plan Garden", plan: { ...ps, evil: "x", limitedBy: "y".repeat(500) } });
  assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));
  assert.strictEqual(r.body.record.plan.modelVersion, R.version);
  assert(r.body.record.plan.evil === undefined && r.body.record.plan.limitedBy.length <= 80);
  assert(/model_version/.test(L.toCSV(gh2.doc()).split("\n")[0]));

  await csvEndpointTest();
  console.log("learning tests passed");
})().catch(err => { console.error(err); process.exit(1); });

// ---- public CSV endpoint (fake site files); runs after the share tests, which also fake fetch ----
async function csvEndpointTest() {
  const csvHandler = require("../api/soil-data.js");
  const files = {
    "data/soil-records.json": { sites: [{ code: "a", name: "Sam's Garden", siteType: "personalGarden" }], records: [{ id: "r1", site: "a", sampleDate: "2027-04-01", values: { pH: 6.5 } }, { id: "r2", site: "a", sampleDate: "2028-04-01", values: { pH: 6.6 } }] },
    "content/soil-data-settings.json": { sharingOpen: true, leftOut: [{ id: "r2", reason: "typo" }] },
  };
  global.fetch = async url => { const k = url.split("example.org/")[1]; return files[k] ? { ok: true, json: async () => files[k] } : { ok: false }; };
  const out = await new Promise(resolve => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, send(b) { resolve({ code: this.code, body: b, headers: this.headers }); } };
    csvHandler({ headers: { host: "example.org" } }, res);
  });
  assert.strictEqual(out.code, 200); assert(out.headers["Content-Type"].startsWith("text/csv"));
  const lines = out.body.trim().split("\n");
  assert.strictEqual(lines.length, 3); assert(lines[1].includes("Sam's Garden")); assert(lines[2].includes(",yes,")); // left-out marked
  console.log("csv endpoint tests passed");
}
