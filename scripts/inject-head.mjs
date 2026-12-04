#!/usr/bin/env node
/**
 * inject-head.mjs — compone l'`head` globale con quello delle singole pagine.
 *
 * Perché serve: Observable Framework **sostituisce** l'`head` del config quando
 * una pagina dichiara il proprio nel frontmatter (`getHtml` in
 * `framework/dist/markdown.js`: `if (data[key] !== void 0) return data[key]`).
 * Le pagine istituzionali usano `head` per `<meta name="description">` e
 * `noindex`: senza questo passo perdono i font e le favicon.
 *
 * Comportamento:
 *  - **incrementale**: inserisce solo le dichiarazioni che mancano, quindi una
 *    pagina con `head` parziale viene completata, non saltata;
 *  - **fail-closed**: una pagina senza `</head>` è un errore, non un salto
 *    silenzioso;
 *  - **portabile**: il controllo "sono il main?" usa `pathToFileURL`, non la
 *    concatenazione `file://` + path (che su Windows non combacia e faceva
 *    uscire lo script con 0 senza iniettare nulla).
 *
 * Uso: `node scripts/inject-head.mjs` (penultimo passo di `npm run build`).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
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

const ICONS = [
  ['<link rel="icon" href="/favicon.svg" type="image/svg+xml">', 'href="/favicon.svg"'],
  [
    '<link rel="icon" href="/favicon-dark.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)">',
    'href="/favicon-dark.svg"',
  ],
];

/** Regola `@font-face` per un peso. */
function face([family, weight, file]) {
  return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url("/fonts/${file}") format("woff2")}`;
}

/** Le cinque `@font-face`, come stringa unica. */
export function fontFaces() {
  return FONTS.map(face).join("");
}

/** Cosa manca in un `head`: `"fonts"`, `"favicon"`, `"favicon-dark"` o nessuna. */
export function missingParts(html) {
  const manca = [];
  // Tutte e cinque le dichiarazioni: un `head` con solo il 400 è incompleto.
  if (FONTS.some((f) => !html.includes(face(f)))) manca.push("fonts");
  for (const [tag, marcatore] of ICONS) {
    if (!html.includes(marcatore)) manca.push(tag.includes("dark") ? "favicon-dark" : "favicon");
  }
  return manca;
}

/**
 * Inserisce le dichiarazioni mancanti in una pagina.
 *
 * @returns {{html: string, aggiunte: string[], errore?: string}}
 */
export function inject(html) {
  const manca = missingParts(html);
  if (!manca.length) return { html, aggiunte: [] };
  const chiusura = html.lastIndexOf("</head>");
  if (chiusura === -1) {
    return { html, aggiunte: [], errore: "head non chiuso: manca </head>" };
  }
  let blocco = "";
  // Solo le facce mancanti: un head che ha già il 400 non deve riceverlo due volte.
  const facceMancanti = FONTS.filter((f) => !html.includes(face(f)));
  if (facceMancanti.length) blocco += `<style>${facceMancanti.map(face).join("")}</style>`;
  for (const [tag, marcatore] of ICONS) {
    if (!html.includes(marcatore)) blocco += tag;
  }
  return { html: html.slice(0, chiusura) + blocco + html.slice(chiusura), aggiunte: manca };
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

export function main() {
  if (!statSync(DIST, { throwIfNoEntry: false })) {
    console.error(`inject-head: ${DIST} assente, build mancante`);
    return 1;
  }
  const files = pagine(DIST);
  let toccati = 0;
  const errori = [];
  for (const file of files) {
    const esito = inject(readFileSync(file, "utf-8"));
    if (esito.errore) {
      errori.push(`${file.slice(DIST.length + 1)}: ${esito.errore}`);
      continue;
    }
    if (esito.aggiunte.length) {
      writeFileSync(file, esito.html, "utf-8");
      toccati += 1;
    }
  }
  if (errori.length) {
    for (const e of errori) console.error(`✗ ${e}`);
    console.error(`inject-head: ${errori.length} pagine non componibili`);
    return 1;
  }
  console.log(`inject-head: ${toccati}/${files.length} pagine completate (font + favicon)`);
  return 0;
}

// Confronto robusto fra URL (Windows inclusi): file:// + path non combacia.
const invocato = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (invocato && invocato === import.meta.url) {
  process.exit(main());
}
