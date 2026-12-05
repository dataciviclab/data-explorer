/**
 * search-index.mjs — indice della ricerca globale della shell (U-03).
 *
 * Ponte fino a U-07 (platform-prototype#13, indice unico generato al build):
 * con la shell la sidebar di Framework non c'è più, e con lei la sua
 * ricerca. Questo indice tiene le stesse destinazioni raggiungibili dalla
 * ricerca: schede progetto, dataset pubblicati e tutte le pagine della
 * navigazione (temi, dataset, viste incrociate, pagine istituzionali).
 * Il gruppo "Fonti" del prototipo arriva con U-07 e I-17.
 */

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Pagine principali della piattaforma, con il sommario del prototipo. */
export const CORE_PAGES = [
  { title: "Esplora", summary: "Hub di esplorazione: catalogo, temi, visualizzazioni", path: "/esplora" },
  { title: "Catalogo dataset", summary: "Ricerca, filtri per tema e stato, vista griglia o lista", path: "/catalogo" },
  { title: "Progetti", summary: "Le schede progetto pubbliche", path: "/progetti/" },
  { title: "Metodo", summary: "Metodologia e qualità dei dati", path: "/metodo/" },
  { title: "Documentazione tecnica", summary: "Strumenti open source e contratto dataset.yml", path: "/metodo/documentazione/" },
  { title: "Schede dataset", summary: "Dizionario delle colonne e fonti", path: "/schede/" },
  { title: "Collaborazioni", summary: "Enti, PA, fondazioni e organizzazioni", path: "/collaborazioni" },
  { title: "Community open source", summary: "Partecipazione libera e gratuita", path: "/community" },
  { title: "Chi siamo e team", summary: "Membri, principi e governance", path: "/chi-siamo" },
  { title: "Contatti e Domanda civica", summary: "Canali ufficiali e Domanda civica", path: "/contatti" },
];

/** Appiattisce la struttura `pages` del config di Framework. */
export function flattenPages(pages = []) {
  const out = [];
  for (const p of pages) {
    if (p.path) out.push({ title: p.name, path: p.path, section: null });
    for (const c of p.pages || []) out.push({ title: c.name, path: c.path, section: p.name });
  }
  return out;
}

/** Indice compatto: [gruppo, titolo, sottotitolo, href, testo normalizzato]. */
export function buildSearchIndex({ catalog, projects, pages = [] }) {
  const items = [];
  for (const p of projects?.projects || []) {
    const tags = [p.domain, ...(p.sources || [])].filter(Boolean);
    items.push(["projects", p.name, `${p.slug} · ${tags.slice(0, 3).join(", ")}`, `/progetti/${encodeURIComponent(p.slug)}`,
      norm([p.slug, p.name, p.description, ...tags].join(" "))]);
  }
  const datasetPaths = new Set();
  for (const d of catalog?.datasets || []) {
    if (!d.published || !d.page_url) continue;
    datasetPaths.add(d.page_url);
    items.push(["datasets", d.name, `${d.url_slug} · ${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`, d.page_url,
      norm([d.slug, d.url_slug, d.name, d.description, d.source_id, d.theme_name, ...(d.tags || [])].join(" "))]);
  }
  const seen = new Set(datasetPaths);
  for (const p of [...CORE_PAGES.map((c) => ({ ...c, section: null })), ...flattenPages(pages)]) {
    if (!p.path || seen.has(p.path)) continue;
    seen.add(p.path);
    const sub = p.summary || (p.section ? `${p.section}` : "");
    items.push(["pages", p.title, sub, p.path, norm(`${p.title} ${sub} ${p.path}`)]);
  }
  return items;
}

/** Ricerca: tutti i termini devono comparire; massimo `limit` per gruppo. */
export function searchIndex(items, query, limit = 6) {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  const out = { projects: [], datasets: [], pages: [] };
  if (!terms.length) return out;
  for (const it of items) {
    const g = out[it[0]];
    if (g.length < limit && terms.every((t) => it[4].includes(t))) g.push(it);
  }
  return out;
}
