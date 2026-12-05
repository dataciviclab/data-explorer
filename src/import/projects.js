/**
 * projects.js — Catalogo progetti (U-03), trasposto da ProjectsCatalogPage in
 * `src/pages/ProjectPages.tsx` di platform-prototype su projects.json e
 * catalog.json reali.
 *
 * Conserva le funzioni della pagina precedente: progetti in evidenza in testa,
 * filtro per dominio (qui: tema), ricerca e ordinamento per dataset,
 * pubblicati, righe clean e periodo (prima: colonne ordinabili della tabella).
 */
/* global document */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel, root = document) => root.querySelector(sel);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");
const compact = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1).replace(".", ",")} mld` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} mln` : num(n));

export const PROJECT_SORTS = [
  { id: "default", label: "attive in evidenza → slug" },
  { id: "datasets", label: "più dataset" },
  { id: "published", label: "più dataset pubblicati" },
  { id: "rows", label: "più righe clean" },
  { id: "recent", label: "periodo più recente" },
];

/** Tema di un progetto: il dominio (come il filtro "Dominio" di prima). */
export const projectTopics = (p) => [p.domain].filter(Boolean);

/** Pubblicati secondo il catalogo Explorer (include le schede), come prima. */
export function withCatalogState(projects, catalog) {
  const byUrl = new Map(catalog.datasets.map((d) => [d.url_slug, d]));
  return projects.map((p) => ({
    ...p,
    n_published: (p.datasets || []).filter((d) => byUrl.get(d.url_slug)?.published ?? d.published).length,
  }));
}

export function filterProjects(list, { query = "", topic = "all", status = "all", sort = "default" } = {}) {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  const out = list.filter((p) => {
    if (status !== "all" && p.status !== status) return false;
    if (topic !== "all" && !projectTopics(p).includes(topic)) return false;
    if (!terms.length) return true;
    const hay = norm([p.name, p.slug, p.description, p.hook, p.url, ...projectTopics(p), ...(p.datasets || []).map((d) => d.name)].join(" "));
    return terms.every((t) => hay.includes(t));
  });
  const by = {
    datasets: (a, b) => (b.n_datasets || 0) - (a.n_datasets || 0),
    published: (a, b) => (b.n_published || 0) - (a.n_published || 0),
    rows: (a, b) => (b.clean_rows || 0) - (a.clean_rows || 0),
    recent: (a, b) => (b.period?.end || 0) - (a.period?.end || 0),
    default: (a, b) => Number(b.status === "active") - Number(a.status === "active") || Number(b.featured) - Number(a.featured),
  }[sort] || (() => 0);
  return out.sort((a, b) => by(a, b) || a.slug.localeCompare(b.slug));
}

function statusPill(p) {
  const ref = p.status === "reference";
  const shape = ref ? '<svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true"><polygon points="5,1 9,9 1,9" fill="currentColor"/></svg>' : '<svg width="7" height="7" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="currentColor"/></svg>';
  return `<span class="dcl-pill ${ref ? "is-warning" : "is-verified"}">${shape}<span>${ref ? "Riferimento storico" : "Attivo"}</span></span>`;
}

function card(p, activeTopic) {
  const href = `/progetti/${encodeURIComponent(p.slug)}`;
  const stats = [
    ["Dataset", num(p.n_datasets || 0)],
    ["Pubblicati in Explorer", num(p.n_published || 0)],
    ["Righe clean", p.clean_rows ? compact(p.clean_rows) : "—"],
    ["Periodo", periodLabel(p.period)],
  ];
  const repo = (p.url || "").replace(/^https?:\/\/(www\.)?github\.com\//, "");
  return `
    <article class="dcl-card dcl-proj-card${p.featured ? " is-featured" : ""}">
      <div class="dcl-proj-body">
        <div class="dcl-proj-top"><span class="dcl-chip is-upper">Scheda progetto</span>${statusPill(p)}</div>
        <h2 class="dcl-card-title"><a href="${href}">${esc(p.name)}</a></h2>
        <p class="dcl-card-desc is-plain">${esc(p.hook || p.description)}</p>
        <dl class="dcl-proj-stats">${stats.map(([l, v]) => `<div><dt>${esc(l)}</dt><dd title="${esc(v)}">${esc(v)}</dd></div>`).join("")}</dl>
        <div class="dcl-proj-topics">${projectTopics(p).map((t) => `<button type="button" class="dcl-topic-chip" data-topic="${esc(t)}" aria-pressed="${t === activeTopic}">${esc(t)}</button>`).join("")}${(p.sources || []).slice(0, 3).map((s) => `<span class="dcl-topic-chip is-static">${esc(s)}</span>`).join("")}</div>
      </div>
      <div class="dcl-card-foot is-xs"><span class="dcl-mono-muted" title="${esc(p.url)}">${esc(repo)}</span><a class="dcl-card-go" href="${href}"><span>Scheda</span>${icon("arrow-right")}</a></div>
    </article>`;
}

export function mountProjects({ projects, catalog }) {
  const root = $("#dcl-projects");
  if (!root) return;
  const list = withCatalogState(projects.projects, catalog);
  const active = list.filter((p) => p.status === "active").length;
  const reference = list.filter((p) => p.status === "reference").length;
  const topics = [...new Set(list.flatMap(projectTopics))].sort((a, b) => a.localeCompare(b, "it"));
  const state = { query: "", topic: "all", status: "all", sort: "default" };
  const set = (id, v) => { const el = $(`#${id}`); if (el) el.textContent = v; };
  set("dcl-proj-total", num(list.length));
  set("dcl-proj-total-2", num(list.length));
  set("dcl-proj-total-3", num(list.length));
  set("dcl-proj-active", num(active));
  set("dcl-proj-reference", num(reference));
  set("dcl-proj-topics-count", num(topics.length));

  $("#dcl-proj-status").innerHTML = [["all", `Tutte (${num(list.length)})`], ["active", `Attivo (${num(active)})`], ["reference", `Riferimento storico (${num(reference)})`]]
    .map(([id, l]) => `<button type="button" class="dcl-seg" data-status="${id}" aria-pressed="${id === "all"}">${esc(l)}</button>`).join("");
  $("#dcl-proj-topics").innerHTML = [["all", "tutti"], ...topics.map((t) => [t, t])]
    .map(([id, l]) => `<button type="button" class="dcl-seg is-mono" data-topic-filter="${esc(id)}" aria-pressed="${id === "all"}">${esc(l)}</button>`).join("");

  const input = $("#dcl-proj-search");
  const clear = $("#dcl-proj-search-clear");
  const grid = $("#dcl-proj-grid");
  const render = () => {
    const out = filterProjects(list, state);
    const n = (state.query.trim() ? 1 : 0) + (state.topic !== "all" ? 1 : 0) + (state.status !== "all" ? 1 : 0);
    root.querySelectorAll("[data-dcl-active-count]").forEach((el) => { el.textContent = n ? ` (${n})` : ""; });
    root.querySelectorAll("[data-dcl-reset]").forEach((el) => { el.hidden = n === 0; });
    root.querySelectorAll("[data-status]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.status === state.status)));
    root.querySelectorAll("[data-topic-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.topicFilter === state.topic)));
    if (clear) clear.hidden = state.query.length === 0;
    set("dcl-proj-shown", num(out.length));
    grid.innerHTML = out.length
      ? `<div class="dcl-card-grid">${out.map((p) => card(p, state.topic)).join("")}</div>`
      : `<div class="dcl-state"><div class="dcl-state-title">Nessuna scheda progetto corrisponde ai filtri attivi</div><p>Prova ad ampliare la ricerca o azzera i filtri per visualizzare tutte le schede del catalogo.</p><button type="button" class="dcl-btn-ghost" data-dcl-reset-all>Azzera filtri</button></div>`;
  };
  const reset = () => { state.query = ""; state.topic = "all"; state.status = "all"; if (input) input.value = ""; render(); };
  input?.addEventListener("input", () => { state.query = input.value; render(); });
  clear?.addEventListener("click", () => { input.value = ""; state.query = ""; render(); input.focus(); });
  $("#dcl-proj-sort")?.addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  const toggle = $("#dcl-proj-filter-toggle");
  toggle?.addEventListener("click", () => {
    const body = $("#dcl-proj-filters");
    const open = !body.classList.contains("is-open");
    body.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.classList.toggle("is-open", open);
  });
  root.addEventListener("click", (e) => {
    const s = e.target.closest("[data-status]");
    if (s) { state.status = s.dataset.status; render(); return; }
    const t = e.target.closest("[data-topic-filter]") || e.target.closest("[data-topic]");
    if (t) { state.topic = t.dataset.topicFilter ?? t.dataset.topic; render(); return; }
    if (e.target.closest("[data-dcl-reset]") || e.target.closest("[data-dcl-reset-all]")) reset();
  });
  render();
}
