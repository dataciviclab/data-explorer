/**
 * dataset-page.js — template della pagina unificata del dataset
 * (`/catalogo/:slug`, `/en/catalog/:slug`; F1 lotto 1), una struttura per le
 * due lingue.
 *
 * Trasposizione di DatasetDetailPage.tsx (platform-prototype): testata, banner
 * della licenza, colonna dei contenuti 8/12 e colonna laterale 4/12 da 1024 px.
 * Differenze volute: testi della licenza di LIC/R8, download sospeso, console
 * SQL sostituita dal collegamento allo strumento esterno, quattro date al posto
 * di «Aggiornamento», titoli di sezione h2, esito della copia sempre vero.
 *
 * Tutto ciò che non è un grafico è HTML statico, dai dati dello snapshot che
 * `scripts/dataset-page-data.mjs` legge al build. `data-field` dice da quale
 * campo viene ogni valore.
 */
import { filePrefix, jsBlock, pageText, rootPrefix } from "./page-kit.js";
import { cardNotes, cardWarnings } from "../data-card.js";
import { VALUE_LANG, corniciBlocchi, provenienza, valoreMarcato } from "../block-frame.js";
import { dataEstesa, esc } from "../dataset-detail.js";
import { num } from "../format-utils.js";
import { GEOMETRIE, confiniMappa, dicituraConfini } from "../geometrie.js";
import { dict } from "../i18n/strings.js";
import { icon } from "../icons.js";
import { noticeAttrs, noticeClose } from "../licence-notice.js";

export { valoreMarcato };

export const TEXT = {
  it: {
    notesPrep: "Scheda in preparazione.",
    pipelineRun: "Pipeline eseguita il",
    dataPeriod: "Periodo dei dati",
    snapshot: "Snapshot del sito",
    accessed: "Consultato il",
    schema: (n) => `Schema delle colonne (${n})`,
    schemaNote: "Le descrizioni sono quelle dichiarate nei metadati del dataset; quelle mancanti non vengono dedotte.",
    nonIndicato: "non indicato", // solo per lettori di schermo
    th: ["Colonna", "Tipo SQL", "Ruolo analitico", "Tipo semantico", "Descrizione"],
    method: "Fonte e metodo",
    source: "Fonte",
    sourceId: "Identificativo della fonte",
    pipeline: "Pipeline",
    marts: "Mart della scheda",
    rows: "Righe clean",
    license: "Licenza",
    declared: "(dichiarata, non verificata)",
    notDeclared: "non dichiarata",
    limits: "Limiti",
    sql: "Query SQL — strumento esterno",
    sqlNote: "Potrebbe essere necessario accedere. Seleziona manualmente il dataset.",
    download: "Scarica i dati",
    parquet: "Parquet clean: download non disponibile (licenza e percorso da verificare)",
    cite: "Come citare questo dataset",
    citeSource: "Fonte originale",
    citeCatalog: "Catalogo",
    copy: "Copia",
    copied: "Copiato",
    copyFailed: "Copia non riuscita: seleziona il testo",
    newTab: "",
    valuesNote: "",
  },
  en: {
    notesPrep: "Dataset sheet in preparation.",
    pipelineRun: "Pipeline run on",
    dataPeriod: "Data period",
    snapshot: "Site snapshot",
    accessed: "Accessed on",
    schema: (n) => `Column schema (${n})`,
    schemaNote: "Descriptions are those declared in the dataset's metadata; missing descriptions are not inferred.",
    nonIndicato: "not specified",
    th: ["Column", "SQL type", "Analytical role", "Semantic type", "Description"],
    method: "Source and method",
    source: "Source",
    sourceId: "Source identifier",
    pipeline: "Pipeline",
    marts: "Data marts used by this sheet",
    rows: "Rows in the clean dataset",
    license: "Licence",
    declared: "(declared, not verified)",
    notDeclared: "not declared",
    limits: "Limitations",
    sql: "SQL queries — external tool",
    sqlNote: "Sign-in may be required. Select the dataset manually.",
    download: "Download data",
    parquet: "Clean Parquet: download not available (licence and path to be verified)",
    cite: "How to cite this dataset",
    citeSource: "Original source",
    citeCatalog: "Catalogue",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Copy failed: select the text",
    valuesNote: "Data values and column descriptions are shown in their original language.",
  },
};

// Geometria di ogni livello delle mappe: id di `geometrie.js`.
const GEOMETRIA = { regioni: "istat-regioni-2026", nuts3: "gisco-nuts3-2021-60m" };
const PAGE = { it: { dir: "catalogo" }, en: { dir: "en/catalog" } };
const SITE = "https://explorer.dataciviclab.org";

// Tag `html` che produce stringhe: i testi della scheda (note, avvisi, confini)
// restano scritti una volta sola nei moduli condivisi.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const toHtml = (v) => (Array.isArray(v) ? v.map(toHtml).join("") : v instanceof Raw ? v.s : v == null || v === false ? "" : esc(v));
const markup = (strings, ...values) => new Raw(strings.reduce((out, s, i) => out + s + (i < values.length ? toHtml(values[i]) : ""), ""));

/** Lingua dichiarata di un campo della scheda; senza voce il build si ferma. */
function valueLang(card, field) {
  const entry = VALUE_LANG[card.slug];
  if (!entry || !Object.hasOwn(entry, field)) throw new Error(`${card.slug}.${field}: lingua non dichiarata in VALUE_LANG`);
  return entry[field];
}

/**
 * Campo editoriale: la versione della lingua della pagina, altrimenti
 * l'italiano marcato. Testo uguale nei due campi = originale inglese (D-G):
 * nella pagina italiana si marca `lang="en"`.
 */
function campo(obj, key, locale) {
  const it = obj[key] || "";
  const en = obj[`${key}_en`] || "";
  if (locale === "it") return { text: it, lang: it && it === en ? "en" : "" };
  return en ? { text: en, lang: "" } : { text: it, lang: it ? "it" : "" };
}
const L = (lang) => (lang ? ` lang="${lang}"` : "");

/**
 * Markdown della pagina di un dataset.
 * @param {"it"|"en"} locale
 * @param {{card, dataset, related, snapshotAt, copertura}} data — vedi scripts/dataset-page-data.mjs
 */
export function renderDatasetPage(locale, data) {
  const T = pageText(TEXT, locale, "Pagina del dataset");
  const F = dict(locale).datasetFrame;
  const { card, dataset, related, snapshotAt, copertura } = data;
  const blocks = card.blocks || [];
  const periodo = `${card.period.start}–${card.period.end}`;
  const name = campo(card, "name", locale);
  const lead = campo(card, "description", locale);
  const intro = campo(card, "intro", locale);
  const theme = campo(card, "theme_name", locale);

  // Licenza: un solo stato e un solo valore per banner, metadati, metodo e citazione (LIC/R8).
  const licence = F.licence[card.license ? "declared" : "notDeclared"];
  valueLang(card, "source");
  if (card.license) valueLang(card, "license");
  const prov = provenienza(card, locale);
  const { fonte: sourceHtml, fonteLink: sourceLink, licenza: licenceHtml } = prov;

  const livelli = [...new Set(blocks.filter((b) => b.type === "map").map((b) => b.level || "regioni"))];
  const geometrie = Object.fromEntries(livelli.map((l) => [l, GEOMETRIA[l]]));
  const confini = [
    ...confiniMappa(geometrie, locale, markup),
    ...Object.values(geometrie).map((id) => dicituraConfini(id, locale)).filter(Boolean).map((t) => markup`<li>${t}</li>`),
  ];

  const row = (label, value, field, mono) => `<div><dt>${label}</dt><dd${mono ? ' class="is-mono"' : ""} data-field="${field}">${value}</dd></div>`;
  const run = dataEstesa(card.run?.finished_at, locale) || "—";
  const snap = dataEstesa(snapshotAt, locale) || "—";
  const url = `${SITE}/${PAGE[locale].dir}/${card.url_slug}`;

  const tags = (dataset.tags || []).slice(0, 6);
  const warnings = card.warnings?.length ? `<div class="dcl-ds-prep"><strong>${T.notesPrep}</strong> ${locale === "it" ? esc(card.warnings.join(" ")) : toHtml(cardWarnings(card, markup))}</div>` : "";
  const noteLimiti = card.notes?.length ? `<h3>${T.limits}</h3><ul class="dcl-ds-list">${locale === "it" ? card.notes.map((n) => `<li>${esc(n)}</li>`).join("") : toHtml(cardNotes(card, markup))}</ul>` : "";

  const body = [
    `<div id="dcl-main-content" class="dcl-page dcl-ds">`,
    `<section class="dcl-pagehead"><div class="dcl-container dcl-pagehead-inner">`,
    `<div class="dcl-frame-head"><div class="dcl-frame-meta">${card.theme ? `<a class="is-accent" href="${locale === "en" ? "/en/themes/" : "/temi/"}${esc(card.theme)}"${L(theme.lang)}>${esc(theme.text || card.theme)}</a>` : `<span class="is-accent">${F.noTheme}</span>`}<span aria-hidden="true">·</span><span>${esc(card.url_slug)}</span><span aria-hidden="true">·</span><span class="is-strong">${periodo}</span></div>`,
    `<h1 class="dcl-h1"${L(name.lang)}>${esc(name.text)}</h1>`,
    lead.text ? `<p class="dcl-lead"${L(lead.lang)}>${esc(lead.text)}</p>` : "",
    intro.text ? `<p class="dcl-lead"${L(intro.lang)}>${esc(intro.text)}</p>` : "",
    tags.length ? `<div class="dcl-frame-tags"${locale === "en" ? ' lang="it"' : ""}>${tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>` : "",
    `</div></div></section>`,
    `<div class="dcl-container dcl-frame">`,
    `<div class="dcl-frame-notice"${noticeAttrs(esc(card.url_slug), card.license)}>${icon("file-warning")}<div><div class="dcl-frame-notice-title">${icon("file-warning")}<span>${licence.title}</span></div><p>${esc(licence.text)}</p></div>${card.source_url ? `<a class="dcl-ds-source" href="${esc(card.source_url)}">${icon("radio")}<span>${T.source}: ${sourceHtml}</span></a>` : ""}${noticeClose(locale)}</div>`,
    warnings,
    `<div class="dcl-frame-grid"><div class="dcl-ds-main">`,
    ...corniciBlocchi(card, { locale, copertura, geometrie, prov }),
    `<section class="dcl-ds-frame"><div class="dcl-ds-frame-head"><h2 id="dcl-ds-method">${T.method}</h2></div><div class="dcl-ds-frame-body"><dl class="dcl-meta-list dcl-ds-method">`,
    row(T.source, sourceLink, "card.source"),
    card.source_id ? row(T.sourceId, esc(card.source_id), "card.source_id", true) : "",
    row(T.license, licenceHtml, "card.license"),
    row(T.dataPeriod, periodo, "card.period", true),
    row(T.pipelineRun, run, "card.run.finished_at"),
    row(T.snapshot, snap, "index.generated_at"),
    row(T.rows, card.rows_clean ? num(card.rows_clean, locale) : "—", "card.rows_clean", true),
    row(T.marts, (card.marts || []).map((m) => `<code>${esc(m)}</code>`).join(" ") || "—", "card.marts"),
    row(T.pipeline, card.links.pipeline ? `<a class="dcl-inline-link is-underline" href="${esc(card.links.pipeline)}">${esc(card.registry_source)}</a>` : "—", "card.links.pipeline"),
    `</dl>`,
    confini.length ? `<ul class="dcl-ds-list" data-field="geometrie.js">${toHtml(confini)}</ul>` : "",
    noteLimiti,
    `</div></section>`,
    `<section class="dcl-ds-frame"><div class="dcl-ds-frame-head"><h2 id="dcl-ds-schema">${T.schema(card.dictionary.length)}</h2><span class="dcl-mono-11">${esc(card.slug)}</span></div>`,
    `<div class="dcl-table-scroll dcl-ds-schema" tabindex="-1" role="region" aria-labelledby="dcl-ds-schema"><table class="dcl-table"><caption tabindex="0"><span class="dcl-sr-only">${T.schema(card.dictionary.length)}</span></caption><thead><tr>${T.th.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>`,
    ...card.dictionary.map((c) => `<tr><th scope="row" class="dcl-mono">${esc(c.name)}</th><td class="dcl-mono">${esc(c.type)}</td><td>${c.role ? `<span class="dcl-ds-role${c.role === "metric" ? " is-metric" : ""}">${esc(c.role)}</span>` : `<span class="dcl-sr-only">${T.nonIndicato}</span>`}</td><td>${c.semantic_type ? esc(c.semantic_type) : `<span class="dcl-sr-only">${T.nonIndicato}</span>`}</td><td${c.description && locale === "en" ? ' lang="it"' : ""}>${esc(c.description || "—")}</td></tr>`),
    `</tbody></table></div><div class="dcl-ds-frame-foot"><span>${T.schemaNote}${T.valuesNote ? ` ${T.valuesNote}` : ""}</span></div></section>`,
    `<section class="dcl-ds-frame"><div class="dcl-ds-frame-head"><h2 id="dcl-ds-sql">${T.sql}</h2></div><div class="dcl-ds-frame-body"><p class="dcl-text-xs"><a class="dcl-inline-link is-underline" href="${esc(card.links.query)}">${T.sql}</a>. ${T.sqlNote}</p></div></section>`,
    `</div>`,
    `<aside class="dcl-inst-aside" aria-label="${dict(locale).frame.metadata}">`,
    `<div class="dcl-aside-card is-pending"><h2 class="dcl-aside-h">${T.download}</h2><p class="dcl-aside-text">${F.pendingText}</p><p class="dcl-aside-text">${T.parquet}</p></div>`,
    `<div class="dcl-aside-card"><h2 class="dcl-aside-h">${dict(locale).frame.metadata}</h2><dl class="dcl-meta-list">`,
    row("Slug", esc(card.url_slug), "card.url_slug", true),
    row(F.source, sourceHtml, "card.source"),
    row(F.status, card.published ? F.published : F.incubating, "card.published"),
    row(F.license, licenceHtml, "card.license"),
    row(T.dataPeriod, periodo, "card.period", true),
    row(T.pipelineRun, run, "card.run.finished_at"),
    row(T.snapshot, snap, "index.generated_at"),
    `</dl></div>`,
    `<div class="dcl-aside-card" data-ds-cite data-accessed="${T.accessed}" data-copied="${T.copied}" data-failed="${T.copyFailed}"><div class="dcl-preview-head"><h2 class="dcl-aside-h">${T.cite}</h2><button type="button" class="dcl-copy" hidden>${icon("copy")}<span>${T.copy}</span></button></div>`,
    `<p class="dcl-ds-cite" data-ds-cite-text>DataCivicLab (${String(snapshotAt || "").slice(0, 4)}). <span${L(name.lang)}>${esc(name.text)}</span> [${esc(card.slug)}]. ${T.citeSource}: ${sourceHtml}. ${T.citeCatalog}: ${esc(card.registry_source)}, ${esc(url)}. ${T.license}: ${licenceHtml}. ${T.dataPeriod}: ${periodo}. ${T.pipelineRun} ${run}. ${T.snapshot}: ${snap}.</p><p class="dcl-ds-live" role="status"></p></div>`,
    related.length ? `<div class="dcl-aside-card"><h2 class="dcl-aside-h">${F.listTitle}</h2><div class="dcl-aside-links">${related.map((r) => `<a class="dcl-rel" href="${esc(r.href)}"${r.hreflang ? ` hreflang="${r.hreflang}"` : ""}><span class="dcl-rel-text"><span class="dcl-rel-name"${L(r.titleLang)}>${esc(r.title)}</span><span class="dcl-rel-sub">${esc(r.sub)}</span></span>${icon("arrow-right")}</a>`).join("")}</div></div>` : "",
    `</aside></div></div></div>`,
  ].filter(Boolean).join("\n").replaceAll("${", "&#36;{");

  return `---
title: ${JSON.stringify(name.text)}
toc: false
---

${body}

${datasetScript(locale, livelli, card.url_slug)}
`;
}

/** Codice della pagina: dati, geometrie con la loro provenienza, grafici e citazione. */
function datasetScript(locale, livelli, slug) {
  const root = rootPrefix(PAGE[locale].dir);
  const files = filePrefix(PAGE[locale].dir);
  const file = (l) => `${files}data/${GEOMETRIE[GEOMETRIA[l]].file}`;
  return jsBlock([
    `import { mountCitation, mountDatasetDetail } from "${root}import/dataset-detail.js";`,
    ...(livelli.includes("regioni") ? [`import { loadItalianRegions } from "${root}import/geo-utils.js";`] : []),
    `const cards = await FileAttachment("${files}data/cards.json").json();`,
    `const card = cards[${JSON.stringify(slug)}];`,
    `mountCitation({ locale: "${locale}" });`,
    `const plot = await import("npm:@observablehq/plot");`,
    // `geometrie`: provenienza dei confini, un id di geometrie.js per livello.
    `const geometrie = {};`,
    `const geo = { geometrie };`,
    ...(livelli.includes("regioni") ? [
      `geometrie.regioni = "${GEOMETRIA.regioni}";`,
      `Object.assign(geo, await loadItalianRegions(await FileAttachment("${file("regioni")}").json()));`,
    ] : []),
    ...(livelli.includes("nuts3") ? [
      `geometrie.nuts3 = "${GEOMETRIA.nuts3}";`,
      `geo.nuts3 = await FileAttachment("${file("nuts3")}").json();`,
    ] : []),
    `mountDatasetDetail({ card, geo, plot, d3, html, locale: "${locale}" });`,
  ]);
}

/** Solo il codice, con tutte le geometrie: lo legge il controllo CI delle geometrie. */
export function renderDatasetScriptPage(locale = "it") {
  return datasetScript(locale, Object.keys(GEOMETRIA), "slug");
}
