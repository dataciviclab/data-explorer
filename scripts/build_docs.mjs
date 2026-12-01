/**
 * build_docs.mjs — genera le pagine di documentazione da Markdown di repository autorizzati.
 *
 * Fonte di verità: i file nel repository di origine (catalog/content-sources.json).
 * Qui non si copia nulla a mano: le pagine in src/metodo/documentazione/ sono artefatti
 * (gitignored), come src/progetti/*.md.
 *
 *   node scripts/build_docs.mjs                  # recupera da GitHub (repo pubblici)
 *   node scripts/build_docs.mjs --source <dir>   # checkout locale del repo di origine
 *   DCL_SITE_SOURCE=<dir>                        # equivalente a --source
 *   node scripts/build_docs.mjs --dry-run        # non scrive file
 *
 * Esce con codice 1 se una pagina non si può generare e non esiste una copia precedente.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { renderPage } from "./lib/content.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src/metodo/documentazione");
const MANIFEST = join(ROOT, "src/data/content-manifest.json");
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
  const res = await fetch(url, { headers: { "User-Agent": "dcl-build-docs" } });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.text();
}

/** Elenco dei file del repo (per i link/immagini relativi). null se non disponibile. */
async function remoteTree(repo, ref) {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/${ref}?recursive=1`, {
      headers: { "User-Agent": "dcl-build-docs", Accept: "application/vnd.github+json" },
    });
    if (!res.ok) return null;
    const json = await res.json();
    return new Set((json.tree || []).map((e) => e.path));
  } catch {
    return null;
  }
}

export async function buildDocs({ sourceDir = process.env.DCL_SITE_SOURCE, dryRun = false, log = console.log } = {}) {
  const cfg = loadSources();
  const manifest = { version: 1, pages: [], warnings: [] };
  let failed = 0;

  for (const src of cfg.sources) {
    const tree = sourceDir ? null : await remoteTree(src.repo, src.ref);
    const hasFile = sourceDir
      ? (p) => existsSync(join(sourceDir, p))
      : (p) => (tree ? tree.has(p) : true);
    if (!sourceDir && !tree) manifest.warnings.push(`${src.repo}: elenco file non disponibile, link relativi non verificati`);

    const pageByPath = Object.fromEntries(
      src.pages.map((p) => [p.path, `/metodo/documentazione/${p.slug}`])
    );

    for (const page of src.pages) {
      const target = join(OUT_DIR, `${page.slug}.md`);
      try {
        const raw = sourceDir
          ? readFileSync(join(sourceDir, page.path), "utf-8")
          : await fetchText(`https://raw.githubusercontent.com/${src.repo}/${src.ref}/${page.path}`);
        const out = renderPage({
          raw,
          source: { ...page, repo: src.repo, ref: src.ref },
          linkMap: cfg.linkMap,
          pageByPath,
          hasFile,
          license: src.license,
        });
        if (!dryRun) {
          mkdirSync(OUT_DIR, { recursive: true });
          writeFileSync(target, out.page, "utf-8");
        }
        manifest.pages.push({
          slug: page.slug,
          title: out.title,
          description: out.description,
          group: page.group,
          path: `/metodo/documentazione/${page.slug}`,
          source: { repo: src.repo, ref: src.ref, path: page.path },
        });
        for (const w of out.warnings) manifest.warnings.push(`${page.slug}: ${w}`);
        log(`✓ ${page.slug}`);
      } catch (err) {
        if (existsSync(target)) {
          manifest.warnings.push(`${page.slug}: recupero fallito (${err.message}); mantenuta la copia precedente`);
          manifest.pages.push({
            slug: page.slug, title: page.title, description: "", group: page.group,
            path: `/metodo/documentazione/${page.slug}`,
            source: { repo: src.repo, ref: src.ref, path: page.path },
          });
          log(`⚠ ${page.slug}: copia precedente mantenuta`);
        } else {
          failed += 1;
          log(`✗ ${page.slug}: ${err.message}`);
        }
      }
    }
  }

  if (!dryRun) {
    mkdirSync(dirname(MANIFEST), { recursive: true });
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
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
