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
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseFrontmatter, renderPage } from "./lib/content.mjs";
import { icon } from "../src/import/icons.js";
import { italianMarker } from "../src/import/i18n/strings.js";
import { TEXT as DOC_TEXT } from "../src/import/pages/documentation.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "src/metodo/documentazione");
// Fuori da src/: il manifest serve al build (sidebar), non va pubblicato.
const MANIFEST = join(ROOT, "catalog/content-manifest.json");
const INDEX = join(OUT_DIR, "index.md");
// U-05 lotto 4: testi inglesi delle guide (versionati, rivisti in G3) e pagine generate.
const EN_SOURCE_DIR = join(ROOT, "catalog/i18n/docs/en");
const EN_OUT_DIR = join(ROOT, "src/en/methodology/documentation");
const EN_PATH = "/en/methodology/documentation";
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

/**
 * Testi inglesi delle guide: `catalog/i18n/docs/en/<slug>.md`, con
 * `source_sha256` = sha256 del sorgente italiano tradotto (D-L4-2). Chiave = slug.
 */
export function loadTranslations(dir = EN_SOURCE_DIR) {
  if (!existsSync(dir)) return {};
  const out = {};
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".md")).sort()) {
    const slug = f.replace(/\.md$/, "");
    const raw = readFileSync(join(dir, f), "utf-8");
    const { data } = parseFrontmatter(raw);
    out[slug] = { raw, sourceSha256: data.source_sha256 || "" };
  }
  return out;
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
 * scaricato, nessun file dati pubblicato. Un solo template per le due lingue
 * (U-05 lotto 4): i testi vengono da `src/import/pages/documentation.js`. In
 * inglese una guida tradotta porta alla sua pagina inglese; le altre restano
 * italiane, con titolo e descrizione marcati `lang="it"` e « · IT».
 */
export function renderIndex(pages, locale = "it", pagesEn = []) {
  const en = locale === "en";
  const T = DOC_TEXT[en ? "en" : "it"];
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const arrow = icon("arrow-right");
  const groups = GROUPS.map((g) => {
    const items = pages.filter((p) => p.group === g);
    if (!items.length) return "";
    const links = items.map((p) => {
      const tr = en ? pagesEn.find((x) => x.slug === p.slug) : null;
      if (en && !tr) {
        return `<a class="dcl-rel" href="${esc(p.path)}" hreflang="it"><span class="dcl-rel-text"><span class="dcl-rel-name"><span lang="it">${esc(p.title)}</span>${italianMarker("en")}</span>${p.description ? `<span class="dcl-rel-desc" lang="it">${esc(p.description)}</span>` : ""}</span>${arrow}</a>`;
      }
      const v = tr || p;
      return `<a class="dcl-rel" href="${esc(v.path)}"><span class="dcl-rel-text"><span class="dcl-rel-name">${esc(v.title)}</span>${v.description ? `<span class="dcl-rel-desc">${esc(v.description)}</span>` : ""}</span>${arrow}</a>`;
    }).join("");
    return `<div class="dcl-guide-group"><div class="dcl-aside-title">${esc(T.groups[g] || g)}</div><div class="dcl-aside-links">${links}</div></div>`;
  }).filter(Boolean).join("");
  const tools = T.tools.map(([n, r]) => `<div class="dcl-box is-p4 is-gap-xs"><div class="dcl-tool-name">${icon("terminal")}<span>${esc(n)}</span></div><p class="dcl-text-xs">${esc(r)}</p></div>`).join("");
  const toc = T.toc.map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join("");
  const tree = T.tree.join("\n");
  return [
    "---",
    `title: ${T.title}`,
    `head: '<meta name="description" content="${T.description.replace(/'/g, "''")}">'`,
    "toc: false",
    "---",
    "",
    "<!-- DocumentationPage trasposta da platform-prototype (U-03). Generata da scripts/build_docs.mjs (renderIndex). -->",
    "",
    `<div id="dcl-main-content" class="dcl-page dcl-inst">`,
    `<section class="dcl-pagehead"><div class="dcl-container dcl-pagehead-inner"><div class="dcl-eyebrow-text">${T.eyebrow}</div><h1 class="dcl-h1">${T.h1}</h1><p class="dcl-lead">${T.lead}</p></div></section>`,
    `<section class="dcl-container dcl-inst-layout">`,
    `<div class="dcl-inst-main">`,
    `<div id="strumenti" class="dcl-sec"><h2 class="dcl-h2-lg">${T.toolsTitle}</h2><div class="dcl-grid-2 is-gap-35">${tools}</div></div>`,
    `<div id="contratto" class="dcl-sec"><h2 class="dcl-h2-lg">${T.contractTitle}</h2><p class="dcl-text-sm dcl-measure">${T.contractText}</p><pre class="dcl-code-block">${tree}</pre></div>`,
    `<div id="guide" class="dcl-sec"><h2 class="dcl-h2-lg">${T.guidesTitle}</h2><p class="dcl-text-sm dcl-measure">${T.guidesSync}</p><p class="dcl-text-sm dcl-measure">${T.guidesIntro}</p><div class="dcl-guide-grid">${groups}</div></div>`,
    `<div id="console-sql" class="dcl-sec"><h2 class="dcl-h2-lg">${T.sqlTitle}</h2><div class="dcl-box"><p class="dcl-text-sm">${T.sqlText}</p><span class="dcl-btn-outline is-tint is-pending" title="${T.sqlPendingTitle}"><span>${T.sqlPending}</span>${arrow}</span></div></div>`,
    `</div>`,
    `<div class="dcl-inst-aside">`,
    `<nav class="dcl-aside-card" aria-label="${T.tocAria}"><div class="dcl-aside-title">${T.tocTitle}</div><ul class="dcl-toc">${toc}</ul></nav>`,
    `<div class="dcl-aside-card"><div class="dcl-aside-title">${T.asideTitle}</div><p class="dcl-aside-text">${T.asideText}</p><span class="dcl-aside-link is-pending" title="${T.asidePendingTitle}"><span>${T.asidePending}</span>${arrow}</span></div>`,
    `</div>`,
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

/** Data ISO in UTC al secondo (`2026-10-16T22:29:49Z`), oppure `null`. */
export function utcSeconds(value) {
  const d = new Date(String(value || "").trim());
  return Number.isNaN(d.getTime()) || !value ? null : d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * Data dell'ultimo commit che ha modificato `path` nella storia fino a `commit`
 * (U-06, D-U06-20): data del committer, in UTC. Serve al `lastmod` della guida.
 * Se la storia non è disponibile (clone superficiale) o l'interrogazione fallisce
 * restituisce `null`: la data si omette, mai una data sostitutiva.
 */
async function resolveCommitDate(repo, commit, path, sourceDir) {
  if (sourceDir) {
    const git = (...args) => execFileSync("git", ["-C", sourceDir, ...args], { encoding: "utf-8" }).trim();
    if (git("rev-parse", "--is-shallow-repository") === "true") return null;
    return utcSeconds(git("log", "-1", "--format=%cI", commit, "--", path));
  }
  const res = await fetch(
    `https://api.github.com/repos/${repo}/commits?sha=${commit}&path=${encodeURIComponent(path)}&per_page=1`,
    { headers: { "User-Agent": "dcl-build-docs", Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
  );
  if (!res.ok) return null;
  const list = await res.json();
  return utcSeconds(list?.[0]?.commit?.committer?.date);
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
export async function buildDocs({ sourceDir = process.env.DCL_SITE_SOURCE, dryRun = false, log = console.log, translations = loadTranslations() } = {}) {
  const cfg = loadSources();
  const known = new Set(cfg.sources.flatMap((s) => s.pages.map((p) => p.slug)));
  let failed = 0;
  for (const slug of Object.keys(translations)) {
    if (!known.has(slug)) {
      failed += 1;
      log(`✗ ${slug}: testo inglese senza guida italiana in content-sources.json`);
    }
  }
  // `pages_en` (U-05 lotto 4): estensione additiva, le voci italiane di `pages` restano intatte.
  const manifest = { version: 2, pages: [], warnings: [] };
  const pagesEn = [];
  const outputs = [];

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
        const commitDate = await resolveCommitDate(src.repo, commit, page.path, sourceDir);
        if (!commitDate) manifest.warnings.push(`${page.slug}: data del commit di origine non verificabile, lastmod omesso`);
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
            ...(commitDate ? { commit_date: commitDate } : {}),
            sha256: sha256(raw),
            license: src.license,
          },
          page_sha256: sha256(out.page),
        });
        for (const w of out.warnings) manifest.warnings.push(`${page.slug}: ${w}`);
        const tr = translations[page.slug];
        if (tr) {
          // Controllo bloccante (D-L4-2): la traduzione deve riferirsi al sorgente italiano attuale.
          if (tr.sourceSha256 !== sha256(raw)) {
            throw new Error(`traduzione inglese non allineata: source_sha256 ${tr.sourceSha256 || "assente"}, sorgente ${sha256(raw)}`);
          }
          validateRaw(tr.raw, `${page.slug} (en)`);
          const enOut = renderPage({
            raw: tr.raw,
            source: { ...page, repo: src.repo, ref: src.ref },
            linkMap: cfg.linkMap,
            pageByPath,
            hasFile,
            license: src.license,
            locale: "en",
            commit,
          });
          if (!enOut.title || !enOut.page.trim()) throw new Error(`${page.slug} (en): pagina generata vuota o senza titolo`);
          if (/<script\b|<iframe\b|<svg\b/i.test(enOut.page)) throw new Error(`${page.slug} (en): HTML attivo nella pagina generata`);
          outputs.push({ target: join(EN_OUT_DIR, `${page.slug}.md`), text: enOut.page });
          pagesEn.push({
            slug: page.slug,
            title: enOut.title,
            description: enOut.description,
            path: `${EN_PATH}/${page.slug}`,
            source_sha256: tr.sourceSha256,
            page_sha256: sha256(enOut.page),
          });
          for (const w of enOut.warnings) manifest.warnings.push(`${page.slug} (en): ${w}`);
        }
        log(`✓ ${page.slug}${tr ? " (it, en)" : ""}`);
      } catch (err) {
        failed += 1;
        log(`✗ ${page.slug}: ${err.message}`);
      }
    }
  }

  if (pagesEn.length) manifest.pages_en = pagesEn;
  if (!dryRun && !failed) {
    mkdirSync(OUT_DIR, { recursive: true });
    mkdirSync(dirname(MANIFEST), { recursive: true });
    outputs.push({ target: MANIFEST, text: `${JSON.stringify(manifest, null, 2)}\n` });
    outputs.push({ target: INDEX, text: renderIndex(manifest.pages) });
    mkdirSync(EN_OUT_DIR, { recursive: true });
    outputs.push({ target: join(EN_OUT_DIR, "index.md"), text: renderIndex(manifest.pages, "en", manifest.pages_en) });
    // Scrittura atomica per file: temporaneo + rename. Nessuna scrittura se qualcosa e' fallito.
    for (const o of outputs) {
      const tmp = `${o.target}.tmp`;
      writeFileSync(tmp, o.text, "utf-8");
      renameSync(tmp, o.target);
    }
    // FU-384-L2: una guida inglese senza testo versionato (traduzione rimossa o
    // guida tolta da content-sources.json) non resta pubblicata.
    for (const f of orphanEnPages(EN_OUT_DIR, pagesEn.map((p) => p.slug))) {
      unlinkSync(join(EN_OUT_DIR, f));
      log(`− ${f}: pagina inglese senza testo versionato, rimossa`);
    }
  } else if (failed) {
    manifest.warnings.push("sincronizzazione fallita: nessun file modificato, resta l'ultima versione valida");
  }
  return { manifest, failed };
}

/**
 * Pagine inglesi generate che non corrispondono a nessuna traduzione attuale
 * (FU-384-L2). L'indice non è una guida e resta sempre.
 */
export function orphanEnPages(dir, slugs) {
  if (!existsSync(dir)) return [];
  const keep = new Set(["index.md", ...slugs.map((s) => `${s}.md`)]);
  return readdirSync(dir).filter((f) => f.endsWith(".md") && !keep.has(f)).sort();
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
