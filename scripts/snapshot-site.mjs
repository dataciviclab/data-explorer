/**
 * snapshot-site.mjs — il job sito consuma uno snapshot dati (U-02, R-01).
 *
 * Il sito non esegue loader: installa come file statici gli output di uno
 * snapshot prodotto dal job dati (`scripts/snapshot.py`). Observable Framework
 * serve un file statico al posto del loader omonimo (opzione S2, verificata
 * nello spike B0 su OF 1.13.4).
 *
 *   node scripts/snapshot-site.mjs install <dir> --sha <SHA>
 *       verifica completezza, sha256 e dimensioni, poi copia:
 *       data/<n>.json → src/data/<n>.json · cards/cards.json → src/data/cards.json
 *       projects/projects.json → src/data/projects.json
 *       projects/pages/<slug>.md → src/progetti/<slug>.md
 *   node scripts/snapshot-site.mjs stamp <dist>
 *       scrive <dist>/_snapshot.json: quale snapshot è online, con la freschezza
 *   node scripts/snapshot-site.mjs check
 *       verifica fail-closed degli artefatti nel checkout (lotto C: sostituisce
 *       ensure-cards/ensure-projects, che oggi eseguono Python se mancano)
 *
 * Nessun ripiego: qualunque discrepanza esce con codice 1.
 */

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SHA = /^[0-9a-f]{40}$/;
const SOURCE_PAGES = new Set(["index", "ecosistema"]);
const INSTALLED = ".snapshot/installed.json";

/** `src/data/<nome>.json.py` → `<nome>` (stessa regola di scripts/snapshot.py). */
export function loaderNames(root = ROOT) {
  return readdirSync(join(root, "src/data"))
    .filter((name) => name.endsWith(".json.py"))
    .map((name) => name.slice(0, -".json.py".length))
    .sort();
}

export function projectSlugs(projectsDoc) {
  if (!Array.isArray(projectsDoc?.projects)) throw new Error("projects.json: manca l'elenco 'projects'");
  const slugs = projectsDoc.projects.map((p) => p.slug ?? "");
  const bad = slugs.filter((s) => !/^[a-z0-9-]+$/.test(s));
  if (bad.length) throw new Error(`projects.json: slug non validi ${bad.slice(0, 3).join(", ")}`);
  return [...new Set(slugs)].filter((s) => !SOURCE_PAGES.has(s)).sort();
}

/** Elenco atteso derivato: path nello snapshot → kind. */
export function expectedFiles(loaders, projectsDoc) {
  const expected = new Map();
  for (const name of loaders) expected.set(`data/${name}.json`, "loader");
  expected.set("cards/cards.json", "cards");
  expected.set("projects/projects.json", "projects");
  for (const slug of projectSlugs(projectsDoc)) expected.set(`projects/pages/${slug}.md`, "project_page");
  return expected;
}

/** Destinazione nel checkout del sito. */
export function destination(rel) {
  if (rel.startsWith("data/")) return `src/data/${rel.slice("data/".length)}`;
  if (rel === "cards/cards.json") return "src/data/cards.json";
  if (rel === "projects/projects.json") return "src/data/projects.json";
  if (rel.startsWith("projects/pages/")) return `src/progetti/${rel.slice("projects/pages/".length)}`;
  throw new Error(`path non installabile: ${rel}`);
}

const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

function walk(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === ".git") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else out.push(relative(base, full).split(sep).join("/"));
  }
  return out;
}

/** Errori di uno snapshot rispetto al checkout del sito (vuoto = installabile). */
export function verifySnapshot(dir, { root = ROOT, sha } = {}) {
  const errors = [];
  const indexPath = join(dir, "index.json");
  if (!existsSync(indexPath)) return [`index.json assente in ${dir}`];
  const index = JSON.parse(readFileSync(indexPath, "utf-8"));
  if (index.schema_version !== 1) errors.push(`schema_version ${index.schema_version} non supportata`);
  if (index.validation?.status !== "passed") errors.push("lo snapshot non risulta validato dal job dati");
  if (!SHA.test(index.source_commit ?? "")) errors.push("provenienza: source_commit non valido");
  if (sha !== undefined && !SHA.test(sha ?? "")) errors.push(`SHA dello snapshot non valido: ${sha}`);
  if (!Array.isArray(index.files)) return [...errors, "index.files assente"];

  const listed = new Map(index.files.map((f) => [f.path, f]));
  let expected;
  try {
    const projectsDoc = JSON.parse(readFileSync(join(dir, "projects/projects.json"), "utf-8"));
    expected = expectedFiles(loaderNames(root), projectsDoc);
  } catch (error) {
    return [...errors, `completezza: ${error.message}`];
  }
  for (const rel of expected.keys()) if (!listed.has(rel)) errors.push(`completezza: manca ${rel}`);
  for (const rel of listed.keys()) if (!expected.has(rel)) errors.push(`completezza: file non atteso ${rel}`);
  for (const rel of walk(dir)) {
    if (rel !== "index.json" && !listed.has(rel)) errors.push(`completezza: file non indicizzato ${rel}`);
  }
  for (const [rel, entry] of listed) {
    const file = join(dir, rel);
    if (!existsSync(file)) {
      errors.push(`checksum: ${rel} assente`);
      continue;
    }
    if (statSync(file).size !== entry.bytes) errors.push(`checksum: dimensione diversa per ${rel}`);
    if (sha256(file) !== entry.sha256) errors.push(`checksum: sha256 diverso per ${rel}`);
  }
  return errors;
}

export function install(dir, { root = ROOT, sha } = {}) {
  const errors = verifySnapshot(dir, { root, sha });
  if (errors.length) return { errors };
  const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf-8"));
  for (const entry of index.files) {
    const target = join(root, destination(entry.path));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(dir, entry.path), target);
  }
  const installed = {
    sha,
    snapshot_id: index.snapshot_id,
    generated_at: index.generated_at,
    source_commit: index.source_commit,
    inputs: index.inputs.map(({ id, source_updated_at, freshness }) => ({ id, source_updated_at, freshness })),
    files: index.files.length,
  };
  mkdirSync(join(root, ".snapshot"), { recursive: true });
  writeFileSync(join(root, INSTALLED), `${JSON.stringify(installed, null, 1)}\n`, "utf-8");
  return { errors: [], installed };
}

/** Scrive nell'output pubblicato quale snapshot è online. */
export function stamp(dist, { root = ROOT } = {}) {
  const source = join(root, INSTALLED);
  if (!existsSync(source)) throw new Error(`${INSTALLED} assente: nessuno snapshot installato`);
  if (!existsSync(dist)) throw new Error(`${dist} assente: build mancante`);
  const installed = JSON.parse(readFileSync(source, "utf-8"));
  writeFileSync(join(dist, "_snapshot.json"), `${JSON.stringify(installed, null, 1)}\n`, "utf-8");
  return installed;
}

/** Verifica fail-closed degli artefatti nel checkout (nessuna generazione). */
export function check({ root = ROOT } = {}) {
  const errors = [];
  for (const rel of ["src/data/cards.json", "src/data/projects.json"]) {
    if (!existsSync(join(root, rel))) errors.push(`${rel} assente: installare lo snapshot (o npm run cards/projects in locale)`);
  }
  if (!errors.length) {
    const projectsDoc = JSON.parse(readFileSync(join(root, "src/data/projects.json"), "utf-8"));
    for (const slug of projectSlugs(projectsDoc)) {
      if (!existsSync(join(root, `src/progetti/${slug}.md`))) errors.push(`src/progetti/${slug}.md assente`);
    }
  }
  return errors;
}

function fail(errors) {
  const inActions = process.env.GITHUB_ACTIONS === "true";
  for (const message of errors) console.error(inActions ? `::error::${message}` : `✗ ${message}`);
  process.exit(1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, target] = process.argv.slice(2);
  const shaFlag = process.argv.indexOf("--sha");
  const sha = shaFlag > 0 ? process.argv[shaFlag + 1] : undefined;
  if (command === "install") {
    if (!target || sha === undefined) fail(["uso: install <dir> --sha <SHA>"]);
    const { errors, installed } = install(resolve(target), { sha });
    if (errors.length) fail(errors);
    console.log(`✓ snapshot ${installed.snapshot_id} (${sha}) installato: ${installed.files} file`);
  } else if (command === "stamp") {
    if (!target) fail(["uso: stamp <dist>"]);
    try {
      const installed = stamp(resolve(target));
      console.log(`✓ _snapshot.json scritto (${installed.sha})`);
    } catch (error) {
      fail([error.message]);
    }
  } else if (command === "check") {
    const errors = check();
    if (errors.length) fail(errors);
    console.log("✓ artefatti presenti");
  } else {
    fail(["comandi: install <dir> --sha <SHA> · stamp <dist> · check"]);
  }
}
