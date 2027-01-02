/**
 * geometrie-check.mjs — controllo CI: ogni geometria usata dal sito ha una voce
 * in `src/import/geometrie.js`. Gira nei test (`geometrie.test.mjs`).
 *
 * Copre tutti i sorgenti pubblicati: ogni file di confini letto con
 * `FileAttachment` e ogni chiamata a `renderBlock`/`renderBlocks` che passa
 * `geo`. I template di `src/import/pages/` si controllano sul Markdown che
 * generano, nelle due lingue. Un caso che il controllo non sa leggere è un
 * errore, non un via libera.
 */
import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

/** File di confini: per estensione o, se `.json`, per contenuto. */
export function fileGeografico(name, dataDir) {
  if (/\.(geojson|topojson)$/.test(name)) return true;
  if (!name.endsWith(".json")) return false;
  try {
    return /^\s*\{\s*"type"\s*:\s*"(FeatureCollection|Topology)"/.test(readFileSync(join(dataDir, name), "utf-8").slice(0, 200));
  } catch {
    return false; // artefatto dello snapshot, assente in un checkout pulito
  }
}

/** Errori di un sorgente. `registro`: GEOMETRIE. */
export function erroriGeometrie(where, source, registro, dataDir) {
  // Gli esempi nei commenti di documentazione non sono codice.
  const text = source.replace(/^\s*\/\*\*[\s\S]*?\*\//gm, "");
  const errors = [];
  const files = new Set(Object.entries(registro).map(([id, g]) => g.file ?? `${id}.json`));
  for (const [, path] of text.matchAll(/FileAttachment\(\s*["'`]([^"'`]+)["'`]\s*\)/g)) {
    const name = basename(path);
    if (name.includes("${")) errors.push(`${where}: nome di file non leggibile dal controllo: ${path}`);
    if (fileGeografico(name, dataDir) && !files.has(name)) errors.push(`${where}: file di confini senza voce: ${name}`);
  }
  if (!/\b(?:renderBlocks?|mountDatasetDetail)\(/.test(text)) return errors;
  // Id dichiarati per livello: `geometrie.<livello> = "<id>"`.
  const dichiarati = [...text.matchAll(/\bgeometrie(?:\.\w+|\[[^\]]+\])\s*=\s*([^;\n]+)/g)].map((m) => m[1].trim());
  for (const value of dichiarati) {
    const id = value.match(/^["']([^"']+)["']$/)?.[1];
    if (!id || !Object.hasOwn(registro, id)) errors.push(`${where}: geometria senza voce: ${value}`);
  }
  if (/\bgeo\b/.test(text) && !dichiarati.length) errors.push(`${where}: passa geo ai blocchi senza dichiarare la geometria`);
  return errors;
}

/** Sorgenti pubblicati: `[percorso, testo]`, con i template già generati. */
export async function sorgenti(root) {
  const src = join(root, "src");
  const out = [];
  for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(md|js)$/.test(entry.name)) continue;
    const path = join(entry.parentPath ?? entry.path, entry.name);
    const rel = path.slice(src.length + 1).replace(/\\/g, "/");
    if (rel.startsWith(".observablehq/")) continue;
    // Definiscono e montano i blocchi: la geometria la sceglie la pagina che li chiama.
    if (rel === "import/blocks.js" || rel === "import/dataset-detail.js") continue;
    const text = readFileSync(path, "utf-8");
    if (!rel.startsWith("import/pages/") || !/\b(?:renderBlocks?|mountDatasetDetail)\(|FileAttachment\(/.test(text)) {
      out.push([rel, text]);
      continue;
    }
    const mod = await import(pathToFileURL(path).href);
    const pages = Object.entries(mod).filter(([name, fn]) => /^render\w+Page$/.test(name) && fn.length === 0);
    if (!pages.length) {
      // Modulo di supporto, o template che richiede dati (scheda progetto): si
      // legge com'è, ma non può disegnare blocchi.
      if (/\brenderBlocks?\(/.test(text)) throw new Error(`${rel}: disegna blocchi senza una funzione render…Page, controllo non applicabile`);
      out.push([rel, text]);
    }
    for (const [name, render] of pages) for (const locale of ["it", "en"]) out.push([`${rel} ${name}("${locale}")`, render(locale)]);
  }
  return out;
}

export async function controllaSito(root, registro) {
  return (await sorgenti(root)).flatMap(([where, text]) => erroriGeometrie(where, text, registro, join(root, "src/data")));
}
