#!/usr/bin/env node
/**
 * check-tokens.mjs — verifica che i token usati dalla shell siano definiti.
 *
 * `src/shell.css` riferisce i token `--dcl-*` con un fallback sulle variabili
 * `--theme-*` di Framework. Se un token non è definito in `src/tokens.css`, il
 * fallback si applica: per alcuni (la fascia «Indicatori») il fallback è
 * invertente per costruzione, e il difetto si vede solo in un tema.
 *
 * Questo controllo confronta l'insieme dei token usati in `src/**\/*.css` con
 * quelli definiti in `tokens.css`, per entrambi i temi. Un token usato e non
 * definito è un errore: meglio rosso nel lint che un colore sbagliato in una
 * pagina.
 *
 * Uso: `node scripts/check-tokens.mjs` (invocato da `npm run lint`).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TOKENS = join(ROOT, "src", "tokens.css");

function cssFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name.startsWith("_") ? [] : cssFiles(full);
    return name.endsWith(".css") ? [full] : [];
  });
}

/** Token `--dcl-*` riferiti in un file (`var(--dcl-x…)`). */
function usati(testo) {
  return new Set([...testo.matchAll(/var\((--dcl-[a-z0-9-]+)/g)].map((m) => m[1]));
}

// Un checkout Windows porta CRLF: senza normalizzare, il selettore con
// newline non combacia e il lint fallisce con token integri.
const tokens = readFileSync(TOKENS, "utf-8").replace(/\r\n/g, "\n");

/** Token definiti dentro un blocco che inizia con `selettore`. */
function definitiIn(selettore) {
  const i = tokens.indexOf(selettore);
  if (i === -1) return new Set();
  const fine = tokens.indexOf("\n}", i);
  const corpo = tokens.slice(i, fine === -1 ? undefined : fine);
  return new Set([...corpo.matchAll(/^\s*(--dcl-[a-z0-9-]+)\s*:/gm)].map((m) => m[1]));
}

// Un token usato deve esistere in ENTRAMBI i temi: se manca in uno solo, quel
// tema torna al fallback — e il difetto si vede solo in una metà delle pagine.
const temi = {
  chiaro: definitiIn(':root,\n[data-theme="light"] {'),
  scuro: definitiIn('[data-theme="dark"] {'),
};

let errori = 0;
for (const file of cssFiles(join(ROOT, "src"))) {
  if (file === TOKENS) continue;
  const usatiQui = usati(readFileSync(file, "utf-8"));
  for (const [tema, definiti] of Object.entries(temi)) {
    const mancanti = [...usatiQui].filter((t) => !definiti.has(t));
    if (mancanti.length) {
      console.error(
        `✗ ${file.slice(ROOT.length + 1)} (tema ${tema}): non definiti → ${mancanti.join(", ")}`
      );
      errori += 1;
    }
  }
}

if (errori) {
  console.error(`\n${errori} casi: token usati e non definiti in src/tokens.css`);
  process.exit(1);
}
console.log(
  `✓ token: ${temi.chiaro.size} chiari, ${temi.scuro.size} scuri — ogni token usato esiste in entrambi`
);
