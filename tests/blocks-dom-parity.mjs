/**
 * blocks-dom-parity.mjs — parità del DOM italiano dei blocchi delle schede
 * (U-05 lotto 3, B2.2, P6).
 *
 * Disegna con `renderBlocks` (htl e Plot in JSDOM) una scheda di prova con
 * tutti i tipi di blocco, negli stati con e senza selettore d'anno e nei
 * blocchi vuoti, e restituisce l'HTML prodotto. Il test lo confronta con
 * `fixtures/blocks-dom-parity-it.json`, generato con lo stesso modulo dal
 * codice di `main` prima di B2.2: in italiano l'HTML resta identico, salvo
 * l'avviso di copyright sotto la mappa NUTS 3 (geometria GISCO, geometrie.js) e
 * le aree NUTS 3 senza dato, con la loro voce in legenda (F1 lotto 1).
 * `render(root, ctxExtra)` serve anche ai test dell'inglese.
 *
 * Rigenerare il riferimento solo dopo l'approvazione di un cambio grafico:
 *   node tests/blocks-dom-parity.mjs <radice del checkout> > tests/fixtures/blocks-dom-parity-it.json
 *
 * Aggiornato dopo B2.2: colore della seconda serie (blocks-contrast.test.mjs) e
 * altezza di mappa NUTS 3, linee e barre (blocks-width.test.mjs). Rigenerato con
 * la resa del prototipo: mappa di choropleth-map.js, assi e griglia dei grafici.
 */
import { JSDOM } from "jsdom";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const square = (x, y, s = 2) => ({ type: "Polygon", coordinates: [[[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]]] });

export const GEO = {
  regioniGeo: {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { DEN_REG: "Lazio" }, geometry: square(12, 41) },
      { type: "Feature", properties: { DEN_REG: "Abruzzo" }, geometry: square(14, 42) },
    ],
  },
  // Provenienza dei confini, come la dichiara la pagina scheda (geometrie.js).
  geometrie: { regioni: "istat-regioni-2026", nuts3: "gisco-nuts3-2021-60m" },
  confiniReg: { type: "MultiLineString", coordinates: [[[14, 42], [14, 43]]] },
  nuts3: {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { id: "IT001" }, geometry: square(10, 44) },
      { type: "Feature", properties: { id: "FR001" }, geometry: square(2, 48) },
    ],
  },
};

const series = [{ x: 2020, y: 10 }, { x: 2021, y: 12 }, { x: 2022, y: 15 }];

export const BLOCKS = [
  { type: "kpi", title: "", items: [
    { label: "Lotti pubblicati", label_en: "Published lots", value: 15, format: "num", delta: true, series },
    { label: "Importo", value: 2.5e6, format: "euroCompact", series: series.slice(0, 2) },
  ] },
  { type: "kpi", title: "", items: [] },
  { type: "series", title: "Lotti per anno", title_en: "Lots per year", note: "Serie completa.", x_label: "Anno", x_label_en: "Year", y_label: "Lotti", y_label_en: "Lots", y_format: "num", secondary_label: "Media UE", data: series.map((p) => ({ ...p, s: p.y - 1 })) },
  { type: "series", title: "Serie corta", data: [{ x: 2020, y: 1 }] },
  { type: "composition", title: "Composizione per titolo", note: "Quote.", x_label: "Anno", x_label_en: "Year", y_label: "Quota", by_label: "titolo di entrata", by_label_en: "revenue category", normalize: true, groups: ["A", "B"], data: [{ x: 2020, group: "A", y: 3 }, { x: 2020, group: "B", y: 1 }, { x: 2021, group: "A", y: 2 }, { x: 2021, group: "B", y: 2 }] },
  { type: "composition", title: "", data: [] },
  { type: "map", title: "PIL per regione", title_en: "GDP by region", note: "Ultimo anno.", level: "regioni", dimension_label: "Regione", dimension_label_en: "Region", measure_label: "PIL (mln €)", measure_format: "mlnEur", data: [{ region: "Lazio", value: 200 }, { region: "Abruzzo", value: 40 }] },
  { type: "map", title: "Furti per regione", level: "nuts3", dimension_label: "NUTS3", measure_label: "Furti per 100.000 abitanti", measure_format: "num", data: [{ region: "IT001", value: 32 }] },
  { type: "map", title: "Mappa vuota", level: "regioni", data: [] },
  { type: "ranking", title: "Top stazioni appaltanti", title_en: "Top contracting authorities", note: "Ultimo anno.", year: 2022, dimension_label: "Stazione appaltante", dimension_label_en: "Contracting authority", measure_label: "Importo dei lotti", measure_format: "euroCompact", view: "table", data: [{ label: "ANAS SPA", value: 3e9, year: 2022 }, { label: "Roma Capitale", value: 1e9, year: 2022 }, { label: "ANAS SPA", value: 2e9, year: 2021 }] },
  { type: "ranking", title: "Classifica a barre", dimension_label: "Regione", measure_label: "Furti", measure_format: "num", view: "bars", data: [{ label: "Basel-Stadt", value: 6980, year: 2022 }, { label: "Paris", value: 5000, year: 2022 }] },
  { type: "ranking", title: "", data: [] },
  { type: "sconosciuto" },
];

async function load(root) {
  const mod = (rel) => import(pathToFileURL(join(root, rel)).href);
  const [{ renderBlocks }, fu, htl, plot] = await Promise.all([
    mod("src/import/blocks.js"),
    mod("src/import/format-utils.js"),
    import("htl"),
    import("@observablehq/plot"),
  ]);
  return { renderBlocks, fu, htl, plot };
}

// I render impostano i globali di JSDOM per tutta la loro durata: uno alla volta,
// altrimenti un render concorrente li ripristina mentre l'altro disegna.
let queue = Promise.resolve();

/** HTML dei blocchi per ogni stato. `extra`: argomenti aggiuntivi del contesto (lingua); `blocks`: varianti della scheda di prova. */
export function render(root, extra = {}, blocks = BLOCKS) {
  const run = queue.then(() => renderOnce(root, extra, blocks));
  queue = run.catch(() => {});
  return run;
}

async function renderOnce(root, extra, blocks) {
  const dom = new JSDOM("<!DOCTYPE html><html><body></body></html>", { pretendToBeVisual: true });
  const keys = ["window", "document", "Node", "Element", "HTMLElement", "SVGElement", "DocumentFragment", "Text", "NodeList", "HTMLCollection", "Event", "CustomEvent"];
  const prev = Object.fromEntries(keys.map((k) => [k, globalThis[k]]));
  for (const k of keys) globalThis[k] = k === "window" ? dom.window : dom.window[k];
  try {
    const { renderBlocks, fu, htl, plot } = await load(root);
    const en = extra.locale === "en" ? "en" : undefined;
    const fmt = (value, format) => {
      if (value === null || value === undefined) return "—";
      if (format === "euroCompact") return fu.euroCompact(value, en);
      if (format === "mlnEur") return en ? `€${fu.num(value, "en")} m` : `${fu.num(value)} mln €`;
      if (format === "deltaPct") return `${value >= 0 ? "+" : ""}${fu.numFix(value, 1, en)}%`;
      return fu.num(value, en);
    };
    const out = {};
    for (const anno of [null, 2022, 2021, 2019]) {
      const el = dom.window.document.createElement("div");
      el.append(htl.html`${renderBlocks(blocks, { html: htl.html, plot, width: 640, fmt, geo: GEO, d3: null, anno, ...extra })}`);
      // Classi e id generati da Plot: non dipendono dal codice dei blocchi.
      out[`anno:${anno}`] = el.innerHTML.replace(/plot-[0-9a-f]{6}/g, "plot-x").replace(/ (?:clip-path|id)="[^"]*"/g, "");
    }
    return out;
  } finally {
    for (const k of keys) globalThis[k] = prev[k];
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] || join(new URL(".", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), "..");
  process.stdout.write(`${JSON.stringify(await render(root), null, 1)}\n`);
}
