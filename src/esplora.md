---
title: Esplora
description: "Hub di esplorazione del Data Explorer: catalogo dei dataset, temi, visualizzazioni e osservatorio delle fonti."
---

<!-- Esplora (U-03). Struttura trasposta da ExplorerHubPage in
src/pages/ExplorerHubPage.tsx di platform-prototype, riferimento vincolante.
Dati reali da catalog.json e themes.json (src/import/explorer.js). -->

<div id="dcl-main-content" class="dcl-page dcl-hub">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">Data Explorer · hub di esplorazione</div><span class="dcl-badge">catalog.json · <span id="dcl-hub-date"></span></span></div>
<h1 class="dcl-h1">Esplora dataset pubblici, visualizzazioni e interrogazioni</h1>
<p class="dcl-lead">Il Data Explorer è un sito statico Observable Framework con pagine /dataset/&lt;slug&gt; e /schede/&lt;slug&gt; (KPI, serie, mappe, classifiche). Qui esplori il catalogo reale: <span id="dcl-hub-total"></span> dataset censiti, <span id="dcl-hub-published"></span> pubblicati con una pagina, divisi per tema.</p>
</div>
</section>
<div class="dcl-container dcl-hub-body">
<section class="dcl-entry-grid">
<div class="dcl-entry">
<div class="dcl-entry-body"><div class="dcl-entry-top"><svg class="dcl-icon dcl-entry-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/></svg><span class="dcl-entry-kpi" id="dcl-hub-catalog-kpi"></span></div><h2 class="dcl-entry-title">Catalogo dataset</h2><p class="dcl-entry-desc">Filtra per tema, stato nel catalogo e periodo storico; vista griglia o lista.</p></div>
<a class="dcl-link" href="/catalogo"><span>Apri catalogo con filtri</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
</div>
<div class="dcl-entry">
<div class="dcl-entry-body"><div class="dcl-entry-top"><svg class="dcl-icon dcl-entry-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg><span class="dcl-entry-kpi">GeoJSON · CVD-safe</span></div><h2 class="dcl-entry-title">Visualizzazioni e mappe</h2><p class="dcl-entry-desc">Grafici, mappa regionale italiana GeoJSON, alternativa testuale e tabella equivalente.</p></div>
<span class="dcl-link is-pending" aria-disabled="true" title="In arrivo — Visualizzazioni: I-13 (#16)"><span>In arrivo con I-13</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></span>
</div>
<div class="dcl-entry">
<div class="dcl-entry-body"><div class="dcl-entry-top"><svg class="dcl-icon dcl-entry-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/></svg><span class="dcl-entry-kpi">—</span></div><h2 class="dcl-entry-title">Osservatorio fonti</h2><p class="dcl-entry-desc">Stato operativo delle fonti monitorate e protocolli reali, quando source-observatory pubblica il suo snapshot.</p></div>
<span class="dcl-link is-pending" aria-disabled="true" title="In arrivo — Osservatorio fonti: I-17 (#7)"><span>In arrivo con I-17</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></span>
</div>
</section>
<section class="dcl-hub-section">
<div class="dcl-hub-section-head"><h2 class="dcl-h3">Temi coperti dal catalogo</h2><span class="dcl-mono-muted" id="dcl-hub-themes-count"></span></div>
<div id="dcl-hub-themes" class="dcl-topic-grid"></div>
</section>
<section class="dcl-hub-section">
<div class="dcl-hub-section-head"><h2 class="dcl-h3">Query SQL in sola lettura</h2><span class="dcl-link is-pending" aria-disabled="true" title="In arrivo — Lab Ops: I-20 (#19)"><span class="dcl-mono">Lab Ops SQL</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></span></div>
<div class="dcl-obs-pending dcl-sql-pending" role="note"><strong>In attesa della decisione sulla Query SQL.</strong> L'interrogazione in sola lettura dei dataset arriva quando la postura di sicurezza è definita: I-19 (#18), con Lab Ops I-20 (#19).</div>
</section>
</div>
</div>

```js
import {mountHub} from "./import/explorer.js";
const catalog = await FileAttachment("data/catalog.json").json();
const themes = await FileAttachment("data/themes.json").json();
mountHub({catalog, themes});
```
