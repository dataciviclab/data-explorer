/**
 * explore.js — template della pagina Esplora (`/esplora`, poi `/en/explore`).
 *
 * Struttura trasposta da ExplorerHubPage in src/pages/ExplorerHubPage.tsx di
 * platform-prototype (U-03), riferimento vincolante. Il corpo dinamico (date,
 * totali, temi) lo monta `mountHub` di `src/import/explorer.js` con i dati reali
 * di catalog.json e themes.json. Un solo template per le due lingue (U-05 lotto
 * 3): cambiano solo i testi, non la struttura.
 */

import { icon } from "../icons.js";
import { filePrefix, jsBlock, mountLocale, pageText, rootPrefix, routeLink } from "./page-kit.js";

export const TEXT = {
  it: {
    title: "Esplora",
    description: "Hub di esplorazione del Data Explorer: catalogo dei dataset, temi, visualizzazioni e osservatorio delle fonti.",
    eyebrow: "Data Explorer · hub di esplorazione",
    h1: "Esplora dataset pubblici, visualizzazioni e interrogazioni",
    lead: (n) => `Il Data Explorer è un sito statico Observable Framework con pagine /dataset/&lt;slug&gt; e /schede/&lt;slug&gt; (KPI, serie, mappe, classifiche). Qui esplori il catalogo reale: ${n.total} dataset censiti, ${n.published} pubblicati con una pagina, divisi per tema.`,
    catalogTitle: "Catalogo dataset",
    catalogDesc: "Filtra per tema, stato nel catalogo e periodo storico; vista griglia o lista.",
    catalogLink: "Apri catalogo con filtri",
    vizTitle: "Visualizzazioni e mappe",
    vizDesc: "Grafici, mappa regionale italiana GeoJSON, alternativa testuale e tabella equivalente.",
    vizPending: "In arrivo con I-13",
    vizPendingTitle: "Visualizzazioni: I-13 (#16)",
    obsTitle: "Osservatorio fonti",
    obsDesc: "Stato operativo delle fonti monitorate e protocolli reali, quando source-observatory pubblica il suo snapshot.",
    obsPending: "In arrivo con I-17",
    obsPendingTitle: "Osservatorio fonti: I-17 (#7)",
    themesTitle: "Temi coperti dal catalogo",
    sqlTitle: "Query SQL in sola lettura",
    sqlPendingTitle: "Lab Ops: I-20 (#19)",
    sqlPendingLabel: " · in arrivo",
    sqlNoteStrong: "In attesa della decisione sulla Query SQL.",
    sqlNote: " L'interrogazione in sola lettura dei dataset arriva quando la postura di sicurezza è definita: I-19 (#18), con Lab Ops I-20 (#19).",
  },
  // Testi inglesi rivisti da Matteo (G3, 15/12/2026; U05_LOTTO3_TESTI_EN.md).
  en: {
    title: "Explore",
    description: "Explore Data Explorer's dataset catalogue, themes, visualisations and source observatory.",
    eyebrow: "Data Explorer · exploration hub",
    h1: "Explore public datasets, visualisations and queries",
    lead: (n) => `Data Explorer is a static Observable Framework site with /dataset/&lt;slug&gt; and /schede/&lt;slug&gt; pages (KPIs, series, maps, rankings). Here you can explore the catalogue: ${n.total} catalogued datasets, ${n.published} published with a page or dataset sheet, grouped by theme.`,
    catalogTitle: "Dataset catalogue",
    catalogDesc: "Filter by theme, catalogue status and time period; grid or list view.",
    catalogLink: "Browse the catalogue",
    vizTitle: "Visualisations & maps",
    vizDesc: "Charts, a GeoJSON map of Italian regions, text alternatives and equivalent tables.",
    vizPending: "Coming soon (I-13)",
    vizPendingTitle: "Visualisations: I-13 (#16)",
    obsTitle: "Source observatory",
    obsDesc: "Operational status of monitored data sources and their protocols, once source-observatory publishes its snapshot.",
    obsPending: "Coming soon (I-17)",
    obsPendingTitle: "Source observatory: I-17 (#7)",
    themesTitle: "Themes covered by the catalogue",
    sqlTitle: "Read-only SQL queries",
    sqlPendingTitle: "Lab Ops: I-20 (#19)",
    sqlPendingLabel: " · coming soon",
    sqlNoteStrong: "SQL query access pending approval.",
    sqlNote: " Read-only access to datasets will become available once the security requirements have been defined: I-19 (#18), with Lab Ops I-20 (#19).",
  },
};

/** Cartella della pagina per lingua (`src/esplora.md.js`, poi `src/en/explore.md.js`). */
const PAGE = { it: { dir: "" }, en: { dir: "en" } };

/** Markdown della pagina Esplora nella lingua richiesta. */
export function renderExplorePage(locale = "it") {
  const T = pageText(TEXT, locale, "Esplora");
  const P = PAGE[locale] ?? PAGE.it;
  const root = rootPrefix(P.dir);
  const files = filePrefix(P.dir);
  const arrow = icon("arrow-right");
  const catalog = routeLink("catalog", locale);
  const lead = T.lead({ total: '<span id="dcl-hub-total"></span>', published: '<span id="dcl-hub-published"></span>' });
  return `---
title: ${T.title}
description: "${T.description}"
---

<!-- Esplora (U-03). Struttura trasposta da ExplorerHubPage in
src/pages/ExplorerHubPage.tsx di platform-prototype, riferimento vincolante.
Dati reali da catalog.json e themes.json (src/import/explorer.js). -->

<div id="dcl-main-content" class="dcl-page dcl-hub">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">${T.eyebrow}</div><span class="dcl-badge">catalog.json · <span id="dcl-hub-date"></span></span></div>
<h1 class="dcl-h1">${T.h1}</h1>
<p class="dcl-lead">${lead}</p>
</div>
</section>
<div class="dcl-container dcl-hub-body">
<section class="dcl-entry-grid">
<div class="dcl-entry">
<div class="dcl-entry-body"><div class="dcl-entry-top">${icon("database", "dcl-icon dcl-entry-icon")}<span class="dcl-entry-kpi" id="dcl-hub-catalog-kpi"></span></div><h2 class="dcl-entry-title">${T.catalogTitle}</h2><p class="dcl-entry-desc">${T.catalogDesc}</p></div>
<a class="dcl-link" ${catalog.attrs}><span>${T.catalogLink}${catalog.marker}</span>${arrow}</a>
</div>
<div class="dcl-entry">
<div class="dcl-entry-body"><div class="dcl-entry-top">${icon("chart-column", "dcl-icon dcl-entry-icon")}<span class="dcl-entry-kpi">GeoJSON · CVD-safe</span></div><h2 class="dcl-entry-title">${T.vizTitle}</h2><p class="dcl-entry-desc">${T.vizDesc}</p></div>
<span class="dcl-link is-pending" title="${T.vizPendingTitle}"><span>${T.vizPending}</span>${arrow}</span>
</div>
<div class="dcl-entry">
<div class="dcl-entry-body"><div class="dcl-entry-top">${icon("radio", "dcl-icon dcl-entry-icon")}<span class="dcl-entry-kpi">—</span></div><h2 class="dcl-entry-title">${T.obsTitle}</h2><p class="dcl-entry-desc">${T.obsDesc}</p></div>
<span class="dcl-link is-pending" title="${T.obsPendingTitle}"><span>${T.obsPending}</span>${arrow}</span>
</div>
</section>
<section class="dcl-hub-section">
<div class="dcl-hub-section-head"><h2 class="dcl-h3">${T.themesTitle}</h2><span class="dcl-mono-muted" id="dcl-hub-themes-count"></span></div>
<div id="dcl-hub-themes" class="dcl-topic-grid"></div>
</section>
<section class="dcl-hub-section">
<div class="dcl-hub-section-head"><h2 class="dcl-h3">${T.sqlTitle}</h2><span class="dcl-link is-pending" title="${T.sqlPendingTitle}"><span><span class="dcl-mono">Lab Ops SQL</span><span class="dcl-pending-label">${T.sqlPendingLabel}</span></span>${arrow}</span></div>
<div class="dcl-obs-pending dcl-sql-pending" role="note"><strong>${T.sqlNoteStrong}</strong>${T.sqlNote}</div>
</section>
</div>
</div>

${jsBlock([
  `import {mountHub} from "${root}import/explorer.js";`,
  `const catalog = await FileAttachment("${files}data/catalog.json").json();`,
  `const themes = await FileAttachment("${files}data/themes.json").json();`,
  `mountHub({catalog, themes${mountLocale(locale)}});`,
])}
`;
}
