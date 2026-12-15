---
title: DataCivicLab
description: "Dati pubblici italiani, resi leggibili, verificabili e riutilizzabili. Progetto civico open source."
# Homepage nel layout del prototipo (U-03): niente sidebar, indice, pager.
sidebar: false
toc: false
---

<!-- Homepage (U-03). Struttura trasposta da src/pages/HomePage.tsx di
platform-prototype, riferimento vincolante. I blocchi dati sono montati da
src/import/home.js su dati reali; dove il producer manca, stato di attesa. -->

<div id="dcl-main-content" class="dcl-page dcl-home">
<section class="dcl-hero">
<div class="dcl-hero-motif" aria-hidden="true"><svg class="dcl-mark" width="210" height="210" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><rect x="2.5" y="4" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="9.5" y="4" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="2.5" y="11" width="5" height="10.5" rx="0.75" fill="currentColor"/><rect x="9.5" y="11" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="9.5" y="17.5" width="10.5" height="4" rx="0.75" fill="currentColor"/><rect x="16.5" y="11" width="3.5" height="5" rx="0.75" fill="currentColor"/><rect x="16.5" y="2" width="5.5" height="5.5" rx="1" fill="currentColor"/></svg></div>
<div class="dcl-container dcl-hero-inner">
<div class="dcl-hero-grid">
<div class="dcl-hero-main">
<div class="dcl-hero-text">
<div class="dcl-eyebrow"><span class="dcl-eyebrow-dot" aria-hidden="true"></span><span>Civic data intelligence · open source · Italia</span></div>
<h1 class="dcl-hero-title">Dati pubblici italiani, resi leggibili, verificabili e riutilizzabili.</h1>
<p class="dcl-hero-sub">Esploriamo fonti istituzionali frammentate, costruiamo dataset riproducibili e strumenti open source per ridurre ciò che non sappiamo sui problemi di interesse pubblico.</p>
<blockquote class="dcl-hero-quote">«Non lavoriamo per produrre più dati. Lavoriamo per ridurre ciò che non sappiamo sui problemi di interesse pubblico.»</blockquote>
</div>
<div class="dcl-hero-search"><div class="dcl-search is-compact" data-dcl-search><div class="dcl-search-box"><svg class="dcl-icon dcl-search-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg><input type="search" class="dcl-search-input" placeholder="Cerca progetti, dataset, pagine..." aria-label="Ricerca globale" autocomplete="off"><button type="button" class="dcl-search-clear" data-dcl-search-clear aria-label="Cancella la ricerca" hidden><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div><div class="dcl-search-results"></div><p class="dcl-sr-only" role="status" data-dcl-search-status></p></div></div>
<div class="dcl-hero-ctas">
<a class="dcl-btn dcl-btn-primary" href="/catalogo"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/></svg><span>Esplora il catalogo</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
<a class="dcl-btn dcl-btn-secondary" href="/contatti"><span>Proponi una domanda civica</span></a>
<span class="dcl-btn-link is-pending" title="Osservatorio fonti: I-17 (#7)"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/></svg><span>Osservatorio fonti<span class="dcl-pending-label"> · in arrivo</span></span></span>
</div>
</div>
<div class="dcl-hero-side">
<div class="dcl-map">
<div class="dcl-map-head"><span class="dcl-map-title">Perimetro geografico delle fonti pubbliche (20 regioni · GeoJSON)</span><span class="dcl-map-note">Nessun dato regionale stimato</span></div>
<div class="dcl-map-frame">
<div id="dcl-home-map" class="dcl-map-canvas"></div>
<div class="dcl-map-inspector" role="status" aria-live="polite"><span class="dcl-map-hint">Passa il cursore o usa Tab su una regione per codice ISTAT, NUTS2 e macro-area.</span></div>
<div class="dcl-map-protocols"><span class="dcl-map-protocols-label">Protocolli delle fonti:</span><span class="dcl-pending-text">in attesa dell'Osservatorio fonti (I-17)</span></div>
</div>
</div>
<div class="dcl-panel dcl-observatory">
<div class="dcl-obs-head"><span class="dcl-obs-title">Osservatorio fonti · probe</span><div class="dcl-obs-legend" aria-hidden="true"><span><svg width="9" height="9" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" class="dcl-dot-ok"/></svg>Verdi</span><span><svg width="9" height="9" viewBox="0 0 10 10"><polygon points="5,1 9,9 1,9" class="dcl-dot-warn"/></svg>Gialle</span><span><svg width="9" height="9" viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" class="dcl-dot-alert"/></svg>Rosse</span></div></div>
<div class="dcl-obs-pending" role="note"><strong>In attesa dello snapshot dell'Osservatorio.</strong> La matrice delle fonti monitorate (stato delle probe, allerte persistenti) si accende quando source-observatory pubblica il suo snapshot: I-17 (#7) su U-02 (#4).</div>
</div>
</div>
</div>
</div>
</section>
<section class="dcl-band" aria-label="Indicatori della piattaforma (popolazioni distinte)">
<div class="dcl-container dcl-band-inner">
<div class="dcl-band-head"><span class="dcl-band-title">Indicatori della piattaforma (popolazioni distinte)</span><span class="dcl-band-date">Riferimento al <span id="dcl-home-kpi-date"></span> · catalog.json, projects.json</span></div>
<div id="dcl-home-kpis" class="dcl-kpi-grid"></div>
<div class="dcl-band-foot"><span><strong>Contatori del sito pubblico:</strong> <span class="dcl-band-secondary">mai sommati agli indicatori sopra; arrivano con il producer KPI.</span></span><span class="dcl-band-mono">I-16 (#6)</span></div>
</div>
</section>
<section class="dcl-container dcl-section">
<div class="dcl-section-head is-narrow">
<h2 class="dcl-h2">Due modi chiari di lavorare con DataCivicLab</h2>
<p class="dcl-section-sub">La collaborazione professionale con enti e organizzazioni è nettamente separata dalla partecipazione libera e gratuita alla community open source.</p>
</div>
<div class="dcl-dual">
<div class="dcl-path dcl-path-collab">
<div class="dcl-path-body">
<div class="dcl-path-tag is-accent"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/></svg><span>Collaborazioni professionali</span></div>
<h3 class="dcl-path-title">Collaborare con enti, PA, fondazioni e organizzazioni</h3>
<p class="dcl-path-desc">Progetti condivisi di analisi dati pubblici, pipeline riproducibili, osservatori civici e supporto metodologico su qualità e standard aperti.</p>
<div class="dcl-path-notes"><span>Analisi dati pubblici</span><span aria-hidden="true">·</span><span>Pipeline &amp; cataloghi</span><span aria-hidden="true">·</span><span>Osservatori civici</span></div>
</div>
<div><a class="dcl-btn dcl-btn-primary is-sm" href="/collaborazioni"><span>Scopri come collaborare</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
</div>
<div class="dcl-path dcl-path-community">
<div class="dcl-path-body">
<div class="dcl-path-tag is-verified"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/></svg><span>Community open source · gratuita</span></div>
<h3 class="dcl-path-title">Contribuire liberamente a dati, codice e domande civiche</h3>
<p class="dcl-path-desc">Partecipazione aperta a cittadini, giornalisti, ricercatori e sviluppatori: apri una Discussion «Domanda», adotta una good first issue o segnala una fonte.</p>
<div class="dcl-path-notes is-muted"><span>Discussion → issue → PR</span><span aria-hidden="true">·</span><span>good first issue</span><span aria-hidden="true">·</span><span>core-team</span></div>
</div>
<div><a class="dcl-btn dcl-btn-secondary is-sm" href="/community"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg><span>Partecipa e contribuisci</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
</div>
</div>
</section>
<div class="dcl-container"><div class="dcl-divider" aria-hidden="true"><span class="dcl-divider-line"></span><span class="dcl-divider-mark"><span></span><span class="is-accent"></span><span></span></span><span class="dcl-divider-line"></span></div></div>
<section class="dcl-container dcl-section">
<div class="dcl-section-head is-split">
<div class="dcl-section-title">
<div class="dcl-eyebrow-text">Progetti e analisi · schede reali</div>
<h2 class="dcl-h2">Progetti e analisi</h2>
<p class="dcl-section-sub">Selezione dalle schede progetto pubbliche (src/data/projects.json). Gli indicatori sono quelli del catalogo progetti.</p>
</div>
<div class="dcl-section-links">
<a class="dcl-link" href="/progetti/"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/><path d="M8 10v4"/><path d="M12 10v2"/><path d="M16 10v6"/></svg><span>Tutto il catalogo (<span id="dcl-home-projects-count"></span>)</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
<span class="dcl-link is-pending" title="Visualizzazioni: I-13 (#16)"><span>Visualizzazioni<span class="dcl-pending-label"> · in arrivo</span></span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></span>
</div>
</div>
<div id="dcl-home-projects" class="dcl-card-grid"></div>
<div class="dcl-source-note">Fonte catalogo progetti: src/data/projects.json</div>
</section>
<section class="dcl-surface-band">
<div class="dcl-container dcl-section">
<div class="dcl-section-head is-split is-end">
<div class="dcl-section-title">
<div class="dcl-eyebrow-text">Dal catalogo Explorer · dataset pubblicati</div>
<h2 class="dcl-h2">Dataset recenti dal catalogo</h2>
</div>
<a class="dcl-link" href="/catalogo"><span>Tutti i dataset nel catalogo (<span id="dcl-home-datasets-count"></span>)</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
</div>
<div id="dcl-home-datasets" class="dcl-card-grid"></div>
</div>
</section>
<section class="dcl-container dcl-section">
<div class="dcl-section-head is-split is-end">
<div class="dcl-section-title is-narrow">
<div class="dcl-eyebrow-text">Standard operativo</div>
<h2 class="dcl-h2">Domanda, Scouting, Incubazione, Esplorazione</h2>
<p class="dcl-section-sub is-sm">Il flusso operativo orienta il lavoro ma non è una catena rigida: si può entrare da una fonte già nota, da un dataset in incubazione o da una domanda civica.</p>
</div>
<div class="dcl-section-links">
<a class="dcl-link" href="/metodo/"><span>Metodo</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
<a class="dcl-link" href="/chi-siamo"><span>Chi siamo e team</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
</div>
</div>
<div class="dcl-steps">
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">01</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Domanda</h3><p class="dcl-step-desc">Chiunque apre una Discussion di tipo «Domanda» per segnalare un problema di interesse pubblico che merita dati chiari e verificabili.</p><div class="dcl-step-detail">GitHub Discussions · categoria «Domanda»</div></div>
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">02</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Scouting</h3><p class="dcl-step-desc">Valutazione delle fonti istituzionali con source-observatory e source-check su copertura, formati, licenza e continuità.</p><div class="dcl-step-detail">Esiti: intake · watchlist · no-go</div></div>
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">03</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Incubazione</h3><p class="dcl-step-desc">Sviluppo in dataset-incubator con toolkit secondo il contratto tecnico (dataset.yml, sql/clean.sql, sql/mart.sql) nei livelli RAW → CLEAN → MART.</p><div class="dcl-step-detail">Stati: intake · incubating · ready-for-promotion · promoted</div></div>
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">04</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Esplorazione</h3><p class="dcl-step-desc">Pubblicazione nel Data Explorer (sito statico Observable Framework) con pagine /dataset/&lt;slug&gt; e /schede/&lt;slug&gt; (KPI, serie, mappa, classifiche).</p><div class="dcl-step-detail">Observable Framework · /dataset/&lt;slug&gt; · /schede/&lt;slug&gt;</div></div>
</div>
</section>
</div>

```js
import {mountHome} from "./import/home.js";
const catalog = await FileAttachment("data/catalog.json").json();
const projects = await FileAttachment("data/projects.json").json();
const geo = await FileAttachment("data/italy-regions.json").json();
mountHome({catalog, projects, geo});
```
