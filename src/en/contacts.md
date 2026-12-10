---
title: "Contacts & Civic Question"
head: '<meta name="description" content="DataCivicLab''s official channels and a form to prepare a civic question to open as a Discussion.">'
toc: false
---

<!-- Contatti in inglese (U-05 lotto 2, D-G): stessa struttura di src/contatti.md,
testi inglesi da ParticipationPages.tsx di platform-prototype adattati ai testi italiani
pubblicati (en-GB). «Domanda» è il nome reale della categoria GitHub: resta in italiano. -->

<div id="dcl-main-content" class="dcl-page dcl-inst">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-eyebrow-text">Contacts · official channels &amp; civic question</div>
<h1 class="dcl-h1">Official channels and Civic Question composer</h1>
<p class="dcl-lead">DataCivicLab works in the open: here you will find only the verified official channels (GitHub Discussions, Discord, LinkedIn and Open Board). There is currently no official email address.</p>
</div>
</section>
<section class="dcl-container dcl-contact-body">
<div class="dcl-sec"><h2 class="dcl-h2-lg">Official lab channels</h2><div class="dcl-grid-2"><div class="dcl-box is-p4 dcl-channel"><div class="dcl-channel-head"><a class="dcl-channel-link" href="https://github.com/orgs/dataciviclab/discussions" target="_blank" rel="noopener noreferrer"><span>GitHub Discussions</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a><span class="dcl-tag-upper">community</span></div><p class="dcl-text-xs">Main channel to open a <span lang="it">«Domanda»</span> (civic question), suggest sources or discuss decisions.</p></div><div class="dcl-box is-p4 dcl-channel"><div class="dcl-channel-head"><a class="dcl-channel-link" href="https://discord.gg/rAHpuTrYK3" target="_blank" rel="noopener noreferrer"><span>Discord</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a><span class="dcl-tag-upper">community</span></div><p class="dcl-text-xs">Quick coordination of the open source community and discussion of data and code.</p></div><div class="dcl-box is-p4 dcl-channel"><div class="dcl-channel-head"><a class="dcl-channel-link" href="https://www.linkedin.com/company/dataciviclab/" target="_blank" rel="noopener noreferrer"><span>LinkedIn</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a><span class="dcl-tag-upper">social</span></div><p class="dcl-text-xs">Public updates from the lab and a contact point for collaboration proposals.</p></div><div class="dcl-box is-p4 dcl-channel"><div class="dcl-channel-head"><a class="dcl-channel-link" href="https://github.com/orgs/dataciviclab/projects/5" target="_blank" rel="noopener noreferrer"><span>Open Board &amp; Roadmap (GitHub Projects)</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a><span class="dcl-tag-upper">governance</span></div><p class="dcl-text-xs">Public status of activities, priorities and tickets labelled good first issue and core-team.</p></div></div></div>
<div class="dcl-composer" id="dcl-composer">
<div class="dcl-box is-p6 is-gap-lg">
<div class="dcl-sec-head is-tight"><div class="dcl-eyebrow-text">Local composer · nothing sent to a server</div><h2 class="dcl-h2-xl">Prepare a <span lang="it">«Domanda»</span> (Question) for GitHub Discussions</h2><p class="dcl-text-xs">Fill in the fields to generate a clear Markdown draft to copy, or to open as a new Discussion in the <span lang="it">«Domanda»</span> (Question) category. Nothing is sent from this page.</p></div>
<div class="dcl-fields">
<label class="dcl-field" for="dcl-q-title"><span>Question of public interest</span><input id="dcl-q-title" type="text" placeholder="e.g. How does spending on medicines dispensed by contracted pharmacies vary by region?"></label>
<label class="dcl-field" for="dcl-q-territory"><span>Territory or scope</span><input id="dcl-q-territory" type="text" placeholder="e.g. Italian regions, 2018–2025"></label>
<label class="dcl-field" for="dcl-q-sources"><span>Known institutional sources (optional)</span><input id="dcl-q-sources" type="text" placeholder="e.g. AIFA, ISPRA, OpenBDAP, ISTAT"></label>
<label class="dcl-field" for="dcl-q-context"><span>Context and why it matters</span><textarea id="dcl-q-context" rows="4" placeholder="Explain which information gap you want to clarify and how the data could be reused."></textarea></label>
</div>
<div class="dcl-validation" id="dcl-q-validation" role="status" aria-live="polite"></div>
</div>
<div class="dcl-box is-p6 is-gap-lg">
<div class="dcl-preview-head"><div class="dcl-aside-title">Markdown preview, ready to copy</div><button type="button" class="dcl-copy" id="dcl-q-copy"><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg><span>Copy</span></button></div>
<pre class="dcl-md-preview" id="dcl-q-preview"></pre>
<div class="dcl-btn-row"><a class="dcl-btn-solid" id="dcl-q-open" href="https://github.com/orgs/dataciviclab/discussions/new?category=Domanda" target="_blank" rel="noopener noreferrer"><span>Open GitHub Discussions</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg></a><a class="dcl-btn-outline is-solid-sm" href="/en/methodology/#flusso"><span>How scouting works</span><svg class="dcl-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></a></div>
<p class="dcl-text-xs is-muted">If the Discussion opens without the pre-filled fields, paste the copied text: a GitHub account is required.</p>
</div>
</div>
</section>
</div>

```js
import {mountComposer} from "../import/institutional.js";
mountComposer("en");
```
