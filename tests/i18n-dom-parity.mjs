/**
 * i18n-dom-parity.mjs — parità del DOM italiano dei componenti dinamici
 * (U-05, B1-FU2 e B2).
 *
 * Monta `mountHub`, `mountCatalog` e `mountTheme` in JSDOM con dati di prova
 * fissi e restituisce l'HTML prodotto in una serie di stati (caricamento,
 * «Mostra altri», vista lista, filtri, ricerca vuota). Il test confronta il
 * risultato con `fixtures/i18n-dom-parity-it.json`, generato con lo stesso
 * modulo dal codice di `main` prima delle modifiche di U-05 B2: in italiano
 * l'HTML deve restare identico byte per byte.
 *
 * Rigenerare il riferimento solo da un checkout di `main` non modificato:
 *   node tests/i18n-dom-parity.mjs <radice del checkout> > tests/fixtures/i18n-dom-parity-it.json
 */
import { JSDOM } from "jsdom";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const THEMES = [
  { slug: "ambiente", name: "Ambiente", description: "Territorio", intro: "Introduzione al tema ambiente.", datasets: ["ds-01", "ds-03", "ds-05"] },
  { slug: "sanita", name: "Sanità", description: "Salute", intro: "Introduzione al tema sanità.", datasets: ["ds-02", "ds-04"] },
  { slug: "vuoto", name: "Tema vuoto", description: "", intro: "", datasets: [] },
];

function dataset(i) {
  const id = String(i).padStart(2, "0");
  const theme = i % 3 === 0 ? "" : i % 2 ? "ambiente" : "sanita";
  return {
    slug: `ds_${id}`,
    url_slug: `ds-${id}`,
    name: `Dataset ${id} — «prova» & co.`,
    description: i % 4 === 0 ? "" : `Descrizione del dataset ${id}, con apostrofo l'esempio.`,
    theme,
    theme_name: theme === "ambiente" ? "Ambiente" : theme === "sanita" ? "Sanità" : "",
    published: i % 3 !== 1,
    has_page: i % 3 === 2,
    has_card: i % 5 === 0,
    page_url: i % 3 === 2 ? `/dataset/ds-${id}` : i % 5 === 0 ? `/schede/ds-${id}` : null,
    period: i % 7 === 0 ? {} : { start: 2000 + (i % 10), end: 2015 + (i % 9) },
    source_id: i % 6 === 0 ? "" : `fonte${i % 4}`,
    source: "",
    tags: ["tag"],
    columns: Array.from({ length: i % 5 }, (_, k) => ({ name: `c${k}` })),
  };
}

export const CATALOG = {
  updated_at: "2026-12-01T00:00:00Z",
  total: 60,
  published: 40,
  datasets: Array.from({ length: 60 }, (_, i) => dataset(i + 1)),
};

/** Corpo minimo delle pagine, con gli stessi id dei template. */
function shell(page) {
  if (page === "hub") {
    return `<div id="dcl-main-content"><span id="dcl-hub-date"></span><span id="dcl-hub-total"></span><span id="dcl-hub-published"></span><span id="dcl-hub-catalog-kpi"></span><span id="dcl-hub-themes-count"></span><div id="dcl-hub-themes"></div></div>`;
  }
  if (page === "theme") {
    return `<div><p id="dcl-theme-intro"></p><dl id="dcl-theme-indicators"></dl><div id="dcl-theme-datasets"></div><div id="dcl-theme-others"></div></div>`;
  }
  return null;
}

async function withDom(body, run) {
  const dom = new JSDOM(`<!DOCTYPE html><html lang="it"><body>${body}</body></html>`, { pretendToBeVisual: true });
  const prev = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    return await run(dom.window.document, dom.window);
  } finally {
    globalThis.document = prev;
  }
}

/**
 * Stati del DOM italiano. `root`: radice del checkout (per i moduli);
 * `catalogHtml`: corpo della pagina Catalogo (dal template del checkout).
 */
export async function renderItalianStates(root) {
  const explorer = await import(pathToFileURL(join(root, "src/import/explorer.js")).href);
  const { renderCatalogPage } = await import(pathToFileURL(join(root, "src/import/pages/catalog.js")).href);
  const md = renderCatalogPage("it");
  const catalogBody = md.slice(md.indexOf('<div id="dcl-main-content"'), md.indexOf("```js"));
  const out = {};

  await withDom(shell("hub"), (doc) => {
    explorer.mountHub({ catalog: CATALOG, themes: THEMES });
    out.hub = doc.getElementById("dcl-main-content").innerHTML;
  });

  for (const theme of THEMES) {
    await withDom(shell("theme"), (doc) => {
      explorer.mountTheme({ theme, catalog: CATALOG, themes: THEMES });
      out[`theme:${theme.slug}`] = doc.body.innerHTML;
    });
  }

  await withDom(catalogBody, (doc, win) => {
    const snap = () => doc.getElementById("dcl-catalog").innerHTML;
    const fire = (el, type) => el.dispatchEvent(new win.Event(type, { bubbles: true }));
    explorer.mountCatalog({ catalog: CATALOG, themes: THEMES });
    out["catalog:caricamento"] = snap();
    doc.getElementById("dcl-cat-more").click();
    out["catalog:mostra-altri"] = `${snap()}|status:${doc.getElementById("dcl-cat-status").textContent}`;
    doc.querySelector('[data-view="list"]').click();
    out["catalog:lista"] = snap();
    doc.querySelector('[data-theme-filter="sanita"]').click();
    out["catalog:tema"] = snap();
    doc.querySelector('[data-state-filter="incubating"]').click();
    out["catalog:stato"] = snap();
    const sort = doc.getElementById("dcl-cat-sort");
    sort.value = "name";
    fire(sort, "change");
    out["catalog:ordine"] = snap();
    const input = doc.getElementById("dcl-cat-search");
    input.value = "nessun-risultato";
    fire(input, "input");
    out["catalog:vuoto"] = snap();
  });
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2];
  renderItalianStates(root).then((states) => process.stdout.write(`${JSON.stringify(states, null, 1)}\n`));
}
