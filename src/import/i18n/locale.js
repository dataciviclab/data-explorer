/**
 * locale.js — lingua della pagina (U-05, D-G).
 *
 * La lingua di una pagina dipende solo dal suo URL: `/en` e `/en/…` sono in
 * inglese, tutto il resto in italiano. La preferenza salvata (`dcl-locale`)
 * non sovrascrive mai la lingua dell'URL richiesto: serve solo a ricordare la
 * scelta esplicita fatta con il selettore. Nessun redirect automatico.
 *
 * `dcl-locale` oggi viene scritto (clic sul selettore) e **non viene letto** da
 * nessun codice: è voluto (D-G, nessun redirect automatico). La chiave resta
 * quella del prototipo perché una funzione futura che la usi, per esempio un
 * suggerimento non invasivo, non debba migrare dati salvati (review di
 * data-explorer#361).
 *
 * Lingue sconosciute: `normalizeLocale` e `intlLocale` ricadono sull'italiano,
 * lingua primaria (per esempio `intlLocale("fr")` → `it-IT`). Le lingue
 * supportate sono solo `LOCALES`.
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
