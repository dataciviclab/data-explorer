/**
 * project-detail.js — blocchi della scheda progetto (U-03), trasposti da
 * ProjectDetailPage in `src/pages/ProjectPages.tsx` di platform-prototype:
 * indicatori, visualizzazioni e serie, dataset associati, schede correlate.
 *
 * Dati reali: projects.json, catalog.json, cards.json. La logica delle righe
 * dei dataset è quella di project-page.js (projectRows), non duplicata.
 *
 * U-05 lotto 3, B3: testi per lingua (italiano pubblicato, inglese rivisto da
 * Matteo, G3 del 16-17/12/2026, U05_LOTTO3_B3_TESTI_EN.md §3); link dalla
 * tabella delle rotte (le schede dataset vanno alla controparte inglese, le
 * dashboard e le analisi restano italiane con `hreflang="it"` e « · IT»);
 * nomi originali marcati `lang="it"`, mai gli identificatori.
 */
/* global document */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";
import { EXPLORER_TEXT } from "./explorer.js";
import { normalizeLocale } from "./i18n/locale.js";
import { counterpartHref } from "./i18n/routes.js";
import { italianMarker } from "./i18n/strings.js";
import { projectRows } from "./project-page.js";
import { compact as compactNumber, projectFieldHtml, projectHref, projectTeaser } from "./projects.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel) => document.querySelector(sel);
const period = (p) => (p && p.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");
const compact = (v, locale = "it") => (v == null ? "—" : compactNumber(v, locale));

export const PROJECT_DETAIL_TEXT = {
  it: {
    indDatasets: "Dataset nel registro",
    indPublished: "Pubblicati in Explorer",
    indRows: "Righe clean",
    indPeriod: "Periodo dichiarato",
    indSources: "Fonti",
    indAnalyses: "Analisi collegate",
    refEmptyTitle: "Progetto storico di riferimento",
    refEmptyText: "Nessun dato pubblicato per questo progetto: i dati e le analisi sono nel progetto che ne continua il lavoro.",
    vizOpen: "Apri analisi",
    vizEmptyTitle: "Nessuna visualizzazione pubblicata per questo progetto",
    vizEmptyText: "Le serie e i grafici compaiono qui quando i dataset del progetto hanno una pagina nell'Explorer. Le visualizzazioni dedicate arrivano con I-13 (#16).",
    dsCount: (n, m) => `${n} collegati · ${m} pubblicati`,
    dsRows: (n) => `${num(n)} righe`,
    dsIncubating: "In incubazione",
    dsOpen: "Apri dataset",
    dsNoPage: "senza pagina",
    dsEmptyTitle: "Nessun dataset registrato per questo repo",
    dsEmptyText: "I dataset compaiono qui quando il registro del progetto li dichiara.",
    dsNote: "",
  },
  en: {
    indDatasets: "Datasets in the registry",
    indPublished: "Published in Data Explorer",
    indRows: "Clean rows",
    indPeriod: "Declared period",
    indSources: "Sources",
    indAnalyses: "Linked analyses",
    refEmptyTitle: "Historical reference project",
    refEmptyText: "No data published for this project: the data and analyses are in the project that continues its work.",
    vizOpen: "Open analysis",
    vizEmptyTitle: "No visualisations published for this project",
    vizEmptyText: "Series and charts appear here once the project's datasets have a page in Data Explorer. Dedicated visualisations arrive with I-13 (#16).",
    dsCount: (n, m) => `${n} linked · ${m} published`,
    // R5 (17/12/2026): «1 row», «0 rows», «2 rows».
    dsRows: (n) => (n === 1 ? "1 row" : `${num(n, "en")} rows`),
    dsIncubating: "Incubating",
    dsOpen: "Open dataset",
    dsNoPage: "no page",
    dsEmptyTitle: "No datasets registered for this repository",
    dsEmptyText: "Datasets appear here once the project registry declares them.",
    dsNote: "Dataset names, themes, and descriptions are shown in their original language unless an English translation is available.",
  },
};
const tx = (locale) => PROJECT_DETAIL_TEXT[normalizeLocale(locale)];

/** Licenza da verificare: testi del blocco 1 (B1), uguali al Catalogo. */
const license = (locale) => {
  const L = EXPLORER_TEXT[normalizeLocale(locale)];
  return `<span class="dcl-license-pending" title="${L.licenseTitle}" aria-label="${L.licenseLabel}">${icon("triangle-alert")}<span>${L.licenseShort}</span></span>`;
};

/**
 * Destinazione di un link nella lingua della pagina: la controparte tradotta
 * se esiste (`/schede/x` → `/en/data-cards/x`), altrimenti la pagina italiana
 * con `hreflang="it"` e il marcatore « · IT».
 */
export function detailLink(url, locale = "it") {
  const lang = normalizeLocale(locale);
  if (lang === "it") return { href: url, attrs: `href="${esc(url)}"`, marker: "" };
  const translated = counterpartHref(url, lang);
  if (translated) return { href: translated, attrs: `href="${esc(translated)}"`, marker: "" };
  return { href: url, attrs: `href="${esc(url)}" hreflang="it"`, marker: italianMarker(lang) };
}

/** Nome originale fuori dall'italiano: `lang="it"`, salvo che sia lo slug (identificatore). */
const nameSpan = (name, slug, locale) => (normalizeLocale(locale) !== "it" && name !== slug ? `<span lang="it">${esc(name)}</span>` : `<span>${esc(name)}</span>`);

/** Indicatori del progetto dal registro (mai numeri scritti a mano). */
export function projectIndicators(project, rows, locale = "it") {
  const T = tx(locale);
  const n = (x) => num(x, locale);
  return [
    [T.indDatasets, n(project.n_datasets ?? rows.length)],
    [T.indPublished, n(rows.filter((d) => d.published).length)],
    [T.indRows, compact(project.clean_rows, locale)],
    [T.indPeriod, period(project.period)],
    [T.indSources, n((project.sources || []).length)],
    [T.indAnalyses, n((project.analyses || []).length)],
  ];
}

/** Schede correlate: stesso dominio, attive, al massimo 4. */
export function relatedProjects(project, all) {
  return all.filter((p) => p.slug !== project.slug && p.status === "active" && p.domain && p.domain === project.domain).slice(0, 4);
}

export function mountProjectDetail({ project, projects, catalog, cards = {}, locale = "it" }) {
  if (!project) return;
  const T = tx(locale);
  const n = (x) => num(x, locale);
  const rows = projectRows({ project, catalog, cards, locale });
  const byUrl = new Map((catalog.datasets || []).map((d) => [d.url_slug, d]));

  const ind = $("#dcl-proj-indicators");
  if (ind) {
    ind.innerHTML = project.status === "reference"
      ? `<div class="dcl-empty">${icon("database")}<div><div class="dcl-empty-title">${T.refEmptyTitle}</div><p>${T.refEmptyText}</p></div></div>`
      : `<dl class="dcl-ind-grid">${projectIndicators(project, rows, locale).map(([k, v]) => `<div class="dcl-ind"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  }

  const viz = $("#dcl-proj-viz");
  if (viz) {
    const analyses = (project.analyses || []).map((a) => ({ ...a, url: byUrl.get(a.slug)?.page_url || `/dataset/${a.slug}` }));
    viz.innerHTML = analyses.length
      ? `<div class="dcl-stack">${analyses.map((a) => {
        const link = detailLink(a.url, locale);
        return `<a class="dcl-row-card" ${link.attrs}><span class="dcl-row-main"><span class="dcl-row-title">${icon("bar-chart-3", "dcl-icon is-accent")}${nameSpan(a.name, a.slug, locale)}</span><span class="dcl-mono-11">${esc(link.href)}</span></span><span class="dcl-card-go"><span>${T.vizOpen}${link.marker}</span>${icon("arrow-right")}</span></a>`;
      }).join("")}</div>`
      : `<div class="dcl-empty" role="status">${icon("bar-chart-3")}<div><div class="dcl-empty-title">${T.vizEmptyTitle}</div><p>${T.vizEmptyText}</p></div></div>`;
  }

  const ds = $("#dcl-proj-datasets");
  const dsCount = $("#dcl-proj-datasets-count");
  if (dsCount) dsCount.textContent = rows.length ? T.dsCount(n(rows.length), n(rows.filter((d) => d.published).length)) : "";
  if (ds) {
    const note = T.dsNote && rows.some((d) => d.name_lang) ? `<p class="dcl-source-note">${T.dsNote}</p>` : "";
    ds.innerHTML = rows.length
      ? `<div class="dcl-stack">${rows.map((d) => {
        const meta = `<span class="dcl-row-meta"><span>${esc(d.url_slug || d.slug)}</span><span aria-hidden="true">·</span><span>${d.rows == null ? "—" : T.dsRows(d.rows)}</span><span aria-hidden="true">·</span><span class="dcl-tnum">${esc(period(d.period))}</span></span>`;
        const title = d.name_lang ? `<span lang="${d.name_lang}">${esc(d.name)}</span>` : `<span>${esc(d.name)}</span>`;
        const head = `<span class="dcl-row-title">${title}${d.published ? license(locale) : `<span class="dcl-nopage">${T.dsIncubating}</span>`}</span>`;
        if (!d.page_url) return `<div class="dcl-row-card is-static"><span class="dcl-row-main">${head}${meta}</span><span class="dcl-mono-11">${T.dsNoPage}</span></div>`;
        const link = detailLink(d.page_url, locale);
        return `<a class="dcl-row-card" ${link.attrs}><span class="dcl-row-main">${head}${meta}</span><span class="dcl-card-go"><span>${T.dsOpen}${link.marker}</span>${icon("arrow-right")}</span></a>`;
      }).join("")}</div>${note}`
      : `<div class="dcl-empty" role="status">${icon("database")}<div><div class="dcl-empty-title">${T.dsEmptyTitle}</div><p>${T.dsEmptyText}</p></div></div>`;
  }

  const rel = $("#dcl-proj-related");
  const related = relatedProjects(project, projects.projects || []);
  if (rel) {
    rel.closest(".dcl-sec").hidden = related.length === 0;
    rel.innerHTML = related.map((p) => `<a class="dcl-box is-p4 is-gap-sm dcl-rel-proj" href="${projectHref(p.slug, locale)}"><div class="dcl-rel-proj-title">${projectFieldHtml(p, "name", locale)}</div><p class="dcl-text-xs dcl-clamp-2">${projectTeaser(p, locale)}</p><div class="dcl-proj-topics">${[p.domain, ...(p.sources || [])].filter(Boolean).slice(0, 3).map((t) => `<span class="dcl-topic-chip is-static">${esc(t)}</span>`).join("")}</div></a>`).join("");
  }
}
