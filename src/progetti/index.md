---
title: Progetti
head: '<meta name="description" content="I progetti del DataCivicLab: repo, dataset e pagine pubbliche, generati dal catalogo.">'
---

<!-- Catalogo progetti (U-03). Struttura trasposta da ProjectsCatalogPage in
src/pages/ProjectPages.tsx di platform-prototype, riferimento vincolante.
Dati reali da projects.json e catalog.json (src/import/projects.js). Le pagine
progetto restano su /progetti/<slug>; le pagine dataset su /dataset/*. -->

<div id="dcl-main-content" class="dcl-page dcl-projects">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">Progetti e analisi · <span id="dcl-proj-total"></span> schede reali</div><span class="dcl-badge">src/data/projects.json</span></div>
<h1 class="dcl-h1">Catalogo progetti e analisi civiche</h1>
<p class="dcl-lead">Tutte le <span id="dcl-proj-total-2"></span> schede progetto del DataCivicLab (<span id="dcl-proj-active"></span> attive e <span id="dcl-proj-reference"></span> riferimento storico), generate dal catalogo: i numeri vengono dai registry dei repo, non da un elenco scritto a mano. Ogni progetto parte da una domanda civica e produce dati aperti e riproducibili.</p>
</div>
</section>
<section id="dcl-projects" class="dcl-container dcl-proj-section">
<div class="dcl-proj-panel">
<div class="dcl-proj-searchrow">
<div class="dcl-proj-search"><svg class="dcl-icon dcl-proj-search-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg><input id="dcl-proj-search" type="search" placeholder="Filtra per titolo, tema, slug, repo o dataset..." aria-label="Filtra le schede progetto" autocomplete="off"><button type="button" id="dcl-proj-search-clear" aria-label="Cancella la ricerca" hidden><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>
<div class="dcl-proj-mobilebar"><button type="button" id="dcl-proj-filter-toggle" class="dcl-filter-toggle is-center" aria-expanded="false" aria-controls="dcl-proj-filters"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/></svg><span>Filtri<span data-dcl-active-count></span></span><svg class="dcl-icon dcl-chevron" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg></button><button type="button" class="dcl-btn-ghost is-neutral" data-dcl-reset hidden>Azzera filtri</button></div>
<button type="button" class="dcl-proj-reset-desktop" data-dcl-reset hidden><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg><span>Azzera filtri<span data-dcl-active-count></span></span></button>
</div>
<div id="dcl-proj-filters" class="dcl-proj-filters">
<div class="dcl-filter-group"><div class="dcl-filter-label is-wide">Stato scheda</div><div class="dcl-seg-row" id="dcl-proj-status"></div></div>
<div class="dcl-filter-group"><div class="dcl-filter-label is-wide">Temi (<span id="dcl-proj-topics-count"></span>)</div><div class="dcl-seg-row is-tight" id="dcl-proj-topics"></div></div>
</div>
</div>
<div class="dcl-proj-count"><span class="dcl-tnum"><span id="dcl-proj-shown"></span> di <span id="dcl-proj-total-3"></span> schede progetto visualizzate</span><label class="dcl-proj-sort"><span>Ordinamento:</span><select id="dcl-proj-sort" class="dcl-select is-inline"><option value="default">attive in evidenza → slug</option><option value="datasets">più dataset</option><option value="published">più dataset pubblicati</option><option value="rows">più righe clean</option><option value="recent">periodo più recente</option></select></label></div>
<div id="dcl-proj-grid"></div>
</section>
</div>

```js
import {mountProjects} from "../import/projects.js";
const projects = await FileAttachment("../data/projects.json").json();
const catalog = await FileAttachment("../data/catalog.json").json();
mountProjects({projects, catalog});
```
