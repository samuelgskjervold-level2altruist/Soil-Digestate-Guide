# Soil Test to Digestate Guide (draft v0.2)

A website where community gardeners enter a bed's soil test results and get plain-language instructions for applying DVSA food-waste digestate. Content lives in plain JSON files edited with Pages CMS (or GitHub's editor); the site is published by Vercel.

**Status: draft.** Rules come from the research doc "Digestate application rules, thresholds and formulas" and are tagged Sourced, Derived or Guess. The digestate values are placeholders (modelled on a typical UK food-waste digestate) until DVSA lab results arrive.

## Where things are
| What | File | Pages CMS form |
|---|---|---|
| PPF safety (tox screen) results | `public/content/toxscreens.json` | PPF safety test results |
| Digestate lab analysis | `public/content/digestate.json` | Digestate lab values |
| Page title, intro, banner, footer | `public/content/page.json` | Page text |
| Every rate and threshold | `public/content/rules.json` | Application rules (advanced) |
| Calculation | `public/calc.js` | (code) |
| Page wiring | `public/index.html`, `public/app.js`, `public/style.css` | (code) |
| Form definitions | `.pages.yml` | (config) |

There is no build step and no dependencies. Vercel serves the `public/` folder as-is.

## Editing content
**With forms (recommended):** go to https://app.pagescms.org, sign in with GitHub, open this repository, pick a form, change values and Save. Pages CMS commits the change to GitHub, and Vercel republishes in under a minute.

**Without any tool:** open the JSON file on GitHub, click the pencil icon, edit, and commit. Keep the quotes, commas and brackets intact.

## Local preview and tests
```
npx serve public     # preview at http://localhost:3000
node test/calc.test.js
```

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
