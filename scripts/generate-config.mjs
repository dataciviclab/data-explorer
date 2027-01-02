/**
 * generate-config.mjs — Genera observablehq.config.js da themes.json + catalog.json.
 *
 * Sostituisce la manutenzione manuale della sidebar in observablehq.config.js
 * con una versione auto-generata dai data loader temi + catalogo.
 *
 * Due sorgenti dei dati, esplicite (U-02, lotto C):
 *   - **snapshot** (predefinita, `npm run build`/`dev`): legge `catalog.json` e
 *     `themes.json` come file statici in `src/data/`, installati dallo snapshot
 *     (`scripts/snapshot-site.mjs install`). Nessun ripiego: se mancano esce con
 *     errore, senza eseguire Python né leggere `src/.observablehq/cache`; il
 *     config dichiara `interpreters: { ".py": null }`, quindi il build non
 *     esegue loader (R-01).
 *   - **loaders** (`--loaders`, `npm run build:loaders`): percorso attuale del
 *     deploy di produzione fino al cutover (SNAPSHOTS.md §9): cache OF, poi il
 *     loader Python. Si rimuove al cutover insieme a `ensure-cards`/`ensure-projects`.
 *
 * Integrazione: primo passo di `npm run build` / `npm run build:loaders`.
 */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assistantPreviewEnabled, buildAssistantPreview } from "./build-assistant-preview.mjs";
import { buildSearchIndex } from "./search-index.mjs";
import { buildFrames, readFrontMatter } from "./frames.mjs";
import { MIGRATED, resolveDataset, routeById } from "../src/import/i18n/routes.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const LOADER_RUNNER = "scripts/run_loader.py";

// ── Sorgente dei dati ───────────────────────────────────────────────────────

/** `snapshot` (predefinita) o `loaders` (`--loaders`, deploy attuale). */
export function dataSource(argv = process.argv.slice(2)) {
  return argv.includes("--loaders") ? "loaders" : "snapshot";
}

/**
 * Dati dallo snapshot installato: solo file statici in `src/data/`.
 * Fail-closed: nessuna cache OF, nessun Python.
 */
export function readSnapshotData(slug, root = ROOT) {
  const path = resolve(root, `src/data/${slug}`);
  if (!existsSync(path)) {
    throw new Error(
      `src/data/${slug} assente: installare lo snapshot (node scripts/snapshot-site.mjs install <dir> --sha <SHA>) ` +
      "oppure usare il percorso con i loader (npm run build:loaders / dev:loaders)"
    );
  }
  return JSON.parse(readFileSync(path, "utf-8"));
}

/** Percorso con i loader (deploy attuale, fino al cutover): cache OF, poi Python. */
export function readLoaderData(slug, root = ROOT) {
  const cachePath = resolve(root, `src/.observablehq/cache/data/${slug}`);
  if (existsSync(cachePath)) {
    return JSON.parse(readFileSync(cachePath, "utf-8"));
  }
  // Buffer ampio: il catalogo supera 1 MB e il default di execSync (1 MB) lo
  // tronca con ENOBUFS.
  const loaderPath = resolve(root, `src/data/${slug}.py`);
  if (!existsSync(loaderPath)) {
    throw new Error(`Data loader non trovato: ${loaderPath}`);
  }
  const [python, ...args] = (process.env.PYTHON3 || "python3").split(/\s+/);
  const raw = execFileSync(python, [...args, LOADER_RUNNER, loaderPath], {
    encoding: "utf-8",
    cwd: root,
    maxBuffer: 64 * 1024 * 1024,
  });
  const data = JSON.parse(raw);
  // Stesso output, stessa cache di Framework: i page loader delle pagine
  // unificate leggono il catalogo prima che il build esegua i suoi loader.
  mkdirSync(dirname(cachePath), { recursive: true });
  writeFileSync(cachePath, raw);
  return data;
}

/** Snapshot installato (`.snapshot/installed.json`): SHA nel footer. Fail-closed. */
export function installedSnapshot(root = ROOT) {
  const path = resolve(root, ".snapshot/installed.json");
  if (!existsSync(path)) {
    throw new Error(".snapshot/installed.json assente: installare lo snapshot (node scripts/snapshot-site.mjs install <dir> --sha <SHA>)");
  }
  const { sha } = JSON.parse(readFileSync(path, "utf-8"));
  if (!/^[0-9a-f]{40}$/.test(String(sha))) throw new Error(`.snapshot/installed.json: SHA non valido (${sha})`);
  return { sha };
}

/** Interpreti del config: con lo snapshot nessun loader `.py` viene eseguito. */
export function interpreters(source, python = process.env.PYTHON3 || "python3") {
  return {
    ".py": source === "snapshot" ? null : [...python.split(/\s+/), LOADER_RUNNER],
  };
}

// ── Generazione sidebar ─────────────────────────────────────────────────────

function readPageTitle(slug) {
  /* Legge il title: dal frontmatter YAML della pagina dataset.
   * I nomi editoriali (es. "Rifiuti urbani") sono lì.
   * Rimuove virgolette YAML (es. '"Titolo"' → 'Titolo').
   * Fallback: lo slug. */
  const pagePath = resolve(ROOT, `src/dataset/${slug}.md`);
  if (!existsSync(pagePath)) return slug;
  const content = readFileSync(pagePath, "utf-8");
  const match = content.match(/^title:\s*(.+)$/m);
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : slug;
}

/**
 * Costruisce le sezioni tema della sidebar.
 *
 * Una sezione è cliccabile quando esiste la pagina del tema: il framework
 * rende il `<summary>` come link se la sezione ha `path`. Così il tema è sia
 * destinazione sia contenitore dei suoi dataset, senza voci "Panoramica".
 *
 * Un dataset senza pagina ma con una scheda (`/schede/<slug>`) resta in
 * sidebar: prima veniva scartato e l'unico modo per raggiungerlo era la home.
 *
 * hasPage: callable slug → bool, iniettabile nei test (default: fs).
 * options.hasCard: slug → bool (scheda generata)
 * options.readName: slug → titolo pubblico (pagina o scheda)
 * options.hasThemePage: slug → bool (pagina /temi/<slug>)
 */
export function resolveThemePages(themes, hasPage, options = {}) {
  const {
    hasCard = () => false,
    readName = readPageTitle,
    hasThemePage = () => false,
  } = options;

  return themes
    .map((t) => {
      const themePages = [];
      for (const slug of t.datasets || []) {
        const { href } = resolveDataset({ url_slug: slug, has_page: hasPage(slug), has_card: hasCard(slug) });
        if (href) {
          themePages.push({ name: readName(slug), path: href });
        } else {
          console.warn(`  ⚠  tema ${t.name}: ${slug} senza pagina né scheda (salta)`);
        }
      }
      if (themePages.length === 0) return null;
      return {
        name: t.name,
        collapsible: true,
        ...(hasThemePage(t.slug) ? { path: `/temi/${t.slug}` } : null),
        pages: themePages,
      };
    })
    .filter(Boolean);
}

function readCrossViewTitle(slug) {
  /* Legge il title dal frontmatter YAML di una pagina cross-view. */
  const pagePath = resolve(ROOT, `src/cross-views/${slug}.md`);
  if (!existsSync(pagePath)) return slug;
  const content = readFileSync(pagePath, "utf-8");
  const match = content.match(/^title:\s*(.+)$/m);
  if (!match) return slug;
  // Rimuovi virgolette YAML
  return match[1].trim().replace(/^["']|["']$/g, "");
}

function resolveCrossViewPagesSync() {
  /* Scansiona src/cross-views/*.md e restituisce le pagine per la sidebar. */
  const crossViewsDir = resolve(ROOT, "src/cross-views");
  if (!existsSync(crossViewsDir)) return [];

  const files = readdirSync(crossViewsDir).filter(f => f.endsWith(".md"));
  if (files.length === 0) return [];

  return files.map(f => {
    const slug = f.replace(/\.md$/, "");
    return {
      name: readCrossViewTitle(slug),
      path: `/cross-views/${slug}`,
    };
  });
}

/**
 * Antepone la voce "Progetti" alla sidebar quando esiste l'indice.
 * Una sola voce: le pagine progetto crescono senza allungare il menu.
 */
export function withProjectsSection(pages, hasIndex) {
  return hasIndex ? [{ name: "Progetti", path: "/progetti/" }, ...pages] : pages;
}

/**
 * Aggiunge in coda le sezioni istituzionali (U-04): "Il Lab" e "Metodo".
 * In coda, per non cambiare l'ordine della navigazione dell'Explorer; la shell
 * unica (U-03) deciderà la collocazione definitiva.
 *
 * exists: path → bool (pagina presente); docs: [{title, path}] dal manifest.
 */
export function withInstitutionalSections(pages, exists, docs = []) {
  const lab = [
    { name: "Chi siamo", path: "/chi-siamo" },
    { name: "Community", path: "/community" },
    { name: "Collaborazioni", path: "/collaborazioni" },
    { name: "Contatti", path: "/contatti" },
  ].filter((p) => exists(p.path));
  const metodo = [];
  if (exists("/metodo")) {
    // Le pagine indice usano lo slash finale, come /progetti/: senza, Observable
    // Framework non le risolve ("Not found").
    metodo.push({ name: "Panoramica", path: "/metodo/" });
    if (exists("/metodo/documentazione")) {
      metodo.push({ name: "Documentazione", path: "/metodo/documentazione/" });
      for (const d of docs) metodo.push({ name: d.title, path: d.path });
    }
  }
  const extra = [];
  if (lab.length) extra.push({ name: "Il Lab", collapsible: true, pages: lab });
  if (metodo.length) extra.push({ name: "Metodo", collapsible: true, pages: metodo });
  return [...pages, ...extra];
}

function readDocsManifest() {
  const file = resolve(ROOT, "catalog/content-manifest.json");
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(readFileSync(file, "utf-8")).pages || [];
  } catch {
    return [];
  }
}

/** Una pagina esiste come file `.md` o come page loader `.md.js` (U-05 lotto 3). */
function pageExists(path) {
  const rel = path.replace(/^\//, "");
  return [`src/${rel}.md`, `src/${rel}.md.js`, `src/${rel}/index.md`, `src/${rel}/index.md.js`]
    .some((file) => existsSync(resolve(ROOT, file)));
}

function buildSidebar(themes, catalog) {
  const byUrl = new Map(catalog.datasets.map((d) => [d.url_slug, d]));
  const pages = resolveThemePages(
    themes,
    (slug) => existsSync(resolve(ROOT, `src/dataset/${slug}.md`)),
    {
      hasCard: (slug) => Boolean(byUrl.get(slug)?.has_card),
      readName: (slug) =>
        byUrl.get(slug)?.has_card ? byUrl.get(slug).name : readPageTitle(slug),
      hasThemePage: (slug) => pageExists(`/temi/${slug}`) || pageExists("/temi/[slug]"),
    }
  );

  // Schede dataset generate (indice + route dinamica /schede/[slug]).
  // Una sola voce: la lista cresce senza allungare la sidebar.
  if (pageExists("/schede/index")) {
    pages.push({ name: "Schede dataset", path: "/schede/" });
  }

  // Dataset con pagina explorer non assegnati a nessun tema → "Altri dataset".
  // Invariante: ogni pagina .md in src/dataset/ deve comparire nella sidebar,
  // anche se non è nel catalogo ACB (es. slug divergente). Altrimenti la pagina
  // esiste nel build ma è raggiungibile solo per URL.
  const assigned = new Set(themes.flatMap((t) => t.datasets));
  const unassigned = catalog.datasets.filter((d) => {
    if (assigned.has(d.url_slug)) return false;
    const pagePath = resolve(ROOT, `src/dataset/${d.url_slug}.md`);
    return existsSync(pagePath) || Boolean(d.has_card);
  });
  const unassignedPages = unassigned.map((d) => ({
    name: d.has_card ? d.name : readPageTitle(d.url_slug),
    path: resolveDataset({ ...d, has_page: existsSync(resolve(ROOT, `src/dataset/${d.url_slug}.md`)) }).href,
  }));
  const included = new Set([
    ...pages.flatMap((section) => (section.pages || []).map((page) => page.path)),
    ...unassignedPages.map((page) => page.path),
  ]);
  const orphans = readdirSync(resolve(ROOT, "src/dataset"))
    .filter((file) => file.endsWith(".md"))
    .map((file) => file.replace(/\.md$/, ""))
    .map((slug) => ({ name: readPageTitle(slug), path: `/dataset/${slug}` }))
    .filter((page) => !included.has(page.path));
  if (unassignedPages.length + orphans.length > 0) {
    pages.push({
      name: "Altri dataset",
      collapsible: true,
      pages: [...unassignedPages, ...orphans],
    });
  }

  // Cross-views: pagine che incrociano dati da più dataset
  const crossViewPages = resolveCrossViewPagesSync();
  if (crossViewPages.length > 0) {
    pages.push({
      name: "Visioni incrociate",
      collapsible: true,
      pages: crossViewPages,
    });
  }

  return withInstitutionalSections(
    withProjectsSection(pages, pageExists("/progetti/index")),
    pageExists,
    readDocsManifest().map((d) => ({ title: d.title, path: d.path }))
  );
}

// ── Page loader (U-05 lotto 3) ──────────────────────────────────────────────

/** Page loader `.md.js` sotto `src/`, come percorsi relativi (`esplora.md.js`). */
export function pageLoaders(root = ROOT) {
  const src = resolve(root, "src");
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".md.js")) out.push(relative(src, path).replace(/\\/g, "/"));
    }
  };
  walk(src);
  return out.sort();
}

/**
 * Toglie dalla cache di Framework l'output dei page loader. Framework rigenera
 * un output solo se il loader è più recente della copia in cache, ma i page
 * loader sono sottili e il testo sta nei moduli che importano
 * (`src/import/pages/*`): una cache ripristinata da un'altra esecuzione (CI,
 * snapshot con le date del commit) potrebbe servire una pagina vecchia. Il
 * rendering costa millisecondi: si rigenera sempre.
 */
export function clearPageLoaderCache(root = ROOT) {
  const cache = resolve(root, "src/.observablehq/cache");
  const removed = [];
  for (const loader of pageLoaders(root)) {
    const output = loader.replace(/\.js$/, "");
    // Un page loader parametrico (`temi/[slug].md.js`) ha un output per ogni
    // valore (`temi/sanita.md`): si tolgono tutti i `.md` della sua cartella.
    const files = /\[[^\]]+\]/.test(output)
      ? (existsSync(resolve(cache, dirname(output)))
        ? readdirSync(resolve(cache, dirname(output))).filter((f) => f.endsWith(".md")).map((f) => resolve(cache, dirname(output), f))
        : [])
      : [resolve(cache, output)].filter((f) => existsSync(f));
    for (const file of files) rmSync(file);
    if (files.length) removed.push(loader);
  }
  return removed;
}

// ── Entry point ─────────────────────────────────────────────────────────────

// Guardia: il modulo è importato dai test. Senza di essa ogni `npm test`
// riscriverebbe observablehq.config.js (file generato e tracciato in git).
function isMainModule() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMainModule()) {
  try {
    clearPageLoaderCache();
    const source = dataSource();
    const readData = source === "snapshot" ? readSnapshotData : readLoaderData;
    const catalog = readData("catalog.json");
    const themes = readData("themes.json");
    const sourceIds = readData("osservatorio.json").sources.map((s) => s.id);
    const snapshot = source === "snapshot" ? installedSnapshot() : null;

    const pages = buildSidebar(themes, catalog);

    // Shell unica (U-03) su tutte le pagine: header, breadcrumb, footer e tema
    // coerenti in tutta la navigazione. La sidebar, l'indice e il pager di
    // Framework non fanno parte del prototipo: la navigazione passa da
    // Esplora, dal catalogo e dalla ricerca globale della shell.
    const updatedAt = String(catalog.updated_at || "").slice(0, 10);
    let projects = { projects: [] };
    try {
      projects = JSON.parse(readFileSync(resolve(ROOT, "src/data/projects.json"), "utf-8"));
    } catch {
      // Senza schede progetto la ricerca copre solo dataset e pagine.
    }
    const searchItems = buildSearchIndex({ catalog, projects, pages });
    // U-05 lotto 5 (D-L5-1): indice inglese, inserito solo nelle pagine inglesi.
    let docsManifest = null;
    try {
      docsManifest = JSON.parse(readFileSync(resolve(ROOT, "catalog/content-manifest.json"), "utf-8"));
    } catch {
      // Senza manifest le guide restano quelle del config, in italiano.
    }
    const searchItemsEn = buildSearchIndex({ catalog, projects, pages, locale: "en", manifest: docsManifest, themes });
    const assistantPreview = assistantPreviewEnabled();
    if (assistantPreview) buildAssistantPreview(ROOT, catalog, projects);

    // Cornici di pagina (testata e colonna del prototipo) per guide, dataset,
    // schede, temi e viste incrociate, dai metadati che esistono già.
    let manifest = { pages: [] };
    try {
      manifest = JSON.parse(readFileSync(resolve(ROOT, "catalog/content-manifest.json"), "utf-8"));
    } catch {
      // Senza manifest le guide restano senza cornice.
    }
    const crossDir = resolve(ROOT, "src/cross-views");
    const crossViews = existsSync(crossDir)
      ? readdirSync(crossDir).filter((f) => f.endsWith(".md")).map((f) => ({
        path: `/cross-views/${f.replace(/\.md$/, "")}`,
        ...readFrontMatter(readFileSync(resolve(crossDir, f), "utf-8")),
      }))
      : [];
    // Licenza dichiarata nelle schede: cards.json è l'unica fonte (come la
    // provenienza in pagina). Se manca, il build delle schede fallisce già in
    // dynamicPaths; qui un file illeggibile è un errore, non una licenza ignota.
    const cards = JSON.parse(readFileSync(resolve(ROOT, "src/data/cards.json"), "utf-8"));
    const frames = buildFrames({ catalog, themes, manifest, crossViews, cards });

    // Font (U-01, D-B) e favicon adattive non passano da qui: li dichiara in ogni
    // pagina scripts/inject-head.mjs (head composto con parse5) e li copia
    // scripts/copy-fonts.mjs, in coda a `npm run build`.

    const config = `// Shell unica (U-03): header, breadcrumb e footer da scripts/shell.mjs.
import { renderShellFooter, renderShellHeader } from "./scripts/shell.mjs";
import { pipelineLinks } from "./scripts/lib/pipeline-links.mjs";

const UPDATED_AT = ${JSON.stringify(updatedAt)};
const SNAPSHOT = ${JSON.stringify(snapshot)};
const SEARCH_ITEMS = ${JSON.stringify(searchItems)};
const SEARCH_ITEMS_EN = ${JSON.stringify(searchItemsEn)};
// Un solo indice per pagina, nella lingua del percorso (U-05 lotto 5, D-L5-1).
const searchItemsFor = (path = "/") => (String(path) === "/en" || String(path).startsWith("/en/") ? SEARCH_ITEMS_EN : SEARCH_ITEMS);
const FRAMES = ${JSON.stringify(frames)};
const framePath = (path = "/") => (String(path).endsWith("/index") ? String(path).slice(0, -5) : String(path));

export default {
  root: "src",
  output: "dist/observable",
  title: "DataCivicLab Explorer",
  // Ricerca: OF non la attiva da solo (default null). Con true costruisce
  // l'indice delle pagine e mette il campo nella sidebar.
  search: true,
  // style sostituisce theme: il file importa il default del framework e i due
  // temi, poi applica i colori di brand (lab-ops/standards/brand.md, sezione 3).
  style: "style.css",
  header: ({ path, title }) => renderShellHeader({ path, title, frame: FRAMES[framePath(path)] }),
  footer: ({ path }) => renderShellFooter({ path, updatedAt: UPDATED_AT, searchItems: searchItemsFor(path), assistantPreview: ${JSON.stringify(assistantPreview)}, frame: FRAMES[framePath(path)], snapshot: SNAPSHOT }),
  // Link \`pipeline:<slug>\` delle pagine: destinazioni in catalog/pipelines.json.
  markdownIt: pipelineLinks(),
  sidebar: false,
  toc: false,
  pager: false,
  // Snapshot: ".py" null, Framework serve i file statici e non esegue loader.
  interpreters: ${JSON.stringify(interpreters(source))},
  // Temi e schede: route dinamiche. I path dei temi vengono da themes.json
  // (generato qui), quelli delle schede dal file statico di build_cards.py.
  dynamicPaths: async function* () {
    for (const slug of ${JSON.stringify(themes.map((t) => t.slug))}) {
      yield \`/temi/\${slug}\`;
    }
    // Schede fonte dell'Osservatorio, nelle due lingue.
    for (const slug of ${JSON.stringify(sourceIds)}) {
      yield \`/osservatori/\${slug}\`;
      yield \`/en/observatories/\${slug}\`;
    }
    // Pagine tematiche inglesi (U-05 lotto 3, B2): solo se la rotta è tradotta.
    for (const slug of ${JSON.stringify(routeById("themes")?.translated ? themes.map((t) => t.slug) : [])}) {
      yield \`/en/themes/\${slug}\`;
    }
    try {
      const { readFileSync } = await import("node:fs");
      const cards = JSON.parse(readFileSync(new URL("./src/data/cards.json", import.meta.url), "utf-8"));
      const slugs = Object.keys(cards)${MIGRATED.length ? `.filter((slug) => !${JSON.stringify(MIGRATED)}.includes(slug))` : ""};
      for (const slug of slugs) yield \`/schede/\${slug}\`;
${MIGRATED.length ? `      // Pagine unificate (F1): solo gli slug migrati, nelle due lingue.
      for (const slug of ${JSON.stringify(MIGRATED)}) {
        yield \`/catalogo/\${slug}\`;
        yield \`/en/catalog/\${slug}\`;
      }
` : ""}      // Schede inglesi (U-05 lotto 3, B2.2): solo se la rotta è tradotta.
      if (${JSON.stringify(Boolean(routeById("data-card")?.translated))}) {
        for (const slug of slugs) yield \`/en/data-cards/\${slug}\`;
      }
    } catch {
      // Nessuna scheda generata: il sito resta valido, solo senza /schede/*
    }
    // Schede progetto inglesi (U-05 lotto 3, B3): solo se la rotta è tradotta.
    // L'italiano resta fatto di file statici (src/progetti/<slug>.md); le
    // pagine sorgente (indice, segnaposto ecosistema) non hanno controparte.
    if (${JSON.stringify(Boolean(routeById("project-detail")?.translated))}) {
      try {
        const { readFileSync } = await import("node:fs");
        const doc = JSON.parse(readFileSync(new URL("./src/data/projects.json", import.meta.url), "utf-8"));
        for (const { slug } of doc.projects || []) {
          if (slug && !["index", "ecosistema"].includes(slug)) yield \`/en/projects/\${slug}\`;
        }
      } catch {
        // Nessun projects.json: il sito resta valido, solo senza /en/projects/<slug>
      }
    }
  },
  pages: ${JSON.stringify(pages, null, 2)},
};
`;

    const configPath = resolve(ROOT, "observablehq.config.js");
    writeFileSync(configPath, config, "utf-8");
    console.log(`✓ generate-config (${source}): ${pages.length} sezioni, ${pages.flatMap(p => p.pages || []).length} dataset`);
  } catch (err) {
    console.error("✗ generate-config fallito:", err.message);
    process.exit(1);
  }
}
