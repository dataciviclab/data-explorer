#!/usr/bin/env node
/**
 * seo.mjs — passo SEO post-build (U-06, PR A; platform-prototype#12).
 *
 * Parte dalle pagine realmente costruite in `dist/observable` e costruisce un
 * **inventario unico** (D-U06-17): un record per pagina con percorso, URL
 * canonico, lingua, tipologia, indicizzabilità e motivo, alternates, metadati
 * presenti e provenienza del `lastmod`. Head, sitemap e `robots.txt` derivano
 * tutti da questo inventario, senza regole di classificazione duplicate.
 *
 * Cosa scrive:
 *  - nel head di ogni pagina, dentro un blocco delimitato
 *    (`<!-- dcl-seo:start -->` … `<!-- dcl-seo:end -->`): canonical
 *    auto-riferito, hreflang `it`/`en`/`x-default` per le coppie verificate
 *    (D-U06-1), `noindex` per le pagine tecniche (D-U06-7) e, dalla PR B
 *    (`seo-meta.mjs`), description mancante, Open Graph e JSON-LD; fuori dal
 *    blocco la PR B sostituisce solo il testo di `<title>` e toglie i meta
 *    Open Graph/Twitter non gestiti, per averne un solo set per pagina;
 *  - `sitemap.xml` con le sole pagine indicizzabili, gli alternates delle coppie
 *    e `lastmod` solo quando la data è verificabile (D-U06-8, D-U06-19, D-U06-20);
 *  - `robots.txt` senza `Disallow`, con la riga `Sitemap:` assoluta (D-U06-13);
 *  - l'inventario in `dist/seo/inventory.json`, **fuori** da `dist/observable`:
 *    è un artefatto della CI, non entra nel sito pubblicato (D-U06-17).
 *
 * Coppie hreflang (D-U06-1): `alternates(path)` propone la controparte; la
 * coppia vale solo se entrambe le pagine esistono nel build, sono indicizzabili,
 * hanno la stessa rotta con gli stessi parametri, la lingua dichiarata e lo
 * stesso insieme di alternates. Una controparte legittimamente assente (rotta
 * senza versione EN, slug non tradotto, pagina fuori tabella) non produce
 * hreflang; una coppia dichiarata ma incoerente è un errore bloccante e il passo
 * non scrive nulla.
 *
 * Sicurezza e idempotenza (D-U06-18): il head si legge con parse5; si
 * sostituisce solo il blocco gestito, il resto del head e tutto il body restano
 * byte per byte; due esecuzioni danno lo stesso output; host validato; nessuna
 * chiamata di rete. Esegue prima `fixDist` (lang e viewport, R-06), come faceva
 * `write-sitemap.mjs`.
 *
 * Uso: `node scripts/seo.mjs` (ultimo passo di `npm run build:finish`).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse } from "parse5";

import { alternates, legacyRedirects, resolveRoute } from "../src/import/i18n/routes.js";
import { fixDist, langForFile } from "./postbuild-html.mjs";
import { checkPageUrl, datasetJsonLd, indexData, metaTags, pageDescription, pageTitle, routeInfo } from "./seo-meta.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_SITE = "https://explorer.dataciviclab.org";
export const MARK_START = "dcl-seo:start";
export const MARK_END = "dcl-seo:end";

/**
 * Pagine tecniche: raggiungibili, `noindex`, fuori sitemap, mai bloccate in robots
 * (D-U06-7). Oggi il build non ne pubblica: la guida ai loader sta in
 * `docs/data-loader.md`. La voce resta come protezione, perché Framework pubblica
 * ogni `.md` sotto `src/` e un README rimesso lì non deve finire in sitemap.
 */
export const TECHNICAL_NOINDEX = new Set(["/data/README"]);
const EXCLUDED_FILES = new Set(["404"]);

/**
 * Avvio del sistema degli snapshot (primo snapshot, `parent_snapshot: null`):
 * `5fc41da` sul branch `snapshots`, 2026-12-05T20:16:52Z. Un `produced_at` uguale
 * a questa data indica un file mai cambiato dall'avvio, non una modifica reale:
 * per D-U06-19 (opzione A) non dà `lastmod`. È una soglia di esclusione, non una
 * data che si pubblica.
 */
export const SNAPSHOT_BOOTSTRAP = {
  snapshot_id: "2026-12-05T20:16:52Z-47564440125",
  commit: "5fc41da613a758b06a0ad7cd4081b2b59f6b439e",
  generated_at: "2026-12-05T20:16:52Z",
};

/** File condivisi da molte pagine: non datano nessuna pagina (D-U06-8, accordo con Gabri). */
export const SHARED_DATA = new Set([
  "src/data/catalog.json",
  "src/data/themes.json",
  "src/data/osservatorio.json",
  "src/data/cards.json",
  "src/data/projects.json",
  "src/data/projects.inputs.json",
]);

// ── Host ──────────────────────────────────────────────────────────────────────

/** Host del sito validato: `https`, senza percorso, credenziali, porta, query o frammento. */
export function siteOrigin(value = DEFAULT_SITE) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    throw new Error(`DCL_SITE_URL non valido: ${value}`);
  }
  if (url.protocol !== "https:") throw new Error(`DCL_SITE_URL deve usare https: ${value}`);
  if (url.username || url.password) throw new Error(`DCL_SITE_URL con credenziali: ${value}`);
  if (url.port) throw new Error(`DCL_SITE_URL con porta: ${value}`);
  if (url.pathname !== "/" || url.search || url.hash) throw new Error(`DCL_SITE_URL con percorso: ${value}`);
  return url.origin;
}

// ── Percorsi ──────────────────────────────────────────────────────────────────

/** Da percorso relativo del file .html a percorso pubblico (`null` per le pagine escluse). */
export function routeOf(relFile) {
  const rel = String(relFile).split(sep).join("/").replace(/\.html$/, "");
  if (EXCLUDED_FILES.has(rel)) return null;
  if (rel === "index") return "/";
  return rel.endsWith("/index") ? `/${rel.slice(0, -"index".length)}` : `/${rel}`;
}

/** URL assoluto di un percorso pubblico. */
export function absolute(site, path) {
  return `${site}${encodeURI(path)}`;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith("_") || e.name.startsWith(".")) return [];
    const full = join(dir, e.name);
    return e.isDirectory() ? walk(full) : e.name.endsWith(".html") ? [full] : [];
  });
}

/** Tipologia della pagina (D-U06-17), dalla tabella delle rotte e dai prefissi noti. */
export function pageType(path) {
  if (TECHNICAL_NOINDEX.has(path)) return "tecnica";
  if (path.startsWith("/cross-views/")) return "aggregata";
  const id = resolveRoute(path)?.route.id;
  switch (id) {
    case "documentation-guide":
      return "guida";
    case "dataset":
      return "dataset";
    case "catalog-detail":
      return "dataset-detail";
    case "data-card":
      return "scheda";
    case "project-detail":
    case "project-ecosystem":
      return "progetto";
    case "themes":
      return "tema";
    case "source-detail":
      return "fonte";
    case "observatories":
    case "visualizations":
    case "explorer":
    case "catalog":
    case "projects":
    case "data-cards":
    case "documentation":
      return "aggregata";
    default:
      return "statica";
  }
}

// ── Head ──────────────────────────────────────────────────────────────────────

function descendants(node, test, out = []) {
  for (const child of node.childNodes || []) {
    if (test(child)) out.push(child);
    descendants(child, test, out);
  }
  return out;
}

const attrsOf = (node) => Object.fromEntries((node.attrs || []).map((a) => [a.name, a.value]));

function headNode(html) {
  const doc = parse(html, { sourceCodeLocationInfo: true });
  const html_ = (doc.childNodes || []).find((n) => n.tagName === "html");
  const head = (html_?.childNodes || []).find((n) => n.tagName === "head");
  if (!head) throw new Error("manca <head>");
  const loc = head.sourceCodeLocation;
  if (!loc?.startTag || !loc?.endTag) throw new Error("head non chiuso: manca </head>");
  return { doc, head, html: html_ };
}

/** Toglie il blocco gestito (se c'è). Errore se i marcatori non sono una coppia nel head. */
export function stripManaged(html) {
  const { head } = headNode(html);
  const marks = descendants(head, (n) => n.nodeName === "#comment" && (n.data === MARK_START || n.data === MARK_END));
  if (!marks.length) return html;
  if (marks.length !== 2 || marks[0].data !== MARK_START || marks[1].data !== MARK_END) {
    throw new Error("blocco SEO gestito non riconoscibile (marcatori incompleti o ripetuti)");
  }
  return html.slice(0, marks[0].sourceCodeLocation.startOffset) + html.slice(marks[1].sourceCodeLocation.endOffset);
}

/**
 * Lettura del documento senza il blocco gestito: lingua, robots, elementi SEO
 * non gestiti già presenti, metadati esistenti (per l'inventario) e file di dati
 * registrati dalla pagina.
 */
export function readPage(html) {
  const clean = stripManaged(html);
  const { head, html: root } = headNode(clean);
  const metas = descendants(head, (n) => n.tagName === "meta").map(attrsOf);
  const links = descendants(head, (n) => n.tagName === "link").map(attrsOf);
  const rels = (l) => String(l.rel || "").toLowerCase().split(/\s+/);
  const robots = metas.filter((m) => String(m.name || "").toLowerCase() === "robots").map((m) => String(m.content || "").toLowerCase());
  const conflicts = [
    ...links.filter((l) => rels(l).includes("canonical")).map(() => "link rel=canonical"),
    ...links.filter((l) => rels(l).includes("alternate") && l.hreflang).map((l) => `link rel=alternate hreflang=${l.hreflang}`),
  ];
  const files = [...clean.matchAll(/registerFile\("([^"]+)"/g)].map((m) => m[1]);
  const descMeta = metas.find((m) => String(m.name || "").toLowerCase() === "description");
  return {
    clean,
    h1: firstH1(root),
    title: (() => { const t = descendants(head, (n) => n.tagName === "title")[0]; return t ? squash(textOf(t)) || null : null; })(),
    intro: introParagraph(root),
    description: descMeta ? String(descMeta.content || "").trim() : null,
    lang: attrsOf(root).lang || null,
    noindex: robots.some((c) => c.split(/[\s,]+/).includes("noindex")),
    conflicts,
    meta: {
      title: descendants(head, (n) => n.tagName === "title").length > 0,
      description: metas.some((m) => String(m.name || "").toLowerCase() === "description"),
      og: metas.some((m) => String(m.property || "").startsWith("og:")),
      jsonld: descendants(head, (n) => n.tagName === "script" && attrsOf(n).type === "application/ld+json").length > 0,
    },
    files: [...new Set(files)],
  };
}

const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ── Lettura del corpo per i metadati (PR B) ───────────────────────────────────

const VOID_OR_MEDIA = new Set(["br", "img", "svg", "hr", "wbr", "input", "picture", "video", "audio", "canvas"]);

function textOf(node) {
  if (node.nodeName === "#text") return node.value;
  if (node.tagName === "script" || node.tagName === "style" || node.tagName === "template") return "";
  return (node.childNodes || []).map(textOf).join("");
}
const squash = (s) => String(s).replace(/\s+/g, " ").trim();
const classesOf = (node) => String(attrsOf(node).class || "").split(/\s+/);

function bodyOf(root) {
  return (root?.childNodes || []).find((n) => n.tagName === "body") || null;
}

/** Testo del primo `<h1>` del corpo (nome della pagina). */
function firstH1(root) {
  const body = bodyOf(root);
  if (!body) return null;
  const h1 = descendants(body, (n) => n.tagName === "h1")[0];
  return h1 ? squash(textOf(h1)) || null : null;
}

/** Lingua dichiarata più vicina a un nodo del corpo (esclusa `<html>`). */
function langOf(node) {
  for (let n = node; n && n.tagName !== "html"; n = n.parentNode) {
    const lang = attrsOf(n).lang;
    if (lang) return lang.toLowerCase().slice(0, 2);
  }
  return null;
}

/** Elementi vuoti nel paragrafo: valori calcolati nel browser, testo statico incompleto. */
function hasRuntimeHoles(node) {
  return descendants(node, (n) => n.tagName && !VOID_OR_MEDIA.has(n.tagName) && !squash(textOf(n))).length > 0;
}

/**
 * Paragrafo introduttivo pubblicato: `p.dcl-hero-sub` o `p.dcl-lead`, altrimenti
 * il primo `<p>` dopo il primo `<h1>`. Con la lingua dichiarata e l'indicazione
 * di contenuto calcolato nel browser.
 */
function introParagraph(root) {
  const body = bodyOf(root);
  if (!body) return null;
  const all = descendants(body, (n) => n.tagName === "h1" || n.tagName === "p");
  let node = all.find((n) => n.tagName === "p" && classesOf(n).some((c) => c === "dcl-hero-sub" || c === "dcl-lead"));
  let kind = node ? (classesOf(node).includes("dcl-hero-sub") ? "p.dcl-hero-sub" : "p.dcl-lead") : null;
  if (!node) {
    const i = all.findIndex((n) => n.tagName === "h1");
    node = i >= 0 ? all.slice(i + 1).find((n) => n.tagName === "p" && squash(textOf(n))) : null;
    kind = node ? "primo paragrafo dopo h1" : null;
  }
  if (!node) return null;
  return { text: squash(textOf(node)), lang: langOf(node), runtime: hasRuntimeHoles(node), kind };
}

/** Blocco gestito del head per un record dell'inventario. */
export function headBlock(record) {
  const parts = [];
  if (record.canonical) parts.push(`<link rel="canonical" href="${escAttr(record.canonical)}">`);
  for (const [code, href] of Object.entries(record.hreflang || {})) {
    parts.push(`<link rel="alternate" hreflang="${escAttr(code)}" href="${escAttr(href)}">`);
  }
  if (record.add_noindex) parts.push('<meta name="robots" content="noindex">');
  parts.push(...metaTags(record));
  if (!parts.length) return "";
  return `<!--${MARK_START}-->${parts.join("")}<!--${MARK_END}-->`;
}

/**
 * PR B: testo di `<title>` dal record e meta Open Graph/Twitter non gestiti tolti
 * (un solo set per pagina, D-U06-10). Il resto del head resta byte per byte.
 */
export function rewriteUnmanaged(html, record) {
  if (!record?.seo) return html;
  const { head } = headNode(html);
  const edits = [];
  const title = descendants(head, (n) => n.tagName === "title")[0];
  if (title) {
    const loc = title.sourceCodeLocation;
    edits.push([loc.startTag.endOffset, loc.endTag.startOffset, escText(record.seo.title)]);
  }
  for (const m of descendants(head, (n) => n.tagName === "meta")) {
    const a = attrsOf(m);
    const prop = String(a.property || "").toLowerCase();
    const name = String(a.name || "").toLowerCase();
    if (prop.startsWith("og:") || name.startsWith("twitter:")) edits.push([m.sourceCodeLocation.startOffset, m.sourceCodeLocation.endOffset, ""]);
  }
  let out = html;
  for (const [from, to, text] of edits.sort((x, y) => y[0] - x[0])) out = out.slice(0, from) + text + out.slice(to);
  if (!title) {
    const { head: h } = headNode(out);
    const at = h.sourceCodeLocation.startTag.endOffset;
    out = `${out.slice(0, at)}<title>${escText(record.seo.title)}</title>${out.slice(at)}`;
  }
  return out;
}

/** Documento con il blocco gestito al posto di quello precedente, subito prima di `</head>`. */
export function applyHead(html, record) {
  const clean = rewriteUnmanaged(stripManaged(html), record);
  const block = headBlock(record);
  if (!block) return clean;
  const { head } = headNode(clean);
  const at = head.sourceCodeLocation.endTag.startOffset;
  return clean.slice(0, at) + block + clean.slice(at);
}

/** Body e tutto ciò che segue `</head>`: deve restare identico byte per byte. */
export function afterHead(html) {
  const { head } = headNode(html);
  return html.slice(head.sourceCodeLocation.endTag.startOffset).replace(/^<\/head>/i, "");
}

// ── lastmod ───────────────────────────────────────────────────────────────────

const isoSeconds = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
};

/** File `src/data/...` registrati da una pagina, risolti dal percorso del suo sorgente. */
export function dataFilesOf(relFile, names) {
  const dir = posix.dirname(String(relFile).split(sep).join("/"));
  return names
    .filter((n) => !/^[a-z]+:/i.test(n))
    .map((n) => posix.normalize(posix.join("src", dir, n)))
    .filter((p) => p.startsWith("src/data/"));
}

/**
 * `lastmod` di una pagina dati (D-U06-19, opzione A): la più recente tra le date
 * `produced_at` dei file letti dalla pagina che rappresentano un cambiamento
 * osservato dopo l'avvio degli snapshot. I file condivisi non contano. Nessuna
 * data verificabile → omesso, con il motivo.
 */
export function dataLastmod(files, artifacts) {
  if (!artifacts) return { lastmod: null, reason: "snapshot non installato: nessuna data per file verificabile" };
  const relevant = files.filter((f) => !SHARED_DATA.has(f) && artifacts.has(f));
  if (!relevant.length) return { lastmod: null, reason: "la pagina legge solo file condivisi o non versionati nello snapshot" };
  const bootstrap = Date.parse(SNAPSHOT_BOOTSTRAP.generated_at);
  const changed = relevant
    .map((f) => ({ file: f, at: artifacts.get(f) }))
    .filter((x) => x.at && Date.parse(x.at) > bootstrap)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.file.localeCompare(b.file));
  if (!changed.length) return { lastmod: null, reason: `file invariati dall'avvio degli snapshot (${SNAPSHOT_BOOTSTRAP.generated_at})` };
  return { lastmod: isoSeconds(changed[0].at), source: `produced_at di ${changed[0].file.slice("src/".length)} (snapshot)` };
}

/** Date per file dello snapshot installato (`.snapshot/installed.json`), oppure `null`. */
export function loadArtifacts(file = join(ROOT, ".snapshot/installed.json")) {
  if (!existsSync(file)) return null;
  const installed = JSON.parse(readFileSync(file, "utf-8"));
  return new Map((installed.artifacts || []).map((a) => [a.path, a.produced_at]));
}

/** Data delle guide italiane dal manifest (`source.commit_date`, D-U06-20). */
export function loadGuideDates(file = join(ROOT, "catalog/content-manifest.json")) {
  if (!existsSync(file)) return new Map();
  const manifest = JSON.parse(readFileSync(file, "utf-8"));
  return new Map((manifest.pages || []).filter((p) => p.source?.commit_date).map((p) => [p.path, p.source.commit_date]));
}

function lastmodFor(rec, { artifacts, guideDates }) {
  switch (rec.type) {
    case "dataset":
    case "dataset-detail":
    case "scheda":
      return dataLastmod(rec._files, artifacts);
    case "guida":
      if (rec.lang === "it") {
        const at = guideDates.get(rec.path);
        return at
          ? { lastmod: isoSeconds(at), source: "data dell'ultimo commit del file di origine al commit fissato (manifest)" }
          : { lastmod: null, reason: "data del commit di origine assente dal manifest" };
      }
      return { lastmod: null, reason: "data della traduzione approvata non verificabile nel build" };
    case "progetto":
      return { lastmod: null, reason: "nessuna data di aggiornamento per progetto (projects.json è condiviso)" };
    case "aggregata":
    case "tema":
      return { lastmod: null, reason: "aggiornamento significativo delle informazioni rappresentate non verificabile" };
    default:
      return { lastmod: null, reason: "ultima modifica significativa dei sorgenti non verificabile (sorgenti condivisi)" };
  }
}

// ── Inventario ────────────────────────────────────────────────────────────────

/**
 * Difetti di una pagina di rimando (scripts/redirects.mjs): `noindex`, canonical
 * unico e refresh sulla destinazione. La pagina non entra nell'inventario.
 */
export function redirectProblems(html, { to }, site = DEFAULT_SITE) {
  const { head } = headNode(html);
  const links = descendants(head, (n) => n.tagName === "link").map(attrsOf).filter((l) => l.rel === "canonical");
  const metas = descendants(head, (n) => n.tagName === "meta").map(attrsOf);
  const out = [];
  if (!metas.some((m) => m.name === "robots" && m.content === "noindex")) out.push("rimando senza noindex");
  if (links.length !== 1 || links[0].href !== absolute(siteOrigin(site), to)) out.push(`rimando senza canonical unico verso ${to}`);
  if (!metas.some((m) => m["http-equiv"] === "refresh" && m.content === `0; url=${to}`)) out.push(`rimando senza refresh verso ${to}`);
  return out;
}

/**
 * Inventario delle pagine. `pages`: `[{ rel, html }]` (percorso relativo a
 * `dist/observable` e contenuto). Restituisce `{ records, errors }`: con errori
 * non si scrive nulla.
 */
export function buildInventory(pages, { site = DEFAULT_SITE, artifacts = null, guideDates = new Map(), data = null, redirects = legacyRedirects(), migrated = undefined } = {}) {
  const origin = siteOrigin(site);
  const errors = [];
  const records = [];
  const pending = new Map(redirects.map((r) => [r.from, r]));
  for (const { rel, html } of pages) {
    const path = routeOf(rel);
    if (!path) continue;
    if (pending.has(path)) {
      for (const p of redirectProblems(html, pending.get(path), origin)) errors.push(`${path}: ${p}`);
      pending.delete(path);
      continue;
    }
    let page;
    try {
      page = readPage(html);
    } catch (err) {
      errors.push(`${path}: ${err.message}`);
      continue;
    }
    for (const c of page.conflicts) errors.push(`${path}: elemento SEO non gestito già presente (${c})`);
    const type = pageType(path);
    const technical = TECHNICAL_NOINDEX.has(path);
    const lang = page.lang || langForFile(rel);
    const indexable = !page.noindex && !technical;
    records.push({
      path,
      canonical: absolute(origin, path),
      lang,
      type,
      indexable,
      index_reason: indexable ? "pagina pubblica" : technical ? "pagina tecnica (D-U06-7)" : "meta robots noindex della pagina",
      add_noindex: technical && !page.noindex,
      alternates: null,
      alternates_case: null,
      hreflang: {},
      metadata: page.meta,
      lastmod: null,
      lastmod_source: null,
      lastmod_omitted: null,
      _rel: rel,
      _files: dataFilesOf(rel, page.files),
      _page: { h1: page.h1, title: page.title, intro: page.intro, description: page.description },
    });
  }
  const byPath = new Map(records.map((r) => [r.path, r]));
  for (const p of byPath.keys()) {
    if (records.filter((r) => r.path === p).length > 1) errors.push(`${p}: percorso duplicato nel build`);
  }

  for (const from of pending.keys()) errors.push(`${from}: rimando dichiarato ma assente dal build`);
  for (const { from, to } of redirects) {
    if (!byPath.get(to)?.indexable) errors.push(`${from}: rimando verso ${to}, che non è una pagina indicizzabile del build`);
  }

  for (const rec of records) {
    const alt = alternates(rec.path);
    const others = alt ? Object.entries(alt).filter(([code]) => code !== rec.lang) : [];
    // D-G: una pagina inglese esiste solo come versione completa di una pagina
    // italiana dichiarata nella tabella; senza controparte è un errore, non una monolingua.
    if (rec.lang !== "it" && (!alt || !others.length)) {
      errors.push(`${rec.path}: pagina ${rec.lang} senza controparte italiana dichiarata nella tabella delle rotte`);
      continue;
    }
    if (!alt) {
      rec.alternates_case = "monolingua: pagina fuori dalla tabella delle rotte";
      continue;
    }
    if (alt[rec.lang] !== rec.path) {
      errors.push(`${rec.path}: lingua ${rec.lang} non coerente con la rotta (${JSON.stringify(alt)})`);
      continue;
    }
    if (!others.length) {
      rec.alternates_case = "monolingua: controparte legittimamente assente (rotta o slug senza traduzione)";
      continue;
    }
    // Coppia dichiarata dalla tabella: deve essere coerente, altrimenti errore bloccante.
    const problems = [];
    if (!rec.indexable) problems.push("pagina non indicizzabile");
    const mine = resolveRoute(rec.path);
    for (const [code, other] of others) {
      const target = byPath.get(other);
      if (!target) {
        problems.push(`controparte ${code} ${other} assente dal build`);
        continue;
      }
      if (!target.indexable) problems.push(`controparte ${other} non indicizzabile`);
      if (target.lang !== code) problems.push(`controparte ${other} con lang=${target.lang}, attesa ${code}`);
      const theirs = resolveRoute(other);
      if (!theirs || theirs.route.id !== mine.route.id || JSON.stringify(theirs.params) !== JSON.stringify(mine.params)) {
        problems.push(`controparte ${other} non equivalente (rotta o parametri diversi)`);
      }
      const back = alternates(other);
      if (JSON.stringify(sortKeys(back)) !== JSON.stringify(sortKeys(alt))) {
        problems.push(`controparte ${other} dichiara alternates diversi (${JSON.stringify(back)})`);
      }
    }
    if (problems.length) {
      for (const p of problems) errors.push(`${rec.path}: coppia dichiarata ma incoerente: ${p}`);
      continue;
    }
    rec.alternates = sortKeys(alt);
    rec.alternates_case = "coppia verificata";
    const hreflang = {};
    for (const code of ["it", "en"]) if (alt[code]) hreflang[code] = absolute(origin, alt[code]);
    hreflang["x-default"] = absolute(origin, alt.it);
    rec.hreflang = hreflang;
  }

  for (const rec of records) {
    const lm = lastmodFor(rec, { artifacts, guideDates });
    if (rec.indexable && lm.lastmod) {
      rec.lastmod = lm.lastmod;
      rec.lastmod_source = lm.source;
    } else {
      rec.lastmod_omitted = rec.indexable ? lm.reason : "pagina fuori sitemap";
    }
  }

  // PR B: titoli, description, Open Graph e JSON-LD (seo-meta.mjs), solo con i dati del build.
  let pageUrlCheck = null;
  if (data) {
    const idx = indexData(data);
    for (const rec of records) {
      const route = routeInfo(rec.path);
      const t = pageTitle({ route, lang: rec.lang, h1: rec._page.h1, title: rec._page.title }, idx);
      const d = pageDescription(
        { route, lang: rec.lang, type: rec.type, indexable: rec.indexable, existing: rec._page.description, intro: rec._page.intro },
        idx
      );
      const effective = d.keep ? rec._page.description : d.value || null;
      const ld = datasetJsonLd({ route, lang: rec.lang, canonical: rec.canonical }, idx, effective);
      rec.seo = {
        title: t.title,
        description_emit: d.value || null,
        description_effective: effective,
        jsonld: ld?.value || null,
      };
      rec.metadata = { title: true, description: Boolean(effective), og: true, jsonld: Boolean(ld?.value) };
      rec.metadata_sources = {
        title: t.source,
        description: d.keep || d.value ? d.source : null,
        description_omitted: d.omitted || null,
        jsonld: ld?.value ? `J2, identifier dcl:slug=${ld.identifier}` : null,
        jsonld_omitted: ld?.omitted || null,
      };
      rec.title = t.title;
      rec.structured_data = ld?.value ? { type: "Dataset", identifier: ld.identifier, url: ld.value.url } : null;
    }
    // Contratto `page_url` (D-ROTTA-11, DE#338): ogni dataset pubblicato ha la sua
    // pagina nel build e, sulla pagina indicata da `page_url`, il JSON-LD con lo
    // stesso slug DI e `url` = canonical. Vale sia per le 45 dashboard sia per i
    // dataset che hanno solo la scheda; una scheda di un dataset che ha anche la
    // dashboard è un'altra rappresentazione (D-U06-24) con lo stesso identifier.
    if (idx.available.catalog) {
      const all = Array.isArray(data.catalog?.datasets) ? data.catalog.datasets : Array.isArray(data.catalog) ? data.catalog : [];
      const check = checkPageUrl(records, all, (p) => absolute(origin, p), redirects, migrated);
      errors.push(...check.errors);
      pageUrlCheck = { checked: all.length - check.unpublished, unpublished: check.unpublished, notes: check.notes };
    }

    // Titoli unici per lingua (G2): i duplicati si registrano nell'inventario e
    // nel riepilogo; il test sul build reale li rende bloccanti.
    const seen = new Map();
    for (const rec of records) {
      const key = `${rec.lang}\u0000${rec.title}`;
      if (seen.has(key)) rec.metadata_sources.title_duplicate_of = seen.get(key);
      else seen.set(key, rec.path);
    }
  }

  records.sort((a, b) => (a.canonical < b.canonical ? -1 : a.canonical > b.canonical ? 1 : 0));
  return { records, errors, pageUrlCheck };
}

function sortKeys(obj) {
  if (!obj) return obj;
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));
}

// ── Sitemap e robots ──────────────────────────────────────────────────────────

const escXml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** Sitemap delle pagine indicizzabili, una voce per URL, ordinata, con alternates e `lastmod` verificati. */
export function sitemapXml(records) {
  const seen = new Set();
  const urls = [];
  for (const r of [...records].filter((x) => x.indexable).sort((a, b) => (a.canonical < b.canonical ? -1 : 1))) {
    if (seen.has(r.canonical)) continue;
    seen.add(r.canonical);
    const lines = [`    <loc>${escXml(r.canonical)}</loc>`];
    if (r.lastmod) lines.push(`    <lastmod>${escXml(r.lastmod)}</lastmod>`);
    for (const [code, href] of Object.entries(r.hreflang || {})) {
      lines.push(`    <xhtml:link rel="alternate" hreflang="${escXml(code)}" href="${escXml(href)}"/>`);
    }
    urls.push(`  <url>\n${lines.join("\n")}\n  </url>`);
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    `${urls.join("\n")}\n</urlset>\n`
  );
}

/** `robots.txt`: nessun blocco (il noindex deve restare leggibile), sitemap assoluta. */
export function robotsTxt(site = DEFAULT_SITE) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin(site)}/sitemap.xml\n`;
}

/** Inventario pubblicabile come artefatto della CI (senza campi interni). */
export function inventoryJson(records, { site, snapshot }) {
  const pages = records.map(({ _rel, _files, _page, seo: _seo, add_noindex, ...r }) => ({ ...r, file: _rel.split(sep).join("/"), noindex_added: add_noindex }));
  return `${JSON.stringify({ version: 1, site: siteOrigin(site), snapshot, pages }, null, 2)}\n`;
}

/** Riepilogo per `$GITHUB_STEP_SUMMARY`. */
export function summaryMd(records, pageUrlCheck = null) {
  const n = (f) => records.filter(f).length;
  const byType = {};
  for (const r of records) byType[r.type] = (byType[r.type] || 0) + 1;
  return [
    "### Inventario SEO (U-06)",
    "",
    `- Pagine: ${records.length} (IT ${n((r) => r.lang === "it")}, EN ${n((r) => r.lang === "en")})`,
    `- Indicizzabili (in sitemap): ${n((r) => r.indexable)}; non indicizzabili: ${n((r) => !r.indexable)}`,
    `- Coppie hreflang verificate: ${n((r) => r.alternates_case === "coppia verificata") / 2}`,
    `- Con lastmod: ${n((r) => r.lastmod)}; lastmod omesso (motivo nell'inventario): ${n((r) => r.indexable && !r.lastmod)}`,
    `- Tipologie: ${Object.entries(byType).sort().map(([k, v]) => `${k} ${v}`).join(", ")}`,
    `- Titoli duplicati per lingua: ${n((r) => r.metadata_sources?.title_duplicate_of)}`,
    ...(pageUrlCheck ? [`- Contratto page_url: ${pageUrlCheck.checked} dataset pubblicati verificati, ${pageUrlCheck.unpublished} non pubblicati esclusi, ${pageUrlCheck.notes.length} JSON-LD omessi con motivo`] : []),
    `- Metadati (PR B): description ${n((r) => r.metadata?.description)}, Open Graph ${n((r) => r.metadata?.og)}, JSON-LD ${n((r) => r.metadata?.jsonld)}; description omesse (motivo nell'inventario): ${n((r) => r.metadata_sources?.description_omitted)}`,
    "",
  ].join("\n");
}

// ── Esecuzione ────────────────────────────────────────────────────────────────

/**
 * Esegue il passo su un build. Tutto o niente: con un errore nessun file viene
 * scritto. Restituisce `{ records, errors, changed }`.
 */
export function runSeo({
  dist = join(ROOT, "dist/observable"),
  outDir = join(ROOT, "dist/seo"),
  site = process.env.DCL_SITE_URL || DEFAULT_SITE,
  artifacts = loadArtifacts(),
  guideDates = loadGuideDates(),
  snapshot = snapshotInfo(),
  data = loadSeoData(),
  fix = true,
} = {}) {
  const origin = siteOrigin(site);
  if (fix) fixDist(dist);
  const files = walk(dist).sort();
  const pages = files.map((f) => ({ rel: relative(dist, f), html: readFileSync(f, "utf-8"), file: f }));
  const { records, errors, pageUrlCheck } = buildInventory(pages, { site: origin, artifacts, guideDates, data });
  if (errors.length) return { records, errors, changed: 0 };

  const byRel = new Map(records.map((r) => [r._rel, r]));
  const writes = [];
  for (const p of pages) {
    const rec = byRel.get(p.rel);
    if (!rec) continue;
    const next = applyHead(p.html, rec);
    if (afterHead(next) !== afterHead(p.html)) {
      return { records, errors: [`${rec.path}: il body cambierebbe, passo interrotto`], changed: 0 };
    }
    if (next !== p.html) writes.push([p.file, next]);
  }
  for (const [file, text] of writes) writeFileSync(file, text, "utf-8");
  writeFileSync(join(dist, "sitemap.xml"), sitemapXml(records), "utf-8");
  writeFileSync(join(dist, "robots.txt"), robotsTxt(origin), "utf-8");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "inventory.json"), inventoryJson(records, { site: origin, snapshot }), "utf-8");
  writeFileSync(join(outDir, "summary.md"), summaryMd(records, pageUrlCheck), "utf-8");
  return { records, errors, changed: writes.length };
}

/**
 * Dati dei metadati della PR B prodotti dal build: `src/data` (snapshot
 * installato) oppure la cache dei loader (build con i loader, job `integration`).
 */
export function loadSeoData(dirs = [join(ROOT, "src/data"), join(ROOT, "src/.observablehq/cache/data")]) {
  const read = (name) => {
    const dir = [].concat(dirs).find((d) => existsSync(join(d, name)));
    return dir ? JSON.parse(readFileSync(join(dir, name), "utf-8")) : null;
  };
  const data = { catalog: read("catalog.json"), cards: read("cards.json"), themes: read("themes.json") };
  return data.catalog || data.cards || data.themes ? data : { catalog: null, cards: null, themes: null };
}

function snapshotInfo(file = join(ROOT, ".snapshot/installed.json")) {
  if (!existsSync(file)) return null;
  const s = JSON.parse(readFileSync(file, "utf-8"));
  return { sha: s.sha, snapshot_id: s.snapshot_id };
}

function isMain() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
}

if (isMain()) {
  const dist = join(ROOT, "dist/observable");
  if (!existsSync(dist)) {
    console.error("seo: dist/observable assente, esegui prima la build");
    process.exit(1);
  }
  let result;
  try {
    result = runSeo({ dist });
  } catch (err) {
    console.error(`✗ seo: ${err.message}`);
    process.exit(1);
  }
  if (result.errors.length) {
    for (const e of result.errors) console.error(`✗ ${e}`);
    console.error(`seo: ${result.errors.length} errori, nessun file scritto`);
    process.exit(1);
  }
  const r = result.records;
  console.log(
    `✓ seo: ${r.length} pagine, ${r.filter((x) => x.indexable).length} in sitemap, ` +
      `${r.filter((x) => x.alternates_case === "coppia verificata").length / 2} coppie hreflang, ` +
      `${r.filter((x) => x.lastmod).length} lastmod; head aggiornati ${result.changed}; inventario in dist/seo/`
  );
}
