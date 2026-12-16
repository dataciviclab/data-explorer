/**
 * frames.mjs — cornici di pagina della shell (U-03) per le pagine il cui
 * contenuto resta quello attuale: guide, dataset, schede, temi, viste
 * incrociate.
 *
 * Trasposizione delle testate e delle colonne laterali di platform-prototype
 * (DatasetDetailPage.tsx, InstitutionalPages.tsx) costruite dai metadati già
 * esistenti (catalog.json, themes.json, content-manifest.json, front matter):
 * le pagine e i loro generatori non cambiano, i grafici e i filtri restano dove
 * sono. Download e licenze non verificati non compaiono: restano a I-12 (#14).
 */

import { localizedHref, routeById } from "../src/import/i18n/routes.js";
import { dict } from "../src/import/i18n/strings.js";

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

const DOC_RELATED = [
  ["Documentazione tecnica", "/metodo/documentazione/"],
  ["Metodo", "/metodo/"],
  ["Come contribuire", "/metodo/documentazione/come-contribuire"],
];
const EXPLORE_RELATED = [
  ["Esplora", "/esplora"],
  ["Catalogo dataset", "/catalogo"],
];

/**
 * Cornici delle pagine inglesi (U-05 lotto 3, B2): stessi campi delle cornici
 * italiane, testi per lingua, percorsi dalla tabella delle rotte. Si generano
 * solo per le rotte tradotte.
 */
const FRAME_TEXT = {
  en: { themeEyebrow: "Data Explorer · theme" },
};
const relatedFor = (locale) => ["explorer", "catalog"].map((id) => [dict(locale).route[id], localizedHref(id, locale).href]);

/** Front matter minimale (chiave: valore e liste "- x") di un file Markdown. */
export function readFrontMatter(text) {
  const m = String(text).replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/);
  const data = {};
  if (!m) return data;
  let list = null;
  for (const line of m[1].split("\n")) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && list) { data[list].push(item[1].trim().replace(/^["']|["']$/g, "")); continue; }
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    list = null;
    if (kv[2] === "") { data[kv[1]] = []; list = kv[1]; } else data[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return data;
}

function datasetFrame(d, catalog, kind) {
  const related = catalog.datasets
    .filter((x) => x !== d && x.published && x.page_url && x.theme && x.theme === d.theme)
    .slice(0, 3)
    .map((x) => ({ title: x.name, sub: `${(x.source_id || "").toUpperCase()} · ${periodLabel(x.period)}`, href: x.page_url }));
  const links = [];
  if (kind === "dataset" && d.has_card) links.push(["Scheda dataset (dizionario delle colonne)", `/schede/${d.url_slug}`]);
  if (kind === "scheda" && d.page_url) links.push(["Pagina del dataset", d.page_url]);
  if (d.theme) links.push([`Tema: ${d.theme_name}`, `/temi/${d.theme}`]);
  return {
    kind,
    badge: "Generato dal catalogo · catalog.json",
    meta: [d.theme_name || "Senza tema", d.url_slug || d.slug, periodLabel(d.period)],
    eyebrow: null,
    title: kind === "scheda" ? `Scheda · ${d.name}` : d.name,
    lead: d.description || "",
    tags: (d.tags || []).slice(0, 6),
    notice: {
      title: "Licenza: da verificare",
      text: "La licenza di questo dataset non è ancora registrata nel catalogo. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.",
    },
    aside: {
      pending: { title: "Download e licenza", text: "I file scaricabili e la licenza verificata di questo dataset arrivano con I-12 (#14): qui non si pubblicano download non verificati." },
      metadata: [
        ["Slug", d.url_slug || d.slug, true],
        ["Fonte", (d.source || d.source_id || "—").toUpperCase(), false],
        ["Copertura", periodLabel(d.period), true],
        ["Stato", d.published ? "Pubblicato in Explorer" : "In incubazione", false],
        ["Licenza", "Da verificare", false],
        ["Aggiornamento", String(catalog.updated_at || "").slice(0, 10), true],
      ],
      links,
      list: related.length ? { title: "Altri dataset nel catalogo", items: related } : null,
    },
  };
}

/** Mappa path → cornice. */
export function buildFrames({ catalog, themes = [], manifest = { pages: [] }, crossViews = [] }) {
  const frames = {};
  for (const p of manifest.pages || []) {
    frames[p.path] = {
      kind: "doc", eyebrow: "Metodo · documentazione tecnica", title: p.title, lead: p.description || "", prose: true,
      aside: { toc: true, related: DOC_RELATED },
    };
  }
  // L'indice della documentazione ha il suo template (DocumentationPage, build_docs.mjs).
  // Più voci del catalogo possono puntare alla stessa pagina: vale quella il
  // cui slug coincide con la pagina, altrimenti la prima pubblicata.
  for (const d of catalog.datasets || []) {
    const own = d.page_url && d.page_url === `/dataset/${d.url_slug}`;
    if (d.page_url && (own || !frames[d.page_url])) frames[d.page_url] = datasetFrame(d, catalog, "dataset");
    if (d.has_card && d.url_slug) frames[`/schede/${d.url_slug}`] = datasetFrame(d, catalog, "scheda");
  }
  frames["/schede/"] = {
    kind: "explore", eyebrow: "Data Explorer · schede dataset", title: "Schede dataset", lead: "", aside: { related: EXPLORE_RELATED },
  };
  for (const t of themes) {
    const items = (t.datasets || [])
      .map((s) => catalog.datasets.find((d) => d.url_slug === s))
      .filter((d) => d && d.page_url)
      .map((d) => ({ title: d.name, sub: `${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`, href: d.page_url }));
    frames[`/temi/${t.slug}`] = {
      kind: "theme", eyebrow: "Data Explorer · tema", title: t.name, lead: t.description || "",
      // L'elenco dei dataset è già nella pagina del tema: qui solo i collegamenti.
      aside: { related: [...EXPLORE_RELATED, ...(items.length ? [] : [])] },
    };
    if (routeById("themes")?.translated) {
      // Nome e descrizione inglesi del tema (`*_en` di themes.json); senza
      // traduzione la cornice resta italiana, come i campi del catalogo.
      frames[localizedHref("themes", "en", { slug: t.slug }).href] = {
        kind: "theme", eyebrow: FRAME_TEXT.en.themeEyebrow, title: t.name_en || t.name, lead: t.description_en || t.description || "",
        aside: { related: relatedFor("en") },
      };
    }
  }
  for (const v of crossViews) {
    const items = (v.datasets || [])
      .map((s) => catalog.datasets.find((d) => d.slug === s || d.url_slug === s))
      .filter((d) => d && d.page_url)
      .map((d) => ({ title: d.name, sub: `${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`, href: d.page_url }));
    frames[v.path] = {
      kind: "crossview", eyebrow: "Data Explorer · vista incrociata", title: v.title, lead: v.description || "",
      meta: [v.source, v.period].filter(Boolean),
      aside: { list: items.length ? { title: "Dataset messi a confronto", items } : null, related: EXPLORE_RELATED },
    };
  }
  return frames;
}
