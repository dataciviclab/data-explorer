---
title: "Collaborations"
head: '<meta name="description" content="How DataCivicLab can work with public administrations, research institutions, newsrooms and civic organisations.">'
toc: false
---

<!-- Collaborazioni in inglese (U-05 lotto 2, D-G): stessa struttura di src/collaborazioni.md,
testi inglesi da ParticipationPages.tsx di platform-prototype adattati ai testi italiani
pubblicati (en-GB). Link verso contenuti solo italiani marcati « · IT». -->

<div id="dcl-main-content" class="dcl-page dcl-inst">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">Professional collaborations · public administrations, institutions &amp; organisations</div><a class="dcl-crosslink" href="/en/community">Looking for the free open source community? →</a></div>
<h1 class="dcl-h1">Areas where we can collaborate</h1>
<p class="dcl-lead">DataCivicLab is an open source project with no legal entity: professional collaborations with public administrations, research institutions, newsrooms and civic organisations are defined case by case and transparently, keeping them clearly distinct from voluntary participation in the community.</p>
</div>
</section>
<section class="dcl-container dcl-inst-layout">
<div class="dcl-inst-main">
<div class="dcl-sec"><h2 class="dcl-h2-lg">Areas of work</h2><div class="dcl-grid-2"><div class="dcl-box is-gap-md"><div class="dcl-area-title"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg><span>Public data analysis</span></div><p class="dcl-text-xs">Reproducible investigations into territorial, economic, social and institutional phenomena, with a transparent methodology.</p></div><div class="dcl-box is-gap-md"><div class="dcl-area-title"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg><span>Open pipelines and catalogues</span></div><p class="dcl-text-xs">Structuring fragmented sources into documented catalogues that can be updated and verified through dataset.yml.</p></div><div class="dcl-box is-gap-md"><div class="dcl-area-title"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg><span>Observatories and dashboards</span></div><p class="dcl-text-xs">Continuous monitoring tools with accessible visualisations and exportable tables.</p></div><div class="dcl-box is-gap-md"><div class="dcl-area-title"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/></svg><span>Data quality and open training</span></div><p class="dcl-text-xs">Methodological support on metadata, licence checks, quality standards and skills transfer.</p></div></div></div>
<div class="dcl-sec"><h2 class="dcl-h2-lg">Verifiable public evidence</h2><p class="dcl-text-sm dcl-measure">We do not publish third-party logos, testimonials or price lists. Our work can be verified directly through the project sheets, the open source repositories and the dataset catalogue. No collaboration cases have been published yet: once there are collaborations that can be documented, they will be added here with references to their open outputs.</p><div id="dcl-collab-kpi" class="dcl-kpi-row"></div><div class="dcl-btn-row"><a class="dcl-btn-outline" href="/progetti/" hreflang="it"><span>Browse the <span id="dcl-collab-nproj"></span> project sheets <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a><a class="dcl-btn-outline" href="/en/methodology/"><span>Read the operating standard</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div></div>
</div>
<div class="dcl-inst-aside">
<div class="dcl-aside-card"><div class="dcl-aside-title is-accent"><span>Start a conversation</span></div><p class="dcl-aside-text">All the lab's verified official channels are gathered in one place on the Contacts page.</p><a class="dcl-btn-block" href="/en/contacts"><span>Go to Contacts</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
</div>
</section>
</div>

```js
import {mountCollabEvidence} from "../import/institutional.js";
const catalog = await FileAttachment("../data/catalog.json").json();
const projects = await FileAttachment("../data/projects.json").json();
mountCollabEvidence({catalog, projects, locale: "en"});
```
