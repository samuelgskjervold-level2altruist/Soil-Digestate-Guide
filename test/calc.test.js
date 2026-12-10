// Run: node test/calc.test.js
const assert = require("assert");
const D = require("../public/content/digestate.json"), R = require("../public/content/rules.json");
const { calculate } = require("../public/calc.js");
const base = { area_sqft: 100, crop: "tomato", bedType: "newBed", method: "incorporated", month: 4, pH: 6.5,
  nitrateN_ppm: 10, sampleDepth_in: 6, p_ppm: 30, k_ppm: 200, om_pct: 4, co2Burst_ppm: 60, microbialBiomass: 250, soilECe: 0.5 };
const c = s => calculate({ ...base, ...s }, D, R);

const r = c({}); console.log(r);
assert(!r.stopped && r.applications >= 1 && r.totalDigestate_L > 0);
// PAN matches research worked example: 3.8*0.95 + 1.0*0.40 = 4.01 g/L
assert.strictEqual(r.pan_gPerL, 4.01);
// N math: 0.29 - 10*0.004 - min(resp, om)
const resp = (60 / 14 * 2) / 435.6;
assert(Math.abs(r.netN_lb100 - (0.29 - 0.04 - Math.min(resp, 0.08))) < 0.001);
// surface method needs more digestate
assert(c({ method: "surface" }).totalDigestate_L > r.totalDigestate_L);
// heavy feeder > light feeder
assert(c({ crop: "broccoli" }).totalDigestate_L > c({ crop: "bean" }).totalDigestate_L);
// season gate
assert(c({ month: 11 }).stopped);
// soil P > 200 stops; 40-100 caps
assert(c({ p_ppm: 250 }).stopped);
// lead / arsenic gates
assert(c({ lead_ppm: 600 }).stopped);
assert(!c({ lead_ppm: 300 }).stopped && c({ lead_ppm: 300 }).warnings.some(w => w.includes("raised beds")));
// salt gate: lettuce threshold 1.3
assert(c({ crop: "lettuce", soilECe: 1.5 }).stopped);
assert(c({ soilECe: null }).totalDigestate_L < r.totalDigestate_L && c({ soilECe: null }).dilutionParts === 7);
// sensitive crop dilutes more (EC 15: target 2 -> 7 parts; target 3 -> 4 parts)
assert.strictEqual(c({ crop: "carrot" }).dilutionParts, 7);
assert.strictEqual(r.dilutionParts, 4);
// low microbial biomass -> more, smaller doses
assert(c({ crop: "broccoli", microbialBiomass: 100 }).applications >= c({ crop: "broccoli" }).applications);
// lots of nitrate -> nothing needed
assert.strictEqual(c({ nitrateN_ppm: 100 }).totalDigestate_L, 0);
// pre-harvest waits: untreated, touches soil 120, off soil 90
assert.strictEqual(c({ crop: "carrot" }).harvestDays, 120);
assert.strictEqual(r.harvestDays, 90);
assert.strictEqual(calculate(base, { ...D, pathogenClass: "treatedTested" }, R).harvestDays, 0);
// fibre digestate stops
assert(calculate(base, { ...D, dryMatter_pct: 20 }, R).stopped);
// missing optional values still works
assert(calculate({ area_sqft: 10, crop: "bean", pH: 7.8 }, D, R).totalDigestate_L > 0);
// area scales linearly
assert(Math.abs(c({ area_sqft: 200 }).totalDigestate_L - 2 * r.totalDigestate_L) < 0.02);
// yearly total-N cap respected
for (const crop of R.crops.map(c => c.key)) assert(c({ crop, nitrateN_ppm: 0, om_pct: 0, co2Burst_ppm: 0 }).totalNApplied_lb100 <= R.maxAnnualTotalN_lb_per100sqft + 1e-6);
console.log("All tests passed");

// ---- Safety test results ----
const { latestScreen, evaluateScreen } = require("../public/calc.js");
const passing = { sampleDate: "2027-03-01", ecoli_CFUperG: 50, salmonella: "absent", metals_mgPerKgDM: { As: 2, Cd: 0.5, Cu: 80, Pb: 10, Hg: 0.1, Ni: 5, Se: 1, Zn: 300 } };
const failing = { sampleDate: "2027-05-01", ecoli_CFUperG: 5000, salmonella: "absent", metals_mgPerKgDM: { Pb: 400 } };
assert.strictEqual(evaluateScreen(passing, R).overall, "pass");
assert.strictEqual(evaluateScreen({ sampleDate: "2027-01-01" }, R).overall, "untested");
assert.strictEqual(evaluateScreen({ sampleDate: "2027-01-01", ecoli_CFUperG: 10 }, R).overall, "partial");
const ev = evaluateScreen(failing, R);
assert.strictEqual(ev.overall, "fail");
assert.deepStrictEqual(ev.failed.map(i => i.name).sort(), ["E. coli", "Lead (Pb)"]);
assert.strictEqual(latestScreen({ screens: [passing, failing] }).sampleDate, "2027-05-01");
// calculator: latest failing screen stops application; passing screen does not
assert(calculate(base, D, R, { screens: [passing, failing] }).stopped);
assert(!calculate(base, D, R, { screens: [passing] }).stopped);
assert(calculate(base, D, R, { screens: [] }).notes.some(n => n.includes("No safety test")));
console.log("Safety tests passed");

// ---- Kit bands, provisional label, food-bed rule ----
const labFull = { ...base, lead_ppm: 50, arsenic_ppm: 8 };
assert.strictEqual(c(labFull).isProvisional, false);
assert.strictEqual(c(labFull).foodBedRestricted, false);
const kit = { area_sqft: 100, crop: "tomato", bedType: "newBed", method: "incorporated", month: 4, pH: 6.5, nitrateN_ppm: 10,
  p_band: "medium", k_band: "low", om_band: "medium", lead_band: "low",
  location: { plume: "no", industrial: "no", oldBuilding: "no", busyRoad: "no" } };
let rk = calculate(kit, D, R);
assert(rk.isProvisional && !rk.foodBedRestricted && rk.totalDigestate_L > 0);
assert.strictEqual(rk.pBand, "medium"); assert.strictEqual(rk.kBand, "low");
// cautious edge: medium P band → top of medium (40)
assert(calculate({ ...kit, p_band: "high" }, D, R).pBand === "high");
// lead medium or any location unsure → restricted, not stopped
assert(calculate({ ...kit, lead_band: "medium" }, D, R).foodBedRestricted);
assert(calculate({ ...kit, location: { ...kit.location, industrial: "unsure" } }, D, R).foodBedRestricted);
assert(!calculate({ ...kit, lead_band: "high" }, D, R).stopped);
// lawn is not food: never restricted, no harvest wait
const lawn = calculate({ ...kit, crop: "lawn", lead_band: "high" }, D, R);
assert(!lawn.foodBedRestricted && lawn.harvestDays === 0);
console.log("Kit tests passed");
