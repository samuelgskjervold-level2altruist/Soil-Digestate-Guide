/* Shared soil-data ("learning") helpers, used by the browser pages, by api/share-results.js and by the tests.
 *
 * What this does, in plain words:
 * - People who tick "Track this site over time" (step 5 of the calculator) save their soil test under a site profile (one garden, yard, bed or field,
 *   with the grower's own guess at the soil type). No personal accounts: a site is a place, not a person.
 * - Repeat tests at the same site show how soil phosphorus (P) and potassium (K) actually changed after a
 *   known amount of digestate, and growers report how the plants did on the last plan.
 * - The calculator starts from international averages. It only moves toward local results once there are
 *   enough careful repeat results (rules.learning), and then only partly: a cautious weighted average that
 *   trusts local data more as more results agree. It works in three steps: everyone -> sites with the
 *   same soil type -> this one site.
 * - Tuning works both ways: it can raise or lower the nitrogen dose (within rules.learning.nAdjustMax) and
 *   loosen or tighten the phosphorus cap for P-rich soils (within pCapScaleMin..Max).
 *   It never changes a safety limit (lead, arsenic, metals, bacteria, salts, season, yearly nitrogen cap,
 *   per-dose limits, the P "stop" level).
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

  const SOIL_TYPES = { sandy: "Sandy (gritty, falls apart)", loamy: "Loamy (crumbly, a bit of everything)", clay: "Clay (sticky, makes a long ribbon)", unsure: "Not sure" };
  const SITE_TYPES = { communityGarden: "Community garden", personalGarden: "Personal or home garden", farm: "Commercial farm" };
  // Which site list each kit shares into. Lawns/yards are left out of shared data on purpose.
  const KIT_SITE_TYPES = { farm: ["farm"], garden: ["communityGarden", "personalGarden"], "same-day": ["communityGarden", "personalGarden"], lab: ["communityGarden", "personalGarden", "farm"], lawn: [] };
  const siteTypesForKit = kit => KIT_SITE_TYPES[kit] || KIT_SITE_TYPES.lab;
  const SETTINGS = { inGround: "In-ground beds or field rows", raised: "Raised beds", container: "Containers or pots" };
  const AMENDMENTS = { compost: "Compost", manure: "Manure", fertilizer: "Other fertilizer (bagged, organic or synthetic)", lime: "Lime" };
  // Lab numbers vs kit colour bands, for research: "kit" if any value is a band.
  const methodOf = values => (Object.keys(values || {}).some(k => k.endsWith("_band")) ? (Object.keys(values).some(k => /_(ppm|pct)$|^pH$|ECe|Burst|Biomass/.test(k)) ? "mixed" : "kit") : "lab");
  const OUTCOMES = { hungry: -1, healthy: 0, tooMuch: 1 }; // -1 = plants wanted more N, +1 = too much
  const DEFAULTS = {
    enabled: true,
    minOutcomesToStart: 5,
    minOutcomesForSite: 2,
    nAdjustMax: 0.3,
    highResidualNitrate_ppm: 25,
    pCapScaleMin: 0.67,
    pCapScaleMax: 1.5,
    nBaseFactor: 1,       // staff-approved, from a model check: multiplies everyone's nitrogen need (0.7-1.3)
    auditEvery: 100,      // a public model check every this many shared tests
    auditMinPairs: 10,    // fewer comparisons than this = no suggestion yet
    auditMaxStep: 0.25,   // one check suggests at most a 25% change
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
        const soil = siteSoilType(data, site);
        for (const [key, nut, amt, min, prior] of [["p_ppm", "P", ap.p2o5, S.minP2O5Applied_lb100, S.pResponse_ppmPerLb_per100sqft],
                                                   ["k_ppm", "K", ap.k2o, S.minK2OApplied_lb100, S.kResponse_ppmPerLb_per100sqft]]) {
          if (!has(a.values[key]) || !has(b.values[key]) || !has(amt) || amt < min) continue;
          // Lab numbers only (kit bands are too rough to measure a change).
          const r = (b.values[key] - a.values[key]) / amt;
          out[nut].push({ site, soil, value: Math.max(-prior, Math.min(4 * prior, r)) });
        }
      }
    }
    return out;
  }

  // Shrink the observed median toward a starting value. More agreeing pairs = more weight on local data.
  function shrink(list, start, S) {
    const n = list.length;
    // Bounded signals (N: -1..+1) use the mean, so a steady minority still counts; measurements use the median.
    const m = S.useMean ? list.reduce((a, b) => a + b, 0) / n : median(list);
    const spread = S.useMean ? list.reduce((a, x) => a + Math.abs(x - m), 0) / n : median(list.map(x => Math.abs(x - m)));
    const k = S.priorStrength * (1 + Math.min(2, spread / (Math.abs(start) || 1)));
    const w = n / (n + k);
    return { value: w * m + (1 - w) * start, weight: w, n };
  }

  const siteSoilType = (data, code) => { const s = findSite(data, code); return (s && s.soilType && s.soilType !== "unsure") ? s.soilType : ""; };

  // Three steps: everyone -> same soil type -> this site. Each step only starts with enough results of its own.
  function layered(list, start, S, opts, minAll, minSite) {
    const here = opts.site ? list.filter(p => p.site === opts.site) : [];
    const e = { value: start, active: false, source: "international averages", count: list.length, needed: minAll, siteCount: here.length, siteNeeded: minSite, personal: false };
    if (!S.enabled || list.length < minAll) return e;
    const g = shrink(list.map(p => p.value), start, S);
    Object.assign(e, { value: g.value, active: true, source: `${list.length} shared results` });
    const same = opts.soilType ? list.filter(p => p.soil === opts.soilType) : [];
    if (same.length >= minAll) {
      const t = shrink(same.map(p => p.value), e.value, S);
      Object.assign(e, { value: t.value, source: `${same.length} shared results from ${opts.soilType} soils` });
    }
    if (here.length >= minSite) {
      const h = shrink(here.map(p => p.value), e.value, S);
      Object.assign(e, { value: h.value, personal: true, source: e.source + ` and ${here.length} at this site` });
    }
    return e;
  }

  // How the plants did on the last plan: -1 hungry, 0 fine, +1 too much (a high late-season nitrate test also counts as +1).
  // Only answers about plans made with today's nitrogen baseline count: once staff adopt a new
  // baseline from a model check, older answers are already "in" it and must not push it twice.
  const nBase = R => Math.max(0.7, Math.min(1.3, Number(settings(R).nBaseFactor) || 1));
  const planBase = rec => (rec && rec.plan && Number(rec.plan.nBaseFactor)) || 1;
  function previousAtSite(data, r) {
    return ((data && data.records) || []).filter(x => x.site === r.site && String(x.sampleDate) < String(r.sampleDate))
      .sort((a, b) => String(b.sampleDate).localeCompare(String(a.sampleDate)))[0] || null;
  }
  function nSignals(data, R, opts) {
    const S = settings(R);
    const out = [];
    const base = nBase(R);
    for (const r of (data && data.records) || []) {
      if (!usable(r) || !r.appliedSinceLast || !(r.appliedSinceLast.gallons > 0)) continue;
      if (!(opts && opts.anyBase) && Math.abs(planBase(previousAtSite(data, r)) - base) > 0.005) continue;
      let v = OUTCOMES[r.outcome];
      const month = Number(String(r.sampleDate).slice(5, 7));
      if (has(r.values && r.values.nitrateN_ppm) && r.values.nitrateN_ppm > S.highResidualNitrate_ppm && month >= 8 && month <= 11) v = 1;
      if (v === undefined) continue;
      out.push({ site: r.site, soil: siteSoilType(data, r.site), value: v });
    }
    return out;
  }

  // ---------- model check ("audit") ----------
  // Compares what the starting model predicted with what soils and plants actually did, across ALL shared
  // tests, and suggests new starting values. It only suggests: staff adopt a change by editing the rules
  // in Pages CMS. upTo = only the first N shared tests (in the order they were shared), for milestone checks.
  function audit(data, R, opts) {
    const S = settings(R);
    opts = opts || {};
    const recs = ((data && data.records) || []).slice(0, opts.upTo || undefined);
    const d = { ...data, records: recs };
    const pr = pairs(d, R);
    const step = v => Math.max(1 - S.auditMaxStep, Math.min(1 + S.auditMaxStep, v));
    const out = { tests: recs.length, modelVersion: R && R.version, every: S.auditEvery, minPairs: S.auditMinPairs };
    for (const [nut, model] of [["P", S.pResponse_ppmPerLb_per100sqft], ["K", S.kResponse_ppmPerLb_per100sqft]]) {
      const list = pr[nut].map(x => x.value);
      const e = { pairs: list.length, model, ready: list.length >= S.auditMinPairs };
      if (list.length) {
        e.measured = round(median(list), 1);
        e.bias_pct = Math.round((median(list) / model - 1) * 100); // + = soils rose more than predicted
      }
      if (e.ready) {
        const sh = shrink(list, model, S);
        e.suggested = round(model * step(sh.value / model), 1);
        e.change_pct = Math.round((e.suggested / model - 1) * 100);
      }
      out[nut] = e;
    }
    const sig = nSignals(d, R).map(x => x.value);
    const base = nBase(R);
    const n = { answers: sig.length, current: base, ready: sig.length >= S.auditMinPairs };
    if (sig.length) {
      n.hungry = sig.filter(v => v < 0).length; n.healthy = sig.filter(v => v === 0).length; n.tooMuch = sig.filter(v => v > 0).length;
    }
    if (n.ready) {
      const sh = shrink(sig, 0, { ...S, useMean: true });
      const max = Math.max(0, Math.min(0.5, Number(S.nAdjustMax) || 0));
      n.suggested = round(Math.max(0.7, Math.min(1.3, base * step(1 - sh.value * max))), 2);
      n.change_pct = Math.round((n.suggested / base - 1) * 100);
    }
    out.N = n;
    out.anySuggestion = [out.P, out.K, out.N].some(e => e.ready && Math.abs(e.change_pct) >= 5);
    return out;
  }
  const round = (v, dp) => Math.round(v * 10 ** dp) / 10 ** dp;
  // Milestone check (every auditEvery tests) plus where things stand now.
  function audits(data, R) {
    const S = settings(R), total = ((data && data.records) || []).length;
    const milestone = Math.floor(total / S.auditEvery) * S.auditEvery;
    return { total, milestone: milestone ? audit(data, R, { upTo: milestone }) : null, now: audit(data, R), next: milestone + S.auditEvery };
  }

  // How the last plan's predictions compare with this test (repeat tests). Uses the starting model.
  function predictionCheck(prev, rec, R) {
    const S = settings(R), ap = applied(rec);
    if (!prev || !ap) return null;
    const out = {};
    for (const [key, nut, amt, model] of [["p_ppm", "P", ap.p2o5, S.pResponse_ppmPerLb_per100sqft], ["k_ppm", "K", ap.k2o, S.kResponse_ppmPerLb_per100sqft]]) {
      const a = prev.values && prev.values[key], b = rec.values && rec.values[key];
      if (!has(a) || !has(b) || !has(amt) || amt <= 0) continue;
      out[nut] = { expected: round(amt * model, 1), measured: round(b - a, 1) };
    }
    return Object.keys(out).length ? out : null;
  }

  // What to store with each shared test: the rules version and the advice that was given (for research).
  function planSummary(r, R) {
    if (!r) return null;
    return {
      modelVersion: String((R && R.version) || ""), nBaseFactor: nBase(R),
      stopped: !!r.stopped, totalGallons: r.totalDigestate_gal ?? null, applications: r.applications ?? null,
      perAppGallons: r.perApp_gal ?? null, dilutionParts: r.dilutionParts ?? null, nFactor: r.nFactor ?? 1,
      localDataActive: !!r.localDataActive, projectedPRise_ppm: r.projectedPRise_ppm ?? null, projectedKRise_ppm: r.projectedKRise_ppm ?? null,
      limitedBy: r.limitedBy || "", provisional: !!r.isProvisional,
    };
  }

  // What the calculator should use. opts: { site, soilType }.
  function estimate(data, R, opts) {
    const S = settings(R);
    opts = opts || {};
    if (opts.site && !opts.soilType) opts = { ...opts, soilType: siteSoilType(data, opts.site) };
    const all = pairs(data, R);
    const result = {};
    for (const [nut, prior] of [["P", S.pResponse_ppmPerLb_per100sqft], ["K", S.kResponse_ppmPerLb_per100sqft]]) {
      const e = layered(all[nut], prior, S, opts, S.minPairsToStart, S.minPairsForSite);
      e.prior = prior; e.pairs = e.count;
      e.value = Math.max(prior / 4, e.value);
      result[nut] = e;
    }
    // Nitrogen: average signal (-1..+1), cautiously weighted; factor 1.3 means "give 30% more".
    const n = layered(nSignals(data, R), 0, { ...S, useMean: true }, opts, S.minOutcomesToStart, S.minOutcomesForSite);
    const max = Math.max(0, Math.min(0.5, Number(S.nAdjustMax) || 0));
    n.signal = n.value;
    n.factor = n.active ? 1 - Math.max(-1, Math.min(1, n.value)) * max : 1;
    result.N = n;
    return result;
  }

  // Staff controls (public/content/soil-data-settings.json): mark left-out results so they are not used.
  function applySettings(data, set) {
    const out = new Map(((set && set.leftOut) || []).filter(x => x && x.id).map(x => [String(x.id).trim(), x.reason || "Left out by staff"]));
    return { ...data, records: ((data && data.records) || []).map(r => (out.has(r.id) ? { ...r, exclude: true, excludeReason: out.get(r.id) } : r)) };
  }

  // The data file can be split as it grows: soil-records.json lists older files under "archives".
  // fetchJSON(path) must return the parsed file or null. Returns one combined { sites, records }.
  async function loadData(fetchJSON, base) {
    const main = (await fetchJSON(base + "soil-records.json")) || { sites: [], records: [] };
    const parts = await Promise.all((main.archives || []).map(f => fetchJSON(base + f)));
    return mergeData(main, parts);
  }
  function mergeData(main, parts) {
    const sites = [...(main.sites || [])], records = [...(main.records || [])];
    for (const p of parts) if (p) { sites.push(...(p.sites || [])); records.push(...(p.records || [])); }
    const seen = new Set();
    return { ...main, sites: sites.filter(s => !seen.has(s.code) && seen.add(s.code)), records };
  }

  // One row per shared result, for research (spreadsheets, R, Python). Public display names only.
  function toCSV(data) {
    const V = ["pH", "nitrateN_ppm", "p_ppm", "k_ppm", "om_pct", "soilECe", "co2Burst_ppm", "microbialBiomass", "lead_ppm", "arsenic_ppm", "p_band", "k_band", "om_band", "lead_band"];
    const head = ["result_id", "site_code", "site_name", "site_type", "neighborhood", "soil_type_estimate", "bed_type", "bed_history", "sample_date", "sample_depth_in", "method", "kit", "crop",
      ...V, "ppf_gallons_since_last_test", "ppf_area_sqft", "ppf_application_dates", "days_last_application_to_sample", "ppf_batch", "ppf_totalN_gPerL", "ppf_P2O5_gPerL", "ppf_K2O_gPerL",
      "no_ppf_comparison", "other_amendments", "plant_outcome", "same_spots_and_depth", "flags", "excluded", "notes",
      "model_version", "recommended_gallons", "recommended_doses", "recommended_n_factor", "n_base_factor", "predicted_p_rise_ppm", "predicted_k_rise_ppm", "plan_used_local_data"];
    const q = v => { const t = v === undefined || v === null ? "" : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const rows = [head.join(",")];
    for (const r of [...((data && data.records) || [])].sort((a, b) => String(a.site).localeCompare(String(b.site)) || String(a.sampleDate).localeCompare(String(b.sampleDate)))) {
      const s = findSite(data, r.site) || {};
      const a = r.appliedSinceLast || {};
      const dates = (a.applications || []).map(x => x.date).filter(Boolean).sort();
      const last = dates[dates.length - 1];
      const d = a.digestate || {};
      rows.push([r.id, r.site, s.name, s.siteType, s.neighborhood, s.soilType, s.setting, s.history, r.sampleDate, (r.values || {}).sampleDepth_in || 6, r.method || methodOf(r.values), r.kit, r.crop,
        ...V.map(k => (r.values || {})[k]), a.gallons, a.area_sqft, dates.join(" "), last ? days(last, r.sampleDate) : "", d.batchName, d.totalN_gPerL, d.P2O5_gPerL, d.K2O_gPerL,
        r.comparison ? "yes" : "", (r.amendmentsSinceLast || []).join(" "), r.outcome, r.quality && r.quality.sameSpotsAndDepth ? "yes" : "no",
        (r.flags || []).join("; "), r.exclude ? "yes" : "", r.notes,
        ...(p => [p.modelVersion, p.totalGallons, p.applications, p.nFactor, p.nBaseFactor, p.projectedPRise_ppm, p.projectedKRise_ppm, r.plan ? (p.localDataActive ? "yes" : "no") : ""])(r.plan || {})].map(q).join(","));
    }
    return rows.join("\n") + "\n";
  }

  function siteRecords(data, code) {
    return ((data && data.records) || []).filter(r => r.site === code)
      .sort((a, b) => String(a.sampleDate).localeCompare(String(b.sampleDate)));
  }
  function findSite(data, code) {
    return ((data && data.sites) || []).find(s => s.code === code) || null;
  }

  const api = { SITE_TYPES, KIT_SITE_TYPES, siteTypesForKit, AMENDMENTS, methodOf, toCSV, SOIL_TYPES, SETTINGS, OUTCOMES, loadData, mergeData, nSignals, applySettings, PLAUSIBLE, BIG_JUMP, DEFAULTS, settings, cleanValues, jumpFlags, applied, pairs, estimate, audit, audits, predictionCheck, planSummary, previousAtSite, nBase, siteRecords, findSite, median };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SoilLearning = api;
})(this);
