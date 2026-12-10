/**
 * locale.js — lingua della pagina (U-05, D-G).
 *
 * La lingua di una pagina dipende solo dal suo URL: `/en` e `/en/…` sono in
 * inglese, tutto il resto in italiano. La preferenza salvata (`dcl-locale`)
 * non sovrascrive mai la lingua dell'URL richiesto: serve solo a ricordare la
 * scelta esplicita fatta con il selettore. Nessun redirect automatico.
 *
 * Modulo senza dipendenze: lo importano sia gli script di build (Node) sia i
 * moduli della pagina (browser).
 */

export const LOCALES = ["it", "en"];
export const DEFAULT_LOCALE = "it";

/** Chiave della preferenza esplicita, la stessa del prototipo (`App.tsx`). */
export const LOCALE_STORAGE_KEY = "dcl-locale";

/** Prefisso delle pagine inglesi. */
export const EN_PREFIX = "/en";

/** Locale di `Intl` per numeri e date (D-G: `en-GB`). */
export const INTL_LOCALE = { it: "it-IT", en: "en-GB" };

/** Lingua da un percorso di Framework o del browser (`/en/index`, `/en/`, `/en`). */
export function localeFromPath(path = "/") {
  const p = String(path).replace(/\.html$/, "");
  return p === EN_PREFIX || p.startsWith(`${EN_PREFIX}/`) ? "en" : DEFAULT_LOCALE;
}

/** Locale valido, altrimenti quello predefinito. */
export function normalizeLocale(locale) {
  return LOCALES.includes(locale) ? locale : DEFAULT_LOCALE;
}

export function intlLocale(locale) {
  return INTL_LOCALE[normalizeLocale(locale)];
}
