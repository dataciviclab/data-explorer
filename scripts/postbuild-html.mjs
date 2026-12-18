/**
 * postbuild-html.mjs — corregge in dist/observable due attributi del documento che
 * Observable Framework 1.13.4 scrive in modo fisso e che la configurazione non espone
 * (`src/render.ts`):
 *
 * - `<html>` senza `lang`: le tecnologie assistive non sanno in che lingua leggere
 *   (axe `html-has-lang`, R-06). La lingua viene dal percorso (U-05, D-G): `en/…`
 *   in inglese, il resto in italiano; una pagina che dichiara già una lingua resta
 *   com'è.
 * - `<meta name="viewport" ... maximum-scale=1>`: impedisce lo zoom su mobile
 *   (axe `meta-viewport`, R-06: «zoom non bloccato»).
 *
 * Eseguito da `seo.mjs` (U-06), ultimo passo di `npm run build:finish`, prima
 * dell'inventario SEO. Vale per il build, non per `observable preview`.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { localeFromPath } from "../src/import/i18n/locale.js";

export const DEFAULT_LANG = "it";

/** `<html>` con `lang`; una lingua già dichiarata non viene toccata. */
export function withLang(html, lang = DEFAULT_LANG) {
  return html.replace(/<html(\s[^>]*)?>/i, (tag, attrs = "") =>
    /\slang\s*=/i.test(attrs) ? tag : `<html lang="${lang}"${attrs}>`,
  );
}

/** Viewport senza `maximum-scale` né `user-scalable=no`. */
export function zoomableViewport(html) {
  return html.replace(/<meta\s+name=["']viewport["']\s+content=["']([^"']*)["']\s*\/?>/gi, (tag, content) => {
    const kept = content
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part && !/^maximum-scale\s*=/i.test(part) && !/^user-scalable\s*=\s*(no|0)$/i.test(part));
    return `<meta name="viewport" content="${kept.join(", ")}">`;
  });
}

export function fixDocument(html, lang = DEFAULT_LANG) {
  return zoomableViewport(withLang(html, lang));
}

/** Lingua di un HTML del build dal suo percorso relativo (`en/index.html` → en). */
export function langForFile(relPath) {
  return localeFromPath(`/${String(relPath).split(sep).join("/")}`);
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = join(dir, e.name);
    if (e.isDirectory()) return e.name.startsWith("_") ? [] : htmlFiles(full);
    return e.name.endsWith(".html") ? [full] : [];
  });
}

/** Applica le correzioni a tutti gli HTML del build; ritorna quanti file sono cambiati. */
export function fixDist(dist) {
  let changed = 0;
  const files = htmlFiles(dist);
  for (const file of files) {
    const before = readFileSync(file, "utf-8");
    const after = fixDocument(before, langForFile(relative(dist, file)));
    if (after !== before) {
      writeFileSync(file, after, "utf-8");
      changed += 1;
    }
  }
  return { files: files.length, changed };
}
