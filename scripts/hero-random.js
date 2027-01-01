(() => {
  const hero = document.querySelector(".hero");
  const heroCard = hero?.querySelector(".hero__card");
  if (!hero || !heroCard) return;

  const contentBox = heroCard.querySelector(":scope > div");
  const titleLink = hero.querySelector(".hero__title a");
  const descEl = hero.querySelector(".hero__desc");
  const metaEl = hero.querySelector(".meta");
  const mediaEl = hero.querySelector(".hero__media");
  const primaryTag = hero.querySelector(".tag");

  if (!contentBox || !titleLink || !descEl || !metaEl || !mediaEl || !primaryTag) return;

  // Collect all unique published articles from the rendered cards
  const cards = Array.from(document.querySelectorAll(".card[href]"));
  const articleMap = new Map();

  for (const card of cards) {
    const href = card.getAttribute("href");
    if (!href || articleMap.has(href)) continue;

    const cardTitle = card.querySelector(".card__title")?.textContent?.trim();
    if (!cardTitle) continue;

    const cardDesc = card.querySelector(".card__desc")?.textContent?.trim() || "";
    const cardMedia = card.querySelector(".card__media");
    const catTag = card.querySelector(".card__tags .tag:not(.tag--outline)");
    const stageTag = card.querySelector(".card__tags .tag--outline");
    const cardMeta = card.querySelector(".meta");

    const tint =
      cardMedia?.style.getPropertyValue("--tint")?.trim() ||
      catTag?.style.backgroundColor ||
      "#06b6d4";

    articleMap.set(href, {
      href,
      title: cardTitle,
      desc: cardDesc,
      tagText: catTag?.textContent?.trim() || "",
      tagBg: catTag?.style.backgroundColor || tint,
      stageText: stageTag?.textContent?.trim() || "",
      stageColor: stageTag?.style.getPropertyValue("--stage-color")?.trim() || "#10b981",
      metaHtml: cardMeta?.innerHTML || "",
      mediaBg: cardMedia?.style.backgroundImage || "",
      tint,
    });
  }

  const articles = Array.from(articleMap.values());
  if (articles.length === 0) return;

  const isEn = (document.documentElement.lang || "").toLowerCase().startsWith("en");
  const storageKey = `vitascope_last_hero_${isEn ? "en" : "ja"}`;

  // Upgrade tag area to hold category tag + clinical stage pill
  const tagsRow = document.createElement("div");
  tagsRow.className = "hero__tags";
  primaryTag.parentNode.insertBefore(tagsRow, primaryTag);
  tagsRow.appendChild(primaryTag);

  const stagePill = document.createElement("span");
  stagePill.className = "tag tag--outline hero__stage";
  stagePill.hidden = true;
  tagsRow.appendChild(stagePill);

  // Build hero footer with metadata + interactive shuffle button
  const footerRow = document.createElement("div");
  footerRow.className = "hero__footer";
  metaEl.parentNode.insertBefore(footerRow, metaEl);
  footerRow.appendChild(metaEl);

  const shuffleBtn = document.createElement("button");
  shuffleBtn.type = "button";
  shuffleBtn.className = "hero__shuffle";
  shuffleBtn.innerHTML =
    `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
    `<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>` +
    `<path d="M3 3v5h5"/>` +
    `<path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/>` +
    `<path d="M16 16h5v5"/>` +
    `</svg>` +
    `<span>${isEn ? "Random pick" : "別の記事をピックアップ"}</span>`;
  shuffleBtn.setAttribute(
    "aria-label",
    isEn ? "Pick another random featured article" : "別の注目記事をランダム表示"
  );
  footerRow.appendChild(shuffleBtn);

  const recentHrefs = [];
  let currentHref = null;

  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved) recentHrefs.push(saved);
  } catch {
    // Ignore storage access restrictions
  }

  function pickRandomArticle() {
    if (articles.length === 1) return articles[0];

    // Prefer articles not shown recently
    let pool = articles.filter((a) => !recentHrefs.includes(a.href) && a.href !== currentHref);
    if (pool.length === 0) {
      recentHrefs.length = 0;
      pool = articles.filter((a) => a.href !== currentHref);
    }

    const index = Math.floor(Math.random() * pool.length);
    return pool[index];
  }

  function renderArticle(article, animate = false) {
    const apply = () => {
      currentHref = article.href;
      recentHrefs.push(article.href);
      if (recentHrefs.length > Math.min(20, Math.floor(articles.length / 2))) {
        recentHrefs.shift();
      }

      try {
        sessionStorage.setItem(storageKey, article.href);
      } catch {
        // Ignore storage errors
      }

      hero.style.setProperty("--hero-accent", article.tint);

      primaryTag.textContent = article.tagText;
      primaryTag.style.background = article.tagBg;

      if (article.stageText) {
        stagePill.textContent = article.stageText;
        stagePill.style.setProperty("--stage-color", article.stageColor);
        stagePill.hidden = false;
      } else {
        stagePill.hidden = true;
      }

      titleLink.textContent = article.title;
      titleLink.setAttribute("href", article.href);

      descEl.textContent = article.desc;
      metaEl.innerHTML = article.metaHtml;

      mediaEl.setAttribute("href", article.href);
      mediaEl.setAttribute("aria-label", article.title);
      mediaEl.style.setProperty("--tint", article.tint);

      if (article.mediaBg && article.mediaBg !== "none") {
        mediaEl.style.backgroundImage = `linear-gradient(180deg, rgba(4, 11, 24, 0.14) 0%, rgba(4, 11, 24, 0.62) 100%), ${article.mediaBg}`;
      } else {
        mediaEl.style.backgroundImage = `radial-gradient(circle at 24% 24%, color-mix(in srgb, ${article.tint} 65%, transparent), transparent 62%), linear-gradient(135deg, color-mix(in srgb, ${article.tint} 36%, #071429) 0%, #040b18 100%)`;
      }
    };

    if (!animate) {
      apply();
      return;
    }

    heroCard.classList.add("is-swapping");
    shuffleBtn.classList.add("is-spinning");
    window.setTimeout(() => {
      apply();
      heroCard.classList.remove("is-swapping");
    }, 170);
    window.setTimeout(() => {
      shuffleBtn.classList.remove("is-spinning");
    }, 420);
  }

  // Pick a random featured article immediately on load
  renderArticle(pickRandomArticle(), false);

  shuffleBtn.addEventListener("click", () => {
    renderArticle(pickRandomArticle(), true);
  });
})();
