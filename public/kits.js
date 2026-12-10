/* Kit options page: top / middle (side by side) / bottom */
(async function () {
  const { esc } = Site;
  const [H, P, K] = await Site.loadAll(["home.json", "page.json", "kits.json"]);
  Site.header("kits.html", H);
  Site.footer(P);
  document.getElementById("kits-heading").textContent = K.heading || "Choose your soil test kit";
  document.getElementById("kits-intro").textContent = K.intro || "";
  const list = (title, items) => items && items.length ? `<h4>${title}</h4><ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>` : "";
  const card = k => `
    <article class="kit card kit-${esc(k.slug)}">
      <h2>${esc(k.name)}</h2>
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
