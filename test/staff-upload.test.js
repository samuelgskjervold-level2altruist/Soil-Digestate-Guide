// Tests the staff upload function with a fake GitHub (nothing is sent anywhere).
const assert = require("assert");
const handler = require("../api/staff-upload.js");

function fakeGitHub({ failPdf, conflictOnce } = {}) {
  const store = { "public/content/toxscreens.json": { sha: "s1", text: JSON.stringify({ heading: "H", screens: [] }) } };
  let conflicts = conflictOnce ? 1 : 0;
  const calls = [];
  global.fetch = async (url, opts) => {
    const path = decodeURIComponent(url.split("/contents/")[1].split("?")[0]);
    calls.push([opts.method, path]);
    const body = opts.body ? JSON.parse(opts.body) : null;
    const reply = (status, data) => ({ status, json: async () => data });
    if (opts.method === "GET") return store[path] ? reply(200, { sha: store[path].sha, content: Buffer.from(store[path].text).toString("base64") }) : reply(404, {});
    if (path.endsWith(".pdf")) { if (failPdf) return reply(failPdf, {}); store[path] = { sha: "p", text: "pdf" }; return reply(201, {}); }
    if (conflicts) { conflicts--; store[path].sha = "s2"; return reply(409, {}); }
    if (body.sha !== store[path].sha) return reply(409, {});
    store[path] = { sha: "s" + Math.random(), text: Buffer.from(body.content, "base64").toString() };
    return reply(200, {});
  };
  return { store, calls };
}
function call(method, body) {
  return new Promise(resolve => {
    const res = { code: 0, status(c) { this.code = c; return this; }, json(o) { resolve({ code: this.code, body: o }); } };
    handler({ method, body }, res);
  });
}
const pdf = Buffer.from("%PDF-1.4\n" + "x".repeat(200)).toString("base64");
const good = { password: "garden", sampleDate: "2027-03-01", batchName: "Batch 7", lab: "Lab", ecoli: "<10", salmonella: "absent", metals: { Pb: "5", As: "" }, notes: "ok", pdfBase64: pdf };

(async () => {
  delete process.env.STAFF_PASSWORD; delete process.env.GITHUB_TOKEN;
  let r = await call("GET"); assert.strictEqual(r.body.ready, false);
  r = await call("POST", good); assert.strictEqual(r.code, 503);

  process.env.STAFF_PASSWORD = "garden"; process.env.GITHUB_TOKEN = "t"; process.env.GITHUB_REPO = "o/r";
  r = await call("GET"); assert.strictEqual(r.body.ready, true);
  r = await call("POST", { action: "check", password: "wrong" }); assert.strictEqual(r.code, 401);
  r = await call("POST", { action: "check", password: " garden " }); assert.strictEqual(r.body.ok, true);
  r = await call("POST", { ...good, pdfBase64: Buffer.from("hello world".repeat(20)).toString("base64") }); assert.strictEqual(r.code, 400); assert.match(r.body.message, /not a PDF/);
  r = await call("POST", { ...good, metals: { Pb: "abc" } }); assert.strictEqual(r.code, 400);
  r = await call("POST", { ...good, sampleDate: "" }); assert.strictEqual(r.code, 400);

  let gh = fakeGitHub({ conflictOnce: true });
  r = await call("POST", good);
  assert.strictEqual(r.body.ok, true, JSON.stringify(r.body));
  const doc = JSON.parse(gh.store["public/content/toxscreens.json"].text);
  assert.strictEqual(doc.screens.length, 1); assert.strictEqual(doc.heading, "H");
  const e = doc.screens[0];
  assert.strictEqual(e.ecoli_CFUperG, 10); assert.deepStrictEqual(e.metals_mgPerKgDM, { Pb: 5 });
  assert.match(e.reportUrl, /^\/reports\/2027-03-01-batch-7-[0-9a-f]{6}\.pdf$/);
  assert.ok(gh.store["public" + e.reportUrl]);

  gh = fakeGitHub({ failPdf: 401 });
  r = await call("POST", good); assert.strictEqual(r.code, 502); assert.match(r.body.message, /GITHUB_TOKEN/);
  assert.strictEqual(JSON.parse(gh.store["public/content/toxscreens.json"].text).screens.length, 0);

  // A posted PDF with no numbers is shown as "report posted" by the calculator's evaluator as untested
  const calc = require("../public/calc.js");
  const R = require("../public/content/rules.json");
  assert.strictEqual(calc.evaluateScreen({ sampleDate: "2027-03-01", salmonella: "notTested", metals_mgPerKgDM: {} }, R).overall, "untested");
  console.log("Staff upload tests passed");
})().catch(err => { console.error(err); process.exit(1); });
