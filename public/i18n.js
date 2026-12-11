/* Language switch (English, Español, Tiếng Việt).
 * Translations live in content/translations.json as a list of { en, es, vi } rows, editable in Pages CMS.
 * After a page draws, every piece of English text that has a row is swapped for the chosen language.
 * Numbers are matched as {#}, so "Apply {#} gal" covers every amount. Text with no row stays in English.
 * Translations are drafts and need review by native speakers (see README). */
window.I18n = (function () {
  const LANGS = { en: "English", es: "Español", vi: "Tiếng Việt" };
  const KEY = "siteLang";
  let lang = "en";
  try { lang = new URLSearchParams(location.search).get("lang") || localStorage.getItem(KEY) || "en"; } catch {}
  if (!LANGS[lang]) lang = "en";
  const collect = /[?&]i18n=collect/.test(location.search) ? new Set() : null;
  const NUM = /\d+(?:[.,]\d+)*/g;
  const norm = s => s.replace(/\s+/g, " ").trim();
  let dict = null;
  const SKIP = new Set(["SCRIPT", "STYLE", "CODE", "TEXTAREA", "NOSCRIPT"]);

  function tr(text) {
    const core = norm(text);
    if (!core || !/[A-Za-z]/.test(core)) return null;
    const key = core.replace(NUM, "{#}");
    if (collect) collect.add(key);
    const t = dict && dict.get(key);
    if (!t) return null;
    const nums = core.match(NUM) || [];
    let i = 0;
    const out = t.replace(/\{#\}/g, () => (nums[i++] ?? ""));
    const lead = /^\s/.test(text) ? " " : "", trail = /\s$/.test(text) ? " " : "";
    return lead + out + trail;
  }
  function walk(root) {
    if (!root || (root.nodeType === 1 && (SKIP.has(root.nodeName) || root.closest("[data-no-translate]")))) return;
    if (root.nodeType === 3) { const t = tr(root.nodeValue); if (t !== null && t !== root.nodeValue) root.nodeValue = t; return; }
    if (root.nodeType !== 1) return;
    for (const a of ["placeholder", "aria-label", "title", "alt"]) if (root.hasAttribute(a)) { const t = tr(root.getAttribute(a)); if (t !== null) root.setAttribute(a, t.trim()); }
    for (const c of [...root.childNodes]) walk(c);
  }

  async function start() {
    document.documentElement.lang = lang;
    if (lang === "en" && !collect) return;
    if (lang !== "en") {
      try {
        const rows = (await fetch("content/translations.json", { cache: "no-cache" }).then(r => r.json())).strings || [];
        dict = new Map(rows.filter(r => r.en && r[lang]).map(r => [norm(r.en).replace(NUM, "{#}"), norm(r[lang])]));
      } catch { dict = new Map(); }
    }
    walk(document.body);
    new MutationObserver(ms => { for (const m of ms) { if (m.type === "characterData") walk(m.target); else m.addedNodes.forEach(walk); } })
      .observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  function set(l) { try { localStorage.setItem(KEY, l); } catch {} const u = new URL(location.href); u.searchParams.delete("lang"); location.href = u.toString(); }
  function switcher() {
    return `<div class="lang" role="group" aria-label="Language" data-no-translate>${Object.entries(LANGS).map(([k, v]) =>
      `<button type="button" class="link" lang="${k}" data-lang="${k}"${k === lang ? ' aria-pressed="true"' : ' aria-pressed="false"'}>${v}</button>`).join("")}</div>`;
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-lang]"); if (b && b.dataset.lang !== lang) set(b.dataset.lang); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  return { lang, LANGS, switcher, collected: () => collect && [...collect] };
})();
