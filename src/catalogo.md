---
title: Catalogo dataset
description: "Catalogo dei dataset pubblici italiani del Data Explorer, con ricerca, filtri per tema e stato, vista griglia o lista."
---

<!-- Catalogo dataset (U-03). Struttura trasposta da CatalogPage in
src/pages/ExplorerHubPage.tsx di platform-prototype, riferimento vincolante.
Sostituisce "Tutti i dataset" della vecchia homepage con le stesse funzioni. -->

<div id="dcl-main-content" class="dcl-page dcl-catalog">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">Data Explorer · catalogo dataset</div><span class="dcl-badge">catalog.json · <span id="dcl-cat-date"></span></span></div>
<h1 class="dcl-h1">Catalogo dataset pubblici italiani</h1>
<p class="dcl-lead">Tutte le voci di catalog.json: <span id="dcl-cat-total"></span> dataset, di cui <span id="dcl-cat-published"></span> pubblicati con una pagina nell'Explorer. Ogni voce è generata dai metadati del catalogo.</p>
</div>
</section>
<div id="dcl-catalog" class="dcl-container dcl-cat-body">
<div class="dcl-cat-mobilebar">
<button type="button" id="dcl-cat-filter-toggle" class="dcl-filter-toggle" aria-expanded="false" aria-controls="dcl-cat-filters"><span class="dcl-filter-toggle-label"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/></svg><span>Filtri <span data-dcl-active-count></span></span></span><svg class="dcl-icon dcl-chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg></button>
<button type="button" class="dcl-btn-ghost" data-dcl-reset data-dcl-reset-mobile hidden>Azzera filtri</button>
</div>
<div class="dcl-cat-layout">
<aside id="dcl-cat-filters" class="dcl-filters" aria-label="Filtri catalogo">
<div class="dcl-filters-head"><span class="dcl-filters-title"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"/></svg>Filtri <span class="dcl-mono" data-dcl-active-count></span></span><button type="button" class="dcl-filters-reset" data-dcl-reset>Azzera filtri</button></div>
<div class="dcl-filter-group"><label for="dcl-cat-search" class="dcl-filter-label">Cerca nel catalogo</label><div class="dcl-filter-search"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg><input id="dcl-cat-search" type="search" placeholder="Nome, slug, fonte, tag..." autocomplete="off"><button type="button" id="dcl-cat-search-clear" aria-label="Cancella la ricerca" hidden><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div></div>
<div class="dcl-filter-group"><div class="dcl-filter-label">Tema</div><div class="dcl-filter-opts" id="dcl-cat-themes"></div></div>
<div class="dcl-filter-group"><div class="dcl-filter-label">Stato nel catalogo</div><div class="dcl-filter-opts" id="dcl-cat-states"></div></div>
</aside>
<div class="dcl-cat-results">
<div class="dcl-cat-toolbar">
<div class="dcl-cat-count"><strong id="dcl-cat-count"></strong> dataset nel catalogo<span id="dcl-cat-shown"></span></div>
<div class="dcl-cat-controls">
<label for="dcl-cat-sort" class="dcl-sr-only">Ordina per</label>
<select id="dcl-cat-sort" class="dcl-select"><option value="recent">Anno più recente</option><option value="name">Ordine alfabetico</option><option value="span">Serie storica più ampia</option></select>
<div class="dcl-viewtoggle"><button type="button" data-view="grid" aria-label="Vista griglia" aria-pressed="true"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/></svg></button><button type="button" data-view="list" aria-label="Vista lista" aria-pressed="false"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 5h.01"/><path d="M3 12h.01"/><path d="M3 19h.01"/><path d="M8 5h13"/><path d="M8 12h13"/><path d="M8 19h13"/></svg></button></div>
</div>
</div>
<div id="dcl-cat-results"></div>
<div class="dcl-cat-morebar"><button type="button" id="dcl-cat-more" class="dcl-btn-ghost" hidden>Mostra altri</button></div>
<p id="dcl-cat-status" class="dcl-sr-only" role="status"></p>
</div>
</div>
</div>
</div>

```js
import {mountCatalog} from "./import/explorer.js";
const catalog = await FileAttachment("data/catalog.json").json();
const themes = await FileAttachment("data/themes.json").json();
mountCatalog({catalog, themes});
```
