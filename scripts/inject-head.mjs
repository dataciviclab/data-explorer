#!/usr/bin/env node
/**
 * inject-head.mjs — compone l'`head` globale con quello delle singole pagine.
 *
 * Perché serve: Observable Framework **sostituisce** l'`head` del config quando
 * una pagina dichiara il proprio nel frontmatter (`getHtml` in
 * `framework/dist/markdown.js`: `if (data[key] !== void 0) return data[key]`).
 * Le pagine istituzionali usano `head` per `<meta name="description">` e
 * `noindex`: senza questo passo perdono i font e le favicon (misurato: 59 HTML
 * su 124).
 *
 * Il passo è idempotente: inserisce le dichiarazioni solo se mancano, quindi gira
 * su ogni build senza duplicare nulla, e un test verifica che ogni HTML le abbia.
 *
 * Uso: `node scripts/inject-head.mjs` (penultimo passo di `npm run build`).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist", "observable");

const FONTS = [
  ["IBM Plex Sans", 400, "ibm-plex-sans-latin-400-normal.woff2"],
  ["IBM Plex Sans", 500, "ibm-plex-sans-latin-500-normal.woff2"],
  ["IBM Plex Sans", 600, "ibm-plex-sans-latin-600-normal.woff2"],
  ["IBM Plex Mono", 400, "ibm-plex-mono-latin-400-normal.woff2"],
  ["IBM Plex Mono", 500, "ibm-plex-mono-latin-500-normal.woff2"],
];

/**
 * Blocco `<style>` + `<link>` da inserire. Le URL sono assolute sulla radice:
 * il sito è servito da `/`, e i file li copia `scripts/copy-fonts.mjs`.
 */
export function headBlock() {
  const faces = FONTS.map(
    ([family, weight, file]) =>
      `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url("/fonts/${file}") format("woff2")}`
  ).join("");
  const icons =
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">' +
    '<link rel="icon" href="/favicon-dark.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)">';
  return `<style>${faces}</style>${icons}`;
}

/** True se la pagina ha già le dichiarazioni (idempotenza). */
export function hasDeclarations(html) {
  return html.includes('href="/favicon.svg"') && html.includes('font-family:"IBM Plex Sans"');
}

function pagine(dir, out = []) {
  for (const voce of readdirSync(dir, { withFileTypes: true })) {
    const pieno = join(dir, voce.name);
    if (voce.isDirectory()) {
      if (voce.name === "_npm" || voce.name === "_file" || voce.name.startsWith(".")) continue;
      pagine(pieno, out);
    } else if (voce.name.endsWith(".html")) {
      out.push(pieno);
    }
  }
  return out;
}

function main() {
  if (!statSync(DIST, { throwIfNoEntry: false })) {
    console.error(`inject-head: ${DIST} assente, build mancante`);
    return 1;
  }
  const files = pagine(DIST);
  let toccati = 0;
  for (const file of files) {
    const html = readFileSync(file, "utf-8");
    if (hasDeclarations(html)) continue;
    const chiusura = html.lastIndexOf("</head>");
    if (chiusura === -1) continue;
    writeFileSync(file, html.slice(0, chiusura) + headBlock() + html.slice(chiusura), "utf-8");
    toccati += 1;
  }
  console.log(`inject-head: ${toccati}/${files.length} pagine completate (font + favicon)`);
  return 0;
}

if (Boolean(process.argv[1]) && import.meta.url === `file://${resolve(process.argv[1])}`) {
  process.exit(main());
}
