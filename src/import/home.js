/**
 * home.js — blocchi dati della homepage (U-03), trasposti da
 * `src/pages/HomePage.tsx`, `src/components/Visualizations.tsx` e
 * `GlobalSearch.tsx` di platform-prototype.
 *
 * Regola: solo dati reali già prodotti dall'Explorer (catalog.json,
 * projects.json, GeoJSON delle regioni). Dove il producer non esiste ancora
 * (Osservatorio I-17, KPI I-16) il blocco mantiene la sua composizione e
 * dichiara lo stato di attesa, senza numeri inventati.
 */

/* global document */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel) => document.querySelector(sel);

// ── Mappa delle 20 regioni (ItalyRegionalGeoMap, modalità neutra) ──────────

/** Proiezione equirettangolare del prototipo (viewBox 0 0 340 385). */
export function projectItaly(lon, lat) {
  const x = 28 + (lon - 6.6) * 23.8;
  const y = 20 + (47.15 - lat) * 32.0;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
}

export function ringToSvgPath(ring) {
  const d = ring.map(([lon, lat], i) => {
    const [x, y] = projectItaly(lon, lat);
    return `${i === 0 ? "M" : "L"} ${x} ${y}`;
  }).join(" ");
  return `${d} Z`;
}

/** Fonti del catalogo per numero di dataset pubblicati (dato reale). */
export function catalogSources(catalog) {
  const counts = new Map();
  for (const d of catalog.datasets) {
    if (!d.published || !d.source_id) continue;
    counts.set(d.source_id, (counts.get(d.source_id) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function renderMap(target, geo, catalog) {
  if (!target) return;
  const sources = catalogSources(catalog);
  const published = catalog.datasets.filter((d) => d.published).length;
  const ticksLat = [46, 42, 38].map((lat) => {
    const [, y] = projectItaly(6.6, lat);
    return `<g><line x1="0" y1="${y}" x2="6" y2="${y}" class="dcl-map-tick"/><text x="10" y="${y + 3}" class="dcl-map-ticklabel">${lat}°N</text></g>`;
  }).join("");
  const ticksLon = [8, 12, 16].map((lon) => {
    const [x] = projectItaly(lon, 47.15);
    return `<g><line x1="${x}" y1="0" x2="${x}" y2="6" class="dcl-map-tick"/><text x="${x}" y="15" text-anchor="middle" class="dcl-map-ticklabel">${lon}°E</text></g>`;
  }).join("");
  const regions = geo.features.map((f) => {
    const p = f.properties;
    return `<path class="dcl-map-region" d="${ringToSvgPath(f.geometry.coordinates[0])}" tabindex="0" role="button" data-code="${esc(p.code)}" aria-label="${esc(`${p.name} (${p.nuts2}, ${p.macro_it})`)}"><title>${esc(`${p.name} · ISTAT ${p.code} · ${p.nuts2} (${p.macro_it})`)}</title></path>`;
  }).join("");
  const [rx, ry] = projectItaly(12.49, 41.9);
  target.innerHTML = `<svg viewBox="0 0 340 385" class="dcl-map-svg" role="img" aria-label="Mappa geografica reale delle 20 regioni italiane (GeoJSON semplificato locale), usata come mappa di copertura e orientamento senza valori regionali stimati">${ticksLat}${ticksLon}${regions}<circle cx="${rx}" cy="${ry}" r="2.8" class="dcl-map-rome"/><circle cx="${rx}" cy="${ry}" r="6.5" class="dcl-map-rome-ring"/><g transform="translate(198, 74)" class="dcl-map-label"><text x="0" y="0" class="dcl-map-label-title">Copertura nazionale</text><text x="0" y="12.5" class="dcl-map-label-sub">20 regioni · ${sources.length} fonti nel catalogo</text><text x="0" y="24" class="dcl-map-label-sub">${num(published)} dataset pubblicati</text></g></svg>`;

  const inspector = target.parentElement.querySelector(".dcl-map-inspector");
  const hint = inspector?.innerHTML;
  const byCode = new Map(geo.features.map((f) => [f.properties.code, f.properties]));
  let pinned = null;
  const show = (code) => {
    target.querySelectorAll(".dcl-map-region").forEach((el) => el.classList.toggle("is-selected", el.dataset.code === code));
    if (!inspector) return;
    const p = byCode.get(code);
    inspector.innerHTML = p
      ? `<span class="dcl-map-inspector-name">${esc(p.name)}</span><span class="dcl-map-inspector-meta">ISTAT ${esc(p.code)} · ${esc(p.nuts2)} · ${esc(p.macro_it)}</span>`
      : hint;
  };
  target.querySelectorAll(".dcl-map-region").forEach((el) => {
    const code = el.dataset.code;
    el.addEventListener("mouseenter", () => show(code));
    el.addEventListener("mouseleave", () => show(pinned));
    el.addEventListener("focus", () => show(code));
    el.addEventListener("blur", () => show(pinned));
    const toggle = () => { pinned = pinned === code ? null : code; show(pinned ?? code); };
    el.addEventListener("click", toggle);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
    });
  });
}

// ── Fascia KPI (popolazioni distinte) ───────────────────────────────────────

/** KPI: solo quelli calcolabili dai dati dell'Explorer; gli altri in attesa. */
export function homeKpis(catalog, projectsDoc) {
  const projects = projectsDoc.projects;
  const active = projects.filter((p) => p.status === "active").length;
  const pages = catalog.datasets.filter((d) => d.has_page).length;
  return [
    {
      label: "Schede progetto", status: "al build", value: num(projects.length),
      population: `${num(active)} attive · ${num(projects.length - active)} riferimento storico`,
      source: "src/data/projects.json",
    },
    { label: "Registro dataset-incubator", pending: "Producer KPI: I-16 (#6)", source: "dataset-incubator · registry" },
    { label: "Fonti nel radar", pending: "Osservatorio fonti: I-17 (#7)", source: "source-observatory" },
    {
      label: "Catalogo Explorer", status: "al build", value: num(catalog.total),
      population: `${num(catalog.published)} pubblicati · ${num(catalog.incubating)} in incubazione · ${num(pages)} pagine Explorer`,
      source: "src/data/catalog.json",
    },
    { label: "Repository GitHub", pending: "Producer KPI: I-16 (#6)", source: "organizzazione dataciviclab" },
  ];
}

export function renderKpis(target, kpis) {
  if (!target) return;
  target.innerHTML = kpis.map((k) => `
    <div class="dcl-kpi${k.pending ? " is-pending" : ""}" title="${esc(k.pending ? `In attesa — ${k.pending}` : `Fonte: ${k.source}`)}">
      <div class="dcl-kpi-top">
        <div class="dcl-kpi-head"><span class="dcl-kpi-label">${esc(k.label)}</span><span class="dcl-kpi-badge">${k.pending ? "in attesa" : esc(k.status)}</span></div>
        <div class="dcl-kpi-value">${k.pending ? "—" : esc(k.value)}</div>
        <p class="dcl-kpi-pop">${esc(k.pending || k.population)}</p>
      </div>
      <div class="dcl-kpi-src">${icon("info")}<span>${esc(k.source)}</span></div>
    </div>`).join("");
}

// ── Progetti e analisi (max 6) ──────────────────────────────────────────────

/**
 * Selezione come `selectHomeFeaturedProjects` del prototipo (attivi e in
 * evidenza). Le schede in evidenza oggi sono meno di sei: il resto si riempie
 * con i progetti attivi che hanno più dataset pubblicati.
 */
export function selectHomeProjects(projects, max = 6) {
  const active = projects.filter((p) => p.status === "active");
  const featured = active.filter((p) => p.featured);
  const rest = active
    .filter((p) => !p.featured)
    .sort((a, b) => (b.n_published || 0) - (a.n_published || 0) || a.slug.localeCompare(b.slug));
  return [...featured, ...rest].slice(0, max);
}

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

export function renderProjects(target, projectsDoc) {
  if (!target) return;
  const items = selectHomeProjects(projectsDoc.projects);
  target.innerHTML = items.map((p) => {
    const topics = [p.domain, ...(p.sources || [])].filter(Boolean).slice(0, 2).map((t) => `<span>#${esc(t)}</span>`).join("");
    return `
    <a class="dcl-card dcl-project" href="/progetti/${encodeURIComponent(p.slug)}">
      <div class="dcl-project-body">
        <div class="dcl-project-meta"><span class="dcl-chip">Scheda progetto</span><span class="dcl-status-ok">● Attivo</span></div>
        <div class="dcl-project-text"><h3 class="dcl-card-title">${esc(p.name)}</h3><p class="dcl-card-desc">${esc(p.description)}</p></div>
        <div class="dcl-project-stats">
          <div class="dcl-stat"><div class="dcl-stat-value">${num(p.n_published || 0)} / ${num(p.n_datasets || 0)}</div><div class="dcl-stat-label">dataset pubblicati</div></div>
          <div class="dcl-stat"><div class="dcl-stat-value">${esc(periodLabel(p.period))}</div><div class="dcl-stat-label">periodo coperto</div></div>
        </div>
      </div>
      <div class="dcl-card-foot"><div class="dcl-card-tags">${topics}</div><span class="dcl-card-go">Scheda${icon("arrow-right")}</span></div>
    </a>`;
  }).join("");
  const count = $("#dcl-home-projects-count");
  if (count) count.textContent = num(projectsDoc.projects.length);
}

// ── Dataset dal catalogo ────────────────────────────────────────────────────

export function homeDatasets(catalog, max = 6) {
  return catalog.datasets
    .filter((d) => d.published && d.page_url)
    .sort((a, b) => (b.period?.end || 0) - (a.period?.end || 0) || a.name.localeCompare(b.name, "it"))
    .slice(0, max);
}

export function renderDatasets(target, catalog) {
  if (!target) return;
  target.innerHTML = homeDatasets(catalog).map((d) => `
    <div class="dcl-card dcl-dataset">
      <div class="dcl-dataset-body">
        <div class="dcl-dataset-meta"><span class="dcl-accent-text">${esc(d.theme_name)}</span><span class="dcl-tnum">${esc(periodLabel(d.period))}</span></div>
        <h3 class="dcl-card-title is-sm"><a href="${esc(d.page_url)}">${esc(d.name)}</a></h3>
        <p class="dcl-card-desc is-2">${esc(d.description)}</p>
      </div>
      <div class="dcl-card-foot"><span class="dcl-mono-muted">${esc((d.source_id || "").toUpperCase())} · ${num((d.columns || []).length)} col.</span><span class="dcl-license-pending" title="Licenza da verificare: la licenza per dataset arriva con I-12 (#14)" aria-label="Licenza da verificare">${icon("triangle-alert")}<span>Licenza ?</span></span></div>
    </div>`).join("");
  const count = $("#dcl-home-datasets-count");
  if (count) count.textContent = num(catalog.published);
}

// ── Ricerca globale (ponte fino a U-07) ─────────────────────────────────────

const PAGES = [
  { title: "Esplora i dati", summary: "Temi, catalogo con filtri e dataset in evidenza", path: "/esplora" },
  { title: "Progetti", summary: "Le schede progetto pubbliche", path: "/progetti/" },
  { title: "Metodo", summary: "Metodologia e qualità dei dati", path: "/metodo/" },
  { title: "Documentazione tecnica", summary: "Strumenti open source e contratto dataset.yml", path: "/metodo/documentazione/" },
  { title: "Schede dataset", summary: "Dizionario delle colonne e fonti", path: "/schede/" },
  { title: "Collaborazioni", summary: "Enti, PA, fondazioni e organizzazioni", path: "/collaborazioni" },
  { title: "Community open source", summary: "Partecipazione libera e gratuita", path: "/community" },
  { title: "Chi siamo e team", summary: "Membri, principi e governance", path: "/chi-siamo" },
  { title: "Contatti e Domanda civica", summary: "Canali ufficiali e Domanda civica", path: "/contatti" },
];

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function buildSearchIndex(catalog, projectsDoc) {
  return {
    projects: projectsDoc.projects.map((p) => ({
      title: p.name, sub: `${p.slug} · ${[p.domain, ...(p.sources || [])].filter(Boolean).slice(0, 3).join(", ")}`,
      href: `/progetti/${encodeURIComponent(p.slug)}`, text: norm([p.slug, p.name, p.description, p.domain, ...(p.sources || [])].join(" ")),
    })),
    datasets: catalog.datasets.filter((d) => d.published && d.page_url).map((d) => ({
      title: d.name, sub: `${d.url_slug} · ${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`,
      href: d.page_url, text: norm([d.slug, d.url_slug, d.name, d.description, d.source_id, d.theme_name, ...(d.tags || [])].join(" ")),
    })),
    pages: PAGES.map((p) => ({ title: p.title, sub: p.summary, href: p.path, path: p.path, text: norm(`${p.title} ${p.summary}`) })),
  };
}

export function searchIndex(index, query, limit = 6) {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  const hit = (item) => terms.every((t) => item.text.includes(t));
  return {
    projects: index.projects.filter(hit).slice(0, limit),
    datasets: index.datasets.filter(hit).slice(0, limit),
    pages: index.pages.filter(hit).slice(0, limit),
  };
}

const QUICK_TAGS = ["rifiuti", "ispra", "aifa", "sanita", "ckan", "energia"];

function group(title, items, ic, showPath) {
  if (!items.length) return "";
  return `<div class="dcl-sr-group"><div class="dcl-sr-title">${esc(title)} (${items.length})</div>${items.map((it) => `
    <a class="dcl-sr-item" href="${esc(it.href)}"><span class="dcl-sr-main">${icon(ic)}<span class="dcl-sr-text"><span class="dcl-sr-name">${esc(it.title)}</span><span class="dcl-sr-sub">${esc(it.sub)}</span></span></span>${showPath ? `<span class="dcl-sr-path">${esc(it.path)}</span>` : icon("arrow-right")}</a>`).join("")}</div>`;
}

export function initSearch(index) {
  const tags = QUICK_TAGS.filter((t) => {
    const r = searchIndex(index, t);
    return r.projects.length + r.datasets.length + r.pages.length > 0;
  });
  const hint = `Digita almeno 2 caratteri per cercare tra le ${num(index.projects.length)} schede progetto, i ${num(index.datasets.length)} dataset pubblicati e le pagine. Le fonti dell'Osservatorio arrivano con l'indice unico (U-07).`;
  document.querySelectorAll("[data-dcl-search]").forEach((root) => {
    const input = root.querySelector(".dcl-search-input");
    const clear = root.querySelector("[data-dcl-search-clear]");
    const out = root.querySelector(".dcl-search-results");
    if (!input || !out) return;
    const render = () => {
      const q = input.value.trim();
      if (clear) clear.hidden = input.value.length === 0;
      if (q.length < 2) {
        out.innerHTML = `<div class="dcl-sr-box dcl-sr-empty"><p>${esc(hint)}</p><div class="dcl-sr-tags">${tags.map((t) => `<button type="button" class="dcl-sr-tag" data-tag="${esc(t)}">${esc(t)}</button>`).join("")}</div></div>`;
        return;
      }
      const r = searchIndex(index, q);
      const total = r.projects.length + r.datasets.length + r.pages.length;
      out.innerHTML = total === 0
        ? `<div class="dcl-sr-box"><div class="dcl-sr-none">Nessun risultato trovato per «<span class="dcl-mono">${esc(q)}</span>»</div><p>Prova con un tema (rifiuti, energia, sanita) o uno slug (ispra-emissioni-ghg).</p><div class="dcl-sr-links"><a href="/progetti/">Progetti${icon("arrow-right")}</a><a href="/esplora#tutti-i-dataset">Catalogo dataset${icon("arrow-right")}</a></div></div>`
        : `<div class="dcl-sr-box dcl-sr-list">${group("Progetti e analisi", r.projects, "folder-kanban")}${group("Dataset nel catalogo", r.datasets, "database")}${group("Pagine della piattaforma", r.pages, "file-text", true)}</div>`;
    };
    input.addEventListener("input", render);
    clear?.addEventListener("click", () => { input.value = ""; render(); input.focus(); });
    out.addEventListener("click", (e) => {
      const tag = e.target.closest("[data-tag]");
      if (tag) { input.value = tag.dataset.tag; render(); input.focus(); }
    });
    render();
  });
}

/** Monta tutti i blocchi dati della homepage. */
export function mountHome({ catalog, projects, geo }) {
  renderMap($("#dcl-home-map"), geo, catalog);
  renderKpis($("#dcl-home-kpis"), homeKpis(catalog, projects));
  renderProjects($("#dcl-home-projects"), projects);
  renderDatasets($("#dcl-home-datasets"), catalog);
  initSearch(buildSearchIndex(catalog, projects));
  const date = $("#dcl-home-kpi-date");
  if (date) date.textContent = String(catalog.updated_at || "").slice(0, 10);
}
