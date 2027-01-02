/**
 * observatories.js — template di Osservatori (`/osservatori`, `/en/observatories`)
 * e della Scheda fonte (`/osservatori/:slug`, `/en/observatories/:slug`).
 *
 * Struttura trasposta da ObservatoriesPage e SourceDetailPage
 * (`src/pages/ObservatoryPages.tsx`) di platform-prototype, riferimento
 * vincolante. I contenuti sono nell'HTML statico; nel browser girano solo i
 * filtri e il controllo di freschezza delle date (`src/import/observatory.js`).
 */

import { EXTERNAL_TOOLS, dict, pendingLabelText } from "../i18n/strings.js";
import { icon } from "../icons.js";
import { datasetHref, licenceTag, localField } from "../explorer.js";
import { num, numFix } from "../format-utils.js";
import { dated, esc, protocolBars, protocolCounts, protocolName, radarMatrix, radarSummary, sourceHref, statusBadge, statusLabel, STATUS_IDS, unavailable } from "../observatory.js";
import { jsBlock, pageText, rootPrefix, routeLink } from "./page-kit.js";

const RADAR_REPO = "https://github.com/dataciviclab/source-observatory";

export const TEXT = {
  it: {
    title: "Osservatori",
    description: "Stato di raggiungibilità, protocolli e licenze delle fonti pubbliche monitorate da DataCivicLab, con una scheda per ogni fonte.",
    eyebrow: "Osservatorio fonti · monitoraggio pubblico",
    h1: (n) => `Osservatorio delle ${n} fonti pubbliche monitorate`,
    h1NoData: "Osservatorio delle fonti pubbliche monitorate",
    lead: "Un controllo automatico quotidiano verifica se ogni fonte risponde e con quale protocollo espone i dati. Lo stato riguarda solo la raggiungibilità al momento del controllo: non misura la qualità né la completezza dei dati.",
    labOps: "Area tecnica Lab Ops",
    kpiLabel: "Riepilogo del radar",
    kpiTotal: "Fonti monitorate",
    kpi: { GREEN: "Verdi (operative)", YELLOW: "Gialle (attenzione)", RED: "Rosse (allerta)" },
    probe: (date) => `rilevazione ${date}`,
    persistent: (n) => `${n} ${n === "1" ? "persistente" : "persistenti"}`,
    hint: "Seleziona una cella della matrice o una riga della tabella per aprire la scheda della fonte.",
    protocols: "Distribuzione dei protocolli",
    tableTitle: "Elenco delle fonti",
    status: "Stato:",
    protocol: "Protocollo:",
    all: "Tutti",
    allSources: "Tutte",
    statusChip: { GREEN: "Verdi", YELLOW: "Gialle", RED: "Rosse" },
    colSource: "Fonte",
    colProtocol: "Protocollo",
    colStatus: "Stato radar",
    colNote: "Nota ultima rilevazione",
    colSheet: "Scheda",
    open: "Apri",
    openLabel: (name) => `Apri la scheda di ${name}`,
    count: "`${shown} fonti su ${total}`",
    empty: "Nessuna fonte corrisponde ai filtri selezionati.",
    http: (code) => `risposta HTTP ${code}`,
    provenance: (link) => `Provenienza: ${link}, lettura pubblica quotidiana.`,
    radarData: "radar di source-observatory",
    sheet: "Scheda fonte",
    accessProtocol: "Protocollo di accesso",
    lastProbe: "Ultima rilevazione",
    linked: "Dataset pubblicati collegati",
    licence: "Licenza",
    licenceUnknown: "Non dichiarata",
    licenceHint: "La fonte non dichiara una licenza univoca: controlla i termini d'uso sul suo sito.",
    openSource: "Apri il sito della fonte",
    newTab: "(si apre in una nuova scheda)",
    noteTitle: "Segnalazione dall'ultima rilevazione",
    streak: (n) => `In allerta da ${n} rilevazioni consecutive.`,
    linkedTitle: "Dataset collegati nel catalogo",
    inCatalog: "Pubblicato nel catalogo",
    emptyTitle: "Nessun dataset pubblicato da questa fonte",
    emptyText: "La fonte è monitorata, ma nessun suo dataset ha ancora una pagina nell'Explorer.",
    toCatalog: "Vai al catalogo",
    unpublished: (n) => (n === "1" ? "Un altro dataset di questa fonte è nel catalogo, non ancora pubblicato." : `Altri ${n} dataset di questa fonte sono nel catalogo, non ancora pubblicati.`),
  },
  en: {
    title: "Observatories",
    description: "Reachability, protocols and licences of the public sources monitored by DataCivicLab, with a sheet for each source.",
    eyebrow: "Source observatory · public monitoring",
    h1: (n) => `Observatory of ${n} monitored public sources`,
    h1NoData: "Observatory of monitored public sources",
    lead: "An automated daily check verifies whether each source responds and which protocol it uses to expose data. The status covers reachability at the time of the check only: it does not measure data quality or completeness.",
    labOps: "Lab Ops technical area",
    kpiLabel: "Radar summary",
    kpiTotal: "Monitored sources",
    kpi: { GREEN: "Green (operational)", YELLOW: "Yellow (warning)", RED: "Red (alert)" },
    probe: (date) => `checked ${date}`,
    persistent: (n) => `${n} persistent`,
    hint: "Select a cell in the matrix or a row in the table to open the source sheet.",
    protocols: "Protocol distribution",
    tableTitle: "List of sources",
    status: "Status:",
    protocol: "Protocol:",
    all: "All",
    allSources: "All",
    statusChip: { GREEN: "Green", YELLOW: "Yellow", RED: "Red" },
    colSource: "Source",
    colProtocol: "Protocol",
    colStatus: "Radar status",
    colNote: "Latest check note",
    colSheet: "Sheet",
    open: "Open",
    openLabel: (name) => `Open the sheet for ${name}`,
    count: "`${shown} of ${total} sources`",
    empty: "No source matches the selected filters.",
    http: (code) => `HTTP response ${code}`,
    provenance: (link) => `Provenance: ${link}, public daily reading.`,
    radarData: "source-observatory radar",
    sheet: "Source sheet",
    accessProtocol: "Access protocol",
    lastProbe: "Latest check",
    linked: "Linked published datasets",
    licence: "Licence",
    licenceUnknown: "Not declared",
    licenceHint: "The source does not state a single licence: check the terms of use on its website.",
    openSource: "Open the source website",
    newTab: "(opens in a new tab)",
    noteTitle: "Report from the latest check",
    streak: (n) => `On alert for ${n} consecutive checks.`,
    linkedTitle: "Linked datasets in the catalogue",
    inCatalog: "Published in the catalogue",
    emptyTitle: "No published dataset from this source",
    emptyText: "The source is monitored, but none of its datasets has a page in the Explorer yet.",
    toCatalog: "Go to the catalogue",
    unpublished: (n) => (n === "1" ? "One more dataset from this source is in the catalogue, not yet published." : `${n} more datasets from this source are in the catalogue, not yet published.`),
  },
};

const PAGE = { it: { dir: "", sheets: "osservatori" }, en: { dir: "en", sheets: "en/observatories" } };
/** I testi dei dati restano nella lingua originale (D-G). */
const itText = (locale) => (locale === "it" ? "" : ' lang="it"');

/** Collegamento a Lab Ops: link solo se lo strumento è acceso, altrimenti lo stato. */
export function labOpsLink(label, locale = "it", tool = EXTERNAL_TOOLS.labOps) {
  const d = dict(locale).pending;
  if (!tool.enabled) return `<span class="dcl-link is-pending" title="${esc(d.labOps)}">${icon("terminal")}<span>${label}<span class="dcl-pending-label"> ${pendingLabelText("labOps", locale)}</span></span></span>`;
  return `<a class="dcl-link" href="${esc(tool.href)}" target="_blank" rel="noopener noreferrer">${icon("terminal")}<span>${label} <span class="dcl-pending-label">${d.external}</span><span class="dcl-sr-only"> ${d.externalTab}</span></span></a>`;
}

/** Nota della rilevazione: il testo del radar, altrimenti il codice HTTP se non è una risposta regolare. */
function probeNote(s, T) {
  const parts = [s.http_code && s.http_code !== "200" ? T.http(s.http_code) : null, s.note].filter(Boolean);
  return parts.join(" · ");
}

const head = (T) => `---
title: ${JSON.stringify(T.title)}
head: ${JSON.stringify(`<meta name="description" content="${T.description}">`)}
---`;

/** Markdown della pagina Osservatori. */
export function renderObservatoriesPage(locale, obs) {
  const T = pageText(TEXT, locale, "Osservatori");
  const n = (x) => num(x, locale);
  const sum = radarSummary(obs);
  const kpi = (label, value, note, cls = "") => `<div class="dcl-stat-card${cls}"><div class="dcl-stat-card-label">${label}</div><div class="dcl-stat-card-value">${value}</div><div class="dcl-stat-card-note">${note}</div></div>`;
  const names = (list) => (list.length ? esc(list.map((s) => s.id).join(" · ")) : "—");
  const kpis = sum ? [
    kpi(T.kpiTotal, n(sum.total), T.probe(dated(sum.date))),
    kpi(T.kpi.GREEN, n(sum.GREEN), `${numFix((sum.GREEN / sum.total) * 100, 1, locale)}%`, " is-ok"),
    kpi(T.kpi.YELLOW, n(sum.YELLOW), names(sum.yellow), " is-warn"),
    kpi(T.kpi.RED, n(sum.RED), T.persistent(n(sum.persistent)), " is-alert"),
  ].join("") : "";
  const seg = (value, label, pressed) => `<button type="button" class="dcl-seg is-mono" value="${esc(value)}" aria-pressed="${pressed}">${label}</button>`;
  const key = (p) => String(p).toLowerCase().replace(/\s+/g, "-");
  const protocols = protocolCounts(obs.sources, locale);
  const rows = obs.sources.map((s) => `<tr data-dcl-item data-status="${s.status ?? "none"}" data-protocol="${esc(key(protocolName(s, locale)))}"><th scope="row"><span class="dcl-obs-name"${itText(locale)}>${esc(s.name)}</span><span class="dcl-obs-id">${esc(s.id)}</span></th><td class="dcl-mono">${esc(protocolName(s, locale))}</td><td>${statusBadge(s.status, locale)}</td><td class="dcl-obs-note">${esc(probeNote(s, T)) || "—"}</td><td class="dcl-num"><a class="dcl-link" href="${esc(sourceHref(s.id, locale))}" aria-label="${esc(T.openLabel(s.name))}"><span>${T.open}</span>${icon("arrow-right")}</a></td></tr>`).join("");
  const root = rootPrefix(PAGE[locale].dir);
  return `${head(T)}

<!-- Osservatori (I-17). Struttura trasposta da ObservatoriesPage in
src/pages/ObservatoryPages.tsx di platform-prototype, riferimento vincolante.
Dati reali da osservatorio.json (src/data/_osservatorio.py). -->

<div id="dcl-main-content" class="dcl-page dcl-observatories">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-pagehead-top"><div class="dcl-eyebrow-text">${T.eyebrow}</div>${labOpsLink(T.labOps, locale)}</div>
<h1 class="dcl-h1">${obs.sources.length ? T.h1(n(obs.sources.length)) : T.h1NoData}</h1>
<p class="dcl-lead">${T.lead}</p>
</div>
</section>
<div class="dcl-container dcl-hub-body">
${sum ? `<section class="dcl-stat-grid" aria-label="${T.kpiLabel}">${kpis}</section>` : ""}
${obs.sources.length ? `<section class="dcl-obs-split">
<div class="dcl-box">${radarMatrix(obs, locale)}${sum ? `<p class="dcl-obs-hint">${T.hint}</p>` : ""}</div>
<div class="dcl-box"><h2 class="dcl-box-title">${T.protocols}</h2>${protocolBars(obs.sources, locale)}</div>
</section>
<section class="dcl-table-frame" id="dcl-obs-list">
<h2 class="dcl-sr-only">${T.tableTitle}</h2>
<div class="dcl-obs-filters">
${sum ? `<div class="dcl-seg-row is-tight" role="group" aria-label="${T.status.replace(":", "")}" data-dcl-filter="status"><span class="dcl-obs-filter-label" aria-hidden="true">${T.status}</span>${seg("all", T.allSources, true)}${STATUS_IDS.map((id) => seg(id, `${T.statusChip[id]} (${n(sum[id])})`, false)).join("")}</div>` : ""}
<div class="dcl-seg-row is-tight" role="group" aria-label="${T.protocol.replace(":", "")}" data-dcl-filter="protocol"><span class="dcl-obs-filter-label" aria-hidden="true">${T.protocol}</span>${seg("all", `${T.all} (${n(obs.sources.length)})`, true)}${protocols.map((p) => seg(key(p.protocol), `${esc(p.protocol)} (${n(p.count)})`, false)).join("")}</div>
</div>
<div class="dcl-table-scroll" tabindex="0" role="region" aria-label="${T.tableTitle}"><table class="dcl-table dcl-obs-table"><thead><tr><th scope="col">${T.colSource}</th><th scope="col">${T.colProtocol}</th><th scope="col">${T.colStatus}</th><th scope="col">${T.colNote}</th><th scope="col" class="dcl-num">${T.colSheet}</th></tr></thead><tbody>${rows}</tbody></table><p class="dcl-obs-empty" data-dcl-empty hidden>${T.empty}</p></div>
<div class="dcl-obs-tablefoot"><span role="status" data-dcl-count></span><span>${T.provenance(`<a href="${RADAR_REPO}" target="_blank" rel="noopener noreferrer">${T.radarData}<span class="dcl-sr-only"> ${T.newTab}</span></a>`)}</span></div>
</section>` : unavailable(locale, false)}
</div>
</div>

${jsBlock([
  `import {markStale${obs.sources.length ? ", mountFilters" : ""}} from "${root}import/observatory.js";`,
  `markStale(document.querySelector(".dcl-observatories"), "${locale}");`,
  ...(obs.sources.length ? [`mountFilters(document.querySelector("#dcl-obs-list"), (shown, total) => ${T.count});`] : []),
])}
`;
}

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

/** Markdown della scheda di una fonte. */
export function renderSourcePage(locale, { obs, source: s, published, unpublished }) {
  const T = pageText(TEXT, locale, "Scheda fonte");
  const n = (x) => num(x, locale);
  const probed = obs.radar.status === "ok" && s.status;
  const box = (label, value, extra = "") => `<div class="dcl-stat-card"><div class="dcl-stat-card-label">${label}</div><div class="dcl-stat-card-value is-text">${value}</div>${extra}</div>`;
  const licence = s.licence.declared
    ? (s.licence.url ? `<a href="${esc(s.licence.url)}" target="_blank" rel="noopener noreferrer"${itText(locale)}>${esc(s.licence.title)}<span class="dcl-sr-only" lang="${locale}"> ${T.newTab}</span></a>` : `<span${itText(locale)}>${esc(s.licence.title)}</span>`)
    : T.licenceUnknown;
  const note = [s.red_streak >= 2 ? T.streak(n(s.red_streak)) : null, probeNote(s, T)].filter(Boolean).join(" ");
  const catalog = routeLink("catalog", locale);
  const cards = published.map((d) => {
    const name = localField(d, "name", locale);
    const href = datasetHref(d, locale);
    const italian = locale !== "it" && !href.startsWith(`/${locale}/`);
    return `<div class="dcl-box dcl-obs-dataset"><div class="dcl-obs-dataset-top"><span>${icon("database")}${esc(d.url_slug)}</span><span class="dcl-tnum">${esc(periodLabel(d.period))}</span></div><h3 class="dcl-card-title is-sm"${name.lang ? ` lang="${name.lang}"` : ""}><a href="${esc(href)}"${italian ? ' hreflang="it"' : ""}>${esc(name.value)}${italian ? routeLink("dataset", locale, { slug: d.url_slug }).marker : ""}</a></h3><div class="dcl-obs-dataset-foot"><span>${T.inCatalog}</span>${licenceTag(d.licence, locale)}</div></div>`;
  }).join("");
  const root = rootPrefix(PAGE[locale].sheets);
  const description = locale === "it"
    ? `${s.name}: protocollo, stato di raggiungibilità, licenza e dataset collegati nel catalogo di DataCivicLab.`
    : `${s.name}: protocol, reachability status, licence and linked datasets in the DataCivicLab catalogue.`;
  return `---
title: ${JSON.stringify(s.name)}
head: ${JSON.stringify(`<meta name="description" content="${esc(description)}">`)}
---

<!-- Scheda fonte (I-17). Struttura trasposta da SourceDetailPage in
src/pages/ObservatoryPages.tsx di platform-prototype, riferimento vincolante. -->

<div class="dcl-page dcl-observatories">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-obs-kicker">${icon("radio")}<span>${T.sheet}</span><span aria-hidden="true">·</span><span class="dcl-obs-kicker-id">${esc(s.id)}</span></div>
<h1 class="dcl-h1"${itText(locale)}>${esc(s.name)}</h1>
<div class="dcl-obs-headrow">${statusBadge(probed ? s.status : null, locale, probed ? { date: obs.radar.probe_date } : {})}${s.url ? `<a class="dcl-link" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"><span>${T.openSource}<span class="dcl-sr-only"> ${T.newTab}</span></span>${icon("external-link")}</a>` : ""}</div>
</div>
</section>
<div class="dcl-container dcl-hub-body">
<section class="dcl-stat-grid" aria-label="${T.sheet}">
${box(T.accessProtocol, esc(protocolName(s, locale)))}
${box(T.lastProbe, probed ? dated(obs.radar.probe_date) : statusLabel(null, locale))}
${box(T.linked, n(published.length))}
${box(T.licence, licence, s.licence.declared ? `<div class="dcl-stat-card-note">${dict(locale).datasetFrame.licence.declared.value}</div>` : `<div class="dcl-stat-card-note is-wrap">${T.licenceHint}</div>`)}
</section>
${obs.radar.status === "ok" ? "" : unavailable(locale)}
${probed && note ? `<div class="dcl-obs-banner ${s.status === "RED" ? "is-alert" : "is-warn"}" role="note">${icon("triangle-alert")}<div><strong>${T.noteTitle}</strong><p>${esc(note)}</p></div></div>` : ""}
<section class="dcl-hub-section">
<h2 class="dcl-h3">${T.linkedTitle}</h2>
${published.length ? `<div class="dcl-obs-datasets">${cards}</div>` : `<div class="dcl-state"><div class="dcl-state-title">${T.emptyTitle}</div><p>${T.emptyText}</p><a class="dcl-link" ${catalog.attrs}><span>${T.toCatalog}</span>${icon("arrow-right")}</a></div>`}
${unpublished ? `<p class="dcl-source-note">${T.unpublished(n(unpublished))}</p>` : ""}
</section>
</div>
</div>

${jsBlock([
  `import {markStale} from "${root}import/observatory.js";`,
  `markStale(document.querySelector(".dcl-observatories"), "${locale}");`,
])}
`;
}
