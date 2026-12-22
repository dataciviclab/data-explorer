/**
 * routes.js — tabella unica delle rotte IT/EN (U-05, D-G).
 *
 * Porting di `ROUTE_MAP` (`src/app/routes.ts`) di platform-prototype sulle
 * rotte reali di data-explorer: percorsi italiani invariati, inglese sotto
 * `/en/` con i segmenti del prototipo, slug invariati. Le rotte assenti nel
 * prototipo seguono D-G: `/en/themes/:slug`, `/en/data-cards/:slug`; le
 * dashboard `/dataset/:slug` non hanno versione inglese.
 *
 * `translated: true` solo quando la pagina inglese esiste ed è completa (D-G:
 * nessuna pagina EN incompleta pubblicata). Il selettore, i link della shell
 * e i test leggono solo questa tabella.
 *
 * Copertura: la tabella elenca le rotte che hanno, o avranno, una controparte
 * nell'altra lingua. Non elenca le viste incrociate (`/cross-views/:slug`): lì
 * `resolveRoute` restituisce `null` e il selettore mostra EN «in arrivo», come
 * per ogni pagina senza versione inglese (review di data-explorer#361).
 *
 * Traduzione per slug (U-05 lotto 4): una rotta parametrica con `slugs` è
 * tradotta solo per gli slug elencati. Le guide della documentazione
 * (`documentation-guide`) entrano una alla volta, quando esiste il loro testo
 * inglese in `catalog/i18n/docs/en/<slug>.md` (lo verifica
 * `tests/i18n-lotto4.test.mjs`); per le altre il selettore resta «in arrivo» e
 * i link inglesi portano alla guida italiana con « · IT».
 */

import { DEFAULT_LOCALE, EN_PREFIX, normalizeLocale } from "./locale.js";

export const ROUTE_TABLE = [
  { id: "home", it: "/", en: "/en/", translated: true },
  { id: "explorer", it: "/esplora", en: "/en/explore", translated: true },
  { id: "catalog", it: "/catalogo", en: "/en/catalog", translated: true },
  { id: "projects", it: "/progetti/", en: "/en/projects/", translated: true },
  // Segnaposto solo italiano (noindex): prima di `project-detail`, che lo
  // intercetterebbe portando il selettore a /en/projects/ecosistema, inesistente.
  { id: "project-ecosystem", it: "/progetti/ecosistema", en: null, translated: false },
  { id: "project-detail", it: "/progetti/:slug", en: "/en/projects/:slug", translated: true },
  { id: "themes", it: "/temi/:slug", en: "/en/themes/:slug", translated: true },
  { id: "data-cards", it: "/schede/", en: "/en/data-cards/", translated: true },
  { id: "data-card", it: "/schede/:slug", en: "/en/data-cards/:slug", translated: true },
  { id: "dataset", it: "/dataset/:slug", en: null, translated: false },
  { id: "methodology", it: "/metodo/", en: "/en/methodology/", translated: true },
  { id: "documentation", it: "/metodo/documentazione/", en: "/en/methodology/documentation/", translated: true },
  {
    id: "documentation-guide",
    it: "/metodo/documentazione/:slug",
    en: "/en/methodology/documentation/:slug",
    translated: true,
    // Lotto 4: blocco A (le prime quattro), blocco B (Agenti AI, Setup
    // locale) e 4C (Domande frequenti). Una guida nuova resta italiana finché
    // non ha il suo testo inglese.
    slugs: ["come-contribuire", "dataset-project-flow", "governance-model", "glossario", "agenti-ai", "local-setup", "domande-frequenti"],
  },
  { id: "about", it: "/chi-siamo", en: "/en/about", translated: true },
  { id: "collaborations", it: "/collaborazioni", en: "/en/collaborations", translated: true },
  { id: "community", it: "/community", en: "/en/community", translated: true },
  { id: "contacts", it: "/contatti", en: "/en/contacts", translated: true },
];

const byId = new Map(ROUTE_TABLE.map((r) => [r.id, r]));

export function routeById(id) {
  return byId.get(id) ?? null;
}

/**
 * Percorso confrontabile, uguale per tutte le forme di una stessa pagina:
 * senza `.html`, `/index` → `/`, e la radice di una lingua sempre con la barra
 * finale (`/en`, `/en/`, `/en/index`, `/en/index.html` → `/en/`).
 */
export function normalizeRoutePath(path = "/") {
  let p = String(path).split(/[?#]/)[0].replace(/\.html$/, "").replace(/(^|\/)index$/, "$1");
  if (p === "") p = "/";
  if (p === EN_PREFIX) p = `${EN_PREFIX}/`;
  return p;
}
const normalize = normalizeRoutePath;

function match(pattern, path) {
  const ps = pattern.split("/");
  const xs = path.split("/");
  if (ps.length !== xs.length) return null;
  const params = {};
  for (let i = 0; i < ps.length; i += 1) {
    if (ps[i].startsWith(":")) {
      if (!xs[i]) return null;
      params[ps[i].slice(1)] = xs[i];
    } else if (ps[i] !== xs[i]) {
      return null;
    }
  }
  return params;
}

function fill(pattern, params) {
  return pattern.replace(/:([A-Za-z0-9_]+)/g, (_, k) => params[k] ?? "");
}

/** Rotta e lingua di un percorso; `null` se la rotta non è in tabella. */
export function resolveRoute(path) {
  const p = normalize(path);
  for (const route of ROUTE_TABLE) {
    for (const locale of ["it", "en"]) {
      if (!route[locale]) continue;
      const params = match(route[locale], p);
      if (params) return { route, locale, params };
    }
  }
  return null;
}

/**
 * Rotta tradotta per questi parametri: `translated` e, se la rotta elenca gli
 * slug tradotti (`slugs`), slug compreso nell'elenco.
 */
export function isRouteTranslated(route, params = {}) {
  if (!route?.translated) return false;
  return !route.slugs || route.slugs.includes(params.slug);
}

/**
 * Collegamento a una rotta nella lingua richiesta. In inglese, finché la
 * pagina non è tradotta, il link porta alla pagina italiana (`hreflang: "it"`).
 */
export function localizedHref(id, locale = DEFAULT_LOCALE, params = {}) {
  const route = routeById(id);
  if (!route) return null;
  const useEn = normalizeLocale(locale) === "en" && isRouteTranslated(route, params) && route.en;
  return {
    href: fill(useEn ? route.en : route.it, params),
    hreflang: useEn || normalizeLocale(locale) === "it" ? normalizeLocale(locale) : "it",
  };
}

/**
 * Stessa pagina nell'altra lingua. `null` se non esiste: il selettore lo
 * dichiara invece di portare a una pagina incompleta.
 */
export function counterpartHref(path, targetLocale) {
  const found = resolveRoute(path);
  if (!found) return null;
  const target = normalizeLocale(targetLocale);
  if (found.locale === target) return fill(found.route[target], found.params);
  if (!isRouteTranslated(found.route, found.params) || !found.route[target]) return null;
  return fill(found.route[target], found.params);
}

/**
 * Versioni linguistiche di una pagina (U-05 lotto 5, preparazione di U-06):
 * `{ it, en }` con le sole controparti che esistono davvero (rotta tradotta, e
 * per le rotte con `slugs` slug tradotto). `null` se il percorso non è in
 * tabella. Nessun consumatore fino a U-06: niente hreflang né sitemap qui.
 */
export function alternates(path) {
  const found = resolveRoute(path);
  if (!found) return null;
  const out = { [found.locale]: fill(found.route[found.locale], found.params) };
  for (const target of ["it", "en"]) {
    if (target === found.locale) continue;
    const href = counterpartHref(path, target);
    if (href) out[target] = href;
  }
  return out;
}

/** Percorsi inglesi pubblicati (pagine tradotte, senza parametri). */
export function publishedEnglishPaths() {
  return ROUTE_TABLE.filter((r) => r.translated && r.en && !r.en.includes(":")).map((r) => r.en);
}
