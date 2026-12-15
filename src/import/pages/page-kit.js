/**
 * page-kit.js — strumenti comuni dei template di pagina IT/EN (U-05 lotto 3, D-G).
 *
 * I template di `src/import/pages/` producono il Markdown di una pagina per una
 * lingua; i page loader di Observable Framework (`src/<pagina>.md.js`) lo
 * stampano al build. Così l'HTML resta statico, come con un file `.md`, ma la
 * stessa struttura serve italiano e inglese senza markup duplicato (finding di
 * data-explorer#361).
 *
 * Nessuna traduzione a runtime: i testi di ogni lingua sono scritti nel modulo
 * della pagina. Una lingua senza testi revisionati non produce una pagina
 * (`pageText` fallisce): la versione inglese esiste solo quando i suoi testi
 * sono stati rivisti (D-G, revisione di Matteo).
 *
 * Moduli senza dipendenze esterne: li eseguono i page loader (Node) e i test.
 */

import { normalizeLocale } from "../i18n/locale.js";
import { localizedHref } from "../i18n/routes.js";
import { italianMarker } from "../i18n/strings.js";

/** Testi della pagina nella lingua richiesta; errore se non esistono. */
export function pageText(texts, locale, page) {
  const lang = normalizeLocale(locale);
  const text = texts[lang];
  if (!text) throw new Error(`${page}: testi «${lang}» assenti (nessuna traduzione a runtime)`);
  return text;
}

/**
 * Prefisso relativo dalla pagina alla radice di `src/`, per gli import e i
 * `FileAttachment` dei blocchi di codice: `dir` è la cartella della pagina
 * rispetto a `src/` (`""` per `src/esplora.md`, `"en"` per `src/en/explore.md`).
 */
export function rootPrefix(dir = "") {
  const depth = String(dir).split("/").filter(Boolean).length;
  return depth ? "../".repeat(depth) : "./";
}

/** Come `rootPrefix`, ma vuoto alla radice: forma usata da `FileAttachment("data/…")`. */
export function filePrefix(dir = "") {
  const prefix = rootPrefix(dir);
  return prefix === "./" ? "" : prefix;
}

/**
 * Collegamento a una rotta nella lingua della pagina, dalla tabella delle rotte.
 * In italiano: solo `href` (HTML invariato). In inglese, finché la pagina di
 * destinazione non è tradotta, il link porta all'italiano con `hreflang="it"` e
 * il marcatore « · IT» (come nei lotti 1 e 2).
 */
export function routeLink(id, locale = "it", params = {}) {
  const target = localizedHref(id, locale, params);
  if (!target) throw new Error(`rotta sconosciuta: ${id}`);
  const fallback = normalizeLocale(locale) !== "it" && target.hreflang === "it";
  return {
    attrs: `href="${target.href}"${fallback ? ' hreflang="it"' : ""}`,
    marker: fallback ? `<span lang="${normalizeLocale(locale)}">${italianMarker(locale)}</span>` : "",
  };
}

/** Argomento `locale` per le funzioni `mount*`: assente in italiano (HTML invariato). */
export function mountLocale(locale = "it") {
  const lang = normalizeLocale(locale);
  return lang === "it" ? "" : `, locale: "${lang}"`;
}

/** Blocco di codice JavaScript di Framework (le righe restano come scritte). */
export function jsBlock(lines) {
  return ["```js", ...lines, "```"].join("\n");
}

/** Stampa il Markdown del page loader. */
export function emit(markdown) {
  process.stdout.write(markdown);
}
