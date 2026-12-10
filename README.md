# Soil Test to Digestate Guide (draft v0.2)

A website where community gardeners enter a bed's soil test results and get plain-language instructions for applying DVSA food-waste digestate. Content is edited through TinaCMS at `/admin`; the site is published by Vercel.

**Status: draft.** Rules come from the research doc "Digestate application rules, thresholds and formulas" and are tagged Sourced, Derived or Guess. The digestate values are placeholders (modelled on a typical UK food-waste digestate) until DVSA lab results arrive.

## Where things are
| What | File | Edit in TinaCMS as |
|---|---|---|
| Page title, intro, banner, footer | `public/content/page.json` | Page text |
| Digestate lab analysis | `public/content/digestate.json` | Digestate lab values |
| Every rate and threshold | `public/content/rules.json` | Application rules (advanced) |
| Calculation | `public/calc.js` | (code) |
| Page wiring | `public/index.html`, `public/app.js`, `public/style.css` | (code) |
| TinaCMS form definitions | `tina/config.ts` | (code) |

## Editing content
1. Go to `https://<your-site>/admin`, sign in with TinaCloud.
2. Pick a form, change values, Save. Tina commits the change to GitHub, and Vercel republishes in about a minute.

## One-time setup
1. **TinaCloud:** sign in at https://app.tina.io with GitHub, create a project from this repo, and add the site URL. Copy the Client ID and a read-only Token.
2. **Vercel:** import this repo. Vercel reads `vercel.json` (build `npm run build`, output `public`). Add `NEXT_PUBLIC_TINA_CLIENT_ID` and `TINA_TOKEN` under Settings > Environment Variables, then deploy.

## Local development
```
npm install
npm run dev        # site + local editor at http://localhost:3000, editor at /admin
npm test           # calculation tests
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
