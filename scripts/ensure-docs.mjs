/**
 * ensure-docs.mjs — genera le pagine di documentazione se assenti.
 *
 * Come ensure-projects.mjs: `src/metodo/documentazione/<slug>.md` e
 * `src/data/content-manifest.json` sono artefatti (gitignored). Questo hook rende
 * ermetici build/dev/preview da un clone pulito senza rigenerare se esistono già.
 * Per forzare l'aggiornamento: `npm run docs`.
 */
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDocs } from "./build_docs.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PAGES = resolve(ROOT, "src/metodo/documentazione");
const MANIFEST = resolve(ROOT, "src/data/content-manifest.json");

const hasPages =
  existsSync(PAGES) && readdirSync(PAGES).some((n) => n.endsWith(".md") && n !== "index.md");

if (!existsSync(MANIFEST) || !hasPages) {
  console.log("documentazione assente: la genero dai repository autorizzati…");
  const { manifest, failed } = await buildDocs();
  for (const w of manifest.warnings) console.warn(`  ⚠ ${w}`);
  if (failed) process.exit(1);
}
