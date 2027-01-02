/**
 * check-url-map.mjs — verifica la mappa degli URL (R-02) contro le pagine della piattaforma.
 *
 *   node scripts/check-url-map.mjs --map <URL_MAP.json>
 *   URL_MAP=<file> node scripts/check-url-map.mjs
 *
 * La mappa vive in lab-ops (proposals/platform-redesign/docs/URL_MAP.json). Qui si controlla che:
 *   1. ogni URL abbia una destinazione oppure una decisione dichiarata (`decision-needed`);
 *   2. non ci siano URL di origine duplicati;
 *   3. due origini diverse non puntino alla stessa destinazione, salvo `merged`;
 *   4. ogni destinazione esista tra le pagine di src/ (statiche o generate);
 *   5. il numero di URL coincida con la baseline dichiarata.
 *
 * Non fa richieste di rete e non attiva alcun redirect: il crawl su sito costruito è di U-08/CI.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { isMigrated, resolveRoute } from "../src/import/i18n/routes.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STATUSES = new Set(["unchanged", "migrated", "merged", "decision-needed"]);

/**
 * Una destinazione esiste se c'è src/<path>.md oppure src/<path>/index.md, o il
 * page loader corrispondente (`.md.js`, template condivisi IT/EN di U-05). La
 * pagina unificata di un dataset ha un loader solo, `[slug].md.js`: esiste per
 * gli slug di `MIGRATED`, non per gli altri.
 */
export function pageExistsIn(root) {
  return (to) => {
    let rel = to.replace(/^\//, "") || "index";
    const found = resolveRoute(to);
    if (found?.route.id === "catalog-detail" && isMigrated(found.params.slug)) rel = found.route[found.locale].slice(1).replace(":slug", "[slug]");
    if (found?.route.id === "source-detail") rel = found.route[found.locale].slice(1).replace(":slug", "[slug]");
    return [`src/${rel}.md`, `src/${rel}.md.js`, `src/${rel}/index.md`, `src/${rel}/index.md.js`]
      .some((file) => existsSync(resolve(root, file)));
  };
}

export function validateMap(map, { destExists }) {
  const errors = [];
  const warnings = [];
  const entries = map.entries || [];
  const counts = {};

  const seenFrom = new Map();
  const byTarget = new Map();
  for (const e of entries) {
    counts[e.status] = (counts[e.status] || 0) + 1;
    if (!STATUSES.has(e.status)) errors.push(`${e.from}: stato non valido (${e.status})`);
    if (seenFrom.has(e.from)) errors.push(`${e.from}: origine duplicata`);
    seenFrom.set(e.from, true);
    if (!e.to) {
      errors.push(`${e.from}: destinazione mancante`);
      continue;
    }
    if (e.status === "decision-needed") {
      warnings.push(`${e.from}: decisione aperta (proposta: ${e.to})`);
      continue;
    }
    if (!byTarget.has(e.to)) byTarget.set(e.to, []);
    byTarget.get(e.to).push(e);
    if (!destExists(e.to)) errors.push(`${e.from} → ${e.to}: la destinazione non esiste in src/`);
  }
  for (const [to, list] of byTarget) {
    const nonMerged = list.filter((e) => e.status !== "merged");
    if (list.length > 1 && nonMerged.length > 1) {
      errors.push(`collisione su ${to}: ${list.map((e) => e.from).join(", ")}`);
    }
  }
  const baseline = map._meta?.baseline;
  if (baseline && baseline.measured !== entries.length) {
    errors.push(`URL in mappa (${entries.length}) diversi da quelli misurati (${baseline.measured})`);
  }
  return { errors, warnings, counts, total: entries.length };
}

function isMain() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMain()) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--map");
  const file = i >= 0 ? args[i + 1] : process.env.URL_MAP;
  if (!file) {
    console.error("Indica la mappa: --map <URL_MAP.json> oppure URL_MAP=<file>");
    process.exit(2);
  }
  const map = JSON.parse(readFileSync(resolve(file), "utf-8"));
  const { errors, warnings, counts, total } = validateMap(map, { destExists: pageExistsIn(ROOT) });
  console.log(`URL in mappa: ${total}`, JSON.stringify(counts));
  for (const w of warnings) console.warn(`  ⚠ ${w}`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  console.log(errors.length ? `✗ ${errors.length} errori` : "✓ mappa coerente con le pagine di src/");
  process.exit(errors.length ? 1 : 0);
}
