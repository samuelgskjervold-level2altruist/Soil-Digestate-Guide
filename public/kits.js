/* Kit options page: top / middle (side by side) / bottom */
(async function () {
  const { esc } = Site;
  const [H, P, K] = await Site.loadAll(["home.json", "page.json", "kits.json"]);
  Site.header("kits.html", H);
  Site.footer(P);
  document.getElementById("kits-heading").textContent = K.heading || "Choose your soil test kit";
  document.getElementById("kits-intro").textContent = K.intro || "";
  const list = (title, items) => items && items.length ? `<h4>${title}</h4><ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
  // Minimal line icons (inline SVG, inherits the text color). Same-day = a star.
  const ICON = {
    "same-day": '<path d="M12 3l2.8 5.9 6.2.7-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.2-.7z"/>',
    garden: '<rect x="3" y="14" width="18" height="6" rx="1"/><path d="M8 14v-4m0 0c0-2-2-3-3.5-3M8 10c0-2 2-3 3.5-3M16 14v-3m0 0c0-1.6-1.5-2.5-3-2.5M16 11c0-1.6 1.5-2.5 3-2.5"/>',
    lawn: '<path d="M3 20h18M6 20c0-4-1-7-3-9M9 20c0-5 1-8 3-11M14 20c0-4 1-6 3-8M18 20c0-3 1-5 3-6"/>',
    farm: '<circle cx="7" cy="16" r="4"/><circle cx="18" cy="17.5" r="2.5"/><path d="M4 12V6h6l2 6h6a2 2 0 0 1 2 2v2M10 6v6M11 16h4.5"/>',
  };
  const icon = slug => ICON[slug] ? `<svg class="kit-icon" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[slug]}</svg>` : "";
  const card = k => `
    <article class="kit card kit-${esc(k.slug)}">
      <h2>${icon(k.slug)}${esc(k.name)}</h2>
      <p class="tagline">${esc(k.tagline)}</p>
      <dl class="kit-facts">
        ${k.who ? `<dt>For</dt><dd>${esc(k.who)}</dd>` : ""}
        ${k.price ? `<dt>Cost</dt><dd>${esc(k.price)}</dd>` : ""}
        ${k.turnaround ? `<dt>Time</dt><dd>${esc(k.turnaround)}</dd>` : ""}
      </dl>
      <div class="kit-steps">${list("You test at home", k.home)}${list("Done with help at a community hub", k.hub)}${list("Sent to a lab", k.lab)}</div>
      ${k.note ? `<p class="kit-note">${esc(k.note)}</p>` : ""}
      <a class="button" href="calculator.html?kit=${encodeURIComponent(k.slug)}">${esc(k.buttonText || "Enter my results")}</a>
    </article>`;
  for (const pos of ["top", "middle", "bottom"])
    document.getElementById("kits-" + pos).innerHTML = (K.kits || []).filter(k => (k.position || "middle") === pos).map(card).join("");
})();
