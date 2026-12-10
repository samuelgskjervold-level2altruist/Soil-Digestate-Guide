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
| Form definitions | `.pages.yml` | (config) |

There is no build step and no dependencies. Vercel serves the `public/` folder as-is.

## Staff upload page (/staff.html)
A password-protected page where staff drop a lab report PDF, check the date, optionally type the numbers, and press Publish. The serverless function `api/staff-upload.js` (no packages) saves the PDF to `public/reports/` and adds an entry to `public/content/toxscreens.json` by committing to GitHub; Vercel then redeploys in 1 to 2 minutes.

It needs two Vercel environment variables (Project → Settings → Environment Variables), then a redeploy:
- `STAFF_PASSWORD`: the shared staff password.
- `GITHUB_TOKEN`: a GitHub fine-grained personal access token, **Expiration: No expiration**, Repository access: only this repository, Permissions: **Contents: Read and write**. Made by whoever owns the repository.

Optional: `GITHUB_REPO` (owner/name; otherwise Vercel's linked repo is used) and `GITHUB_BRANCH` (default main). Until both required values exist the page says it is not switched on. Pages CMS stays available as a backup editor.

## Editing content
**With forms (recommended):** go to https://app.pagescms.org, sign in with GitHub, open this repository, pick a form, change values and Save. Pages CMS commits the change to GitHub, and Vercel republishes in under a minute.

**Without any tool:** open the JSON file on GitHub, click the pencil icon, edit, and commit. Keep the quotes, commas and brackets intact.

## Local preview and tests
```
python3 -m http.server 3000 -d public   # preview at http://localhost:3000
node test/calc.test.js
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
