#!/usr/bin/env node
/**
 * redirects.mjs — rimandi dalle rotte precedenti alla pagina unificata.
 *
 * Le pagine sono statiche: ogni rimando è un file HTML che risponde 200, con
 * canonical sulla destinazione e `noindex`, fuori dalla sitemap. Con JavaScript
 * query e ancora si conservano; senza, resta il refresh e il link. L'elenco viene
 * da `legacyRedirects()` (routes.js): vuoto finché nessuno slug è migrato.
 *
 * Eseguito da `npm run build:finish` dopo `inject-head.mjs` e prima di `seo.mjs`,
 * che verifica destinazioni e contenuto.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { legacyRedirects } from "../src/import/i18n/routes.js";
import { DEFAULT_SITE, siteOrigin } from "./seo.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MARK = "<!--dcl-rimando-->";

/** Documento del rimando. I percorsi vengono dalla tabella delle rotte: solo `[a-z0-9/-]`. */
export function redirectHtml({ from, to, lang }, site = DEFAULT_SITE) {
  for (const p of [from, to]) if (!/^\/[a-z0-9/-]+$/.test(p)) throw new Error(`rimando con percorso non valido: ${p}`);
  const url = `${siteOrigin(site)}${to}`;
  return [
    "<!DOCTYPE html>",
    `<html lang="${lang}">`,
    "<head>",
    `<meta charset="utf-8">${MARK}`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>DataCivicLab</title>",
    '<meta name="robots" content="noindex">',
    `<link rel="canonical" href="${url}">`,
    `<script>location.replace(${JSON.stringify(to)} + location.search + location.hash)</script>`,
    `<meta http-equiv="refresh" content="0; url=${to}">`,
    "</head>",
    `<body><p><a href="${to}">${url}</a></p></body>`,
    "</html>",
    "",
  ].join("\n");
}

/** Scrive i rimandi in `dist`; errore se al loro posto c'è già una pagina vera. */
export function writeRedirects({ dist = join(ROOT, "dist/observable"), site = process.env.DCL_SITE_URL || DEFAULT_SITE, redirects = legacyRedirects() } = {}) {
  for (const r of redirects) {
    const file = join(dist, `${r.from}.html`);
    if (existsSync(file) && !readFileSync(file, "utf-8").includes(MARK)) throw new Error(`${r.from}: esiste già una pagina, il rimando non la sostituisce`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, redirectHtml(r, site), "utf-8");
  }
  return redirects.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const n = writeRedirects();
    if (n) console.log(`✓ rimandi: ${n} pagine`);
  } catch (err) {
    console.error(`✗ rimandi: ${err.message}`);
    process.exit(1);
  }
}
