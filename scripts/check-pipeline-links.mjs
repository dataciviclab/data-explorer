#!/usr/bin/env node
/**
 * check-pipeline-links.mjs — i link alle pipeline portano dove dicono.
 *
 *   node scripts/check-pipeline-links.mjs
 *     senza rete, in `npm run lint`: le pagine usano solo `pipeline:<slug>`,
 *     ogni slug ha una destinazione in `catalog/pipelines.json`, ogni pagina
 *     dataset collega la propria pipeline, nessuna voce è inutilizzata.
 *
 *   node scripts/check-pipeline-links.mjs --remote [--catalog <catalog.json>] [--update]
 *     con rete, mai nei check delle PR: legge da raw.githubusercontent.com il
 *     `dataset.yml` di ogni destinazione e verifica che dichiari quello slug.
 *     Con `--catalog` confronta anche il repository con `registry_source`, così
 *     una pipeline spostata si nota anche se la vecchia cartella esiste ancora.
 *     Con `--update` corregge la mappa, solo con destinazioni verificate.
 *
 * Codici di uscita: 0 nessun problema; 1 link da correggere; 2 controllo non
 * completato (rete, file assenti). Link rotti (404, 410) e indisponibilità
 * temporanee (timeout, DNS, 429, 5xx) sono riportati separatamente.
 */
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { PIPELINES_FILE, loadPipelines, mapErrors } from "./lib/pipeline-links.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE_DIRS = ["src/dataset", "src/cross-views"];
const RAW = "https://raw.githubusercontent.com/dataciviclab";
/** Cartelle in cui i repository del Lab tengono i `dataset.yml`. */
const FOLDERS = ["datasets", "candidates", "support_datasets"];

const HANDWRITTEN = /https?:\/\/github\.com\/dataciviclab\/[\w.-]+\/tree\/[^\s)"'<>]*/g;
const REFERENCE = /\]\(pipeline:([^\s)]*)\)/g;

// ── Senza rete ──────────────────────────────────────────────────────────────

/** Problemi tra pagine (`{ percorso: testo }`) e mappa. */
export function findProblems(pages, map) {
  const problems = mapErrors(map);
  const used = new Set();
  for (const [file, text] of Object.entries(pages)) {
    for (const [url] of text.matchAll(HANDWRITTEN)) {
      problems.push(`${file}: indirizzo scritto a mano (${url}): usare pipeline:<slug>`);
    }
    const slugs = [...text.matchAll(REFERENCE)].map((m) => m[1]);
    for (const slug of slugs) {
      used.add(slug);
      if (!Object.hasOwn(map, slug)) problems.push(`${file}: pipeline:${slug} assente in ${PIPELINES_FILE}`);
    }
    if (file.startsWith("src/dataset/")) {
      const own = text.match(/^dataset_slug:\s*["']?([\w-]+)/m)?.[1];
      if (!own) problems.push(`${file}: dataset_slug assente nel frontmatter`);
      else if (!slugs.includes(own)) problems.push(`${file}: manca il link pipeline:${own}`);
    }
  }
  for (const slug of Object.keys(map)) {
    if (!used.has(slug)) problems.push(`${PIPELINES_FILE}: ${slug} non è usato da nessuna pagina`);
  }
  return problems;
}

export function readPages(root = ROOT) {
  const pages = {};
  for (const dir of PAGE_DIRS) {
    for (const name of readdirSync(join(root, dir)).filter((f) => f.endsWith(".md")).sort()) {
      pages[`${dir}/${name}`] = readFileSync(join(root, dir, name), "utf-8");
    }
  }
  return pages;
}

// ── Con rete ────────────────────────────────────────────────────────────────

/** `dataset.name` di un `dataset.yml`, o null. */
export function datasetName(yml) {
  const block = yml.match(/^dataset:[^\n]*\n((?:[ \t]+[^\n]*(?:\n|$)|[ \t]*(?:#[^\n]*)?\n)*)/m)?.[1] ?? "";
  return block.match(/^[ \t]+name:\s*["']?([\w-]+)/m)?.[1] ?? null;
}

/**
 * Testo del file; null solo se GitHub risponde che non esiste (404, 410).
 * Ogni altro esito (timeout, DNS, 429, 403 per limiti, 5xx) è un'indisponibilità:
 * un nuovo tentativo, poi errore.
 */
export async function fetchText(url, { get = fetch, wait = 2_000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await get(url, { signal: AbortSignal.timeout(10_000) });
      if (response.status === 404 || response.status === 410) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.text();
    } catch (error) {
      if (attempt === 2) throw new Error(error.cause?.code ?? error.message, { cause: error });
      await new Promise((done) => { setTimeout(done, wait); });
    }
  }
}

/**
 * Esito di una voce. `source` = `registry_source` del catalogo.
 *   - `ok`: la cartella dichiara quello slug, nel repository del catalogo;
 *   - `broken`: il `dataset.yml` collegato non esiste più (404, 410);
 *   - `outdated`: esiste, ma dichiara un altro dataset o il repository è cambiato;
 *   - `unverified`: GitHub non raggiungibile, il link non è giudicato.
 * `found` = nuova destinazione, solo se verificata. Se la rete cade durante la
 * ricerca della nuova cartella, il giudizio sul link attuale resta.
 */
export async function checkEntry(slug, entry, source, read = fetchText) {
  const load = (repo, path) => read(`${RAW}/${repo}/main/${path}/dataset.yml`);
  const declares = (text) => text !== null && datasetName(text) === slug;
  const repo = source || entry.repo;
  let status;
  try {
    const current = await load(entry.repo, entry.path);
    if (declares(current) && repo === entry.repo) return { status: "ok" };
    status = current === null ? "broken" : "outdated";
  } catch (error) {
    return { status: "unverified", error: error.message };
  }
  const names = [...new Set([basename(entry.path), slug.replaceAll("_", "-")])];
  try {
    for (const path of FOLDERS.flatMap((folder) => names.map((name) => `${folder}/${name}`))) {
      if (declares(await load(repo, path))) return { status, found: { repo, path } };
    }
    return { status, repo };
  } catch (error) {
    return { status, repo, error: error.message };
  }
}

const GROUPS = {
  broken: "Link rotti (cartella inesistente)",
  outdated: "Link da aggiornare (la cartella esiste, la pipeline è altrove)",
  unverified: "Non verificati (GitHub non raggiungibile: non sono link rotti)",
};

/** Riga leggibile per una voce non `ok`. */
function describe(slug, entry, { status, found, repo, error }) {
  const now = `${slug}: ${entry.repo}/${entry.path}`;
  if (status === "unverified") return `${now} (${error})`;
  if (found) return `${now} → ${found.repo}/${found.path}`;
  return `${now}, ${error ? `ricerca in ${repo} interrotta (${error})` : `nuova cartella non trovata in ${repo}: da indicare a mano`}`;
}

/** Righe del riepilogo, un gruppo per esito: rotti e non verificati mai insieme. */
export function report(map, results) {
  const count = (status) => Object.values(results).filter((r) => r.status === status).length;
  const groups = Object.entries(GROUPS).map(([status, title]) => ({
    status,
    title,
    lines: Object.entries(results).filter(([, r]) => r.status === status).map(([slug, r]) => describe(slug, map[slug], r)),
  })).filter((g) => g.lines.length);
  return { groups, total: `${count("ok")} verificati, ${count("broken")} rotti, ${count("outdated")} da aggiornare, ${count("unverified")} non verificati` };
}

async function remote(map, { catalog, update }) {
  const sources = new Map();
  if (catalog) {
    for (const d of JSON.parse(readFileSync(catalog, "utf-8")).datasets) sources.set(d.slug, d.registry_source);
  }
  const results = {};
  const queue = Object.entries(map);
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      results[item[0]] = await checkEntry(item[0], item[1], sources.get(item[0]));
    }
  }));
  const ordered = Object.fromEntries(Object.keys(map).map((slug) => [slug, results[slug]]));
  const { groups, total } = report(map, ordered);
  // GitHub mostra poche annotazioni per passo: una per gruppo, il dettaglio nel riepilogo.
  for (const g of groups) {
    if (process.env.GITHUB_ACTIONS) console.log(`::${g.status === "unverified" ? "notice" : "warning"}::${g.title}: ${g.lines.length}`);
    console.log([g.title, ...g.lines.map((line) => `  • ${line}`)].join("\n"));
  }
  const missing = catalog ? Object.keys(map).filter((slug) => !sources.has(slug)) : [];
  if (missing.length) console.log(`Assenti nel catalogo, repository non confrontato: ${missing.join(", ")}`);
  console.log(`Pipeline: ${total}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const body = groups.map((g) => `**${g.title}**\n\n${g.lines.map((line) => `- ${line}`).join("\n")}\n`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Link alle pipeline\n\n${total}\n\n${body.join("\n")}\n`, "utf-8");
  }
  const fixed = Object.entries(ordered).filter(([, r]) => r.found);
  if (update && fixed.length) {
    const next = { ...map, ...Object.fromEntries(fixed.map(([slug, r]) => [slug, r.found])) };
    writeFileSync(resolve(ROOT, PIPELINES_FILE), `${JSON.stringify(next, null, 2)}\n`, "utf-8");
    console.log(`${PIPELINES_FILE}: ${fixed.length} voci aggiornate`);
  }
  const left = Object.values(ordered).filter((r) => r.status === "broken" || r.status === "outdated").length - (update ? fixed.length : 0);
  if (left) return 1;
  return Object.values(ordered).some((r) => r.status === "unverified") ? 2 : 0;
}

// ── Entry point ─────────────────────────────────────────────────────────────

async function main(argv) {
  const value = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  if (argv.includes("--remote")) {
    const catalog = value("--catalog");
    if (argv.includes("--catalog") && !(catalog && existsSync(catalog))) throw new Error(`catalogo assente: ${catalog}`);
    return remote(loadPipelines(), { catalog, update: argv.includes("--update") });
  }
  const pages = readPages();
  const map = JSON.parse(readFileSync(resolve(ROOT, PIPELINES_FILE), "utf-8"));
  const problems = findProblems(pages, map);
  if (problems.length) {
    console.log(`\n❌ Link alle pipeline: ${problems.length} problemi`);
    for (const p of problems) console.log(`  • ${p}`);
    return 1;
  }
  console.log(`✅ Link alle pipeline: ${Object.keys(pages).length} pagine, ${Object.keys(map).length} destinazioni`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(
    (code) => { process.exitCode = code; },
    (error) => { console.error(`Controllo non completato: ${error.message}`); process.exitCode = 2; },
  );
}
