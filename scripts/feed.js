(() => {
  const latestGrid = document.getElementById("latest-grid");
  const searchInput = document.getElementById("article-search");
  const stageSelect = document.getElementById("status-filter");
  const noResultsMsg = document.getElementById("no-results-msg");
  const feedSection = latestGrid?.closest(".section");
  const controlsBar = feedSection?.querySelector(".controls");

  if (!latestGrid || !feedSection || !controlsBar) return;

  const isEn = (document.documentElement.lang || "").toLowerCase().startsWith("en");
  const PAGE_SIZE = 12;

  const CATEGORY_COLORS = {
    "ai-diagnostics": "#0ea5a3",
    "digital-health": "#2563eb",
    biotech: "#7c3aed",
    "medical-devices": "#d97706",
    regulatory: "#475569",
    funding: "#e11d48",
  };

  // 1. Collect category metadata and map every article href -> categoryId
  const categorySections = Array.from(document.querySelectorAll("[data-card-section]"));
  const categories = [];
  const hrefToCategory = new Map();
  const articleMap = new Map();

  for (const sec of categorySections) {
    const id = sec.id;
    const title = sec.querySelector(".section__title")?.textContent?.trim() || id;
    if (id) {
      categories.push({ id, title, color: CATEGORY_COLORS[id] || "#06b6d4", count: 0 });
    }
    const secCards = Array.from(sec.querySelectorAll(".card[href]"));
    for (const card of secCards) {
      const href = card.getAttribute("href");
      if (!href) continue;
      if (id && !hrefToCategory.has(href)) {
        hrefToCategory.set(href, id);
      }
      if (!articleMap.has(href)) {
        articleMap.set(href, card);
      }
    }
  }

  // Also include any cards from #latest-grid not already captured
  const latestCards = Array.from(latestGrid.querySelectorAll(".card[href]"));
  for (const card of latestCards) {
    const href = card.getAttribute("href");
    if (!href) continue;
    // Prefer latest-grid's node if duplicate so order stays canonical
    articleMap.set(href, card);
  }

  // Build deduplicated master list sorted newest-first
  const allItems = Array.from(articleMap.entries()).map(([href, card]) => {
    const categoryId = hrefToCategory.get(href) || "";
    const pubdate = Number(card.dataset.pubdate || "0");
    const stage = card.dataset.stage || "";
    const search = (card.dataset.search || card.textContent || "").toLowerCase();
    return { href, card, categoryId, pubdate, stage, search };
  });

  allItems.sort((a, b) => b.pubdate - a.pubdate);

  // Collapse verified coverage after filtering so every report stays searchable.
  function distinctTopics(items) {
    const seen = new Set();
    return items.filter(({card, href}) => {
      const key = card.dataset.event || href;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const coverage = new Map();
  for (const {card} of allItems) {
    const event = card.dataset.event;
    if (event) coverage.set(event, (coverage.get(event) || 0) + 1);
  }
  for (const {card} of allItems) {
    const count = coverage.get(card.dataset.event);
    if (count > 1) {
      const badge = document.createElement("span");
      badge.className = "tag tag--outline";
      badge.textContent = isEn ? count + " reports" : "同じ発表の記事 " + count + " 本";
      card.querySelector(".card__tags")?.appendChild(badge);
    }
  }
  for (const cat of categories) {
    cat.count = distinctTopics(allItems.filter(item => item.categoryId === cat.id)).length;
  }

  // Remove redundant category sections so the page is a clean single unified feed
  for (const sec of categorySections) {
    sec.remove();
  }

  // Give the feed section an anchor id for smooth scrolling
  feedSection.id = "feed";

  // Clarify stage dropdown's default option label ("すべてのステージ" / "All stages")
  if (stageSelect) {
    const allOpt = stageSelect.querySelector('option[value="all"]');
    if (allOpt) {
      allOpt.textContent = isEn ? "All stages" : "すべてのステージ";
    }
    stageSelect.setAttribute("aria-label", isEn ? "Filter by clinical stage" : "開発ステージで絞り込み");
  }

  // 2. Build Category Tab Bar
  const tabBar = document.createElement("div");
  tabBar.className = "feed-tabs";
  tabBar.setAttribute("role", "tablist");
  tabBar.setAttribute("aria-label", isEn ? "Article categories" : "記事カテゴリ");

  const tabEntries = [
    { id: "all", title: isEn ? "All" : "すべて", color: "#06b6d4", count: distinctTopics(allItems).length },
    ...categories,
  ];

  const tabButtons = new Map();
  for (const tab of tabEntries) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "feed-tab";
    btn.setAttribute("role", "tab");
    btn.dataset.category = tab.id;
    btn.style.setProperty("--tab-color", tab.color);
    btn.innerHTML =
      `<span class="feed-tab__dot" aria-hidden="true"></span>` +
      `<span class="feed-tab__label">${tab.title}</span>` +
      `<span class="feed-tab__count">${tab.count}</span>`;
    btn.addEventListener("click", () => {
      setCategory(tab.id, true);
    });
    tabBar.appendChild(btn);
    tabButtons.set(tab.id, btn);
  }

  controlsBar.parentNode.insertBefore(tabBar, controlsBar);

  // 3. Build Results Status / Reset Row
  const statusBar = document.createElement("div");
  statusBar.className = "feed-status";

  const statusText = document.createElement("span");
  statusText.className = "feed-status__text";

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "feed-status__reset";
  resetBtn.textContent = isEn ? "Reset filters" : "条件をリセット";
  resetBtn.hidden = true;
  resetBtn.addEventListener("click", () => {
    state.category = "all";
    state.query = "";
    state.stage = "all";
    state.page = 1;
    if (searchInput) searchInput.value = "";
    if (stageSelect) stageSelect.value = "all";
    syncHash("all");
    render(false);
  });

  statusBar.appendChild(statusText);
  statusBar.appendChild(resetBtn);
  controlsBar.insertAdjacentElement("afterend", statusBar);

  // 4. Build Pagination Bar
  const paginationNav = document.createElement("nav");
  paginationNav.className = "pagination";
  paginationNav.setAttribute("aria-label", isEn ? "Pagination" : "ページ送り");
  latestGrid.insertAdjacentElement("afterend", paginationNav);

  // 5. State & Hash Sync
  const validCategoryIds = new Set(tabEntries.map((t) => t.id));
  const navLinks = Array.from(document.querySelectorAll(".site-header__nav a"));

  function categoryFromHash() {
    const raw = (window.location.hash || "").replace(/^#/, "").trim();
    return validCategoryIds.has(raw) ? raw : "all";
  }

  function syncHash(catId) {
    const targetHash = catId === "all" ? "" : `#${catId}`;
    if (window.location.hash !== targetHash) {
      const cleanUrl = window.location.pathname + window.location.search + targetHash;
      history.replaceState(null, "", cleanUrl);
    }
  }

  const state = {
    category: categoryFromHash(),
    query: (searchInput?.value || "").trim().toLowerCase(),
    stage: stageSelect?.value || "all",
    page: 1,
  };

  function setCategory(catId, updateUrl = false, scrollToFeed = false) {
    const next = validCategoryIds.has(catId) ? catId : "all";
    state.category = next;
    state.page = 1;
    if (updateUrl) syncHash(next);
    render(false);
    if (scrollToFeed) scrollFeedIntoView();
  }

  function scrollFeedIntoView(instant = false) {
    const top = feedSection.getBoundingClientRect().top + window.scrollY - 76;
    window.scrollTo({ top: Math.max(0, top), behavior: instant ? "auto" : "smooth" });
  }

  // Wire header category nav links to switch tabs directly
  for (const link of navLinks) {
    const href = link.getAttribute("href") || "";
    const hashIdx = href.indexOf("#");
    if (hashIdx === -1) continue;
    const catId = href.slice(hashIdx + 1);
    if (!validCategoryIds.has(catId)) continue;

    link.dataset.category = catId;
    link.addEventListener("click", (ev) => {
      ev.preventDefault();
      setCategory(catId, true, true);
    });
  }

  window.addEventListener("hashchange", () => {
    const next = categoryFromHash();
    if (next !== state.category) {
      setCategory(next, false, true);
    }
  });

  // Wire search & stage filter
  searchInput?.addEventListener("input", () => {
    state.query = searchInput.value.trim().toLowerCase();
    state.page = 1;
    render(false);
  });

  stageSelect?.addEventListener("change", () => {
    state.stage = stageSelect.value || "all";
    state.page = 1;
    render(false);
  });

  // 6. Pagination number helper (1 ... 4 5 6 ... 17)
  function getPageNumbers(current, total) {
    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    const pages = [1];
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    if (start > 2) pages.push("...");
    for (let p = start; p <= end; p++) pages.push(p);
    if (end < total - 1) pages.push("...");
    pages.push(total);
    return pages;
  }

  // 7. Render
  function render(shouldScroll) {
    // Update active tab & header link states
    for (const [id, btn] of tabButtons.entries()) {
      const active = id === state.category;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    }
    for (const link of navLinks) {
      link.classList.toggle("is-active", link.dataset.category === state.category);
    }

    // Filter items
    const filtered = distinctTopics(allItems.filter((item) => {
      if (state.category !== "all" && item.categoryId !== state.category) return false;
      if (state.stage !== "all" && item.stage !== state.stage) return false;
      if (state.query && !item.search.includes(state.query)) return false;
      return true;
    }));

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    if (state.page > totalPages) state.page = totalPages;

    const startIdx = (state.page - 1) * PAGE_SIZE;
    const pageItems = filtered.slice(startIdx, startIdx + PAGE_SIZE);

    // Update grid DOM with only the current page's cards (fast & lightweight!)
    const frag = document.createDocumentFragment();
    for (const item of pageItems) {
      item.card.style.display = "";
      frag.appendChild(item.card);
    }
    latestGrid.replaceChildren(frag);

    // Update no-results & status bar
    const hasActiveFilters =
      state.category !== "all" || state.stage !== "all" || state.query !== "";
    resetBtn.hidden = !hasActiveFilters;

    if (noResultsMsg) {
      noResultsMsg.hidden = totalItems > 0;
    }

    if (totalItems === 0) {
      statusText.textContent = isEn ? "0 articles matched" : "該当する記事 0 件";
      paginationNav.hidden = true;
      paginationNav.replaceChildren();
    } else {
      const from = startIdx + 1;
      const to = startIdx + pageItems.length;
      statusText.textContent = isEn
        ? `Showing ${from}–${to} of ${totalItems} topics`
        : `全 ${totalItems} 件中 ${from}–${to} 件を表示`;

      if (totalPages <= 1) {
        paginationNav.hidden = true;
        paginationNav.replaceChildren();
      } else {
        paginationNav.hidden = false;
        renderPagination(state.page, totalPages, totalItems);
      }
    }

    if (shouldScroll) {
      scrollFeedIntoView();
    }
  }

  function renderPagination(current, total, totalItems) {
    paginationNav.replaceChildren();

    const controls = document.createElement("div");
    controls.className = "pagination__controls";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "pagination__btn pagination__btn--nav";
    prevBtn.disabled = current <= 1;
    prevBtn.textContent = isEn ? "← Prev" : "← 前へ";
    prevBtn.addEventListener("click", () => {
      if (state.page > 1) {
        state.page -= 1;
        render(true);
      }
    });
    controls.appendChild(prevBtn);

    const nums = getPageNumbers(current, total);
    for (const entry of nums) {
      if (entry === "...") {
        const dots = document.createElement("span");
        dots.className = "pagination__ellipsis";
        dots.textContent = "…";
        dots.setAttribute("aria-hidden", "true");
        controls.appendChild(dots);
      } else {
        const pageBtn = document.createElement("button");
        pageBtn.type = "button";
        pageBtn.className = "pagination__btn";
        pageBtn.textContent = String(entry);
        if (entry === current) {
          pageBtn.classList.add("is-active");
          pageBtn.setAttribute("aria-current", "page");
        }
        pageBtn.addEventListener("click", () => {
          if (state.page !== entry) {
            state.page = entry;
            render(true);
          }
        });
        controls.appendChild(pageBtn);
      }
    }

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "pagination__btn pagination__btn--nav";
    nextBtn.disabled = current >= total;
    nextBtn.textContent = isEn ? "Next →" : "次へ →";
    nextBtn.addEventListener("click", () => {
      if (state.page < total) {
        state.page += 1;
        render(true);
      }
    });
    controls.appendChild(nextBtn);

    const meta = document.createElement("p");
    meta.className = "pagination__meta";
    meta.textContent = isEn
      ? `Page ${current} of ${total} · ${totalItems} articles`
      : `${current} / ${total} ページ（全 ${totalItems} 件）`;

    paginationNav.appendChild(controls);
    paginationNav.appendChild(meta);
  }

  // Initial render
  render(false);
  if (state.category !== "all") {
    requestAnimationFrame(() => scrollFeedIntoView(true));
  }
})();
