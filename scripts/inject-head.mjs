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
 * Il documento si legge con **parse5** (`sourceCodeLocationInfo`), non con
 * ricerca testuale: un `</head>` dentro un commento, un `<head>` implicito o una
 * dichiarazione commentata non devono ingannare il controllo. Con un parser si
 * ragiona sui **nodi effettivi** e sugli **offset sorgente**, e l'iniezione non
 * riscrive il documento.
 *
 * Comportamento:
 *  - **incrementale**: inserisce solo le dichiarazioni mancanti nel head attivo;
 *  - **fail-closed**: senza `<head>` o senza `</head>` esplicito esce con errore;
 *  - **verificato**: dopo l'iniezione il documento viene riletto e le
 *    dichiarazioni attive devono risultare complete, altrimenti errore.
 *
 * Uso: `node scripts/inject-head.mjs` (penultimo passo di `npm run build`).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse } from "parse5";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist", "observable");

/** Pesi caricati: gli stessi del prototipo. Il CSS non deve chiederne altri. */
export const FONTS = [
  ["IBM Plex Sans", 400, "ibm-plex-sans-latin-400-normal.woff2"],
  ["IBM Plex Sans", 500, "ibm-plex-sans-latin-500-normal.woff2"],
  ["IBM Plex Sans", 600, "ibm-plex-sans-latin-600-normal.woff2"],
  ["IBM Plex Sans", 700, "ibm-plex-sans-latin-700-normal.woff2"],
  ["IBM Plex Mono", 400, "ibm-plex-mono-latin-400-normal.woff2"],
  ["IBM Plex Mono", 500, "ibm-plex-mono-latin-500-normal.woff2"],
  ["IBM Plex Mono", 600, "ibm-plex-mono-latin-600-normal.woff2"],
];

const ICONS = [
  ['<link rel="icon" href="/favicon.svg" type="image/svg+xml">', "/favicon.svg"],
  [
    '<link rel="icon" href="/favicon-dark.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)">',
    "/favicon-dark.svg",
  ],
];

/** Regola `@font-face` per un peso. */
function face([family, weight, file]) {
  return `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url("/fonts/${file}") format("woff2")}`;
}

/** Tutte le `@font-face`, come stringa unica. */
export function fontFaces() {
  return FONTS.map(face).join("");
}

/** Primo discendente con un certo `tagName`. */
function discendente(nodo, tagName) {
  for (const figlio of nodo.childNodes || []) {
    if (figlio.tagName === tagName) return figlio;
    const trovato = discendente(figlio, tagName);
    if (trovato) return trovato;
  }
  return null;
}

/** Tutti i discendenti con un certo `tagName`. */
function discendenti(nodo, tagName, out = []) {
  for (const figlio of nodo.childNodes || []) {
    if (figlio.tagName === tagName) out.push(figlio);
    discendenti(figlio, tagName, out);
  }
  return out;
}

/** Testo di un nodo (solo nodi di testo effettivi: niente commenti). */
function testoDi(nodo) {
  let out = "";
  for (const figlio of nodo.childNodes || []) {
    if (figlio.nodeName === "#text") out += figlio.value;
    else if (figlio.tagName) out += testoDi(figlio);
  }
  return out;
}

/**
 * Limiti del `head` **espliciti**, letti dal parser.
 *
 * `fine` è l'offset di `</head>`: senza un end tag esplicito il documento non è
 * componibile in modo affidabile, quindi è un errore — non si indovina dove
 * inserire.
 *
 * @returns {{inizio: number, fine: number, nodo?: object, errore?: string}}
 */
export function headBounds(html) {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const head = discendente(doc, "head");
  if (!head) return { inizio: -1, fine: -1, errore: "manca <head>" };
  const posizione = head.sourceCodeLocation;
  if (!posizione?.startTag || !posizione?.endTag) {
    return { inizio: -1, fine: -1, errore: "head non chiuso: manca </head>" };
  }
  return {
    inizio: posizione.startTag.endOffset,
    fine: posizione.endTag.startOffset,
    nodo: head,
  };
}

/**
 * Cosa manca **nel head attivo**: `"fonts"`, `"favicon"`, `"favicon-dark"`.
 * Si guardano solo i nodi effettivi: `style` per i font, `link[rel=icon]` per le
 * favicon. Commenti e `script` non contano.
 */
export function missingParts(html) {
  const limiti = headBounds(html);
  if (limiti.errore) return ["head"];

  const stili = discendenti(limiti.nodo, "style").map(testoDi).join("");
  const icone = new Set(
    discendenti(limiti.nodo, "link")
      .filter((link) => {
        const attr = Object.fromEntries((link.attrs || []).map((a) => [a.name, a.value]));
        return (attr.rel || "").split(/\s+/).includes("icon");
      })
      .map((link) => Object.fromEntries((link.attrs || []).map((a) => [a.name, a.value])).href)
  );

  const manca = [];
  if (FONTS.some((f) => !stili.includes(face(f)))) manca.push("fonts");
  for (const [, href] of ICONS) {
    if (!icone.has(href)) manca.push(href.includes("dark") ? "favicon-dark" : "favicon");
  }
  return manca;
}

/**
 * Inserisce le dichiarazioni mancanti nel head attivo.
 *
 * @returns {{html: string, aggiunte: string[], errore?: string}}
 */
export function inject(html) {
  const limiti = headBounds(html);
  if (limiti.errore) return { html, aggiunte: [], errore: limiti.errore };

  const manca = missingParts(html);
  if (!manca.length) return { html, aggiunte: [] };

  const stili = discendenti(limiti.nodo, "style").map(testoDi).join("");
  const facceMancanti = FONTS.filter((f) => !stili.includes(face(f)));
  const iconePresenti = new Set(
    discendenti(limiti.nodo, "link")
      .filter((link) => {
        const attr = Object.fromEntries((link.attrs || []).map((a) => [a.name, a.value]));
        return (attr.rel || "").split(/\s+/).includes("icon");
      })
      .map((link) => Object.fromEntries((link.attrs || []).map((a) => [a.name, a.value])).href)
  );

  let blocco = "";
  if (facceMancanti.length) blocco += `<style>${facceMancanti.map(face).join("")}</style>`;
  for (const [tag, href] of ICONS) {
    if (!iconePresenti.has(href)) blocco += tag;
  }

  const risultato = html.slice(0, limiti.fine) + blocco + html.slice(limiti.fine);

  // Verifica sul risultato, non sull'intenzione: se le dichiarazioni attive
  // restano incomplete, il passo fallisce invece di pubblicare un head mutilo.
  const residuo = missingParts(risultato);
  if (residuo.length) {
    return { html, aggiunte: [], errore: `iniezione incompleta: resta ${residuo.join(", ")}` };
  }
  return { html: risultato, aggiunte: manca };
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
