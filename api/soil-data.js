// Public CSV of all shared soil results, for Google Sheets (=IMPORTDATA) or any spreadsheet.
// Same content as the "Download all shared data (CSV)" button: public site names and soil data only.
// Served at /data/soil-data.csv (see vercel.json). Reads the site's own published JSON files.
const Learn = require("../public/learn.js");

module.exports = async function handler(req, res) {
  try {
    const base = `https://${req.headers["x-forwarded-host"] || req.headers.host}/`;
    const getJSON = async u => { try { const r = await fetch(base + u); return r.ok ? await r.json() : null; } catch { return null; } };
    const [data, settings] = await Promise.all([Learn.loadData(getJSON, "data/"), getJSON("content/soil-data-settings.json")]);
    const csv = Learn.toCSV(Learn.applySettings(data, settings || {}));
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="shared-soil-data.csv"');
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(200).send(csv);
  } catch (err) {
    console.error(err);
    res.status(500).send("Could not build the CSV right now.\n");
  }
};
