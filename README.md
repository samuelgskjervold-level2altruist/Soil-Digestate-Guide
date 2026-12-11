# Soil Test to Digestate Guide (draft v0.3)

A website with a home page (general information on digestate, podcast and papers), a soil test kit options page, and a calculator where gardeners enter a bed's soil test results and get plain-language instructions for applying DVSA food-waste digestate. Content lives in plain JSON files edited with Pages CMS (or GitHub's editor); the site is published by Vercel.

**Status: draft.** Rules come from the research doc "Digestate application rules, thresholds and formulas" and are tagged Sourced, Derived or Guess. The digestate values are placeholders (modelled on a typical UK food-waste digestate) until DVSA lab results arrive.

## Where things are
| What | File | Pages CMS form |
|---|---|---|
| Home page text and information links | `public/content/home.json` | Home page |
| Soil test kits (order, contents, calculator inputs) | `public/content/kits.json` | Soil test kits |
| PPF safety (tox screen) results | `public/content/toxscreens.json` | PPF safety test results |
| Digestate lab analysis | `public/content/digestate.json` | Digestate lab values |
| Calculator title, intro, banner, footer | `public/content/page.json` | Page text |
| Every rate and threshold | `public/content/rules.json` | Application rules (advanced) |
| Calculation | `public/calc.js` | (code) |
| Pages | `index.html` + `home.js` (home), `kits.html` + `kits.js`, `calculator.html` + `app.js`, shared `site.js` | (code) |
| Colors and fonts (rebrand here) | `public/theme.css` | (code) |
| Layout styles | `public/style.css` | (code) |
| Shared soil data (from "Track this site over time") | `public/data/soil-records.json` | (written by the site) |
| PPF batch library | `public/batches.html` + `batches.js` (reads `toxscreens.json`) | PPF safety test results |
| Shared soil data staff controls | `public/content/soil-data-settings.json` | Shared soil data (staff controls) |
| Form definitions | `.pages.yml` | (config) |

There is no build step and no dependencies. Vercel serves the `public/` folder as-is.

## Staff upload page (/staff.html)
A password-protected page where staff drop a lab report PDF, check the date, optionally type the numbers, and press Publish. The serverless function `api/staff-upload.js` (no packages) saves the PDF to `public/reports/` and adds an entry to `public/content/toxscreens.json` by committing to GitHub; Vercel then redeploys in 1 to 2 minutes.

It needs two Vercel environment variables (Project → Settings → Environment Variables), then a redeploy:
- `STAFF_PASSWORD`: the shared staff password.
- `GITHUB_TOKEN`: a GitHub fine-grained personal access token, **Expiration: No expiration**, Repository access: only this repository, Permissions: **Contents: Read and write**. Made by whoever owns the repository.

Optional: `GITHUB_REPO` (owner/name; otherwise Vercel's linked repo is used) and `GITHUB_BRANCH` (default main). Until both required values exist the page says it is not switched on. Pages CMS stays available as a backup editor.

## Shared soil data ("Track this site over time")
Step 5 of the calculator form, just above the button, is an optional box: **"Track this site over time"**. When it is ticked, pressing the button saves that soil test under the site's name, then shows the plan. Every plan starts with a status box: "you're getting personalized advice", or how many more tests this site needs (3 tests, i.e. 2 repeat tests with PPF recorded), or, if nothing was saved, a gentle invitation to start tracking. It reads like a loading-screen tip: a soil fact (edit them in Pages CMS, Calculator page, "tips"), a prediction check on repeat tests, a next-test date with a calendar file, and the community count.

### Model check (every 100 shared tests)
`data.html#model-check` compares the model's predictions with what soils and plants did across everyone's results (`SoilLearning.audit`). It only *suggests* new starting values (P and K response, and a nitrogen baseline `learning.nBaseFactor`), at most 25% per check. Staff adopt a suggestion by editing those values in Pages CMS (Rules, "Shared soil data tuning") and raising the rules version; that reaches everyone, including people who don't track a site. Each saved test stores the rules version and the advice it got (`record.plan`, also in the CSV). After a new nitrogen baseline is adopted, plant answers about plans made under the old baseline stop counting toward live tuning, so the same evidence never pushes twice. Results are saved to `public/data/soil-records.json` by `api/share-results.js`, which commits to GitHub with the same `GITHUB_TOKEN` as the staff page (no password, no new account). Shared results are public on the site; the form asks for no personal details and refuses street addresses, phone numbers and emails in site names.

- **Site profiles.** A site is one garden, garden bed or farm (lawns and yards are left out of sharing on purpose). Kits decide the list: the farm kit shares into **commercial farms**; the garden and same-day kits into **community and personal gardens**; lab results (no kit) can use either. Sharers search the list by name ("Sam's Garden", "Sasha's Garden") or add a new site with a public display name, optional neighborhood, their own soil-type estimate (sandy / loamy / clay / not sure, with a squeeze-test hint), how it's grown and its history. Each site has a code, a history page (`data.html?site=<code>`) and its own calculator (`calculator.html?site=<code>`), tuned by its own history.
- **Research-ready records.** Each result stores: sample date and depth, method (`lab`, `kit` or `mixed`, from whether colour bands were used), kit, crop, every PPF application since the last test (date + gallons, plus area and the batch's N/P/K), other amendments (compost, manure, other fertilizer, lime), a **no-PPF comparison** flag for sites left untreated on purpose, the plant outcome, sampling-quality answers, flags, and the sharer's consent ("public on this website and may be used in DVSA research and publications"; required). `data.html` has **Download all shared data (CSV)**, one row per result (`SoilLearning.toCSV`). The same CSV is live at `/data/soil-data.csv` (`api/soil-data.js`, via a rewrite in `vercel.json`), so a Google Sheet can stay current with `=IMPORTDATA("https://the-soil-digestate-guide.vercel.app/data/soil-data.csv")` in cell A1 (Google refreshes it about every hour).
- **Counters and "is shared data shaping this plan?"** The calculator shows community totals (results, sites, this site's tests). Every plan has a box saying whether shared data changed it, which parts and from whose results (including the site's own history), or how many more results are needed before tuning starts. After sharing, people see "test #N at your site" and how many more until their site gets its own tuning. The calculator remembers the last site this browser shared for (`?site=none` turns that off).
- **Junk and spam protection.** Hidden robot-trap box; a signed ticket (form open 4 s to 12 h); at most 40 shares a day, 3 per site a day, 10 new sites a day; every number must be in a believable range (`public/learn.js`, `PLAUSIBLE`); one result per site per sample date; big jumps since the last test (pH > 1.5, P > 80 ppm, K > 300 ppm, OM > 4 %) are kept but flagged and not used.
- **Staff controls** (Pages CMS form "Shared soil data (staff controls)", file `public/content/soil-data-settings.json`): untick *Sharing is open* to pause new shares; add a result's id (shown on the site history page) to *Results left out* to drop it from tuning.

### How the tuning works (`public/learn.js`)
Everything starts from international averages and changes nothing until there is enough local data. Each tuned number is a cautious weighted average, `weight = n / (n + k)`, with `k` = `priorStrength` (10), raised when results disagree. It is worked out in three steps: all shared results, then sites with the same soil type, then this one site (each step needs its own minimum).

| What is tuned | Evidence | Starts after | Effect (both directions) |
|---|---|---|---|
| Nitrogen dose | "How did the plants do on that digestate?" (hungry / healthy / too much), plus late-season (Aug to Nov) nitrate above 25 ppm counting as "too much" | 5 answers (2 for a site's own) | Up or down by at most `nAdjustMax` (30 %) |
| P cap on P-rich soils | Soil P change between careful repeat tests, per lb P2O5 applied | 5 test pairs (2 for a site's own) | Cap scales 0.67x to 1.5x; medium-P beds are kept from crossing "excessive" |
| Predicted P and K rise | Same test pairs | same | Shown on every plan |

Never changed by tuning: lead, arsenic, digestate metals and bacteria, salts, season, the yearly total-N cap, per-dose limits, the P "stop" level. Turn tuning off with `rules.learning.enabled = false`. Starting values are derived from ~18 lb P2O5 and ~8 lb K2O per acre per ppm of soil test.

### When the data file gets big
Each result is about 0.6 KB and each site profile about 0.25 KB, so 10,000 results is about 6 MB. When `soil-records.json` passes about 5 MB, move older results to an archive file (for example `public/data/soil-records-2027.json`, same `{ "sites": [], "records": [] }` shape) and list it in the main file as `"archives": ["soil-records-2027.json"]`. The pages and the share function already read archives. Each share triggers a Vercel redeploy (about 1 to 2 minutes before it shows).

## PPF batch library (`batches.html`)
Every posted safety test is a batch. The library is searchable by batch name, lab or date and shows each batch's use-by date and status: OK to use, Do not use (above a safety limit), Past its use-by date (flowers, lawns or paths only), or Not tested yet. The use-by date is the `useBy` field (staff page or Pages CMS) or, if empty, the sample date plus `rules.batchShelfLife_days` (180, a guess). The calculator asks which batch the grower has; a failed batch stops the plan; an expired batch gives a warning to use it only on flowers, lawns or paths (`rules.expiredBatchStops`: false, Samuel's choice; set true to stop instead).

## Editing content
**With forms (recommended):** go to https://app.pagescms.org, sign in with GitHub, open this repository, pick a form, change values and Save. Pages CMS commits the change to GitHub, and Vercel republishes in under a minute.

**Without any tool:** open the JSON file on GitHub, click the pencil icon, edit, and commit. Keep the quotes, commas and brackets intact.

## Local preview and tests
```
python3 -m http.server 3000 -d public   # preview at http://localhost:3000
npm test   # or: node test/calc.test.js, node test/staff-upload.test.js, node test/learning.test.js
```

## Kits and the calculator
Each kit links to `calculator.html?kit=<short id>` (use that link in QR codes). The kit's `fields` choose, per input, a number box, a Low/Medium/High color band, or nothing. Bands use the cautious edge in `rules.kitBands`. Any band or unknown input labels the result "Same-day plan (provisional)". Unknown salts cut the rate (`unknownSaltsRateFactor`) and use the gentler dilution. If lead or arsenic is not confirmed by a lab (or the location questions are not all "no" for arsenic), food beds are restricted to flowers, paths or raised beds of clean soil.

## How the calculation works
Checks run in order; any stop gives advice instead of a rate.
1. Safety gates: soil lead/arsenic (WA Ecology levels), digestate metals (EPA 503 exceptional quality), fibre digestate.
2. Season gate: no liquid digestate October to February.
3. Salt gate: soil EC at or above the crop's FAO salt threshold.
4. N rate: crop PAN need (OSU EM 9235, new vs established bed) minus nitrate credit minus the lower of the respiration and organic-matter credits, divided by digestate PAN per liter (ammonium kept by application method + organic N released, OSU EM 8954). Capped by the yearly total-N limit.
5. Phosphorus cap when soil P is high or excessive; stop above 200 ppm.
6. Split into doses (max 0.15 lb PAN or 12 gal per 100 sq ft each, halved if microbial biomass is low), 21 days apart.
7. Dilution from digestate EC to 3 dS/m (2 for salt-sensitive crops), at least 1:2.
8. Food safety: timing and pre-harvest wait from the digestate's pathogen class and whether the edible part touches soil.

## Languages (English, Español, Tiếng Việt)
The buttons at the top right of every page switch language (remembered in the browser; `?lang=es` or `?lang=vi` in a link also works, e.g. for QR codes).
Translations live in `public/content/translations.json` (Pages CMS: "Translations"): one row per English phrase exactly as shown on the site, with `{#}` standing for any number. Text with no row simply stays in English, so a new sentence never breaks the page; add a row to translate it.
**The Spanish and Vietnamese text is a draft and needs review by native speakers** before it is relied on. To find every phrase on a page that could be translated, open it with `?i18n=collect` and run `I18n.collected()` in the browser console.

## Everyday units and contact line
Doses also show cups, gallon jugs or five-gallon buckets (to the nearest half). The footer line "Questions? Contact DVSA" is set in Pages CMS (Calculator page: contact text and link); until a link is added it says contact details are coming soon.
