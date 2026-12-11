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
function siteSeries(site, area, pStart, rise, n) {
  const recs = [];
  for (let i = 0; i < n; i++) recs.push({
    site, siteArea: area, sampleDate: `${2027 + i}-04-01`, values: { p_ppm: pStart + rise * i, k_ppm: 200 },
    quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: true }, flags: [],
    ...(i ? { appliedSinceLast: { gallons: 10, area_sqft: 100, digestate: dig } } : {}),
  });
  return recs;
}
// 10 gal on 100 sq ft of 1.1 g/L P2O5 = 0.0918 lb/100 sq ft. A rise of 10 ppm => ~109 ppm per lb (prior 24.2)
const lbApplied = 10 * 3.78541 * 1.1 / 453.592;

// Inert until enough pairs: 4 pairs is not enough
let data = { records: [...siteSeries("a", "South Park", 30, 10, 3), ...siteSeries("b", "South Park", 30, 10, 3)] };
let e = L.estimate(data, R);
assert.strictEqual(e.P.pairs, 4); assert.strictEqual(e.P.active, false); assert.strictEqual(e.P.value, 24.2);
// Calculator gives exactly the same answer with no data, inactive data, or no local argument
const soil = { area_sqft: 100, crop: "tomato", bedType: "newBed", method: "incorporated", month: 4, pH: 6.5, nitrateN_ppm: 10, sampleDepth_in: 6, p_ppm: 95, k_ppm: 200, om_pct: 4, soilECe: 0.5 };
const base = calculate(soil, D, R);
assert.strictEqual(calculate(soil, D, R, null, e).totalDigestate_L, base.totalDigestate_L);
assert(base.projectedPRise_ppm > 0 && base.localDataActive === false);

// Enough pairs: tuning switches on, moves only partway toward the local number
data.records.push(...siteSeries("c", "Georgetown", 30, 10, 3));
e = L.estimate(data, R);
assert.strictEqual(e.P.active, true);
const local = 10 / lbApplied;
assert(e.P.value > 24.2 && e.P.value < local, "shrinks toward the starting value");
// A site with its own repeat tests moves further toward its own number
const eSite = L.estimate(data, R, { site: "a", area: "South Park" });
assert(eSite.P.value > e.P.value);

// Local data can only make the P dose smaller (cap keeps the bed under "excessive")
const nearLimit = { ...soil, p_ppm: 99 };
const tuned = calculate(nearLimit, D, R, null, e);
assert(tuned.totalDigestate_L < calculate(nearLimit, D, R).totalDigestate_L);
assert(tuned.limitedBy.includes("local data"));
assert(99 + tuned.projectedPRise_ppm <= R.soilP_ppm.excessive + 0.01);
assert.strictEqual(calculate(soil, D, R, null, e).totalDigestate_L, base.totalDigestate_L); // plenty of room: no change
// Safety stops are untouched by local data
assert(calculate({ ...soil, lead_ppm: 600 }, D, R, null, e).stopped);
assert(calculate({ ...soil, month: 11 }, D, R, null, e).stopped);
// A low-response local estimate can never raise the dose above the normal plan
const lowData = { records: [] };
for (const s of "abcdef") lowData.records.push(...siteSeries(s, "", 30, 0, 2));
const eLow = L.estimate(lowData, R);
assert(eLow.P.active && eLow.P.value >= 24.2 / 4);
assert(calculate(soil, D, R, null, eLow).totalDigestate_L <= base.totalDigestate_L);
// Flagged, excluded or careless records are not used
data.records.forEach(r => { r.exclude = true; });
assert.strictEqual(L.estimate(data, R).P.pairs, 0);
// Switch off in rules
assert.strictEqual(L.estimate({ records: [...lowData.records] }, { ...R, learning: { ...R.learning, enabled: false } }).P.active, false);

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
  const good = { ticket, siteName: "South Park P-Patch bed 4", siteArea: "South Park", sampleDate: "2026-04-01", kit: "garden",
    values: { pH: 6.5, p_ppm: 30, k_ppm: 200 }, quality: { followedInstructions: true, mixedSpots: true } };

  r = await call("POST", { ...good, ticket: handler.makeTicket(Date.now()) }); assert.strictEqual(r.code, 400); // too fast
  r = await call("POST", { ...good, ticket: "123.abc" }); assert.strictEqual(r.code, 400);                     // forged
  r = await call("POST", { ...good, website: "spam.example" }); assert(r.body.ignored);                         // honeypot
  r = await call("POST", { ...good, siteName: "1234 Main St garden" }); assert(r.body.message.includes("street address"));
  r = await call("POST", { ...good, values: { pH: 65 } }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, quality: {} }); assert.strictEqual(r.code, 400);
  assert.strictEqual(gh.doc().records.length, 0);

  r = await call("POST", good); assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));  // survives one conflict
  const code = r.body.site.code; assert(/^south-park-p-patch-bed-4-[0-9a-f]{4}$/.test(code));
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-09-01", values: { pH: 8.5, p_ppm: 40 },
    quality: { followedInstructions: true, mixedSpots: true, sameSpotsAndDepth: true },
    appliedSinceLast: { gallons: 10, area_sqft: 100, digestate: { batchName: "B1", P2O5_gPerL: 1.1, K2O_gPerL: "2.4", extra: "x" } } });
  assert.strictEqual(r.body.ok, true); assert.strictEqual(r.body.record.flags.length, 1); // pH jump flagged
  const doc = gh.doc();
  assert.strictEqual(doc.sites.length, 1); assert.strictEqual(doc.records.length, 2);
  assert.strictEqual(doc.records[1].appliedSinceLast.digestate.K2O_gPerL, 2.4);
  assert.strictEqual(doc.records[1].appliedSinceLast.digestate.extra, undefined);
  r = await call("POST", { ...good, siteName: "", siteCode: "nope-0000" }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-09-01" }); assert(r.body.message.includes("already has a result"));
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-10-01" }); assert.strictEqual(r.body.ok, true);
  r = await call("POST", { ...good, siteName: "", siteCode: code, sampleDate: "2026-10-02" }); assert.strictEqual(r.code, 429); // 3 per site per day
  // Staff pause sharing
  gh.store["public/content/soil-data-settings.json"] = { sha: "x", text: JSON.stringify({ sharingOpen: false, leftOut: [] }) };
  r = await call("POST", good); assert.strictEqual(r.code, 503);
  // Staff "left out" list marks records as excluded
  const marked = L.applySettings(gh.doc(), { leftOut: [{ id: doc.records[0].id, reason: "typo" }] });
  assert.strictEqual(marked.records[0].exclude, true); assert.strictEqual(marked.records[1].exclude, undefined);

  console.log("learning tests passed");
})().catch(err => { console.error(err); process.exit(1); });
