/**
 * visualizations.js — template di Visualizzazioni (`/visualizzazioni`,
 * `/en/visualizations`).
 *
 * Testata, riquadri e stato «non ancora disponibile» trasposti da
 * VisualizationsPage (`src/pages/VisualizationsPage.tsx`) e ChartFrame di
 * platform-prototype, con i dati delle pagine dei dataset al posto di quelli
 * dimostrativi (`viz-hub.js`). In coda, oltre al prototipo, le viste già
 * pubblicate: raccolte per tipo, ai loro indirizzi.
 */

import { icon } from "../icons.js";
import { datasetHref, localField } from "../explorer.js";
import { num } from "../format-utils.js";
import { frameFoot, frameHead, regionalParts, sectorBars, seriesSvg, signed, textAlt, viewToggle, vizFormat } from "../viz-hub.js";
import { VIZ_TEXT } from "../viz-text.js";
import { esc, protocolBars, protocolCounts, unavailable } from "../observatory.js";
import { jsBlock, pageText, rootPrefix, routeLink } from "./page-kit.js";

export const TEXT = {
  it: {
    title: "Visualizzazioni",
    description: "Grafici, mappe regionali e viste incrociate sui dati pubblici italiani, raccolti per tipo, con fonte, periodo e data di aggiornamento.",
    eyebrow: "Visualizzazioni interattive e mappe",
    h1: "Grafici verificabili, mappa GeoJSON e tabelle equivalenti",
    lead: "Ogni visualizzazione segue la separazione a 5 livelli della palette dati (Categoria ≠ Qualità), non codifica mai lo stato con il solo colore e garantisce sempre una tabella equivalente.",
    protocolsTitle: (n) => `Protocolli tecnici delle ${n} fonti pubbliche monitorate (dati reali)`,
    protocolsAlt: (n, date, list) => `Su ${n} fonti monitorate${date ? ` al ${date}` : ""}: ${list}.`,
    colProtocol: "Protocollo",
    colSources: "Fonti",
    sectorTitle: (a, b) => `Confronto settoriale ${a} vs ${b} (palette categorica CVD-safe)`,
    sectorSubtitle: "Variazione emissiva per macro-settore",
    sectorAlt: (a, b, list) => `Confronto ${a} vs ${b}: ${list}.`,
    seriesTitle: (a, b) => `Serie storica emissioni GHG da processi energetici (${a}–${b})`,
    seriesSubtitle: "Confronto tra settori con evidenza selettiva sulla serie attiva",
    seriesChoice: "Settore in evidenza",
    seriesText: (a, b, e, t) => `Serie ${a}–${b}: industrie energetiche da ${e[0]} a ${e[1]} Mt, trasporti da ${t[0]} a ${t[1]} Mt. Tutti i valori sono nella tabella equivalente.`,
    types: { map: "Mappe regionali", series: "Serie storiche", comparison: "Confronti e classifiche" },
    typeTag: { map: "Mappa", series: "Serie storica", comparison: "Confronto" },
    crossTitle: "Viste incrociate",
    crossSub: "Più dataset letti insieme per rispondere a una domanda.",
    crossGo: "Apri la vista",
    datasetsTitle: "Grafici e mappe dei dataset",
    filter: "Tipo di vista",
    all: "Tutte",
    count: "`${shown} pagine su ${total}`",
    empty: "Nessuna pagina corrisponde al filtro selezionato.",
    plannedTitle: "Visualizzazione non ancora disponibile",
    plannedText: (n) => `I ${n} indicatori regionali della mappa coropleta vengono dai dati già pubblicati nell'Explorer; le serie comunali e gli altri dataset non sono ancora collegati a questa mappa.`,
  },
  en: {
    title: "Visualisations",
    description: "Charts, regional maps and cross-dataset views on Italian public data, grouped by type, with source, period and update date.",
    eyebrow: "Interactive visualisations & maps",
    h1: "Verifiable charts, GeoJSON map, and equivalent tables",
    lead: "Every visualisation follows our 5-layer data palette separation (Category ≠ Quality), never relies on color alone for status, and always provides an equivalent table. Most of the dataset pages are in Italian.",
    protocolsTitle: (n) => `Technical protocols across ${n} monitored public sources (real data)`,
    protocolsAlt: (n, date, list) => `Out of ${n} monitored sources${date ? ` on ${date}` : ""}: ${list}.`,
    colProtocol: "Protocol",
    colSources: "Sources",
    sectorTitle: (a, b) => `Sector comparison ${a} vs ${b} (CVD-safe categorical palette)`,
    sectorSubtitle: "Emissions change by macro-sector",
    sectorAlt: (a, b, list) => `${a} vs ${b} comparison: ${list}.`,
    seriesTitle: (a, b) => `Historical GHG emissions from energy processes (${a}–${b})`,
    seriesSubtitle: "Cross-sector comparison with selective emphasis on the active series",
    seriesChoice: "Highlighted sector",
    seriesText: (a, b, e, t) => `${a}–${b} series: energy industries from ${e[0]} to ${e[1]} Mt, transport from ${t[0]} to ${t[1]} Mt. All values are in the equivalent table.`,
    types: { map: "Regional maps", series: "Time series", comparison: "Comparisons and rankings" },
    typeTag: { map: "Map", series: "Time series", comparison: "Comparison" },
    crossTitle: "Cross-dataset views",
    crossSub: "Several datasets read together to answer one question.",
    crossGo: "Open the view",
    datasetsTitle: "Dataset charts and maps",
    filter: "Type of view",
    all: "All",
    count: "`${shown} of ${total} pages`",
    empty: "No page matches the selected filter.",
    plannedTitle: "Visualisation not yet available",
    plannedText: (n) => `The ${n} regional indicators in the choropleth map come from data already published in the Explorer; municipal series and the remaining datasets are not yet connected to this map.`,
  },
};

const PAGE = { it: { dir: "" }, en: { dir: "en" } };
const TYPES = ["map", "series", "comparison"];
const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

const num2 = (v) => (v ? ' class="dcl-num"' : "");
const plainTable = (columns, rows) => `<table class="dcl-viz-table"><thead><tr>${columns.map((c, i) => `<th scope="col"${num2(i)}>${c}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => (i ? `<td class="dcl-num">${esc(v)}</td>` : `<th scope="row">${esc(v)}</th>`)).join("")}</tr>`).join("")}</tbody></table>`;
const choices = (label, items, shown) => `<div class="dcl-viz-choice">${shown ? `<span class="dcl-viz-kicker" aria-hidden="true">${label}</span>` : ""}<div class="dcl-seg-row is-tight" role="group" aria-label="${esc(label)}" data-dcl-choice>${items.map(([id, text], i) => `<button type="button" class="dcl-seg" value="${id}" aria-pressed="${i === 0}">${text}</button>`).join("")}</div></div>`;
/** Nome tecnico del dataset, collegato alla sua pagina. */
const datasetLink = (d, locale) => {
  const href = datasetHref(d, locale);
  const italian = locale !== "it" && !href.startsWith(`/${locale}/`);
  return `<a href="${esc(href)}"${italian ? ' hreflang="it"' : ""}>${esc(d.slug ?? d.url_slug)}${italian ? routeLink("dataset", locale, { slug: "x" }).marker : ""}</a>`;
};

/** ChartFrame: testata con stato, corpo, alternativa testuale, piede con la fonte. */
const frame = (V, locale, { head, body, alt, foot, attrs = "" }) => `<figure class="dcl-chartframe"${attrs}><div class="dcl-chartframe-head">${frameHead(V, head, locale)}</div><div class="dcl-chartframe-body">${body}${textAlt(V, alt)}</div><div class="dcl-chartframe-foot">${frameFoot(V, foot)}</div></figure>`;

function protocolFrame(T, V, locale, obs) {
  const n = obs.sources.length;
  const counts = protocolCounts(obs.sources, locale).map((p) => ({ ...p, share: Math.round((p.count / n) * 100) }));
  // I protocolli vengono dal registro: la data è quella della rilevazione solo se c'è.
  const date = obs.radar.status === "ok" ? obs.radar.probe_date : "";
  return frame(V, locale, {
    attrs: " data-dcl-views",
    head: { title: T.protocolsTitle(num(n, locale)), subtitle: counts.map((p) => `${num(p.count, locale)} ${esc(p.protocol)}`).join(" · "), date },
    body: `<div class="dcl-viz-right">${viewToggle(V, V.chart)}</div><div data-dcl-view="chart">${protocolBars(obs.sources, locale)}</div><div data-dcl-view="table">${plainTable([T.colProtocol, T.colSources, "%"], counts.map((p) => [p.protocol, num(p.count, locale), `${p.share}%`]))}</div>`,
    alt: T.protocolsAlt(num(n, locale), date, counts.map((p) => `${num(p.count, locale)} ${esc(p.protocol)} (${p.share}%)`).join(", ")),
    foot: { source: "source-observatory", date },
  });
}

const SECTORS = ["trasporti", "industrie_energetiche", "residenziale_e_servizi", "industrie_manifatturiere", "totale"];
const CHOICES = ["trasporti", "industrie_energetiche", "totale"];

function sectorFrame(T, V, locale, { rows, dataset, licence }, date) {
  const a = rows[0], b = rows.at(-1);
  return frame(V, locale, {
    head: { title: T.sectorTitle(a.anno, b.anno), subtitle: T.sectorSubtitle, real: true, date },
    body: sectorBars(V, rows, locale),
    alt: T.sectorAlt(a.anno, b.anno, SECTORS.slice(0, 4).map((s) => `${V.sectorLong[s].toLowerCase()} ${signed(b[s] - a[s], locale)} Mt`).join(", ")),
    foot: { source: `ISPRA (${datasetLink(dataset, locale)})`, licence, date, unit: "Mt CO₂ eq" },
  });
}

function seriesFrame(T, V, locale, { rows, dataset, licence }, date) {
  const a = rows[0], b = rows.at(-1);
  const fmt = (v) => vizFormat(v, "mt", locale);
  const title = T.seriesTitle(a.anno, b.anno);
  const panels = CHOICES.map((id, i) => `<div data-dcl-panel="${id}"${i ? " hidden" : ""}>${seriesSvg(V, rows, id, locale)}${seriesSvg(V, rows, id, locale, true)}</div>`).join("");
  return frame(V, locale, {
    attrs: ' data-dcl-views id="dcl-viz-series"',
    head: { title, subtitle: T.seriesSubtitle, real: true, date },
    body: `<div class="dcl-viz-metabar">${choices(T.seriesChoice, CHOICES.map((id) => [id, V.sectors[id][0]]))}${viewToggle(V, V.chart)}</div><div data-dcl-view="chart">${panels}</div><div class="dcl-viz-tablebox" data-dcl-view="table" tabindex="0" role="region" aria-label="${esc(title)}">${plainTable([V.colYear, ...SECTORS.slice(0, 4).map((s) => V.sectorLong[s]), V.sectors.totale[0]], rows.map((r) => [r.anno, ...SECTORS.map((s) => fmt(r[s]))]))}</div>`,
    alt: T.seriesText(a.anno, b.anno, [fmt(a.industrie_energetiche), fmt(b.industrie_energetiche)], [fmt(a.trasporti), fmt(b.trasporti)]),
    foot: { source: `ISPRA (${datasetLink(dataset, locale)})`, licence, date, unit: "Mt CO₂ eq" },
  });
}

function regionalFrame(V, locale, indicators, paths) {
  const parts = regionalParts(V, indicators[0], paths, locale);
  return `<figure class="dcl-chartframe" id="dcl-viz-regional"><div class="dcl-chartframe-head" data-slot="head">${parts.head}</div><div class="dcl-chartframe-body"><div data-slot="banner">${parts.banner}</div>${choices(V.choose, indicators.map((i) => [i.id, V.indicators[i.id].label]), true)}<div class="dcl-viz-body" data-slot="body">${parts.body}</div><div data-slot="alt">${parts.alt}</div></div><div class="dcl-chartframe-foot" data-slot="foot">${parts.foot}</div></figure>`;
}

/** Markdown della pagina Visualizzazioni. */
export function renderVisualizationsPage(locale, { obs, views, regional, paths, emissions }) {
  const V = VIZ_TEXT[locale];
  const date = views.catalogDate;
  // Solo ciò che serve ai riquadri: niente catalogo nella pagina.
  const indicators = regional.map(({ dataset, ...i }) => ({ ...i, date, repo: dataset.registry_source ? `dataciviclab/${dataset.registry_source}` : "", link: datasetLink(dataset, locale) }));
  const T = pageText(TEXT, locale, "Visualizzazioni");
  const n = (x) => num(x, locale);
  const it = locale === "it" ? "" : ' lang="it"';
  const mark = routeLink("dataset", locale, { slug: "x" }).marker;
  const total = views.datasets.length;
  const byType = TYPES.map((id) => ({ id, label: T.types[id], count: views.datasets.filter((v) => v.types.includes(id)).length }));
  const protocols = obs.sources.length ? protocolFrame(T, V, locale, obs) : unavailable(locale, false);
  const cross = views.cross.map((v) => `<a class="dcl-card dcl-view" href="${esc(v.href)}"${locale === "it" ? "" : ' hreflang="it"'}><div class="dcl-view-body"><div class="dcl-dataset-meta"><span class="dcl-accent-text">${T.crossTitle}</span><span class="dcl-tnum">${esc(String(v.period ?? "").replace("-", "–") || "—")}</span></div><h3 class="dcl-card-title is-sm"${it}>${esc(v.title)}</h3></div><span class="dcl-card-go">${T.crossGo}${mark}${icon("arrow-right")}</span></a>`).join("");
  const cards = views.datasets.map(({ dataset: d, types: list }) => {
    const name = localField(d, "name", locale);
    const theme = localField(d, "theme_name", locale);
    const href = datasetHref(d, locale);
    const italian = locale !== "it" && !href.startsWith(`/${locale}/`);
    const lang = (f) => (f.lang ? ` lang="${f.lang}"` : "");
    return `<div class="dcl-viz-row" data-dcl-item data-type="${list.join(" ")}"><h3${lang(name)}><a href="${esc(href)}"${italian ? ' hreflang="it"' : ""}>${esc(name.value)}${italian ? mark : ""}</a></h3><p><span${lang(theme)}>${esc(theme.value)}</span> · <span class="dcl-tnum">${esc(periodLabel(d.period))}</span> · ${list.map((id) => T.typeTag[id]).join(", ")}</p></div>`;
  }).join("");
  const seg = (value, label, pressed) => `<button type="button" class="dcl-seg" value="${value}" aria-pressed="${pressed}">${label}</button>`;
  const root = rootPrefix(PAGE[locale].dir);
  return `---
title: ${T.title}
head: ${JSON.stringify(`<meta name="description" content="${T.description}">`)}
---

<!-- Visualizzazioni. Testata e riquadri trasposti da
src/pages/VisualizationsPage.tsx di platform-prototype; i grafici esistenti
restano ai loro indirizzi e qui sono solo raccolti per tipo. -->

<div id="dcl-main-content" class="dcl-page dcl-visualizations">
<section class="dcl-pagehead">
<div class="dcl-container dcl-pagehead-inner">
<div class="dcl-eyebrow-text">${T.eyebrow}</div>
<h1 class="dcl-h1">${T.h1}</h1>
<p class="dcl-lead">${T.lead}</p>
</div>
</section>
<div class="dcl-container dcl-hub-body">
<section class="dcl-viz-pair">${protocols}${sectorFrame(T, V, locale, emissions, date)}</section>
${regionalFrame(V, locale, indicators, paths)}
${seriesFrame(T, V, locale, emissions, date)}
<div class="dcl-viz-unavailable">${icon("bar-chart-3")}<div><strong>${T.plannedTitle}</strong><p>${T.plannedText(indicators.length)}</p></div></div>
<section class="dcl-hub-section">
<div><h2 class="dcl-h3">${T.crossTitle}</h2><p class="dcl-card-desc">${T.crossSub}</p></div>
<div class="dcl-card-grid">${cross}</div>
</section>
<section class="dcl-hub-section" id="dcl-viz-datasets">
<div class="dcl-hub-section-head"><h2 class="dcl-h3">${T.datasetsTitle}</h2><span class="dcl-mono-muted" role="status" data-dcl-count></span></div>
<div class="dcl-seg-row" role="group" aria-label="${T.filter}" data-dcl-filter="type">${seg("all", `${T.all} (${n(total)})`, true)}${byType.map((t) => seg(t.id, `${t.label} (${n(t.count)})`, false)).join("")}</div>
<div class="dcl-viz-rows">${cards}</div>
<p class="dcl-obs-empty" data-dcl-empty hidden>${T.empty}</p>
</section>
</div>
</div>

${jsBlock([
  `import {markStale, mountFilters, mountViews} from "${root}import/observatory.js";`,
  `import {mountChoice, mountRegional} from "${root}import/viz-hub.js";`,
  `import {VIZ_TEXT} from "${root}import/viz-text.js";`,
  `const page = document.querySelector(".dcl-visualizations");`,
  `markStale(page, "${locale}");`,
  "mountViews(page);",
  `mountFilters(document.querySelector("#dcl-viz-datasets"), (shown, total) => ${T.count});`,
  `mountChoice(document.querySelector("#dcl-viz-series"));`,
  `mountRegional(document.querySelector("#dcl-viz-regional"), {T: VIZ_TEXT["${locale}"], locale: "${locale}", onRender: (root) => markStale(root, "${locale}"), indicators: ${JSON.stringify(indicators)}});`,
])}
`;
}
