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
import { icon } from "../src/import/icons.js";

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

/**
 * Indice della documentazione: DocumentationPage di platform-prototype
 * (U-03, D-FED-01). Dai soli metadati del manifest: nessun contenuto
 * scaricato, nessun file dati pubblicato.
 */
const LAB_TOOLS = [
  ["source-observatory", "Monitoraggio delle fonti pubbliche italiane: il workflow Radar programma ogni giorno un controllo delle fonti monitorate"],
  ["source-check", "Valutazione di copertura, formati e fattibilità di una fonte (esiti: intake, watchlist, no-go)"],
  ["dataset-incubator", "Incubazione dataset con contratto dataset.yml, sql/clean.sql e sql/mart.sql (RAW → CLEAN → MART)"],
  ["toolkit", "Esecuzione pipeline raw → clean → mart, validazione e sincronizzazione su GCS e registry"],
  ["Data Explorer (Observable Framework)", "Sito statico di esplorazione con pagine /dataset/<slug> e /schede/<slug>"],
  [".github (workflow condivisi)", "Automazioni condivise su Pull Request e post-merge tra i repository dell’organizzazione"],
];

export function renderIndex(pages) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const arrow = icon("arrow-right");
  const groups = GROUPS.map((g) => {
    const items = pages.filter((p) => p.group === g);
    if (!items.length) return "";
    const links = items.map((p) => `<a class="dcl-rel" href="${esc(p.path)}"><span class="dcl-rel-text"><span class="dcl-rel-name">${esc(p.title)}</span>${p.description ? `<span class="dcl-rel-desc">${esc(p.description)}</span>` : ""}</span>${arrow}</a>`).join("");
    return `<div class="dcl-guide-group"><div class="dcl-aside-title">${esc(g)}</div><div class="dcl-aside-links">${links}</div></div>`;
  }).filter(Boolean).join("");
  const tools = LAB_TOOLS.map(([n, r]) => `<div class="dcl-box is-p4 is-gap-xs"><div class="dcl-tool-name">${icon("terminal")}<span>${esc(n)}</span></div><p class="dcl-text-xs">${esc(r)}</p></div>`).join("");
  const toc = [["strumenti", "Strumenti open source"], ["contratto", "Contratto dataset.yml & SQL"], ["guide", "Guide versionate"], ["console-sql", "Console SQL in Lab Ops"]]
    .map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join("");
  const tree = [
    "datasets/&lt;slug&gt;/",
    "├── dataset.yml        # fonte, schema atteso, licenza, periodo, metadati",
    "├── sql/",
    "│   ├── clean.sql      # RAW  -&gt; CLEAN (tipizzazione, chiavi, normalizzazione)",
    "│   └── mart.sql       # CLEAN -&gt; MART (tabelle analitiche per Data Explorer)",
    "└── README.md          # note metodologiche, limiti noti e citazione fonte",
  ].join("\n");
  return [
    "---",
    "title: Documentazione tecnica",
    `head: '<meta name="description" content="Guide tecniche e di processo di DataCivicLab, mostrate dai repository di origine.">'`,
    "toc: false",
    "---",
    "",
    "<!-- DocumentationPage trasposta da platform-prototype (U-03). Generata da scripts/build_docs.mjs (renderIndex). -->",
    "",
    `<div id="dcl-main-content" class="dcl-page dcl-inst">`,
    `<section class="dcl-pagehead"><div class="dcl-container dcl-pagehead-inner"><div class="dcl-eyebrow-text">Metodo · documentazione tecnica</div><h1 class="dcl-h1">Documentazione tecnica</h1><p class="dcl-lead">Riferimento tecnico unico per gli strumenti open source e il contratto dati della pipeline DataCivicLab.</p></div></section>`,
    `<section class="dcl-container dcl-inst-layout">`,
    `<div class="dcl-inst-main">`,
    `<div id="strumenti" class="dcl-sec"><h2 class="dcl-h2-lg">1. Strumenti open source del laboratorio</h2><div class="dcl-grid-2 is-gap-35">${tools}</div></div>`,
    `<div id="contratto" class="dcl-sec"><h2 class="dcl-h2-lg">2. Contratto tecnico dataset-incubator</h2><p class="dcl-text-sm dcl-measure">Ogni dataset incubato rispetta una struttura standard verificata automaticamente in Pull Request e processata dal toolkit dopo il merge verso Google Cloud Storage e il registry. Il Data Explorer (sito statico Observable Framework) genera quindi le pagine /dataset/&lt;slug&gt; e /schede/&lt;slug&gt;.</p><pre class="dcl-code-block">${tree}</pre></div>`,
    `<div id="guide" class="dcl-sec"><h2 class="dcl-h2-lg">3. Guide versionate</h2><p class="dcl-text-sm dcl-measure">Le guide sono sincronizzate dai file Markdown dei repository di origine con <code class="dcl-code">npm run docs</code>: ogni pagina riporta in coda la fonte e la licenza.</p><p class="dcl-text-sm dcl-measure">Guide per partecipare e lavorare con il Lab, mostrate dai repository di origine con fonte, commit e licenza.</p><div class="dcl-guide-grid">${groups}</div></div>`,
    `<div id="console-sql" class="dcl-sec"><h2 class="dcl-h2-lg">4. Console SQL dimostrativa</h2><div class="dcl-box"><p class="dcl-text-sm">Per ispezionare le query sugli schemi reali del catalogo e del radar fonti servirà la Console SQL dell'area tecnica Lab Ops.</p><span class="dcl-btn-outline is-tint is-pending" aria-disabled="true" title="In arrivo — Lab Ops: I-20 (#19), Query SQL: I-19 (#18)"><span>Console SQL in Lab Ops · in arrivo</span>${arrow}</span></div></div>`,
    `</div>`,
    `<aside class="dcl-inst-aside">`,
    `<nav class="dcl-aside-card" aria-label="Indice documentazione"><div class="dcl-aside-title">In questa pagina</div><ul class="dcl-toc">${toc}</ul></nav>`,
    `<div class="dcl-aside-card"><div class="dcl-aside-title">Architettura portabile</div><p class="dcl-aside-text">Le pagine statiche dell’Explorer sono progettate per Observable Framework con isole interattive isolate e tema di sistema predefinito al primo accesso.</p><span class="dcl-aside-link is-pending" aria-disabled="true" title="In arrivo — Lab Ops: I-20 (#19)"><span>Area tecnica Lab Ops · in arrivo</span>${arrow}</span></div>`,
    `</aside>`,
    `</section>`,
    `</div>`,
    "",
  ].join("\n");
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
