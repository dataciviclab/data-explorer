/**
 * check-loader-years.mjs — un loader non deve scrivere una finestra di anni.
 *
 * Gli anni vengono dal registry (`dataset_years`/`available_years`): una
 * `range(YYYY, YYYY)` o una lista `years=[YYYY]` invecchia da sola. Sono
 * ammessi solo i perimetri editoriali scalari (`ANNO_MIN = 2015`,
 * `since=2015`), che restano un override dichiarato.
 *
 * Uso: node scripts/check-loader-years.mjs
 * Integrato in: npm run lint
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = resolve(ROOT, "src/data");

/** Loader di sistema, non di pagina. */
const NOT_PAGE_LOADERS = new Set(["catalog", "themes", "cards"]);

const PATTERNS = [
  { re: /\brange\(\s*20\d{2}\s*,/g, msg: "range(YYYY, YYYY)" },
  { re: /\byears\s*=\s*\[\s*20\d{2}\b/g, msg: "years=[YYYY...]" },
  { re: /\b[A-Z_]*YEARS\s*=\s*\[\s*20\d{2}\b/g, msg: "YEARS=[YYYY...]" },
  { re: /\byear\s*=\s*20\d{2}\b/g, msg: "year = YYYY" },
  { re: /_parquet_refs\([^)]*\[\s*20\d{2}\b/g, msg: "_parquet_refs(..., [YYYY])" },
  { re: /EXTRACT\(YEAR[^)]*\)\s*>=\s*20\d{2}\b/gi, msg: "EXTRACT(YEAR ...) >= YYYY" },
  { re: /\bANNI\s*=\s*\[\s*20\d{2}\b/g, msg: "ANNI=[YYYY...]" },
  { re: /\bBETWEEN\s+20\d{2}\s+AND\s+20\d{2}\b/gi, msg: "BETWEEN YYYY AND YYYY" },
];

/** Occorrenze di una finestra di anni scritta a mano nel sorgente. */
export function yearWindowFindings(text) {
  return PATTERNS.flatMap(({ re, msg }) =>
    [...text.matchAll(re)].map((match) => `${msg} → "${match[0].trim()}"`),
  );
}

/** Nomi dei loader con almeno una finestra di anni scritta a mano. */
export function hardcodedYearWindows(sources) {
  return Object.entries(sources)
    .filter(([, text]) => yearWindowFindings(text).length > 0)
    .map(([name]) => name)
    .sort();
}

function main() {
  const sources = {};
  for (const name of readdirSync(DATA)) {
    if (!name.endsWith(".json.py")) continue;
    const loader = name.slice(0, -".json.py".length);
    if (NOT_PAGE_LOADERS.has(loader)) continue;
    sources[loader] = readFileSync(resolve(DATA, name), "utf-8");
  }

  const bad = hardcodedYearWindows(sources);
  if (bad.length === 0) {
    console.log(`✅ Anni loader: ${Object.keys(sources).length} loader, 0 finestre hardcoded`);
    return;
  }

  console.log(`\n❌ ${bad.length} loader con una finestra di anni hardcoded:`);
  for (const name of bad) {
    for (const finding of yearWindowFindings(sources[name])) {
      console.log(`  • ${name}: ${finding}`);
    }
  }
  console.log("\nUsa dataset_years(slug, since=..., until=...) o available_years(slug).");
  process.exit(1);
}

const invokedDirectly =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
