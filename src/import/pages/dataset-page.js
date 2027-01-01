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
import { VALUE_LANG, VALUE_PARTS } from "./data-card.js";
import { filePrefix, jsBlock, pageText, rootPrefix } from "./page-kit.js";
import { cardNotes, cardWarnings } from "../data-card.js";
import {
  DETAIL_TEXT, anniSelezionabili, annoBlocco, avvisoAnno, bloccoLocale, dataEstesa, esc, kpiHtml, segueSelezione, serieCompleta, tabellaBlocco, testoNonDisegnati, titoloBlocco,
} from "../dataset-detail.js";
import { num } from "../format-utils.js";
import { GEOMETRIE, confiniMappa, dicituraConfini } from "../geometrie.js";
import { dict } from "../i18n/strings.js";
import { icon } from "../icons.js";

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
const GEOMETRIA = { regioni: "istat-regioni-2026", nuts3: "gisco-nuts3-2021-60m", province: "istat-province-2026" };
const PAGE = { it: { dir: "catalogo" }, en: { dir: "en/catalog" } };
const SITE = "https://explorer.dataciviclab.org";

// Tag `html` che produce stringhe: i testi della scheda (note, avvisi, confini)
// restano scritti una volta sola nei moduli condivisi.
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const toHtml = (v) => (Array.isArray(v) ? v.map(toHtml).join("") : v instanceof Raw ? v.s : v == null || v === false ? "" : esc(v));
const markup = (strings, ...values) => new Raw(strings.reduce((out, s, i) => out + s + (i < values.length ? toHtml(values[i]) : ""), ""));

/**
 * Valore nella sua lingua: `lang` se diversa da quella della pagina, e le
 * porzioni in un'altra lingua marcate a parte (VALUE_PARTS). `null` =
 * identificatore tecnico, mai marcato.
 */
export function valoreMarcato(value, base, parts, locale) {
  const wrap = (html, l, around) => (l && l !== around ? `<span lang="${l}">${html}</span>` : html);
  const inner = base ?? locale;
  let rest = String(value);
  let out = "";
  for (const [text, l] of parts ?? []) {
    const i = rest.indexOf(text);
    if (i < 0) continue;
    out += esc(rest.slice(0, i)) + wrap(esc(text), l, inner);
    rest = rest.slice(i + text.length);
  }
  return wrap(out + esc(rest), base, locale);
}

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

/** Nota sulla media UE: solo per i blocchi che la mostrano. */
const mostraMediaUe = (block) => (block.type === "series" && block.secondary_label === "Media UE") || (block.type === "kpi" && block.items.some((i) => /media UE/.test(i.label)));

/** Frame di un blocco (ChartFrame del prototipo): titolo con l'anno, viste, note, fonte e licenza. */
function frame(raw, i, ctx) {
  const { card, scelto, locale, copertura, footer, T, D } = ctx;
  const block = bloccoLocale(raw, locale);
  const id = `dcl-ds-${i}`;
  const segue = segueSelezione(raw);
  const anno = annoBlocco(raw, scelto).anno;
  const sub = [];
  if (raw.type === "map" && scelto != null) sub.push(D.annoFisso(raw.year));
  if (raw.type === "map" && copertura[i]) sub.push(D.copertura(num(copertura[i].n, locale), num(copertura[i].tot, locale), copertura[i].anno));
  if (raw.type === "map" && copertura[i]?.italia) sub.push(D.coperturaItalia(copertura[i].italia.n, copertura[i].italia.tot, copertura[i].anno));

  const note = [];
  if (block.note) note.push(`<p${L(block._it?.has("note") ? "it" : "")}>${esc(block.note)}</p>`);
  if (mostraMediaUe(raw)) note.push(`<p>${D.media}</p>`);
  if (raw.type === "series") {
    const { vuoti } = serieCompleta(raw.data);
    if (vuoti.length) note.push(`<p>${D.anniVuoti(vuoti.join(", "))}</p>`);
  }
  // Classifiche di aree NUTS 3: copertura dell'anno della mappa, l'unico per cui
  // lo snapshot contiene tutte le aree.
  const nuts3 = copertura.find((c) => c?.italia);
  if (raw.type === "ranking" && nuts3) {
    const testo = D.copertura(num(nuts3.n, locale), num(nuts3.tot, locale), nuts3.anno);
    note.push(`<p${segue ? ` data-ds-coverage-year="${nuts3.anno}"${anno === nuts3.anno ? "" : " hidden"}` : ""}>${testo}</p>`);
    note.push(`<p>${D.soloConDato}${raw.year == null ? ` ${D.aumenti}` : ""}</p>`);
  }
  if (raw.type === "map" && copertura[i]?.nonDisegnati?.totale) note.push(`<p data-ds-not-drawn>${esc(testoNonDisegnati(copertura[i].nonDisegnati, copertura[i].anno, locale))}</p>`);
  if (raw.type === "map" && raw.level === "regioni" && raw.data.some((r) => /Bolzano|Trento/.test(r.region))) note.push(`<p>${D.trentino}</p>`);

  const avviso = avvisoAnno(block, scelto, locale);
  const annoNote = segue ? `<p class="dcl-ds-yearnote" data-ds-year-note${avviso ? "" : " hidden"}>${esc(avviso)}</p>` : "";
  let body;
  if (raw.type === "kpi") body = `<div data-ds-kpi>${kpiHtml(block, scelto, locale)}</div>`;
  else {
    const table = tabellaBlocco(block, scelto, locale);
    const soloTabella = raw.type === "ranking" && raw.view !== "bars";
    body = soloTabella ? `<div data-ds-table>${table}</div>` : [
      `<div class="dcl-ds-tabs" role="tablist" aria-label="${D.vista}" hidden><button type="button" role="tab" id="${id}-tc" aria-controls="${id}-c" aria-selected="false">${D.grafico}</button><button type="button" role="tab" id="${id}-tt" aria-controls="${id}-t" aria-selected="true">${D.tabella}</button></div>`,
      `<div role="tabpanel" id="${id}-c" aria-labelledby="${id}-tc" hidden><div data-ds-chart></div>${raw.type === "series" && raw.secondary_label === "Media UE" ? `<p class="dcl-mono-11">${esc(block.secondary_label)} · ${D.mediaBreve}</p>` : ""}</div>`,
      `<div role="tabpanel" id="${id}-t" aria-labelledby="${id}-tt" data-ds-table>${table}</div>`,
    ].join("");
  }
  return `<section class="dcl-ds-frame" data-ds-block="${i}"><div class="dcl-ds-frame-head"><div><h2 id="${id}" data-ds-title${L(block._it?.has("title") ? "it" : "")}>${esc(titoloBlocco(block, scelto, locale))}</h2>${sub.map((s) => `<p>${esc(s)}</p>`).join("")}</div><span class="dcl-mono-11">${T.pipelineRun} ${dataEstesa(card.run?.finished_at, locale)}</span></div><div class="dcl-ds-frame-body">${annoNote}${body}${note.length ? `<div class="dcl-ds-notes">${note.join("")}</div>` : ""}</div>${footer}</section>`;
}

/**
 * Markdown della pagina di un dataset.
 * @param {"it"|"en"} locale
 * @param {{card, dataset, related, snapshotAt, copertura}} data — vedi scripts/dataset-page-data.mjs
 */
export function renderDatasetPage(locale, data) {
  const T = pageText(TEXT, locale, "Pagina del dataset");
  const D = DETAIL_TEXT[locale];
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
  const licenceHtml = card.license ? `${valoreMarcato(card.license, valueLang(card, "license"), VALUE_PARTS[card.slug]?.license, locale)} ${T.declared}` : T.notDeclared;
  const sourceHtml = card.source ? valoreMarcato(card.source, valueLang(card, "source"), VALUE_PARTS[card.slug]?.source, locale) : esc(card.source_id || "—");
  const sourceLink = card.source_url ? `<a class="dcl-inline-link is-underline" href="${esc(card.source_url)}">${sourceHtml}</a>` : sourceHtml;

  const anni = anniSelezionabili(blocks);
  const scelto = anni.length > 1 ? anni[0] : null;
  const footer = `<div class="dcl-ds-frame-foot"><span>${T.source}: <strong>${sourceHtml}</strong></span><span aria-hidden="true">·</span><span>${T.license}: <strong>${licenceHtml}</strong></span></div>`;
  const ctx = { card, scelto, locale, copertura, footer, T, D };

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
    `<div class="dcl-pagehead-top is-end"><span class="dcl-badge is-icon">${icon("database")}<span>${F.badge} · <span data-field="card.registry_source">${esc(card.registry_source)}</span></span></span></div>`,
    `<div class="dcl-frame-head"><div class="dcl-frame-meta">${card.theme ? `<a class="is-accent" href="${locale === "en" ? "/en/themes/" : "/temi/"}${esc(card.theme)}"${L(theme.lang)}>${esc(theme.text || card.theme)}</a>` : `<span class="is-accent">${F.noTheme}</span>`}<span aria-hidden="true">·</span><span>${esc(card.url_slug)}</span><span aria-hidden="true">·</span><span class="is-strong">${periodo}</span></div>`,
    `<h1 class="dcl-h1"${L(name.lang)}>${esc(name.text)}</h1>`,
    lead.text ? `<p class="dcl-lead"${L(lead.lang)}>${esc(lead.text)}</p>` : "",
    intro.text ? `<p class="dcl-lead"${L(intro.lang)}>${esc(intro.text)}</p>` : "",
    tags.length ? `<div class="dcl-frame-tags"${locale === "en" ? ' lang="it"' : ""}>${tags.map((t) => `<span>#${esc(t)}</span>`).join("")}</div>` : "",
    `</div></div></section>`,
    `<div class="dcl-container dcl-frame">`,
    `<div class="dcl-frame-notice">${icon("triangle-alert")}<div><div class="dcl-frame-notice-title">${licence.title}</div><p>${esc(licence.text)}</p></div>${card.source_url ? `<a class="dcl-ds-source" href="${esc(card.source_url)}">${icon("external-link")}<span>${T.source}: ${sourceHtml}</span></a>` : ""}</div>`,
    warnings,
    `<div class="dcl-frame-grid"><div class="dcl-ds-main">`,
    scelto != null ? `<div class="dcl-ds-toolbar"><label for="dcl-ds-year">${D.selettore}</label><select id="dcl-ds-year" data-ds-year aria-describedby="dcl-ds-year-help" autocomplete="off" disabled>${anni.map((a) => `<option value="${a}"${a === scelto ? " selected" : ""}>${a}</option>`).join("")}</select><p id="dcl-ds-year-help">${D.selettoreNota}</p><p class="dcl-ds-live" role="status" data-ds-live></p></div>` : "",
    ...blocks.map((b, i) => frame(b, i, ctx)),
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
  const geoImports = [];
  if (livelli.includes("regioni")) geoImports.push("loadItalianRegions");
  if (livelli.includes("province")) geoImports.push("loadItalianProvinces");
  return jsBlock([
    `import { mountCitation, mountDatasetDetail } from "${root}import/dataset-detail.js";`,
    ...(geoImports.length ? [`import { ${geoImports.join(", ")} } from "${root}import/geo-utils.js";`] : []),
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
    ...(livelli.includes("province") ? [
      `geometrie.province = "${GEOMETRIA.province}";`,
      `Object.assign(geo, await loadItalianProvinces(await FileAttachment("${file("province")}").json()));`,
    ] : []),
    `mountDatasetDetail({ card, geo, plot, d3, html, locale: "${locale}" });`,
  ]);
}

/** Solo il codice, con tutte le geometrie: lo legge il controllo CI delle geometrie. */
export function renderDatasetScriptPage(locale = "it") {
  return datasetScript(locale, Object.keys(GEOMETRIA), "slug");
}
