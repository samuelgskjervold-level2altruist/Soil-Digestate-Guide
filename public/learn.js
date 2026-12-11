/* Shared soil-data ("learning") helpers, used by the browser pages, by api/share-results.js and by the tests.
 *
 * What this does, in plain words:
 * - People who tick "I got good data" share their soil test with a site code (a garden or farm).
 * - Repeat tests at the same site show how soil phosphorus (P) and potassium (K) actually changed
 *   after a known amount of digestate.
 * - The calculator starts from international averages for that change. It only moves toward the
 *   local numbers once there are enough good repeat tests (rules.learning.minPairsToStart), and even
 *   then only partly (a "shrinkage" average weighted by how many tests agree).
 * - Local data is only used to warn about, and avoid, building soil P too high. It never loosens a
 *   safety limit (lead, arsenic, metals, bacteria, salts, season, yearly nitrogen cap).
 */
(function (root) {
  const G_PER_LB = 453.592, L_PER_GAL = 3.78541;
  const has = v => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

  // Values outside these ranges are almost certainly typing mistakes. They are refused when shared.
  const PLAUSIBLE = {
    pH: [3, 10.5, "pH"],
    nitrateN_ppm: [0, 300, "Nitrate-N (ppm)"],
    p_ppm: [0, 600, "Phosphorus (ppm)"],
    k_ppm: [0, 3000, "Potassium (ppm)"],
    om_pct: [0, 60, "Organic matter (%)"],
    soilECe: [0, 30, "Soil salts EC (dS/m)"],
    co2Burst_ppm: [0, 1000, "CO2 respiration (ppm)"],
    microbialBiomass: [0, 5000, "Microbial biomass"],
    lead_ppm: [0, 20000, "Lead (ppm)"],
    arsenic_ppm: [0, 5000, "Arsenic (ppm)"],
  };
  // A change bigger than this between two tests at the same site is flagged and left out of learning.
  const BIG_JUMP = { pH: 1.5, p_ppm: 80, k_ppm: 300, om_pct: 4 };
  const BANDS = ["p_band", "k_band", "om_band", "lead_band"];
  const BAND_VALUES = ["low", "medium", "high"];

  const DEFAULTS = {
    enabled: true,
    minPairsToStart: 5,
    minPairsForSite: 2,
    priorStrength: 10,
    minDaysBetweenTests: 60,
    maxDaysBetweenTests: 730,
    minP2O5Applied_lb100: 0.02,
    minK2OApplied_lb100: 0.02,
    pResponse_ppmPerLb_per100sqft: 24.2,
    kResponse_ppmPerLb_per100sqft: 54.4,
  };
  const settings = R => ({ ...DEFAULTS, ...((R && R.learning) || {}) });

  // ---------- checking a shared result ----------
  // Returns { values, errors }. values holds only the cleaned numbers and bands.
  function cleanValues(input) {
    const values = {}, errors = [];
    for (const [k, [lo, hi, label]] of Object.entries(PLAUSIBLE)) {
      const v = input && input[k];
      if (v === null || v === undefined || v === "") continue;
      const n = Number(v);
      if (!Number.isFinite(n)) { errors.push(`${label} should be a number.`); continue; }
      if (n < lo || n > hi) { errors.push(`${label} of ${n} looks like a typing mistake (expected ${lo} to ${hi}). Please check it.`); continue; }
      values[k] = n;
    }
    for (const b of BANDS) if (input && BAND_VALUES.includes(input[b]) && !has(values[b.replace("_band", b === "om_band" ? "_pct" : "_ppm")])) values[b] = input[b];
    if (input && ["6", "12", 6, 12].includes(input.sampleDepth_in)) values.sampleDepth_in = Number(input.sampleDepth_in);
    const measured = Object.keys(values).filter(k => k !== "sampleDepth_in");
    if (!measured.length) errors.push("There are no soil results to share. Fill in at least one result.");
    return { values, errors };
  }

  // Flags for big changes since the previous test at the same site.
  function jumpFlags(prev, cur) {
    const flags = [];
    if (!prev) return flags;
    for (const [k, lim] of Object.entries(BIG_JUMP)) {
      const a = prev.values && prev.values[k], b = cur.values && cur.values[k];
      if (has(a) && has(b) && Math.abs(b - a) > lim) flags.push(`Big change in ${k} (${a} to ${b})`);
    }
    return flags;
  }

  // ---------- turning records into P and K responses ----------
  const days = (a, b) => (new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000;
  const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const usable = r => r && !r.exclude && !(r.flags && r.flags.length) && r.quality && r.quality.followedInstructions && r.quality.mixedSpots;

  // Pounds of P2O5 / K2O per 100 sq ft from what the person said they applied.
  function applied(rec) {
    const a = rec.appliedSinceLast;
    if (!a || !has(a.gallons) || !has(a.area_sqft) || a.area_sqft <= 0) return null;
    const L100 = (a.gallons * L_PER_GAL) / (a.area_sqft / 100);
    const d = a.digestate || {};
    return {
      p2o5: has(d.P2O5_gPerL) ? L100 * d.P2O5_gPerL / G_PER_LB : null,
      k2o: has(d.K2O_gPerL) ? L100 * d.K2O_gPerL / G_PER_LB : null,
    };
  }

  // One number per pair of back-to-back good tests at one site: ppm change per lb applied per 100 sq ft.
  function pairs(data, R) {
    const S = settings(R);
    const out = { P: [], K: [] };
    const bySite = {};
    for (const r of (data && data.records) || []) (bySite[r.site] = bySite[r.site] || []).push(r);
    for (const [site, recs] of Object.entries(bySite)) {
      const ok = recs.filter(usable).sort((a, b) => String(a.sampleDate).localeCompare(String(b.sampleDate)));
      for (let i = 1; i < ok.length; i++) {
        const a = ok[i - 1], b = ok[i];
        if (!b.quality.sameSpotsAndDepth) continue;
        const dt = days(a.sampleDate, b.sampleDate);
        if (!(dt >= S.minDaysBetweenTests && dt <= S.maxDaysBetweenTests)) continue;
        if ((a.values.sampleDepth_in || 6) !== (b.values.sampleDepth_in || 6)) continue;
        const ap = applied(b);
        if (!ap) continue;
        const area = (b.siteArea || "");
        for (const [key, nut, amt, min, prior] of [["p_ppm", "P", ap.p2o5, S.minP2O5Applied_lb100, S.pResponse_ppmPerLb_per100sqft],
                                                   ["k_ppm", "K", ap.k2o, S.minK2OApplied_lb100, S.kResponse_ppmPerLb_per100sqft]]) {
          if (!has(a.values[key]) || !has(b.values[key]) || !has(amt) || amt < min) continue;
          // Lab numbers only (kit bands are too rough to measure a change).
          const r = (b.values[key] - a.values[key]) / amt;
          out[nut].push({ site, area, value: Math.max(-prior, Math.min(4 * prior, r)) });
        }
      }
    }
    return out;
  }

  // Shrink the observed median toward a starting value. More agreeing pairs = more weight on local data.
  function shrink(list, start, S) {
    const n = list.length;
    const m = median(list);
    const spread = median(list.map(x => Math.abs(x - m)));
    const k = S.priorStrength * (1 + Math.min(2, spread / Math.abs(start || 1)));
    const w = n / (n + k);
    return { value: w * m + (1 - w) * start, weight: w, n };
  }

  // The response the calculator should use, at three levels: everywhere -> area -> one site.
  function estimate(data, R, opts) {
    const S = settings(R);
    opts = opts || {};
    const all = pairs(data, R);
    const result = {};
    for (const [nut, prior] of [["P", S.pResponse_ppmPerLb_per100sqft], ["K", S.kResponse_ppmPerLb_per100sqft]]) {
      const list = all[nut];
      const e = { prior, value: prior, active: false, source: "international averages", pairs: list.length, needed: S.minPairsToStart };
      if (S.enabled && list.length >= S.minPairsToStart) {
        const g = shrink(list.map(p => p.value), prior, S);
        Object.assign(e, { value: g.value, active: true, source: `${list.length} repeat tests shared on this website` });
        const inArea = opts.area ? list.filter(p => p.area === opts.area) : [];
        if (inArea.length >= S.minPairsToStart) {
          const a = shrink(inArea.map(p => p.value), e.value, S);
          Object.assign(e, { value: a.value, source: `${inArea.length} repeat tests in ${opts.area}` });
        }
        const atSite = opts.site ? list.filter(p => p.site === opts.site) : [];
        if (atSite.length >= S.minPairsForSite) {
          const s = shrink(atSite.map(p => p.value), e.value, S);
          Object.assign(e, { value: s.value, source: e.source + ` and ${atSite.length} at this site` });
        }
      }
      e.value = Math.max(prior / 4, e.value);
      result[nut] = e;
    }
    return result;
  }

  // Staff controls (public/content/soil-data-settings.json): mark left-out results so they are not used.
  function applySettings(data, set) {
    const out = new Map(((set && set.leftOut) || []).filter(x => x && x.id).map(x => [String(x.id).trim(), x.reason || "Left out by staff"]));
    return { ...data, records: ((data && data.records) || []).map(r => (out.has(r.id) ? { ...r, exclude: true, excludeReason: out.get(r.id) } : r)) };
  }

  function siteRecords(data, code) {
    return ((data && data.records) || []).filter(r => r.site === code)
      .sort((a, b) => String(a.sampleDate).localeCompare(String(b.sampleDate)));
  }
  function findSite(data, code) {
    return ((data && data.sites) || []).find(s => s.code === code) || null;
  }

  const api = { applySettings, PLAUSIBLE, BIG_JUMP, DEFAULTS, settings, cleanValues, jumpFlags, applied, pairs, estimate, siteRecords, findSite, median };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SoilLearning = api;
})(this);
