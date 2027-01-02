/**
 * snapshot-site.mjs — il job sito consuma uno snapshot dati (U-02, R-01).
 *
 * Il sito non esegue loader: installa come file statici gli output di uno
 * snapshot prodotto dal job dati (`scripts/snapshot.py`). Observable Framework
 * serve un file statico al posto del loader omonimo (opzione S2, verificata
 * nello spike B0 su OF 1.13.4).
 *
 *   node scripts/snapshot-site.mjs install <dir> --sha <SHA> [--stale warn|error] [--max-age-hours 26] [--mtime <epoch>]
 *       verifica completezza, sha256 e dimensioni, poi copia:
 *       data/<n>.json → src/data/<n>.json · cards/cards.json → src/data/cards.json
 *       projects/projects.json → src/data/projects.json
 *       projects/pages/<slug>.md → src/progetti/<slug>.md
 *       La freschezza delle fonti nel job sito è un avviso (`--stale warn`,
 *       predefinito): lo snapshot è già stato validato dal job dati con
 *       `--stale error` (SNAPSHOTS.md §6.6).
 *       Date di modifica deterministiche (R-01, vedi `trackedTimes`): gli
 *       artefatti dello snapshot prendono il loro `produced_at`, i file
 *       versionati del repository l'ora del commit HEAD (`--mtime <epoch>`, in
 *       secondi, solo per un checkout senza `.git`).
 *   node scripts/snapshot-site.mjs stamp <dist>
 *       verifica che ogni `lastModified` scritto da Framework nell'output sia
 *       una data ammessa (`verifyLastModified`), poi scrive
 *       <dist>/_snapshot.json (quale snapshot è online, freschezza delle
 *       fonti, ultima esecuzione riuscita del job dati) e mette SHA e data
 *       della fonte in un <meta> di ogni pagina
 *   node scripts/snapshot-site.mjs check
 *       verifica fail-closed degli artefatti nel checkout: è il `prebuild` e il
 *       `predev` del build da snapshot (lotto C, al posto di ensure-cards ed
 *       ensure-projects, che eseguono Python se un artefatto manca)
 *
 * Nessun ripiego: qualunque discrepanza esce con codice 1.
 *
 * Tre date distinte, mai confuse (review di #328):
 *   - `generated_at`: quando il job dati ha pubblicato **questi dati** (cambia
 *     solo se cambia un file dello snapshot);
 *   - `inputs[].source_updated_at`: quando la fonte a monte è cambiata;
 *   - `last_run.at` (con `validation.validated_at`): ultima esecuzione
 *     **riuscita** del job dati, anche a dati invariati (freschezza operativa).
 * Tutte e tre stanno nell'indice dello snapshot: la freschezza si ricostruisce
 * dallo snapshot installato, qualunque workflow costruisca il sito.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync, existsSync, lstatSync, lutimesSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync,
  utimesSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { validateIndex } from "./index-schema.mjs";
import { headBounds } from "./inject-head.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SHA = /^[0-9a-f]{40}$/;
const SOURCE_PAGES = new Set(["index", "ecosistema"]);
const INSTALLED = ".snapshot/installed.json";
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
export const MAX_AGE_HOURS = 26;
/**
 * Solo metadati pubblici il cui stato «non disponibile» è già previsto dalle
 * pagine: se lo snapshot è precedente al loader, il sito si pubblica lo stesso
 * dichiarandolo, senza aspettare la prima run dati. Ogni altro file resta
 * obbligatorio; il job dati (`snapshot.py`) li pretende tutti, questo compreso.
 */
export const PLACEHOLDERS = {
  "data/osservatorio.json": {
    radar: { status: "unavailable" }, registry: { status: "unavailable" }, repositories: { status: "unavailable" }, sources: [],
  },
};
const placeholderText = (rel) => `${JSON.stringify(PLACEHOLDERS[rel])}\n`;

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

/**
 * Pagine progetto **generate** presenti nel checkout (`src/progetti/<slug>.md`),
 * con o senza installazione registrata: tutte tranne le pagine sorgente
 * (`index.md`, `ecosistema.md`, le sole versionate, come in `.gitignore`).
 */
export function generatedProjectPages(root = ROOT) {
  const dir = join(root, "src", "progetti");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name.slice(0, -".md".length))
    .filter((slug) => !SOURCE_PAGES.has(slug))
    .sort()
    .map((slug) => `src/progetti/${slug}.md`);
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
  let index;
  try {
    index = JSON.parse(readFileSync(indexPath, "utf-8"));
  } catch (error) {
    return [`index.json non valido: ${error.message}`];
  }
  // Schema canonico (copia versionata di lab-ops), prima di ogni mappa: tipi,
  // valori ammessi, proprietà non ammesse, percorsi duplicati.
  const schemaErrors = validateIndex(index);
  if (schemaErrors.length) return schemaErrors;
  if (index.schema_version !== 1) errors.push(`schema_version ${index.schema_version} non supportata`);
  if (index.validation?.status !== "passed") errors.push("lo snapshot non risulta validato dal job dati");
  if (!SHA.test(index.source_commit ?? "")) errors.push("provenienza: source_commit non valido");
  if (index.last_run !== undefined && !UTC.test(String(index.last_run?.at ?? ""))) errors.push("indice: last_run.at non valido");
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
  for (const rel of expected.keys()) if (!listed.has(rel) && !PLACEHOLDERS[rel]) errors.push(`completezza: manca ${rel}`);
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

/** Data ISO; senza fuso orario si legge come UTC (come `snapshot.py`). */
export function parseTime(value) {
  if (typeof value !== "string" || !value) return null;
  const text = /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`;
  const moment = Date.parse(text);
  return Number.isNaN(moment) ? null : moment;
}

/**
 * Fonti oltre la soglia (stessa regola di `snapshot.py validate`) e freschezza
 * operativa: l'ultima run riuscita del job dati registrata nell'indice.
 */
export function staleSources(index, { now = Date.now(), maxAgeHours = MAX_AGE_HOURS } = {}) {
  const messages = [];
  const lastRun = parseTime(index.last_run?.at);
  if (lastRun === null) {
    messages.push("freschezza operativa: ultima run del job dati non registrata nell'indice");
  } else if ((now - lastRun) / 36e5 > maxAgeHours) {
    messages.push(`freschezza operativa: ultima run riuscita del job dati ${((now - lastRun) / 36e5).toFixed(1)} h fa (soglia ${maxAgeHours} h)`);
  }
  for (const source of index.inputs ?? []) {
    const moment = parseTime(source.source_updated_at);
    if (moment === null) {
      messages.push(`freschezza: ${source.id ?? "?"} senza data dichiarata`);
      continue;
    }
    const age = (now - moment) / 36e5;
    if (age > maxAgeHours) {
      messages.push(`freschezza: ${source.id} aggiornata ${age.toFixed(1)} h fa (soglia ${maxAgeHours} h)`);
    }
  }
  return messages;
}

/** Installazione registrata (o null). */
function readInstalled(root) {
  const file = join(root, INSTALLED);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf-8"));
  } catch {
    return null;
  }
}

/** Cartelle mai toccate dal ripiego senza `.git` (non sono sorgenti del sito). */
const UNTRACKED_DIRS = new Set([".git", ".snapshot", "node_modules", "dist", ".observablehq"]);

/**
 * File versionati del sito e data di modifica deterministica (R-01).
 *
 * Observable Framework scrive nell'HTML il `lastModified` (mtime) di ogni
 * FileAttachment (OF 1.13.4, `dist/render.js`, `lastModified: info?.mtimeMs`).
 * Gli artefatti dello snapshot prendono `produced_at`; i file **versionati** nel
 * repository (es. `src/data/regioni.topojson`) avrebbero l'ora del checkout di
 * ciascun job, e due build dello stesso commit e dello stesso snapshot
 * darebbero HTML diversi (run 47564988785, 21 pagine; accordo in
 * platform-prototype#4).
 *
 * Regola: ogni file elencato da `git ls-files -z` su **tutto il repository**
 * (non solo `src/`: copre anche un FileAttachment fuori da `src/`) prende come
 * data di modifica l'ora del commit HEAD (`git show -s --format=%ct HEAD`). Non
 * dipende dalla storia, quindi funziona con un checkout shallow
 * (`fetch-depth: 1`); l'ora dell'ultima modifica del singolo file no
 * (`git log -1 -- <file>` su un clone shallow restituisce l'ora di HEAD).
 *
 * Effetto **intenzionale e accettato**: il `lastModified` dei file versionati
 * cambia a ogni commit del sito, ma è identico tra i job e i rilanci dello
 * stesso commit. Il deploy legacy (`deploy.yml`, `build:loaders`) non passa da
 * `install` e resta non deterministico fino al cutover: R-01 riguarda il
 * percorso da snapshot.
 *
 * Senza `.git` (tarball, uso locale) serve `mtime` esplicito (`--mtime
 * <epoch>`, secondi): allora si normalizzano tutti i file del checkout tranne
 * `UNTRACKED_DIRS`. Fail-closed: senza `.git` e senza `--mtime`, o se git non
 * risponde, l'installazione si ferma.
 */
export function trackedTimes(root, { mtime } = {}) {
  if (mtime !== undefined && !(Number.isInteger(mtime) && mtime > 0)) {
    return { errors: [`--mtime ${mtime} non valido: serve un epoch in secondi (intero positivo)`] };
  }
  if (!existsSync(join(root, ".git"))) {
    if (mtime === undefined) {
      return { errors: [`${root} non è un checkout git: indicare la data dei file versionati con --mtime <epoch> (R-01)`] };
    }
    const files = walkCheckout(root);
    return { errors: [], files, seconds: mtime, source: "--mtime" };
  }
  try {
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"] });
    const files = git("ls-files", "-z").split("\0").filter(Boolean);
    const seconds = mtime ?? Number(git("show", "-s", "--format=%ct", "HEAD").trim());
    if (!Number.isInteger(seconds) || seconds <= 0) throw new Error("ora del commit HEAD non leggibile");
    return { errors: [], files, seconds, source: mtime === undefined ? "git HEAD" : "--mtime" };
  } catch (error) {
    return { errors: [`file versionati non leggibili da git in ${root}: ${String(error.stderr || error.message).trim()}`] };
  }
}

function walkCheckout(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (UNTRACKED_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkCheckout(full, base, out);
    else out.push(relative(base, full).split(sep).join("/"));
  }
  return out;
}

/**
 * Imposta la data di modifica dei file versionati. Restano esclusi gli
 * artefatti dello snapshot (tengono `produced_at`) e i path assenti dal
 * checkout (cancellati, submodule). I link simbolici si datano senza seguirli.
 */
function stampTracked(root, files, seconds, skip) {
  let count = 0;
  for (const rel of files) {
    if (skip.has(rel)) continue;
    const full = join(root, rel);
    let info;
    try {
      info = lstatSync(full);
    } catch {
      continue;
    }
    if (info.isSymbolicLink()) lutimesSync(full, seconds, seconds);
    else if (info.isFile()) utimesSync(full, seconds, seconds);
    else continue;
    count += 1;
  }
  return count;
}

/**
 * Installa uno snapshot in modo atomico rispetto al checkout del sito.
 *
 * 1. verifica dell'indice e dei file (schema canonico, completezza, sha256);
 * 2. **staging**: copia di tutti i file in `.snapshot/staging-*` (stesso volume
 *    del checkout), nuova verifica dello sha256 delle copie, data di modifica =
 *    `produced_at`;
 * 3. gli artefatti attuali da sostituire o da togliere (file dello snapshot
 *    precedente non più previsti) vengono **spostati** in un backup, poi i file
 *    in staging vengono spostati al loro posto;
 * 4. solo alla fine si scrive `.snapshot/installed.json` (file temporaneo +
 *    rinomina), con lo sha256 di ogni artefatto installato.
 *
 * Qualunque errore nei passi 2–4 (es. EPERM su un file bloccato) annulla tutto:
 * i file nuovi già spostati vengono tolti, il backup torna al suo posto e
 * `installed.json` resta quello dello snapshot precedente. Nessun insieme misto.
 * `ops` permette ai test di simulare un errore di copia o di rinomina.
 *
 * Dopo la sostituzione i file versionati prendono l'ora del commit HEAD
 * (`trackedTimes`); `installed.json` registra le date ammesse, che `stamp`
 * confronta con i `lastModified` dell'output.
 */
export function install(dir, { root = ROOT, sha, stale = "warn", now = Date.now(), maxAgeHours = MAX_AGE_HOURS, mtime, ops = {} } = {}) {
  const copy = ops.copy ?? copyFileSync;
  const move = ops.rename ?? renameSync;
  if (!["warn", "error"].includes(stale)) return { errors: [`--stale ${stale} non ammesso (warn|error)`] };
  const errors = verifySnapshot(dir, { root, sha });
  if (errors.length) return { errors };
  const index = JSON.parse(readFileSync(join(dir, "index.json"), "utf-8"));
  const stalled = staleSources(index, { now, maxAgeHours });
  if (stale === "error" && stalled.length) return { errors: stalled };
  // Prima di toccare il checkout: senza date deterministiche niente install.
  const tracked = trackedTimes(root, { mtime });
  if (tracked.errors.length) return { errors: tracked.errors };

  const plan = index.files.map((entry) => ({ entry, rel: destination(entry.path) }));
  // Segnaposto dei soli file ammessi, se il sito ha il loader e lo snapshot no.
  const listed = new Set(index.files.map((entry) => entry.path));
  const absent = loaderNames(root).map((name) => `data/${name}.json`).filter((rel) => PLACEHOLDERS[rel] && !listed.has(rel));
  for (const rel of absent) {
    const text = placeholderText(rel);
    plan.push({
      placeholder: text,
      entry: { path: rel, sha256: createHash("sha256").update(text).digest("hex"), bytes: Buffer.byteLength(text), produced_at: index.generated_at },
      rel: destination(rel),
    });
  }
  const targets = new Set(plan.map(({ rel }) => rel));
  const previous = readInstalled(root);
  // Artefatti estranei allo snapshot: quelli dell'installazione precedente e
  // ogni pagina progetto generata presente nel checkout (anche dal percorso con
  // i loader, senza installed.json). Le pagine sorgente non sono mai toccate.
  const obsolete = [...new Set([
    ...(previous?.artifacts ?? []).map((a) => a.path),
    ...generatedProjectPages(root),
  ])].filter((rel) => !targets.has(rel) && isArtifactPath(rel)).sort();

  mkdirSync(join(root, ".snapshot"), { recursive: true });
  const work = mkdtempSync(join(root, ".snapshot", "staging-"));
  const staged = join(work, "new");
  const backup = join(work, "old");
  const placed = [];
  const saved = [];
  const produced = new Map();
  try {
    // 2. staging e verifica delle copie
    for (const { entry, rel, placeholder } of plan) {
      const tmp = join(staged, rel);
      mkdirSync(dirname(tmp), { recursive: true });
      if (placeholder === undefined) copy(join(dir, entry.path), tmp);
      else writeFileSync(tmp, placeholder, "utf-8");
      if (statSync(tmp).size !== entry.bytes || sha256(tmp) !== entry.sha256) throw new Error(`copia alterata di ${entry.path}`);
      // Data di modifica = quando il dato è stato calcolato (`produced_at`):
      // Framework la scrive nelle pagine (`lastModified`), quindi lo stesso
      // snapshot deve dare lo stesso sito in ogni job (R-01, R-11).
      const moment = parseTime(entry.produced_at ?? index.generated_at);
      if (moment === null) throw new Error(`${entry.path}: produced_at non leggibile, data di modifica non deterministica`);
      utimesSync(tmp, moment / 1000, moment / 1000);
      produced.set(rel, moment);
    }
    // 3. backup degli artefatti attuali, poi sostituzione
    for (const rel of [...targets, ...obsolete]) {
      const current = join(root, rel);
      if (!existsSync(current)) continue;
      const keep = join(backup, rel);
      mkdirSync(dirname(keep), { recursive: true });
      move(current, keep);
      saved.push(rel);
    }
    for (const { rel } of plan) {
      const target = join(root, rel);
      mkdirSync(dirname(target), { recursive: true });
      move(join(staged, rel), target);
      placed.push(rel);
    }
    // 3b. file versionati all'ora del commit HEAD (gli artefatti restano a
    // `produced_at`), poi le date ammesse lette dal disco: sono i valori che
    // Framework leggerà (`mtimeMs`).
    const trackedCount = stampTracked(root, tracked.files, tracked.seconds, targets);
    const mtimes = new Map();
    for (const { rel } of plan) {
      const value = statSync(join(root, rel)).mtimeMs;
      // Il filesystem conserva `produced_at` al millisecondo: altrimenti la data
      // ammessa non sarebbe quella dello snapshot.
      if (Math.abs(value - produced.get(rel)) >= 1) throw new Error(`${rel}: data di modifica ${value} diversa da produced_at ${produced.get(rel)}`);
      mtimes.set(rel, value);
    }
    // 4. registrazione, per ultima
    const installed = {
      sha,
      snapshot_id: index.snapshot_id,
      generated_at: index.generated_at,
      source_commit: index.source_commit,
      last_run: index.last_run ?? null,
      validated_at: index.validation?.validated_at ?? null,
      inputs: index.inputs.map(({ id, source_updated_at, freshness }) => ({ id, source_updated_at, freshness })),
      files: index.files.length,
      artifacts: plan.map(({ entry, rel }) => ({
        path: rel, sha256: entry.sha256,bytes: entry.bytes, produced_at: entry.produced_at ?? index.generated_at, mtime_ms: mtimes.get(rel),
      })),
      tracked: { mtime_ms: tracked.seconds * 1000, source: tracked.source, files: trackedCount },
    };
    const tmpInstalled = join(work, "installed.json");
    writeFileSync(tmpInstalled, `${JSON.stringify(installed, null, 1)}\n`, "utf-8");
    move(tmpInstalled, join(root, INSTALLED));
    rmSync(work, { recursive: true, force: true });
    const notes = absent.map((rel) => `${rel} assente dallo snapshot: pubblicato come «non disponibile» fino alla prossima run dati`);
    return { errors: [], warnings: [...stalled, ...notes], installed };
  } catch (error) {
    const problems = [];
    for (const rel of placed) {
      try {
        rmSync(join(root, rel), { force: true });
      } catch (undo) {
        problems.push(`${rel}: ${undo.message}`);
      }
    }
    for (const rel of saved) {
      try {
        renameSync(join(backup, rel), join(root, rel));
      } catch (undo) {
        problems.push(`${rel}: ${undo.message}`);
      }
    }
    if (!problems.length) rmSync(work, { recursive: true, force: true });
    const restored = problems.length
      ? `ripristino incompleto (${problems.join("; ")}); backup in ${work}`
      : previous ? `ripristinato lo snapshot precedente ${String(previous.sha).slice(0, 7)}` : "nessuno snapshot installato";
    return { errors: [`installazione annullata: ${error.code ?? ""} ${error.message}`.replace("  ", " "), restored] };
  }
}

/** Solo destinazioni di artefatti dello snapshot (mai sorgenti del sito). */
function isArtifactPath(rel) {
  if (/^src\/data\/[a-z0-9-]+\.json$/.test(rel)) return true;
  const page = /^src\/progetti\/([a-z0-9-]+)\.md$/.exec(rel);
  return Boolean(page) && !SOURCE_PAGES.has(page[1]);
}

/** Data della fonte più recente dello snapshot (per il <meta>). */
export function sourceUpdatedAt(installed) {
  const moments = (installed.inputs ?? [])
    .map((source) => [parseTime(source.source_updated_at), source.source_updated_at])
    .filter(([moment]) => moment !== null)
    .sort((a, b) => b[0] - a[0]);
  return moments.length ? new Date(moments[0][0]).toISOString().replace(/\.000Z$/, "Z") : null;
}

/** I <meta> che dichiarano lo snapshot nella pagina (SNAPSHOTS.md §6.5). */
export function snapshotMeta(installed) {
  const attr = (value) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const tags = [`<meta name="dcl:snapshot" content="${attr(installed.sha)}">`];
  const updated = sourceUpdatedAt(installed);
  if (updated) tags.push(`<meta name="dcl:data-updated" content="${attr(updated)}">`);
  return tags.join("");
}

/** Inserisce i <meta> nel head esplicito (fail-closed; idempotente). */
export function withSnapshotMeta(html, installed) {
  if (html.includes('<meta name="dcl:snapshot"')) return { html };
  const bounds = headBounds(html);
  if (bounds.errore) return { errore: bounds.errore };
  return { html: html.slice(0, bounds.fine) + snapshotMeta(installed) + html.slice(bounds.fine) };
}

function htmlPages(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "_npm" && entry.name !== "_file") htmlPages(full, out);
    } else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

const REGISTER_FILE = /registerFile\(("(?:[^"\\]|\\.)*"), (\{[^{}]*\})\)/g;

function outputModules(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "_npm") outputModules(full, out);
    } else if (entry.name.endsWith(".html") || entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

/**
 * R-01, regressione: ogni `lastModified` che Framework scrive nell'output
 * (`registerFile` nelle pagine e nei moduli `_import`) deve appartenere
 * all'**insieme ammesso esplicito** = `produced_at` degli artefatti dello
 * snapshot ∪ ora del commit HEAD dei file versionati, entrambi registrati da
 * `install`. Un valore fuori dall'insieme (es. l'ora di un checkout) o assente
 * è un errore: una pagina futura che registra un file nuovo non passa per caso.
 */
export function verifyLastModified(dist, installed) {
  const artifacts = installed?.artifacts;
  const trackedMs = installed?.tracked?.mtime_ms;
  if (!Array.isArray(artifacts) || artifacts.some((a) => !Number.isFinite(a.mtime_ms)) || !Number.isFinite(trackedMs)) {
    return [`${INSTALLED} senza le date ammesse (artifacts[].mtime_ms, tracked.mtime_ms): reinstallare lo snapshot`];
  }
  const allowed = new Set([...artifacts.map((a) => a.mtime_ms), trackedMs]);
  const errors = [];
  for (const file of outputModules(dist)) {
    const text = readFileSync(file, "utf-8");
    for (const match of text.matchAll(REGISTER_FILE)) {
      const name = JSON.parse(match[1]);
      let meta;
      try {
        meta = JSON.parse(match[2]);
      } catch {
        errors.push(`${relative(dist, file)}: registerFile(${name}) non leggibile`);
        continue;
      }
      if (!allowed.has(meta.lastModified)) {
        errors.push(`${relative(dist, file).split(sep).join("/")}: lastModified ${meta.lastModified} di ${name} fuori dall'insieme ammesso (produced_at dello snapshot ∪ commit HEAD)`);
      }
    }
  }
  return errors;
}

/** Scrive nell'output pubblicato quale snapshot è online, con i <meta> nelle pagine. */
export function stamp(dist, { root = ROOT } = {}) {
  const source = join(root, INSTALLED);
  if (!existsSync(source)) throw new Error(`${INSTALLED} assente: nessuno snapshot installato`);
  if (!existsSync(dist)) throw new Error(`${dist} assente: build mancante`);
  const installed = JSON.parse(readFileSync(source, "utf-8"));
  const dates = verifyLastModified(dist, installed);
  if (dates.length) throw new Error(`lastModified non deterministici (R-01): ${dates.slice(0, 5).join("; ")}${dates.length > 5 ? ` (+${dates.length - 5})` : ""}`);
  // Elenco degli artefatti e date ammesse restano nel checkout, non online.
  const published = { ...installed };
  delete published.artifacts;
  delete published.tracked;
  const stamped = { ...published, source_updated_at: sourceUpdatedAt(installed) };
  const errors = [];
  for (const file of htmlPages(dist)) {
    const result = withSnapshotMeta(readFileSync(file, "utf-8"), installed);
    if (result.errore) errors.push(`${relative(dist, file)}: ${result.errore}`);
    else writeFileSync(file, result.html, "utf-8");
  }
  if (errors.length) throw new Error(`<meta> dello snapshot non inseribile: ${errors.slice(0, 3).join("; ")}`);
  writeFileSync(join(dist, "_snapshot.json"), `${JSON.stringify(stamped, null, 1)}\n`, "utf-8");
  return stamped;
}

/**
 * Verifica fail-closed degli artefatti nel checkout (nessuna generazione, nessun
 * Python): l'output di ogni loader, le schede, i progetti e le pagine progetto
 * attese. Non legge l'impronta `projects.inputs.json` di ensure-projects, che
 * non fa parte dello snapshot.
 */
export function check({ root = ROOT } = {}) {
  const errors = [];
  const hint = "installare lo snapshot (node scripts/snapshot-site.mjs install <dir> --sha <SHA>) o usare npm run build:loaders";
  for (const name of loaderNames(root)) {
    if (!existsSync(join(root, `src/data/${name}.json`))) errors.push(`src/data/${name}.json assente (output del loader ${name}): ${hint}`);
  }
  for (const rel of ["src/data/cards.json", "src/data/projects.json"]) {
    if (!existsSync(join(root, rel))) errors.push(`${rel} assente: ${hint}`);
  }
  // Lo SHA dello snapshot entra nel footer e nei <meta>: senza installazione
  // registrata il sito non saprebbe dire quali dati pubblica.
  if (!existsSync(join(root, INSTALLED))) errors.push(`${INSTALLED} assente: ${hint}`);
  else {
    // Gli artefatti installati devono essere ancora quelli dello snapshot:
    // un file modificato dopo install ferma il build.
    const installed = readInstalled(root);
    if (!Array.isArray(installed?.artifacts)) errors.push(`${INSTALLED} senza l'elenco degli artefatti: reinstallare lo snapshot`);
    else {
      for (const { path: rel, sha256: digest, bytes } of installed.artifacts) {
        const file = join(root, rel);
        if (!existsSync(file)) errors.push(`checksum: ${rel} installato e poi rimosso`);
        else if (statSync(file).size !== bytes || sha256(file) !== digest) errors.push(`checksum: ${rel} modificato dopo l'installazione dello snapshot ${String(installed.sha).slice(0, 7)}`);
      }
    }
  }
  if (existsSync(join(root, "src/data/projects.json"))) {
    let projectsDoc;
    try {
      projectsDoc = JSON.parse(readFileSync(join(root, "src/data/projects.json"), "utf-8"));
      const slugs = projectSlugs(projectsDoc);
      for (const slug of slugs) {
        if (!existsSync(join(root, `src/progetti/${slug}.md`))) errors.push(`src/progetti/${slug}.md assente`);
      }
      // Una pagina generata che non è dello snapshot diventerebbe una pagina
      // del sito (es. lasciata dal percorso con i loader): il build si ferma.
      const expected = new Set(slugs.map((slug) => `src/progetti/${slug}.md`));
      for (const rel of generatedProjectPages(root)) {
        if (!expected.has(rel)) errors.push(`${rel}: pagina progetto generata estranea allo snapshot (reinstallare lo snapshot)`);
      }
    } catch (error) {
      errors.push(`src/data/projects.json non valido: ${error.message}`);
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
  const flag = (name) => {
    const at = process.argv.indexOf(name);
    return at > 0 ? process.argv[at + 1] : undefined;
  };
  const sha = flag("--sha");
  if (command === "install") {
    if (!target || sha === undefined) fail(["uso: install <dir> --sha <SHA> [--stale warn|error] [--max-age-hours 26] [--mtime <epoch>]"]);
    const maxAgeHours = flag("--max-age-hours") === undefined ? MAX_AGE_HOURS : Number(flag("--max-age-hours"));
    const rawMtime = flag("--mtime");
    const mtime = rawMtime === undefined ? undefined : /^\d+$/.test(rawMtime) ? Number(rawMtime) : rawMtime;
    const { errors, warnings = [], installed } = install(resolve(target), { sha, stale: flag("--stale") ?? "warn", maxAgeHours, mtime });
    if (errors.length) fail(errors);
    const inActions = process.env.GITHUB_ACTIONS === "true";
    for (const message of warnings) console.warn(inActions ? `::warning::${message}` : `! ${message}`);
    console.log(`✓ snapshot ${installed.snapshot_id} (${sha}) installato: ${installed.files} file`);
    console.log(`✓ ${installed.tracked.files} file versionati datati ${new Date(installed.tracked.mtime_ms).toISOString()} (${installed.tracked.source})`);
  } else if (command === "stamp") {
    if (!target) fail(["uso: stamp <dist>"]);
    try {
      const stamped = stamp(resolve(target));
      console.log(`✓ _snapshot.json e <meta> scritti (${stamped.sha})`);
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
