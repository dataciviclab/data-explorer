/**
 * Pagine che ogni slug di `MIGRATED` porta in un sito di prova: pagina unificata
 * nelle due lingue e tre rimandi, scritti dal generatore vero. Con l'elenco vuoto
 * non aggiunge nulla. Serve ai test che costruiscono un sito finto e passano per
 * `legacyRedirects()`: senza queste pagine il passo SEO e il crawl devono fallire.
 */
import { redirectHtml } from "../scripts/redirects.mjs";
import { MIGRATED, legacyRedirects } from "../src/import/i18n/routes.js";

/** `doc(lang, slug)`: documento HTML della pagina unificata. Restituisce `[{ rel, html }]`. */
export const migratedPages = (doc) => [
  ...MIGRATED.flatMap((slug) => [
    { rel: `catalogo/${slug}.html`, html: doc("it", slug) },
    { rel: `en/catalog/${slug}.html`, html: doc("en", slug) },
  ]),
  ...legacyRedirects().map((r) => ({ rel: `${r.from.slice(1)}.html`, html: redirectHtml(r) })),
];

/** Pagine vere aggiunte (due per slug) e file di rimando (tre per slug). */
export const MIGRATED_PAGES = MIGRATED.length * 2;
export const MIGRATED_STUBS = MIGRATED.length * 3;
