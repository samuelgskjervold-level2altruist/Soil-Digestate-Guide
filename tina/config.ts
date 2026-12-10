import { defineConfig } from "tinacms";

// Editable content for the Soil Test to Digestate Guide.
// Each collection is a single JSON file in public/content/, edited as a form at /admin.

const num = (name: string, label: string, description?: string) => ({ type: "number" as const, name, label, description });
const obj = (name: string, label: string, fields: any[], description?: string) => ({ type: "object" as const, name, label, fields, description });
const single = { allowedActions: { create: false, delete: false } };

export default defineConfig({
  branch: process.env.TINA_BRANCH || process.env.VERCEL_GIT_COMMIT_REF || "main",
  clientId: process.env.NEXT_PUBLIC_TINA_CLIENT_ID || process.env.TINA_CLIENT_ID,
  token: process.env.TINA_TOKEN,
  build: { outputFolder: "admin", publicFolder: "public" },
  media: { tina: { mediaRoot: "uploads", publicFolder: "public" } },
  schema: {
    collections: [
      {
        name: "page", label: "Page text", path: "public/content", format: "json",
        match: { include: "page" }, ui: single,
        fields: [
          { type: "string", name: "title", label: "Page title", required: true },
          { type: "string", name: "intro", label: "Intro sentence", ui: { component: "textarea" } },
          { type: "string", name: "banner", label: "Yellow warning banner", ui: { component: "textarea" } },
          { type: "string", name: "footer", label: "Footer text", ui: { component: "textarea" } },
        ],
      },
      {
        name: "digestate", label: "Digestate lab values", path: "public/content", format: "json",
        match: { include: "digestate" }, ui: single,
        fields: [
          { type: "string", name: "batchName", label: "Batch name", required: true },
          { type: "string", name: "sampleDate", label: "Sample date (YYYY-MM-DD)" },
          { type: "boolean", name: "isPlaceholder", label: "These are placeholder values, not real lab data", description: "Untick once real DVSA lab results are entered. While ticked, the site warns users." },
          num("dryMatter_pct", "Dry matter (%)", "Under 5 = liquid; over 10 = fibre (calculator stops)."),
          num("totalN_gPerL", "Total N (g/L)"),
          num("ammoniumN_gPerL", "Ammonium-N, NH4-N (g/L)", "Leave empty if not reported: 70% of total N is assumed."),
          num("P2O5_gPerL", "Phosphate, P2O5 (g/L)", "Fill this OR elemental P below."),
          num("P_gPerL", "Phosphorus as P (g/L)"),
          num("K2O_gPerL", "Potash, K2O (g/L)", "Fill this OR elemental K below."),
          num("K_gPerL", "Potassium as K (g/L)"),
          num("pH", "pH"),
          num("ec_dS_per_m", "Salts, EC (dS/m = mS/cm)"),
          num("chloride_mgPerL", "Chloride (mg/L)"),
          {
            type: "string", name: "pathogenClass", label: "Pathogen status",
            options: [
              { value: "untreated", label: "Untreated (mesophilic only, no pasteurisation)" },
              { value: "treatedUntested", label: "Heat-treated, no current pathogen test" },
              { value: "treatedTested", label: "Heat-treated AND passed E. coli and Salmonella test" },
            ],
          },
          obj("metals_mgPerKgDM", "Metals (mg/kg dry matter, leave empty if not tested)",
            ["As", "Cd", "Cu", "Pb", "Hg", "Ni", "Se", "Zn"].map((m) => num(m, m))),
          { type: "string", name: "notes", label: "Notes", ui: { component: "textarea" } },
        ],
      },
      {
        name: "toxscreens", label: "PPF safety test results", path: "public/content", format: "json",
        match: { include: "toxscreens" }, ui: single,
        fields: [
          { type: "string", name: "heading", label: "Section heading" },
          { type: "string", name: "intro", label: "Intro text", ui: { component: "textarea" } },
          {
            type: "object", name: "screens", label: "Test results (add one per lab report)", list: true,
            ui: { itemProps: (item: any) => ({ label: `${(item?.sampleDate || "").slice(0, 10)} ${item?.batchName || ""}`.trim() || "New result" }) },
            fields: [
              { type: "datetime", name: "sampleDate", label: "Date sample was taken", required: true },
              { type: "datetime", name: "reportDate", label: "Date results came back" },
              { type: "string", name: "batchName", label: "Digestate batch" },
              { type: "string", name: "lab", label: "Lab name" },
              { type: "string", name: "reportUrl", label: "Link to full lab report (optional)" },
              num("ecoli_CFUperG", "E. coli (CFU per gram)", "Leave empty if not tested. Limit: 1,000 (PAS 110)."),
              {
                type: "string", name: "salmonella", label: "Salmonella (in 25 g)",
                options: [
                  { value: "notTested", label: "Not tested" },
                  { value: "absent", label: "Not detected" },
                  { value: "present", label: "Detected" },
                ],
              },
              obj("metals_mgPerKgDM", "Metals (mg/kg dry matter, leave empty if not tested)",
                ["As", "Cd", "Cu", "Pb", "Hg", "Ni", "Se", "Zn"].map((m) => num(m, m))),
              {
                type: "object", name: "otherTests", label: "Other contaminants (e.g. PFAS, microplastics)", list: true,
                ui: { itemProps: (item: any) => ({ label: item?.name }) },
                fields: [
                  { type: "string", name: "name", label: "What was tested", required: true },
                  num("value", "Result"),
                  { type: "string", name: "unit", label: "Unit" },
                  num("limit", "Safety limit (same unit, if one exists)"),
                  { type: "string", name: "notes", label: "Notes" },
                ],
              },
              { type: "string", name: "notes", label: "Plain-language notes for the community", ui: { component: "textarea" } },
            ],
          },
        ],
      },
      {
        name: "rules", label: "Application rules (advanced)", path: "public/content", format: "json",
        match: { include: "rules" }, ui: single,
        fields: [
          { type: "string", name: "version", label: "Rules version", description: "Change this whenever you edit rules, so printed plans show which rules were used." },
          {
            type: "object", name: "crops", label: "Crops", list: true,
            ui: { itemProps: (item: any) => ({ label: item?.label }) },
            fields: [
              { type: "string", name: "key", label: "Short id (no spaces)", required: true },
              { type: "string", name: "label", label: "Name shown to users", required: true },
              { type: "string", name: "group", label: "Nitrogen group", options: ["light", "medium", "heavy"], description: "OSU EM 9235" },
              num("saltECe", "Salt threshold, soil ECe (dS/m)", "FAO 61 Table A1.1"),
              { type: "boolean", name: "touchesSoil", label: "Edible part touches soil" },
              { type: "boolean", name: "saltSensitive", label: "Salt-sensitive (dilute more)" },
            ],
          },
          obj("cropNeed_lbN_per100sqft", "Crop N need (lb PAN per 100 sq ft) [Sourced: OSU EM 9235]", [
            obj("newBed", "New / transition beds", ["light", "medium", "heavy"].map((g) => num(g, g))),
            obj("establishedBed", "Established beds", ["light", "medium", "heavy"].map((g) => num(g, g))),
          ]),
          {
            type: "object", name: "applicationMethods", label: "Application methods [Sourced: OSU EM 8954]", list: true,
            ui: { itemProps: (item: any) => ({ label: item?.label }) },
            fields: [
              { type: "string", name: "key", label: "Short id", required: true },
              { type: "string", name: "label", label: "Description shown to users" },
              num("R", "Share of ammonium kept (0–1)"),
            ],
          },
          obj("organicNAvailability", "Organic N released this season [Sourced: EM 8954]", [
            num("under5pctDM", "Under 5% dry matter"), num("from5to10pctDM", "5–10% dry matter"),
          ]),
          num("fibreDryMatterAbove_pct", "Treat as fibre above this dry matter (%)"),
          num("defaultAmmoniumShare", "Assumed NH4 share when not reported (0–1) [Guess]"),
          obj("nitrateCredit_lbN_per100sqft_perPpm", "Nitrate credit per ppm (lb N/100 sq ft) [Derived: EC 1478]", [
            num("depth6in", "6-inch sample"), num("depth12in", "12-inch sample"),
          ]),
          num("co2Burst_CtoN", "CO2-burst: soil C:N assumed [Guess, Solvita]"),
          num("co2Burst_ppmToLbAcre", "CO2-burst: ppm to lb/acre factor"),
          num("co2Burst_minUsable_ppm", "CO2-burst: ignore readings below (ppm)"),
          num("omCredit_lbN_per100sqft_perPctOM", "Organic matter N credit per 1% OM [Guess]"),
          num("maxPAN_perApplication_lb_per100sqft", "Max PAN per dose (lb/100 sq ft) [Guess]"),
          num("maxVolume_perApplication_gal_per100sqft", "Max volume per dose (gal/100 sq ft) [Sourced: SRUC]"),
          num("maxAnnualTotalN_lb_per100sqft", "Max total N per 12 months (lb/100 sq ft) [Sourced: UK NVZ]"),
          num("daysBetweenApplications", "Days between doses [Sourced: SRUC]"),
          obj("soilP_ppm", "Soil P bands, Bray P1 ppm [Sourced: EC 1478]", [
            num("low", "Low below"), num("high", "High above"), num("excessive", "Excessive above"), num("stop", "Stop above [Guess]"),
          ]),
          obj("maxP2O5_lb_per100sqft", "P2O5 cap (lb/100 sq ft) [Derived/Guess]", [
            num("high", "When soil P is high"), num("excessive", "When soil P is excessive"),
          ]),
          obj("soilK_ppm", "Soil K bands, ppm [Sourced: EC 1478]", [
            num("low", "Low below"), num("high", "High above"), num("excessive", "Excessive above"),
          ]),
          obj("pH", "pH bands [Sourced: EC 1478, EC 1503]", [
            num("limeBelow", "Advise lime below"), num("min", "Target min"), num("max", "Target max"), num("incorporateAbove", "Require incorporation above"),
          ]),
          obj("soilECe_general", "Soil salt bands, dS/m [Sourced: EC 1478]", [
            num("marginal", "Marginal at"), num("unsuitable", "Unsuitable at"),
          ]),
          obj("targetDilutedEC", "Diluted digestate EC target, dS/m [Guess]", [
            num("normal", "Most crops"), num("sensitive", "Salt-sensitive crops"),
          ]),
          num("minDilutionParts", "Minimum parts water per part digestate"),
          num("chlorideWarn_mgPerL", "Warn when digestate chloride above (mg/L) [Guess]"),
          obj("microbialBiomass_ugC_per_g", "Microbial biomass classes, µg C/g [Sourced: microBIOMETER]", [
            num("low", "Low below"), num("good", "Good from"), num("excellent", "Excellent from"),
          ]),
          num("lowOM_pct", "Suggest compost when OM below (%) [Guess]"),
          obj("soilArsenic_ppm", "Soil arsenic, ppm [Sourced: WA Ecology]", [num("advise", "Advise raised beds above"), num("stop", "Stop above")]),
          obj("soilLead_ppm", "Soil lead, ppm [Sourced: WA Ecology]", [num("advise", "Advise raised beds above"), num("stop", "Stop above")]),
          obj("digestateMetalLimits_mgPerKgDM", "Digestate metal limits, mg/kg DM [Sourced: EPA 503 EQ]",
            ["As", "Cd", "Cu", "Pb", "Hg", "Ni", "Se", "Zn"].map((m) => num(m, m))),
          {
            type: "string", name: "noApplyMonths", label: "Months with no application [Guess]", list: true,
            options: ["January","February","March","April","May","June","July","August","September","October","November","December"].map((m, i) => ({ value: String(i + 1), label: m })),
          },
          obj("pathogenLimits", "Pathogen limits [Sourced: PAS 110]", [
            num("ecoliMax_CFUperG", "Max E. coli (CFU/g)"),
            { type: "boolean", name: "salmonellaMustBeAbsent", label: "Salmonella must be absent in 25 g" },
          ]),
          obj("daysBeforeHarvest", "Days from last dose to harvest [Sourced: NOP, FSMA; tested values Guess]",
            [["untreated", "Untreated"], ["treatedUntested", "Treated, untested"], ["treatedTested", "Treated and tested"]].map(([n, l]) =>
              obj(n, l, [num("touchesSoil", "Edible part touches soil"), num("offSoil", "Edible part off the soil")]))),
        ],
      },
    ],
  },
});
