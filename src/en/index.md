---
title: DataCivicLab
description: "Italian public data made readable, verifiable, and reusable. An open source civic project."
# Homepage inglese (U-05, D-G): stessa struttura e stessi blocchi dati della homepage italiana.
sidebar: false
toc: false
---

<!-- Homepage inglese (U-05, D-G). Stessa struttura di src/index.md, testi
inglesi da src/i18n/en.json e src/pages/HomePage.tsx di platform-prototype.
Le pagine non ancora tradotte sono collegate in italiano (hreflang="it");
nomi e descrizioni di progetti e dataset usano la traduzione inglese quando
esiste, altrimenti restano in italiano (lang="it"), come dichiarato nelle
note delle sezioni (DE#382). -->

<div id="dcl-main-content" class="dcl-page dcl-home">
<section class="dcl-hero">
<div class="dcl-hero-motif" aria-hidden="true"><svg class="dcl-mark" width="210" height="210" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><rect x="2.5" y="4" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="9.5" y="4" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="2.5" y="11" width="5" height="10.5" rx="0.75" fill="currentColor"/><rect x="9.5" y="11" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="9.5" y="17.5" width="10.5" height="4" rx="0.75" fill="currentColor"/><rect x="16.5" y="11" width="3.5" height="5" rx="0.75" fill="currentColor"/><rect x="16.5" y="2" width="5.5" height="5.5" rx="1" fill="currentColor"/></svg></div>
<div class="dcl-container dcl-hero-inner">
<div class="dcl-hero-grid">
<div class="dcl-hero-main">
<div class="dcl-hero-text">
<div class="dcl-eyebrow"><span class="dcl-eyebrow-dot" aria-hidden="true"></span><span>Civic data intelligence · open source · Italy</span></div>
<h1 class="dcl-hero-title">Italian public data made readable, verifiable, and reusable.</h1>
<p class="dcl-hero-sub">We explore fragmented institutional sources, build reproducible datasets and open source tools to reduce what we do not know about issues of public interest.</p>
<blockquote class="dcl-hero-quote">«We do not work to produce more data. We work to reduce what we do not know about problems of public interest.»</blockquote>
</div>
<div class="dcl-hero-search"><div class="dcl-search is-compact" data-dcl-search><div class="dcl-search-box"><svg class="dcl-icon dcl-search-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg><input type="search" class="dcl-search-input" placeholder="Search projects, datasets, pages..." aria-label="Global search" autocomplete="off"><button type="button" class="dcl-search-clear" data-dcl-search-clear aria-label="Clear search" hidden><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div><div class="dcl-search-results"></div><p class="dcl-sr-only" role="status" data-dcl-search-status></p></div></div>
<div class="dcl-hero-ctas">
<a class="dcl-btn dcl-btn-primary" href="/en/catalog" data-dcl-route="catalog"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5V19A9 3 0 0 0 21 19V5"/><path d="M3 12A9 3 0 0 0 21 12"/></svg><span>Explore the catalogue</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
<a class="dcl-btn dcl-btn-secondary" href="/en/contacts" data-dcl-route="contacts"><span>Submit a civic question</span></a>
<span class="dcl-btn-link is-pending" title="Source observatory: I-17 (#7)"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16.247 7.761a6 6 0 0 1 0 8.478"/><path d="M19.075 4.933a10 10 0 0 1 0 14.134"/><path d="M4.925 19.067a10 10 0 0 1 0-14.134"/><path d="M7.753 16.239a6 6 0 0 1 0-8.478"/><circle cx="12" cy="12" r="2"/></svg><span>Source observatory<span class="dcl-pending-label"> · coming soon</span></span></span>
</div>
</div>
<div class="dcl-hero-side">
<div class="dcl-map">
<div class="dcl-map-head"><span class="dcl-map-title">Geographic scope of public sources (20 regions · GeoJSON)</span><span class="dcl-map-note">No estimated regional values</span></div>
<div class="dcl-map-frame">
<div id="dcl-home-map" class="dcl-map-canvas"></div>
<div class="dcl-map-inspector" role="status" aria-live="polite"><span class="dcl-map-hint">Hover or Tab onto any region to inspect ISTAT code, NUTS2, and macro-area.</span></div>
<div class="dcl-map-protocols"><span class="dcl-map-protocols-label">Source protocols:</span><span class="dcl-pending-text">pending the source observatory (I-17)</span></div>
</div>
</div>
<div class="dcl-panel dcl-observatory">
<div class="dcl-obs-head"><span class="dcl-obs-title">Source observatory · probe</span><div class="dcl-obs-legend" aria-hidden="true"><span><svg width="9" height="9" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" class="dcl-dot-ok"/></svg>Green</span><span><svg width="9" height="9" viewBox="0 0 10 10"><polygon points="5,1 9,9 1,9" class="dcl-dot-warn"/></svg>Yellow</span><span><svg width="9" height="9" viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" class="dcl-dot-alert"/></svg>Red</span></div></div>
<div class="dcl-obs-pending" role="note"><strong>Waiting for the observatory snapshot.</strong> The matrix of monitored sources (probe status, persistent alerts) lights up when source-observatory publishes its snapshot: I-17 (#7) on U-02 (#4).</div>
</div>
</div>
</div>
</div>
</section>
<section class="dcl-band" aria-label="Platform indicators (distinct populations)">
<div class="dcl-container dcl-band-inner">
<div class="dcl-band-head"><span class="dcl-band-title">Platform indicators (distinct populations)</span><span class="dcl-band-date">Reference as of <span id="dcl-home-kpi-date"></span> · catalog.json, projects.json</span></div>
<div id="dcl-home-kpis" class="dcl-kpi-grid"></div>
<div class="dcl-band-foot"><span><strong>Public site counters:</strong> <span class="dcl-band-secondary">never added to the indicators above; they arrive with the KPI producer.</span></span><span class="dcl-band-mono">I-16 (#6)</span></div>
</div>
</section>
<section class="dcl-container dcl-section">
<div class="dcl-section-head is-narrow">
<h2 class="dcl-h2">Two distinct ways to engage with DataCivicLab</h2>
<p class="dcl-section-sub">Professional collaborations with institutions and organisations are clearly separated from free, open participation in the open source community.</p>
</div>
<div class="dcl-dual">
<div class="dcl-path dcl-path-collab">
<div class="dcl-path-body">
<div class="dcl-path-tag is-accent"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M10 12h4"/><path d="M10 8h4"/><path d="M14 21v-3a2 2 0 0 0-4 0v3"/><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"/><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"/></svg><span>Professional collaborations</span></div>
<h3 class="dcl-path-title">Collaborate with public bodies, institutions, and foundations</h3>
<p class="dcl-path-desc">Joint public data analyses, reproducible pipelines, civic observatories, and methodological support on open quality standards.</p>
<div class="dcl-path-notes"><span>Public data analysis</span><span aria-hidden="true">·</span><span>Pipelines &amp; catalogues</span><span aria-hidden="true">·</span><span>Civic observatories</span></div>
</div>
<div><a class="dcl-btn dcl-btn-primary is-sm" href="/en/collaborations" data-dcl-route="collaborations"><span>Explore collaborations</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
</div>
<div class="dcl-path dcl-path-community">
<div class="dcl-path-body">
<div class="dcl-path-tag is-verified"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><path d="M16 3.128a4 4 0 0 1 0 7.744"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><circle cx="9" cy="7" r="4"/></svg><span>Open source community · free</span></div>
<h3 class="dcl-path-title">Contribute freely to datasets, code, and civic questions</h3>
<p class="dcl-path-desc">Open to citizens, journalists, researchers, and developers: start a <span lang="it">«Domanda»</span> (Question) Discussion, pick up a good first issue, or flag a public source.</p>
<div class="dcl-path-notes is-muted"><span>Discussion → issue → PR</span><span aria-hidden="true">·</span><span>good first issue</span><span aria-hidden="true">·</span><span>core-team</span></div>
</div>
<div><a class="dcl-btn dcl-btn-secondary is-sm" href="/en/community" data-dcl-route="community"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/></svg><span>Join &amp; contribute</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
</div>
</div>
</section>
<div class="dcl-container"><div class="dcl-divider" aria-hidden="true"><span class="dcl-divider-line"></span><span class="dcl-divider-mark"><span></span><span class="is-accent"></span><span></span></span><span class="dcl-divider-line"></span></div></div>
<section class="dcl-container dcl-section">
<div class="dcl-section-head is-split">
<div class="dcl-section-title">
<div class="dcl-eyebrow-text">Projects &amp; analyses · real sheets</div>
<h2 class="dcl-h2">Projects &amp; analyses</h2>
<p class="dcl-section-sub">Selection from the public project sheets (src/data/projects.json). Indicators come from the project catalogue.</p>
</div>
<div class="dcl-section-links">
<a class="dcl-link" href="/en/projects/" data-dcl-route="projects"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/><path d="M8 10v4"/><path d="M12 10v2"/><path d="M16 10v6"/></svg><span>Full catalogue (<span id="dcl-home-projects-count"></span>)</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
<span class="dcl-link is-pending" title="Visualisations: I-13 (#16)"><span>Visualisations<span class="dcl-pending-label"> · coming soon</span></span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></span>
</div>
</div>
<div id="dcl-home-projects" class="dcl-card-grid"></div>
<div class="dcl-source-note">Project catalogue source: src/data/projects.json · project names and descriptions are shown in their original language unless an English translation is available.</div>
</section>
<section class="dcl-surface-band">
<div class="dcl-container dcl-section">
<div class="dcl-section-head is-split is-end">
<div class="dcl-section-title">
<div class="dcl-eyebrow-text">From the Explorer catalogue · published datasets</div>
<h2 class="dcl-h2">Recent datasets in the catalogue</h2>
</div>
<a class="dcl-link" href="/en/catalog" data-dcl-route="catalog"><span>All catalogue datasets (<span id="dcl-home-datasets-count"></span>)</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
</div>
<div id="dcl-home-datasets" class="dcl-card-grid"></div>
<div class="dcl-source-note">Dataset names, themes, and descriptions are shown in their original language unless an English translation is available.</div>
</div>
</section>
<section class="dcl-container dcl-section">
<div class="dcl-section-head is-split is-end">
<div class="dcl-section-title is-narrow">
<div class="dcl-eyebrow-text">Operating standard</div>
<h2 class="dcl-h2">Question, Scouting, Incubation, Exploration</h2>
<p class="dcl-section-sub is-sm">The operational workflow guides the lab but is not a rigid chain: contributors can enter from a known source, an incubating dataset, or a civic question.</p>
</div>
<div class="dcl-section-links">
<a class="dcl-link" href="/en/methodology/" data-dcl-route="methodology"><span>Methodology</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
<a class="dcl-link" href="/en/about" data-dcl-route="about"><span>About &amp; team</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a>
</div>
</div>
<div class="dcl-steps">
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">01</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Question</h3><p class="dcl-step-desc">Anyone can open a <span lang="it">«Domanda»</span> (Question) Discussion to flag a public-interest issue that deserves clear, verifiable data.</p><div class="dcl-step-detail">GitHub Discussions · <span lang="it">«Domanda»</span> category</div></div>
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">02</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Scouting</h3><p class="dcl-step-desc">Evaluation of institutional sources with source-observatory and source-check across coverage, formats, licence, and continuity.</p><div class="dcl-step-detail">Outcomes: intake · watchlist · no-go</div></div>
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">03</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Incubation</h3><p class="dcl-step-desc">Development in dataset-incubator with toolkit following the technical contract (dataset.yml, sql/clean.sql, sql/mart.sql) across RAW → CLEAN → MART.</p><div class="dcl-step-detail">States: intake · incubating · ready-for-promotion · promoted</div></div>
<div class="dcl-step"><div class="dcl-step-head"><span class="dcl-step-num">04</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg></div><h3 class="dcl-step-title">Exploration</h3><p class="dcl-step-desc">Publication in the Data Explorer (static Observable Framework site) with /dataset/&lt;slug&gt; and /schede/&lt;slug&gt; pages (KPIs, series, map, rankings).</p><div class="dcl-step-detail">Observable Framework · /dataset/&lt;slug&gt; · /schede/&lt;slug&gt;</div></div>
</div>
</section>
</div>

```js
import {mountHome} from "../import/home.js";
const catalog = await FileAttachment("../data/catalog.json").json();
const projects = await FileAttachment("../data/projects.json").json();
const geo = await FileAttachment("../data/italy-regions.json").json();
mountHome({catalog, projects, geo, locale: "en"});
```
