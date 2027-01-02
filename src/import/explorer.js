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
import { intlLocale, normalizeLocale } from "./i18n/locale.js";
import { localizedHref, resolveDataset } from "./i18n/routes.js";
import { dict } from "./i18n/strings.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel, root = document) => root.querySelector(sel);
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

/**
 * Testi dei componenti dinamici di Esplora e Catalogo (U-05 lotto 3, D-G).
 * Italiano = testi pubblicati; inglese rivisto da Matteo prima della
 * pubblicazione. I campi editoriali dei dati (nome, descrizione, tema) usano
 * `<campo>_en` del catalogo se esiste, altrimenti l'italiano con `lang="it"`.
 */
export const EXPLORER_TEXT = {
  it: {
    noTheme: "Senza tema",
    states: { all: "Tutti gli stati", published: "Pubblicati in Explorer", incubating: "In incubazione" },
    sorts: { recent: "Anno più recente", name: "Ordine alfabetico", span: "Serie storica più ampia" },
    licenseTitle: "Licenza non dichiarata: controlla i termini d'uso presso la fonte originale",
    licenseLabel: "Licenza non dichiarata",
    licenseShort: "Licenza ?",
    published: "Pubblicato",
    incubating: "In incubazione",
    hubThemesCount: (p, t) => `${p} pubblicati su ${t} dataset nel catalogo`,
    hubSources: (n) => `${n} fonti`,
    topicTitle: (p, t) => `${p} pubblicati su ${t}`,
    pagePage: "Pagina dataset",
    pageCard: "Scheda dataset",
    pageNone: "Senza scheda",
    pageNoneTitle: "Questo dataset non ha ancora una pagina né una scheda nell'Explorer",
    allThemes: (n) => `Tutti i temi (${n})`,
    shown: (n) => ` · ne vedi ${n}`,
    emptyTitle: "Nessun risultato",
    emptyText: "Nessun dataset corrisponde ai filtri selezionati. Azzera i filtri per consultare tutto il catalogo.",
    reset: "Azzera filtri",
    thDataset: "Dataset",
    thSource: "Fonte",
    thPeriod: "Periodo",
    thColumns: "Colonne",
    thLicense: "Licenza",
    more: (n) => `Mostra altri ${n}`,
    announce: (shown, total) => `Mostrati ${shown} di ${total} dataset`,
    countLabel: (_n) => " dataset nel catalogo",
    // Pagina tematica (U-05 lotto 3, B2).
    themeIndicators: { datasets: "Dataset", period: "Periodo", sources: "Fonti" },
    themeEmptyTitle: "Nessun dataset pubblicato per questo tema",
    themeEmptyText: (link) => `I dataset compaiono qui quando hanno una pagina nell'Explorer. Il catalogo completo è in ${link}.`,
  },
  // Testi inglesi rivisti da Matteo (G3 del blocco 1, 15/12/2026; U05_LOTTO3_B1_TESTI_EN.md).
  en: {
    noTheme: "No theme",
    states: { all: "All statuses", published: "Published in Data Explorer", incubating: "Incubating" },
    sorts: { recent: "Most recent year", name: "Alphabetical order", span: "Longest time series" },
    licenseTitle: "Licence not declared: check the terms of use with the original source",
    licenseLabel: "Licence not declared",
    licenseShort: "Licence ?",
    published: "Published",
    incubating: "Incubating",
    hubThemesCount: (p, t) => `${p} of ${t} ${t === "1" ? "dataset" : "datasets"} published in the catalogue`,
    hubSources: (n) => `${n} sources`,
    topicTitle: (p, t) => `${p} of ${t} ${t === "1" ? "dataset" : "datasets"} published`,
    pagePage: "Dataset page",
    pageCard: "Dataset sheet",
    pageNone: "No sheet",
    pageNoneTitle: "This dataset does not yet have a page or dataset sheet in Data Explorer",
    allThemes: (n) => `All themes (${n})`,
    shown: (n) => ` · showing ${n}`,
    emptyTitle: "No results",
    emptyText: "No datasets match the selected filters. Reset the filters to browse the full catalogue.",
    reset: "Reset filters",
    thDataset: "Dataset",
    thSource: "Source",
    thPeriod: "Period",
    thColumns: "Columns",
    thLicense: "Licence",
    more: (n) => `Show ${n} more`,
    announce: (shown, total) => `Showing ${shown} of ${total} ${total === "1" ? "dataset" : "datasets"}`,
    // Testo dopo il contatore del catalogo (B1-F01): singolare con 1 risultato.
    countLabel: (n) => (n === "1" ? " dataset in the catalogue" : " datasets in the catalogue"),
    // Pagina tematica (U-05 lotto 3, B2; G3 del 16/12/2026).
    themeIndicators: { datasets: "Datasets", period: "Period", sources: "Sources" },
    themeEmptyTitle: "No published datasets in this theme",
    themeEmptyText: (link) => `Datasets appear here once they have a page in Data Explorer. Browse the complete ${link}.`,
  },
};

const tx = (locale) => EXPLORER_TEXT[normalizeLocale(locale)];

export const STATES = Object.entries(EXPLORER_TEXT.it.states).map(([id, label]) => ({ id, label }));
export const SORTS = Object.entries(EXPLORER_TEXT.it.sorts).map(([id, label]) => ({ id, label }));

/**
 * Campo editoriale nella lingua della pagina: `<campo>_en` se esiste, altrimenti
 * l'italiano, marcato `lang="it"` fuori dalle pagine italiane (L3-F02: solo il
 * contenuto italiano, non i controlli inglesi attorno).
 */
export function localField(d, key, locale = "it") {
  const lang = normalizeLocale(locale);
  const translated = lang !== "it" ? d?.[`${key}_${lang}`] : undefined;
  if (translated) return { value: translated, lang: "" };
  return { value: d?.[key] ?? "", lang: lang === "it" ? "" : "it" };
}
const langAttr = (f) => (f.lang ? ` lang="${f.lang}"` : "");
const wrapLang = (f, html) => (f.lang ? `<span lang="${f.lang}">${html}</span>` : html);

/** Destinazione di un dataset nella lingua della pagina, o `null` (routes.js). */
export function datasetHref(d, locale = "it") {
  return resolveDataset(d, normalizeLocale(locale)).href;
}
/** `href` di un dataset con `hreflang` se la destinazione è solo italiana. */
function datasetLinkAttrs(d, locale) {
  const href = datasetHref(d, locale);
  if (!href) return null;
  const italianOnly = normalizeLocale(locale) !== "it" && !href.startsWith("/en/");
  return `href="${esc(href)}"${italianOnly ? ' hreflang="it"' : ""}`;
}

/** Conteggio dataset per tema (tutti e pubblicati), nell'ordine di themes.json. */
export function themeBreakdown(catalog, themes) {
  return themes.map((t) => {
    const list = catalog.datasets.filter((d) => d.theme === t.slug);
    return { slug: t.slug, name: t.name, ...(t.name_en ? { name_en: t.name_en } : {}), total: list.length, published: list.filter((d) => d.published).length };
  });
}

/**
 * Filtri e ordinamento del catalogo (CatalogPage del prototipo). In inglese la
 * ricerca copre anche i campi `*_en` e l'ordine alfabetico segue il nome
 * mostrato; in italiano il comportamento è quello pubblicato.
 */
export function filterCatalog(datasets, { search = "", theme = "all", state = "all", sort = "recent", locale = "it" } = {}) {
  const lang = normalizeLocale(locale);
  const terms = norm(search).split(/\s+/).filter(Boolean);
  const extra = (d) => (lang === "it" ? [] : [d.name_en, d.description_en, d.theme_name_en]);
  const list = datasets.filter((d) => {
    if (theme !== "all" && (d.theme || "") !== (theme === "none" ? "" : theme)) return false;
    if (state === "published" && !d.published) return false;
    if (state === "incubating" && d.published) return false;
    if (!terms.length) return true;
    const text = norm([d.name, d.slug, d.url_slug, d.description, d.source_id, d.theme_name, ...(d.tags || []), ...extra(d)].join(" "));
    return terms.every((t) => text.includes(t));
  });
  const span = (d) => (d.period?.end || 0) - (d.period?.start || 0);
  const name = (d) => localField(d, "name", lang).value;
  // Collazione della lingua mostrata: «it» come pubblicato, «en-GB» in inglese (B1-F03).
  const collation = lang === "it" ? "it" : intlLocale(lang);
  const byName = (a, b) => name(a).localeCompare(name(b), collation);
  if (sort === "name") return list.sort(byName);
  if (sort === "span") return list.sort((a, b) => span(b) - span(a) || byName(a, b));
  return list.sort((a, b) => (b.period?.end || 0) - (a.period?.end || 0) || Number(b.published) - Number(a.published) || byName(a, b));
}

/**
 * Licenza di un dataset in una scheda compatta (LicenseIndicator del prototipo):
 * «Licenza ?» se manca; se c'è, il testo con «dichiarata, non verificata»,
 * la stessa dicitura delle pagine dei dataset.
 */
export const licenceTag = (licence, locale = "it") => (licence ? `<span class="dcl-license-declared">${esc(licence)} (${dict(locale).datasetFrame.licence.declared.value})</span>` : license(locale));
const license = (locale) => {
  const T = tx(locale);
  return `<span class="dcl-license-pending" title="${T.licenseTitle}" aria-label="${T.licenseLabel}">${icon("triangle-alert")}<span>${T.licenseShort}</span></span>`;
};
const stateLabel = (d, locale = "it") => (d.published ? tx(locale).published : tx(locale).incubating);

// ── Esplora (hub) ───────────────────────────────────────────────────────────

export function mountHub({ catalog, themes, observatory, locale = "it" }) {
  const T = tx(locale);
  const n = (x) => num(x, locale);
  const set = (id, v) => { const el = $(`#${id}`); if (el) el.textContent = v; };
  set("dcl-hub-date", String(catalog.updated_at || "").slice(0, 10));
  set("dcl-hub-total", n(catalog.total));
  set("dcl-hub-published", n(catalog.published));
  set("dcl-hub-catalog-kpi", `${n(catalog.published)} / ${n(catalog.total)}`);
  set("dcl-hub-sources-kpi", observatory?.sources?.length ? T.hubSources(n(observatory.sources.length)) : "—");
  set("dcl-hub-themes-count", T.hubThemesCount(n(catalog.published), n(catalog.total)));
  const target = $("#dcl-hub-themes");
  if (!target) return;
  target.innerHTML = themeBreakdown(catalog, themes).map((t) => topicLink(t, locale)).join("");
}

/** Riquadro di un tema (hub ed elenco "Esplora per tema" delle pagine tematiche). */
function topicLink(t, locale = "it") {
  const n = (x) => num(x, locale);
  const link = localizedHref("themes", locale, { slug: encodeURIComponent(t.slug) });
  const name = localField(t, "name", locale);
  const hreflang = normalizeLocale(locale) !== "it" && link.hreflang === "it" ? ' hreflang="it"' : "";
  return `
    <a class="dcl-topic" href="${link.href}"${hreflang}><span class="dcl-topic-name"${langAttr(name)}>${esc(name.value)}</span><span class="dcl-topic-count" title="${tx(locale).topicTitle(n(t.published), n(t.total))}">${n(t.published)}<span class="dcl-topic-total">/${n(t.total)}</span></span></a>`;
}

// ── Catalogo dataset ───────────────────────────────────────────────────────

/** Stato della pagina: pagina dataset, scheda, oppure esplicitamente nessuna. */
export function pageState(d, locale = "it") {
  const T = tx(locale);
  const { kind } = resolveDataset(d);
  if (kind === "none") return { kind, label: T.pageNone };
  return kind === "card" ? { kind, label: T.pageCard } : { kind: "page", label: T.pagePage };
}
const pageBadge = (d, locale = "it") => {
  const st = pageState(d, locale);
  return st.kind === "none" ? `<span class="dcl-nopage" title="${tx(locale).pageNoneTitle}">${st.label}</span>` : "";
};

export function card(d, level = 2, locale = "it", cards = {}) {
  const attrs = datasetLinkAttrs(d, locale);
  const name = localField(d, "name", locale);
  const description = localField(d, "description", locale);
  const theme = d.theme_name ? localField(d, "theme_name", locale) : { value: tx(locale).noTheme, lang: "" };
  const title = attrs ? `<a ${attrs}>${wrapLang(name, esc(name.value))}</a>` : `<span${langAttr(name)}>${esc(name.value)}</span> ${pageBadge(d, locale)}`;
  return `
    <article class="dcl-card dcl-cat-card">
      <div class="dcl-dataset-body">
        <div class="dcl-dataset-meta"><span class="dcl-accent-text"${langAttr(theme)}>${esc(theme.value)}</span><span class="dcl-tnum">${esc(periodLabel(d.period))}</span></div>
        <h${level} class="dcl-card-title is-sm">${title}</h${level}>
        <div class="dcl-mono-muted">${esc(d.url_slug || d.slug)}</div>
        ${description.value ? `<p class="dcl-card-desc is-plain"${langAttr(description)}>${esc(description.value)}</p>` : ""}
      </div>
      <div class="dcl-card-foot"><span class="dcl-mono-muted">${esc((d.source_id || "—").toUpperCase())} · ${stateLabel(d, locale)}</span>${licenceTag(cards[d.url_slug]?.license, locale)}</div>
    </article>`;
}

function row(d, locale = "it", cards = {}) {
  const attrs = datasetLinkAttrs(d, locale);
  const label = localField(d, "name", locale);
  const name = attrs ? `<a class="dcl-cat-name" ${attrs}>${wrapLang(label, esc(label.value))}</a>` : `<span class="dcl-cat-name">${wrapLang(label, esc(label.value))} ${pageBadge(d, locale)}</span>`;
  return `<tr><td>${name}<div class="dcl-mono-muted">${esc(d.url_slug || d.slug)}</div></td><td>${esc((d.source_id || "—").toUpperCase())}</td><td class="dcl-tnum">${esc(periodLabel(d.period))}</td><td class="dcl-num dcl-tnum">${num((d.columns || []).length, locale)}</td><td class="dcl-num">${licenceTag(cards[d.url_slug]?.license, locale)}</td></tr>`;
}

// ── Stato del catalogo nell'URL e nella cronologia (DE#368) ────────────────
// G0 approvato da Matteo e Gabri (data-explorer#368, 18/12/2026):
// - stato condivisibile nell'URL: `q`, `theme`, `status`, `sort`, `view`, con
//   nomi e valori uguali in IT e EN; i valori predefiniti non compaiono, quelli
//   non validi si ignorano; parametri estranei e hash restano invariati;
// - paginazione («Mostra altri») e scroll in `history.state` della stessa voce,
//   sotto una chiave dedicata che non tocca le proprietà di altre funzionalità;
// - sempre `replaceState` (nessuna voce di cronologia in più), protetto da
//   try/catch; durante la digitazione con debounce di 150 ms;
// - nessun `sessionStorage`, `localStorage`, cookie o telemetria.
// Privacy: il termine di ricerca nell'URL può comparire nella cronologia del
// browser, nei segnalibri, nei link condivisi e nei log di server e CDN.
// Breadcrumb e cambio lingua non portano lo stato (fuori dalla fase 1).

/** Lunghezza massima di `q` nell'URL, dopo il trim (DE#368). */
export const CATALOG_QUERY_MAX = 100;
/** Chiave dedicata del catalogo in `history.state`. */
export const CATALOG_HISTORY_KEY = "dclCatalog";
/** Voci aggiunte da «Mostra altri». */
export const CATALOG_PAGE = 24;
/** Attesa dopo l'ultima battuta prima di aggiornare l'URL. */
export const CATALOG_URL_DEBOUNCE_MS = 150;

const CATALOG_DEFAULTS = { search: "", theme: "all", state: "all", sort: "recent", view: "grid" };
const CATALOG_PARAMS = { search: "q", theme: "theme", state: "status", sort: "sort", view: "view" };
const CATALOG_VIEWS = ["grid", "list"];
const MAX_SCROLL = 10_000_000;

/** `q` come compare nell'URL: senza spazi ai bordi e di lunghezza limitata. */
export const catalogQueryValue = (v) => String(v ?? "").trim().slice(0, CATALOG_QUERY_MAX);

/**
 * Stato condivisibile dalla query string. `options.themes` sono gli id dei
 * pulsanti del tema effettivamente mostrati (`all`, gli slug, `none` se c'è).
 * Ogni valore assente o non valido ricade sul predefinito, senza errori.
 */
export function parseCatalogParams(search, { themes = [] } = {}) {
  let params;
  try { params = new URLSearchParams(search ?? ""); } catch { params = new URLSearchParams(); }
  const pick = (key, allowed) => {
    const v = params.get(CATALOG_PARAMS[key]);
    return v !== null && allowed.includes(v) ? v : CATALOG_DEFAULTS[key];
  };
  return {
    search: catalogQueryValue(params.get(CATALOG_PARAMS.search)),
    theme: pick("theme", themes),
    state: pick("state", STATES.map((s) => s.id)),
    sort: pick("sort", SORTS.map((s) => s.id)),
    view: pick("view", CATALOG_VIEWS),
  };
}

/**
 * Query string con lo stato del catalogo: conserva gli altri parametri
 * nell'ordine originale e aggiunge dopo le chiavi del catalogo, sempre
 * nell'ordine `q`, `theme`, `status`, `sort`, `view` (URL deterministici).
 * Restituisce "" oppure "?…".
 */
export function catalogSearch(state, currentSearch = "") {
  let params;
  try { params = new URLSearchParams(currentSearch ?? ""); } catch { params = new URLSearchParams(); }
  for (const name of Object.values(CATALOG_PARAMS)) params.delete(name);
  for (const [key, name] of Object.entries(CATALOG_PARAMS)) {
    const value = key === "search" ? catalogQueryValue(state[key]) : state[key];
    if (value !== undefined && value !== null && value !== CATALOG_DEFAULTS[key]) params.append(name, value);
  }
  const out = params.toString();
  return out ? `?${out}` : "";
}

/** Combinazione di ricerca e filtri: paginazione e scroll valgono solo per questa. */
export const catalogFilterKey = (state) => JSON.stringify([catalogQueryValue(state.search), state.theme, state.state]);

/** `limit` valido: multiplo di 24, tra 24 e il totale filtrato arrotondato per eccesso. */
export function clampCatalogLimit(value, total) {
  const max = Math.max(CATALOG_PAGE, Math.ceil(Math.max(0, total) / CATALOG_PAGE) * CATALOG_PAGE);
  const v = Number(value);
  if (!Number.isFinite(v) || v < CATALOG_PAGE) return CATALOG_PAGE;
  return Math.min(max, Math.ceil(v / CATALOG_PAGE) * CATALOG_PAGE);
}

/** `scrollY` valido: intero non negativo, entro `max` (altezza scorribile). */
export function clampCatalogScroll(value, max = MAX_SCROLL) {
  const v = Number(value);
  if (!Number.isFinite(v) || v <= 0) return 0;
  return Math.min(Math.round(v), Math.max(0, Math.floor(Number(max) || 0)));
}

/** Voce del catalogo in `history.state`, se presente e ben formata. */
export function readCatalogHistory(historyState) {
  const entry = historyState && typeof historyState === "object" ? historyState[CATALOG_HISTORY_KEY] : null;
  if (!entry || typeof entry !== "object" || typeof entry.key !== "string") return null;
  return { key: entry.key, limit: entry.limit, scrollY: entry.scrollY };
}

/** Nuovo `history.state`: aggiorna solo la chiave del catalogo, il resto resta. */
export function writeCatalogHistory(historyState, entry) {
  const base = historyState && typeof historyState === "object" && !Array.isArray(historyState) ? historyState : {};
  return { ...base, [CATALOG_HISTORY_KEY]: { key: entry.key, limit: entry.limit, scrollY: entry.scrollY } };
}

/** Catalogi già montati: un secondo mount sulla stessa radice non fa nulla. */
const MOUNTED_CATALOGS = new WeakSet();

export function mountCatalog({ catalog, themes, cards = {}, locale = "it" }) {
  const root = $("#dcl-catalog");
  if (!root || MOUNTED_CATALOGS.has(root)) return;
  MOUNTED_CATALOGS.add(root);
  const T = tx(locale);
  const n = (x) => num(x, locale);
  const state = { search: "", theme: "all", state: "all", sort: "recent", view: "grid", limit: 24, locale };
  const set = (id, v) => { const el = $(`#${id}`); if (el) el.textContent = v; };
  set("dcl-cat-date", String(catalog.updated_at || "").slice(0, 10));
  set("dcl-cat-total", n(catalog.total));
  set("dcl-cat-published", n(catalog.published));

  const themeCounts = themeBreakdown(catalog, themes);
  const noTheme = catalog.datasets.filter((d) => !d.theme).length;
  // Etichette in HTML: il nome di un tema senza `name_en` resta italiano, marcato.
  const themeButtons = [
    ["all", esc(T.allThemes(n(catalog.total)))],
    ...themeCounts.map((t) => {
      const name = localField(t, "name", locale);
      return [t.slug, `${wrapLang(name, esc(name.value))} (${n(t.total)})`];
    }),
    ...(noTheme ? [["none", esc(`${T.noTheme} (${n(noTheme)})`)]] : []),
  ];
  $("#dcl-cat-themes").innerHTML = themeButtons.map(([id, label]) => `<button type="button" class="dcl-filter-opt" data-theme-filter="${esc(id)}" aria-pressed="${id === "all"}">${label}</button>`).join("");
  $("#dcl-cat-states").innerHTML = STATES.map((s) => `<button type="button" class="dcl-filter-opt" data-state-filter="${s.id}" aria-pressed="${s.id === "all"}">${esc(T.states[s.id])}</button>`).join("");

  const input = $("#dcl-cat-search");
  const clear = $("#dcl-cat-search-clear");
  const results = $("#dcl-cat-results");
  const more = $("#dcl-cat-more");
  const status = $("#dcl-cat-status");
  const sortSelect = $("#dcl-cat-sort");

  // DE#368: stato iniziale dall'URL e, per la stessa combinazione di ricerca e
  // filtri, paginazione e scroll dalla voce di cronologia. `window` viene dal
  // documento (in JSDOM non è globale); senza finestra il catalogo resta in memoria.
  const win = root.ownerDocument?.defaultView ?? null;
  const historyState = () => { try { return win?.history?.state ?? null; } catch { return null; } };
  Object.assign(state, parseCatalogParams(win?.location?.search ?? "", { themes: themeButtons.map(([id]) => id) }));
  const saved = readCatalogHistory(historyState());
  const restoring = saved !== null && saved.key === catalogFilterKey(state);
  if (restoring) state.limit = clampCatalogLimit(saved.limit, filterCatalog(catalog.datasets, state).length);
  // Il browser può aver ripristinato da sé i valori dei campi (la select
  // dell'ordinamento): i controlli seguono sempre lo stato, mai il contrario.
  if (input) input.value = state.search;
  if (sortSelect) sortSelect.value = state.sort;

  const timer = (fn, ms) => (win?.setTimeout ?? setTimeout)(fn, ms);
  const cancel = (id) => (win?.clearTimeout ?? clearTimeout)(id);
  const maxScroll = () => {
    const el = root.ownerDocument?.documentElement;
    return el ? el.scrollHeight - (win?.innerHeight ?? 0) : 0;
  };
  const currentScroll = () => clampCatalogScroll(win?.scrollY ?? 0);
  let urlTimer = null;
  let scrollTimer = null;
  let ready = false;
  // Scrive URL e voce di cronologia con replaceState. `resetScroll` azzera lo
  // scroll salvato quando cambia la combinazione di ricerca e filtri.
  const commit = ({ resetScroll = false, scrollY } = {}) => {
    if (urlTimer !== null) { cancel(urlTimer); urlTimer = null; }
    if (scrollTimer !== null) { cancel(scrollTimer); scrollTimer = null; }
    if (!win?.history?.replaceState || !win.location) return;
    try {
      const { pathname, search, hash } = win.location;
      const entry = { key: catalogFilterKey(state), limit: state.limit, scrollY: resetScroll ? 0 : clampCatalogScroll(scrollY ?? currentScroll()) };
      win.history.replaceState(writeCatalogHistory(historyState(), entry), "", `${pathname}${catalogSearch(state, search)}${hash}`);
    } catch {
      // Safari limita le chiamate ravvicinate; in un documento senza URL
      // (about:blank) replaceState non è ammesso. Il catalogo resta usabile.
    }
  };
  // Digitazione: l'URL si aggiorna 150 ms dopo l'ultima battuta.
  const commitLater = () => {
    if (urlTimer !== null) cancel(urlTimer);
    urlTimer = timer(() => { urlTimer = null; commit({ resetScroll: true }); }, CATALOG_URL_DEBOUNCE_MS);
  };
  // Prima di lasciare la pagina: un aggiornamento in attesa non va perso.
  const flush = () => { if (ready) commit(); };
  const restoreScroll = (y) => {
    if (!win || typeof win.scrollTo !== "function" || !(y > 0)) return;
    try { win.scrollTo(0, clampCatalogScroll(y, maxScroll())); } catch { /* ambienti senza scroll */ }
  };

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
    set("dcl-cat-count", n(list.length));
    // In italiano il testo dopo il contatore resta quello del template.
    const countText = $("#dcl-cat-count")?.nextSibling;
    if (normalizeLocale(locale) !== "it" && countText?.nodeType === 3) countText.textContent = T.countLabel(n(list.length));
    set("dcl-cat-shown", list.length > shown.length ? T.shown(n(shown.length)) : "");
    if (!list.length) {
      results.innerHTML = `<div class="dcl-state"><div class="dcl-state-title">${T.emptyTitle}</div><p>${T.emptyText}</p><button type="button" class="dcl-btn-ghost" data-dcl-reset>${T.reset}</button></div>`;
    } else if (state.view === "grid") {
      results.innerHTML = `<div class="dcl-cat-grid">${shown.map((d) => card(d, 2, locale, cards)).join("")}</div>`;
    } else {
      results.innerHTML = `<div class="dcl-table-frame"><div class="dcl-table-scroll"><table class="dcl-table"><thead><tr><th>${T.thDataset}</th><th>${T.thSource}</th><th>${T.thPeriod}</th><th class="dcl-num">${T.thColumns}</th><th class="dcl-num">${T.thLicense}</th></tr></thead><tbody>${shown.map((d) => row(d, locale, cards)).join("")}</tbody></table></div></div>`;
    }
    if (more) {
      more.hidden = list.length <= shown.length;
      more.textContent = T.more(n(Math.min(24, list.length - shown.length)));
    }
    // A13: la regione di stato parla solo dopo «Mostra altri»; filtri, ricerca,
    // ordinamento e vista la svuotano (lo svuotamento non viene annunciato).
    if (status) status.textContent = announce ? T.announce(n(shown.length), n(list.length)) : "";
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

  const reset = () => { state.search = ""; state.theme = "all"; state.state = "all"; state.limit = 24; if (input) input.value = ""; render(); commit({ resetScroll: true }); };
  input?.addEventListener("input", () => { state.search = input.value; state.limit = 24; render(); commitLater(); });
  clear?.addEventListener("click", () => { input.value = ""; state.search = ""; state.limit = 24; render(); commit({ resetScroll: true }); input.focus(); });
  sortSelect?.addEventListener("change", (e) => { state.sort = e.target.value; render(); commit(); });
  more?.addEventListener("click", () => {
    const prev = Math.min(state.limit, filterCatalog(catalog.datasets, state).length);
    state.limit += 24;
    if (render({ announce: true }) > prev) focusItem(prev);
    commit();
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
    if (t) { state.theme = t.dataset.themeFilter; state.limit = 24; render(); commit({ resetScroll: true }); return; }
    const s = e.target.closest("[data-state-filter]");
    if (s) { state.state = s.dataset.stateFilter; state.limit = 24; render(); commit({ resetScroll: true }); return; }
    const v = e.target.closest("[data-view]");
    if (v) { state.view = v.dataset.view; render(); commit(); return; }
    if (e.target.closest("[data-dcl-reset]")) reset();
  });
  // Clic su un link (anche subito dopo una battuta): l'URL e lo scroll vengono
  // scritti prima della navigazione. Fase di cattura, prima di ogni altro gestore.
  root.addEventListener("click", (e) => { if (e.target.closest?.("a[href]")) flush(); }, true);
  render();

  // Lo scroll lo gestisce il catalogo: il ripristino nativo, prima che le voci
  // siano ricostruite, porterebbe in una posizione sbagliata (G0, mobile).
  try { if (win?.history && "scrollRestoration" in win.history) win.history.scrollRestoration = "manual"; } catch { /* non supportato */ }
  // Ripristino una sola volta, dopo il primo render; mai ai cambi di filtro.
  if (restoring) {
    const y = saved.scrollY;
    if (typeof win?.requestAnimationFrame === "function") win.requestAnimationFrame(() => restoreScroll(y));
    else restoreScroll(y);
  }
  // Prima scrittura: valori predefiniti tolti dall'URL, parametri non validi
  // ripuliti, voce di cronologia creata (senza cambiare lo scroll salvato).
  if (win) {
    // In ripristino lo scroll salvato resta finché il rAF non lo riapplica.
    commit(restoring ? { scrollY: saved.scrollY } : { resetScroll: true });
    ready = true;
    win.addEventListener("scroll", () => {
      if (scrollTimer !== null) cancel(scrollTimer);
      scrollTimer = timer(() => { scrollTimer = null; commit(); }, CATALOG_URL_DEBOUNCE_MS);
    }, { passive: true });
    win.addEventListener("pagehide", flush);
    // bfcache: DOM e stato JS restano quelli di prima, nessun nuovo montaggio;
    // si riallinea solo lo scroll salvato, se il browser non lo ha conservato.
    win.addEventListener("pageshow", (e) => { if (e.persisted) restoreScroll(readCatalogHistory(historyState())?.scrollY); });
  }
}

// ── Pagine tematiche /temi/<slug> (D-U03-TEMI-01, opzione A) ───────────────
// Nessuna pagina tema nel prototipo: il corpo usa i componenti del catalogo
// (schede dataset, riquadri dei temi dell'hub) e gli indicatori della scheda
// progetto. Contenuti e regole di calcolo invariati rispetto a #311.

/** Dataset con pagina, periodo complessivo e fonti di un tema (logica di #311). */
export function themeSummary(theme, catalog) {
  const datasets = (theme.datasets || [])
    .map((s) => catalog.datasets.find((d) => d.url_slug === s))
    .filter((d) => d && datasetHref(d));
  // Il periodo è quello del catalogo ({start,end}): un dataset senza periodo non produce NaN.
  const periodi = datasets.map((d) => d.period).filter((p) => p && p.start && p.end);
  // `source` non è più pubblicato da ACB per la maggior parte dei dataset: si ricade su `source_id`.
  const sources = [...new Set(datasets.map((d) => d.source || d.source_id).filter(Boolean))];
  const period = periodi.length
    ? `${Math.min(...periodi.map((p) => Number(p.start)))}–${Math.max(...periodi.map((p) => Number(p.end)))}`
    : "—";
  return { datasets, period, sources };
}

export function mountTheme({ theme, catalog, themes, cards = {}, locale = "it" }) {
  const T = tx(locale);
  const lang = normalizeLocale(locale);
  const n = (x) => num(x, locale);
  const { datasets, period, sources } = themeSummary(theme, catalog);
  const intro = $("#dcl-theme-intro");
  if (intro) {
    // Testo di apertura: `intro_en` se esiste, altrimenti italiano marcato (D-G).
    const text = localField(theme, "intro", locale);
    intro.textContent = text.value || "";
    if (text.lang && text.value) intro.setAttribute("lang", text.lang);
  }
  const ind = $("#dcl-theme-indicators");
  if (ind) ind.innerHTML = [[T.themeIndicators.datasets, n(datasets.length)], [T.themeIndicators.period, period], [T.themeIndicators.sources, n(sources.length)]]
    .map(([k, v]) => `<div class="dcl-ind"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  const list = $("#dcl-theme-datasets");
  if (list) {
    const catalogLink = localizedHref("catalog", locale);
    const linkLabel = lang === "it" ? "Catalogo dataset" : "dataset catalogue";
    const link = `<a class="dcl-inline-link" href="${catalogLink.href}"${lang !== "it" && catalogLink.hreflang === "it" ? ' hreflang="it"' : ""}>${linkLabel}</a>`;
    list.innerHTML = datasets.length
      ? `<div class="dcl-cat-grid">${datasets.map((d) => card(d, 3, locale, cards)).join("")}</div>`
      : `<div class="dcl-empty" role="status">${icon("database")}<div><div class="dcl-empty-title">${T.themeEmptyTitle}</div><p>${T.themeEmptyText(link)}</p></div></div>`;
  }
  const others = $("#dcl-theme-others");
  if (others) {
    others.innerHTML = themeBreakdown(catalog, themes).filter((t) => t.slug !== theme.slug).map((t) => topicLink(t, locale)).join("");
  }
}
