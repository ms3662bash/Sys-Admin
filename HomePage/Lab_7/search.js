// ============================================================================
// SYSADMIN NOTES — API LOOKUP & SEARCH INTERFACE (search.js)
// Queries GET /api/notes/search with q and category query params, falls back to
// local card filtering if needed, and renders loading/empty/error states.
// ============================================================================
(function () {
  const cfg = typeof APP_CONFIG !== "undefined" ? APP_CONFIG : window.APP_CONFIG || {};
  const API_BASE = cfg.API_BASE_URL || cfg.apiBaseUrl || "";
  const TOKEN_KEY = cfg.TOKEN_KEY || cfg.tokenKey || "token";

  const searchInput = document.getElementById("searchInput");
  const categoryFilter = document.getElementById("categoryFilter");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const searchStatus = document.getElementById("searchStatus");
  const cardsGrid = document.querySelector(".cards-grid");

  if (!searchInput || !cardsGrid) return;

  const initialCards = Array.from(cardsGrid.querySelectorAll(".card")).map((card) => {
    const title = card.querySelector("h3")?.textContent.trim() || "";
    const description = card.querySelector("p")?.textContent.trim() || "";
    const tags = Array.from(card.querySelectorAll(".tag")).map((t) => t.textContent.trim());
    const imgSrc = card.querySelector("img")?.getAttribute("src") || "terminal.jpg";
    const imgAlt = card.querySelector("img")?.getAttribute("alt") || `${title} icon`;
    return { title, description, tags, imgSrc, imgAlt };
  });

  let debounceTimer = null;

  function setStatus(message, type = "info") {
    if (!searchStatus) return;
    searchStatus.textContent = message;
    searchStatus.className = `search-status status-${type}`;
  }

  function escapeHtml(value = "") {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderNotes(notes) {
    if (!Array.isArray(notes) || notes.length === 0) {
      cardsGrid.innerHTML = "";
      setStatus("No matching technical notes found.", "empty");
      return;
    }

    cardsGrid.innerHTML = notes
      .map((note) => {
        const title = escapeHtml(note.title || "Untitled Note");
        const description = escapeHtml(note.description || note.summary || note.content || "");
        const tags = Array.isArray(note.tags)
          ? note.tags
          : note.category
            ? [note.category]
            : [];
        const imgSrc = escapeHtml(note.imgSrc || note.image || "terminal.jpg");
        const imgAlt = escapeHtml(note.imgAlt || `${title} icon`);

        const tagHtml = tags
          .map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`)
          .join("");

        return `
          <div class="card">
            <div class="card-icon">
              <img src="${imgSrc}" alt="${imgAlt}" style="width: 48px; height: 48px;">
            </div>
            <h3>${title}</h3>
            <p>${description}</p>
            <div class="card-tags">${tagHtml}</div>
          </div>
        `;
      })
      .join("");
  }

  function filterLocalNotes(query, category) {
    const q = query.toLowerCase();
    return initialCards.filter((note) => {
      const matchesCategory =
        !category ||
        category === "all" ||
        note.tags.some((t) => t.toLowerCase() === category.toLowerCase());

      if (!matchesCategory) return false;
      if (!q) return true;

      return (
        note.title.toLowerCase().includes(q) ||
        note.description.toLowerCase().includes(q) ||
        note.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }

  async function runSearch() {
    const rawQuery = searchInput.value.trim();
    const selectedCategory = categoryFilter ? categoryFilter.value : "all";

    if (rawQuery.length > 100) {
      setStatus("Search query must be 100 characters or fewer.", "error");
      return;
    }

    setStatus("Searching notes...", "loading");

    if (!API_BASE) {
      const localMatches = filterLocalNotes(rawQuery, selectedCategory);
      renderNotes(localMatches);
      if (localMatches.length > 0) {
        setStatus(`Showing ${localMatches.length} note(s).`, "info");
      }
      return;
    }

    try {
      const params = new URLSearchParams();
      if (rawQuery) params.set("q", rawQuery);
      if (selectedCategory && selectedCategory !== "all") {
        params.set("category", selectedCategory);
      }

      const token = localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
      const headers = { "Content-Type": "application/json" };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const endpoint = `${API_BASE}/api/notes/search?${params.toString()}`;
      const response = await fetch(endpoint, { method: "GET", headers });

      if (!response.ok) {
        throw new Error(`Search request failed (${response.status})`);
      }

      const data = await response.json();
      const results = Array.isArray(data) ? data : data.results || data.notes || data.data || [];

      renderNotes(results);
      if (results.length > 0) {
        setStatus(`Found ${results.length} matching note(s).`, "success");
      }
    } catch (err) {
      const fallbackMatches = filterLocalNotes(rawQuery, selectedCategory);
      renderNotes(fallbackMatches);
      setStatus(
        fallbackMatches.length > 0
          ? `Showing ${fallbackMatches.length} local note(s) (API fallback).`
          : "Unable to reach search API and no local notes matched.",
        "error"
      );
    }
  }

  searchInput.addEventListener("input", () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runSearch, 250);
  });

  if (categoryFilter) {
    categoryFilter.addEventListener("change", runSearch);
  }

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      searchInput.value = "";
      if (categoryFilter) categoryFilter.value = "all";
      setStatus("", "info");
      renderNotes(initialCards);
    });
  }
})();
