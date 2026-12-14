/**
 * explorer.js — Esplora (hub) e Catalogo dataset (U-03), trasposti da
 * `src/pages/ExplorerHubPage.tsx` di platform-prototype (ExplorerHubPage e
 * CatalogPage) sul catalogo reale dell'Explorer (catalog.json, themes.json).
 *
 * Il catalogo sostituisce "Tutti i dataset" della vecchia homepage con le
 * stesse funzioni (ricerca, filtro per tema e per stato, quantità mostrata)
 * più ordinamento e vista griglia/lista del prototipo.
 */
/* global document */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel, root = document) => root.querySelector(sel);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");
const NO_THEME = "Senza tema";

export const STATES = [
  { id: "all", label: "Tutti gli stati" },
  { id: "published", label: "Pubblicati in Explorer" },
  { id: "incubating", label: "In incubazione" },
];

export const SORTS = [
  { id: "recent", label: "Anno più recente" },
  { id: "name", label: "Ordine alfabetico" },
  { id: "span", label: "Serie storica più ampia" },
];

/** Destinazione di un dataset: pagina, altrimenti scheda, altrimenti nessuna. */
export function datasetHref(d) {
  if (d.page_url) return d.page_url;
  if (d.has_card && d.url_slug) return `/schede/${d.url_slug}`;
  return null;
}

/** Conteggio dataset per tema (tutti e pubblicati), nell'ordine di themes.json. */
export function themeBreakdown(catalog, themes) {
  return themes.map((t) => {
    const list = catalog.datasets.filter((d) => d.theme === t.slug);
    return { slug: t.slug, name: t.name, total: list.length, published: list.filter((d) => d.published).length };
  });
}

/** Filtri e ordinamento del catalogo (CatalogPage del prototipo). */
export function filterCatalog(datasets, { search = "", theme = "all", state = "all", sort = "recent" } = {}) {
  const terms = norm(search).split(/\s+/).filter(Boolean);
  const list = datasets.filter((d) => {
    if (theme !== "all" && (d.theme || "") !== (theme === "none" ? "" : theme)) return false;
    if (state === "published" && !d.published) return false;
    if (state === "incubating" && d.published) return false;
    if (!terms.length) return true;
    const text = norm([d.name, d.slug, d.url_slug, d.description, d.source_id, d.theme_name, ...(d.tags || [])].join(" "));
    return terms.every((t) => text.includes(t));
  });
  const span = (d) => (d.period?.end || 0) - (d.period?.start || 0);
  if (sort === "name") return list.sort((a, b) => a.name.localeCompare(b.name, "it"));
  if (sort === "span") return list.sort((a, b) => span(b) - span(a) || a.name.localeCompare(b.name, "it"));
  return list.sort((a, b) => (b.period?.end || 0) - (a.period?.end || 0) || Number(b.published) - Number(a.published) || a.name.localeCompare(b.name, "it"));
}

const LICENSE = `<span class="dcl-license-pending" title="Licenza da verificare: la licenza per dataset arriva con I-12 (#14)" aria-label="Licenza da verificare">${icon("triangle-alert")}<span>Licenza ?</span></span>`;
const stateLabel = (d) => (d.published ? "Pubblicato" : "In incubazione");

// ── Esplora (hub) ───────────────────────────────────────────────────────────

export function mountHub({ catalog, themes }) {
  const set = (id, v) => { const el = $(`#${id}`); if (el) el.textContent = v; };
  set("dcl-hub-date", String(catalog.updated_at || "").slice(0, 10));
  set("dcl-hub-total", num(catalog.total));
  set("dcl-hub-published", num(catalog.published));
  set("dcl-hub-catalog-kpi", `${num(catalog.published)} / ${num(catalog.total)}`);
  set("dcl-hub-themes-count", `${num(catalog.published)} pubblicati su ${num(catalog.total)} dataset in catalog.json`);
  const target = $("#dcl-hub-themes");
  if (!target) return;
  target.innerHTML = themeBreakdown(catalog, themes).map(topicLink).join("");
}

/** Riquadro di un tema (hub ed elenco "Esplora per tema" delle pagine tematiche). */
function topicLink(t) {
  return `
    <a class="dcl-topic" href="/temi/${encodeURIComponent(t.slug)}"><span class="dcl-topic-name">${esc(t.name)}</span><span class="dcl-topic-count" title="${num(t.published)} pubblicati su ${num(t.total)}">${num(t.published)}<span class="dcl-topic-total">/${num(t.total)}</span></span></a>`;
}

// ── Catalogo dataset ───────────────────────────────────────────────────────

/** Stato della pagina: pagina dataset, scheda, oppure esplicitamente nessuna. */
export function pageState(d) {
  if (d.page_url) return { kind: "page", label: "Pagina dataset" };
  if (d.has_card && d.url_slug) return { kind: "card", label: "Scheda dataset" };
  return { kind: "none", label: "Senza scheda" };
}
const pageBadge = (d) => {
  const st = pageState(d);
  return st.kind === "none" ? `<span class="dcl-nopage" title="Questo dataset non ha ancora una pagina né una scheda nell'Explorer">${st.label}</span>` : "";
};

export function card(d, level = 2) {
  const href = datasetHref(d);
  const title = href ? `<a href="${esc(href)}">${esc(d.name)}</a>` : `<span>${esc(d.name)}</span> ${pageBadge(d)}`;
  return `
    <article class="dcl-card dcl-cat-card">
      <div class="dcl-dataset-body">
        <div class="dcl-dataset-meta"><span class="dcl-accent-text">${esc(d.theme_name || NO_THEME)}</span><span class="dcl-tnum">${esc(periodLabel(d.period))}</span></div>
        <h${level} class="dcl-card-title is-sm">${title}</h${level}>
        <div class="dcl-mono-muted">${esc(d.url_slug || d.slug)}</div>
        ${d.description ? `<p class="dcl-card-desc is-plain">${esc(d.description)}</p>` : ""}
      </div>
      <div class="dcl-card-foot"><span class="dcl-mono-muted">${esc((d.source_id || "—").toUpperCase())} · ${stateLabel(d)}</span>${LICENSE}</div>
    </article>`;
}

function row(d) {
  const href = datasetHref(d);
  const name = href ? `<a class="dcl-cat-name" href="${esc(href)}">${esc(d.name)}</a>` : `<span class="dcl-cat-name">${esc(d.name)} ${pageBadge(d)}</span>`;
  return `<tr><td>${name}<div class="dcl-mono-muted">${esc(d.url_slug || d.slug)}</div></td><td>${esc((d.source_id || "—").toUpperCase())}</td><td class="dcl-tnum">${esc(periodLabel(d.period))}</td><td class="dcl-num dcl-tnum">${num((d.columns || []).length)}</td><td class="dcl-num">${LICENSE}</td></tr>`;
}

export function mountCatalog({ catalog, themes }) {
  const root = $("#dcl-catalog");
  if (!root) return;
  const state = { search: "", theme: "all", state: "all", sort: "recent", view: "grid", limit: 24 };
  const set = (id, v) => { const el = $(`#${id}`); if (el) el.textContent = v; };
  set("dcl-cat-date", String(catalog.updated_at || "").slice(0, 10));
  set("dcl-cat-total", num(catalog.total));
  set("dcl-cat-published", num(catalog.published));

  const themeCounts = themeBreakdown(catalog, themes);
  const noTheme = catalog.datasets.filter((d) => !d.theme).length;
  const themeButtons = [
    ["all", `Tutti i temi (${num(catalog.total)})`],
    ...themeCounts.map((t) => [t.slug, `${t.name} (${num(t.total)})`]),
    ...(noTheme ? [["none", `${NO_THEME} (${num(noTheme)})`]] : []),
  ];
  $("#dcl-cat-themes").innerHTML = themeButtons.map(([id, label]) => `<button type="button" class="dcl-filter-opt" data-theme-filter="${esc(id)}" aria-pressed="${id === "all"}">${esc(label)}</button>`).join("");
  $("#dcl-cat-states").innerHTML = STATES.map((s) => `<button type="button" class="dcl-filter-opt" data-state-filter="${s.id}" aria-pressed="${s.id === "all"}">${esc(s.label)}</button>`).join("");

  const input = $("#dcl-cat-search");
  const clear = $("#dcl-cat-search-clear");
  const results = $("#dcl-cat-results");
  const more = $("#dcl-cat-more");
  const status = $("#dcl-cat-status");

  const render = ({ announce = false } = {}) => {
    const list = filterCatalog(catalog.datasets, state);
    const active = (state.search.trim() ? 1 : 0) + (state.theme !== "all" ? 1 : 0) + (state.state !== "all" ? 1 : 0);
    root.querySelectorAll("[data-dcl-active-count]").forEach((el) => { el.textContent = active ? `(${active})` : ""; });
    root.querySelectorAll("[data-dcl-reset-mobile]").forEach((el) => { el.hidden = active === 0; });
    $("#dcl-cat-filter-toggle")?.classList.toggle("has-active", active > 0);
    root.querySelectorAll("[data-theme-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.themeFilter === state.theme)));
    root.querySelectorAll("[data-state-filter]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.stateFilter === state.state)));
    root.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === state.view)));
    if (clear) clear.hidden = state.search.length === 0;
    const shown = list.slice(0, state.limit);
    set("dcl-cat-count", num(list.length));
    set("dcl-cat-shown", list.length > shown.length ? ` · ne vedi ${num(shown.length)}` : "");
    if (!list.length) {
      results.innerHTML = `<div class="dcl-state"><div class="dcl-state-title">Nessun risultato</div><p>Nessun dataset corrisponde ai filtri selezionati. Azzera i filtri per consultare tutto il catalogo.</p><button type="button" class="dcl-btn-ghost" data-dcl-reset>Azzera filtri</button></div>`;
    } else if (state.view === "grid") {
      results.innerHTML = `<div class="dcl-cat-grid">${shown.map((d) => card(d)).join("")}</div>`;
    } else {
      results.innerHTML = `<div class="dcl-table-frame"><div class="dcl-table-scroll"><table class="dcl-table"><thead><tr><th>Dataset</th><th>Fonte</th><th>Periodo</th><th class="dcl-num">Colonne</th><th class="dcl-num">Licenza</th></tr></thead><tbody>${shown.map(row).join("")}</tbody></table></div></div>`;
    }
    if (more) {
      more.hidden = list.length <= shown.length;
      more.textContent = `Mostra altri ${num(Math.min(24, list.length - shown.length))}`;
    }
    // A13: la regione di stato parla solo dopo «Mostra altri»; filtri, ricerca,
    // ordinamento e vista la svuotano (lo svuotamento non viene annunciato).
    if (status) status.textContent = announce ? `Mostrati ${num(shown.length)} di ${num(list.length)} dataset` : "";
    return shown.length;
  };

  // A13: dopo «Mostra altri» il focus va alla prima voce nuova (titolo della
  // scheda o prima cella della riga: alcune voci non hanno link), non resta sul
  // pulsante che scende o scompare. tabindex -1 solo finché la voce ha il focus.
  const focusItem = (index) => {
    const target = state.view === "grid"
      ? results.querySelectorAll(".dcl-cat-card")[index]?.querySelector(".dcl-card-title")
      : results.querySelectorAll("tbody tr")[index]?.querySelector("td");
    if (!target) return;
    target.tabIndex = -1;
    target.addEventListener("blur", () => target.removeAttribute("tabindex"), { once: true });
    target.focus();
  };

  const reset = () => { state.search = ""; state.theme = "all"; state.state = "all"; state.limit = 24; if (input) input.value = ""; render(); };
  input?.addEventListener("input", () => { state.search = input.value; state.limit = 24; render(); });
  clear?.addEventListener("click", () => { input.value = ""; state.search = ""; render(); input.focus(); });
  $("#dcl-cat-sort")?.addEventListener("change", (e) => { state.sort = e.target.value; render(); });
  more?.addEventListener("click", () => {
    const prev = Math.min(state.limit, filterCatalog(catalog.datasets, state).length);
    state.limit += 24;
    if (render({ announce: true }) > prev) focusItem(prev);
  });
  const toggle = $("#dcl-cat-filter-toggle");
  toggle?.addEventListener("click", () => {
    const panel = $("#dcl-cat-filters");
    const open = !panel.classList.contains("is-open");
    panel.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.classList.toggle("is-open", open);
  });
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-theme-filter]");
    if (t) { state.theme = t.dataset.themeFilter; state.limit = 24; render(); return; }
    const s = e.target.closest("[data-state-filter]");
    if (s) { state.state = s.dataset.stateFilter; state.limit = 24; render(); return; }
    const v = e.target.closest("[data-view]");
    if (v) { state.view = v.dataset.view; render(); return; }
    if (e.target.closest("[data-dcl-reset]")) reset();
  });
  render();
}

// ── Pagine tematiche /temi/<slug> (D-U03-TEMI-01, opzione A) ───────────────
// Nessuna pagina tema nel prototipo: il corpo usa i componenti del catalogo
// (schede dataset, riquadri dei temi dell'hub) e gli indicatori della scheda
// progetto. Contenuti e regole di calcolo invariati rispetto a #311.

/** Dataset con pagina, periodo complessivo e fonti di un tema (logica di #311). */
export function themeSummary(theme, catalog) {
  const datasets = (theme.datasets || [])
    .map((s) => catalog.datasets.find((d) => d.url_slug === s))
    .filter((d) => d && d.page_url);
  // Il periodo è quello del catalogo ({start,end}): un dataset senza periodo non produce NaN.
  const periodi = datasets.map((d) => d.period).filter((p) => p && p.start && p.end);
  // `source` non è più pubblicato da ACB per la maggior parte dei dataset: si ricade su `source_id`.
  const sources = [...new Set(datasets.map((d) => d.source || d.source_id).filter(Boolean))];
  const period = periodi.length
    ? `${Math.min(...periodi.map((p) => Number(p.start)))}–${Math.max(...periodi.map((p) => Number(p.end)))}`
    : "—";
  return { datasets, period, sources };
}

export function mountTheme({ theme, catalog, themes }) {
  const { datasets, period, sources } = themeSummary(theme, catalog);
  const intro = $("#dcl-theme-intro");
  if (intro) intro.textContent = theme.intro || "";
  const ind = $("#dcl-theme-indicators");
  if (ind) ind.innerHTML = [["Dataset", num(datasets.length)], ["Periodo", period], ["Fonti", num(sources.length)]]
    .map(([k, v]) => `<div class="dcl-ind"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  const list = $("#dcl-theme-datasets");
  if (list) {
    list.innerHTML = datasets.length
      ? `<div class="dcl-cat-grid">${datasets.map((d) => card(d, 3)).join("")}</div>`
      : `<div class="dcl-empty" role="status">${icon("database")}<div><div class="dcl-empty-title">Nessun dataset pubblicato per questo tema</div><p>I dataset compaiono qui quando hanno una pagina nell'Explorer. Il catalogo completo è in <a class="dcl-inline-link" href="/catalogo">Catalogo dataset</a>.</p></div></div>`;
  }
  const others = $("#dcl-theme-others");
  if (others) {
    others.innerHTML = themeBreakdown(catalog, themes).filter((t) => t.slug !== theme.slug).map(topicLink).join("");
  }
}
