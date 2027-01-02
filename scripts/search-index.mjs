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

import { counterpartHref, localizedHref, resolveDataset } from "../src/import/i18n/routes.js";
import { dict } from "../src/import/i18n/strings.js";

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Pagine principali della piattaforma, con il sommario del prototipo. */
export const CORE_PAGES = [
  { title: "Esplora", summary: "Hub di esplorazione: catalogo, temi, visualizzazioni", path: "/esplora" },
  { title: "Catalogo dataset", summary: "Ricerca, filtri per tema e stato, vista griglia o lista", path: "/catalogo" },
  { title: "Osservatori", summary: "Stato e protocolli delle fonti pubbliche monitorate", path: "/osservatori" },
  { title: "Visualizzazioni", summary: "Grafici, mappe e viste incrociate per tipo", path: "/visualizzazioni" },
  { title: "Progetti", summary: "Le schede progetto pubbliche", path: "/progetti/" },
  { title: "Metodo", summary: "Metodologia e qualità dei dati", path: "/metodo/" },
  { title: "Documentazione tecnica", summary: "Strumenti open source e contratto dataset.yml", path: "/metodo/documentazione/" },
  { title: "Schede dataset", summary: "Dizionario delle colonne e fonti", path: "/schede/" },
  { title: "Collaborazioni", summary: "Enti, PA, fondazioni e organizzazioni", path: "/collaborazioni" },
  { title: "Community open source", summary: "Partecipazione libera e gratuita", path: "/community" },
  { title: "Chi siamo e team", summary: "Membri, principi e governance", path: "/chi-siamo" },
  { title: "Contatti e Domanda civica", summary: "Canali ufficiali e Domanda civica", path: "/contatti" },
];

/**
 * Pagine principali in inglese (U-05 lotto 5): titoli dal dizionario, percorsi
 * dalla tabella delle rotte, sommari dal dizionario (`labSub`) o nuovi (G3).
 * Stesso ordine di `CORE_PAGES`, stesse rotte: nessun percorso scritto a mano.
 */
const CORE_IDS = ["explorer", "catalog", "observatories", "visualizations", "projects", "methodology", "documentation", "data-cards", "collaborations", "community", "about", "contacts"];
/** Sezioni della navigazione rese in inglese nel sottotitolo (nuovo testo, G3). */
const SECTIONS_EN = { "Visioni incrociate": "Cross-dataset views" };
const CORE_SUMMARIES_EN = {
  explorer: "Exploration hub: catalogue, themes, visualisations",
  catalog: "Search, theme and status filters, grid or list view",
  observatories: "Status and protocols of monitored public sources",
  visualizations: "Charts, maps and cross-dataset views by type",
  projects: "Public project sheets",
  methodology: "Methodology and data quality",
  "data-cards": "Column dictionary and sources",
};
export function corePages(locale = "it") {
  if (locale === "it") return CORE_PAGES;
  const d = dict(locale);
  const key = (id) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  return CORE_IDS.map((id) => {
    const link = localizedHref(id, locale);
    return { title: d.route[key(id)], summary: CORE_SUMMARIES_EN[id] ?? d.labSub[key(id)] ?? "", path: link.href, dest: link.hreflang === locale ? "" : link.hreflang };
  });
}

/** Appiattisce la struttura `pages` del config di Framework. */
export function flattenPages(pages = []) {
  const out = [];
  for (const p of pages) {
    if (p.path) out.push({ title: p.name, path: p.path, section: null });
    for (const c of p.pages || []) out.push({ title: c.name, path: c.path, section: p.name });
  }
  return out;
}

/**
 * Indice compatto: [gruppo, titolo, sottotitolo, href, testo normalizzato].
 * In inglese (U-05 lotto 5, D-L5-1) due campi in più, sempre presenti:
 * lingua del testo (`"it"` se titolo o sottotitolo restano italiani, altrimenti
 * `""`) e lingua della destinazione (`"it"` se la pagina d'arrivo è italiana:
 * `hreflang` e « · IT» solo allora; precisazione 1). L'indice italiano non
 * cambia.
 */
export function buildSearchIndex({ catalog, projects, pages = [], locale = "it", manifest = null, themes = null }) {
  if (locale !== "it") return buildEnglishIndex({ catalog, projects, pages, locale, manifest, themes });
  const items = [];
  for (const p of projects?.projects || []) {
    const tags = [p.domain, ...(p.sources || [])].filter(Boolean);
    items.push(["projects", p.name, `${p.slug} · ${tags.slice(0, 3).join(", ")}`, `/progetti/${encodeURIComponent(p.slug)}`,
      norm([p.slug, p.name, p.description, ...tags].join(" "))]);
  }
  const datasetPaths = new Set();
  for (const d of catalog?.datasets || []) {
    const { href } = resolveDataset(d);
    if (!d.published || !href) continue;
    datasetPaths.add(href);
    items.push(["datasets", d.name, `${d.url_slug} · ${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`, href,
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

/**
 * Indice inglese (D-L5-1…5). Testo inglese dove esiste (`*_en`), altrimenti
 * italiano marcato; destinazione inglese quando la rotta è tradotta, dalla
 * tabella delle rotte e dal manifest della documentazione (`pages_en`): blocco B
 * e FAQ entrano da soli quando sono pubblicati (precisazione 5). Il testo
 * normalizzato contiene anche i termini italiani e gli slug (D-L5-2). Una voce
 * per destinazione (precisazione 2).
 */
function buildEnglishIndex({ catalog, projects, pages, locale, manifest, themes }) {
  const d = dict(locale);
  const items = [];
  const seen = new Set();
  // Come nell'indice italiano: le pagine dei dataset pubblicati sono già voci
  // «datasets» e non si ripetono tra le pagine della navigazione, anche quando la
  // voce porta alla scheda inglese (review di Gabri su DE#385).
  const datasetPaths = new Set();
  const push = (group, title, sub, href, words, textLang, destLang) => {
    if (!href || seen.has(href)) return;
    seen.add(href);
    items.push([group, title, sub, href, norm(words.filter(Boolean).join(" ")), textLang, destLang]);
  };
  const dest = (id, params) => {
    const link = localizedHref(id, locale, params);
    return { href: link?.href, lang: link && link.hreflang !== locale ? link.hreflang : "" };
  };
  for (const p of projects?.projects || []) {
    const tags = [p.domain, ...(p.sources || [])].filter(Boolean);
    // Nome: inglese se c'è; uguale allo slug è un identificatore, senza lingua; altrimenti italiano marcato.
    const title = p.name_en || p.name;
    const textLang = p.name_en || p.name === p.slug ? "" : "it";
    const to = dest("project-detail", { slug: p.slug });
    push("projects", title, `${p.slug} · ${tags.slice(0, 3).join(", ")}`, to.href,
      [p.slug, p.name_en, p.name, p.description_en, p.description, ...tags], textLang, to.lang);
  }
  for (const ds of catalog?.datasets || []) {
    const { href } = resolveDataset(ds);
    if (!ds.published || !href) continue;
    datasetPaths.add(href);
    // D-L5-3: con la pagina inglese (unificata o scheda) la voce porta lì; altrimenti all'italiana.
    const target = resolveDataset(ds, locale, { preferTranslated: true });
    const to = { href: target.href, lang: target.hreflang === locale ? "" : target.hreflang };
    push("datasets", ds.name_en || ds.name, `${ds.url_slug} · ${(ds.source_id || "").toUpperCase()} · ${periodLabel(ds.period)}`, to.href,
      [ds.slug, ds.url_slug, ds.name_en, ds.name, ds.description_en, ds.description, ds.source_id, ds.theme_name_en, ds.theme_name, ...(ds.tags || [])],
      ds.name_en ? "" : "it", to.lang);
  }
  for (const p of corePages(locale)) push("pages", p.title, p.summary, p.path, [p.title, p.summary, p.path], "", p.dest);
  const themeList = Array.isArray(themes) ? themes : themes?.temi || [];
  const docsEn = new Map((manifest?.pages_en || []).map((x) => [x.slug, x]));
  for (const p of flattenPages(pages)) {
    if (!p.path || datasetPaths.has(p.path)) continue;
    const en = counterpartHref(p.path, locale);
    const theme = p.path.startsWith("/temi/") ? themeList.find((t) => `/temi/${t.slug}` === p.path) : null;
    const guide = p.path.startsWith("/metodo/documentazione/") ? docsEn.get(p.path.split("/").pop()) : null;
    const title = (en && (theme?.name_en || guide?.title)) || p.title;
    const textLang = title === p.title && (theme || guide || !en) ? "it" : "";
    const section = SECTIONS_EN[p.section] ?? (p.section === "Metodo" ? d.route.methodology : p.section || "");
    push("pages", title, section, en || p.path, [title, p.title, section, p.path], textLang, en ? "" : "it");
  }
  return items;
}