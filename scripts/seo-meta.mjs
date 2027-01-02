/**
 * seo-meta.mjs — metadati della PR B di U-06 (platform-prototype#12): titoli,
 * description, Open Graph e JSON-LD, calcolati dal passo `seo.mjs` a partire
 * dall'inventario (D-U06-17, D-U06-22).
 *
 * Regole (DECISIONS [U06-PRB-DECISIONI-2212], U06_PIANO §22):
 *  - titoli nel formato del prototipo «Pagina · DataCivicLab» (D-U06-9/22, G3 del
 *    22/12), uguali per ogni rotta e indipendenti dai percorsi: la pagina si
 *    riconosce dalla tabella delle rotte (`resolveRoute`), il nome dai dati o dal
 *    primo `<h1>`;
 *  - description solo da fonti registrate (D-U06-11/21): quella già presente
 *    nella pagina, i dati (catalogo, schede, temi) o il paragrafo introduttivo
 *    pubblicato nella stessa lingua; mai testo italiano su una pagina inglese,
 *    mai testo calcolato nel browser; altrimenti omessa con il motivo;
 *  - Open Graph «metadati disponibili» (D-U06-10): un solo set per pagina,
 *    nessuna `og:image`, `twitter:card=summary`; la conformità completa non si
 *    dichiara (FU-U06-OGIMAGE);
 *  - JSON-LD `Dataset` secondo J2 (D-ROTTA-5, D-U06-12 aggiornata): nessun
 *    `@id`; `identifier` = slug DI come `PropertyValue` (`dcl:slug`); `url` =
 *    canonical; solo `name`, `description`, `temporalCoverage` verificati.
 */
import { legacyRedirects, resolveDataset, resolveRoute } from "../src/import/i18n/routes.js";
import { internalReference } from "./lib/internal-refs.mjs";

// Definizione unica dei riferimenti interni, condivisa con check-internal-refs.mjs.
export { internalReference };

export const SITE_NAME = "DataCivicLab";
const SEP = " · ";

/** Titoli di rotta approvati in G3 (22/12/2026). `null` = titolo dal nome della pagina. */
export const ROUTE_TITLES = {
  it: {
    home: "DataCivicLab — Dati pubblici, leggibili e condivisibili",
    explorer: "Esplora",
    catalog: "Catalogo dataset",
    observatories: "Osservatorio delle fonti pubbliche",
    visualizations: "Visualizzazioni e mappe",
    projects: "Progetti e analisi",
    "data-cards": "Schede dataset",
    methodology: "Metodologia e standard operativo",
    documentation: "Documentazione tecnica",
    about: "Chi siamo e team",
    collaborations: "Collaborazioni professionali",
    community: "Community open source",
    contacts: "Contatti e Domanda civica",
  },
  en: {
    home: "DataCivicLab — Public data, readable and shareable",
    explorer: "Explore",
    catalog: "Dataset catalogue",
    observatories: "Public source observatory",
    visualizations: "Visualisations and maps",
    projects: "Projects and analyses",
    "data-cards": "Dataset sheets",
    methodology: "Methodology and operating standard",
    documentation: "Technical documentation",
    about: "About us and our team",
    collaborations: "Professional collaborations",
    community: "Open source community",
    contacts: "Contacts and Civic Question",
  },
};

/** Qualifica dopo il nome, per le rotte con un nome di pagina (G3). */
const KIND = {
  it: { themes: "Tema", "data-card": "Scheda dataset", "source-detail": "Scheda fonte", "documentation-guide": "Documentazione" },
  en: { themes: "Theme", "data-card": "Dataset sheet", "source-detail": "Source sheet", "documentation-guide": "Documentation" },
};

/** Rotte che leggono nome, descrizione e periodo da cards.json: scheda e pagina unificata. */
const CARD_ROUTES = new Set(["data-card", "catalog-detail"]);

const OG_LOCALE = { it: "it_IT", en: "en_GB" };

/** Rotta della pagina (id e parametri), oppure `null` per le pagine fuori tabella. */
export function routeInfo(path) {
  const r = resolveRoute(path);
  return r ? { id: r.route.id, params: r.params || {} } : null;
}

/** Dati dei metadati, indicizzati per slug pubblico (parametro di rotta). */
export function indexData({ catalog = null, cards = null, themes = null } = {}) {
  const datasets = Array.isArray(catalog?.datasets) ? catalog.datasets : Array.isArray(catalog) ? catalog : [];
  const byUrlSlug = new Map();
  for (const d of datasets) if (d && d.url_slug && d.published === true) byUrlSlug.set(d.url_slug, d);
  const themeList = Array.isArray(themes) ? themes : [];
  return {
    datasetBySlug: byUrlSlug,
    cardBySlug: new Map(Object.entries(cards || {})),
    themeBySlug: new Map(themeList.map((t) => [t.slug, t])),
    available: { catalog: Boolean(catalog), cards: Boolean(cards), themes: Boolean(themes) },
  };
}

const localized = (obj, field, lang) => (lang === "en" ? obj?.[`${field}_en`] : obj?.[field]) || null;

/** Titolo della pagina e fonte (G3, D-U06-22). */
export function pageTitle({ route, lang, h1, title }, data) {
  const L = lang === "en" ? "en" : "it";
  const fixed = route ? ROUTE_TITLES[L][route.id] : undefined;
  if (route?.id === "home") return { title: fixed, source: "rotta (G3)" };
  if (fixed) return { title: `${fixed}${SEP}${SITE_NAME}`, source: "rotta (G3)" };
  let name = null;
  let source = null;
  if (CARD_ROUTES.has(route?.id)) {
    const card = data.cardBySlug.get(route.params.slug);
    name = localized(card, "name", L);
    source = name ? `cards.json (${L === "en" ? "name_en" : "name"})` : null;
  } else if (route?.id === "themes") {
    const theme = data.themeBySlug.get(route.params.slug);
    name = localized(theme, "name", L);
    source = name ? `themes.json (${L === "en" ? "name_en" : "name"})` : null;
  }
  if (!name && h1) {
    name = h1;
    source = "primo h1 della pagina";
  }
  if (!name && title) {
    // Titolo già presente (front matter): senza i suffissi del sito, così la
    // seconda esecuzione ritrova lo stesso nome (idempotenza, D-U06-18).
    const kindOf = route ? KIND[L][route.id] : undefined;
    let base = title.replace(/\s*(\|\s*DataCivicLab Explorer|·\s*DataCivicLab)\s*$/, "").trim();
    if (kindOf && base.endsWith(` — ${kindOf}`)) base = base.slice(0, -` — ${kindOf}`.length).trim();
    name = base || null;
    source = name ? "titolo della pagina (front matter)" : null;
  }
  if (!name) return { title: SITE_NAME, source: "nessun nome disponibile" };
  const kind = route ? KIND[L][route.id] : undefined;
  return { title: kind ? `${name} — ${kind}${SEP}${SITE_NAME}` : `${name}${SEP}${SITE_NAME}`, source };
}

/**
 * Description della pagina: `{ value, source }` da emettere, `{ keep, source }`
 * se la pagina ne ha già una, `{ omitted }` con il motivo.
 */
export function pageDescription(args, data) {
  const d = derivedDescription(args, data);
  const ref = d.value ? internalReference(d.value) : null;
  return ref ? { omitted: `riferimento interno nel testo («${ref}»): da correggere nella pulizia editoriale, non nei metadati` } : d;
}

function derivedDescription({ route, lang, type, indexable, existing, intro }, data) {
  const L = lang === "en" ? "en" : "it";
  if (existing) return { keep: true, source: "già nella pagina (front matter o modello)" };
  if (!indexable) return { omitted: "pagina non indicizzabile" };
  if (route?.id === "dataset") {
    if (!data.available.catalog) return { omitted: "catalogo non disponibile nel build" };
    const d = data.datasetBySlug.get(route.params.slug);
    return d?.description ? { value: d.description, source: "catalog.json (description)" } : { omitted: "descrizione assente nel catalogo" };
  }
  if (CARD_ROUTES.has(route?.id)) {
    const card = data.cardBySlug.get(route.params.slug);
    const v = localized(card, "description", L);
    if (v) return { value: v, source: `cards.json (${L === "en" ? "description_en" : "description"})` };
    return { omitted: L === "en" ? "description_en assente: nessun testo italiano su una pagina inglese (D-U06-21)" : "descrizione assente nella scheda" };
  }
  if (route?.id === "themes") {
    const theme = data.themeBySlug.get(route.params.slug);
    const v = localized(theme, "description", L);
    if (v) return { value: v, source: `themes.json (${L === "en" ? "description_en" : "description"})` };
    return { omitted: "descrizione del tema assente" };
  }
  if (type === "progetto") {
    return { omitted: L === "en" ? "descrizione inglese del progetto assente (fallback italiano non usato, D-U06-21)" : "descrizione del progetto assente" };
  }
  if (!intro) return { omitted: "nessun paragrafo introduttivo pubblicato" };
  if (intro.lang && intro.lang !== L) return { omitted: `paragrafo introduttivo in lingua ${intro.lang}: non usato (D-U06-21)` };
  if (intro.runtime) return { omitted: "paragrafo introduttivo con valori calcolati nel browser: testo statico incompleto" };
  if (!intro.text) return { omitted: "paragrafo introduttivo vuoto" };
  return { value: intro.text, source: `paragrafo introduttivo pubblicato (${intro.kind})` };
}

/**
 * Periodo ISO 8601 (`AAAA/AAAA`) solo se verificabile: `period` coerente e
 * uguale al primo e all'ultimo anno pubblicato. Senza anni pubblicati (assenti,
 * vuoti o non numerici) il periodo non è verificabile e la proprietà si omette.
 */
export function temporalCoverage(entry) {
  const p = entry?.period;
  if (!p || !Number.isInteger(p.start) || !Number.isInteger(p.end) || p.start > p.end) return null;
  const years = Array.isArray(entry.published_years) ? entry.published_years : [];
  if (!years.length || !years.every(Number.isInteger)) return null;
  if (Math.min(...years) !== p.start || Math.max(...years) !== p.end) return null;
  return p.start === p.end ? String(p.start) : `${p.start}/${p.end}`;
}

/**
 * Contratto `page_url` (D-ROTTA-11, DE#338) sul build, senza modificarlo:
 *  - dataset non pubblicati: fuori dal controllo (contati);
 *  - dataset pubblicato senza `page_url`: errore (URL mancante);
 *  - `page_url` senza pagina nel build: errore, salvo un rimando dichiarato verso
 *    la pagina canonica (snapshot precedente alla migrazione dello slug);
 *  - `page_url` diverso dalla pagina canonica del dataset (`resolveDataset`): errore;
 *  - pagina con JSON-LD: `identifier` = slug DI e `url` = canonical di `page_url`, altrimenti errore;
 *  - pagina senza JSON-LD: ammessa solo se l'omissione ha un motivo registrato
 *    (nota), altrimenti errore.
 */
export function checkPageUrl(records, datasets, canonicalOf, redirects = legacyRedirects(), migrated = undefined) {
  const declared = new Map(redirects.map((r) => [r.from, r.to]));
  const errors = [];
  const notes = [];
  let unpublished = 0;
  const byPath = new Map(records.map((r) => [r.path, r]));
  for (const d of datasets || []) {
    if (!d || d.published !== true) {
      unpublished += 1;
      continue;
    }
    if (!d.page_url) {
      errors.push(`${d.slug}: dataset pubblicato senza page_url`);
      continue;
    }
    const page = declared.get(d.page_url) ?? d.page_url;
    const rec = byPath.get(page);
    if (!rec) {
      errors.push(`${d.page_url}: page_url di ${d.slug} senza pagina nel build`);
      continue;
    }
    const expected = resolveDataset(d, "it", { migrated }).href;
    if (expected && page !== expected) {
      errors.push(`${d.page_url}: page_url di ${d.slug} diverso dalla pagina canonica ${expected}`);
      continue;
    }
    const sd = rec.structured_data;
    if (!sd) {
      const why = rec.metadata_sources?.jsonld_omitted;
      if (why) notes.push(`${d.page_url}: JSON-LD omesso (${why})`);
      else errors.push(`${d.page_url}: JSON-LD assente senza motivo registrato`);
      continue;
    }
    if (sd.identifier !== d.slug) errors.push(`${d.page_url}: JSON-LD con identifier ${sd.identifier}, atteso ${d.slug}`);
    if (sd.url !== canonicalOf(page)) errors.push(`${d.page_url}: JSON-LD con url ${sd.url}, atteso il canonical di page_url`);
  }
  return { errors, notes, unpublished };
}

/** Blocco JSON-LD `Dataset` (J2) per dashboard e schede, oppure `{ omitted }`. */
export function datasetJsonLd({ route, lang, canonical }, data, description) {
  const L = lang === "en" ? "en" : "it";
  let entry = null;
  let name = null;
  if (route?.id === "dataset") {
    entry = data.datasetBySlug.get(route.params.slug);
    name = entry?.name || null;
  } else if (CARD_ROUTES.has(route?.id)) {
    const card = data.cardBySlug.get(route.params.slug);
    entry = card ? { ...card, published_years: data.datasetBySlug.get(route.params.slug)?.published_years ?? card.published_years } : null;
    name = localized(card, "name", L);
  } else {
    return null;
  }
  if (!entry || !entry.slug) return { omitted: "dataset non trovato nei dati del build" };
  if (!name) return { omitted: L === "en" ? "nome inglese assente" : "nome assente" };
  if (!description) return { omitted: "description assente: name e description sono il minimo (D-U06-12)" };
  const ld = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name,
    description,
    identifier: { "@type": "PropertyValue", propertyID: "dcl:slug", value: entry.slug },
    url: canonical,
  };
  const tc = temporalCoverage(entry);
  if (tc) ld.temporalCoverage = tc;
  return { value: ld, identifier: entry.slug };
}

const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** JSON sicuro dentro `<script>`. */
const jsonForScript = (obj) => JSON.stringify(obj).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

/** Elementi gestiti da aggiungere al blocco del head (description, Open Graph, JSON-LD). */
export function metaTags(rec) {
  const m = rec.seo;
  if (!m) return [];
  const out = [];
  if (m.description_emit) out.push(`<meta name="description" content="${escAttr(m.description_emit)}">`);
  const desc = m.description_effective;
  out.push(`<meta property="og:title" content="${escAttr(m.title)}">`);
  if (desc) out.push(`<meta property="og:description" content="${escAttr(desc)}">`);
  out.push('<meta property="og:type" content="website">');
  out.push(`<meta property="og:url" content="${escAttr(rec.canonical)}">`);
  out.push(`<meta property="og:site_name" content="${SITE_NAME}">`);
  out.push(`<meta property="og:locale" content="${OG_LOCALE[rec.lang] || OG_LOCALE.it}">`);
  for (const code of Object.keys(rec.hreflang || {})) {
    if (code !== "x-default" && code !== rec.lang && OG_LOCALE[code]) out.push(`<meta property="og:locale:alternate" content="${OG_LOCALE[code]}">`);
  }
  out.push('<meta name="twitter:card" content="summary">');
  if (m.jsonld) out.push(`<script type="application/ld+json">${jsonForScript(m.jsonld)}</script>`);
  return out;
}
