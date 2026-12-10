/* Landing page */
(async function () {
  const { esc } = Site;
  const [H, P, R, T] = await Site.loadAll(["home.json", "page.json", "rules.json", "toxscreens.json"]);
  Site.header("index.html", H);
  Site.footer(P);
  document.title = H.siteName || document.title;
  document.getElementById("hero-title").textContent = H.heroTitle || "";
  document.getElementById("hero-text").textContent = H.heroText || "";
  document.getElementById("kits-button").textContent = H.kitsButton || "Choose a soil test kit";
  document.getElementById("calc-button").textContent = H.calculatorButton || "Go to the calculator";
  document.getElementById("info-heading").textContent = H.infoHeading || "General information";
  document.getElementById("info-sections").innerHTML = (H.infoSections || []).map(s => `
    <div class="card">
      <h3>${esc(s.heading)}</h3>
      <ul class="links">${(s.links || []).map(l => `<li>${l.url
        ? `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.title)}</a>`
        : `<span class="soon">${esc(l.title)}</span>`}${l.description ? `<br><small>${esc(l.description)}</small>` : ""}</li>`).join("")}</ul>
    </div>`).join("");
  Site.renderSafety(document.getElementById("safety"), T, R);
  if (location.hash === "#safety") document.getElementById("safety").scrollIntoView();
})();
