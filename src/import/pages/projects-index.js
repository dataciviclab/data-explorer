/**
 * projects-index.js — template dell'indice dei progetti (`/progetti/`, poi
 * `/en/projects/`).
 *
 * Struttura trasposta da ProjectsCatalogPage in src/pages/ProjectPages.tsx di
 * platform-prototype (U-03), riferimento vincolante. Schede, filtri e contatori
 * li monta `mountProjects` di `src/import/projects.js` con projects.json e
 * catalog.json. Un solo template per le due lingue (U-05 lotto 3).
 */

import { icon } from "../icons.js";
import { filePrefix, jsBlock, mountLocale, pageText, rootPrefix } from "./page-kit.js";

export const TEXT = {
  it: {
    title: "Progetti",
    description: "I progetti del DataCivicLab: repo, dataset e pagine pubbliche, generati dal catalogo.",
    eyebrow: (n) => `Progetti e analisi · ${n} schede reali`,
    badge: "Catalogo progetti",
    h1: "Catalogo progetti e analisi civiche",
    lead: (n) => `Tutte le ${n.total} schede progetto del DataCivicLab (${n.active} attive e ${n.reference} riferimento storico), generate dal catalogo: i numeri vengono dai registri dei progetti, non da un elenco compilato a mano. Ogni progetto parte da una domanda civica e produce dati aperti e riproducibili.`,
    searchPlaceholder: "Filtra per titolo, tema, slug, repo o dataset...",
    searchLabel: "Filtra le schede progetto",
    searchClear: "Cancella la ricerca",
    filters: "Filtri",
    reset: "Azzera filtri",
    status: "Stato scheda",
    topics: (n) => `Temi (${n})`,
    count: (n) => `${n.shown} di ${n.total} schede progetto visualizzate`,
    sortLabel: "Ordinamento:",
    sort: [
      ["default", "attive in evidenza, poi per identificativo"],
      ["datasets", "più dataset"],
      ["published", "più dataset pubblicati"],
      ["rows", "più righe di dati"],
      ["recent", "periodo più recente"],
    ],
    fallbackNote: "",
    // Commento HTML sulle rotte (non visibile); testo italiano invariato.
    routesComment: "Le pagine\nprogetto restano su /progetti/<slug>; le pagine dataset su /dataset/*.",
  },
  // Testi inglesi rivisti da Matteo (G3, 15/12/2026; U05_LOTTO3_TESTI_EN.md).
  en: {
    title: "Projects",
    description: "DataCivicLab projects: repositories, datasets and public pages, generated from the catalogue.",
    eyebrow: (n) => `Projects &amp; analyses · ${n} project sheets`,
    badge: "Project catalogue",
    h1: "Catalogue of civic projects and analyses",
    lead: (n) => `All ${n.total} DataCivicLab project sheets (${n.active} active and ${n.reference} historical reference), generated from the catalogue: the figures come from the project registries, not from a hand-written list. Every project starts from a civic question and produces open, reproducible data.`,
    searchPlaceholder: "Filter by title, theme, slug, repo or dataset...",
    searchLabel: "Filter project sheets",
    searchClear: "Clear search",
    filters: "Filters",
    reset: "Reset filters",
    status: "Project status",
    topics: (n) => `Themes (${n})`,
    count: (n) => `Showing ${n.shown} of ${n.total} project sheets`,
    sortLabel: "Sort:",
    sort: [
      ["default", "Active projects first, then by identifier"],
      ["datasets", "most datasets"],
      ["published", "most published datasets"],
      ["rows", "Most rows of data"],
      ["recent", "most recent period"],
    ],
    // Nota di sezione sopra la griglia, sotto il contatore (P4; G3 del 16/12/2026,
    // U05_LOTTO3_B3_TESTI_EN.md §1; posizione dall'OK grafico del 17/12).
    fallbackNote: "Project names and descriptions are shown in their original language unless an English translation is available.",
    routesComment: "Le pagine\nprogetto inglesi sono su /en/projects/<slug>; le pagine dataset restano su /dataset/* (italiane).",
  },
};

const PAGE = { it: { dir: "progetti" }, en: { dir: "en/projects" } };

/** Markdown dell'indice dei progetti nella lingua richiesta. */
export function renderProjectsIndexPage(locale = "it") {
  const T = pageText(TEXT, locale, "Progetti");
  const P = PAGE[locale] ?? PAGE.it;
  const root = rootPrefix(P.dir);
  const files = filePrefix(P.dir);
  const lead = T.lead({
    total: '<span id="dcl-proj-total-2"></span>',
    active: '<span id="dcl-proj-active"></span>',
    reference: '<span id="dcl-proj-reference"></span>',
  });
  const count = T.count({ shown: '<span id="dcl-proj-shown"></span>', total: '<span id="dcl-proj-total-3"></span>' });
  const options = T.sort.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
  const description = `<meta name="description" content="${T.description}">`;
  return `---
title: ${T.title}
head: '${description}'
---

<!-- Catalogo progetti (U-03). Struttura trasposta da ProjectsCatalogPage in
src/pages/ProjectPages.tsx di platform-prototype, riferimento vincolante.
Dati reali da projects.json e catalog.json (src/import/projects.js). ${T.routesComment} -->

<div id="dcl-main-content" class="dcl-page dcl-projects">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">${T.eyebrow('<span id="dcl-proj-total"></span>')}</div><span class="dcl-badge">${T.badge}</span></div>
<h1 class="dcl-h1">${T.h1}</h1>
<p class="dcl-lead">${lead}</p>
</div>
</section>
<section id="dcl-projects" class="dcl-container dcl-proj-section">
<div class="dcl-proj-panel">
<div class="dcl-proj-searchrow">
<div class="dcl-proj-search">${icon("search", "dcl-icon dcl-proj-search-icon")}<input id="dcl-proj-search" type="search" placeholder="${T.searchPlaceholder}" aria-label="${T.searchLabel}" autocomplete="off"><button type="button" id="dcl-proj-search-clear" aria-label="${T.searchClear}" hidden>${icon("x")}</button></div>
<div class="dcl-proj-mobilebar"><button type="button" id="dcl-proj-filter-toggle" class="dcl-filter-toggle is-center" aria-expanded="false" aria-controls="dcl-proj-filters">${icon("sliders-horizontal")}<span>${T.filters}<span data-dcl-active-count></span></span>${icon("chevron-down", "dcl-icon dcl-chevron")}</button><button type="button" class="dcl-btn-ghost is-neutral" data-dcl-reset hidden>${T.reset}</button></div>
<button type="button" class="dcl-proj-reset-desktop" data-dcl-reset hidden>${icon("x")}<span>${T.reset}<span data-dcl-active-count></span></span></button>
</div>
<div id="dcl-proj-filters" class="dcl-proj-filters">
<div class="dcl-filter-group"><div class="dcl-filter-label is-wide">${T.status}</div><div class="dcl-seg-row" id="dcl-proj-status"></div></div>
<div class="dcl-filter-group"><div class="dcl-filter-label is-wide">${T.topics('<span id="dcl-proj-topics-count"></span>')}</div><div class="dcl-seg-row is-tight" id="dcl-proj-topics"></div></div>
</div>
</div>
<div class="dcl-proj-count"><span class="dcl-tnum">${count}</span><label class="dcl-proj-sort"><span>${T.sortLabel}</span><select id="dcl-proj-sort" class="dcl-select is-inline">${options}</select></label></div>
${T.fallbackNote ? `<p class="dcl-source-note">${T.fallbackNote}</p>\n` : ""}<div id="dcl-proj-grid"></div>
</section>
</div>

${jsBlock([
  `import {mountProjects} from "${root}import/projects.js";`,
  `const projects = await FileAttachment("${files}data/projects.json").json();`,
  `const catalog = await FileAttachment("${files}data/catalog.json").json();`,
  `mountProjects({projects, catalog${mountLocale(locale)}});`,
])}
`;
}
