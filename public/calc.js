/* Pure calculation: soil test + digestate + rules -> recommendation object.
 * Follows the order in the research doc's "Decision logic" section.
 * No page code here, so it can be tested on its own (node test/calc.test.js). */
(function (root) {
  const G_PER_LB = 453.592;
  const L_PER_GAL = 3.78541;
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
  const has = v => v !== null && v !== undefined && v !== "" && !isNaN(v);


  const METALS = ["As", "Cd", "Cu", "Pb", "Hg", "Ni", "Se", "Zn"];
  const METAL_NAMES = { As: "Arsenic", Cd: "Cadmium", Cu: "Copper", Pb: "Lead", Hg: "Mercury", Ni: "Nickel", Se: "Selenium", Zn: "Zinc" };

  // Newest test result first (by sample date).
  function latestScreen(tox) {
    const list = (tox && tox.screens) || [];
    return [...list].sort((a, b) => String(b.sampleDate || "").localeCompare(String(a.sampleDate || "")))[0] || null;
  }

  // Compare one lab result with the safety limits. status: "pass" | "fail" | "untested".
  function evaluateScreen(s, R) {
    const items = [];
    const PL = R.pathogenLimits || { ecoliMax_CFUperG: 1000, salmonellaMustBeAbsent: true };
    items.push({ group: "Bacteria", name: "E. coli", value: has(s.ecoli_CFUperG) ? s.ecoli_CFUperG : null, unit: "CFU/g", limit: PL.ecoliMax_CFUperG,
      status: !has(s.ecoli_CFUperG) ? "untested" : s.ecoli_CFUperG <= PL.ecoliMax_CFUperG ? "pass" : "fail" });
    const sal = s.salmonella || "notTested";
    items.push({ group: "Bacteria", name: "Salmonella", value: sal === "absent" ? "Not detected" : sal === "present" ? "Detected" : null, unit: "in 25 g", limit: "Not detected",
      status: sal === "notTested" ? "untested" : sal === "absent" || !PL.salmonellaMustBeAbsent ? "pass" : "fail" });
    const m = s.metals_mgPerKgDM || {};
    for (const k of METALS) {
      const lim = R.digestateMetalLimits_mgPerKgDM[k];
      items.push({ group: "Metals", name: `${METAL_NAMES[k]} (${k})`, value: has(m[k]) ? m[k] : null, unit: "mg/kg", limit: lim,
        status: !has(m[k]) ? "untested" : m[k] <= lim ? "pass" : "fail" });
    }
    for (const o of s.otherTests || []) {
      items.push({ group: "Other", name: o.name, value: has(o.value) ? o.value : null, unit: o.unit || "", limit: has(o.limit) ? o.limit : null,
        status: !has(o.value) ? "untested" : !has(o.limit) ? "noLimit" : o.value <= o.limit ? "pass" : "fail" });
    }
    const failed = items.filter(i => i.status === "fail");
    const tested = items.filter(i => i.status !== "untested");
    const overall = failed.length ? "fail" : tested.length === 0 ? "untested" : items.some(i => i.status === "untested") ? "partial" : "pass";
    return { items, failed, overall };
  }

  // ---- PPF batch library: each lab result is one batch; use-by date = useBy, or sample date + shelf life ----
  const batchKey = s => `${String(s.sampleDate || "").slice(0, 10)}|${s.batchName || ""}`;
  function useByDate(s, R) {
    if (s.useBy) return String(s.useBy).slice(0, 10);
    const days = R.batchShelfLife_days;
    if (!s.sampleDate || !has(days)) return "";
    const d = new Date(String(s.sampleDate).slice(0, 10) + "T12:00:00");
    d.setDate(d.getDate() + Number(days));
    return d.toISOString().slice(0, 10);
  }
  // status: "fail" (above a limit), "expired", "untested", "ok"
  function batchStatus(s, R, today) {
    const ev = evaluateScreen(s, R);
    const useBy = useByDate(s, R);
    const expired = !!useBy && today > useBy;
    const status = ev.failed.length ? "fail" : expired ? "expired" : ev.overall === "untested" && !s.reportUrl ? "untested" : "ok";
    return { key: batchKey(s), useBy, expired, status, ev };
  }
  const todayStr = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

  function calculate(soil, dig, R, tox, local) {
    const stops = [], warnings = [], notes = [];
    soil = { ...soil };

    // ---------- 0. Kit bands, unknowns and the provisional label ----------
    const provisional = [];
    const B = R.kitBands || {};
    const fromBand = (numKey, bandKey, table, label) => {
      if (has(soil[numKey])) return;
      if (soil[bandKey] && table && has(table[soil[bandKey]])) { soil[numKey] = table[soil[bandKey]]; provisional.push(`${label}: kit band (${soil[bandKey]})`); }
      else provisional.push(`${label}: not known`);
    };
    if (!has(soil.pH)) provisional.push("pH: not known");
    if (!has(soil.nitrateN_ppm)) provisional.push("Nitrate: not known");
    fromBand("p_ppm", "p_band", B.P_ppm, "Phosphorus");
    fromBand("k_ppm", "k_band", B.K_ppm, "Potassium");
    fromBand("om_pct", "om_band", B.OM_pct, "Organic matter");
    if (!has(soil.lead_ppm)) provisional.push(soil.lead_band ? `Lead: kit screen (${soil.lead_band})` : "Lead: not known");
    if (!has(soil.arsenic_ppm)) provisional.push("Arsenic: not known");
    const crops = Array.isArray(R.crops) ? Object.fromEntries(R.crops.map(c => [c.key, c])) : R.crops;
    const methods = Array.isArray(R.applicationMethods) ? Object.fromEntries(R.applicationMethods.map(m => [m.key, m])) : R.applicationMethods;
    const crop = crops[soil.crop];
    if (!crop) throw new Error("Unknown crop: " + soil.crop);
    const method = methods[soil.method] || methods.incorporated || Object.values(methods)[0];
    const per100 = soil.area_sqft / 100;

    // ---------- 1. Safety gates ----------
    if (has(soil.arsenic_ppm)) {
      if (soil.arsenic_ppm > R.soilArsenic_ppm.stop) stops.push(`Soil arsenic (${soil.arsenic_ppm} ppm) is above ${R.soilArsenic_ppm.stop} ppm. Do not grow food in this native soil. Contact King County and WA Ecology soil safety programs.`);
      else if (soil.arsenic_ppm > R.soilArsenic_ppm.advise) warnings.push(`Soil arsenic (${soil.arsenic_ppm} ppm) is above ${R.soilArsenic_ppm.advise} ppm. Grow food in raised beds filled with clean imported soil.`);
    }
    if (has(soil.lead_ppm)) {
      if (soil.lead_ppm > R.soilLead_ppm.stop) stops.push(`Soil lead (${soil.lead_ppm} ppm) is above ${R.soilLead_ppm.stop} ppm. Do not grow food in this native soil. Contact King County and WA Ecology soil safety programs.`);
      else if (soil.lead_ppm > R.soilLead_ppm.advise) warnings.push(`Soil lead (${soil.lead_ppm} ppm) is above ${R.soilLead_ppm.advise} ppm. Grow food in raised beds filled with clean imported soil.`);
    }
    const chosen = soil.batchKey ? ((tox && tox.screens) || []).find(x => batchKey(x) === soil.batchKey) || null : null;
    const latest = chosen || latestScreen(tox);
    const which = chosen ? `Your batch${chosen.batchName ? " (" + chosen.batchName + ")" : ""}` : "The latest safety test";
    const metals = (latest && latest.metals_mgPerKgDM) || dig.metals_mgPerKgDM || {};
    if (latest) {
      const ev = evaluateScreen(latest, R);
      const bad = ev.failed.filter(i => i.group === "Bacteria");
      if (bad.length) stops.push(`${which}, sampled ${String(latest.sampleDate).slice(0, 10)}, had ${bad.map(i => i.name).join(" and ")} above the safe limit. Do not use this digestate${chosen ? "" : " until a new test passes"}.`);
      if (chosen) {
        const st = batchStatus(chosen, R, soil.today || todayStr());
        if (st.expired) (R.expiredBatchStops === false ? warnings : stops).push(`${which} was past its use-by date (${st.useBy}). Old digestate loses nitrogen and may grow bacteria again. ${R.expiredBatchStops === false ? "Use it only on flowers, lawns or paths." : "Do not use it. Ask DVSA for a fresh batch."}`);
      } else notes.push("Choose your PPF batch (from the label) to check its own safety test and use-by date.");
    } else notes.push("No safety test results have been posted for the digestate yet.");
    for (const [m, lim] of Object.entries(R.digestateMetalLimits_mgPerKgDM)) {
      if (has(metals[m]) && metals[m] > lim) stops.push(`Digestate ${m} (${metals[m]} mg/kg) is above the EPA "exceptional quality" limit of ${lim} mg/kg. Do not use this batch.`);
    }
    const untestedMetals = Object.keys(R.digestateMetalLimits_mgPerKgDM).filter(m => !has(metals[m]));
    if (untestedMetals.length) notes.push("The latest digestate test has no result for: " + untestedMetals.join(", ") + ". Test metals before wide use.");

    // Food-bed rule when lead or arsenic only come from a kit screen or location questions
    let foodBedRestricted = false;
    const restrictReasons = [];
    const isFood = crop.isFood !== false;
    if (!has(soil.lead_ppm) && soil.lead_band !== "low") restrictReasons.push(soil.lead_band ? `the kit lead screen read ${soil.lead_band}` : "lead has not been tested");
    if (!has(soil.arsenic_ppm)) {
      const loc = soil.location || {};
      const qs = { plume: "inside the Tacoma Smelter Plume area", industrial: "near the Duwamish industrial corridor", oldBuilding: "near a building built before 1978", busyRoad: "near a busy road" };
      const flagged = Object.keys(qs).filter(k => loc[k] !== "no");
      if (flagged.length) restrictReasons.push("arsenic has not been tested and the bed may be " + flagged.map(k => qs[k] + (loc[k] === "yes" ? "" : " (unsure)")).join(", "));
    }
    if (isFood && restrictReasons.length) {
      foodBedRestricted = true;
      warnings.push("Until a lab confirms lead and arsenic, use this digestate only on flowers, paths, or raised beds filled with clean imported soil, not in-ground food beds. Why: " + restrictReasons.join("; ") + ". A free WA Ecology SoilSHOP screening or a low-cost lab lead + arsenic test can unlock food beds.");
    }

    // ---------- 2. Season gate ----------
    if (has(soil.month) && R.noApplyMonths.map(Number).includes(Number(soil.month)))
      stops.push(`${MONTHS[soil.month - 1]} is in the wet season (October to February). Winter rain washes nitrogen out before plants can use it. Wait until March.`);

    // ---------- 3. Salt gate ----------
    if (has(soil.soilECe)) {
      if (soil.soilECe >= crop.saltECe) stops.push(`Soil salts (${soil.soilECe} dS/m) are at or above what ${crop.label.toLowerCase()} tolerates (${crop.saltECe} dS/m). Water deeply to wash salts down, then retest before adding digestate.`);
      else if (soil.soilECe >= R.soilECe_general.marginal) warnings.push(`Soil salts (${soil.soilECe} dS/m) are marginal. Use the full dilution and water in well.`);
    }

    // Digestate form
    if (dig.dryMatter_pct > R.fibreDryMatterAbove_pct)
      stops.push(`This digestate is fibre (${dig.dryMatter_pct}% dry matter). Fibre releases little nitrogen in the first year, so use it as a soil conditioner like compost, not with this calculator.`);

    // ---------- 4. N rate ----------
    const need = R.cropNeed_lbN_per100sqft[soil.bedType || "newBed"][crop.group];
    const perPpm = R.nitrateCredit_lbN_per100sqft_perPpm[String(soil.sampleDepth_in) === "12" ? "depth12in" : "depth6in"];
    const nitrateCredit = has(soil.nitrateN_ppm) ? soil.nitrateN_ppm * perPpm : 0;
    if (!has(soil.nitrateN_ppm)) notes.push("No nitrate result, so no credit was given for nitrogen already in the soil.");

    const omCredit = has(soil.om_pct) ? soil.om_pct * R.omCredit_lbN_per100sqft_perPctOM : null;
    let respCredit = null;
    if (has(soil.co2Burst_ppm)) {
      respCredit = soil.co2Burst_ppm < R.co2Burst_minUsable_ppm ? 0
        : (soil.co2Burst_ppm / R.co2Burst_CtoN * R.co2Burst_ppmToLbAcre) / 435.6;
    }
    let bioCredit = 0, bioCreditFrom = "none";
    if (respCredit !== null && omCredit !== null) { bioCredit = Math.min(respCredit, omCredit); bioCreditFrom = respCredit <= omCredit ? "respiration" : "organic matter"; }
    else if (respCredit !== null) { bioCredit = respCredit; bioCreditFrom = "respiration"; }
    else if (omCredit !== null) { bioCredit = omCredit; bioCreditFrom = "organic matter"; }

    // Local tuning (learn.js) from how plants did on earlier plans: can raise or lower the N still needed.
    // Inactive until enough shared results exist; the yearly N cap and per-dose limits below still apply.
    const L = R.learning || {};
    const learnOn = L.enabled !== false;
    const nLocal = learnOn && local && local.N && local.N.active ? local.N : null;
    const nFactor = nLocal ? nLocal.factor : 1;
    // Staff-approved baseline from a model check (rules.learning.nBaseFactor, default 1): applies to everyone.
    const nBaseFactor = Math.max(0.7, Math.min(1.3, Number(L.nBaseFactor) || 1));
    const netNBase = Math.max(0, need - nitrateCredit - bioCredit) * nBaseFactor;
    const netN = netNBase * nFactor;
    if (nLocal && Math.abs(nFactor - 1) >= 0.005 && netNBase > 0)
      notes.push(`Growers' shared results (${nLocal.source}) suggest ${nFactor > 1 ? "plants here need more" : "plants here need less"} nitrogen than the international average, so the nitrogen dose is ${Math.round(Math.abs(nFactor - 1) * 100)}% ${nFactor > 1 ? "higher" : "lower"}.`);

    // PAN per liter of digestate
    const nh4 = has(dig.ammoniumN_gPerL) ? dig.ammoniumN_gPerL : dig.totalN_gPerL * R.defaultAmmoniumShare;
    if (!has(dig.ammoniumN_gPerL)) notes.push("The digestate analysis has no ammonium-N value, so 70% of total N was assumed.");
    const orgN = Math.max(0, dig.totalN_gPerL - nh4);
    const M = dig.dryMatter_pct < 5 ? R.organicNAvailability.under5pctDM : R.organicNAvailability.from5to10pctDM;
    const pan_gPerL = nh4 * method.R + orgN * M;
    if (pan_gPerL <= 0) throw new Error("Digestate has no available nitrogen; check the digestate lab values.");

    let L100 = (netN * G_PER_LB) / pan_gPerL;
    let limitedBy = "nitrogen need";
    if (netN === 0) notes.push("The soil already supplies enough nitrogen for this crop. No digestate is needed this season.");

    // Annual total-N cap
    const annualCapL = (R.maxAnnualTotalN_lb_per100sqft * G_PER_LB) / dig.totalN_gPerL;
    if (L100 > annualCapL) { L100 = annualCapL; limitedBy = "yearly nitrogen limit"; }

    if (!has(soil.soilECe) && has(R.unknownSaltsRateFactor) && L100 > 0) {
      L100 *= R.unknownSaltsRateFactor;
      notes.push(`Soil salts were not tested, so the dose was lowered by ${Math.round((1 - R.unknownSaltsRateFactor) * 100)}% and the digestate is diluted more, to be safe.`);
    }

    // ---------- 5. P cap ----------
    const p2o5 = has(dig.P2O5_gPerL) ? dig.P2O5_gPerL : has(dig.P_gPerL) ? dig.P_gPerL * 2.29 : 0;
    const k2o  = has(dig.K2O_gPerL)  ? dig.K2O_gPerL  : has(dig.K_gPerL)  ? dig.K_gPerL * 1.20 : 0;
    const P = R.soilP_ppm;
    const pResp = local && local.P ? local.P : { value: L.pResponse_ppmPerLb_per100sqft || 24.2, active: false, source: "international averages" };
    const pLocalOn = learnOn && pResp.active;
    let pBand = "unknown";
    if (has(soil.p_ppm)) pBand = soil.p_ppm > P.stop ? "very excessive" : soil.p_ppm > P.excessive ? "excessive" : soil.p_ppm > P.high ? "high" : soil.p_ppm < P.low ? "low" : "medium";
    if (pBand === "very excessive") stops.push(`Soil phosphorus (${soil.p_ppm} ppm) is far too high. Do not add digestate; use a phosphorus-free nitrogen source and retest. Extra P can wash into the Duwamish.`);
    else if ((pBand === "high" || pBand === "excessive") && p2o5 > 0) {
      // If local soils build P slower (or faster) than average, the cap scales, within pCapScale limits.
      const prior = L.pResponse_ppmPerLb_per100sqft || 24.2;
      const scale = pLocalOn ? Math.max(L.pCapScaleMin ?? 0.67, Math.min(L.pCapScaleMax ?? 1.5, prior / pResp.value)) : 1;
      const capL = (R.maxP2O5_lb_per100sqft[pBand] * scale * G_PER_LB) / p2o5;
      if (capL < L100) { L100 = capL; limitedBy = "phosphorus"; notes.push("Soil phosphorus is already " + pBand + ", so the dose is capped. Make up any nitrogen shortfall with a low-phosphorus source."); }
    }

    // Local soil data: keep a medium-P bed from being pushed over the "excessive" line, using how fast P really builds here.
    const kResp = local && local.K ? local.K : { value: L.kResponse_ppmPerLb_per100sqft || 54.4, active: false, source: "international averages" };
    if (pLocalOn && pBand === "medium" && has(soil.p_ppm) && p2o5 > 0 && pBand !== "very excessive") {
      const roomPpm = Math.max(0, P.excessive - soil.p_ppm);
      const capL = (roomPpm / pResp.value) * G_PER_LB / p2o5;
      if (capL < L100) {
        L100 = capL; limitedBy = "phosphorus build-up (local data)";
        notes.push(`Repeat soil tests shared by local growers show phosphorus building up, so the dose is capped to keep this bed below ${P.excessive} ppm. Make up any nitrogen shortfall with a low-phosphorus source.`);
      }
    }

    // K
    const K = R.soilK_ppm;
    const kBand = !has(soil.k_ppm) ? "unknown" : soil.k_ppm > K.excessive ? "excessive" : soil.k_ppm > K.high ? "high" : soil.k_ppm < K.low ? "low" : "medium";
    if (kBand === "excessive") warnings.push("Soil potassium is excessive. Digestate adds more; consider lower doses.");
    if (kBand === "low") notes.push("Soil potassium is low. Digestate supplies some potassium, but you may need another potassium source.");

    // ---------- 6. Split ----------
    const mb = soil.microbialBiomass;
    const MB = R.microbialBiomass_ugC_per_g;
    const mbClass = !has(mb) ? "not tested" : mb < MB.low ? "low" : mb < MB.good ? "fair" : mb < MB.excellent ? "good" : "excellent";
    let capPerDoseL = Math.min((R.maxPAN_perApplication_lb_per100sqft * G_PER_LB) / pan_gPerL, R.maxVolume_perApplication_gal_per100sqft * L_PER_GAL);
    if (mbClass === "low") { capPerDoseL /= 2; notes.push("Soil microbial life is low, so doses are smaller and more frequent to avoid shocking soil microbes."); }

    const stopped = stops.length > 0;
    if (stopped) L100 = 0;
    const nApps = L100 > 1e-9 ? Math.ceil(L100 / capPerDoseL - 1e-9) : 0;

    // ---------- 7. Dilution ----------
    const target = (crop.saltSensitive || !has(soil.soilECe)) ? R.targetDilutedEC.sensitive : R.targetDilutedEC.normal;
    const dilutionParts = has(dig.ec_dS_per_m) ? Math.max(R.minDilutionParts, Math.ceil(dig.ec_dS_per_m / target) - 1) : Math.max(R.minDilutionParts, 4);
    if (has(dig.chloride_mgPerL) && dig.chloride_mgPerL > R.chlorideWarn_mgPerL && crop.saltSensitive)
      warnings.push(`Digestate chloride is high (${dig.chloride_mgPerL} mg/L) and ${crop.label.toLowerCase()} is salt-sensitive. Watch for leaf-edge burn.`);

    // ---------- 8. Food safety ----------
    const cls = dig.pathogenClass || "untreated";
    const harvestDays = R.daysBeforeHarvest[cls][crop.touchesSoil ? "touchesSoil" : "offSoil"];
    let timing;
    if (cls === "untreated") timing = "preplant";
    else if (cls === "treatedUntested") timing = "preplantOrBetweenRows";
    else timing = "split";
    if (cls !== "treatedTested") warnings.push(cls === "untreated"
      ? "This digestate has not been pasteurised or heat-treated. Apply it only before planting, worked into the soil, never on growing plants."
      : "This digestate has been heat-treated but has no current pathogen test. Apply only before planting or between rows, never on any part of a plant that is eaten.");

    // ---------- 9. Advisory ----------
    let pHAdvice = "Soil pH is in the good range for most vegetables.";
    if (has(soil.pH)) {
      if (soil.pH < R.pH.limeBelow) pHAdvice = "Soil is quite acidic. Work in garden lime before planting (OSU suggests 5 to 10 lb per 100 sq ft; a buffer pH test sets the exact amount). Digestate is still fine to use.";
      else if (soil.pH < R.pH.min) pHAdvice = "Soil is slightly acidic. Digestate is alkaline and may raise pH a little; recheck next season.";
      else if (soil.pH > R.pH.incorporateAbove) {
        pHAdvice = "Soil is alkaline, so ammonia escapes faster. Work digestate in or water it in within 1 hour.";
        if (soil.method !== "incorporated") warnings.push("Alkaline soil: switch to working the digestate in within 1 hour, or much of its nitrogen will be lost as ammonia.");
      }
    }
    if (soil.method === "surface") warnings.push("Leaving digestate on the surface loses about 45% of its ammonium to the air. Working it in within 1 hour is better and needs less digestate.");
    if (has(soil.om_pct) && soil.om_pct < R.lowOM_pct) notes.push("Organic matter is under 3%. Add compost too: liquid digestate adds nutrients but little lasting carbon.");

    const totalL = L100 * per100;
    const projectedPRise_ppm = p2o5 > 0 ? L100 * p2o5 / G_PER_LB * pResp.value : 0;
    const projectedKRise_ppm = k2o > 0 ? L100 * k2o / G_PER_LB * kResp.value : 0;
    const perAppL = nApps ? totalL / nApps : 0;
    if (dig.isPlaceholder) warnings.unshift("Digestate values are placeholders, not DVSA lab results. Do not apply based on these numbers.");

    return {
      stopped, stops, warnings, notes,
      area_sqft: soil.area_sqft, cropLabel: crop.label, cropGroup: crop.group, touchesSoil: crop.touchesSoil,
      methodLabel: method.label, methodR: method.R,
      need_lb100: need,
      nitrateCredit_lb100: round(nitrateCredit, 3),
      bioCredit_lb100: round(bioCredit, 3), bioCreditFrom,
      netN_lb100: round(netN, 3),
      pan_gPerL: round(pan_gPerL, 2),
      limitedBy, pBand, kBand, mbClass,
      p2o5Applied_lb100: round(L100 * p2o5 / G_PER_LB, 3),
      k2oApplied_lb100: round(L100 * k2o / G_PER_LB, 3),
      totalNApplied_lb100: round(L100 * dig.totalN_gPerL / G_PER_LB, 3),
      pHAdvice, dilutionParts, targetEC: target,
      applications: nApps, daysBetween: R.daysBetweenApplications, timing,
      totalDigestate_L: round(totalL, 2), totalDigestate_gal: round(totalL / L_PER_GAL, 2),
      perApp_L: round(perAppL, 2), perApp_gal: round(perAppL / L_PER_GAL, 2),
      perAppWater_L: round(perAppL * dilutionParts, 1), perAppWater_gal: round(perAppL * dilutionParts / L_PER_GAL, 1),
      pathogenClass: cls, harvestDays: isFood ? harvestDays : 0, isFood,
      provisional, isProvisional: provisional.length > 0, foodBedRestricted,
      projectedPRise_ppm: round(projectedPRise_ppm, 1), projectedKRise_ppm: round(projectedKRise_ppm, 1),
      projectionSource: pResp.source, localDataActive: !!(pLocalOn || nLocal),
      nFactor: round(nFactor, 2), nBaseFactor, netNBase_lb100: round(netNBase, 3), nSource: nLocal ? nLocal.source : "international averages"
    };
  }

  const api = { calculate, MONTHS, latestScreen, evaluateScreen, batchKey, useByDate, batchStatus };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DigestateCalc = api;
})(this);
