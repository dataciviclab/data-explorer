/**
 * home.js — blocchi dati della homepage (U-03), trasposti da
 * `src/pages/HomePage.tsx`, `src/components/Visualizations.tsx` e
 * `GlobalSearch.tsx` di platform-prototype.
 *
 * Regola: solo dati reali già prodotti dall'Explorer (catalog.json,
 * projects.json, osservatorio.json, GeoJSON delle regioni). Se una fonte non
 * ha risposto all'ultimo aggiornamento il blocco mantiene la sua composizione
 * e lo dichiara, senza numeri inventati.
 */

/* global document */
import { icon } from "./icons.js";
import { num as formatNum } from "./format-utils.js";
import { localizedHref } from "./i18n/routes.js";
import { italianMarker } from "./i18n/strings.js";
import { projectField } from "./pages/project.js";
import { localField, datasetHref, licenceTag } from "./explorer.js";
import { isStale, markStale, protocolCounts, radarMatrix, radarSummary } from "./observatory.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel) => document.querySelector(sel);

/**
 * Testi dei blocchi dati (U-05, D-G). Italiano = testi pubblicati; inglese dai
 * componenti di platform-prototype (`HomePage.tsx`, `Visualizations.tsx`).
 * I campi editoriali dei dati (nomi e descrizioni di progetti e dataset, temi)
 * usano il campo `<campo>_en` quando esiste; altrimenti restano in italiano
 * con `lang="it"`, e la sezione lo dichiara (fallback condizionale, DE#382).
 */
export const HOME_TEXT = {
  it: {
    mapLabel: "Mappa geografica reale delle 20 regioni italiane (GeoJSON semplificato locale), usata come mappa di copertura e orientamento senza valori regionali stimati",
    mapTitle: "Copertura nazionale",
    mapRegions: "20 regioni",
    mapSources: (n) => `20 regioni · ${n} fonti monitorate`,
    mapPublished: (n, sources) => `${n} dataset pubblicati da ${sources} fonti`,
    observatoryCta: (n) => `Osservatorio ${n} fonti`,
    protocolsLabel: (n) => `Protocolli reali (${n} fonti monitorate):`,
    kpiProjects: "Schede progetto",
    kpiProjectsPop: (active, ref) => `${active} attive · ${ref} riferimento storico`,
    kpiRegistry: "Registro dataset-incubator",
    kpiRadar: "Fonti nel radar",
    kpiCatalog: "Catalogo Explorer",
    kpiCatalogPop: (pub, inc, pages) => `${pub} pubblicati · ${inc} in incubazione · ${pages} pagine Explorer`,
    kpiRepos: "Repository GitHub",
    kpiAvailable: "disponibile",
    kpiPending: "non disponibile",
    kpiSourceTitle: (s) => `Fonte: ${s}`,
    pendingKpi: "Dato non disponibile nell'ultimo aggiornamento",
    kpiStale: "non aggiornato",
    kpiRegistryPop: (marts, date) => `${marts} mart · aggiornato al ${date}`,
    kpiRadarPop: (g, y, r, date) => `${g} verdi · ${y} gialle · ${r} rosse · rilevazione ${date}`,
    kpiReposPop: (date) => `repository pubblici · letti il ${date}`,
    protocolsUnavailable: "non disponibili",
    srcProjects: "Catalogo progetti",
    srcCatalog: "Catalogo dataset",
    srcOrg: "organizzazione dataciviclab",
    projectChip: "Scheda progetto",
    projectActive: "● Attivo",
    projectPublished: "dataset pubblicati",
    projectPeriod: "periodo coperto",
    projectGo: "Scheda",
    columns: "col.",
  },
  en: {
    mapLabel: "Real geographic map of the 20 Italian regions (local simplified GeoJSON), used as a coverage and orientation map with no estimated regional values",
    mapTitle: "National coverage",
    mapRegions: "20 regions",
    mapSources: (n) => `20 regions · ${n} monitored sources`,
    mapPublished: (n, sources) => `${n} datasets published from ${sources} sources`,
    observatoryCta: (n) => `${n}-source Observatory`,
    protocolsLabel: (n) => `Real protocols (${n} monitored sources):`,
    kpiProjects: "Project sheets",
    kpiProjectsPop: (active, ref) => `${active} active · ${ref} historical reference`,
    kpiRegistry: "dataset-incubator registry",
    kpiRadar: "Radar sources",
    kpiCatalog: "Explorer catalogue",
    kpiCatalogPop: (pub, inc, pages) => `${pub} published · ${inc} incubating · ${pages} Explorer pages`,
    kpiRepos: "GitHub repositories",
    kpiAvailable: "available",
    kpiPending: "not available",
    kpiSourceTitle: (s) => `Source: ${s}`,
    pendingKpi: "Figure not available in the latest update",
    kpiStale: "out of date",
    kpiRegistryPop: (marts, date) => `${marts} marts · updated ${date}`,
    kpiRadarPop: (g, y, r, date) => `${g} green · ${y} yellow · ${r} red · checked ${date}`,
    kpiReposPop: (date) => `public repositories · read on ${date}`,
    protocolsUnavailable: "not available",
    srcProjects: "Project catalogue",
    srcCatalog: "Dataset catalogue",
    srcOrg: "dataciviclab organisation",
    projectChip: "Project sheet",
    projectActive: "● Active",
    projectPublished: "published datasets",
    projectPeriod: "period covered",
    projectGo: "Sheet",
    columns: "col.",
  },
};
const txt = (locale) => HOME_TEXT[locale] || HOME_TEXT.it;
/** « · IT» nella lingua della pagina, anche dentro un blocco `lang="it"`. */
const itMark = (locale) => (locale === "it" ? "" : `<span lang="${locale}">${italianMarker(locale)}</span>`);
/** `lang` di un campo editoriale: solo se resta nella lingua originale. */
const fieldLang = (f) => (f.lang ? ` lang="${f.lang}"` : "");

/**
 * Link della homepage dalla tabella unica delle rotte (U-05, D-G): `href` e
 * `hreflang` da `localizedHref`, e « · IT» se la pagina non è ancora tradotta.
 * Quando una rotta diventa `translated`, il link passa da solo alla pagina
 * inglese. L'`href` statico del Markdown è lo stesso (verificato dai test).
 */
export function applyRouteLinks(root, locale = "it") {
  if (!root) return;
  root.querySelectorAll("a[data-dcl-route]").forEach((a) => {
    const link = localizedHref(a.dataset.dclRoute, locale);
    if (!link) return;
    a.setAttribute("href", link.href);
    if (link.hreflang === locale) a.removeAttribute("hreflang");
    else a.setAttribute("hreflang", link.hreflang);
    const label = a.querySelector(":scope > span:not(.dcl-pending-label):not(.dcl-sr-only)");
    const marked = a.querySelector(".dcl-sr-only");
    if (link.hreflang === "it" && locale !== "it" && label && !marked) label.insertAdjacentHTML("beforeend", italianMarker(locale));
    if (link.hreflang !== "it" && marked) a.querySelectorAll('[aria-hidden="true"].dcl-pending-label, .dcl-sr-only').forEach((n) => n.remove());
  });
}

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

/**
 * SVG della mappa. `monitored`: fonti del radar, un perimetro distinto dalle
 * fonti che hanno dataset pubblicati nel catalogo. Le regioni sono focalizzabili (Tab, Invio): il contenitore è un
 * gruppo etichettato, non un'immagine, perché `role="img"` rende i figli
 * presentazionali e axe segnala gli interattivi annidati (`nested-interactive`, R-06).
 */
export function mapSvg(geo, catalog, locale = "it", monitored = 0) {
  const T = txt(locale);
  const num = (x) => formatNum(x, locale);
  const macro = (p) => (locale === "en" && p.macro_en ? p.macro_en : p.macro_it);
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
    return `<path class="dcl-map-region" d="${ringToSvgPath(f.geometry.coordinates[0])}" tabindex="0" role="button" aria-pressed="false" data-code="${esc(p.code)}" aria-label="${esc(`${p.name} (${p.nuts2}, ${macro(p)})`)}"><title>${esc(`${p.name} · ISTAT ${p.code} · ${p.nuts2} (${macro(p)})`)}</title></path>`;
  }).join("");
  const [rx, ry] = projectItaly(12.49, 41.9);
  return `<svg viewBox="0 0 340 385" class="dcl-map-svg" role="group" aria-label="${T.mapLabel}">${ticksLat}${ticksLon}${regions}<circle cx="${rx}" cy="${ry}" r="2.8" class="dcl-map-rome"/><circle cx="${rx}" cy="${ry}" r="6.5" class="dcl-map-rome-ring"/><g transform="translate(198, 74)" class="dcl-map-label"><text x="0" y="0" class="dcl-map-label-title">${T.mapTitle}</text><text x="0" y="12.5" class="dcl-map-label-sub">${monitored ? T.mapSources(num(monitored)) : T.mapRegions}</text><text x="0" y="24" class="dcl-map-label-sub">${T.mapPublished(num(published), num(sources.length))}</text></g></svg>`;
}

export function renderMap(target, geo, catalog, locale = "it", monitored = 0) {
  if (!target) return;
  target.innerHTML = mapSvg(geo, catalog, locale, monitored);

  const inspector = target.parentElement.querySelector(".dcl-map-inspector");
  const hint = inspector?.innerHTML;
  const byCode = new Map(geo.features.map((f) => [f.properties.code, f.properties]));
  let pinned = null;
  const show = (code) => {
    // is-selected: regione evidenziata (anche al passaggio); aria-pressed: regione fissata.
    target.querySelectorAll(".dcl-map-region").forEach((el) => {
      el.classList.toggle("is-selected", el.dataset.code === code);
      el.setAttribute("aria-pressed", String(el.dataset.code === pinned));
    });
    if (!inspector) return;
    const p = byCode.get(code);
    inspector.innerHTML = p
      ? `<span class="dcl-map-inspector-name">${esc(p.name)}</span><span class="dcl-map-inspector-meta">ISTAT ${esc(p.code)} · ${esc(p.nuts2)} · ${esc(locale === "en" && p.macro_en ? p.macro_en : p.macro_it)}</span>`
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

/**
 * KPI calcolati dai dati: ognuno dichiara la sua fonte e, se diversa da quella
 * del catalogo, la sua data. Una sezione assente resta «non disponibile»; una
 * lettura quotidiana troppo vecchia è «non aggiornata».
 */
export function homeKpis(catalog, projectsDoc, observatory, locale = "it", now = new Date()) {
  const T = txt(locale);
  const num = (x) => formatNum(x, locale);
  const projects = projectsDoc.projects;
  const active = projects.filter((p) => p.status === "active").length;
  const pages = catalog.datasets.filter((d) => d.has_page).length;
  const radar = radarSummary(observatory);
  const ok = (section) => (section?.status === "ok" ? section : null);
  const registry = ok(observatory?.registry);
  const repos = ok(observatory?.repositories);
  const fresh = (day) => (isStale(day, now) ? T.kpiStale : T.kpiAvailable);
  const kpi = (label, source, data) => (data ? { label, source, ...data } : { label, source, pending: T.pendingKpi });
  return [
    {
      label: T.kpiProjects, status: T.kpiAvailable, value: num(projects.length),
      population: T.kpiProjectsPop(num(active), num(projects.length - active)),
      source: T.srcProjects,
    },
    // Il registro cambia solo quando cambiano i dataset: la data c'è, ma l'età non è un ritardo.
    kpi(T.kpiRegistry, "dataset-incubator · registry", registry && {
      status: T.kpiAvailable, value: num(registry.datasets), population: T.kpiRegistryPop(num(registry.marts), registry.updated_at),
    }),
    kpi(T.kpiRadar, "source-observatory", radar && {
      status: fresh(radar.date), value: num(radar.total), population: T.kpiRadarPop(num(radar.GREEN), num(radar.YELLOW), num(radar.RED), radar.date),
    }),
    {
      label: T.kpiCatalog, status: T.kpiAvailable, value: num(catalog.total),
      population: T.kpiCatalogPop(num(catalog.published), num(catalog.incubating), num(pages)),
      source: T.srcCatalog,
    },
    kpi(T.kpiRepos, T.srcOrg, repos && {
      status: fresh(repos.read_at), value: num(repos.public), population: T.kpiReposPop(repos.read_at),
    }),
  ];
}

/** Le date restano intere: il browser le spezzerebbe sul trattino. */
const dateIntere = (html) => html.replace(/\d{4}-\d{2}-\d{2}/g, '<span class="dcl-kpi-date">$&</span>');

export function renderKpis(target, kpis, locale = "it") {
  if (!target) return;
  const T = txt(locale);
  target.innerHTML = kpis.map((k) => `
    <div class="dcl-kpi${k.pending ? " is-pending" : ""}" title="${esc(k.pending ? k.pending : T.kpiSourceTitle(k.source))}">
      <div class="dcl-kpi-top">
        <div class="dcl-kpi-head"><span class="dcl-kpi-label">${esc(k.label)}</span><span class="dcl-kpi-badge">${k.pending ? T.kpiPending : esc(k.status)}</span></div>
        <div class="dcl-kpi-value">${k.pending ? "—" : esc(k.value)}</div>
        <p class="dcl-kpi-pop">${dateIntere(esc(k.pending || k.population))}</p>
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

/** Scheda progetto dalla tabella delle rotte (inglese quando sarà tradotta). */
const projectHref = (slug, locale) => localizedHref("project-detail", locale, { slug: encodeURIComponent(slug) });

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

export function renderProjects(target, projectsDoc, locale = "it") {
  if (!target) return;
  const T = txt(locale);
  const num = (x) => formatNum(x, locale);
  const items = selectHomeProjects(projectsDoc.projects);
  target.innerHTML = items.map((p) => {
    // Nome e descrizione: `*_en` se c'è, altrimenti italiano marcato (stessa
    // regola dell'indice e della scheda progetto). Temi e fonti sono
    // identificatori: mai marcati (P3).
    const name = projectField(p, "name", locale);
    const description = projectField(p, "description", locale);
    const topics = [p.domain, ...(p.sources || [])].filter(Boolean).slice(0, 2).map((t) => `<span>#${esc(t)}</span>`).join("");
    return `
    <a class="dcl-card dcl-project" href="${esc(projectHref(p.slug, locale).href)}"${projectHref(p.slug, locale).hreflang === locale ? "" : ` hreflang="${projectHref(p.slug, locale).hreflang}"`}>
      <div class="dcl-project-body">
        <div class="dcl-project-meta"><span class="dcl-chip">${T.projectChip}</span><span class="dcl-status-ok">${T.projectActive}</span></div>
        <div class="dcl-project-text"><h3 class="dcl-card-title"${fieldLang(name)}>${esc(name.value)}</h3><p class="dcl-card-desc"${fieldLang(description)}>${esc(description.value)}</p></div>
        <div class="dcl-project-stats">
          <div class="dcl-stat"><div class="dcl-stat-value">${num(p.n_published || 0)} / ${num(p.n_datasets || 0)}</div><div class="dcl-stat-label">${T.projectPublished}</div></div>
          <div class="dcl-stat"><div class="dcl-stat-value">${esc(periodLabel(p.period))}</div><div class="dcl-stat-label">${T.projectPeriod}</div></div>
        </div>
      </div>
      <div class="dcl-card-foot"><div class="dcl-card-tags">${topics}</div><span class="dcl-card-go">${T.projectGo}${projectHref(p.slug, locale).hreflang === locale ? "" : itMark(locale)}${icon("arrow-right")}</span></div>
    </a>`;
  }).join("");
  const count = $("#dcl-home-projects-count");
  if (count) count.textContent = num(projectsDoc.projects.length);
}

// ── Dataset dal catalogo ────────────────────────────────────────────────────

export function homeDatasets(catalog, max = 6) {
  return catalog.datasets
    .filter((d) => d.published && datasetHref(d))
    .sort((a, b) => (b.period?.end || 0) - (a.period?.end || 0) || a.name.localeCompare(b.name, "it"))
    .slice(0, max);
}

export function renderDatasets(target, catalog, locale = "it", cards = {}) {
  if (!target) return;
  const T = txt(locale);
  const num = (x) => formatNum(x, locale);
  target.innerHTML = homeDatasets(catalog).map((d) => {
    // Campi `*_en` del catalogo se ci sono, altrimenti italiano marcato.
    // Destinazione dalla tabella delle rotte (`datasetHref`): una scheda
    // `/schede/x` va a `/en/data-cards/x`; « · IT» e `hreflang` solo se la
    // pagina di arrivo resta italiana.
    const theme = localField(d, "theme_name", locale);
    const name = localField(d, "name", locale);
    const description = localField(d, "description", locale);
    const href = datasetHref(d, locale);
    const italianOnly = locale !== "it" && !href.startsWith(`/${locale}/`);
    return `
    <div class="dcl-card dcl-dataset">
      <div class="dcl-dataset-body">
        <div class="dcl-dataset-meta"><span class="dcl-accent-text"${fieldLang(theme)}>${esc(theme.value)}</span><span class="dcl-tnum">${esc(periodLabel(d.period))}</span></div>
        <h3 class="dcl-card-title is-sm"${fieldLang(name)}><a href="${esc(href)}"${italianOnly ? ' hreflang="it"' : ""}>${esc(name.value)}${italianOnly ? itMark(locale) : ""}</a></h3>
        <p class="dcl-card-desc is-2"${fieldLang(description)}>${esc(description.value)}</p>
      </div>
      <div class="dcl-card-foot"><span class="dcl-mono-muted">${esc((d.source_id || "").toUpperCase())} · ${num((d.columns || []).length)} ${T.columns}</span>${cards ? licenceTag(cards[d.url_slug]?.license, locale) : ""}</div>
    </div>`;
  }).join("");
  const count = $("#dcl-home-datasets-count");
  if (count) count.textContent = num(catalog.published);
}

// La ricerca globale (header e hero) la gestisce la shell: scripts/shell.mjs
// e scripts/search-index.mjs, uguale su tutte le pagine.

// ── Osservatorio fonti ──────────────────────────────────────────────────────

/** Matrice del radar e protocolli sotto la mappa. */
export function renderObservatory(observatory, locale = "it") {
  const panel = $("#dcl-home-observatory");
  if (panel) {
    panel.innerHTML = radarMatrix(observatory, locale, { compact: true });
    markStale(panel, locale);
  }
  const protocols = $("#dcl-home-protocols");
  if (!protocols) return;
  const T = txt(locale);
  const counts = protocolCounts(observatory?.sources ?? [], locale);
  if (!counts.length) {
    protocols.textContent = T.protocolsUnavailable;
    return;
  }
  const total = formatNum(observatory.sources.length, locale);
  protocols.innerHTML = counts.map((p) => `<span><strong>${formatNum(p.count, locale)}</strong> ${esc(p.protocol)}</span>`).join("");
  const label = $(".dcl-map-protocols-label");
  if (label) label.textContent = T.protocolsLabel(total);
  const cta = $('.dcl-hero-ctas [data-dcl-route="observatories"] > span');
  if (cta) cta.textContent = T.observatoryCta(total);
}

/** Monta tutti i blocchi dati della homepage. */
export function mountHome({ catalog, projects, geo, observatory, cards, locale = "it" }) {
  applyRouteLinks(document.querySelector(".dcl-home"), locale);
  renderMap($("#dcl-home-map"), geo, catalog, locale, observatory?.sources?.length);
  renderKpis($("#dcl-home-kpis"), homeKpis(catalog, projects, observatory, locale), locale);
  renderObservatory(observatory, locale);
  renderProjects($("#dcl-home-projects"), projects, locale);
  // Le licenze stanno nelle schede: il resto della pagina non le aspetta.
  Promise.resolve(cards).catch(() => null).then((c) => renderDatasets($("#dcl-home-datasets"), catalog, locale, c));
  const date = $("#dcl-home-kpi-date");
  if (date) date.textContent = String(catalog.updated_at || "").slice(0, 10);
}
