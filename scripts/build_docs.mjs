/**
 * build_docs.mjs — genera le pagine di documentazione da Markdown di repository autorizzati.
 *
 * Fonte di verità: i file nel repository di origine (catalog/content-sources.json).
 * Qui non si copia nulla a mano: le pagine in src/metodo/documentazione/ sono artefatti
 * (versionate): il build NON usa la rete. Si aggiornano con `npm run docs`.
 *
 *   node scripts/build_docs.mjs                  # recupera da GitHub (repo pubblici)
 *   node scripts/build_docs.mjs --source <dir>   # checkout locale del repo di origine
 *   DCL_SITE_SOURCE=<dir>                        # equivalente a --source
 *   node scripts/build_docs.mjs --dry-run        # non scrive file
 *
 * Esce con codice 1 se una pagina non si può generare e non esiste una copia precedente.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { renderPage } from "./lib/content.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src/metodo/documentazione");
// Fuori da src/: il manifest serve al build (sidebar), non va pubblicato.
const MANIFEST = join(ROOT, "catalog/content-manifest.json");
const INDEX = join(OUT_DIR, "index.md");
const FETCH_TIMEOUT_MS = 15000;
const GROUPS = ["Iniziare", "Approfondire", "Reference"];
const SAFE_PATH = /^docs\/[a-z0-9][a-z0-9-]*\.md$/;
const SAFE_REPO = /^dataciviclab\/[A-Za-z0-9._-]+$/;

export function loadSources(file = join(ROOT, "catalog/content-sources.json")) {
  const cfg = JSON.parse(readFileSync(file, "utf-8"));
  for (const src of cfg.sources) {
    if (!SAFE_REPO.test(src.repo)) throw new Error(`repository non autorizzato: ${src.repo}`);
    for (const p of src.pages) {
      if (!SAFE_PATH.test(p.path)) throw new Error(`percorso non autorizzato: ${p.path}`);
    }
  }
  return cfg;
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": "dcl-build-docs" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

/** Elenco dei file del repo (per i link/immagini relativi). null se non disponibile. */
async function remoteTree(repo, ref) {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`, {
      headers: { "User-Agent": "dcl-build-docs", Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return new Set((json.tree || []).map((e) => e.path));
  } catch {
    return null;
  }
}

/** Indice statico della documentazione: niente file dati pubblicati. */
export function renderIndex(pages) {
  const esc = (s) => String(s).replace(/[\[\]<>]/g, "");
  const sections = GROUPS.map((g) => {
    const items = pages.filter((p) => p.group === g);
    if (!items.length) return "";
    const lines = items.map((p) => `- [${esc(p.title)}](${p.path})${p.description ? ` - ${esc(p.description)}` : ""}`);
    return `## ${g}\n\n${lines.join("\n")}\n`;
  }).filter(Boolean);
  return [`---`,`title: Documentazione`,`head: '<meta name="description" content="Guide tecniche e di processo di DataCivicLab, mostrate dai repository di origine.">'`,`toc: false`,`---`,``,`# Documentazione`,``,`Guide per partecipare e lavorare con il Lab. Le pagine sono sincronizzate dai file Markdown dei repository di origine con \`npm run docs\`: ogni pagina riporta in coda la fonte e la licenza.`,``,sections.join("\n")].join("\n");
}

const MAX_SOURCE_CHARS = 300_000;
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** Commit di origine su cui lavora la sincronizzazione (SHA a 40 caratteri). */
async function resolveCommit(repo, ref, sourceDir) {
  if (sourceDir) {
    return execFileSync("git", ["-C", sourceDir, "rev-parse", "HEAD"], { encoding: "utf-8" }).trim();
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(ref)}`, {
    headers: { "User-Agent": "dcl-build-docs", Accept: "application/vnd.github.sha" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`commit di ${repo}@${ref}: HTTP ${res.status}`);
  return (await res.text()).trim();
}

/** Contenuto grezzo non valido -> errore (la sincronizzazione si ferma senza scrivere). */
export function validateRaw(raw, label) {
  if (typeof raw !== "string" || !raw.trim()) throw new Error(`${label}: contenuto vuoto`);
  if (raw.length > MAX_SOURCE_CHARS) throw new Error(`${label}: contenuto troppo grande (${raw.length})`);
  if (raw.includes("\u0000")) throw new Error(`${label}: contenuto binario`);
  if (/^<!doctype html|^<html/i.test(raw.trimStart())) throw new Error(`${label}: HTML al posto di Markdown`);
}

/**
 * Sincronizza le guide dai repository di origine. Esplicita (`npm run docs`), mai
 * invocata dal build. Tutto o niente: se una pagina fallisce non si scrive nulla e
 * l'ultima versione valida resta com'e'. Il manifest registra la provenienza:
 * repository, percorso, commit di origine, SHA-256 del sorgente e della pagina, licenza.
 */
export async function buildDocs({ sourceDir = process.env.DCL_SITE_SOURCE, dryRun = false, log = console.log } = {}) {
  const cfg = loadSources();
  const manifest = { version: 2, pages: [], warnings: [] };
  const outputs = [];
  let failed = 0;

  for (const src of cfg.sources) {
    let commit;
    try {
      commit = await resolveCommit(src.repo, src.ref, sourceDir);
      if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error(`commit non valido: ${commit}`);
    } catch (err) {
      failed += src.pages.length;
      log(`✗ ${src.repo}: ${err.message}`);
      continue;
    }
    const tree = sourceDir ? null : await remoteTree(src.repo, commit);
    const hasFile = sourceDir
      ? (p) => existsSync(join(sourceDir, p))
      : (p) => (tree ? tree.has(p) : true);
    if (!sourceDir && !tree) manifest.warnings.push(`${src.repo}: elenco file non disponibile, link relativi non verificati`);

    const pageByPath = Object.fromEntries(
      src.pages.map((p) => [p.path, `/metodo/documentazione/${p.slug}`])
    );

    for (const page of src.pages) {
      try {
        // Il contenuto e' preso dal commit risolto, non dal ref mobile: sorgente coerente.
        const raw = sourceDir
          ? readFileSync(join(sourceDir, page.path), "utf-8")
          : await fetchText(`https://raw.githubusercontent.com/${src.repo}/${commit}/${page.path}`);
        validateRaw(raw, page.slug);
        const out = renderPage({
          raw,
          source: { ...page, repo: src.repo, ref: src.ref },
          linkMap: cfg.linkMap,
          pageByPath,
          hasFile,
          license: src.license,
        });
        if (!out.title || !out.page.trim()) throw new Error(`${page.slug}: pagina generata vuota o senza titolo`);
        if (/<script\b|<iframe\b|<svg\b/i.test(out.page)) throw new Error(`${page.slug}: HTML attivo nella pagina generata`);
        outputs.push({ target: join(OUT_DIR, `${page.slug}.md`), text: out.page });
        manifest.pages.push({
          slug: page.slug,
          title: out.title,
          description: out.description,
          group: page.group,
          path: `/metodo/documentazione/${page.slug}`,
          source: {
            repo: src.repo,
            ref: src.ref,
            path: page.path,
            commit,
            sha256: sha256(raw),
            license: src.license,
          },
          page_sha256: sha256(out.page),
        });
        for (const w of out.warnings) manifest.warnings.push(`${page.slug}: ${w}`);
        log(`✓ ${page.slug}`);
      } catch (err) {
        failed += 1;
        log(`✗ ${page.slug}: ${err.message}`);
      }
    }
  }

  if (!dryRun && !failed) {
    mkdirSync(OUT_DIR, { recursive: true });
    mkdirSync(dirname(MANIFEST), { recursive: true });
    outputs.push({ target: MANIFEST, text: `${JSON.stringify(manifest, null, 2)}\n` });
    outputs.push({ target: INDEX, text: renderIndex(manifest.pages) });
    // Scrittura atomica per file: temporaneo + rename. Nessuna scrittura se qualcosa e' fallito.
    for (const o of outputs) {
      const tmp = `${o.target}.tmp`;
      writeFileSync(tmp, o.text, "utf-8");
      renameSync(tmp, o.target);
    }
  } else if (failed) {
    manifest.warnings.push("sincronizzazione fallita: nessun file modificato, resta l'ultima versione valida");
  }
  return { manifest, failed };
}

function isMain() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMain()) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--source");
  const sourceDir = i >= 0 ? resolve(args[i + 1]) : process.env.DCL_SITE_SOURCE;
  const { manifest, failed } = await buildDocs({ sourceDir, dryRun: args.includes("--dry-run") });
  for (const w of manifest.warnings) console.warn(`  ⚠ ${w}`);
  console.log(`build_docs: ${manifest.pages.length} pagine, ${failed} errori`);
  process.exit(failed ? 1 : 0);
}
