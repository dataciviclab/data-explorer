/**
 * catalog.js — template della pagina Catalogo dataset (`/catalogo`, poi
 * `/en/catalog`).
 *
 * Struttura trasposta da CatalogPage in src/pages/ExplorerHubPage.tsx di
 * platform-prototype (U-03), riferimento vincolante. Filtri, risultati e
 * contatori li monta `mountCatalog` di `src/import/explorer.js`. Un solo
 * template per le due lingue (U-05 lotto 3).
 */

import { icon } from "../icons.js";
import { filePrefix, jsBlock, mountLocale, pageText, rootPrefix } from "./page-kit.js";

export const TEXT = {
  it: {
    title: "Catalogo dataset",
    description: "Tutti i dataset del catalogo DataCivicLab, compresi quelli pubblicati con una pagina nell'Explorer.",
    eyebrow: "Data Explorer · catalogo dataset",
    badge: "Catalogo",
    h1: "Catalogo dataset pubblici italiani",
    lead: (n) => `Tutte le voci del catalogo: ${n.total} dataset, di cui ${n.published} pubblicati con una pagina nell'Explorer. Ogni voce è generata dai metadati del catalogo.`,
    filters: "Filtri",
    reset: "Azzera filtri",
    filtersLabel: "Filtri catalogo",
    searchLabel: "Cerca nel catalogo",
    searchPlaceholder: "Nome, slug, fonte, tag...",
    searchClear: "Cancella la ricerca",
    theme: "Tema",
    state: "Stato nel catalogo",
    count: " dataset nel catalogo",
    sortLabel: "Ordina per",
    sort: [["recent", "Anno più recente"], ["name", "Ordine alfabetico"], ["span", "Serie storica più ampia"]],
    viewGrid: "Vista griglia",
    viewList: "Vista lista",
    more: "Mostra altri",
    sourceNote: "",
  },
  // Testi inglesi rivisti da Matteo (G3, 15/12/2026; U05_LOTTO3_TESTI_EN.md).
  en: {
    title: "Dataset catalogue",
    description: "All the datasets in the DataCivicLab catalogue, including those published with a page in Data Explorer.",
    eyebrow: "Data Explorer · dataset catalogue",
    badge: "Catalogue",
    h1: "Catalogue of Italian public datasets",
    lead: (n) => `Every entry in the catalogue: ${n.total} datasets, ${n.published} of which are published with a page or dataset sheet in Data Explorer. Each entry is generated from the catalogue metadata.`,
    filters: "Filters",
    reset: "Reset filters",
    filtersLabel: "Catalogue filters",
    searchLabel: "Search the catalogue",
    searchPlaceholder: "Name, slug, source, tag...",
    searchClear: "Clear search",
    theme: "Theme",
    state: "Catalogue status",
    count: " datasets in the catalogue",
    sortLabel: "Sort by",
    sort: [["recent", "Most recent year"], ["name", "Alphabetical order"], ["span", "Longest time series"]],
    viewGrid: "Grid view",
    viewList: "List view",
    more: "Show more",
    // Fallback dichiarato (D-G, scelta §8.3): i nomi dei dataset senza `*_en`
    // restano in italiano con `lang="it"`. Testo rivisto da Matteo (G3 blocco 1).
    sourceNote: "Dataset names, themes and descriptions are shown in their original Italian unless an English translation is available.",
  },
};

const PAGE = { it: { dir: "" }, en: { dir: "en" } };

/** Markdown della pagina Catalogo nella lingua richiesta. */
export function renderCatalogPage(locale = "it") {
  const T = pageText(TEXT, locale, "Catalogo");
  const P = PAGE[locale] ?? PAGE.it;
  const root = rootPrefix(P.dir);
  const files = filePrefix(P.dir);
  const lead = T.lead({ total: '<span id="dcl-cat-total"></span>', published: '<span id="dcl-cat-published"></span>' });
  const options = T.sort.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
  return `---
title: ${T.title}
head: ${JSON.stringify(`<meta name="description" content="${T.description}">`)}
---

<!-- Catalogo dataset (U-03). Struttura trasposta da CatalogPage in
src/pages/ExplorerHubPage.tsx di platform-prototype, riferimento vincolante.
Sostituisce "Tutti i dataset" della vecchia homepage con le stesse funzioni. -->

<div id="dcl-main-content" class="dcl-page dcl-catalog">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">${T.eyebrow}</div><span class="dcl-badge">${T.badge} · <span id="dcl-cat-date"></span></span></div>
<h1 class="dcl-h1">${T.h1}</h1>
<p class="dcl-lead">${lead}</p>
</div>
</section>
<div id="dcl-catalog" class="dcl-container dcl-cat-body">
<div class="dcl-cat-mobilebar">
<button type="button" id="dcl-cat-filter-toggle" class="dcl-filter-toggle" aria-expanded="false" aria-controls="dcl-cat-filters"><span class="dcl-filter-toggle-label">${icon("filter")}<span>${T.filters} <span data-dcl-active-count></span></span></span>${icon("chevron-down", "dcl-icon dcl-chevron")}</button>
<button type="button" class="dcl-btn-ghost" data-dcl-reset data-dcl-reset-mobile hidden>${T.reset}</button>
</div>
<div class="dcl-cat-layout">
<aside id="dcl-cat-filters" class="dcl-filters" aria-label="${T.filtersLabel}">
<div class="dcl-filters-head"><span class="dcl-filters-title">${icon("filter")}${T.filters} <span class="dcl-mono" data-dcl-active-count></span></span><button type="button" class="dcl-filters-reset" data-dcl-reset>${T.reset}</button></div>
<div class="dcl-filter-group"><label for="dcl-cat-search" class="dcl-filter-label">${T.searchLabel}</label><div class="dcl-filter-search">${icon("search")}<input id="dcl-cat-search" type="search" placeholder="${T.searchPlaceholder}" autocomplete="off"><button type="button" id="dcl-cat-search-clear" aria-label="${T.searchClear}" hidden>${icon("x")}</button></div></div>
<div class="dcl-filter-group"><div class="dcl-filter-label">${T.theme}</div><div class="dcl-filter-opts" id="dcl-cat-themes"></div></div>
<div class="dcl-filter-group"><div class="dcl-filter-label">${T.state}</div><div class="dcl-filter-opts" id="dcl-cat-states"></div></div>
</aside>
<div class="dcl-cat-results">
<div class="dcl-cat-toolbar">
<div class="dcl-cat-count"><strong id="dcl-cat-count"></strong>${T.count}<span id="dcl-cat-shown"></span></div>
<div class="dcl-cat-controls">
<label for="dcl-cat-sort" class="dcl-sr-only">${T.sortLabel}</label>
<select id="dcl-cat-sort" class="dcl-select">${options}</select>
<div class="dcl-viewtoggle"><button type="button" data-view="grid" aria-label="${T.viewGrid}" aria-pressed="true">${icon("layout-grid")}</button><button type="button" data-view="list" aria-label="${T.viewList}" aria-pressed="false">${icon("list")}</button></div>
</div>
</div>
${T.sourceNote ? `<p class="dcl-source-note">${T.sourceNote}</p>\n` : ""}<div id="dcl-cat-results"></div>
<div class="dcl-cat-morebar"><button type="button" id="dcl-cat-more" class="dcl-btn-ghost" hidden>${T.more}</button></div>
<p id="dcl-cat-status" class="dcl-sr-only" role="status"></p>
</div>
</div>
</div>
</div>

${jsBlock([
  `import {mountCatalog} from "${root}import/explorer.js";`,
  `const schede = FileAttachment("${files}data/cards.json").json();`,
  `const catalog = await FileAttachment("${files}data/catalog.json").json();`,
  `const themes = await FileAttachment("${files}data/themes.json").json();`,
  `mountCatalog({catalog, themes, cards: await schede${mountLocale(locale)}});`,
])}
`;
}
