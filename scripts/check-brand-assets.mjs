#!/usr/bin/env node
/**
 * check-brand-assets.mjs — le copie degli asset di marca coincidono con il manifest.
 *
 * Gli asset canonici vivono in lab-ops (`standards/assets/logo/`, repository
 * privato). Questo repo ne tiene copie byte per byte, elencate con sha256 e
 * provenienza in `catalog/brand/MANIFEST.json` (pattern di lab-connectors#105).
 * Il controllo è **offline**: confronta i byte del checkout con gli hash del
 * manifest, senza leggere lab-ops e senza credenziali. Il confronto del
 * manifest con il canonico resta fuori da qui (decisione D-E, U-01).
 *
 * Fine riga: `.gitattributes` impone LF su questi file, così l'hash è lo stesso
 * su ogni piattaforma; un checkout con CRLF è una divergenza reale.
 *
 * Uso: `node scripts/check-brand-assets.mjs --check` (invocato da `npm run lint`).
 * `--check` è l'unico modo e va passato in modo esplicito: senza argomenti, con
 * argomenti sconosciuti o ripetuti lo script non controlla nulla ed esce con 2.
 * Exit 0 se tutte le copie coincidono, 1 se divergono, 2 se l'invocazione è errata.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const MANIFEST = join("catalog", "brand", "MANIFEST.json");

/** sha256 esadecimale dei byte di un file. */
export function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/**
 * Confronta le copie elencate nel manifest con i loro hash.
 * Restituisce l'elenco delle divergenze (vuoto se tutto coincide).
 */
export function verifica(root = ROOT) {
  const percorso = join(root, MANIFEST);
  if (!existsSync(percorso)) return [`manifest mancante: ${MANIFEST}`];
  const manifest = JSON.parse(readFileSync(percorso, "utf-8"));
  const voci = Object.entries(manifest.file ?? {});
  if (!voci.length) return [`manifest senza file: ${MANIFEST}`];
  const errori = [];
  for (const [file, { sha256: atteso }] of voci) {
    const copia = join(root, file);
    if (!existsSync(copia)) {
      errori.push(`${file}: mancante`);
      continue;
    }
    const reale = sha256(copia);
    if (reale !== atteso) errori.push(`${file}: sha256 ${reale} ≠ manifest ${atteso}`);
  }
  return errori;
}

export const USO = "uso: node scripts/check-brand-assets.mjs --check";

/**
 * Valida gli argomenti della CLI. L'unica invocazione ammessa è `--check`:
 * restituisce `null` se va bene, altrimenti il messaggio d'errore.
 */
export function erroreArgomenti(argv) {
  if (argv.length === 1 && argv[0] === "--check") return null;
  if (!argv.length) return "manca --check";
  const altri = argv.filter((a) => a !== "--check");
  if (altri.length) return `argomenti non riconosciuti: ${altri.join(" ")}`;
  return "--check ripetuto";
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errArg = erroreArgomenti(process.argv.slice(2));
  if (errArg) {
    console.error(`✗ ${errArg}\n${USO}`);
    process.exit(2);
  }
  const errori = verifica();
  if (errori.length) {
    console.error(`✗ asset di marca non allineati al manifest:\n  ${errori.join("\n  ")}`);
    process.exit(1);
  }
  const n = Object.keys(JSON.parse(readFileSync(join(ROOT, MANIFEST), "utf-8")).file).length;
  console.log(`✓ asset di marca: ${n} copie allineate al manifest`);
}
