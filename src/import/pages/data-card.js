/**
 * data-card.js — template della pagina scheda dataset (`/schede/:slug`, poi
 * `/en/data-cards/:slug`).
 *
 * Una sola struttura per le due lingue (U-05 lotto 3, B2.2): l'italiano è il
 * Markdown pubblicato di `src/schede/[slug].md`, riprodotto byte per byte;
 * l'inglese cambia i testi dell'interfaccia (G3, 16/12/2026), i formati en-GB,
 * i percorsi e i campi editoriali (`*_en` di `cards.json`, altrimenti
 * l'italiano con `lang="it"`, D-G). I grafici restano quelli dei blocchi.
 */

import { GEOMETRIE } from "../geometrie.js";
import { filePrefix, jsBlock, pageText, rootPrefix } from "./page-kit.js";

/**
 * Lingua effettiva di fonte e licenza delle schede pubblicate (FU-U05-LANG-ENTE),
 * per slug DI. Il registro non la dichiara e il suo contratto non cambia: qui
 * si registra per ogni scheda: "it" o "en" = lingua prevalente del valore; null =
 * identificatore tecnico senza lingua (es. codice di licenza). La licenza si
 * registra solo se la scheda la dichiara.
 * Una scheda senza voce fa fallire i test: nessuna lingua predefinita silenziosa.
 */
export const VALUE_LANG = {
  eurostat_crime_nuts3: { source: "en", license: "en" },
  anac_bandi_gara: { source: "it", license: null },
  bdap_entrate_stato: { source: "it" },
  istat_pil_territoriale: { source: "it", license: null },
  ade_cinque_per_mille: { source: "it" },
  ispra_emissioni_ghg: { source: "it" },
  terna_elettricita_per_fonte: { source: "it" },
  terna_capacita_rinnovabile: { source: "it" },
  consip_consumi_convenzione: { source: "it" },
  istat_housing_crowding: { source: "it" },
  elezioni_europee: { source: "it" },
  elezioni_comunali: { source: "it" },
  elezioni_politiche: { source: "it" },
  elezioni_regionali: { source: "it" },
  pnrr_gare: { source: "it" },
};

/**
 * Porzioni in un'altra lingua dentro un valore, per slug DI e campo:
 * `[testo, lingua]`. I test verificano che la porzione sia davvero nel valore.
 */
export const VALUE_PARTS = {
  eurostat_crime_nuts3: { license: [["Decisione 2011/833/UE", "it"]] },
};

/** Voci diverse da "it", l'assunzione della scheda inglese pubblicata: le sole scritte nella pagina. */
const NOT_ITALIAN = Object.fromEntries(
  Object.entries(VALUE_LANG)
    .map(([slug, fields]) => [slug, Object.fromEntries(Object.entries(fields).filter(([, lang]) => lang !== "it"))])
    .filter(([, fields]) => Object.keys(fields).length),
);

const IT = {
  title: '"Scheda dataset"',
  extraImport: "",
  stage: 'const stageLabel = card.published ? "Pubblicato" : "In incubazione";',
  fmt: [
    "const fmt = (value, format) => {",
    '  if (value == null) return "—";',
    '  if (format === "euroCompact") return euroCompact(value);',
    '  if (format === "mlnEur") return `${num(value)} mln €`;',
    '  if (format === "pct") return pct(value);',
    '  if (format === "deltaPct") return `${value >= 0 ? "+" : ""}${numFix(value, 1)}%`;',
    "  return num(value);",
    "};",
  ].join("\n"),
  h1: "${card.name}",
  context: [
    "display(html`<p style=\"margin-top:-0.4rem; color:var(--theme-foreground-muted)\">",
    '  ${stageLabel}${card.theme ? html` · <a href="/temi/${card.theme}">${card.theme_name || card.theme}</a>` : card.category ? ` · ${card.category}` : ""}${card.registry_source ? ` · ${card.registry_source}` : ""}${card.source_id ? ` · fonte ${card.source_id}` : ""}',
    "</p>`);",
  ].join("\n"),
  description: 'if (card.description) display(html`<p style="font-size:1.05rem; line-height:1.6">${card.description}</p>`);',
  intro: 'if (card.intro) display(html`<p style="line-height:1.6">${card.intro}</p>`);',
  warnings: [
    'if ((card.warnings || []).length) display(html`<div class="note" style="border-left:3px solid #d95f0e; padding:0.6rem 0.9rem; background:var(--theme-background-alt); border-radius:0 8px 8px 0;">',
    '  <strong>Scheda in preparazione.</strong> ${(card.warnings || []).join(" ")}',
    "</div>`);",
  ].join("\n"),
  valuesNote: "",
  yearLabel: "Anno",
  blocksCtx: "{ html, plot, width, fmt, geo, d3, anno }",
  columnsTitle: "Colonne del dataset clean",
  columnsNote: "Le descrizioni sono quelle dichiarate nei metadati del dataset; quelle mancanti non vengono dedotte.",
  th: "<th>Colonna</th><th>Tipo</th><th>Ruolo</th><th>Tipo semantico</th><th>Descrizione</th>",
  descCell: '<td>${c.description || "—"}</td>',
  columnsCount: "${(card.dictionary || []).length} colonne in totale (prime 20 mostrate).",
  provenanceTitle: "Provenienza e dati",
  rows: "Righe clean",
  rowsValue: "num(card.rows_clean)",
  period: "Periodo dichiarato",
  lastRun: "Ultima esecuzione",
  marts: "Mart della scheda",
  source: "Fonte",
  license: "Licenza",
  licenseNone: "non dichiarata",
  licenseDeclared: "(dichiarata, non verificata)",
  sourceValue: '${card.source_url ? html`<a href="${card.source_url}">${card.source || card.source_id}</a>` : (card.source || card.source_id || "—")}',
  parquet: "Parquet clean",
  parquetUnavailable: "download non disponibile (licenza e percorso da verificare)",
  queryLink: "Query SQL — strumento esterno",
  queryNote: "Potrebbe essere necessario accedere. Seleziona manualmente il dataset.",
  limits: 'if ((card.notes || []).length) display(html`<h2>Limiti</h2><ul>${(card.notes || []).map((note) => html`<li>${note}</li>`)}</ul>`);',
};

// Testi inglesi rivisti da Matteo (G3, 16/12/2026; U05_LOTTO3_B2_TESTI_EN.md §6).
const EN = {
  title: '"Dataset sheet"',
  extraImport: '\nimport { cardField, cardNotes, cardWarnings } from "../../import/data-card.js";',
  stage: 'const stageLabel = card.published ? "Published" : "Incubating";',
  fmt: [
    "const fmt = (value, format) => {",
    '  if (value == null) return "—";',
    '  if (format === "euroCompact") return euroCompact(value, "en");',
    '  if (format === "mlnEur") return `€${num(value, "en")} m`;',
    '  if (format === "pct") return pct(value, 1, "en");',
    '  if (format === "deltaPct") return `${value >= 0 ? "+" : ""}${numFix(value, 1, "en")}%`;',
    '  return num(value, "en");',
    "};",
  ].join("\n"),
  h1: '${cardField(card, "name", html)}',
  context: [
    "display(html`<p style=\"margin-top:-0.4rem; color:var(--theme-foreground-muted)\">",
    '  ${stageLabel}${card.theme ? html` · <a href="/en/themes/${card.theme}">${cardField(card, "theme_name", html) || card.theme}</a>` : card.category ? html` · <span lang="it">${card.category}</span>` : ""}${card.registry_source ? ` · ${card.registry_source}` : ""}${card.source_id ? ` · source ${card.source_id}` : ""}',
    "</p>`);",
  ].join("\n"),
  description: 'if (card.description_en || card.description) display(html`<p style="font-size:1.05rem; line-height:1.6">${cardField(card, "description", html)}</p>`);',
  intro: 'if (card.intro_en || card.intro) display(html`<p style="line-height:1.6">${cardField(card, "intro", html)}</p>`);',
  warnings: [
    'if ((card.warnings || []).length) display(html`<div class="note" style="border-left:3px solid #d95f0e; padding:0.6rem 0.9rem; background:var(--theme-background-alt); border-radius:0 8px 8px 0;">',
    "  <strong>Dataset sheet in preparation.</strong> ${cardWarnings(card, html)}",
    "</div>`);",
  ].join("\n"),
  // P2: i valori dei dati e le descrizioni delle colonne restano nella lingua originale.
  valuesNote: '\n\n```js\ndisplay(html`<p style="opacity:0.75; font-size:0.92rem">Data values and column descriptions are shown in their original language.</p>`);\n```',
  yearLabel: "Year",
  blocksCtx: '{ html, plot, width, fmt, geo, d3, anno, locale: "en" }',
  columnsTitle: "Clean dataset columns",
  columnsNote: "Descriptions are those declared in the dataset's metadata; missing descriptions are not inferred.",
  th: "<th>Column</th><th>Type</th><th>Role</th><th>Semantic type</th><th>Description</th>",
  descCell: '<td>${c.description ? html`<span lang="it">${c.description}</span>` : "—"}</td>',
  columnsCount: "${(card.dictionary || []).length} columns in total (first 20 shown).",
  provenanceTitle: "Provenance and data",
  rows: "Rows in the clean dataset",
  rowsValue: 'num(card.rows_clean, "en")',
  period: "Declared period",
  lastRun: "Last run",
  marts: "Data marts used by this sheet",
  source: "Source",
  license: "Licence",
  licenseNone: "not declared",
  licenseDeclared: "(declared, not verified)",
  parquet: "Clean Parquet",
  parquetUnavailable: "download not available (licence and path to be verified)",
  queryLink: "SQL queries — external tool",
  queryNote: "Sign-in may be required. Select the dataset manually.",
  limits: 'if ((card.notes || []).length) display(html`<h2>Limitations</h2><ul>${cardNotes(card, html)}</ul>`);',
};

// Riga della licenza: in italiano il valore com'è, in inglese marcato come
// valore originale (FU-U05-LANG-ENTE). Le diciture restano quelle di LIC/R8.
IT.licenseValue = `\${card.license ? \`\${card.license} ${IT.licenseDeclared}\` : "${IT.licenseNone}"}`;
// In inglese nome della fonte e licenza restano nella loro lingua effettiva:
// italiano marcato `lang="it"` (default per i valori del registro), inglese
// senza marcatura, identificatori tecnici (source_id, codici di licenza) mai
// marcati. Fonte: VALUE_LANG, per slug DI della scheda.
const valueLang = (field) => `((m) => m && Object.hasOwn(m, "${field}") ? m.${field} : "it")((${JSON.stringify(NOT_ITALIAN)})[card.slug])`;
EN.sourceValue = `\${((lang) => { const name = card.source ? html\`<span lang=\${lang === "it" ? "it" : null}>\${card.source}</span>\` : card.source_id || "—"; return card.source_url ? html\`<a href="\${card.source_url}">\${name}</a>\` : name; })(${valueLang("source")})}`;
EN.licenseValue = `\${card.license ? html\`<span lang=\${${valueLang("license")} === "it" ? "it" : null}>\${card.license}</span> ${EN.licenseDeclared}\` : "${EN.licenseNone}"}`;

export const TEXT = { it: IT, en: EN };

// Geometria di ogni livello delle mappe: id di `geometrie.js`, da cui vengono
// il file caricato, l'avviso sotto la mappa e la voce «Confini della mappa».
const GEOMETRIA = { regioni: "istat-regioni-2026", nuts3: "gisco-nuts3-2021-60m", province: "istat-province-2026" };
const fileGeometria = (livello) => GEOMETRIE[GEOMETRIA[livello]].file;

const PAGE = { it: { dir: "schede" }, en: { dir: "en/data-cards" } };

/** Markdown della pagina scheda nella lingua richiesta (uguale per ogni slug). */
export function renderDataCardPage(locale = "it") {
  const T = pageText(TEXT, locale, "Scheda dataset");
  const P = PAGE[locale] ?? PAGE.it;
  const root = rootPrefix(P.dir);
  const files = filePrefix(P.dir);
  return `---
title: ${T.title}
toc: false
---

${jsBlock([
  `import { num, euroCompact, pct, numFix } from "${root}import/format-utils.js";`,
  `import { loadItalianRegions, loadItalianProvinces } from "${root}import/geo-utils.js";`,
  `import { renderBlocks } from "${root}import/blocks.js";`,
  `import { confiniMappa } from "${root}import/geometrie.js";${T.extraImport}`,
])}

\`\`\`js
// Un solo file statico per tutte le schede: il build non interroga GCS.
const cards = await FileAttachment("${files}data/cards.json").json();
const slug = observable.params.slug;
const card = cards[slug];
if (!card) throw new Error(\`Scheda non trovata: \${slug}\`);

${T.stage}
${T.fmt}
\`\`\`

# ${T.h1}

\`\`\`js
${T.context}
\`\`\`

\`\`\`js
${T.description}
\`\`\`

\`\`\`js
${T.intro}
\`\`\`

\`\`\`js
${T.warnings}
\`\`\`${T.valuesNote}

\`\`\`js
const plot = await import("npm:@observablehq/plot");
\`\`\`

\`\`\`js
// La geometria si carica solo se la scheda ha una mappa, e solo quella che serve.
// \`geometrie\`: provenienza dei confini, un id di geometrie.js per livello.
const mappe = (card.blocks || []).filter((block) => block.type === "map");
const geometrie = {};
let geo = null;
if (mappe.some((block) => (block.level || "regioni") === "regioni")) {
  geometrie.regioni = "${GEOMETRIA.regioni}";
  const topo = await FileAttachment("${files}data/${fileGeometria("regioni")}").json();
  geo = { ...(await loadItalianRegions(topo)), geometrie };
}
if (mappe.some((block) => block.level === "nuts3")) {
  geometrie.nuts3 = "${GEOMETRIA.nuts3}";
  const nuts3 = await FileAttachment("${files}data/${fileGeometria("nuts3")}").json();
  geo = { ...(geo || {}), nuts3, geometrie };
}
if (mappe.some((block) => block.level === "province")) {
  geometrie.province = "${GEOMETRIA.province}";
  const topo = await FileAttachment("${files}data/${fileGeometria("province")}").json();
  geo = { ...(geo || {}), ...(await loadItalianProvinces(topo)), geometrie };
}
\`\`\`

\`\`\`js
// Anni disponibili nella scheda: dalle serie e dalle classifiche già calcolate.
const anni = [
  ...new Set(
    (card.blocks || []).flatMap((b) => {
      if (b.type === "series") return (b.data || []).map((p) => p.x);
      if (b.type === "ranking") return (b.data || []).map((r) => r.year);
      return [];
    })
  ),
].filter((a) => Number.isInteger(a)).sort((a, b) => b - a);
// Default sull'anno delle classifiche: una serie può arrivare più avanti
// (2025) di una classifica (2024), e partire dall'anno sbagliato mostra
// «nessun dato» invece della scheda.
const anniClassifica = (card.blocks || [])
  .filter((b) => b.type === "ranking" && b.year)
  .map((b) => b.year);
const annoDefault = anniClassifica.length ? Math.max(...anniClassifica) : anni[0];
const anno = anni.length > 1
  ? view(Inputs.select(anni, {label: "${T.yearLabel}", value: annoDefault, format: (a) => String(a)}))
  : null;
\`\`\`

\`\`\`js
// \`d3\` e \`html\`/\`plot\`/\`resize\` sono builtin della standard library di
// Framework: si risolvono per nome, senza import. Serve alla proiezione
// equal-area della mappa NUTS3 — se lo si toglie, la mappa non rompe:
// cade sul mercator del fallback, in silenzio.
// \`resize\` dà la larghezza della colonna; il \`width\` di Framework è quella
// di tutta la pagina, e i grafici finivano rimpiccioliti accanto alla barra laterale.
display(resize((width) => html\`<div class="dcl-blocks">\${renderBlocks(card.blocks, ${T.blocksCtx})}</div>\`));
\`\`\`

---

## ${T.columnsTitle}

<p style="opacity:0.75; font-size:0.92rem">${T.columnsNote}</p>

\`\`\`js
// Tabella statica (niente Inputs): le pagine dinamiche OF non iniettano
// le dipendenze npm/Inputs. Il dizionario completo resta nel card JSON.
// Cinque colonne non stanno in 375px: senza il contenitore lo scorrimento
// orizzontale se lo prendeva tutta la pagina (misurato: +170px di documento).
display(html\`<div class="tabella-scroll"><table>
  <thead><tr>${T.th}</tr></thead>
  <tbody>\${(card.dictionary || []).slice(0, 20).map((c) => html\`<tr>
    <td><code>\${c.name}</code></td>
    <td>\${c.type ?? ""}</td>
    <td>\${c.role ?? ""}</td>
    <td>\${c.semantic_type ?? ""}</td>
    ${T.descCell}
  </tr>\`)}</tbody>
</table></div>
<p style="opacity:0.75; font-size:0.9rem">${T.columnsCount}</p>\`);
\`\`\`

---

## ${T.provenanceTitle}

\`\`\`js
display(html\`<div class="grid grid-cols-3">
  <div class="card"><h3>${T.rows}</h3><span class="big">\${card.rows_clean ? ${T.rowsValue} : "—"}</span></div>
  <div class="card"><h3>${T.period}</h3><span class="big" style="font-size:1.1rem">\${card.period.start ?? "?"}–\${card.period.end ?? "?"}</span></div>
  <div class="card"><h3>${T.lastRun}</h3><span class="big" style="font-size:1.1rem">\${card.run?.finished_at ? card.run.finished_at.slice(0, 10) : "—"}</span></div>
</div>\`);
\`\`\`

\`\`\`js
display(html\`<ul>
  <li><strong>${T.marts}</strong>: \${(card.marts || []).length ? html\`\${(card.marts || []).map((mart) => html\`<code>\${mart}</code> \`)}\` : "—"}</li>
  <li><strong>${T.source}</strong>: ${T.sourceValue}</li>
  <li><strong>${T.license}</strong>: ${T.licenseValue}</li>\${confiniMappa(geometrie, "${locale}", html)}
  <li><strong>Pipeline</strong>: \${card.links.pipeline ? html\`<a href="\${card.links.pipeline}">\${card.registry_source}</a>\` : "—"}</li>
  <li><strong>${T.parquet}</strong>: \${card.links.parquet ? "${T.parquetUnavailable}" : "—"}</li>
  <li><a href="\${card.links.query}">${T.queryLink}</a>. ${T.queryNote}</li>
</ul>\`);
\`\`\`

\`\`\`js
${T.limits}
\`\`\`
`;
}
