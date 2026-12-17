/**
 * projects-dom-parity.mjs — parità del DOM italiano dell'indice e della scheda
 * progetto (U-05 lotto 3, B3; estensione di B1-FU2 ai progetti).
 *
 * Monta `mountProjects` e `mountProjectDetail` in JSDOM con dati di prova
 * fissi e restituisce l'HTML prodotto negli stati del piano (§6, G1): indice
 * (caricamento, filtro stato, filtro tema, chip del tema, ricerca vuota,
 * ordinamenti, azzeramento) e scheda (attiva con analisi e dataset, riferimento
 * con successore, senza dataset, senza correlati). Ogni stato è serializzato da
 * un DOM nuovo: i globali di JSDOM sono condivisi tra i render (lezione di
 * DE#381). Il test confronta il risultato con
 * `fixtures/projects-dom-parity-it.json`, generato con lo stesso modulo dal
 * codice di `main` prima delle modifiche di B3: in italiano l'HTML deve restare
 * identico byte per byte.
 *
 * Rigenerare il riferimento solo da un checkout di `main` non modificato:
 *   node tests/projects-dom-parity.mjs <radice del checkout> > tests/fixtures/projects-dom-parity-it.json
 */
import { JSDOM } from "jsdom";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const ds = (slug, name, extra = {}) => ({ slug, name, url_slug: slug.replace(/_/g, "-"), published: false, rows: 1200, period: { start: 2010, end: 2020 }, ...extra });

export const PROJECTS = {
  generated_at: "2026-12-01T00:00:00Z",
  projects: [
    {
      slug: "bilancio-aperto", name: "Bilancio aperto", name_en: "Open budget", description: "Entrate e uscite dei comuni, con l'apostrofo & co.", description_en: "Municipal revenue and expenditure.",
      hook: "", url: "https://github.com/dataciviclab/bilancio-aperto", role: "dati", domain: "finanza-pubblica", featured: true, status: "active", successor: "", site: "",
      n_datasets: 3, n_published: 1, clean_rows: 2345678901, period: { start: 2000, end: 2024 }, sources: ["mef", "istat", "bdap", "siope"],
      datasets: [
        ds("bil_entrate", "Entrate comunali", { published: true, rows: 1 }),
        ds("bil_spese", "Spese comunali", { rows: 0 }),
        ds("bil_scheda", "bil_scheda", { rows: null, period: null }),
      ],
      analyses: [{ slug: "entrate-vs-uscite", name: "Entrate contro uscite" }, { slug: "analisi-senza-pagina", name: "analisi-senza-pagina" }],
    },
    {
      slug: "costituzione-italiana", name: "costituzione-italiana", description: "Il testo della Costituzione «interrogabile».", hook: "",
      url: "https://github.com/dataciviclab/costituzione-italiana", role: "dati", domain: "politica", featured: false, status: "active", successor: "", site: "",
      n_datasets: 1, n_published: 0, clean_rows: 1834567, period: { start: 1948, end: 1948 }, sources: [], datasets: [ds("cost_articoli", "Articoli", { period: { start: 1948, end: 1948 } })], analyses: [],
    },
    {
      slug: "rifiuti-locali", name: "Rifiuti locali", description: "Raccolta differenziata per comune.", hook: "", url: "https://github.com/dataciviclab/rifiuti-locali", role: "dati",
      domain: "finanza-pubblica", featured: false, status: "active", successor: "", site: "https://example.org/rifiuti", n_datasets: 1, n_published: 1, clean_rows: 54321,
      period: { start: 2015, end: 2023 }, sources: ["ispra"], datasets: [ds("rif_comuni", "Rifiuti per comune", { published: true, rows: 2 })], analyses: [],
    },
    {
      slug: "progetto-storico", name: "Progetto storico", name_en: "Historical project", description: "Il primo progetto.", description_en: "The first project.", hook: "Il primo proof of work.", hook_en: "The first proof of work.",
      url: "https://github.com/dataciviclab/progetto-storico", role: "riferimento", domain: null, featured: false, status: "reference", successor: "rifiuti-locali", site: "",
      n_datasets: 0, n_published: 0, clean_rows: 0, period: null, sources: [], datasets: [], analyses: [],
    },
    {
      slug: "senza-dati", name: "Senza dati", description: "", hook: "", url: "https://github.com/dataciviclab/senza-dati", role: "dati", domain: "sanita", featured: false, status: "active",
      successor: "", site: "", n_datasets: 0, n_published: 0, clean_rows: 0, period: null, sources: [], datasets: [], analyses: [],
    },
  ],
};

export const CATALOG = {
  updated_at: "2026-12-01T00:00:00Z",
  datasets: [
    { slug: "bil_entrate", url_slug: "bil-entrate", published: true, has_page: true, has_card: false, page_url: "/dataset/bil-entrate" },
    { slug: "bil_spese", url_slug: "bil-spese", published: true, has_page: false, has_card: true, page_url: "/schede/bil-spese" },
    { slug: "rif_comuni", url_slug: "rif-comuni", published: false, has_page: false, has_card: false, page_url: null },
    { slug: "entrate-vs-uscite", url_slug: "entrate-vs-uscite", published: true, has_page: true, has_card: false, page_url: "/schede/entrate-vs-uscite" },
  ],
};

export const CARDS = {
  "bil-spese": { name: "Spese dei comuni", name_en: "Municipal spending" },
  "rif-comuni": { name: "Rifiuti urbani per comune" },
};

/** Corpo della pagina indice dal template del checkout (fino al blocco di codice). */
function indexBody(md) {
  return md.slice(md.indexOf('<div id="dcl-main-content"'), md.indexOf("```js"));
}

/** Corpo minimo della scheda progetto, con gli stessi id del template. */
const DETAIL_BODY = '<div id="dcl-main-content"><div class="dcl-sec"><div id="dcl-proj-indicators"></div></div><div class="dcl-sec"><div id="dcl-proj-viz"></div></div><div class="dcl-sec"><span id="dcl-proj-datasets-count"></span><div id="dcl-proj-datasets"></div></div><div class="dcl-sec"><div id="dcl-proj-related"></div></div></div>';

async function withDom(body, lang, run) {
  const dom = new JSDOM(`<!DOCTYPE html><html lang="${lang}"><body>${body}</body></html>`, { pretendToBeVisual: true });
  const prev = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    return await run(dom.window.document, dom.window);
  } finally {
    globalThis.document = prev;
    dom.window.close();
  }
}

/** Azioni dell'indice, applicate in ordine a un DOM nuovo per ogni stato. */
const INDEX_STATES = {
  caricamento: [],
  "stato-riferimento": [["click", '[data-status="reference"]']],
  "stato-attivo": [["click", '[data-status="active"]']],
  "filtro-tema": [["click", '[data-topic-filter="finanza-pubblica"]']],
  "chip-tema": [["click", '[data-topic="politica"]']],
  ricerca: [["input", "#dcl-proj-search", "bilancio"]],
  "ricerca-vuota": [["input", "#dcl-proj-search", "nessun-risultato"]],
  "ordine-dataset": [["change", "#dcl-proj-sort", "datasets"]],
  "ordine-pubblicati": [["change", "#dcl-proj-sort", "published"]],
  "ordine-righe": [["change", "#dcl-proj-sort", "rows"]],
  "ordine-recente": [["change", "#dcl-proj-sort", "recent"]],
  azzera: [["click", '[data-topic-filter="sanita"]'], ["input", "#dcl-proj-search", "x"], ["click", "[data-dcl-reset-all], [data-dcl-reset]"]],
  "filtri-mobile": [["click", "#dcl-proj-filter-toggle"]],
};

/**
 * Stati del DOM in una lingua. `root`: radice del checkout (moduli e template).
 * In italiano non passa `locale`: è la chiamata del codice di `main`.
 */
export async function renderStates(root, locale = "it") {
  const { mountProjects } = await import(pathToFileURL(join(root, "src/import/projects.js")).href);
  const { mountProjectDetail } = await import(pathToFileURL(join(root, "src/import/project-detail.js")).href);
  const { renderProjectsIndexPage } = await import(pathToFileURL(join(root, "src/import/pages/projects-index.js")).href);
  const body = indexBody(renderProjectsIndexPage(locale));
  const opts = locale === "it" ? {} : { locale };
  const out = {};

  for (const [name, actions] of Object.entries(INDEX_STATES)) {
    await withDom(body, locale, (doc, win) => {
      mountProjects({ projects: PROJECTS, catalog: CATALOG, ...opts });
      for (const [type, selector, value] of actions) {
        const el = doc.querySelector(selector);
        if (type === "click") el.click();
        else {
          el.value = value;
          el.dispatchEvent(new win.Event(type, { bubbles: true }));
        }
      }
      out[`indice:${name}`] = doc.getElementById("dcl-main-content").innerHTML;
    });
  }

  for (const project of PROJECTS.projects) {
    await withDom(DETAIL_BODY, locale, (doc) => {
      mountProjectDetail({ project, projects: PROJECTS, catalog: CATALOG, cards: CARDS, ...opts });
      out[`scheda:${project.slug}`] = doc.getElementById("dcl-main-content").outerHTML;
    });
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2];
  renderStates(root, process.argv[3] || "it").then((states) => process.stdout.write(`${JSON.stringify(states, null, 1)}\n`));
}
