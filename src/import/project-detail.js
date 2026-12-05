/**
 * project-detail.js — blocchi della scheda progetto (U-03), trasposti da
 * ProjectDetailPage in `src/pages/ProjectPages.tsx` di platform-prototype:
 * indicatori, visualizzazioni e serie, dataset associati, schede correlate.
 *
 * Dati reali: projects.json, catalog.json, cards.json. La logica delle righe
 * dei dataset è quella di project-page.js (projectRows), non duplicata.
 */
/* global document */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";
import { projectRows } from "./project-page.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel) => document.querySelector(sel);
const period = (p) => (p && p.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");
const compact = (v) => (v == null ? "—" : v >= 1e9 ? `${(v / 1e9).toFixed(1).replace(".", ",")} mld` : v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(".", ",")} mln` : num(v));
const LICENSE = `<span class="dcl-license-pending" title="Licenza da verificare: la licenza per dataset arriva con I-12 (#14)" aria-label="Licenza da verificare">${icon("triangle-alert")}<span>Licenza ?</span></span>`;

/** Indicatori del progetto dal registro (mai numeri scritti a mano). */
export function projectIndicators(project, rows) {
  return [
    ["Dataset nel registro", num(project.n_datasets ?? rows.length)],
    ["Pubblicati in Explorer", num(rows.filter((d) => d.published).length)],
    ["Righe clean", compact(project.clean_rows)],
    ["Periodo dichiarato", period(project.period)],
    ["Fonti", num((project.sources || []).length)],
    ["Analisi collegate", num((project.analyses || []).length)],
  ];
}

/** Schede correlate: stesso dominio, attive, al massimo 4. */
export function relatedProjects(project, all) {
  return all.filter((p) => p.slug !== project.slug && p.status === "active" && p.domain && p.domain === project.domain).slice(0, 4);
}

export function mountProjectDetail({ project, projects, catalog, cards = {} }) {
  if (!project) return;
  const rows = projectRows({ project, catalog, cards });
  const byUrl = new Map((catalog.datasets || []).map((d) => [d.url_slug, d]));

  const ind = $("#dcl-proj-indicators");
  if (ind) {
    ind.innerHTML = project.status === "reference"
      ? `<div class="dcl-empty">${icon("database")}<div><div class="dcl-empty-title">Progetto storico di riferimento</div><p>Nessun dato pubblicato per questo progetto: i dati e le analisi sono nel progetto che ne continua il lavoro.</p></div></div>`
      : `<dl class="dcl-ind-grid">${projectIndicators(project, rows).map(([k, v]) => `<div class="dcl-ind"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
  }

  const viz = $("#dcl-proj-viz");
  if (viz) {
    const analyses = (project.analyses || []).map((a) => ({ ...a, url: byUrl.get(a.slug)?.page_url || `/dataset/${a.slug}` }));
    viz.innerHTML = analyses.length
      ? `<div class="dcl-stack">${analyses.map((a) => `<a class="dcl-row-card" href="${esc(a.url)}"><span class="dcl-row-main"><span class="dcl-row-title">${icon("bar-chart-3", "dcl-icon is-accent")}<span>${esc(a.name)}</span></span><span class="dcl-mono-11">${esc(a.url)}</span></span><span class="dcl-card-go"><span>Apri analisi</span>${icon("arrow-right")}</span></a>`).join("")}</div>`
      : `<div class="dcl-empty" role="status">${icon("bar-chart-3")}<div><div class="dcl-empty-title">Nessuna visualizzazione pubblicata per questo progetto</div><p>Le serie e i grafici compaiono qui quando i dataset del progetto hanno una pagina nell'Explorer. Le visualizzazioni dedicate arrivano con I-13 (#16).</p></div></div>`;
  }

  const ds = $("#dcl-proj-datasets");
  const dsCount = $("#dcl-proj-datasets-count");
  if (dsCount) dsCount.textContent = rows.length ? `${num(rows.length)} collegati · ${num(rows.filter((d) => d.published).length)} pubblicati` : "";
  if (ds) {
    ds.innerHTML = rows.length
      ? `<div class="dcl-stack">${rows.map((d) => {
        const meta = `<span class="dcl-row-meta"><span>${esc(d.url_slug || d.slug)}</span><span aria-hidden="true">·</span><span>${d.rows == null ? "—" : `${num(d.rows)} righe`}</span><span aria-hidden="true">·</span><span class="dcl-tnum">${esc(period(d.period))}</span></span>`;
        const head = `<span class="dcl-row-title"><span>${esc(d.name)}</span>${d.published ? LICENSE : '<span class="dcl-nopage">In incubazione</span>'}</span>`;
        return d.page_url
          ? `<a class="dcl-row-card" href="${esc(d.page_url)}"><span class="dcl-row-main">${head}${meta}</span><span class="dcl-card-go"><span>Apri dataset</span>${icon("arrow-right")}</span></a>`
          : `<div class="dcl-row-card is-static"><span class="dcl-row-main">${head}${meta}</span><span class="dcl-mono-11">senza pagina</span></div>`;
      }).join("")}</div>`
      : `<div class="dcl-empty" role="status">${icon("database")}<div><div class="dcl-empty-title">Nessun dataset registrato per questo repo</div><p>I dataset compaiono qui quando il registro del progetto li dichiara.</p></div></div>`;
  }

  const rel = $("#dcl-proj-related");
  const related = relatedProjects(project, projects.projects || []);
  if (rel) {
    rel.closest(".dcl-sec").hidden = related.length === 0;
    rel.innerHTML = related.map((p) => `<a class="dcl-box is-p4 is-gap-sm dcl-rel-proj" href="/progetti/${encodeURIComponent(p.slug)}"><div class="dcl-rel-proj-title">${esc(p.name)}</div><p class="dcl-text-xs dcl-clamp-2">${esc(p.hook || p.description)}</p><div class="dcl-proj-topics">${[p.domain, ...(p.sources || [])].filter(Boolean).slice(0, 3).map((t) => `<span class="dcl-topic-chip is-static">${esc(t)}</span>`).join("")}</div></a>`).join("");
  }
}
