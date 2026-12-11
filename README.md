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
| Shared soil data (from "I got good data!") | `public/data/soil-records.json` | (written by the site) |
| Shared soil data staff controls | `public/content/soil-data-settings.json` | Shared soil data (staff controls) |
| Form definitions | `.pages.yml` | (config) |

There is no build step and no dependencies. Vercel serves the `public/` folder as-is.

## Staff upload page (/staff.html)
A password-protected page where staff drop a lab report PDF, check the date, optionally type the numbers, and press Publish. The serverless function `api/staff-upload.js` (no packages) saves the PDF to `public/reports/` and adds an entry to `public/content/toxscreens.json` by committing to GitHub; Vercel then redeploys in 1 to 2 minutes.

It needs two Vercel environment variables (Project → Settings → Environment Variables), then a redeploy:
- `STAFF_PASSWORD`: the shared staff password.
- `GITHUB_TOKEN`: a GitHub fine-grained personal access token, **Expiration: No expiration**, Repository access: only this repository, Permissions: **Contents: Read and write**. Made by whoever owns the repository.

Optional: `GITHUB_REPO` (owner/name; otherwise Vercel's linked repo is used) and `GITHUB_BRANCH` (default main). Until both required values exist the page says it is not switched on. Pages CMS stays available as a backup editor.

## Shared soil data ("I got good data!")
After a calculation, anyone can tick **"I got good data! Use my soil results to improve digestate rates in my area"** and share that soil test. Results are saved to `public/data/soil-records.json` by `api/share-results.js`, which commits to GitHub with the same `GITHUB_TOKEN` as the staff page (no password, no new account). Shared results are public on the site; the form asks for no personal details and refuses street addresses, phone numbers and emails in site names.

- **Sites.** The first share creates a site (garden/farm/bed name + an area from `rules.learning.areas`) and returns a site code like `south-park-p-patch-bed-4-3f2a`. Later tests use that code. `data.html` lists every site; `data.html?site=<code>` shows its history; `calculator.html?site=<code>` is that site's own calculator.
- **Junk and spam protection.** Hidden robot-trap box; a signed ticket (form open 4 s to 12 h); at most 40 shares a day, 3 per site a day, 10 new sites a day; every number must be in a believable range (`public/learn.js`, `PLAUSIBLE`); one result per site per sample date; big jumps since the last test (pH > 1.5, P > 80 ppm, K > 300 ppm, OM > 4 %) are kept but flagged and not used.
- **Staff controls** (Pages CMS form "Shared soil data (staff controls)", file `public/content/soil-data-settings.json`): untick *Sharing is open* to pause new shares; add a result's id (shown on the site history page) to *Results left out* to drop it from tuning.
- **How the tuning works** (`public/learn.js`). Two tests in a row at one site, taken carefully at the same spots and depth 60 to 730 days apart, with the digestate applied in between recorded, give one measurement of how much soil P (and K) rose per lb of P₂O₅ (K₂O) per 100 sq ft. The calculator starts from international averages (`pResponse` 24.2, `kResponse` 54.4; derived from ~18 lb P₂O₅ and ~8 lb K₂O per acre per ppm). Nothing changes until `minPairsToStart` (5) measurements exist. Then it uses a cautious weighted average: `weight = n / (n + k)`, where `k` = `priorStrength` (10), raised when measurements disagree; the median is used and extreme values are clipped. Area and site levels refine it the same way once they have enough of their own.
- **What it changes.** It shows the expected P and K rise on every plan. When local tuning is on, it can only lower the dose, to keep a bed from crossing the "excessive" P line. It never loosens a safety limit (lead, arsenic, metals, bacteria, salts, season, yearly N cap). Turn it off with `rules.learning.enabled = false`.
- **Size.** Each result is about 0.5 KB, so 10,000 results is about 5 MB, well inside GitHub's limits. Each share triggers a Vercel redeploy (about 1 to 2 minutes before it shows).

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
