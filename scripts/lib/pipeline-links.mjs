/**
 * pipeline-links.mjs — collegamenti alle pipeline dei dataset, da fonte unica.
 *
 * Le pagine Markdown non scrivono l'indirizzo della cartella: scrivono
 * `[Pipeline](pipeline:<slug del dataset>)`. L'indirizzo esce da
 * `catalog/pipelines.json` (slug → repository e cartella del `dataset.yml`),
 * sostituito durante il rendering: l'HTML pubblicato contiene un link normale,
 * che funziona anche senza JavaScript. Quando una pipeline cambia repository si
 * corregge una riga del file, non le pagine.
 *
 * Uno slug senza destinazione è un errore del build, mai un link indovinato.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const PIPELINES_FILE = "catalog/pipelines.json";
export const ORG_URL = "https://github.com/dataciviclab";
export const SCHEME = "pipeline:";

const SLUG = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
const REPO = /^[a-z0-9][a-z0-9.-]*$/;
const PATH = /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/;

/** Problemi di forma della mappa; vuoto se è valida. */
export function mapErrors(map) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return [`${PIPELINES_FILE}: deve essere un oggetto`];
  const errors = [];
  for (const [slug, entry] of Object.entries(map)) {
    if (!SLUG.test(slug)) errors.push(`${PIPELINES_FILE}: slug non valido «${slug}»`);
    if (!REPO.test(entry?.repo ?? "")) errors.push(`${PIPELINES_FILE}: ${slug}: «repo» assente o non valido`);
    if (!PATH.test(entry?.path ?? "")) errors.push(`${PIPELINES_FILE}: ${slug}: «path» assente o non valido`);
  }
  return errors;
}

export function loadPipelines(root = ROOT) {
  const map = JSON.parse(readFileSync(resolve(root, PIPELINES_FILE), "utf-8"));
  const errors = mapErrors(map);
  if (errors.length) throw new Error(errors.join("\n"));
  return map;
}

/** Indirizzo pubblico della cartella della pipeline. */
export function pipelineUrl(slug, map) {
  if (!Object.hasOwn(map, slug)) throw new Error(`pipeline:${slug}: dataset assente in ${PIPELINES_FILE}`);
  const { repo, path } = map[slug];
  return `${ORG_URL}/${repo}/tree/main/${path}`;
}

/** Opzione `markdownIt` di Observable Framework: risolve i link `pipeline:`. */
export function pipelineLinks(map = loadPipelines()) {
  return (md) => {
    md.core.ruler.push("pipeline_links", (state) => {
      for (const token of state.tokens) {
        for (const child of token.children ?? []) {
          const href = child.type === "link_open" ? child.attrGet("href") : null;
          if (href?.startsWith(SCHEME)) child.attrSet("href", pipelineUrl(href.slice(SCHEME.length), map));
        }
      }
    });
    return md;
  };
}
